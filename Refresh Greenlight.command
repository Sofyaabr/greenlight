#!/bin/bash
# Checks every company from this Mac and publishes the list.
# Most sites work from GitHub, but Workday sites (Warner Bros., Fox, CAA and others) refuse GitHub's servers.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")"
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

npm run --silent sweep
blob=$(git hash-object -w site/data/jobs.json)
tree=$(printf '100644 blob %s\tjobs.json\n' "$blob" | git mktree)
commit=$(git commit-tree "$tree" -m 'Latest jobs')
git -c credential.helper= -c credential.helper='!gh auth git-credential' push -q --force origin "${commit}:refs/heads/data"

if [ "${1:-}" != "--no-publish" ]; then gh workflow run update.yml --repo "$repo"; fi
echo "Done. The site updates in a couple of minutes."
