// Tabellen med linjer. Varje avläsning är en kolumn, varje placering en rad.
// Alla hästar står kvar i tabellen. Bara de valda får färg och linje.
import { horseLines, rankOf, rankRows, raceName, sortObs, usedHorses } from './logic.js';
import { colorOf, textOn } from './colors.js';

const ROW = 38, R = 14, MIN_COL = 62, MAX_COL = 150, RANK_COL = 52;
const SVG = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const d = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };

const asDate = (at) => new Date(`${at}:00`);
export const dayText = (at) => asDate(at).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });

// Kort form som ryms ovanför en smal kolumn, till exempel "sön 27/12".
const shortDay = (at) => `${asDate(at).toLocaleDateString('sv-SE', { weekday: 'short' })} ${Number(at.slice(8, 10))}/${Number(at.slice(5, 7))}`;

export function drawChart(race, { shown, width, onTime, onHorse }) {
  const obs = sortObs(race.obs), rows = rankRows(race).length;
  const colW = Math.min(MAX_COL, Math.max(MIN_COL, Math.floor((width - RANK_COL - 3) / obs.length)));
  const x = (c) => c * colW + colW / 2, y = (r) => r * ROW + ROW / 2;
  const full = Math.max(obs.length * colW, width - RANK_COL - 3); // raderna går alltid ända ut till kanten
  const newDay = obs.map((o, i) => i === 0 || o.at.slice(0, 10) !== obs[i - 1].at.slice(0, 10));

  const head = d('div', 'heads');
  obs.forEach((o, i) => {
    const b = d('button', newDay[i] ? 'time newday' : 'time', d('span', 'day', newDay[i] ? shortDay(o.at) : ''), d('span', 'clock', o.at.slice(11)));
    b.type = 'button';
    b.style.width = `${colW}px`;
    b.setAttribute('aria-label', `Rätta avläsningen ${dayText(o.at)} klockan ${o.at.slice(11)}`);
    b.onclick = () => onTime(o);
    head.append(b);
  });

  const svg = s('svg', { width: full, height: rows * ROW, role: 'img', 'aria-label': `Hästarnas placering vid varje avläsning i ${raceName(race)}` });
  for (let r = 0; r < rows; r += 2) svg.append(s('rect', { class: 'band', x: 0, y: r * ROW, width: full, height: ROW }));
  newDay.forEach((is, i) => { if (is && i) svg.append(s('line', { class: 'dayline', x1: i * colW, x2: i * colW, y1: 0, y2: rows * ROW })); });

  const horses = usedHorses(race).filter((h) => obs.some((o) => rankOf(o, h)));
  for (const h of horses.filter((v) => shown.has(v))) {
    const path = horseLines(race, h).filter((p) => p.length > 1).map((part) => part.map(([c, r], i) => {
      if (!i) return `M${x(c)} ${y(r)}`;
      const [pc, pr] = part[i - 1], bend = colW * 0.42;
      return `C${x(pc) + bend} ${y(pr)} ${x(c) - bend} ${y(r)} ${x(c)} ${y(r)}`;
    }).join('')).join('');
    if (path) svg.append(s('g', { 'data-h': h }, s('path', { class: 'halo', d: path }), s('path', { class: 'path', d: path, stroke: colorOf(h) })));
  }
  obs.forEach((o, c) => o.order.forEach((h, r) => {
    const on = shown.has(h);
    const g = s('g', { 'data-h': h, class: on ? 'dot on' : 'dot' },
      s('rect', { class: 'hit', x: x(c) - colW / 2, y: r * ROW, width: colW, height: ROW }),
      ...(on ? [s('circle', { cx: x(c), cy: y(r), r: R, fill: colorOf(h) })] : []),
      s('text', { x: x(c), y: y(r), ...(on ? { fill: textOn(h) } : {}) }, String(h)));
    if (on) g.addEventListener('click', () => onHorse(h));
    svg.append(g);
  }));

  const inner = d('div', 'inner', head, svg);
  const anyStruck = obs.some((o) => o.struck.length);
  if (anyStruck) {
    const row = d('div', 'struckrow');
    obs.forEach((o) => { const cell = d('span', '', o.struck.join(', ')); cell.style.width = `${colW}px`; row.append(cell); });
    inner.append(row);
  }
  const ranks = d('div', 'ranks', d('span', 'corner', 'Plats'));
  for (let r = 1; r <= rows; r++) ranks.append(d('span', r % 2 ? 'rank band' : 'rank', String(r)));
  if (anyStruck) ranks.append(d('span', 'struckhead', 'Strukna'));
  const scroller = d('div', 'scroller', inner);
  scroller.tabIndex = 0;
  scroller.setAttribute('aria-label', 'Tabell, rullas i sidled');
  return d('div', 'chart', ranks, scroller);
}

// Lyfter fram en häst genom att tona ned de andra. null visar alla lika.
export function focusHorse(chart, horse) {
  chart.classList.toggle('focused', horse !== null);
  for (const g of chart.querySelectorAll('[data-h]')) g.classList.toggle('focus', Number(g.dataset.h) === horse);
}
