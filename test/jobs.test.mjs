import test from 'node:test';
import assert from 'node:assert/strict';
import { roleOf, levelOf, placeOf, tidyPlace } from '../site/roles.js';
import { scoreJob, DEFAULT_PREFS } from '../site/score.js';
import { skillsIn, skillWeights } from '../site/skills.js';
import { parseFound } from '../site/found.js';
import { peopleLinks, interviewPrompt } from '../site/prep.js';
import { payOf, toText, isoDate } from '../sweep/text.mjs';

test('real titles land in the right kind of role', () => {
  for (const [t, r] of Object.entries({
    'Senior Production Accountant': 'production', 'Manager, Film Production Finance FP&A': 'production', 'Production Accountant, 60 Minutes': 'production',
    'Financial Analyst, Participations': 'royalties', 'Royalty Auditor': 'royalties',
    'Coordinator, Business Affairs': 'deals', 'Senior Manager, Deal & Rights Management': 'deals', 'Director, FAST Licensing': 'deals',
    'Senior Financial Analyst': 'fpa', 'Associate, Content & Business Products and Delivery F&S - Studio': 'fpa', 'Associate, Corporate FP&A': 'fpa',
    'Treasury Analyst': 'accounting', 'Manager, Accounts Payable': 'accounting',
    'Analyst, DTC Subscriber Growth & Monetization': 'revenue', 'Revenue Planning Manager': 'revenue',
    'Manager, Corporate Strategy': 'strategy', 'AI & Innovation Strategy Manager': 'strategy', 'Director, Corporate Development (Mergers & Acquisitions)': 'strategy',
    'Vice President, Business Operations': 'bizops', 'Senior Business Analyst': 'analytics', 'Analyst, Theatrical': 'analytics',
  })) assert.equal(roleOf(t), r, t);
});
test('lookalikes are left out', () => {
  for (const t of ['Account Executive, Ad Sales', 'Software Engineer 5 - Ads Finance', 'Box Office Ticket Seller- Observatory North Park', 'Box Office Attendant',
    'Counsel, Business & Legal Affairs', 'Writer, Personal Finance', 'Sr Cyber Event Analyst', 'Creative Assistant', 'Senior Account Manager', 'Social Media Analyst',
    'Product Manager, Ads (Billing and Finance)', 'Usher']) assert.equal(roleOf(t), null, t);
});
test('levels', () => {
  for (const [t, l] of Object.entries({ 'Finance Intern': 'intern', 'Strategy Summer 2027 Student Associate': 'intern', 'Coordinator, Business Affairs': 'entry', 'Associate, Corporate FP&A': 'entry',
    'Financial Analyst': 'mid', 'LN Concerts, Sr. Accountant I': 'mid', 'Accountant I': 'entry', 'Sr. Manager, Finance': 'manager', 'Assistant Controller': 'manager', 'Associate Director, Finance': 'director',
    'Vice President, Commercial Planning': 'exec', 'SVP, Corporate Strategy': 'exec', 'Chief of Staff': 'manager' })) assert.equal(levelOf(t), l, t);
});
test('places', () => {
  assert.deepEqual(placeOf('Burbank, CA').metros, ['la']);
  assert.equal(placeOf('Burbank, CA').us, true);
  for (const x of ['London, United Kingdom', 'Toronto, ON, Canada', 'Sao Paulo, Brazil', 'Mexico City']) assert.equal(placeOf(x).us, false, x);
  assert.equal(placeOf('Remote').remote, true);
  assert.equal(placeOf('Weybridge', 'United Kingdom').us, false);
  assert.equal(placeOf('Kansas City,MO').us, true);
  assert.equal(tidyPlace('Universal City, CALIFORNIA, United States'), 'Universal City, CA');
  assert.equal(tidyPlace('United States, New York, NY; Los Angeles,California,United States of America'), 'New York, NY; Los Angeles, CA');
  assert.equal(tidyPlace('United States'), '');
});
test('pay ranges', () => {
  const p = t => { const r = payOf(t); return r && [r.min, r.max]; };
  assert.deepEqual(p('The hiring range for this position in Florida is $92,400 to $123,800 per year.'), [92400, 123800]);
  assert.deepEqual(p('Salary range: $135,000 $170,000 (bonus eligible)'), [135000, 170000]);
  assert.deepEqual(p('$85K - $110K'), [85000, 110000]);
  assert.deepEqual(p('Pay Scale: $25.06 - $36.73'), [52125, 76398]);
  assert.equal(p('revenue greater than $1 billion is strongly preferred'), null);
  assert.equal(p('manage budgets of $5 to $10 million'), null);
  assert.equal(p('401k match and $500 stipend'), null);
});
test('text cleanup never leaves tags', () => {
  assert.equal(toText('<p>One</p><ul><li>Two &amp; three</li></ul>'), 'One\n\n• Two & three');
  assert.equal(toText('&lt;p&gt;Hi&lt;/p&gt;'), 'Hi');
  assert.equal(isoDate('nonsense'), null);
});
test('scoring', () => {
  const job = { company: 'Disney', title: 'Senior Financial Analyst', role: 'fpa', level: 'mid', metros: ['la'], remote: false, posted: new Date().toISOString().slice(0, 10), desc: 'Excel, forecasting and budgeting', pay: { min: 80000, max: 100000 } };
  const p = { ...DEFAULT_PREFS, levels: ['mid'], places: ['la'], skills: ['Excel', 'forecast', 'budget'] };
  const s = scoreJob(job, p, true);
  assert.equal(s.score, 100); assert.equal(s.band, 'strong');
  assert.equal(s.why.reduce((a, w) => a + w.pts, 0), s.score, 'reasons add up to the score');
  assert.equal(scoreJob(job, { ...p, places: ['nyc'] }, true), null, 'wrong city is hidden');
  assert.equal(scoreJob({ ...job, metros: [], remote: true }, { ...p, places: ['nyc'] }, true).score, 100, 'remote counts anywhere');
  assert.equal(scoreJob({ ...job, level: 'exec' }, p, true), null, 'far-off level is hidden');
  assert.equal(scoreJob(job, { ...p, roles: { ...p.roles, fpa: 'skip' } }, true), null);
  assert.equal(scoreJob(job, { ...p, avoid: ['senior'] }, true), null, 'avoided word in the title hides it');
  assert.equal(scoreJob(job, { ...p, minPay: 120000 }, true).score, 85);
  assert.equal(scoreJob({ ...job, posted: '2020-01-01' }, p, true).score, 90, 'old postings lose their freshness points');
  assert.ok(scoreJob(job, p, false).score < s.score);
});

