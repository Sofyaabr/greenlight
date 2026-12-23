// Writes site/today.html: a plain page of new jobs, with no scripts, for an assistant or a person to read.
import { ROLES, LEVELS } from '../site/roles.js';

const CODES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => CODES[c]);
const name = (list, id) => list.find(x => x.id === id)?.name || id;
const age = (d, today) => Math.round((new Date(today) - new Date(d)) / 864e5);

// New means posted in the last 3 days, or newly spotted by us even though the company dated it earlier.
export const isFresh = (j, today) => (j.posted && age(j.posted, today) <= 3) || (!!j.late && age(j.firstSeen, today) <= 2);

const pay = p => {
  if (!p) return 'not listed';
  if (p.hourly) return `$${p.hourly.join(' to $')} an hour`;
  return `$${p.min.toLocaleString('en-US')} to $${p.max.toLocaleString('en-US')} a year`;
};

export function todayPage({ jobs, companies, updated }) {
  const today = updated.slice(0, 10);
  const star = new Set(companies.filter(c => c.star).map(c => c.name));
  const list = jobs.filter(j => isFresh(j, today)).sort((a, b) =>
    star.has(b.company) - star.has(a.company) || (b.posted || '').localeCompare(a.posted || '') || a.company.localeCompare(b.company));
  const down = companies.filter(c => !c.ok).map(c => c.name);
  const row = j => `<article><h2><a href="${esc(j.url)}">${esc(j.title)}</a></h2>
<p><b>${esc(j.company)}</b>${star.has(j.company) ? ' (priority company)' : ''}, ${esc(j.location)}${j.remote ? ', remote possible' : ''}<br>
Pay: ${esc(pay(j.pay))}. Posted: ${esc(j.posted || 'unknown')}. Level: ${esc(name(LEVELS, j.level))}. Type: ${esc(name(ROLES, j.role))}.<br>
Skills it names: ${esc((j.skills || []).join(', ') || 'none found')}.</p>
<p>${esc(j.desc.replace(/\s+/g, ' ').slice(0, 1200))}${j.desc.length > 1200 ? '…' : ''}</p></article>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>New jobs, ${today}</title>
<style>body{font:16px/1.55 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 18px;color-scheme:light dark}h2{font-size:18px;margin:28px 0 4px}p{margin:6px 0}article{border-top:1px solid #8884}</style>
</head><body>
<h1>New finance jobs in entertainment</h1>
<p>List updated: ${today}. ${list.length} new jobs from the last 3 days, out of ${jobs.length} open.${down.length ? ` Not checked today: ${esc(down.join(', '))}.` : ''} Priority companies come first. <a href="./">Open Greenlight</a></p>
${list.map(row).join('\n') || '<p>No new jobs in the last 3 days.</p>'}
</body></html>
`;
}
