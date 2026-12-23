import { ROLES, LEVELS, METROS, levelOf, roleOf } from './roles.js';
import { DEFAULT_PREFS, scoreJob } from './score.js';
import { skillsIn, skillWeights } from './skills.js';
import { readResume, ResumeError } from './resume.js';
import { foundPrompt, parseFound } from './found.js';
import { peopleLinks, interviewPrompt } from './prep.js';

// ---------- small helpers ----------
const $ = s => document.querySelector(s);
// Builds elements. Text always goes in as text, so a job posting can't inject markup.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(k => k != null && k !== false && k !== ''));
  return e;
}
const DAY = 864e5;
const iso = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const daysSince = d => Math.round((new Date(iso() + 'T12:00') - new Date(d + 'T12:00')) / DAY);
const ago = d => { const n = daysSince(d); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : `${Math.round(n / 30)} months ago`; };
const nice = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const pay = p => !p ? null : p.hourly ? `$${p.hourly.join('–$')} an hour` : `$${Math.round(p.min / 1000)}k–$${Math.round(p.max / 1000)}k`;
const roleName = id => ROLES.find(r => r.id === id)?.name || 'Other';
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : null;

let toastTimer;
function toast(msg, label, act) {
  clearTimeout(toastTimer);
  // An open dialog covers the page, so the message has to sit inside it to be seen.
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append($('#toast'));
  $('#toast').replaceChildren(h('div', {}, msg, label && h('button', { onclick: () => { $('#toast').replaceChildren(); act(); } }, label)));
  toastTimer = setTimeout(() => $('#toast').replaceChildren(), 7000);
}

// ---------- saved state (stays in this browser) ----------
const KEY = 'greenlight.v1';
const blank = () => ({ prefs: structuredClone(DEFAULT_PREFS), apps: {}, hidden: {}, found: [], resume: null, backedUp: null });
function tidy(s) {
  const b = blank(), p = s?.prefs || {};
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), arr = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []);
  const apps = Object.fromEntries(Object.entries(obj(s?.apps)).filter(([, a]) => a && STAGES.some(x => x.id === a.stage) && a.title));
  return { prefs: { ...b.prefs, ...p, roles: { ...b.prefs.roles, ...obj(p.roles) }, levels: arr(p.levels), places: arr(p.places), skills: arr(p.skills), avoid: arr(p.avoid), minPay: +p.minPay || 0, school: typeof p.school === 'string' ? p.school : '', stars: Array.isArray(p.stars) ? arr(p.stars) : null },
    apps, hidden: obj(s?.hidden), found: (Array.isArray(s?.found) ? s.found : []).filter(j => j?.id && j.title && j.company && Array.isArray(j.metros) && typeof j.desc === 'string' && daysSince(j.firstSeen) <= 30), resume: typeof s?.resume?.text === 'string' ? { name: String(s.resume.name || 'Résumé'), text: s.resume.text.slice(0, 40000), skills: arr(s.resume.skills), added: s.resume.added || iso() } : null, backedUp: s?.backedUp || null };
}
const STAGES = [
  { id: 'saved', name: 'Saved' }, { id: 'applied', name: 'Applied' }, { id: 'interview', name: 'Interviewing' },
  { id: 'offer', name: 'Offer' }, { id: 'closed', name: 'Closed' },
];
let S;
try { S = tidy(JSON.parse(localStorage.getItem(KEY))); } catch { S = blank(); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('This browser is blocking storage, so changes won’t be kept.'); }
}
// Two open tabs stay in step instead of overwriting each other.
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { S = tidy(JSON.parse(e.newValue)); render(); } });

// ---------- data ----------
let D = { jobs: [], companies: [], updated: null }, byId = new Map(), weights = null;
const stars = () => new Set(S.prefs.stars || D.companies.filter(c => c.star).map(c => c.name));
const same = j => `${j.company}|${j.title}`.toLowerCase();
// Jobs brought in from Indeed, minus any we already read from the company itself.
function allJobs() { const have = new Set(D.jobs.map(same)); return D.jobs.concat(S.found.filter(j => !have.has(same(j)))); }
function ranked() {
  const st = stars(), out = [], weigh = S.resume ? (weights ||= skillWeights(D.jobs)) : null;
  for (const j of allJobs()) { const m = scoreJob(j, S.prefs, st.has(j.company), { weigh }); if (m) out.push({ j, ...m }); }
  const by = ui.sort === 'new' ? (a, b) => (b.j.posted || b.j.firstSeen).localeCompare(a.j.posted || a.j.firstSeen) : ui.sort === 'resume' && weigh ? (a, b) => b.fit.share - a.fit.share : () => 0;
  return out.sort((a, b) => by(a, b) || b.score - a.score || (b.j.posted || b.j.firstSeen).localeCompare(a.j.posted || a.j.firstSeen));
}
const isNew = j => daysSince(j.posted || j.firstSeen) <= 7;

// ---------- navigation ----------
const ui = { tab: 'matches', sort: 'best', list: 'todo', q: '', company: '', sel: null };
function go(tab) { ui.tab = tab; $('#main').scrollTop = 0; scrollTo(0, 0); render(); }
function render() {
  const live = Object.values(S.apps).filter(a => a.stage !== 'closed').length;
  const tabs = [['matches', 'Matches'], ['apps', 'Applications', live], ['prefs', 'Preferences']];
  $('#nav').hidden = !S.prefs.ready;
  $('#nav').replaceChildren(...tabs.map(([id, name, n]) => h('button', { 'aria-current': ui.tab === id ? 'page' : null, onclick: () => go(id) }, name, n ? h('span', { class: 'n' }, String(n)) : null)));
  if (!S.prefs.ready || ui.tab === 'prefs') viewPrefs(); else if (ui.tab === 'apps') viewApps(); else viewMatches();
}

