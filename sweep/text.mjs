const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•', hellip: '…', eacute: 'é', middot: '·' };
export const decode = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

export function toText(html = '') {
  if (/&lt;\w/.test(html)) html = decode(html); // some feeds escape their HTML
  return decode(html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|ul|ol|section|tr)>|<br\s*\/?>/gi, '\n')
    .replace(/<h[1-6][^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[\u00a0\u200b\t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/•\s*\n+/g, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Finds a stated pay range. Hourly pay is converted to a yearly figure.
export function payOf(text) {
  const num = (s, k) => parseFloat(s.replace(/,/g, '')) * (k ? 1000 : 1);
  const yr = /(?:\$|USD\s?)\s?(\d{2,3}(?:,\d{3})+|\d{5,6}|\d{2,3}(?:\.\d)?(?=\s?k))(?:\.\d{2})?\s?(k?)\b(?:[^$\d]{0,30}?(?:-|–|—|\bto\b|\band\b)[^\d]{0,12}|\s+\$\s?)(\d{2,3}(?:,\d{3})+|\d{5,6}|\d{2,3}(?:\.\d)?(?=\s?k))(?:\.\d{2})?\s?(k?)/gi;
  for (const m of text.matchAll(yr)) {
    const max = num(m[3], m[4]), min = num(m[1], m[2] || (m[4] && num(m[1]) < 1000));
    if (min >= 20000 && max >= min && max <= 1500000) return { min: Math.round(min), max: Math.round(max) };
  }
  const hr = /\$\s?(\d{2,3}(?:\.\d{1,2})?)(?!,|\d|\s?k)[^$\d]{0,25}?(?:-|–|—|\bto\b|\band\b)[^\d]{0,8}(\d{2,3}(?:\.\d{1,2})?)(?!,|\d|\s?k|\s?million)/gi;
  for (const m of text.matchAll(hr)) {
    const near = text.slice(Math.max(0, m.index - 120), m.index + m[0].length + 60);
    const a = +m[1], b = +m[2];
    if (/hour|\/\s?hr|p\/h|pay ?(scale|range|rate)|salary range/i.test(near) && a >= 10 && b >= a && b <= 300) return { min: Math.round(a * 2080), max: Math.round(b * 2080), hourly: [a, b] };
  }
  return null;
}

export function isoDate(v) {
  if (!v) return null;
  const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}
