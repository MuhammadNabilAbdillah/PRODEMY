import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { saveXlsx } from './xlsxWriter';
import { CATS, fmtLong, todayStr, age, rupiah, joinedAt, monthLabel, STATUS_LABEL } from './utils';

/* =====================================================================
   Palet laporan: biru tua + kuning (formal, bersih)
   ===================================================================== */
const NAVY = [11, 31, 77], BLUE = [37, 99, 235], SKY = [239, 246, 255], AMBER = [245, 158, 11], AMBER_BG = [254, 243, 199];
const TEXT = [30, 41, 59], MUT = [100, 116, 139], LINE = [226, 232, 240], ZEBRA = [247, 250, 255];
const X = { navy: '0B1F4D', blue: '2563EB', sky: 'EFF6FF', amber: 'F59E0B', amberBg: 'FEF3C7', line: 'E2E8F0', zebra: 'F7FAFF', text: '1E293B', mut: '64748B' };

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const pageW = (doc) => doc.internal.pageSize.getWidth();
const pageH = (doc) => doc.internal.pageSize.getHeight();

/* ---------------------------- PDF ---------------------------- */
function header(doc, title, sub) {
  const W = pageW(doc);
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 30, 'F');
  doc.setFillColor(...AMBER); doc.rect(0, 30, W, 1.6, 'F');
  doc.setFillColor(...AMBER); doc.roundedRect(14, 8, 14, 14, 3, 3, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...NAVY); doc.text('BA', 21, 17, { align: 'center' });
  doc.setFontSize(17); doc.setTextColor(255, 255, 255); doc.text('BROTHER ACADEMY', 33, 14.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(191, 211, 255); doc.text(`${title}  |  ${sub}`, 33, 21);
  doc.setFontSize(8.5); doc.text(`Dicetak ${fmtLong(todayStr())}`, W - 14, 21, { align: 'right' });
  return 41;
}

/** Judul bagian: garis kuning kecil + teks biru tua */
function section(doc, y, text) {
  doc.setFillColor(...AMBER); doc.roundedRect(14, y - 4.4, 1.8, 5.8, 0.9, 0.9, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...NAVY); doc.text(text, 19, y);
  return y + 4;
}

/** Pindah halaman bila sisa ruang kurang dari `need` mm */
const ensure = (doc, y, need = 30) => (y + need > pageH(doc) - 18 ? (doc.addPage(), 20) : y);

/** Tabel: kepala biru tua, baris selang-seling biru muda. numCols = indeks kolom angka (rata kanan). rule = pewarna sel opsional */
function table(doc, y, head, body, { numCols = [], rule, widths, ...opts } = {}) {
  const columnStyles = {};
  numCols.forEach((i) => { columnStyles[i] = { halign: 'right' }; });
  (widths || []).forEach((w, i) => { if (w) columnStyles[i] = { ...(columnStyles[i] || {}), cellWidth: w }; });
  autoTable(doc, {
    startY: y, head: [head], body, theme: 'striped',
    styles: { font: 'helvetica', fontSize: 8.8, cellPadding: { top: 2.6, bottom: 2.6, left: 3, right: 3 }, textColor: TEXT, lineWidth: 0, valign: 'middle' },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold', fontSize: 8.6 },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles, margin: { left: 14, right: 14, bottom: 18 },
    didParseCell: (d) => {
      if (d.section === 'head' && numCols.includes(d.column.index)) d.cell.styles.halign = 'right';
      if (d.section === 'body' && rule) rule(d);
    },
    ...opts,
  });
  return doc.lastAutoTable.finalY + 9;
}

