// One reader per hiring system. Each returns { listed, jobs }, where `listed`
// is how many postings the company had before filtering.
// `keep(title)` says whether a title is worth opening for its full details.
import { toText, decode, isoDate } from './text.mjs';

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; personal-job-search; one sweep a day)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Companies on the same hiring system share its limit, so they share one queue.
// It starts brisk, and slows down for everyone in the queue when the site says "too many requests".
const lanes = new Map();
function laneFor(url) {
  const host = new URL(url).host, key = !host.endsWith('.myworkdayjobs.com') ? host : url.endsWith('.xml') ? 'workday sitemaps' : 'workday';
  if (!lanes.has(key)) lanes.set(key, { gap: 60, next: 0 });
  return lanes.get(key);
}
export async function turn(lane) {
  for (;;) {
    const wait = lane.next - Date.now();
    if (wait <= 0) { lane.next = Date.now() + lane.gap; return; }
    await sleep(wait);
  }
}
export function slowDown(lane, retryAfter, sentAt) {
  // Several requests can be refused at once; only the first of a burst slows the lane.
  if (sentAt < (lane.slowed || 0)) return;
  const secs = Number(retryAfter), pause = secs > 0 ? Math.min(secs, 90) * 1000 : 8000;
  lane.gap = Math.min(lane.gap * 2 + 150, 2500);
  lane.slowed = Date.now();
  lane.next = Math.max(lane.next, Date.now() + pause);
}

async function get(url, opts = {}, tries = 3) {
  const lane = laneFor(url); let refused = 0;
  for (let i = 1; ;) {
    await turn(lane);
    if (lane.closed) throw Object.assign(new Error('HTTP 429'), { final: true });
    const sentAt = Date.now();
    try {
      const r = await fetch(url, { ...opts, headers: { ...UA, ...opts.headers }, signal: AbortSignal.timeout(opts.ms || 25000) });
      if (r.ok) return r;
      await r.body?.cancel();
      // On a shared server, waiting rarely helps, so one more try is enough before leaving that site alone today.
      if (r.status === 429 && process.env.LIGHT_WORKDAY && refused) lane.closed = true;
      if (r.status === 429 && !lane.closed && ++refused <= 3) { slowDown(lane, r.headers.get('retry-after'), sentAt); continue; }
      const e = new Error(`HTTP ${r.status}`); e.final = r.status < 500; throw e;
    } catch (e) {
      if (e.final || i >= tries) throw e;
      await sleep(800 * i * i); i++;
    }
  }
}
const json = async (u, o) => (await get(u, o)).json();
const html = async (u, o) => (await get(u, o)).text();
const post = body => ({ method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });

export async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}
// Opens many job pages. One dead page is fine; most of them failing is not.
async function details(items, fn) {
  let bad = 0;
  const out = await pool(items, 4, async x => { try { return await fn(x); } catch { bad++; return null; } });
  if (items.length > 2 && bad > items.length / 2) throw new Error(`${bad} of ${items.length} job pages failed`);
  return out.filter(Boolean);
}

async function greenhouse(c, keep) {
  const { jobs } = await json(`https://boards-api.greenhouse.io/v1/boards/${c.id}/jobs?content=true`);
  return { listed: jobs.length, jobs: jobs.filter(j => keep(j.title)).map(j => ({
    key: String(j.id), title: j.title, url: j.absolute_url, posted: isoDate(j.first_published || j.updated_at),
    location: j.location?.name || '', desc: toText(j.content) })) };
}

async function lever(c, keep) {
  const jobs = await json(`https://api.lever.co/v0/postings/${c.id}?mode=json`);
  return { listed: jobs.length, jobs: jobs.filter(j => keep(j.text)).map(j => ({
    key: j.id, title: j.text, url: j.hostedUrl, posted: isoDate(j.createdAt), country: j.country,
    location: [...new Set([j.categories?.location, ...(j.categories?.allLocations || [])])].filter(Boolean).join('; ') + (j.workplaceType === 'remote' ? ' (Remote)' : ''),
    desc: [j.descriptionPlain, ...(j.lists || []).map(l => `${l.text}\n${toText(l.content)}`), j.additionalPlain].filter(Boolean).join('\n\n') })) };
}

