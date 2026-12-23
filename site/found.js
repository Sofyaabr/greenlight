// Reads the list of jobs that Claude hands back after searching Indeed.
import { roleOf, levelOf, placeOf, tidyPlace } from './roles.js';
import { skillsIn } from './skills.js';

export const foundPrompt = (searches, places, remote) => `Search Indeed for jobs using the Indeed connector. If it isn't connected, tell me how to connect it and stop there.

Run these searches${places.length ? ` in ${places.join(' and ')}` : ' across the US'}${remote ? ', plus remote' : ''}, and keep postings from about the last two weeks:
${searches.map(s => `- ${s}`).join('\n')}

Keep only jobs at entertainment companies: film, TV, streaming, music, live events, sports, games, talent agencies. Then give me the results as one JSON code block and nothing else, in this format:

[{"title": "", "company": "", "location": "City, ST", "url": "", "posted": "YYYY-MM-DD", "payMin": null, "payMax": null, "description": "main duties and requirements in a few sentences"}]

Copy titles, links and pay exactly as Indeed gives them. Use null for anything it doesn't show. Don't guess.`;

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const hash = s => { let x = 5381; for (const c of s) x = ((x * 33) ^ c.charCodeAt(0)) >>> 0; return x.toString(36); };

export function parseFound(text, today) {
  const from = text.indexOf('['), to = text.lastIndexOf(']');
  let list; try { list = JSON.parse(text.slice(from, to + 1)); } catch { return null; }
  if (from < 0 || !Array.isArray(list)) return null;
  const jobs = [], skipped = [];
  for (const r of list) {
    const title = str(r?.title, 200), company = str(r?.company, 120), url = str(r?.url, 2000), role = roleOf(title);
    if (!title || !company || !/^https?:\/\//i.test(url) || !role) { skipped.push(title || 'Untitled'); continue; }
    const place = placeOf(str(r.location, 200)), min = +r.payMin, max = +r.payMax || min;
    const hourly = min > 0 && max <= 300;
    jobs.push({ id: `found:${hash(`${title}|${company}|${str(r.location, 200)}`.toLowerCase())}`, title, company, url, role, level: levelOf(title), location: tidyPlace(str(r.location, 200)) || 'See listing',
      metros: place.metros, remote: place.remote, posted: /^\d{4}-\d\d-\d\d$/.test(r.posted) && !isNaN(new Date(r.posted)) ? r.posted : null, firstSeen: today,
      pay: min > 0 ? (hourly ? { min: min * 2080, max: max * 2080, hourly: [min, max] } : { min, max }) : null, desc: str(r.description, 9000), skills: skillsIn(`${title}\n${str(r.description, 9000)}`), source: 'Indeed' });
  }
  return { jobs, skipped };
}