/** Kartu angka ringkas: items = [{ label, value, tone: 'blue' | 'amber' }] */
function cards(doc, y, items) {
  const gap = 4, n = items.length, w = (pageW(doc) - 28 - gap * (n - 1)) / n, h = 23;
  items.forEach((it, i) => {
    const x = 14 + i * (w + gap), amber = it.tone === 'amber';
    doc.setFillColor(...(amber ? AMBER_BG : SKY)); doc.roundedRect(x, y, w, h, 3, 3, 'F');
    doc.setFillColor(...(amber ? AMBER : BLUE)); doc.roundedRect(x, y, 2.4, h, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(...(amber ? [146, 64, 14] : MUT)); doc.text(it.label, x + 6.5, y + 7.5);
    const val = String(it.value);
    let fs = 16; doc.setFont('helvetica', 'bold'); doc.setFontSize(fs);
    while (doc.getTextWidth(val) > w - 9 && fs > 8) { fs -= 0.5; doc.setFontSize(fs); }
    doc.setTextColor(...(amber ? [146, 64, 14] : NAVY)); doc.text(val, x + 6.5, y + 17.5);
  });
  return y + h + 8;
}

/** Bar progres horizontal dengan keterangan */
function progress(doc, y, label, pct, right) {
  const W = pageW(doc) - 28, p = Math.max(0, Math.min(100, pct));
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...NAVY); doc.text(label, 14, y);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUT); doc.text(right, 14 + W, y, { align: 'right' });
  doc.setFillColor(...LINE); doc.roundedRect(14, y + 3, W, 4.2, 2.1, 2.1, 'F');
  if (p > 0) { doc.setFillColor(...BLUE); doc.roundedRect(14, y + 3, Math.max(4.2, (W * p) / 100), 4.2, 2.1, 2.1, 'F'); }
  return y + 15;
}

const note = (doc, y, text) => { doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...MUT); doc.text(text, 14, y + 4); return y + 12; };

/** Pewarna status: biru untuk lunas/hadir, kuning untuk belum, merah lembut untuk tidak hadir */
const statusRule = (col) => (d) => {
  if (d.column.index !== col) return;
  const t = String(d.cell.raw).toLowerCase();
  d.cell.styles.fontStyle = 'bold';
  if (t.startsWith('lunas') || t === 'member') { d.cell.styles.textColor = BLUE; }
  else if (t.startsWith('belum') || t === 'trial') { d.cell.styles.textColor = [180, 83, 9]; d.cell.styles.fillColor = AMBER_BG; }
  else if (t === 'berhenti') { d.cell.styles.textColor = [185, 28, 28]; }
};

/** Footer di setiap halaman + simpan */
function finish(doc, fileName) {
  const n = doc.getNumberOfPages(), W = pageW(doc), H = pageH(doc);
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.line(14, H - 12, W - 14, H - 12);
    doc.setFillColor(...AMBER); doc.rect(14, H - 12.4, 14, 0.9, 'F');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUT);
    doc.text('PRODEMY  |  Brother Academy', 14, H - 7);
    doc.text(`Halaman ${i} dari ${n}`, W - 14, H - 7, { align: 'right' });
  }
  doc.save(fileName);
}

export function studentsPdf(students, title) {
  const doc = new jsPDF({ orientation: 'landscape' });
  let y = header(doc, 'Data Murid Academy', `${title} - ${students.length} murid`);
  const active = students.filter((s) => s.status !== 'berhenti');
  y = cards(doc, y, [
    { label: 'Total murid', value: students.length },
    { label: 'Member', value: students.filter((s) => s.status === 'member').length },
    { label: 'Trial', value: students.filter((s) => s.status === 'trial').length, tone: 'amber' },
    { label: 'Aktif', value: active.length },
  ]);
  for (const c of CATS) {
    const list = students.filter((s) => s.category === c);
    if (!list.length) continue;
    y = ensure(doc, y, 36);
    y = section(doc, y, `KU ${c}  (${list.length} murid)`);
    y = table(doc, y, ['No', 'Nama', 'Status', 'Tgl lahir', 'Orang tua', 'Pekerjaan', 'No. WA'],
      list.map((s, i) => [i + 1, s.name, cap(s.status), `${fmtLong(s.birth_date)} (${age(s.birth_date)} th)`, s.parent_name, s.parent_job, s.parent_phone]),
      { rule: statusRule(2), widths: [12, 52, 24, 54, 46, 38, 43] });
  }
  finish(doc, `data-academy-${title.toLowerCase().replace(/\s+/g, '-')}.pdf`);
}