async function ashby(c, keep) {
  const { jobs } = await json(`https://api.ashbyhq.com/posting-api/job-board/${c.id}?includeCompensation=true`);
  const live = jobs.filter(j => j.isListed !== false);
  return { listed: live.length, jobs: live.filter(j => keep(j.title)).map(j => ({
    key: j.id, title: j.title, url: j.jobUrl, posted: isoDate(j.publishedAt),
    location: [j.location, ...(j.secondaryLocations || []).map(l => l.location)].filter(Boolean).join('; ') + (j.isRemote ? ' (Remote)' : ''),
    desc: toText(j.descriptionHtml || '') || j.descriptionPlain || '', payText: j.compensation?.compensationTierSummary })) };
}

async function smartrecruiters(c, keep) {
  const base = `https://api.smartrecruiters.com/v1/companies/${c.id}/postings`;
  const all = [];
  for (let off = 0; ; off += 100) {
    const p = await json(`${base}?country=us&limit=100&offset=${off}`);
    all.push(...p.content);
    if (all.length >= p.totalFound || !p.content.length) break;
  }
  const jobs = await details(all.filter(j => keep(j.name)), async j => {
    const d = await json(`${base}/${j.id}`), s = d.jobAd?.sections || {};
    return { key: j.id, title: j.name, url: d.postingUrl, posted: isoDate(j.releasedDate), country: j.location?.country,
      location: [j.location?.city, j.location?.region].filter(Boolean).join(', ') + (j.location?.remote ? ' (Remote)' : ''),
      desc: ['jobDescription', 'qualifications', 'additionalInformation'].map(k => s[k]?.text ? `${s[k].title || ''}\n${toText(s[k].text)}` : '').filter(Boolean).join('\n\n') };
  });
  return { listed: all.length, jobs };
}

const tail = u => safeDecode(u).split('/').filter(Boolean).pop();
const workdayDetail = async (base, path) => {
  const { jobPostingInfo: d } = await json(base + path, { headers: { accept: 'application/json' } });
  return { key: d.jobReqId || path, title: d.title, url: d.externalUrl, posted: isoDate(d.startDate), country: d.country?.descriptor,
    location: [d.location, ...(d.additionalLocations || [])].filter(Boolean).join('; ') + (/^(fully )?remote/i.test(d.remoteType || '') ? ' (Remote)' : ''),
    desc: toText(d.jobDescription) };
};

// Workday allows very few requests from shared servers like GitHub's. There, read the one-request
// sitemap each company publishes and open only the jobs we haven't seen before.
async function workdayLight(c, keep, known) {
  const host = `https://${c.tenant}.${c.dc}.myworkdayjobs.com`, base = `${host}/wday/cxs/${c.tenant}/${c.site}`;
  const all = locs(await html(`${host}/${c.site}/siteMap.xml`)).filter(u => u.includes('/job/'));
  const title = u => tail(u).replace(/_[^_]*$/, '').replace(/\b(FP|F|M)-(A|S)\b/g, '$1&$2').replace(/-+/g, ' ');
  const have = new Map(known.map(j => [tail(j.url), j])), listed = new Set(all.map(tail));
  const jobs = []; let unread = 0;
  for (const u of all) {
    const old = have.get(tail(u));
    if (old) { jobs.push({ reuse: old, seen: true }); continue; }
    if (!keep(title(u))) continue;
    // Once refused, leave the rest for tomorrow rather than keep asking.
    if (unread) { unread++; continue; }
    try { jobs.push(await workdayDetail(base, u.slice(u.indexOf('/job/')))); } catch { unread++; }
  }
  // The sitemap stops at 100 jobs. Past that, a missing job may still be open, so it stays for a while.
  if (all.length >= 100) for (const j of known) if (!listed.has(tail(j.url))) jobs.push({ reuse: j });
  return { listed: all.length, jobs, note: [all.length >= 100 && '100 at most', unread && `${unread} new left for next time`].filter(Boolean).join(', ') };
}

async function workday(c, keep, known) {
  if (process.env.LIGHT_WORKDAY) return workdayLight(c, keep, known);
  const base = `https://${c.tenant}.${c.dc}.myworkdayjobs.com/wday/cxs/${c.tenant}/${c.site}`;
  const page = offset => json(`${base}/jobs`, post({ limit: 20, offset, searchText: '', appliedFacets: {} }));
  const first = await page(0);
  const offsets = []; for (let o = 20; o < Math.min(first.total, 2000); o += 20) offsets.push(o);
  const rest = await pool(offsets, 3, page);
  const seen = new Map();
  for (const j of [first, ...rest].flatMap(p => p.jobPostings || [])) if (j.externalPath) seen.set(j.externalPath, j);
  const jobs = await details([...seen.values()].filter(j => keep(j.title)), j => workdayDetail(base, j.externalPath));
  return { listed: seen.size, jobs };
}

