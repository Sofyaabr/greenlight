// Matching. Every point given is recorded as a plain-English reason.
import { ROLES, LEVELS } from './roles.js';
import { SKILL_NAMES, coverage } from './skills.js';

export const DEFAULT_PREFS = {
  ready: false,
  roles: { production: 'top', royalties: 'open', deals: 'open', fpa: 'top', accounting: 'open', revenue: 'open', strategy: 'top', bizops: 'open', analytics: 'open' },
  levels: [], places: [], remote: true,
  skills: [], avoid: [], minPay: 0, school: '',
  stars: null, // null = use the defaults from companies.json
};

const roleName = Object.fromEntries(ROLES.map(r => [r.id, r.name]));
const levelIdx = Object.fromEntries(LEVELS.map((l, i) => [l.id, i]));
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const hasWord = (text, w) => new RegExp(`(^|[^a-z0-9])${esc(w.toLowerCase())}`, 'i').test(text);
export const band = s => (s >= 85 ? 'strong' : s >= 65 ? 'good' : 'maybe');

const known = new Set(SKILL_NAMES);
const mentions = (job, text, s) => (known.has(s) && job.skills ? job.skills.includes(s) : hasWord(text, s));
// Most a job can earn for each thing. With a résumé on file, the résumé counts most.
const MAX = { plain: { role: 35, level: 20, company: 20, skills: 15, fresh: 10 }, resume: { role: 28, level: 14, company: 14, skills: 36, fresh: 8 } };

// `weigh` (from skillWeights) switches on résumé matching.
// Returns null when the job breaks one of the person's must-haves.
export function scoreJob(job, p, starred, { weigh = null, now = Date.now() } = {}) {
  const want = p.roles[job.role] || 'open';
  if (want === 'skip') return null;
  const inPlace = job.metros.some(m => p.places.includes(m));
  if (p.places.length && !inPlace && !(p.remote && job.remote)) return null;
  if (p.avoid.some(w => hasWord(job.title, w))) return null;

  let gap = 0;
  if (p.levels.length) {
    gap = Math.min(...p.levels.map(l => Math.abs(levelIdx[l] - levelIdx[job.level])));
    // Internships only show if asked for, and vice versa.
    if (gap > 1 || (gap && (job.level === 'intern' || p.levels.every(l => l === 'intern')))) return null;
  }

  const why = [], M = weigh ? MAX.resume : MAX.plain, part = (m, f) => Math.round(m * f);
  const add = (pts, max, text) => why.push({ pts, max, text });
  add(part(M.role, want === 'top' ? 1 : 0.65), M.role, `${roleName[job.role]}: ${want === 'top' ? 'a top pick for you' : 'a type you’re open to'}`);
  if (!p.levels.length) add(part(M.level, 0.7), M.level, 'No level chosen in your preferences');
  else add(part(M.level, gap ? 0.5 : 1), M.level, gap ? 'One step away from your level' : 'Right at your level');
  add(part(M.company, starred ? 1 : 0.4), M.company, starred ? `${job.company} is a priority company` : `${job.company} isn’t starred as a priority`);

  const text = job.title + ' ' + job.desc;
  const hits = p.skills.filter(s => mentions(job, text, s));
  let fit = null;
  if (weigh) {
    fit = coverage(job, p.skills, weigh);
    // Nobody covers everything a posting lists, so 60% coverage earns full marks.
    const f = Math.min(1, fit.share / 0.6);
    add(part(M.skills, f), M.skills, fit.has.length ? `You have ${fit.has.length} of the ${job.skills.length} skills it names` : 'None of the skills it names are on your résumé');
  } else if (!p.skills.length) add(8, 15, 'No skills added yet');
  else {
    const need = Math.min(4, p.skills.length);
    add(Math.round(15 * Math.min(1, hits.length / need)), 15, hits.length ? `Mentions ${hits.slice(0, 5).join(', ')}` : 'Doesn’t mention your skills');
  }
  const age = Math.floor((now - new Date(job.posted || job.firstSeen)) / 864e5);
  if (age <= 7) add(M.fresh, M.fresh, 'Posted in the last week');
  else if (age <= 21) add(part(M.fresh, 0.6), M.fresh, 'Posted in the last three weeks');
  else if (age <= 45) add(part(M.fresh, 0.3), M.fresh, 'Posted over three weeks ago');
  else add(0, M.fresh, 'Posted a while ago, so it may be nearly filled');
  const bad = p.avoid.filter(w => hasWord(job.desc, w));
  if (bad.length) add(-15, 0, `Mentions ${bad.join(', ')}, which you’d rather avoid`);
  if (p.minPay && job.pay && job.pay.max < p.minPay) add(-15, 0, 'Pays below your minimum');

  const score = Math.max(0, Math.min(100, why.reduce((a, w) => a + w.pts, 0)));
  return { score, band: band(score), why, fit };
}
