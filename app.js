import * as L from './logic.js';
import { colorOf, textOn } from './colors.js';
import { openStore, askToKeep } from './storage.js';
import { makeBackup, readBackup, planImport } from './backup.js';
import { makeXlsx } from './xlsx.js';
import { drawChart, focusHorse, dayText } from './chart.js';
import { giveFile, pickFile } from './files.js';

const app = document.getElementById('app');
let store, races = [], stopView = () => {};

// Bygger element. Text läggs alltid in som text, aldrig som HTML.
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const button = (text, onclick, className = '') => h('button', { type: 'button', className, onclick }, text);
const go = (path) => { const to = `#/${path}`; if (location.hash === to) route(); else location.hash = to; };
const badge = (n, extra = '') => { const b = h('span', { className: `badge ${extra}` }, String(n)); b.style.background = colorOf(n); b.style.color = textOn(n); return b; };

function show(...kids) {
  stopView(); stopView = () => {};
  app.replaceChildren(...kids);
  scrollTo(0, 0);
}
const bar = (title, sub, back) => h('header', { className: back === undefined ? 'bar home' : 'bar' },
  h('img', { className: 'logo', src: 'icons/logo.svg', alt: '' }),
  back !== undefined && h('a', { className: 'back', href: `#/${back}`, 'aria-label': 'Tillbaka' }, '‹'),
  h('div', {}, h('h1', {}, title), sub && h('p', {}, sub)));

let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text; t.className = 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 4500);
}

