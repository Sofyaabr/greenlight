// Shared by the daily sweep and the browser, so both agree on what each job is.
// Order matters: the first family whose pattern matches a title wins.
export const ROLES = [
  { id: 'production', name: 'Production finance', eg: 'Production accountant, production finance manager',
    re: /production[\s,&-]+(\w+[\s,&-]+)?(financ|account|control|audit|payroll)|prod\.? financ|financ\w*,? production|content financ|studio financ|(physical|tv|film|television|feature|series) .{0,20}financ/i },
  { id: 'royalties', name: 'Participations & royalties', eg: 'Participations analyst, royalty accountant',
    re: /participations?\b|residuals|royalt/i },
  { id: 'deals', name: 'Business affairs & rights', eg: 'Business affairs coordinator, contract administrator',
    re: /business (&|and) legal affairs|business affairs|contracts? (admin|analyst|manag|special|coord)|deal (desk|admin|manag|operations|analyst)|rights (manag|admin|analyst|special|coord)|licensing (financ|admin|analyst|operations)|content (acquisition|licensing)|(fast|tv|film|music|brand|sync) licensing/i },
  { id: 'fpa', name: 'FP&A & finance', eg: 'Financial analyst, finance manager',
    re: /fp\s?&\s?[ap]\b|\bf\s?&\s?s\b|financial (analy|plan|report|control|operations|strateg)|\bfinance\b|\bfinancial\b(?!.*(advis|writer))|\bbudget/i },
  { id: 'accounting', name: 'Accounting, tax & audit', eg: 'Senior accountant, accounts payable, treasury',
    re: /accountant|accounting|accounts (pay|rec)|controller|\baudit(or)?\b|\btax\b|treasury|payroll|general ledger|\bsox\b|billing|accounts? reconcil|credit (&|and) collections|collections (analyst|special)/i },
  { id: 'revenue', name: 'Revenue, pricing & sales planning', eg: 'Pricing analyst, revenue planning manager',
    re: /pricing|revenue (plan|manage|operation|analy|strateg)|yield|(sales|inventory|subscriber|commercial|media|ad|merchandise) (plann(ing|er)|operations|analy)|monetization|merchandis(e|ing) (and |& )?plan|box office (analyst|account|financ|report)|subscriber (growth|plan)|revenue (growth|share)|programmatic strategy/i },
  { id: 'strategy', name: 'Strategy & corporate development', eg: 'Strategy associate, corp dev, investor relations',
    re: /corporate (development|strategy)|m\s?&\s?a\b|mergers|investor relations|investments?\b|strategic (plan|finance|initiative|insight|operation|development|growth|partner|analy)|(business|corporate|content|growth|commercial|franchise|distribution|programming|enterprise|product|global|digital|retail) (&|and)?\s?strategy|strategy (&|and|,)\s?(\w+ )?(operations|planning|development|analy|insight|business|biz|growth|corporate|finance)|business development|biz dev|strategy (senior |sr\.? )?(manager|director|lead|associate|analyst|coordinator|intern|principal)|(manager|director|head|vp|vice president|analyst|associate),? (of )?strategy|strategic advisory|^(\w+\.? )?(\w+,? )?strategy( |$)/i },
  { id: 'bizops', name: 'Business operations', eg: 'Business operations manager, business planning',
    re: /business (operations|planning|management|manager|analysis|administrat|transformation)|biz ?ops|procurement|strategic sourcing|(vendor|chief of staff)|program finance|operations (analyst|strategy)/i },
  { id: 'analytics', name: 'Business & data analysis', eg: 'Business analyst, insights manager',
    re: /business (and information |intelligence |systems? )?analyst|business intelligence|insights? (&|and|analyst|manager)|(strategic|consumer|audience|content|research) (insights|analy)|analytics (manager|analyst|lead)|(retail|sales|business|revenue|commercial|content|pricing) analytics|\banalyst\b/i },
];

