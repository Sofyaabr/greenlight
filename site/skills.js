// Skills that finance-in-entertainment postings ask for. The same list reads both
// the postings and the résumé, so the two can be compared like for like.
const V = {
  'Excel': /\bexcel\b(?! (at|in)\b)|spreadsheet|pivot table|vlookup|xlookup/i, 'Google Sheets': /google sheets/i, 'PowerPoint': /power ?point|google slides/i,
  'SQL': /\bsql\b/i, 'Python': /\bpython\b/i, 'Tableau': /\btableau\b/i, 'Power BI': /power ?bi\b/i, 'Looker': /\blooker\b/i, 'Alteryx': /alteryx/i, 'Snowflake': /snowflake/i, 'VBA': /\bvba\b|macros/i,
  'SAP': /\bSAP\b/, 'Oracle': /\boracle\b/i, 'NetSuite': /net ?suite/i, 'Workday': /\bworkday\b(?!s)/i, 'Hyperion': /hyperion|essbase/i, 'Anaplan': /anaplan/i, 'Adaptive Planning': /adaptive (planning|insights)/i, 'QuickBooks': /quick ?books/i, 'JD Edwards': /jd edwards|\bjde\b/i, 'Concur': /\bconcur\b/i, 'Coupa': /\bcoupa\b/i, 'BlackLine': /black ?line/i, 'OneStream': /one ?stream\b/i, 'Salesforce': /salesforce/i, 'Movie Magic': /movie magic/i, 'Rightsline': /rights ?line/i,
  'Budgeting': /\bbudget/i, 'Forecasting': /\bforecast/i, 'Long-range planning': /long[- ]range plan|\blrp\b|strategic plan|multi-?year plan/i, 'Financial modeling': /(financial|valuation|excel|scenario|business) model|build(ing)? (\w+ )?models|\bmodell?ing\b/i,
  'Variance analysis': /varianc/i, 'Financial reporting': /financial (report|statement)|management report|monthly report/i, 'Month-end close': /month[- ]end|quarter[- ]end|year[- ]end|(monthly|financial|quarterly) close|close process/i,
  'Reconciliations': /reconcil/i, 'Journal entries': /journal entr|accrual/i, 'General ledger': /general ledger|\bG\/?L\b/i, 'Accounts payable': /accounts payable|\bA\/?P\b|invoice/i, 'Accounts receivable': /accounts receivable|\bA\/?R\b|collections/i,
  'GAAP': /\bgaap\b/i, 'IFRS': /\bifrs\b/i, 'SOX': /\bsox\b|sarbanes/i, 'Internal controls': /internal control/i, 'Audit': /\baudit/i, 'Tax': /\btax(es|ation)?\b/i, 'Tax credits': /tax (credit|incentive)|production incentive/i, 'Treasury': /treasury|cash management/i, 'Cash flow': /cash ?flow/i, 'Payroll': /payroll/i,
  'CPA': /\bCPA\b/, 'CFA': /\bCFA\b/, 'MBA': /\bMBA\b/, 'Revenue recognition': /revenue recognition|\basc ?606\b/i, 'P&L management': /p\s?&\s?l\b|profit (and|&) loss/i, 'Cost analysis': /cost (analysis|control|saving|report|track|manage)/i, 'ROI analysis': /\broi\b|return on investment|\birr\b|\bnpv\b/i, 'Pricing': /\bpricing\b/i, 'KPIs': /\bkpis?\b|key performance/i, 'Ad hoc analysis': /ad[- ]hoc/i,
  'Valuation': /valuation|\bdcf\b|discounted cash/i, 'M&A': /\bm\s?&\s?a\b|mergers|acquisitions? (target|opportunit)|due diligence/i, 'Investor relations': /investor relations|earnings (release|call)/i, 'Market research': /market (research|analysis|trends)|competitive (analysis|landscape|intelligence)|industry trends/i, 'Corporate strategy': /corporate strategy|strategic (initiative|recommendation|analysis)|business strategy/i, 'Business cases': /business cases?\b/i, 'Partnerships': /partnerships?\b/i,
  'Contracts': /\bcontract(s|ual)?\b|\bagreements?\b/i, 'Negotiation': /negotiat/i, 'Licensing': /licens(ing|e agreements)/i, 'Rights management': /rights (management|clearance|availabilit)|\bavails\b/i, 'Deal analysis': /deal (terms|analysis|structur|model|point|memo)/i, 'Procurement': /procurement|sourcing/i, 'Vendor management': /vendor (management|relation|setup|onboard)|manag\w+ vendors/i,
  'Participations': /participations?\b(?! in)|profit participant/i, 'Residuals': /\bresiduals?\b/i, 'Royalties': /royalt/i, 'Ultimates': /\bultimates?\b(?! goal)/i, 'Production accounting': /production (account|financ|budget|cost)/i, 'Cost reports': /cost reports?\b|hot costs?/i, 'Content finance': /content (financ|spend|amorti[sz]|invest|valuation)|program(ming)? (cost|spend)|amorti[sz]ation/i, 'Unions & guilds': /sag[- ]aftra|\bdga\b|\bwga\b|\biatse\b|guilds?\b/i,
  'Streaming': /streaming|\bsvod\b|\bavod\b|\bott\b|direct[- ]to[- ]consumer|\bdtc\b/i, 'Theatrical & box office': /theatrical|box office/i, 'TV & film production': /(television|tv|film|feature|series) (production|studio)|production (company|office)|post[- ]production/i, 'Ad sales': /ad(vertising)? sales|ad revenue/i, 'Subscriber analysis': /subscri(ber|ption)|churn|retention/i, 'Distribution': /distribution/i, 'Music industry': /music (industry|business|publishing|label)|record label/i, 'Live events': /live (event|entertainment|music)|concerts?\b|touring|festivals?\b/i, 'Ticketing': /ticketing/i, 'Games industry': /(video|mobile) games?|game (studio|industry|development)/i, 'Consumer products': /consumer products|merchandis/i,
  'Data analysis': /data (analysis|analytics|driven)|analy[sz](e|ing) data|large data ?sets/i, 'Data visualization': /data visuali[sz]ation|dashboards?/i, 'Process improvement': /process improvement|streamlin|automat(e|ion|ing)|efficienc/i, 'Project management': /project management|manag\w+ (multiple )?projects/i, 'Stakeholder communication': /stakeholder|cross[- ]functional|business partners?\b/i, 'Presentations': /presentations?\b|present(ing)? (findings|to|results)/i, 'Team leadership': /(lead|manag|supervis|mentor)\w* (a |the )?(team|staff|direct reports|analysts)|people management/i,
};
export const SKILL_NAMES = Object.keys(V);
// Line breaks become spaces first, since PDFs often split a phrase across two lines.
export const skillsIn = text => { const t = text.replace(/\s+/g, ' '); return SKILL_NAMES.filter(n => V[n].test(t)); };

// How rare each skill is across postings. "SOX" says more about a job than "stakeholder".
export function skillWeights(jobs) {
  const n = {}; for (const j of jobs) for (const s of j.skills || []) n[s] = (n[s] || 0) + 1;
  return s => Math.log(1 + jobs.length / ((n[s] || 0) + 1));
}
// Share of what a posting asks for that the person has, weighted by rarity.
export function coverage(job, have, weight) {
  const asks = [...(job.skills || [])].sort((a, b) => weight(b) - weight(a)), set = new Set(have), sum = l => l.reduce((t, s) => t + weight(s), 0);
  const has = asks.filter(s => set.has(s)), missing = asks.filter(s => !set.has(s));
  // Very short postings name few skills, so lean them toward the middle instead of 0 or 100%.
  const prior = Math.max(0, 5 - asks.length) * 1.5;
  return { has, missing, share: (sum(has) + prior * 0.4) / ((sum(asks) + prior) || 1) };
}