export function paymentsPdf(d) {
  const doc = new jsPDF();
  let y = header(doc, 'Laporan Pembayaran Member', monthLabel(d.period));
  const pct = d.target ? Math.round((d.income / d.target) * 100) : 0;
  y = cards(doc, y, [
    { label: 'Jumlah member', value: d.members.length },
    { label: 'Sudah bayar', value: d.paid.length },
    { label: 'Belum bayar', value: d.unpaid.length, tone: d.unpaid.length ? 'amber' : 'blue' },
    { label: 'Terkumpul', value: rupiah(d.income) },
  ]);
  y = progress(doc, y, `Progres pembayaran (target ${rupiah(d.target)})`, pct, `${pct}%`);
  y = ensure(doc, y, 34);
  y = section(doc, y, `Sudah membayar (${d.paid.length})`);
  y = d.paid.length
    ? table(doc, y, ['No', 'Nama', 'Kategori', 'Status', 'Tanggal bayar', 'Nominal'],
      d.paid.map((m, i) => [i + 1, m.name, 'KU ' + m.category, 'Lunas', fmtLong(d.payments[m.id].paid_at), rupiah(d.payments[m.id].amount)]),
      { numCols: [5], rule: statusRule(3), widths: [12] })
    : note(doc, y, 'Belum ada yang membayar.');
  y = ensure(doc, y, 34);
  y = section(doc, y, `Belum membayar (${d.unpaid.length})`);
  if (d.unpaid.length) {
    table(doc, y, ['No', 'Nama', 'Kategori', 'Status', 'No. WA orang tua'],
      d.unpaid.map((m, i) => [i + 1, m.name, 'KU ' + m.category, 'Belum bayar', m.parent_phone]),
      { rule: statusRule(3), widths: [12] });
  } else note(doc, y, 'Semua member sudah membayar.');
  finish(doc, `laporan-pembayaran-${d.period.slice(0, 7)}.pdf`);
}

export function reportPdf(r) {
  const doc = new jsPDF();
  let y = header(doc, 'Laporan Bulanan', monthLabel(r.start));
  y = cards(doc, y, [
    { label: 'Murid aktif akhir bulan', value: r.activeTotal },
    { label: 'Murid baru', value: r.newStudents.length },
    { label: 'Member baru', value: r.newMembers.length },
    { label: 'Rata-rata kehadiran', value: `${r.rate}%`, tone: 'amber' },
  ]);
  y = section(doc, y, 'Jumlah murid per kategori');
  y = table(doc, y, ['Kategori', 'Murid', 'Member', 'Trial', 'Pertemuan', 'Kehadiran'],
    CATS.map((c) => [`KU ${c}`, r.perKu[c].total, r.perKu[c].member, r.perKu[c].trial, r.perKu[c].sessions, r.perKu[c].sessions ? r.perKu[c].rate + '%' : '-']),
    { numCols: [1, 2, 3, 4, 5] });
  y = ensure(doc, y, 50);
  y = section(doc, y, 'Pemasukan');
  const pct = r.target ? Math.round((r.income / r.target) * 100) : 0;
  y = cards(doc, y, [
    { label: 'Member aktif', value: r.memberTotal },
    { label: 'Sudah membayar', value: r.paidCount },
    { label: 'Belum membayar', value: r.unpaid.length, tone: r.unpaid.length ? 'amber' : 'blue' },
    { label: 'Terkumpul', value: rupiah(r.income) },
  ]);
  y = progress(doc, y, `Progres terhadap target ${rupiah(r.target)}`, pct, `${pct}%`);
  for (const [title, list] of [['Murid baru', r.newStudents], ['Member baru', r.newMembers], ['Murid berhenti', r.stopped]]) {
    y = ensure(doc, y, 34);
    y = section(doc, y, `${title} (${list.length})`);
    y = list.length ? table(doc, y, ['Nama', 'Kategori'], list.map((s) => [s.name, 'KU ' + s.category])) : note(doc, y, 'Tidak ada.');
  }
  y = ensure(doc, y, 34);
  y = section(doc, y, `Belum bayar - ${monthLabel(r.start)} (${r.unpaid.length})`);
  if (r.unpaid.length) {
    table(doc, y, ['Nama', 'Kategori', 'Bulan belum dibayar', 'No. WA orang tua'], r.unpaid.map((u) => [u.m.name, 'KU ' + u.m.category, `${u.due} bulan`, u.m.parent_phone]));
  } else note(doc, y, 'Tidak ada tunggakan.');
  finish(doc, `laporan-bulanan-${r.start.slice(0, 7)}.pdf`);
}