// Looks finance-ish but isn't, or belongs to another profession.
const NOT = /engineer|developer|software|architect|\bcounsel\b|attorney|lawyer|paralegal|legal assistant|\baccounts? (exec|manag|director|coord|supervisor|lead|strateg|representative)|designer|\bwriter\b|\beditor\b|\bproducer\b|nurse|\bchef\b|\bcook\b|security|recruit|human resources|\bhr\b|talent (acq|strat|manag|partner)|people (partner|operations|analyt)|scientist|creative strateg|(paid|social)( media)? (strateg|analyst|manager)|media strateg|brand strateg|sales (rep|exec|associate|assistant)|financial advis|quality assurance|\bqa\b|\blqa\b|localization|help ?desk|technical support|network analyst|systems? admin|gameplay|game (analyst|econom)|product (manager|owner|management)|product mgr|cyber|application support|\bbenefits?\b (analyst|systems)|systems & operations|compensation$|analyst,? (benefits|labor|customer|spec)|labor relations|box office (staff|attendant|seller|supervisor|associate|manager|rep|agent|ticket)|box office\/|assistant box office|retail-box office|ticket (seller|scanner|agent)|incident|marketing strategy|audience strategy|social marketing|hr strategy|talent network|general (resume|application)|threat|fraud|privacy|warehouse|stage manager|house manager|housekeep|custodia|receptionist/i;

export function roleOf(title) {
  if (NOT.test(title)) return null;
  return ROLES.find(r => r.re.test(title))?.id ?? null;
}

export const LEVELS = [
  { id: 'intern', name: 'Internship' },
  { id: 'entry', name: 'Entry', eg: 'coordinator, assistant, junior' },
  { id: 'mid', name: 'Mid', eg: 'analyst, specialist, senior analyst' },
  { id: 'manager', name: 'Manager', eg: 'manager, supervisor, lead' },
  { id: 'director', name: 'Director', eg: 'director, head of' },
  { id: 'exec', name: 'Executive', eg: 'VP and above' },
];

export function levelOf(title) {
  const t = title.replace(/chief of staff/i, 'manager').replace(/assistant (to|controller)/i, m => /controller/i.test(m) ? 'manager' : 'assistant');
  if (/\bintern(s|ship)?\b|\bstudent\b|college associate|co-?op\b|trainee|apprentice/i.test(t)) return 'intern';
  if (/\b(e|s|a)?vp\b|vice president|\bchief\b|\bc[fo]o\b|\bpresident\b/i.test(t)) return 'exec';
  if (/\bdirector\b|\bhead of\b|\bdir\b/i.test(t)) return 'director';
  if (/\bassistant (accounting |finance )?manager\b/i.test(t)) return 'manager';
  if (/\bmanager\b|\bmgr\b|\bsupervisor\b|\blead\b|\bcontroller\b|\bprincipal\b/i.test(t)) return 'manager';
  if (/\bassistant\b|\bcoordinator\b|\bjunior\b|\bjr\b|\bclerk\b|\bentry[- ]level\b|\bassociate\b(?!.*(analyst|accountant))|^(?!.*\b(sr|senior)\b).*\b(analyst|accountant) i\b/i.test(t)) return 'entry';
  return 'mid';
}