test('jobs pasted back from Claude', () => {
  const answer = 'Here you go:\n```json\n' + JSON.stringify([
    { title: 'Financial Analyst', company: 'Legendary', location: 'Burbank, California', url: 'https://www.indeed.com/viewjob?jk=1', posted: '2026-12-20', payMin: 80000, payMax: 95000, description: 'Budgets' },
    { title: 'Royalty Analyst', company: 'Kobalt', location: 'Remote', url: 'https://www.indeed.com/viewjob?jk=2', posted: null, payMin: 32, payMax: 38 },
    { title: 'Bartender', company: 'Venue', location: 'LA', url: 'https://www.indeed.com/x' },
    { title: 'Financial Analyst', company: 'Bad', url: 'javascript:alert(1)' }, null]) + '\n```';
  const r = parseFound(answer, '2026-12-23');
  assert.equal(r.jobs.length, 2); assert.equal(r.skipped.length, 3);
  assert.deepEqual(r.jobs[0].metros, ['la']); assert.equal(r.jobs[0].location, 'Burbank, CA');
  assert.deepEqual(r.jobs[1].pay, { min: 66560, max: 79040, hourly: [32, 38] });
  assert.equal(parseFound('Sorry, I could not search.', '2026-12-23'), null);
});

test('résumé matching', () => {
  const jobs = [{ skills: ['Excel', 'SOX', 'Stakeholder communication'] }, { skills: ['Stakeholder communication'] }, { skills: ['Stakeholder communication', 'Excel'] }];
  const w = skillWeights(jobs); assert.ok(w('SOX') > w('Stakeholder communication'), 'rare skills weigh more');
  const text = 'Built 13-week cash flow forecasts in Excel. Prepared participation statements and cost reports. Month-end close, GAAP.';
  const have = skillsIn(text);
  for (const s of ['Excel', 'Forecasting', 'Cash flow', 'Participations', 'Cost reports', 'Month-end close', 'GAAP']) assert.ok(have.includes(s), s);
  assert.ok(skillsIn('responsible for variance\nanalysis and financial\nmodeling').includes('Financial modeling'), 'phrases split across lines still count');
  assert.ok(!skillsIn('You will excel at teamwork and thrive on workdays').includes('Excel'));
  const base = { company: 'X', title: 'Financial Analyst', role: 'fpa', level: 'mid', metros: ['la'], remote: false, posted: new Date().toISOString().slice(0, 10), desc: '' };
  const p = { ...DEFAULT_PREFS, levels: ['mid'], skills: have };
  const near = scoreJob({ ...base, skills: ['Excel', 'Forecasting', 'GAAP', 'Month-end close', 'Cash flow'] }, p, true, { weigh: w });
  const far = scoreJob({ ...base, skills: ['SAP', 'SQL', 'Python', 'Tableau', 'Excel'] }, p, true, { weigh: w });
  assert.equal(near.score, 100); assert.ok(near.score - far.score > 15); assert.deepEqual(far.fit.has, ['Excel']); assert.equal(far.fit.missing.length, 4);
  for (const m of [near, far]) assert.equal(m.why.reduce((a, x) => a + x.pts, 0), m.score);
});