async function eightfold(c, keep) {
  const api = `https://${c.host}/api/apply/v2/jobs`;
  const page = start => json(`${api}?domain=${c.domain}&start=${start}&num=10`);
  const first = await page(0);
  const offs = []; for (let o = 10; o < Math.min(first.count, 1500); o += 10) offs.push(o);
  const seen = new Map();
  for (const j of [first, ...await pool(offs, 4, page)].flatMap(p => p.positions || [])) seen.set(j.id, j);
  const jobs = await details([...seen.values()].filter(j => keep(j.name)), async j => {
    const d = await json(`${api}/${j.id}?domain=${c.domain}`);
    return { key: String(j.ats_job_id || j.id), title: j.name, url: j.canonicalPositionUrl, posted: isoDate(j.t_create),
      location: (j.locations?.length ? j.locations : [j.location]).map(l => l.replace(/,(?=\S)/g, ', ').replace(/, United States of America/, ', USA')).join('; ') + (j.work_location_option === 'remote' && !/remote/i.test(j.location) ? ' (Remote)' : ''),
      desc: toText(d.job_description) };
  });
  return { listed: seen.size, jobs };
}

async function amazon(c, keep) {
  const q = p => `https://www.amazon.jobs/en/search.json?base_query=${encodeURIComponent('"Amazon MGM Studios"')}&normalized_country_code%5B%5D=USA&result_limit=100&offset=${p}`;
  const first = await json(q(0)); let all = first.jobs;
  if (first.hits > 100) all = all.concat((await json(q(100))).jobs);
  const ours = all.filter(j => /mgm|studios|prime video|amazon music|wondery/i.test(j.title + ' ' + (j.team?.label || '')));
  return { listed: ours.length, jobs: ours.filter(j => keep(j.title)).map(j => ({
    key: j.id_icims || j.id, title: j.title, url: 'https://www.amazon.jobs' + j.job_path, posted: isoDate(j.posted_date), country: 'US',
    location: j.normalized_location || j.location,
    desc: ['description', 'basic_qualifications', 'preferred_qualifications'].map((k, i) => j[k] ? ['', 'Basic qualifications\n', 'Preferred qualifications\n'][i] + toText(j[k]) : '').filter(Boolean).join('\n\n') })) };
}

const locs = xml => [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(m => decode(m[1]));
const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };
const slugTitle = u => safeDecode(u.split('/job/')[1] || u.split('/').filter(Boolean).pop()).replace(/[-_/]+/g, ' ').replace(/ fp and a\b/gi, ' FP&A');
const attr = (t, n) => decode((t.match(new RegExp(`${n}=(?:"([^"]*)"|'([^']*)')`)) || []).slice(1).find(Boolean) || '');
// Text of the element containing `marker`, found by counting nested tags.
function block(t, marker, tag = 'div') {
  const at = t.search(marker); if (at < 0) return '';
  const start = t.lastIndexOf('<' + tag, at + 1), re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = start; let depth = 0, m;
  while ((m = re.exec(t))) { depth += m[1] ? -1 : 1; if (depth === 0) return t.slice(start, re.lastIndex); }
  return t.slice(start, start + 20000);
}

// Disney asks crawlers to stay off its search pages, so this uses the sitemap it publishes.
async function disney(c, keep) {
  const all = locs(await html(`${c.url}/sitemap.xml`)).filter(u => u.includes('/en/job/'));
  const jobs = await details(all.filter(u => keep(slugTitle(u))), async url => {
    const t = await html(url);
    return { key: attr(t, 'data-tm-job-id') || url.split('/').pop(), title: attr(t, 'data-tm-job-name'), url,
      posted: isoDate(attr(t, 'data-tm-job-date-posted')), location: attr(t, 'data-tm-job-location').replace(/, United States/g, ''),
      country: /United States/.test(attr(t, 'data-tm-job-location')) ? 'US' : 'other',
      team: attr(t, 'data-tm-job-posting-brand'), desc: toText(block(t, /class="ats-description"/)) };
  });
  return { listed: all.length, jobs };
}

