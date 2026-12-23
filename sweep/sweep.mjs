// Reads every company in companies.json and writes site/data/jobs.json.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { SOURCES, pool } from './sources.mjs';
import { todayPage } from './today.mjs';
import { payOf } from './text.mjs';
import { skillsIn } from '../site/skills.js';
import { roleOf, levelOf, placeOf, tidyPlace } from '../site/roles.js';

const ROOT = new URL('..', import.meta.url), OUT = new URL('site/data/jobs.json', ROOT);
const today = new Date().toISOString().slice(0, 10);
const only = process.argv.slice(2); // e.g. `npm run sweep -- Netflix Fox`
const { companies } = JSON.parse(await readFile(new URL('companies.json', ROOT)));
const old = await readFile(OUT, 'utf8').then(JSON.parse).catch(() => ({ jobs: [], companies: [] }));
// Workday companies are read from the cloud and arrive in workday.json. Use whichever copy is newer.
const cloud = await readFile(new URL('workday.json', ROOT), 'utf8').then(JSON.parse).catch(() => ({ companies: [], jobs: [] }));
for (const c of cloud.companies) {
  if (c.checked <= (old.companies.find(o => o.name === c.name)?.checked || '')) continue;
  old.companies = [...old.companies.filter(o => o.name !== c.name), c];
  old.jobs = [...old.jobs.filter(j => j.company !== c.name), ...cloud.jobs.filter(j => j.company === c.name)];
}
const oldJobs = new Map(old.jobs.map(j => [j.id, j])), oldCo = new Map(old.companies.map(c => [c.name, c]));
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function finish(c, j) {
  if (j.reuse) {
    const o = j.reuse, role = roleOf(o.title), last = o.seen || o.firstSeen;
    if (!role || (!j.seen && Date.now() - new Date(last) > 21 * 864e5)) return null;
    return { ...o, role, level: levelOf(o.title), skills: skillsIn(`${o.title}\n${o.desc}`), seen: j.seen ? today : last };
  }
  const title = j.title.replace(/\s+/g, ' ').trim(), role = roleOf(title);
  if (!role || !/^https:\/\//.test(j.url || '')) return null;
  const place = placeOf(j.location || j.slug || '', j.country);
  if (!place.us) return null;
  const id = `${slug(c.name)}:${j.key}`;
  return { id, company: c.name, title, role, level: levelOf(title), location: tidyPlace(j.location || '') || 'See listing',
    metros: place.metros, remote: place.remote || /\bremote\b/i.test(title), url: j.url, posted: j.posted || null,
    firstSeen: oldJobs.get(id)?.firstSeen || today, seen: today,
    late: oldJobs.has(id) ? oldJobs.get(id).late : oldCo.get(c.name)?.ok || undefined, pay: payOf(j.payText || '') || payOf(j.desc), team: j.team || undefined, skills: skillsIn(`${title}\n${j.desc}`), desc: j.desc.slice(0, 9000) };
}

const results = await pool(companies, 8, async c => {
  const info = { name: c.name, group: c.group, star: !!c.star, careers: c.url }, prev = oldCo.get(c.name);
  const mine = old.jobs.filter(j => j.company === c.name);
  if (process.env.LIGHT_WORKDAY && c.ats === 'workday' && prev?.ok && Date.now() - new Date(prev.checked) < 20 * 36e5) {
    console.log(`ok    ${c.name.padEnd(28)} already checked today, ${mine.length} jobs`);
    return { info: { ...prev, ...info }, jobs: mine };
  }
  if (process.env.ONLY_ATS && c.ats !== process.env.ONLY_ATS) return { info: prev || { ...info, ok: false, listed: 0, matched: 0 }, jobs: mine };
  if (only.length && !only.some(o => c.name.toLowerCase().includes(o.toLowerCase()))) return { info: prev || { ...info, ok: false, listed: 0, matched: 0 }, jobs: mine };
  const t0 = Date.now();
  try {
    const r = await SOURCES[c.ats](c, t => !!roleOf(t), mine);
    // A board that had plenty of jobs yesterday and none today is broken, not empty.
    if (!r.listed && (!prev || prev.listed > 5)) throw new Error('no postings came back');
    const uniq = new Map();
    for (const j of r.jobs.map(j => finish(c, j)).filter(Boolean)) {
      const k = `${j.title}|${j.location}`; if (!uniq.has(k)) uniq.set(k, j);
    }
    const jobs = [...uniq.values()];
    console.log(`ok    ${c.name.padEnd(28)} ${String(r.listed).padStart(5)} listed ${String(jobs.length).padStart(4)} kept  ${((Date.now() - t0) / 1000).toFixed(1)}s ${r.note || ''}`);
    return { info: { ...info, ok: true, listed: r.listed, matched: jobs.length, checked: new Date().toISOString() }, jobs };
  } catch (e) {
    // Keep yesterday's jobs for up to a week, so one bad day doesn't empty the list.
    const fresh = prev?.checked && Date.now() - new Date(prev.checked) < 7 * 864e5;
    console.log(`FAIL  ${c.name.padEnd(28)} ${e.message}${fresh ? ` (keeping ${mine.length} earlier jobs)` : ''}`);
    return { info: { ...info, ok: false, error: e.message, listed: prev?.listed || 0, matched: fresh ? mine.length : 0, checked: prev?.checked }, jobs: fresh ? mine : [] };
  }
});

const jobs = results.flatMap(r => r.jobs), info = results.map(r => r.info), good = info.filter(c => c.ok).length;
console.log(`\n${jobs.length} jobs from ${good} of ${info.length} companies`);
if (good < info.length / 2) { console.error('More than half the companies failed, so the saved list was left alone.'); process.exit(1); }
await mkdir(new URL('./', OUT), { recursive: true });
const tmp = new URL('jobs.json.tmp', OUT);
const list = { updated: new Date().toISOString(), companies: info, jobs };
await writeFile(tmp, JSON.stringify(list));
await writeFile(new URL('site/today.html', ROOT), todayPage(list));
await rename(tmp, OUT);
