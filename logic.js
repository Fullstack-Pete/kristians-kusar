// Lopp, avläsningar, ranking och strukna hästar. Ingen kod här rör skärmen eller lagringen.
//
// lopp:      { id, date:'2026-12-24', track, number, horses:[1,2,…], obs:[…], gone:{obsId:ms}, edited:ms }
// avläsning: { id, at:'2026-12-24T14:05', order:[5,3,11], struck:[7], edited:ms }
//   order står i oddsordning med favoriten först. struck är hästar som har utgått.
// gone minns borttagna avläsningar, så att de inte kommer tillbaka när en äldre kopia läses in.

export const MAX_HORSE = 20;

export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const pad = (n) => String(n).padStart(2, '0');
export const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const byNumber = (a, b) => a - b;
const uniq = (list) => [...new Set(list)];

export function newRace({ date, track, number, horses }, now = Date.now()) {
  return {
    id: newId(), date, track: track.trim(), number: String(number).trim(),
    horses: uniq(horses).sort(byNumber), obs: [], gone: {}, edited: now,
  };
}

export const raceName = (r) => [r.track, r.number && `lopp ${r.number}`].filter(Boolean).join(', ') || 'Lopp utan namn';

// Samma datum, bana och loppnummer räknas som samma lopp, även om det har skapats på två enheter.
export function raceKey(r) {
  return r.track && r.number ? [r.date, r.track.toLowerCase(), r.number.toLowerCase()].join('|') : null;
}

export const sortObs = (obs) => [...obs].sort((a, b) => a.at.localeCompare(b.at) || a.edited - b.edited);
export const sortRaces = (races) => [...races].sort((a, b) =>
  b.date.localeCompare(a.date) || a.track.localeCompare(b.track, 'sv') || a.number.localeCompare(b.number, 'sv', { numeric: true }));

export const usedHorses = (race) => uniq(race.obs.flatMap((o) => [...o.order, ...o.struck])).sort(byNumber);

// Tolkar text från tangentbordet, till exempel "5 3 11 1".
export function parseOrder(text, horses, struck = []) {
  const order = [], unknown = [], doubled = [];
  for (const n of text.split(/[^0-9]+/).filter(Boolean).map(Number)) {
    if (!horses.includes(n) || struck.includes(n)) unknown.push(n);
    else if (order.includes(n)) doubled.push(n);
    else order.push(n);
  }
  return { order, unknown: uniq(unknown), doubled: uniq(doubled) };
}

export const missingHorses = (horses, order, struck) => horses.filter((h) => !order.includes(h) && !struck.includes(h));

// En ny avläsning börjar med de hästar som redan var strukna vid den tidpunkten.
export function struckBefore(race, at) {
  const earlier = sortObs(race.obs).filter((o) => o.at <= at);
  return earlier.length ? [...earlier.at(-1).struck] : [];
}

export function saveObs(race, obs) {
  const missing = missingHorses(race.horses, obs.order, obs.struck);
  if (missing.length) throw new Error(`Häst ${missing.join(', ')} är varken placerad eller struken.`);
  if (!obs.order.length) throw new Error('Minst en häst måste vara placerad.');
  if (race.obs.some((o) => o.id !== obs.id && o.at === obs.at)) throw new Error('Det finns redan en avläsning med samma dag och tid.');
  const clean = { id: obs.id, at: obs.at, order: [...obs.order], struck: [...obs.struck].sort(byNumber), edited: obs.edited ?? Date.now() };
  return { ...race, obs: sortObs([...race.obs.filter((o) => o.id !== obs.id), clean]) };
}

export function removeObs(race, id, now = Date.now()) {
  return { ...race, obs: race.obs.filter((o) => o.id !== id), gone: { ...race.gone, [id]: now } };
}

export function rankOf(obs, horse) {
  const i = obs.order.indexOf(horse);
  return i < 0 ? null : i + 1;
}

// Tabellen som den ser ut i programmet: en rad per placering, en kolumn per avläsning.
export function rankRows(race) {
  const obs = sortObs(race.obs);
  const rows = Math.max(0, ...obs.map((o) => o.order.length));
  return Array.from({ length: rows }, (_, i) => obs.map((o) => o.order[i] ?? null));
}

// En rad per häst: placering, 'Struken' eller null vid varje avläsning.
export function horseRows(race) {
  const obs = sortObs(race.obs);
  return race.horses.map((horse) => ({
    horse, ranks: obs.map((o) => rankOf(o, horse) ?? (o.struck.includes(horse) ? 'Struken' : null)),
  }));
}

// Hästens linje: sammanhängande bitar av [kolumn, rad]. Den bryts där hästen saknas.
export function horseLines(race, horse) {
  const parts = [];
  let open = null;
  sortObs(race.obs).forEach((o, col) => {
    const rank = rankOf(o, horse);
    if (rank === null) { open = null; return; }
    if (!open) parts.push(open = []);
    open.push([col, rank - 1]);
  });
  return parts;
}