// ---------- matches ----------
function visible() {
  const all = ranked().filter(m => !S.apps[m.j.id]);
  const q = ui.q.trim().toLowerCase();
  return all.filter(({ j }) => (ui.list === 'hidden' ? S.hidden[j.id] : !S.hidden[j.id]) && (ui.list !== 'new' || isNew(j))
    && (!ui.company || j.company === ui.company) && (!q || `${j.title} ${j.company} ${j.location} ${j.team || ''}`.toLowerCase().includes(q)));
}
const BANDS = [['strong', 'Strong match', 'apply to these first'], ['good', 'Good match', 'worth a look'], ['maybe', 'Possible', 'a stretch']];

function viewMatches() {
  const wrap = h('div', { class: 'matches' + (ui.open ? ' open' : '') });
  const rows = h('div', { class: 'rows' }), detail = h('section', { class: 'detail', 'aria-label': 'Job details' });
  const cos = [...new Set(allJobs().map(j => j.company))].sort();
  const seg = h('div', { class: 'seg' }), foot = h('div', { class: 'foot' });
  const draw = () => {
    seg.replaceChildren(...[['todo', 'All matches'], ['new', 'New this week'], ['hidden', 'Hidden']].map(([id, n]) =>
      h('button', { 'aria-pressed': String(ui.list === id), onclick: () => { ui.list = id; ui.sel = null; draw(); } }, n)));
    const v = visible();
    if (!v.some(m => m.j.id === ui.sel)) ui.sel = v[0]?.j.id || null;
    if (!v.length) {
      const filtered = ui.q || ui.company;
      rows.replaceChildren(h('div', { class: 'empty' }, h('p', {}, filtered ? 'No matches for that search.' : ui.list === 'hidden' ? 'Jobs you hide will show up here.' : ui.list === 'new' ? 'Nothing new this week. All matches has the rest.' : 'No jobs fit your preferences right now.'),
        filtered ? h('button', { class: 'btn', onclick: () => { ui.q = ui.company = ''; render(); } }, 'Clear search') : ui.list === 'todo' ? h('button', { class: 'btn', onclick: () => go('prefs') }, 'Widen my preferences') : null));
    } else if (ui.sort !== 'best') rows.replaceChildren(...v.map(row));
    else rows.replaceChildren(...BANDS.flatMap(([id, name, hint]) => {
      const g = v.filter(m => m.band === id);
      return g.length ? [h('div', { class: 'group' }, `${name} (${g.length})`, h('span', { class: 'soft', style: 'font-weight:400' }, hint)), ...g.map(row)] : [];
    }));
    const m = v.find(m => m.j.id === ui.sel);
    detail.replaceChildren(m ? jobDetail(m) : h('p', { class: 'empty' }, 'Pick a job to see the details.'));
    detail.scrollTop = 0;
    const down = D.companies.filter(c => !c.ok), stale = D.updated ? daysSince(iso(new Date(D.updated))) : 0;
    foot.replaceChildren(stale > 3 ? h('div', { style: 'color:var(--amber);font-weight:600' }, `This list hasn’t updated in ${stale} days, so some jobs may be gone.`) : '', `${D.companies.length - down.length} of ${D.companies.length} companies checked ${D.updated ? ago(iso(new Date(D.updated))) : ''}. `, h('button', { onclick: companiesDialog }, 'See companies'), ' · ', h('button', { onclick: elsewhereDialog }, 'Search LinkedIn, Indeed, Handshake'));
  };
  const row = m => h('button', { class: 'job', 'data-id': m.j.id, 'aria-current': m.j.id === ui.sel ? 'true' : null, onclick: () => { ui.sel = m.j.id; ui.open = true; wrap.classList.add('open'); const y = rows.scrollTop; ui.y = scrollY; draw(); rows.scrollTop = y; if (innerWidth <= 820) scrollTo(0, 0); } },
    h('span', { class: `lamp ${m.band}`, 'aria-hidden': 'true' }), h('b', {}, m.j.title), ui.sort === 'resume' && m.fit ? h('span', { class: 'score', title: 'Share of this job’s skills found on your résumé' }, `${Math.round(m.fit.share * 100)}%`) : h('span', { class: 'score', title: 'Match score out of 100' }, String(m.score)),
    h('span', { class: 'meta' }, m.j.company, ' · ', shortPlace(m.j)),
    h('span', { class: 'meta' }, isNew(m.j) ? h('span', { class: 'new' }, 'New') : `Posted ${ago(m.j.posted || m.j.firstSeen)}`, m.j.pay ? ` · ${pay(m.j.pay)}` : ''));
  ui.redraw = () => { const y = rows.scrollTop; draw(); rows.scrollTop = y; };
  ui.closeDetail = () => { ui.open = false; wrap.classList.remove('open'); scrollTo(0, ui.y || 0); };
  wrap.append(h('div', { class: 'list' },
    h('div', { class: 'tools' }, seg, h('div', { class: 'row' },
      h('input', { type: 'search', placeholder: 'Search title or place', 'aria-label': 'Search matches', value: ui.q, oninput: e => { ui.q = e.target.value; draw(); } }),
      h('select', { 'aria-label': 'Company', onchange: e => { ui.company = e.target.value; draw(); } }, h('option', { value: '' }, 'All companies'), cos.map(c => h('option', { value: c, selected: ui.company === c }, c)))),
      h('select', { 'aria-label': 'Sort by', onchange: e => { ui.sort = e.target.value; ui.sel = null; draw(); } }, [['best', 'Sort: best match'], S.resume && ['resume', 'Sort: closest to my résumé'], ['new', 'Sort: newest']].filter(Boolean).map(([v, n]) => h('option', { value: v, selected: ui.sort === v }, n)))),
    rows, foot), detail);
  $('#main').replaceChildren(wrap);
  draw();
}
const shortPlace = j => { const p = j.location.split(';').map(s => s.trim()).filter(Boolean); return (p[0] || 'See listing') + (p.length > 1 ? ` +${p.length - 1}` : ''); };