function ask(title, lines, yes, no = 'Avbryt', danger = false) {
  return new Promise((ok) => {
    const dlg = h('dialog', {}, h('h2', {}, title), lines.map((l) => h('p', {}, l)),
      h('div', { className: 'row' }, no && button(no, () => dlg.close('')), button(yes, () => dlg.close('ja'), danger ? 'danger' : 'main')));
    dlg.addEventListener('close', () => { dlg.remove(); ok(dlg.returnValue === 'ja'); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

async function saveRace(race) {
  await store.save(race);
  races = [...races.filter((r) => r.id !== race.id), race];
}

// Påbörjade avläsningar sparas hela tiden, eftersom telefonen kan stänga programmet
// när man växlar till en annan app för att läsa av oddsen.
const DRAFTS = 'kristians-kusar-utkast';
const drafts = () => { try { return JSON.parse(localStorage.getItem(DRAFTS)) ?? {}; } catch { return {}; } };
const setDraft = (key, value) => {
  const all = drafts();
  if (value) all[key] = value; else delete all[key];
  try { localStorage.setItem(DRAFTS, JSON.stringify(all)); } catch { /* utkastet är bara en bekvämlighet */ }
};
const HIDDEN = (id) => `kristians-kusar-dolda-${id}`;
const loadHidden = (id) => { try { return new Set(JSON.parse(localStorage.getItem(HIDDEN(id))) ?? []); } catch { return new Set(); } };
const saveHidden = (id, set) => { try { localStorage.setItem(HIDDEN(id), JSON.stringify([...set])); } catch { /* samma */ } };

const dateText = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const countText = (n) => (n === 1 ? '1 avläsning' : `${n} avläsningar`);

// 1. Mina lopp
async function viewList() {
  const canUndo = await store.canUndo();
  const items = L.sortRaces(races).map((r) => h('li', {}, h('a', { href: `#/lopp/${r.id}` },
    h('span', { className: 'name' }, L.raceName(r)), h('span', { className: 'sub' }, `${dateText(r.date)} · ${countText(r.obs.length)}`))));
  show(bar('Kristians Kusar', races.length ? (races.length === 1 ? '1 sparat lopp' : `${races.length} sparade lopp`) : null), h('main', {},
    h('div', { className: 'row' }, button('Nytt lopp', () => go('nytt'), 'main')),
    races.length ? h('ul', { className: 'races' }, items)
      : h('p', { className: 'empty' }, 'Här samlas dina lopp. Skapa ett lopp och fyll i den första avläsningen.'),
    canUndo && h('div', { className: 'note' }, h('p', {}, 'En kopia har lästs in. Du kan ångra den tills du ändrar något.'),
      button('Ångra inläsningen', async () => { await store.undoImport(); races = await store.all(); toast('Inläsningen är ångrad.'); viewList(); })),
    h('section', { className: 'tools' }, h('h2', {}, 'Flytta och spara undan'),
      h('p', {}, 'Loppen finns bara i den här enheten. Spara en kopia och läs in den i din andra enhet, eller behåll den som reserv.'),
      h('div', { className: 'row' },
        h('button', { type: 'button', disabled: !races.length, onclick: saveCopy }, 'Spara kopia'),
        button('Läs in kopia', loadCopy),
        h('button', { type: 'button', disabled: !races.some((r) => r.obs.length), onclick: () => excel(races.filter((r) => r.obs.length), `kristians-kusar-${L.localDate()}.xlsx`) }, 'Alla lopp till Excel')))));
}

const told = { shared: null, cancelled: null, downloaded: 'Filen ligger bland dina nedladdningar.' };
async function excel(list, name) { const how = await giveFile(makeXlsx(L.sortRaces(list)), name); if (told[how]) toast(told[how]); }
async function saveCopy() {
  const how = await giveFile(new Blob([makeBackup(races)], { type: 'text/plain' }), `kristians-kusar-kopia-${L.localDate()}.txt`);
  if (told[how]) toast(told[how]);
}

async function loadCopy() {
  const file = await pickFile();
  if (!file) return;
  let plan;
  try { plan = planImport(races, readBackup(await file.text())); } catch (e) { await ask('Kopian lästes inte in', [e.message, 'Inget har ändrats.'], 'Stäng', null); return; }
  const { added, updated, unchanged, result } = plan;
  if (!added.length && !updated.length) { await ask('Inget nytt i kopian', ['Alla lopp i kopian finns redan här.'], 'Stäng', null); return; }
  const names = (list) => list.map(L.raceName).join('; ');
  const yes = await ask('Läs in kopian?', [
    added.length && `Nya lopp: ${added.length} (${names(added)})`,
    updated.length && `Uppdateras: ${updated.length} (${names(updated)})`,
    unchanged && `Oförändrade: ${unchanged}`,
    'Inga lopp tas bort.'].filter(Boolean), 'Läs in');
  if (!yes) return;
  await store.importAll(result);
  races = await store.all();
  toast('Kopian är inläst.');
  viewList();
}

// 2. Nytt lopp och ändra lopp
function viewRaceForm(race) {
  const used = race ? L.usedHorses(race) : [];
  let horses = new Set(race ? race.horses : Array.from({ length: 12 }, (_, i) => i + 1));
  const date = h('input', { type: 'date', id: 'datum', required: true, value: race?.date ?? L.localDate() });
  const track = h('input', { type: 'text', id: 'bana', maxLength: 60, autocomplete: 'off', value: race?.track ?? '' });
  const number = h('input', { type: 'text', id: 'loppnummer', maxLength: 10, inputMode: 'numeric', autocomplete: 'off', value: race?.number ?? '' });
  const count = h('strong', {});
  const error = h('p', { className: 'error', role: 'alert' });
  const boxes = Array.from({ length: L.MAX_HORSE }, (_, i) => i + 1).map((n) => {
    const b = h('button', { type: 'button', className: 'horse', onclick: () => {
      if (used.includes(n)) { error.textContent = `Häst ${n} finns redan i en avläsning. Markera den som struken i nästa avläsning i stället.`; return; }
      error.textContent = '';
      if (horses.has(n)) horses.delete(n); else horses.add(n);
      paint();
    } }, String(n));
    return b;
  });
  const paint = () => {
    boxes.forEach((b, i) => { const on = horses.has(i + 1); b.setAttribute('aria-pressed', on); b.style.background = on ? colorOf(i + 1) : ''; b.style.color = on ? textOn(i + 1) : ''; });
    count.textContent = `${horses.size} hästar`;
  };
  const step = (by) => button(by > 0 ? '+' : '−', () => {
    const size = Math.min(L.MAX_HORSE, Math.max(2, horses.size + by));
    horses = new Set([...used, ...Array.from({ length: size }, (_, i) => i + 1)]);
    error.textContent = '';
    paint();
  }, 'step');
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    if (horses.size < 2) { error.textContent = 'Välj minst två hästar.'; return; }
    const data = { date: date.value, track: track.value, number: number.value, horses: [...horses] };
    const made = L.newRace(data);
    const next = race ? { ...race, date: made.date, track: made.track, number: made.number, horses: made.horses, edited: made.edited } : made;
    if (races.some((r) => r.id !== next.id && L.raceKey(r) && L.raceKey(r) === L.raceKey(next))) { error.textContent = 'Det loppet finns redan i Mina lopp.'; return; }
    await saveRace(next);
    askToKeep();
    if (race) go(`lopp/${next.id}`); else location.replace(`#/lopp/${next.id}`);
  } },
  h('div', { className: 'fields' },
    h('label', { htmlFor: 'datum' }, 'Datum', date), h('label', { htmlFor: 'bana' }, 'Bana', track), h('label', { htmlFor: 'loppnummer' }, 'Loppnummer', number)),
  h('fieldset', {}, h('legend', {}, 'Hästar som är med'),
    h('div', { className: 'stepper' }, step(-1), count, step(1), h('span', { className: 'hint' }, 'Tryck på ett nummer för att ta bort eller lägga till det.')),
    h('div', { className: 'grid' }, boxes)),
  error,
  h('div', { className: 'row' }, h('button', { type: 'submit', className: 'main' }, race ? 'Spara ändringar' : 'Skapa lopp'),
    race && button('Ta bort loppet', async () => {
      if (!await ask('Ta bort loppet?', [`${L.raceName(race)} och ${countText(race.obs.length)} tas bort från den här enheten. Det går inte att ångra.`], 'Ta bort', 'Behåll', true)) return;
      await store.remove(race.id);
      races = races.filter((r) => r.id !== race.id);
      toast('Loppet är borttaget.'); location.replace('#/');
    }, 'danger')));
  paint();
  show(bar(race ? 'Ändra lopp' : 'Nytt lopp', race && L.raceName(race), race ? `lopp/${race.id}` : ''), h('main', { className: 'narrow' }, form));
}

// 4. Tabell och diagram i samma bild
function viewRace(race) {
  const obs = L.sortObs(race.obs), hidden = loadHidden(race.id), horses = race.horses;
  let focus = null, chart = null, lastWidth = 0;
  const draft = drafts()[`${race.id}/ny`];
  const place = h('div', { className: 'chartplace' });
  const info = h('p', { className: 'info', role: 'status' });
  const checks = new Map();

  const paintInfo = () => {
    if (focus === null) { info.textContent = 'Tryck på en häst för att lyfta fram den. Tryck på ett klockslag för att rätta avläsningen.'; return; }
    const ranks = L.horseRows(race).find((r) => r.horse === focus).ranks.map((r) => r ?? '–');
    info.replaceChildren(badge(focus), ` Placering: ${ranks.join(' → ')}`);
  };
  const setFocus = (n) => { focus = focus === n ? null : n; focusHorse(chart, focus); paintInfo(); };
  const draw = (keep) => {
    const width = place.clientWidth, old = place.querySelector('.scroller')?.scrollLeft;
    lastWidth = width;
    if (focus !== null && hidden.has(focus)) focus = null;
    chart = drawChart(race, { shown: new Set(horses.filter((n) => !hidden.has(n))), width, onTime: (o) => go(`lopp/${race.id}/avlasning/${o.id}`), onHorse: setFocus });
    place.replaceChildren(chart);
    const sc = chart.querySelector('.scroller');
    sc.scrollLeft = keep ? old : sc.scrollWidth;
    focusHorse(chart, focus); paintInfo();
  };
  const setAll = (on) => { hidden.clear(); if (!on) horses.forEach((n) => hidden.add(n)); changed(); };
  const changed = () => { saveHidden(race.id, hidden); checks.forEach((c, n) => { c.checked = !hidden.has(n); }); draw(true); };

  const rows = L.horseRows(race).map(({ horse, ranks }) => {
    const box = h('input', { type: 'checkbox', id: `hast-${horse}`, checked: !hidden.has(horse), onchange: () => { if (box.checked) hidden.delete(horse); else hidden.add(horse); changed(); } });
    checks.set(horse, box);
    const placed = ranks.filter((r) => typeof r === 'number');
    const move = ranks.at(-1) === 'Struken' ? 'Struken' : placed.length > 1 ? `${placed[0]} → ${placed.at(-1)}` : placed.length ? String(placed[0]) : '–';
    return h('li', {}, h('label', { htmlFor: box.id }, box, badge(horse), h('span', {}, move)));
  });

  show(bar(L.raceName(race), dateText(race.date), ''), h('main', { className: 'race' },
    h('div', { className: 'row' },
      button(draft ? 'Fortsätt avläsningen' : 'Ny avläsning', () => go(`lopp/${race.id}/avlasning/ny`), 'main'),
      h('button', { type: 'button', disabled: !obs.length, onclick: () => excel([race], `${[race.date, race.track, race.number].filter(Boolean).join(' ').replace(/[^\p{L}\p{N} -]/gu, '')}.xlsx`) }, 'Till Excel'),
      button('Ändra lopp', () => go(`lopp/${race.id}/andra`))),
    obs.length ? h('div', { className: 'both' },
      h('section', { 'aria-label': 'Tabell' }, place, info),
      h('section', { className: 'picker' }, h('h2', {}, 'Visa hästar'),
        h('p', { className: 'hint' }, 'Första → senaste placering'),
        h('div', { className: 'row' }, button('Alla', () => setAll(true)), button('Inga', () => setAll(false))),
        h('ul', {}, rows)))
      : h('p', { className: 'empty' }, 'Inga avläsningar än. Tryck på Ny avläsning och fyll i hästarna i oddsordning.')));
  if (!obs.length) return;
  draw(false);
  const watch = new ResizeObserver(() => { if (place.clientWidth && place.clientWidth !== lastWidth) draw(true); });
  watch.observe(place);
  stopView = () => watch.disconnect();
}

// 3. Ny avläsning och rätta avläsning
function viewObs(race, existing) {
  const key = `${race.id}/${existing?.id ?? 'ny'}`;
  const now = () => `${L.localDate()}T${L.localTime()}`;
  const start = existing ? { at: existing.at, order: [...existing.order], struck: [...existing.struck], touched: true }
    : { at: now(), order: [], struck: L.struckBefore(race, now()), touched: false };
  const st = drafts()[key] ?? structuredClone(start); // en egen kopia, så att start visar hur det såg ut från början
  st.order = st.order.filter((n) => race.horses.includes(n));
  st.struck = st.struck.filter((n) => race.horses.includes(n));
  let striking = false, lastTap = [0, 0];

  const date = h('input', { type: 'date', id: 'dag', required: true, value: st.at.slice(0, 10) });
  const time = h('input', { type: 'time', id: 'tid', required: true, value: st.at.slice(11) });
  const typed = h('input', { type: 'text', id: 'nummer', autocomplete: 'off', placeholder: 'Till exempel 5 3 11 1' });
  const status = h('p', { className: 'status', role: 'status' });
  const error = h('p', { className: 'error', role: 'alert' });
  const list = h('ol', { className: 'order' });
  const undo = button('Ångra', () => { st.order.pop(); changed(); });
  const strike = button('Struken', () => { striking = !striking; paint(); }, 'strike');
  const save = h('button', { type: 'submit', className: 'main' }, 'Spara avläsning');

  const boxes = race.horses.map((n) => h('button', { type: 'button', className: 'horse', onclick: () => tap(n) }, h('span', {}, String(n)), h('small', {})));
  const setTime = () => {
    st.at = `${date.value}T${time.value}`; st.touched = true;
    // Ändras tiden innan något är ifyllt gäller de strykningar som fanns vid den nya tiden.
    if (!existing && !st.order.length && String(st.struck) === String(start.struck)) st.struck = start.struck = L.struckBefore(race, st.at);
    st.struck = [...st.struck];
    keep(); paint();
  };
  date.onchange = time.onchange = setTime;

  function tap(n) {
    const t = Date.now();
    if (lastTap[0] === n && t - lastTap[1] < 350) return; // dubbeltryck av misstag
    lastTap = [n, t];
    if (!st.touched && !st.order.length) { st.at = now(); date.value = st.at.slice(0, 10); time.value = st.at.slice(11); }
    if (striking) {
      if (st.struck.includes(n)) st.struck = st.struck.filter((x) => x !== n);
      else { st.struck.push(n); st.order = st.order.filter((x) => x !== n); }
      striking = false;
    } else if (st.struck.includes(n)) { error.textContent = `Häst ${n} är struken. Tryck på Struken och sedan på ${n} för att ta med den igen.`; return; }
    else if (st.order.includes(n)) st.order = st.order.filter((x) => x !== n);
    else st.order.push(n);
    changed();
  }
  const move = (i, by) => { const [n] = st.order.splice(i, 1); st.order.splice(i + by, 0, n); changed(); };
  const dirty = () => JSON.stringify([st.order, st.struck, st.at]) !== JSON.stringify([start.order, start.struck, start.at]);
  const keep = () => setDraft(key, dirty() ? { ...st, saved: Date.now() } : null);

  function changed(fromTyping = false) {
    error.textContent = '';
    if (!fromTyping) typed.value = st.order.join(' ');
    keep(); paint();
  }
  function paint() {
    const missing = L.missingHorses(race.horses, st.order, st.struck);
    race.horses.forEach((n, i) => {
      const b = boxes[i], rank = st.order.indexOf(n) + 1, out = st.struck.includes(n);
      b.className = `horse${rank ? ' placed' : ''}${out ? ' out' : ''}`;
      b.style.background = rank || out ? '' : colorOf(n);
      b.style.color = rank || out ? '' : textOn(n);
      b.lastChild.textContent = out ? 'struken' : rank ? `plats ${rank}` : '';
    });
    strike.setAttribute('aria-pressed', striking);
    undo.disabled = !st.order.length;
    save.disabled = missing.length > 0 || !st.order.length;
    status.textContent = striking ? 'Tryck på hästen som har utgått.'
      : missing.length ? (st.order.length ? `Nästa: plats ${st.order.length + 1}. Kvar: ${missing.join(', ')}` : 'Tryck på favoriten först, sedan den med näst lägst odds.')
        : 'Alla hästar är placerade. Spara avläsningen.';
    list.replaceChildren(...st.order.map((n, i) => h('li', {}, h('span', { className: 'pos' }, String(i + 1)), badge(n), h('span', { className: 'grow' }),
      h('button', { type: 'button', className: 'step', disabled: i === 0, 'aria-label': `Flytta upp häst ${n}`, onclick: () => move(i, -1) }, '▲'),
      h('button', { type: 'button', className: 'step', disabled: i === st.order.length - 1, 'aria-label': `Flytta ned häst ${n}`, onclick: () => move(i, 1) }, '▼'))));
  }
  typed.oninput = () => {
    const p = L.parseOrder(typed.value, race.horses, st.struck);
    if (!st.touched && !st.order.length) { st.at = now(); date.value = st.at.slice(0, 10); time.value = st.at.slice(11); }
    st.order = p.order;
    changed(true);
    error.textContent = [p.unknown.length && `Finns inte med eller är struken: ${p.unknown.join(', ')}.`, p.doubled.length && `Skrivet två gånger: ${p.doubled.join(', ')}.`].filter(Boolean).join(' ');
  };

  const back = `lopp/${race.id}`;
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    if (error.textContent && typed === document.activeElement) return;
    try {
      const next = L.saveObs(race, { id: existing?.id ?? L.newId(), at: `${date.value}T${time.value}`, order: st.order, struck: st.struck, edited: Date.now() });
      await saveRace(next);
    } catch (err) { error.textContent = err.message; return; }
    setDraft(key, null);
    askToKeep();
    location.replace(`#/${back}`);
  } },
  h('div', { className: 'fields two' }, h('label', { htmlFor: 'dag' }, 'Dag', date), h('label', { htmlFor: 'tid' }, 'Tid', time)),
  h('label', { className: 'typed', htmlFor: 'nummer' }, 'Skriv numren i oddsordning, favoriten först', typed),
  status,
  h('div', { className: 'grid' }, boxes),
  h('div', { className: 'row' }, undo, strike), error,
  h('div', { className: 'row sticky' }, save, button('Avbryt', async () => {
    if (dirty() && !await ask('Kasta avläsningen?', ['Det du har fyllt i sparas inte.'], 'Kasta', 'Fortsätt fylla i', true)) return;
    setDraft(key, null); location.replace(`#/${back}`);
  })),
  list,
  existing && h('div', { className: 'row' }, button('Ta bort avläsningen', async () => {
    if (!await ask('Ta bort avläsningen?', [`${dayText(existing.at)} klockan ${existing.at.slice(11)} tas bort. Det går inte att ångra.`], 'Ta bort', 'Behåll', true)) return;
    await saveRace(L.removeObs(race, existing.id));
    setDraft(key, null); location.replace(`#/${back}`);
  }, 'danger')));
  typed.value = st.order.join(' ');
  paint();
  show(bar(existing ? 'Rätta avläsning' : 'Ny avläsning', L.raceName(race), back), h('main', { className: 'narrow' }, form));
  if (matchMedia('(pointer: fine)').matches) typed.focus();
}

