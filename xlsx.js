// Skapar en Excel-fil (.xlsx) utan externa bibliotek. En .xlsx är en zip-fil med XML-filer i.
import { horseRows, rankRows, raceName, sortObs } from './logic.js';
import { HORSE_COLORS, textOn } from './colors.js';

const enc = new TextEncoder();
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text);
    const info = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x0800], [4, 0], [6, 0], [8, 0x21]].forEach(([p, v]) => info.setUint16(p, v, true));
    info.setUint32(10, crc32(data), true); info.setUint32(14, data.length, true); info.setUint32(18, data.length, true);
    info.setUint16(22, n.length, true);
    const local = new Uint8Array(30 + n.length);
    local.set([0x50, 0x4b, 3, 4]); local.set(new Uint8Array(info.buffer), 4); local.set(n, 30);
    const dir = new Uint8Array(46 + n.length);
    dir.set([0x50, 0x4b, 1, 2, 20, 0]); dir.set(new Uint8Array(info.buffer), 6); dir.set(n, 46);
    new DataView(dir.buffer).setUint32(42, offset, true);
    parts.push(local, data); central.push(dir);
    offset += local.length + data.length;
  }
  const size = central.reduce((s, d) => s + d.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function columnName(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// Excel räknar tid som antal dygn sedan 1899-12-30.
export function excelTime(at) {
  const [y, m, d, h, min] = at.split(/[-T:]/).map(Number);
  return (Date.UTC(y, m - 1, d, h, min) - Date.UTC(1899, 11, 30)) / 86400000;
}

const S = { title: 1, head: 2, time: 3, cell: 4, horse: (h) => 4 + h };

function styles() {
  const argb = (hex) => 'FF' + hex.slice(1).toUpperCase();
  const fills = HORSE_COLORS.map((c) => `<fill><patternFill patternType="solid"><fgColor rgb="${argb(c)}"/><bgColor indexed="64"/></patternFill></fill>`).join('');
  const xf = (num, font, fill) => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>`;
  const horses = HORSE_COLORS.map((_, i) => xf(0, textOn(i + 1) === '#ffffff' ? 3 : 1, i + 2)).join('');
  return `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd\\ hh:mm"/></numFmts>`
    + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font>'
    + '<font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
    + `<fills count="${HORSE_COLORS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills}</fills>`
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + `<cellXfs count="${HORSE_COLORS.length + 5}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>`
    + `${xf(0, 1, 0)}${xf(164, 1, 0)}${xf(0, 0, 0)}${horses}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function sheet(rows, columns) {
  const body = rows.map((cells, r) => `<row r="${r + 1}">` + cells.map((c, i) => {
    if (c === null || c.v === null) return '';
    const ref = `r="${columnName(i)}${r + 1}" s="${c.s}"`;
    return typeof c.v === 'number' ? `<c ${ref}><v>${c.v}</v></c>` : `<c ${ref} t="inlineStr"><is><t>${esc(c.v)}</t></is></c>`;
  }).join('') + '</row>').join('');
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
    + `<cols><col min="1" max="1" width="10" customWidth="1"/>${columns ? `<col min="2" max="${columns + 1}" width="17" customWidth="1"/>` : ''}</cols><sheetData>${body}</sheetData></worksheet>`;
}

// Excel tillåter högst 31 tecken i ett bladnamn, vissa tecken är förbjudna och två blad får inte heta lika.
export function sheetName(base, suffix, taken) {
  const clean = base.replace(/[\[\]:*?\/\\']/g, ' ').replace(/\s+/g, ' ').trim() || 'Lopp';
  for (let n = 1; ; n++) {
    const end = (n > 1 ? ` (${n})` : '') + suffix;
    const name = clean.slice(0, 31 - end.length).trim() + end;
    if (!taken.has(name.toLowerCase())) { taken.add(name.toLowerCase()); return name; }
  }
}

export function makeXlsx(races) {
  const sheets = [], taken = new Set();
  for (const race of races) {
    const obs = sortObs(race.obs);
    const title = [{ v: `${raceName(race)}, ${race.date}`, s: S.title }];
    const times = obs.map((o) => ({ v: excelTime(o.at), s: S.time }));
    const base = [race.date.slice(2), race.number && `L${race.number}`, race.track].filter(Boolean).join(' ');
    const ranks = rankRows(race).map((row, i) => [{ v: i + 1, s: S.head }, ...row.map((h) => ({ v: h, s: h ? S.horse(h) : S.cell }))]);
    if (obs.some((o) => o.struck.length)) ranks.push([{ v: 'Strukna', s: S.head }, ...obs.map((o) => ({ v: o.struck.join(', ') || null, s: S.cell }))]);
    sheets.push([sheetName(base, ' tabell', taken), sheet([title, [], [{ v: 'Plats', s: S.head }, ...times], ...ranks], obs.length)]);
    const horses = horseRows(race).map(({ horse, ranks: list }) => [{ v: horse, s: S.horse(horse) }, ...list.map((v) => ({ v, s: S.cell }))]);
    sheets.push([sheetName(base, ' hästar', taken), sheet([title, [], [{ v: 'Häst', s: S.head }, ...times], ...horses], obs.length)]);
  }
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map(([name], i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles()],
    ...sheets.map(([, xml], i) => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
  ]);
}