export const METROS = [
  { id: 'la', name: 'Los Angeles', re: /los angeles|^california(,|$)|woodland hills|burbank|glendale(?!,? (az|arizona))|santa monica|culver city|universal city|hollywood(?!,? (fl|florida))|beverly hills|studio city|el segundo|playa vista|sherman oaks|pasadena(?!,? (tx|texas))|long beach|century city|inglewood|anaheim|irvine|\bcalabasas\b|van nuys/i },
  { id: 'nyc', name: 'New York', re: /new york|\bnyc\b|brooklyn|manhattan|queens|englewood cliffs|jersey city|stamford|farmingdale|long island|white plains/i },
  { id: 'sf', name: 'Bay Area', re: /san francisco|san mateo|san jose|oakland|emeryville|los gatos|redwood|bay area|palo alto|novato|sunnyvale|mountain view|berkeley/i },
  { id: 'orlando', name: 'Orlando', re: /orlando|lake buena vista|celebration|kissimmee/i },
  { id: 'atlanta', name: 'Atlanta', re: /atlanta/i },
  { id: 'nashville', name: 'Nashville', re: /nashville/i },
  { id: 'vegas', name: 'Las Vegas', re: /las vegas/i },
  { id: 'chicago', name: 'Chicago', re: /chicago/i },
  { id: 'miami', name: 'Miami', re: /miami|fort lauderdale|coral gables|doral/i },
  { id: 'seattle', name: 'Seattle', re: /seattle|bellevue|renton|redmond/i },
  { id: 'philly', name: 'Philadelphia', re: /philadelphia/i },
  { id: 'sandiego', name: 'San Diego', re: /san diego/i },
  { id: 'denver', name: 'Denver', re: /denver|greenwood village/i },
  { id: 'bristol', name: 'Bristol, CT', re: /bristol, c/i },
  { id: 'texas', name: 'Texas', re: /austin|dallas|houston|frisco|plano|san antonio|\btexas\b|, tx\b/i },
];

const STATES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia';
const US = new RegExp(`united states|\\busa?\\b|u\\.s\\.|\\b(${STATES})\\b|(^|[ ,(-])(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|DC)([ ,)]|$)`);
const USi = /united states|\busa\b|\bu\.s\.?/i;
const ABROAD = /canada|mexico|m[eé]xico|\bmex\b|united kingdom|\buk\b|\bgbr?\b|london|england|scotland|ireland|dublin|france|paris|germany|berlin|munich|spain|madrid|barcelona|italy|poland|warsaw|india|bangalore|bengaluru|mumbai|hyderabad|japan|tokyo|korea|seoul|china|shanghai|beijing|shenzhen|hong kong|singapore|philippines|manila|australia|sydney|new zealand|brazil|s[aã]o paulo|argentina|colombia|chile|toronto|vancouver|montr[eé]al|ontario|quebec|british columbia|netherlands|amsterdam|sweden|stockholm|denmark|turkey|istanbul|israel|uae|dubai|emea|europe|latam|apac|taiwan|thailand|vietnam|malaysia|indonesia/i;

export function placeOf(text, country) {
  const t = text || '';
  const metros = METROS.filter(m => m.re.test(t)).map(m => m.id);
  const usText = USi.test(t) || US.test(t) || metros.length > 0;
  let us = usText;
  if (country) us = /^(us|usa|united states.*)$/i.test(country) || USi.test(t);
  else if (ABROAD.test(t) && !USi.test(t) && !metros.length) us = false;
  else if (!usText && /^\s*(fully )?remote\s*$/i.test(t)) us = true;
  return { us, metros, remote: /\bremote\b|work from home/i.test(t) };
}

const ABBR = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ');
const TO_ABBR = new Map(STATES.split('|').map((n, i) => [n.toLowerCase(), ABBR[i]]));
// "Universal City, CALIFORNIA, United States" becomes "Universal City, CA".
export function tidyPlace(text) {
  return [...new Set(text.split(/;| \/ /).map(p => p.replace(/\s+/g, ' ').replace(/^\s*(United States|USA|US)\s*[,-]\s*(?=\S)/i, '').replace(/,(?=\S)/g, ', ').replace(/,? ?(United States( of America)?|USA)\s*$/i, '').trim()
    .replace(/\s*[-,]$/, '')
    .replace(/, ([A-Za-z .]+)$/, (m, st) => TO_ABBR.has(st.trim().toLowerCase()) ? `, ${TO_ABBR.get(st.trim().toLowerCase())}` : m)).filter(Boolean))].join('; ').slice(0, 140);
}
