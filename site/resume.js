// Turns a résumé file into plain text, entirely inside the browser. Nothing is sent anywhere.
export class ResumeError extends Error {}

export async function readResume(file) {
  if (file.size > 15e6) throw new ResumeError('That file is over 15 MB. Try exporting a smaller copy.');
  const buf = new Uint8Array(await file.arrayBuffer());
  const head = String.fromCharCode(...buf.slice(0, 4));
  let text;
  if (head === '%PDF') text = await pdf(buf);
  else if (head.startsWith('PK') && /\.docx$/i.test(file.name)) text = await docx(buf);
  else if (/\.(txt|md)$/i.test(file.name)) text = new TextDecoder().decode(buf);
  else throw new ResumeError('Greenlight can read PDF, Word (.docx) and plain text files. Try saving a copy in one of those.');
  text = text.replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.replace(/\s/g, '').length < 150) throw new ResumeError('There’s almost no readable text in that file. If it’s a scan or an image, export it again from Word or Google Docs.');
  return text.slice(0, 40000);
}

async function pdf(data) {
  const lib = await import('./vendor/pdf.min.js');
  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.js', import.meta.url).href;
  let doc;
  try { doc = await lib.getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise; }
  catch (e) { throw new ResumeError(e?.name === 'PasswordException' ? 'That PDF is password-protected. Save a copy without the password.' : 'That PDF couldn’t be opened. Try exporting it again.'); }
  let out = '';
  for (let p = 1; p <= Math.min(doc.numPages, 15); p++) {
    const { items } = await (await doc.getPage(p)).getTextContent();
    let y = null, end = null;
    for (const i of items) {
      if (i.str === undefined) continue;
      const [, , , , x, ty] = i.transform;
      if (y !== null && Math.abs(ty - y) > 2) out += '\n';
      else if (end !== null && x - end > 1 && !/\s$/.test(out)) out += ' ';
      out += i.str; y = ty; end = x + i.width;
    }
    out += '\n\n';
  }
  await doc.destroy?.();
  return out;
}

// A .docx is a zip holding XML. Find word/document.xml through the zip's index and unpack it.
export async function docx(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), bad = () => new ResumeError('That Word file couldn’t be opened. Try saving it again.');
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  let at = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(at, true) === 0x02014b50; n--) {
    const nameLen = v.getUint16(at + 28, true), name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nameLen));
    if (name === 'word/document.xml') {
      const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), loc = v.getUint32(at + 42, true);
      const start = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true), raw = b.subarray(start, start + size);
      const xml = method === 0 ? new TextDecoder().decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      return xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:(tab|br)\b[^>]*\/>/g, m => (m.includes('tab') ? ' ' : '\n')).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    }
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw bad();
}
