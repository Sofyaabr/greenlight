#!/bin/bash
# Run by a Claude cloud task each morning. Checks only the Workday companies, which refuse GitHub's servers,
# and saves them on their own branch. The GitHub update picks them up when it publishes.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p site/data
git fetch -q --depth 1 origin data
git show FETCH_HEAD:jobs.json > site/data/jobs.json

ONLY_ATS=workday node sweep/sweep.mjs
node -e '
const fs = require("fs"), d = JSON.parse(fs.readFileSync("site/data/jobs.json"));
const wd = new Set(JSON.parse(fs.readFileSync("companies.json")).companies.filter(c => c.ats === "workday").map(c => c.name));
const companies = d.companies.filter(c => wd.has(c.name) && c.ok && Date.now() - new Date(c.checked) < 36e5);
if (!companies.length) { console.error("No Workday company could be read, so nothing was saved."); process.exit(1); }
const ok = new Set(companies.map(c => c.name));
fs.writeFileSync("workday.json", JSON.stringify({ companies, jobs: d.jobs.filter(j => ok.has(j.company)) }));
console.log(`Read ${companies.length} of ${wd.size} Workday companies.`);'

blob=$(git hash-object -w workday.json)
tree=$(printf '100644 blob %s\tworkday.json\n' "$blob" | git mktree)
commit=$(git -c user.name=greenlight -c user.email=greenlight@users.noreply.github.com commit-tree "$tree" -m 'Latest Workday jobs')
git push -q --force origin "${commit}:refs/heads/claude/workday-jobs"
echo "Saved to claude/workday-jobs."
