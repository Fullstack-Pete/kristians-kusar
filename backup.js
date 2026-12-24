// Spara kopia och Läs in kopia. Kopian är en textfil med alla lopp.
import { MAX_HORSE, raceKey, sortObs, usedHorses } from './logic.js';

const APP = 'kristians-kusar';
export const FORMAT = 1;

export const makeBackup = (races) => JSON.stringify({ app: APP, format: FORMAT, saved: new Date().toISOString(), races }, null, 1);

const isText = (v, max = 100) => typeof v === 'string' && v.length <= max;
const isId = (v) => typeof v === 'string' && /^[0-9a-zA-Z-]{1,64}$/.test(v);
const isTime = (v) => Number.isFinite(v) && v >= 0;
const isHorses = (v) => Array.isArray(v) && new Set(v).size === v.length && v.every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_HORSE);

function cleanObs(o) {
  if (!o || !isId(o.id) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(o.at) || !isHorses(o.order) || !isHorses(o.struck)
    || !isTime(o.edited) || o.order.some((h) => o.struck.includes(h))) throw new Error('bad');
  return { id: o.id, at: o.at, order: o.order, struck: o.struck, edited: o.edited };
}

const allHorses = (race) => [...new Set([...race.horses, ...usedHorses(race)])].sort((a, b) => a - b);

function cleanRace(r) {
  if (!r || !isId(r.id) || !/^\d{4}-\d\d-\d\d$/.test(r.date) || !isText(r.track) || !isText(r.number, 20)
    || !isHorses(r.horses) || !Array.isArray(r.obs) || !isTime(r.edited)) throw new Error('bad');
  const gone = Object.entries(r.gone ?? {});
  if (!gone.every(([id, t]) => isId(id) && isTime(t))) throw new Error('bad');
  const race = { id: r.id, date: r.date, track: r.track, number: r.number, horses: r.horses, obs: sortObs(r.obs.map(cleanObs)), gone: Object.fromEntries(gone), edited: r.edited };
  race.horses = allHorses(race);
  return race;
}

// Läser en fil och kontrollerar varje uppgift. Går något inte att läsa ändras ingenting.
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Filen är ingen kopia från Kristians Kusar, eller så är den skadad.'); }
  if (data?.app !== APP || !Array.isArray(data.races)) throw new Error('Filen är ingen kopia från Kristians Kusar.');
  if (!(data.format <= FORMAT)) throw new Error('Kopian kommer från en nyare version av programmet. Öppna programmet med internet på, stäng det och öppna det igen. Läs sedan in kopian på nytt.');
  try { return data.races.map(cleanRace); } catch { throw new Error('Kopian är skadad. Skapa en ny kopia och försök igen.'); }
}

export function mergeRace(mine, theirs) {
  const gone = { ...mine.gone };
  for (const [id, t] of Object.entries(theirs.gone)) gone[id] = Math.max(gone[id] ?? 0, t);
  const obs = new Map(mine.obs.map((o) => [o.id, o]));
  for (const o of theirs.obs) if (!obs.has(o.id) || o.edited > obs.get(o.id).edited) obs.set(o.id, o);
  for (const [id, t] of Object.entries(gone)) if (obs.has(id) && t >= obs.get(id).edited) obs.delete(id);
  const top = theirs.edited > mine.edited ? theirs : mine;
  const race = { ...mine, date: top.date, track: top.track, number: top.number, edited: top.edited, gone, obs: sortObs([...obs.values()]) };
  race.horses = allHorses({ ...race, horses: top.horses });
  return race;
}

const same = (a, b) => JSON.stringify([a.date, a.track, a.number, a.horses, a.obs.map((o) => [o.id, o.at, o.order, o.struck])])
  === JSON.stringify([b.date, b.track, b.number, b.horses, b.obs.map((o) => [o.id, o.at, o.order, o.struck])]);

// Räknar ut vad en inläsning skulle göra, utan att ändra något. Inga lopp tas någonsin bort.
export function planImport(mine, theirs) {
  const result = [...mine], added = [], updated = [];
  let unchanged = 0;
  for (const t of theirs) {
    let i = result.findIndex((r) => r.id === t.id);
    if (i < 0 && raceKey(t)) i = result.findIndex((r) => raceKey(r) === raceKey(t));
    if (i < 0) { result.push(t); added.push(t); continue; }
    const merged = mergeRace(result[i], t);
    if (same(result[i], merged)) unchanged += 1; else updated.push(merged);
    result[i] = merged;
  }
  return { result, added, updated, unchanged };
}