/* ---------------------------- Excel ---------------------------- */
const HEAD = { bold: true, color: 'FFFFFF', bg: X.navy, valign: 'center', size: 11 };

/** Banner judul (biru tua) + garis kuning + jarak. Mengembalikan baris-baris awal; n = jumlah kolom */
function banner(title, sub, n) {
  const fill = (s) => Array.from({ length: n - 1 }, () => ({ v: '', s }));
  const t = { bold: true, size: 18, color: 'FFFFFF', bg: X.navy }, st = { size: 10, color: 'BFD3FF', bg: X.navy };
  return {
    rows: [[{ v: title, s: t }, ...fill(t)], [{ v: sub, s: st }, ...fill(st)], Array.from({ length: n }, () => ({ v: '', s: { bg: X.amber } })), []],
    merges: [`A1:${colL(n - 1)}1`, `A2:${colL(n - 1)}2`],
    heights: { 0: 34, 1: 20, 2: 5, 3: 8 },
  };
}
const colL = (i) => { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** Lembar tabel rapi: banner, kepala biru tua, baris selang-seling, kolom beku, filter */
function tableSheet({ name, title, sub, headers, rows, widths, align = [], fmts = [], cell }) {
  const b = banner(title, sub, headers.length);
  const head = headers.map((h, i) => ({ v: h, s: { ...HEAD, align: align[i] === 'right' ? 'right' : align[i] === 'center' ? 'center' : 'left', wrap: true } }));
  const body = rows.map((row, r) => row.map((v, c) => {
    const base = { bg: r % 2 ? X.zebra : 'FFFFFF', border: X.line, align: align[c] || 'left', fmt: fmts[c], wrap: true };
    return { v, s: { ...base, ...(cell ? cell(v, r, c, base) : {}) } };
  }));
  const start = b.rows.length;
  return {
    name, cols: widths,
    rows: [...b.rows, head, ...body],
    merges: b.merges, heights: { ...b.heights, [start]: 26 },
    freezeRows: start + 1, filter: rows.length ? `A${start + 1}:${colL(headers.length - 1)}${start + 1 + rows.length}` : undefined,
  };
}

const stColor = (v) => {
  const t = String(v).toLowerCase();
  if (t === 'member' || t === 'lunas') return { bold: true, color: '1D4ED8' };
  if (t === 'trial') return { bold: true, color: '92400E', bg: X.amberBg };
  if (t === 'berhenti') return { bold: true, color: 'B91C1C' };
  return {};
};

export function studentsExcel(students, name) {
  const headers = ['No', 'Nama Anak', 'Kategori', 'Status', 'Tanggal Lahir', 'Usia', 'Nama Orang Tua', 'Pekerjaan Orang Tua', 'No WA Orang Tua', 'Tanggal Daftar'];
  const rows = students.map((s, i) => [i + 1, s.name, 'KU ' + s.category, cap(s.status), fmtLong(s.birth_date), age(s.birth_date), s.parent_name, s.parent_job, s.parent_phone, fmtLong(joinedAt(s))]);
  saveXlsx([tableSheet({
    name: 'Data Academy', title: 'BROTHER ACADEMY', sub: `Data Murid Academy  |  ${students.length} murid  |  Dicetak ${fmtLong(todayStr())}`,
    headers, rows, widths: [6, 28, 11, 11, 20, 7, 26, 24, 18, 20], align: ['center', 'left', 'center', 'center', 'left', 'center'],
    cell: (v, r, c) => (c === 3 ? stColor(v) : c === 1 ? { bold: true } : {}),
  })], `data-academy-${name}.xlsx`);
}

export const importTemplate = () => {
  const head = ['Nama Anak', 'Nama Orang Tua', 'Pekerjaan Orang Tua', 'Tanggal Lahir (YYYY-MM-DD)', 'No WA Orang Tua', 'Kategori (0-5 / 6-9 / 10-12)', 'Status (trial / member)', 'Tanggal Daftar (YYYY-MM-DD)'];
  const ex = ['Rafi Pratama', 'Budi Pratama', 'Wiraswasta', '2020-03-12', '081255501122', '6-9', 'trial', todayStr()];
  saveXlsx([{
    name: 'Murid', cols: [26, 26, 24, 28, 20, 28, 24, 28],
    rows: [
      head.map((h) => ({ v: h, s: { ...HEAD, wrap: true } })),
      ex.map((v) => ({ v, s: { bg: X.sky, color: X.mut, italic: true, border: X.line } })),
      [],
      [{ v: 'Baris biru muda di atas hanya contoh. Hapus baris itu, lalu isi data murid mulai dari baris ke-2. Jangan ubah urutan kolom.', s: { italic: true, color: '92400E' } }],
    ],
    heights: { 0: 40 }, freezeRows: 1,
  }], 'template-import-murid.xlsx');
};

const ATT = {
  hadir: { color: '1D4ED8', bg: 'DBEAFE', bold: true },
  izin: { color: '0369A1', bg: 'E0F2FE', bold: true },
  sakit: { color: '92400E', bg: X.amberBg, bold: true },
  alpa: { color: 'B91C1C', bg: 'FEE2E2', bold: true },
};

/** Rekap absensi satu bulan: people=[{id,name}], dates=['YYYY-MM-DD'], map[id][date]=status */
export function attendanceExcel(sheetTitle, fileName, people, dates, map) {
  const n = 2 + dates.length + 4;
  const b = banner('BROTHER ACADEMY', `${sheetTitle}  |  Dicetak ${fmtLong(todayStr())}`, n);
  const dHead = (d) => fmtLong(d, { weekday: 'short', day: '2-digit', month: '2-digit' });
  const head = [
    { v: 'No', s: { ...HEAD, align: 'center' } }, { v: 'Nama', s: HEAD },
    ...dates.map((d) => ({ v: dHead(d), s: { ...HEAD, align: 'center', wrap: true } })),
    ...['Hadir', 'Izin', 'Sakit', 'Tidak hadir'].map((h) => ({ v: h, s: { ...HEAD, bg: X.blue, align: 'center', wrap: true } })),
  ];
  const body = people.map((p, i) => {
    const sum = { hadir: 0, izin: 0, sakit: 0, alpa: 0 };
    const base = (c) => ({ bg: i % 2 ? X.zebra : 'FFFFFF', border: X.line, align: c });
    const cells = dates.map((d) => {
      const st = map[p.id]?.[d];
      if (st) sum[st]++;
      return st ? { v: STATUS_LABEL[st], s: { ...base('center'), ...ATT[st] } } : { v: '-', s: { ...base('center'), color: 'A0AEC0' } };
    });
    return [
      { v: i + 1, s: base('center') }, { v: p.name, s: { ...base('left'), bold: true } }, ...cells,
      ...['hadir', 'izin', 'sakit', 'alpa'].map((k) => ({ v: sum[k], s: { ...base('center'), bold: true, color: k === 'alpa' && sum[k] ? 'B91C1C' : X.navy } })),
    ];
  });
  const start = b.rows.length;
  saveXlsx([{
    name: 'Absensi', cols: [6, 30, ...dates.map(() => 12), 9, 9, 9, 12],
    rows: [...b.rows, head, ...body], merges: b.merges, heights: { ...b.heights, [start]: 34 },
    freezeRows: start + 1, freezeCols: 2,
    filter: body.length ? `A${start + 1}:${colL(n - 1)}${start + 1 + body.length}` : undefined,
  }], fileName);
}

/** Banyak tabel sekaligus (untuk backup): sheets = [{ name, rows: [objek,...] }] */
export function objectsExcel(fileName, title, sheets) {
  saveXlsx(sheets.map(({ name, rows }) => {
    if (!rows.length) {
      return { name, cols: [40], rows: [[{ v: '(kosong)', s: { italic: true, color: X.mut } }]] };
    }
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const widths = keys.map((k) => Math.min(48, Math.max(10, k.length + 3, ...rows.slice(0, 200).map((r) => String(r[k] ?? '').length + 2))));
    return tableSheet({
      name, title: 'BROTHER ACADEMY', sub: `${title}  |  ${name}  |  ${rows.length} baris`,
      headers: keys, rows: rows.map((r) => keys.map((k) => r[k])), widths,
      cell: (v) => (typeof v === 'number' ? { align: 'right' } : {}),
    });
  }), fileName);
}

