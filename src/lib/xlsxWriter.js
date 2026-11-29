import { strToU8, zipSync } from 'fflate';

/**
 * Penulis file Excel (.xlsx) sederhana yang mendukung warna, huruf tebal, garis, lebar kolom,
 * baris beku, filter, dan gabung sel. Tidak butuh library tambahan selain fflate (untuk zip).
 *
 * sheet = { name, cols:[lebar], rows:[[sel,...]], heights:{indeksBaris:tinggi}, freezeRows, freezeCols, merges:['A1:F1'], filter:'A5:F20' }
 * sel   = nilai biasa (teks/angka) atau { v: nilai, s: { bold, italic, size, color, bg, align, valign, wrap, border, fmt } }
 *   border: warna garis bawah (mis. 'E2E8F0')   fmt: 'rp' | 'int' | 'pct'
 */
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const esc = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
export const colName = (i) => { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const argb = (hex) => 'FF' + String(hex).replace('#', '').toUpperCase();

class Styles {
  constructor() {
    this.fonts = ['<font><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font>'];
    this.fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
    this.borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
    this.xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    this.map = new Map();
  }
  idx(list, xml) { let i = list.indexOf(xml); if (i < 0) { list.push(xml); i = list.length - 1; } return i; }
  get(s) {
    if (!s) return 0;
    const key = JSON.stringify(s);
    if (this.map.has(key)) return this.map.get(key);
    const font = `<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}<sz val="${s.size || 11}"/><color rgb="${argb(s.color || '1E293B')}"/><name val="Calibri"/></font>`;
    const fill = s.bg ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.bg)}"/><bgColor indexed="64"/></patternFill></fill>` : null;
    const bc = s.border ? argb(s.border) : null;
    const border = bc ? `<border><left/><right/><top/><bottom style="thin"><color rgb="${bc}"/></bottom><diagonal/></border>` : null;
    const numFmtId = s.fmt === 'rp' ? 164 : s.fmt === 'int' ? 3 : s.fmt === 'pct' ? 9 : 0;
    const align = `<alignment horizontal="${s.align || 'left'}" vertical="${s.valign || 'center'}"${s.wrap ? ' wrapText="1"' : ''}/>`;
    const xf = `<xf numFmtId="${numFmtId}" fontId="${this.idx(this.fonts, font)}" fillId="${fill ? this.idx(this.fills, fill) : 0}" borderId="${border ? this.idx(this.borders, border) : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`;
    this.xfs.push(xf);
    const id = this.xfs.length - 1;
    this.map.set(key, id);
    return id;
  }
  xml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${NS}">`
      + `<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;Rp &quot;#,##0"/></numFmts>`
      + `<fonts count="${this.fonts.length}">${this.fonts.join('')}</fonts>`
      + `<fills count="${this.fills.length}">${this.fills.join('')}</fills>`
      + `<borders count="${this.borders.length}">${this.borders.join('')}</borders>`
      + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
      + `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>`
      + `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

const norm = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
};

function sheetXml(sh, st) {
  const rows = sh.rows || [];
  const fr = sh.freezeRows || 0, fc = sh.freezeCols || 0;
  const pane = fr || fc
    ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${colName(fc)}${fr + 1}" activePane="${fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
    : '';
  let x = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${NS}">`;
  x += `<sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/>`;
  if (sh.cols?.length) x += `<cols>${sh.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
  x += '<sheetData>';
  rows.forEach((row, r) => {
    const ht = sh.heights?.[r];
    x += `<row r="${r + 1}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>`;
    (row || []).forEach((cell, c) => {
      if (cell === null || cell === undefined) return;
      const isObj = typeof cell === 'object' && !(cell instanceof Date) && 'v' in cell;
      const v = norm(isObj ? cell.v : cell), s = st.get(isObj ? cell.s : null), ref = `${colName(c)}${r + 1}`;
      if (typeof v === 'number' && Number.isFinite(v)) x += `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      else if (v === '') x += `<c r="${ref}" s="${s}"/>`;
      else x += `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`;
    });
    x += '</row>';
  });
  x += '</sheetData>';
  if (sh.filter) x += `<autoFilter ref="${sh.filter}"/>`;
  if (sh.merges?.length) x += `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`;
  x += '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape"/></worksheet>';
  return x;
}

/** Bangun isi file .xlsx (Uint8Array) dari daftar sheet */
export function buildXlsx(sheets) {
  const st = new Styles();
  const used = new Set();
  const names = sheets.map((s, i) => {
    let n = String(s.name || `Sheet${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Sheet${i + 1}`;
    while (used.has(n.toLowerCase())) n = n.slice(0, 28) + `(${i + 1})`;
    used.add(n.toLowerCase());
    return n;
  });
  const files = {};
  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  files['_rels/.rels'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  sheets.forEach((sh, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sh, st)); });
  files['xl/styles.xml'] = strToU8(st.xml());
  return zipSync(files);
}

/** Bangun lalu unduh file .xlsx */
export function saveXlsx(sheets, fileName) {
  const blob = new Blob([buildXlsx(sheets)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