function readLd(t) {
  for (const m of t.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const d = [JSON.parse(m[1])].flat().flatMap(x => x['@graph'] || x).find(x => x['@type'] === 'JobPosting');
      if (!d) continue;
      const places = [d.jobLocation].flat().filter(Boolean).map(l => l.address || {});
      const name = v => typeof v === 'object' ? v?.name : v;
      return { title: decode(d.title || ''), posted: isoDate(d.datePosted), desc: toText(d.description || ''),
        country: name(places[0]?.addressCountry),
        location: [...new Set(places.map(a => [a.addressLocality, a.addressRegion].filter(Boolean).join(', ')))].join('; ') };
    } catch {}
  }
  return null;
}
function readMicrodata(t) {
  const meta = p => decode((t.match(new RegExp(`itemprop="${p}"[^>]*content="([^"]*)"`)) || t.match(new RegExp(`content="([^"]*)"[^>]*itemprop="${p}"`)) || [])[1] || '');
  const title = toText((t.match(/itemprop="title"[^>]*>([\s\S]*?)<\//) || [])[1] || '') || meta('title');
  if (!title) return null;
  return { title, posted: isoDate(meta('datePosted')), country: meta('addressCountry'),
    location: [meta('addressLocality'), meta('addressRegion')].filter(Boolean).join(', ') || toText((t.match(/class="jobGeoLocation"[^>]*>([\s\S]*?)<\//) || [])[1] || ''),
    desc: toText(block(t, /itemprop="description"/, 'span')) };
}

async function sitemap(c, keep) {
  const all = [...new Set(locs(await html(`${c.url}/sitemap.xml`)).filter(u => /\/job\//.test(u)))];
  const jobs = await details(all.filter(u => keep(slugTitle(u))), async url => {
    const t = await html(url), d = readLd(t) || readMicrodata(t);
    if (!d?.title) throw new Error('unreadable job page');
    return { ...d, key: url.split('/').filter(Boolean).pop(), url };
  });
  return { listed: all.length, jobs };
}

// Firecrawl renders pages that hide their jobs behind JavaScript or refuse simple
// readers. Works without a key at a low limit; FIRECRAWL_API_KEY raises it.
async function firecrawl(url) {
  const key = process.env.FIRECRAWL_API_KEY;
  const r = await get('https://api.firecrawl.dev/v2/scrape', { ...post({ url, formats: ['html', 'links'], waitFor: 3000 }), ms: 60000,
    ...(key && { headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` } }) }, 2);
  const { data } = await r.json();
  return { html: data?.html || '', links: data?.links || [] };
}

// Any ordinary careers page: collect links that look like jobs, then open the good ones.
async function page(c, keep) {
  const pick = (t, base) => [...t.matchAll(/<a\b[^>]*href="([^"]+)"/gi)].map(m => decode(m[1])).filter(h => h.includes(c.link)).map(h => new URL(h, base).href);
  const found = new Set(); let viaFirecrawl = false;
  for (let p = 0; p < (c.pages || 1); p++) {
    const u = p ? `${c.url}?page=${p}` : c.url, before = found.size;
    let links = []; try { links = pick(await html(u), u); } catch (e) { if (p) break; }
    if (!links.length && !p) { viaFirecrawl = true; const f = await firecrawl(u); links = [...f.links.filter(l => l.includes(c.link)), ...pick(f.html, u)]; }
    links.forEach(l => found.add(l.replace(/([?&])gh_src=[^&]*&?/, '$1').replace(/[?&]$/, '')));
    if (found.size === before) break;
  }
  const slug = u => slugTitle(new URL(u).pathname);
  const jobs = await details([...found].filter(u => keep(slug(u))), async url => {
    const t = viaFirecrawl ? (await firecrawl(url)).html : await html(url);
    const d = readLd(t) || {};
    const main = block(t, /<main\b/, 'main') || t;
    // Some sites put a slogan in the main heading, so take the first candidate that reads like the job.
    const names = [d.title, ...[...t.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map(m => toText(m[1])),
      attr((t.match(/<meta[^>]*og:title[^>]*>/) || [''])[0], 'content'), toText((t.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').split(/ [|\u2013-] /)[0]];
    const title = names.filter(Boolean).find(keep);
    if (!title) throw new Error('unreadable job page');
    const desc = d.desc || toText(main);
    return { key: (url.match(/gh_jid=(\d+)/) || url.match(/\/jobs\/([^/]+)/) || [])[1] || url, title, url, posted: d.posted || null, country: d.country,
      location: d.location || (desc.match(/Location:\s*([^\n]{3,80})/i) || [])[1] || '', desc, slug: slug(url) };
  });
  return { listed: found.size, jobs, note: viaFirecrawl ? 'via Firecrawl' : undefined };
}

export const SOURCES = { greenhouse, lever, ashby, smartrecruiters, workday, eightfold, amazon, disney, sitemap, page };