function setStage(j, stage) {
  const a = S.apps[j.id] ||= { title: j.title, company: j.company, url: j.url, location: j.location, pay: j.pay, role: j.role, posted: j.posted, desc: j.desc, added: iso(), log: [] };
  a.stage = stage; a.log.push([stage, iso()]);
  if (stage !== 'saved' && !a.applied) a.applied = iso();
  delete S.hidden[j.id]; save();
}
function jobDetail(m) {
  const { j } = m, hidden = S.hidden[j.id];
  const move = (stage, msg) => { const was = structuredClone(S.hidden); setStage(j, stage); if (ui.open) ui.closeDetail(); render(); toast(msg, 'Undo', () => { delete S.apps[j.id]; S.hidden = was; save(); render(); }); };
  return h('div', {},
    h('button', { class: 'btn back', onclick: ui.closeDetail }, '← All matches'),
    h('h1', {}, j.title),
    h('p', { style: 'margin-top:4px' }, j.company, j.team && j.team !== j.company ? ` (${j.team})` : ''),
    h('div', { class: 'facts' }, h('span', {}, j.location), h('span', {}, pay(j.pay) || 'Pay not listed'), h('span', {}, `Posted ${ago(j.posted || j.firstSeen)}`), j.source ? h('span', {}, `Found on ${j.source}`) : null),
    h('div', { class: 'actions' },
      h('a', { class: 'btn go', href: safeUrl(j.url), target: '_blank', rel: 'noopener noreferrer' }, 'Open listing'),
      h('button', { class: 'btn', onclick: () => move('applied', 'Moved to Applied.') }, 'I applied'),
      h('button', { class: 'btn', onclick: () => move('saved', 'Saved to Applications.') }, 'Save'),
      h('button', { class: 'btn', onclick: () => copyPrompt(j) }, 'Copy résumé prompt'),
      h('button', { class: 'btn', onclick: () => peopleDialog(j.company) }, 'Who do I know there?'),
      h('button', { class: 'btn plain', onclick: () => {
        if (hidden) delete S.hidden[j.id]; else S.hidden[j.id] = iso();
        save(); if (ui.open) ui.closeDetail(); ui.redraw();
        if (!hidden) toast('Hidden.', 'Undo', () => { delete S.hidden[j.id]; save(); render(); });
      } }, hidden ? 'Unhide' : 'Not for me')),
    h('div', { class: 'why' },
      h('h2', {}, h('span', { class: `lamp ${m.band}` }), `${BANDS.find(b => b[0] === m.band)[1]}, ${m.score} out of 100`),
      h('ul', {}, m.why.map(w => h('li', {}, h('span', {}, w.text), h('span', {}, w.max ? `${w.pts} of ${w.max}` : String(w.pts).replace('-', '−'))))),
      m.fit && j.skills?.length ? h('div', { class: 'gap' }, m.fit.has.length ? h('p', {}, h('b', {}, 'You have: '), m.fit.has.join(', ')) : null,
        m.fit.missing.length ? h('p', {}, h('b', {}, 'It also asks for: '), m.fit.missing.join(', ')) : null,
        m.fit.missing.length ? h('p', { class: 'small soft' }, 'If you have any of these, add them to your résumé in your own words.') : null)
        : !S.resume ? h('p', { class: 'small soft', style: 'margin-top:10px' }, h('button', { class: 'link', onclick: () => go('prefs') }, 'Add your résumé'), ' to see how it lines up with this job.') : null),
    h('div', { class: 'desc' }, j.desc));
}

async function copyPrompt(j) {
  const text = `I'm applying for the job below. ${S.resume ? 'My résumé is at the end.' : 'My résumé is attached or pasted after this message.'}

1. Tell me honestly how well I fit, including the biggest gap.
2. Suggest specific edits to my résumé for this job: which bullets to move up, reword, or cut. Use the posting's own terms where they truthfully describe my work.
3. Draft a short cover note of about 150 words.

Only use experience that is actually in my résumé. If something important is missing, ask me about it instead of filling it in.

JOB: ${j.title} at ${j.company}
LOCATION: ${j.location || 'not listed'}

${j.desc || ''}${S.resume ? `\n\nMY RÉSUMÉ\n${S.resume.text}` : ''}`;
  try { await navigator.clipboard.writeText(text); toast(S.resume ? 'Copied with your résumé. Paste it into Claude.' : 'Copied. Paste it into Claude along with your résumé.'); }
  catch { const d = dialog('Copy this prompt', h('textarea', { rows: 12, readonly: true, value: text })); d.querySelector('textarea').select(); }
}