test('pacing slows once per burst and honours the wait a site asks for', async () => {
  const { turn, slowDown } = await import('../sweep/sources.mjs');
  const lane = { gap: 20, next: 0 }, t0 = Date.now();
  await Promise.all([1, 2, 3, 4].map(() => turn(lane)));
  assert.ok(Date.now() - t0 >= 55, 'requests are spread out');
  const sent = Date.now() - 5; slowDown(lane, '2', sent); const g = lane.gap;
  slowDown(lane, '2', sent); assert.equal(lane.gap, g, 'a burst counts once');
  assert.ok(lane.next - Date.now() > 1800);
});

test('today page shows only new jobs, priority first, and escapes text', async () => {
  const { todayPage } = await import('../sweep/today.mjs');
  const j = (company, title, posted, x = {}) => ({ company, title, posted, firstSeen: '2026-12-01', url: 'https://x.com/1', location: 'Burbank, CA', level: 'mid', role: 'fpa', skills: ['Excel'], desc: 'Do <b>things</b>', pay: null, ...x });
  const page = todayPage({ updated: '2026-12-23T13:00:00Z', companies: [{ name: 'Disney', star: true, ok: true }, { name: 'Roku', ok: true }, { name: 'Fox', ok: false }],
    jobs: [j('Roku', 'Analyst A', '2026-12-23'), j('Disney', 'Analyst <script>', '2026-12-21'), j('Disney', 'Old one', '2026-11-01'), j('Roku', 'Late one', '2026-12-10', { late: true, firstSeen: '2026-12-22' })] });
  assert.ok(!page.includes('<script>') && !page.includes('Old one') && page.includes('Late one') && page.includes('3 new jobs'));
  assert.ok(page.indexOf('<b>Disney') < page.indexOf('<b>Roku')); assert.ok(page.includes('Not checked today: Fox'));
});

test('on GitHub, a site that keeps refusing is left alone quickly', async () => {
  const { SOURCES } = await import('../sweep/sources.mjs');
  const real = globalThis.fetch; let detail = 0; process.env.LIGHT_WORKDAY = '1';
  const urls = [1, 2, 3, 4].map(n => `<loc>https://t.wd1.myworkdayjobs.com/S/job/LA/Financial-Analyst_R${n}</loc>`).join('');
  globalThis.fetch = async u => u.endsWith('.xml') ? new Response(urls) : (detail++, new Response('', { status: 429, headers: { 'retry-after': '1' } }));
  try {
    const known = [{ title: 'Financial Analyst', url: 'https://t.wd1.myworkdayjobs.com/S/job/LA/Financial-Analyst_R1' }];
    const r = await SOURCES.workday({ tenant: 't', dc: 'wd1', site: 'S' }, () => true, known);
    assert.equal(r.listed, 4); assert.equal(r.jobs.length, 1); assert.equal(detail, 2); assert.match(r.note, /3 new left/);
  } finally { globalThis.fetch = real; delete process.env.LIGHT_WORKDAY; }
});

test('people searches and interview prep use only what is known', () => {
  const q = l => new URL(l.url).searchParams;
  const plain = peopleLinks('Disney'), full = peopleLinks('Live Nation / Ticketmaster', ' "USC" ');
  assert.equal(plain.length, 4); assert.equal(q(plain[0]).get('keywords'), '"Disney"'); assert.equal(q(plain[0]).get('network'), '["F"]'); assert.equal(q(plain[1]).get('network'), '["S"]');
  assert.equal(q(full[2]).get('keywords'), '("Live Nation" OR "Ticketmaster") "USC"'); assert.equal(q(full[2]).get('network'), null);
  assert.equal(new URL(peopleLinks('A&E #1')[0].url).searchParams.get('keywords'), '"A&E #1"');
  const p = interviewPrompt({ title: 'Analyst', company: 'Disney', desc: 'Forecasting' }, { has: ['Excel'], missing: ['SAP'], resume: 'CV TEXT', notes: 'Met Sam' });
  for (const t of ['Analyst at Disney', 'THAT I HAVE: Excel', "HAVEN'T LISTED: SAP", 'CV TEXT', 'Met Sam']) assert.ok(p.includes(t), t);
  const bare = interviewPrompt({ title: 'Analyst', company: 'Disney' });
  assert.ok(bare.includes('Ask me to paste it') && !/undefined|MY NOTES|SKILLS IT/.test(bare));
});