function route() {
  document.querySelectorAll('dialog').forEach((d) => d.close(''));
  const [page, id, part, obsId] = location.hash.replace(/^#\/?/, '').split('/');
  if (!page) return viewList();
  if (page === 'nytt') return viewRaceForm(null);
  const race = races.find((r) => r.id === id);
  if (!race) return location.replace('#/');
  if (part === 'andra') return viewRaceForm(race);
  if (part === 'avlasning') {
    const obs = race.obs.find((o) => o.id === obsId);
    return obs || obsId === 'ny' ? viewObs(race, obs) : location.replace(`#/lopp/${id}`);
  }
  return viewRace(race);
}

async function start() {
  try { store = await openStore(); races = await store.all(); } catch {
    show(bar('Kristians Kusar'), h('main', {}, h('p', { className: 'error' }, 'Programmet kan inte spara lopp här. Öppna det i ett vanligt fönster, inte i privat läge.')));
    return;
  }
  const last = Object.entries(drafts()).filter(([k]) => races.some((r) => r.id === k.split('/')[0])).sort((a, b) => b[1].saved - a[1].saved)[0];
  if (!location.hash.slice(2) && last && Date.now() - last[1].saved < 6 * 3600000) {
    const [id, obs] = last[0].split('/');
    history.replaceState(null, '', `#/lopp/${id}`);
    location.hash = `#/lopp/${id}/avlasning/${obs}`;
  } else route();
  addEventListener('hashchange', route);
  // Två flikar på samma dator: hämta det som den andra fliken har sparat.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || /avlasning|nytt|andra/.test(location.hash)) return;
    const fresh = await store.all();
    if (JSON.stringify(L.sortRaces(fresh)) !== JSON.stringify(L.sortRaces(races))) { races = fresh; route(); }
  });
}
await start();

// Gör att programmet startar utan internet. På utvecklingsdatorn bara med ?sw i adressen.
const dev = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && (!dev || location.search.includes('sw'))) navigator.serviceWorker.register('sw.js').catch(() => {});