function peopleDialog(company) {
  const box = h('div', {}), draw = () => box.replaceChildren(...peopleLinks(company, S.prefs.school).map(l => h('div', { class: 'role' }, h('div', {}, h('b', { style: 'font-weight:600' }, l.name), h('div', { class: 'small soft' }, l.hint)),
    h('a', { class: 'btn small', href: l.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Search LinkedIn: ${l.name}` }, 'Search LinkedIn'))));
  draw();
  const d = dialog(`Who do I know at ${company}?`, h('p', { class: 'soft small' }, 'A referral can get your application a closer look, so check before you apply. These open LinkedIn searches, so sign in there first. Some results may be people who used to work there.'),
    field('Your school (optional)', h('input', { value: S.prefs.school, placeholder: 'As it appears on LinkedIn', oninput: e => { S.prefs.school = e.target.value.slice(0, 120); save(); draw(); }, onkeydown: e => { if (e.key === 'Enter') e.preventDefault(); } })),
    box, h('div', { class: 'end' }, h('button', { type: 'button', class: 'btn go', onclick: () => d.close() }, 'Done')));
}
async function copyInterview(a, notes) {
  const asks = skillsIn(`${a.title}\n${a.desc || ''}`), have = new Set(S.prefs.skills);
  const text = interviewPrompt(a, { has: asks.filter(s => have.has(s)), missing: asks.filter(s => !have.has(s)), resume: S.resume?.text, notes });
  const inside = [S.resume && 'your résumé', notes.trim() && 'your notes'].filter(Boolean).join(' and ');
  try { await navigator.clipboard.writeText(text); toast(`Copied${inside ? ` with ${inside}` : ''}. Paste it into Claude${S.resume ? '' : ' along with your résumé'}.`); }
  catch { const d = dialog('Copy this prompt', h('textarea', { rows: 12, readonly: true, value: text })); d.querySelector('textarea').select(); }
}

// Sites that don't allow automated reading get a ready-made search instead.
const ASK = { production: 'production accountant', royalties: 'participations analyst', deals: 'business affairs coordinator', fpa: 'financial analyst', accounting: 'accountant', revenue: 'pricing analyst', strategy: 'corporate strategy', bizops: 'business operations', analytics: 'business analyst' };
const CITY = { la: 'Los Angeles, CA', nyc: 'New York, NY', sf: 'San Francisco, CA', orlando: 'Orlando, FL', atlanta: 'Atlanta, GA', nashville: 'Nashville, TN', vegas: 'Las Vegas, NV', chicago: 'Chicago, IL', miami: 'Miami, FL', seattle: 'Seattle, WA', philly: 'Philadelphia, PA', sandiego: 'San Diego, CA', denver: 'Denver, CO', bristol: 'Bristol, CT', texas: 'Texas' };
const elsewhere = (role, place) => {
  const q = encodeURIComponent(`${ASK[role]} entertainment`), l = encodeURIComponent(CITY[place] || 'United States');
  return { LinkedIn: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${l}&f_TPR=r604800`, Indeed: `https://www.indeed.com/jobs?q=${q}&l=${l}&fromage=7`, Handshake: `https://app.joinhandshake.com/job-search?query=${q}` };
};
function elsewhereDialog() {
  const top = ROLES.filter(r => S.prefs.roles[r.id] === 'top'), roles = top.length ? top : ROLES.filter(r => S.prefs.roles[r.id] === 'open');
  let place = S.prefs.places[0] || '';
  const box = h('div', {});
  const draw = () => box.replaceChildren(...roles.map(r => h('div', { class: 'role' }, h('div', {}, h('b', { style: 'font-weight:600' }, r.name), h('div', { class: 'small soft' }, `“${ASK[r.id]} entertainment”`)),
    h('div', { class: 'chips' }, Object.entries(elsewhere(r.id, place)).map(([n, u]) => h('a', { class: 'btn small', href: u, target: '_blank', rel: 'noopener noreferrer' }, n))))));
  draw();
  const d = dialog('Search other sites', h('p', { class: 'soft small' }, 'These open a search for you on each site. LinkedIn and Indeed show the past week. Handshake needs a student or alumni login.'),
    S.prefs.places.length > 1 ? field('Where', h('select', { onchange: e => { place = e.target.value; draw(); } }, S.prefs.places.map(p => h('option', { value: p }, CITY[p] || p)))) : null,
    box,
    h('div', { class: 'why', style: 'margin:0' }, h('h2', { style: 'margin-bottom:4px' }, 'Let Claude search Indeed for you'),
      h('p', { class: 'small soft', style: 'margin-bottom:12px' }, 'Claude has an Indeed connector. Copy this request into Claude, then paste its answer here and the jobs get ranked with the rest.'),
      h('div', { class: 'chips' }, h('button', { type: 'button', class: 'btn', onclick: async () => { const t = foundPrompt(roles.map(r => `${ASK[r.id]} entertainment`), S.prefs.places.map(p => CITY[p] || p), S.prefs.remote); try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into Claude.'); } catch { d.close(); dialog('Copy this request', h('textarea', { rows: 12, readonly: true, value: t })); } } }, 'Copy request'),
        h('button', { type: 'button', class: 'btn', onclick: () => { d.close(); importDialog(); } }, 'Paste Claude’s answer'))),
    h('div', { class: 'end' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Done'), h('button', { type: 'button', class: 'btn go', onclick: () => { d.close(); editApp(null); } }, 'Add a job I found')));
}

function importDialog() {
  const box = h('textarea', { rows: 9, placeholder: 'Paste the whole answer here' }), err = h('p', { class: 'small', style: 'color:var(--red)', role: 'alert' });
  const d = dialog('Paste Claude’s answer', box, err, h('div', { class: 'end' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'button', class: 'btn go', onclick: () => {
    const r = parseFound(box.value, iso());
    if (!r) { err.textContent = 'There’s no job list in that text. Copy Claude’s full answer, including the square brackets.'; return; }
    if (!r.jobs.length) { err.textContent = r.skipped.length ? 'None of those were finance-related jobs with a working link.' : 'That list is empty.'; return; }
    const known = new Set(S.found.map(j => j.id)), fresh = r.jobs.filter(j => !known.has(j.id));
    S.found.push(...fresh); save(); d.close(); go('matches');
    const fit = new Set(ranked().map(m => m.j.id)), n = fresh.filter(j => fit.has(j.id)).length;
    toast(`Added ${plural(fresh.length, 'job')}, ${n} fit your preferences.${r.skipped.length ? ` Skipped ${r.skipped.length} that weren’t a fit for finance.` : ''}`);
  } }, 'Add jobs')));
}

// ---------- applications ----------
const FOLLOW = 7;
function dueText(a) {
  if (a.stage === 'closed') return null;
  if (a.nextDate) { const n = -daysSince(a.nextDate); if (n <= 1) return `${a.next || 'Next step'} ${n < 0 ? `was due ${nice(a.nextDate)}` : n ? 'tomorrow' : 'today'}`; return null; }
  if (a.stage === 'applied' && a.applied && daysSince(a.applied) >= FOLLOW) return `Applied ${ago(a.applied)}, time to follow up`;
  return null;
}
function viewApps() {
  const list = Object.entries(S.apps), due = list.filter(([, a]) => dueText(a));
  const page = h('div', { class: 'page' }, h('div', { class: 'head' }, h('h1', {}, 'Applications'), h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: elsewhereDialog }, 'Search other sites'), h('button', { class: 'btn', onclick: () => editApp(null) }, 'Add a job'))));
  if (due.length) page.append(h('div', { class: 'nudge' }, h('b', {}, `${plural(due.length, 'thing')} to do`), due.slice(0, 4).map(([id, a]) => h('button', { onclick: () => editApp(id) }, `${a.company}: ${dueText(a)}`)), due.length > 4 ? h('span', { class: 'soft' }, `and ${due.length - 4} more`) : null));
  if (list.length >= 3 && (!S.backedUp || daysSince(S.backedUp) > 30)) page.append(h('div', { class: 'nudge' }, 'These only exist in this browser. Keep a copy somewhere safe.', h('button', { onclick: () => { backup(); render(); } }, 'Download a backup')));
  if (!list.length) page.append(h('div', { class: 'empty' }, h('p', {}, 'When you save a job or mark it as applied, it lands here. You can also add one you found on LinkedIn or through a friend.'), h('button', { class: 'btn go', onclick: () => go('matches') }, 'Browse matches')));
  else page.append(h('div', { class: 'board' }, STAGES.map(st => {
    const mine = list.filter(([, a]) => a.stage === st.id).sort((x, y) => (y[1].applied || y[1].added).localeCompare(x[1].applied || x[1].added));
    const col = h('section', { class: 'col', 'aria-label': st.name,
      ondragover: e => { e.preventDefault(); col.classList.add('over'); }, ondragleave: e => { if (!col.contains(e.relatedTarget)) col.classList.remove('over'); },
      ondrop: e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'), a = S.apps[id]; if (a && a.stage !== st.id) { a.stage = st.id; a.log = [...(a.log || []), [st.id, iso()]]; if (st.id !== 'saved' && st.id !== 'closed' && !a.applied) a.applied = iso(); save(); } render(); } },
      h('h2', {}, st.name, h('span', { class: 'soft' }, String(mine.length))),
      mine.map(([id, a]) => h('button', { class: 'card', draggable: 'true', ondragstart: e => e.dataTransfer.setData('text/plain', id), onclick: () => editApp(id) },
        h('b', {}, a.title), h('span', { class: 'small soft' }, a.company),
        h('div', { class: 'small ' + (dueText(a) ? 'due' : 'soft') }, dueText(a) || (a.nextDate ? `${a.next || 'Next step'} ${nice(a.nextDate)}` : a.applied ? `Applied ${nice(a.applied)}` : `Saved ${nice(a.added)}`)),
        a.stage === 'saved' && gone(id) ? h('div', { class: 'small due' }, 'Listing has closed') : null)));
    return col;
  })), stats(list.map(x => x[1])));
  $('#main').replaceChildren(page);
}
// Only says a listing closed if we actually read that company's board and it was missing.
const gone = id => { const a = S.apps[id]; return !/^(own|found):/.test(id) && !byId.has(id) && !!D.companies.find(c => c.name === a.company)?.ok; };

const reached = a => ['interview', 'offer'].includes(a.stage) || (a.log || []).some(([s]) => s === 'interview' || s === 'offer');
function stats(apps) {
  const sent = apps.filter(a => a.applied), box = h('section', { class: 'stats' }, h('h2', {}, 'What’s working'));
  if (sent.length < 5) { box.append(h('p', { class: 'soft small', style: 'margin-top:4px' }, `After 5 applications, this shows which kinds of jobs and which résumé get you interviews. You’re at ${sent.length}.`)); return box; }
  const rows = [], add = (label, list) => list.length && rows.push([label, list.length, list.filter(reached).length]);
  add('All applications', sent);
  ROLES.forEach(r => add(r.name, sent.filter(a => a.role === r.id)));
  const timed = sent.filter(a => a.posted), quick = a => (new Date(a.applied) - new Date(a.posted)) / DAY <= 3;
  if (timed.length) { add('Applied within 3 days of posting', timed.filter(quick)); add('Applied later than that', timed.filter(a => !quick(a))); }
  [...new Set(sent.map(a => a.resume).filter(Boolean))].forEach(v => add(`Résumé: ${v}`, sent.filter(a => a.resume === v)));
  box.append(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Applied'), h('th', {}, 'Got an interview'))),
    h('tbody', {}, rows.map(([l, n, r]) => h('tr', {}, h('td', {}, l), h('td', {}, String(n)), h('td', {}, n < 5 ? `${r} of ${n}` : `${r} of ${n} (${Math.round(100 * r / n)}%)`))))));
  if (sent.length < 20) box.append(h('p', { class: 'soft small', style: 'margin-top:8px' }, 'Small numbers swing a lot, so treat these as hints for now.'));
  return box;
}

function dialog(title, ...kids) {
  const d = h('dialog', { onclose: () => { if (d.contains($('#toast'))) document.body.append($('#toast')); d.remove(); }, onclick: e => { if (e.target === d) d.close(); } }, h('form', { method: 'dialog' }, h('h1', {}, title), kids));
  document.body.append(d); d.showModal(); return d;
}
const field = (label, input) => h('label', { class: 'f' }, label, input);
function editApp(id) {
  const a = id ? S.apps[id] : { stage: 'saved' };
  const i = {};
  const inp = (k, props = {}) => (i[k] = h('input', { value: a[k] || '', ...props }));
  i.stage = h('select', {}, STAGES.map(s => h('option', { value: s.id, selected: s.id === a.stage }, s.name)));
  i.notes = h('textarea', { value: a.notes || '', placeholder: 'Who you spoke to, what they asked, what to prepare' });
  i.desc = h('textarea', { placeholder: 'Optional. Paste it here to keep a copy and use the résumé prompt.' });
  const versions = [...new Set(Object.values(S.apps).map(x => x.resume).filter(Boolean))];
  const store = () => {
    const title = id ? a.title : i.title.value.trim(), company = id ? a.company : i.company.value.trim();
    if (!title || !company) { (title ? i.company : i.title).focus(); return false; }
    const was = a.stage, next = { ...a, title, company, stage: i.stage.value, resume: i.resume.value.trim(), contact: i.contact.value.trim(), next: i.next.value.trim(), nextDate: i.nextDate.value, applied: i.applied.value, notes: i.notes.value };
    if (!id) Object.assign(next, { url: safeUrl(i.url.value.trim()), role: roleOf(title), level: levelOf(title), desc: i.desc.value.trim(), added: iso(), log: [[next.stage, iso()]] });
    else if (was !== next.stage) next.log = [...(a.log || []), [next.stage, iso()]];
    if (['applied', 'interview', 'offer'].includes(next.stage) && !next.applied) next.applied = iso();
    S.apps[id || `own:${Date.now()}`] = next; save(); render(); return true;
  };
  const d = dialog(id ? a.title : 'Add a job',
    id ? h('p', { class: 'soft', style: 'margin-top:-10px' }, [a.company, a.location, pay(a.pay)].filter(Boolean).join(' · '))
      : [h('div', { class: 'two' }, field('Job title', inp('title')), field('Company', inp('company'))), field('Link', inp('url', { type: 'url', placeholder: 'https://' }))],
    id ? h('div', { class: 'chips' },
      h('button', { type: 'button', class: 'btn', onclick: () => copyInterview(a, i.notes.value) }, 'Copy interview prep'),
      h('button', { type: 'button', class: 'btn', onclick: () => peopleDialog(a.company) }, 'Who do I know there?'),
      a.desc ? h('button', { type: 'button', class: 'btn', onclick: () => copyPrompt(a) }, 'Copy résumé prompt') : null,
      safeUrl(a.url) ? h('a', { class: 'btn', href: a.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open listing') : null) : null,
    id && gone(id) ? h('p', { class: 'small soft' }, 'This listing is no longer on the company’s site. The description is still saved here.') : null,
    h('div', { class: 'two' }, field('Stage', i.stage), field('Date applied', inp('applied', { type: 'date' }))),
    h('div', { class: 'two' }, field('Next step', inp('next', { placeholder: 'Phone screen, follow up…' })), field('When', inp('nextDate', { type: 'date' }))),
    h('div', { class: 'two' }, field('Résumé version', inp('resume', { list: 'versions', placeholder: 'e.g. Production finance' })), field('Contact', inp('contact', { placeholder: 'Name, email' }))),
    h('datalist', { id: 'versions' }, versions.map(v => h('option', { value: v }))),
    field('Notes', i.notes),
    id ? null : field('Job description', i.desc),
    a.desc ? h('details', {}, h('summary', { class: 'soft' }, 'Job description'), h('div', { class: 'desc small', style: 'margin-top:8px' }, a.desc)) : null,
    h('div', { class: 'end' },
      id ? h('button', { type: 'button', class: 'btn plain danger left', onclick: () => { const keep = S.apps[id]; delete S.apps[id]; save(); d.close(); render(); toast('Removed from Applications.', 'Undo', () => { S.apps[id] = keep; save(); render(); }); } }, 'Remove') : null,
      h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'),
      h('button', { type: 'button', class: 'btn go', onclick: () => { if (store()) d.close(); } }, 'Save')));
}

function companiesDialog() {
  const groups = [...new Set(D.companies.map(c => c.group))];
  const d = dialog('Companies we check', h('p', { class: 'soft small' }, 'Read straight from each company’s own careers site. “Fit” counts US jobs in finance-related roles, before your preferences.'),
    groups.map(g => h('div', { class: 'stats', style: 'margin:0' }, h('table', { style: 'margin:0' }, h('thead', {}, h('tr', {}, h('th', { style: 'border:0' }, g), h('th', { style: 'border:0' }, 'Open jobs'), h('th', { style: 'border:0' }, 'Fit'))),
      h('tbody', {}, D.companies.filter(c => c.group === g).map(c => h('tr', {}, h('td', {}, c.name, c.ok ? null : h('div', { class: 'small', style: 'color:var(--amber)' }, 'Couldn’t be read on the last check')), h('td', {}, String(c.listed)), h('td', {}, String(c.matched)))))))),
    h('div', { class: 'end' }, h('button', { type: 'button', class: 'btn go', onclick: () => d.close() }, 'Done')));
}

// ---------- preferences (also the first-visit setup) ----------
const SKILLS = ['Excel', 'Forecasting', 'Budgeting', 'Financial modeling', 'Variance analysis', 'Financial reporting', 'Month-end close', 'GAAP', 'SAP', 'SQL', 'Tableau', 'Power BI', 'Contracts', 'Participations', 'Royalties', 'Production accounting', 'Streaming'];
function resumeBox() {
  const r = S.resume, msg = h('p', { class: 'small', style: 'color:var(--red)', role: 'alert' });
  const file = h('input', { type: 'file', hidden: true, accept: '.pdf,.docx,.txt', onchange: () => take(file.files[0]) });
  const btn = h('button', { type: 'button', class: r ? 'btn' : 'btn go', onclick: () => file.click() }, r ? 'Replace' : 'Choose file');
  const drop = () => { if (S.resume) { const mine = new Set(S.resume.skills); S.prefs.skills = S.prefs.skills.filter(s => !mine.has(s)); } S.resume = null; };
  async function take(f) {
    if (!f) return;
    btn.disabled = true; btn.textContent = 'Reading…'; msg.textContent = '';
    try {
      const text = await readResume(f), found = skillsIn(text);
      drop();
      // Remember only what the résumé added, so removing it leaves hand-picked skills alone.
      S.resume = { name: f.name, text, skills: found.filter(s => !S.prefs.skills.includes(s)), added: iso() };
      S.prefs.skills = [...new Set([...S.prefs.skills, ...found])];
      save(); render(); toast(`Found ${plural(found.length, 'skill')}. Your matches are re-ranked.`);
    } catch (e) { if (!(e instanceof ResumeError)) console.error(e); msg.textContent = e instanceof ResumeError ? e.message : 'That file couldn’t be read. Try a PDF exported from Word or Google Docs.'; btn.disabled = false; btn.textContent = r ? 'Replace' : 'Choose file'; }
    file.value = '';
  }
  const box = h('div', { class: 'drop', ondragover: e => { e.preventDefault(); box.classList.add('over'); }, ondragleave: () => box.classList.remove('over'), ondrop: e => { e.preventDefault(); box.classList.remove('over'); take(e.dataTransfer.files[0]); } },
    h('div', {}, h('b', {}, r ? r.name : 'Drop your résumé here'), h('div', { class: 'small soft' }, r ? `Added ${ago(r.added)}. The skills it mentions are selected below; adjust anything we got wrong.` : 'PDF, Word or text file')),
    h('div', { class: 'chips' }, btn, r ? h('button', { type: 'button', class: 'btn', onclick: secondOpinion }, 'Ask Claude to rank my top 15') : null, r ? h('button', { type: 'button', class: 'btn plain', onclick: () => { const before = structuredClone(S); drop(); if (ui.sort === 'resume') ui.sort = 'best'; save(); render(); toast('Résumé removed.', 'Undo', () => { S = before; save(); render(); }); } }, 'Remove') : null), file);
  return [box, msg];
}
async function secondOpinion() {
  const top = ranked().filter(m => !S.hidden[m.j.id] && !S.apps[m.j.id]).slice(0, 15);
  if (!top.length) return toast('No matches to compare yet.');
  const text = `Here are my résumé and ${top.length} job postings. Rank the jobs by how realistic and worthwhile each is for me, based only on what the résumé shows. For each, give one line on why and one on the biggest gap. Then name the three to apply to first, and any where I'm clearly over- or under-qualified.

MY RÉSUMÉ
${S.resume.text}

${top.map(({ j }, i) => `JOB ${i + 1}: ${j.title} at ${j.company} (${j.location}${j.pay ? `, ${pay(j.pay)}` : ''})\n${j.desc.slice(0, 1800)}`).join('\n\n')}`;
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into Claude.'); } catch { dialog('Copy this request', h('textarea', { rows: 12, readonly: true, value: text })); }
}
function viewPrefs() {
  const p = S.prefs, first = !p.ready;
  const count = h('span', {});
  const recount = () => { const r = ranked(); const s = r.filter(m => m.band === 'strong').length; count.textContent = r.length ? `${plural(r.length, 'job')} fit, ${s} strong` : 'No jobs fit yet. Try more places or levels.'; };
  const changed = () => { save(); recount(); };
  const chips = (opts, get, set) => { const box = h('div', { class: 'chips' }); const draw = () => box.replaceChildren(...opts().map(o => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(get().includes(o.id)), onclick: e => { const on = get().includes(o.id); set(on ? get().filter(x => x !== o.id) : [...get(), o.id]); changed(); const k = [...box.children].indexOf(e.currentTarget); draw(); box.children[k]?.focus(); } }, o.name, o.eg ? h('span', { class: 'soft small', style: 'font-weight:400' }, ` ${o.eg}`) : null))); draw(); return box; };
  const words = (key, suggest) => {
    const opts = () => [...new Set([...suggest, ...p[key]])].map(x => ({ id: x, name: x }));
    let box = chips(opts, () => p[key], v => { p[key] = v; });
    const input = h('input', { placeholder: 'Type another and press Enter', 'aria-label': 'Add another', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }, onblur: () => add() });
    const add = () => { const v = input.value.split(',').map(s => s.trim()).filter(Boolean); if (!v.length) return; p[key] = [...new Set([...p[key], ...v])]; input.value = ''; changed(); const n = chips(opts, () => p[key], x => { p[key] = x; }); box.replaceWith(n); box = n; };
    return [box, input];
  };
  const roleRow = r => { const seg = h('div', { class: 'seg', role: 'group', 'aria-label': r.name }); const draw = () => seg.replaceChildren(...[['top', 'Top pick'], ['open', 'Open to it'], ['skip', 'Skip']].map(([v, n]) => h('button', { type: 'button', 'aria-pressed': String(p.roles[r.id] === v), onclick: () => { p.roles[r.id] = v; changed(); draw(); } }, n))); draw(); return h('div', { class: 'role' }, h('div', {}, h('b', { style: 'font-weight:600' }, r.name), h('div', { class: 'small soft' }, r.eg)), seg); };
  const sec = (title, hint, ...k) => h('section', {}, h('h2', {}, title), h('p', { class: 'soft small' }, hint), k);
  const places = METROS.filter(m => D.jobs.some(j => j.metros.includes(m.id)) || p.places.includes(m.id));

  const page = h('div', { class: 'page prefs' },
    h('h1', {}, first ? 'Let’s set up your search' : 'Preferences'),
    h('p', { class: 'soft', style: 'margin-top:6px' }, first ? `Greenlight checks ${D.companies.length} entertainment companies every day and ranks their finance-related jobs for you. Answer what you can; you can change anything later.` : 'Changes apply right away.'),
    sec('Your résumé', 'Optional. Ranks jobs by how well your résumé covers what each one asks for. It’s read on this device and never uploaded.', resumeBox()),
    sec('What kind of work?', 'Top picks score highest. Skipped types never show up.', ROLES.map(roleRow)),
    sec('What level?', 'Pick any that fit. Jobs one step away still show, with a lower score.', chips(() => LEVELS, () => p.levels, v => { p.levels = v; })),
    sec('Where?', 'Leave blank for anywhere in the US.', chips(() => places, () => p.places, v => { p.places = v; }),
      h('label', { style: 'display:flex;gap:9px;align-items:center;margin-top:14px' }, h('input', { type: 'checkbox', checked: p.remote, onchange: e => { p.remote = e.target.checked; changed(); } }), 'Include remote jobs')),
    sec('Your skills', 'Jobs that mention these move up. Leaving one unselected never hides a job.', words('skills', SKILLS)),
    sec('Which companies matter most?', `We search all ${D.companies.length} of these either way. Selecting a company only moves its jobs higher in your list.`, [...new Set(D.companies.map(c => c.group))].map(g => [h('div', { class: 'subhead' }, g), chips(() => D.companies.filter(c => c.group === g).map(c => ({ id: c.name, name: c.name })), () => [...stars()], v => { p.stars = v; })])),
    sec('Anything to avoid?', 'A word in the title hides the job. In the description, it lowers the score.', words('avoid', ['tax', 'audit', 'payroll', 'temp', 'intern']),
      h('div', { style: 'margin-top:14px;max-width:280px' }, field('Lowest yearly pay you’d consider', h('input', { type: 'number', min: 0, step: 5000, inputmode: 'numeric', placeholder: 'e.g. 75000', value: p.minPay || '', oninput: e => { p.minPay = Math.max(0, +e.target.value || 0); changed(); } })))),
    first ? null : sec('Your data', `Everything you enter, including your résumé, stays in this browser. Nobody else can see it, which also means clearing your browser data erases it. ${S.backedUp ? `Last backup: ${ago(S.backedUp)}.` : 'No backup yet.'}`,
      h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: backup }, 'Download a backup'), restoreButton('Restore a backup'))),
    first ? h('div', { style: 'margin-top:18px', class: 'soft small' }, 'Used Greenlight on another device? ', restoreButton('Restore a backup')) : null);
  const bar = h('div', { class: 'bar' }, h('div', {}, count, h('button', { class: 'btn go', onclick: () => { p.ready = true; save(); navigator.storage?.persist?.(); ui.sel = null; go('matches'); } }, first ? 'Show my matches' : 'See matches')));
  $('#main').replaceChildren(page, bar);
  recount();
}
function backup() {
  S.backedUp = iso(); save();
  const url = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }));
  h('a', { href: url, download: `greenlight-backup-${iso()}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000); toast('Backup downloaded.');
}
function restoreButton(label) {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    try {
      const raw = JSON.parse(await file.files[0].text());
      if (!raw?.prefs || !raw?.apps) throw 0;
      const before = S; S = tidy(raw); save(); go('matches');
      toast(`Restored ${plural(Object.keys(S.apps).length, 'application')}.`, 'Undo', () => { S = before; save(); render(); });
    } catch { toast('That file isn’t a Greenlight backup.'); }
  } });
  return h('span', {}, h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, label), file);
}

// ---------- start ----------
try {
  const r = await fetch('data/jobs.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  D = await r.json(); byId = new Map(D.jobs.map(j => [j.id, j]));
  render();
} catch (e) {
  console.error(e);
  $('#main').replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'The job list couldn’t be loaded. Your saved applications are safe.'), h('button', { class: 'btn', onclick: () => location.reload() }, 'Try again')));
}
