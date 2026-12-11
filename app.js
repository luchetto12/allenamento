'use strict';
/* ---------- utilità ---------- */
const KEY = 'allenamento.v1';
const $ = s => document.querySelector(s);
const app = $('#app'), tabsEl = $('#tabs'), timerEl = $('#timer'), sheetEl = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const fmt = n => n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ',');
const norm = n => String(n).trim().toLowerCase();
const DAY = 86400000;
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const ago = t => { const n = Math.round((startOfDay(Date.now()) - startOfDay(t)) / DAY); return n <= 0 ? 'oggi' : n === 1 ? 'ieri' : n + ' giorni fa'; };
const dateLong = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const dateShort = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const mmss = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return (h ? h + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') : Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0'); };
const mins = ms => Math.max(1, Math.round(ms / 60000)) + ' min';
const setTxt = s => (s.w ? fmt(s.w) + ' kg × ' : '') + s.r + (s.w ? '' : ' rep');

const ICO = {
  back: '<path d="M15 5l-7 7 7 7"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', note: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/>', chev: '<path d="M9 5l7 7-7 7"/>', more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  list: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  chart: '<path d="M4 19h16M7 15l3.5-4 3 2.5L18 7"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'
};
const ico = (n, c = '') => `<svg class="${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICO[n]}</svg>`;

/* ---------- stato ---------- */
const defaults = () => ({ v: 1, routines: [], history: [], active: null, pins: {}, body: [], settings: { defaultRest: 90, sound: true } });
function hydrate(d) { const b = defaults(); return Object.assign(b, d, { settings: Object.assign(b.settings, d.settings) }); }
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.routines)) return hydrate(d); } catch (e) { } return defaults(); }
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
let route = { view: 'home' };
function go(view, extra = {}) { route = { view, ...extra }; render(true); }

const work = e => e.sets.filter(s => !s.warm);   // le serie di riscaldamento non contano in numeri, grafici e record
const volume = w => w.exercises.reduce((a, e) => a + work(e).reduce((b, s) => b + (s.w || 0) * s.r, 0), 0);
let histOpen = null;
const gkey = w => S.routines.some(r => r.id === w.routineId) ? w.routineId : 'n:' + norm(w.name);
const setCount = w => w.exercises.reduce((a, e) => a + work(e).length, 0);
function lastSets(name) { const k = norm(name); for (const w of S.history) { const e = w.exercises.find(x => norm(x.name) === k); if (e) return e.sets; } return null; }
function lastWhen(name) { const k = norm(name), w = S.history.find(w => w.exercises.some(x => norm(x.name) === k)); return w ? w.start : 0; }
function lastNote(name) { const k = norm(name); for (const w of S.history) { const e = w.exercises.find(x => norm(x.name) === k); if (e && e.note) return { text: e.note, t: w.start }; } return null; }
const pinOf = name => S.pins[norm(name)] || '';   // nota fissa: resta legata all'esercizio, in ogni scheda
function knownNames() { const m = new Map(); const add = n => { if (n && !m.has(norm(n))) m.set(norm(n), n.trim()); }; S.history.forEach(w => w.exercises.forEach(e => add(e.name))); S.routines.forEach(r => r.exercises.forEach(e => add(e.name))); return [...m.values()]; }

/* promemoria backup: almeno 5 allenamenti non ancora messi al sicuro, e non rimandato negli ultimi 7 giorni */
const unsaved = () => S.history.filter(w => w.start > (S.settings.lastBackup || 0)).length;
const backupDue = () => unsaved() >= 5 && Date.now() - (S.settings.backupLater || 0) > 7 * DAY;
function backedUp() { S.settings.lastBackup = Date.now(); save(); if (route.view === 'home' || route.view === 'settings') render(); }

/* ---------- viste ---------- */
const views = {
  home() {
    const monday = startOfDay(Date.now()) - ((new Date().getDay() + 6) % 7) * DAY;
    const week = S.history.filter(w => w.start >= monday).length;
    const last = S.history[0];
    return `<p class="eyebrow">${dateLong(Date.now())}</p><h1>Allenamento</h1>
    ${S.active ? `<button class="resume" data-a="resume"><span class="dot"></span><span class="grow"><b>Allenamento in corso</b><br><span class="small">${esc(S.active.name)} · tocca per riprendere</span></span>${ico('chev', 'chev')}</button>` : ''}
    ${S.active ? '' : pending(startOfDay(Date.now())).map(p => `<div class="card bk today-plan"><div class="row"><span class="grow"><span class="small muted">In programma oggi</span><b class="ellipsis" style="display:block;font-size:19px">${esc(rname(p.routineId))}</b></span><button class="btn sm" data-a="start" data-id="${p.routineId}">Inizia</button></div></div>`).join('')}
    ${backupDue() ? `<div class="card bk"><b>Metti al sicuro i tuoi allenamenti</b><p>${unsaved()} allenamenti sono salvati solo su questo telefono. ${S.settings.lastBackup ? 'Ultimo backup ' + ago(S.settings.lastBackup) + '.' : 'Non hai ancora fatto un backup.'}</p>
    <div class="row"><button class="btn sm" data-a="export">Fai il backup</button><button class="btn plain sm" data-a="bk-later">Più tardi</button></div></div>` : ''}
    <div class="stats"><div class="stat"><b>${week}</b><span>settimana</span></div><div class="stat"><b>${S.history.length}</b><span>in totale</span></div><div class="stat"><b>${last ? ago(last.start).replace(' giorni fa', ' gg') : '–'}</b><span>ultimo</span></div></div>
    <h2>Le tue schede</h2>
    ${S.routines.length ? S.routines.map(r => {
      const l = S.history.find(w => w.routineId === r.id);
      return `<div class="card r-card"><div class="row"><h3 class="grow ellipsis">${esc(r.name)}</h3><button class="btn soft sm" data-a="edit" data-id="${r.id}">Modifica</button></div>
      <p class="preview">${r.exercises.length} esercizi${l ? ' · fatta ' + ago(l.start) : ''}<br>${esc(r.exercises.map(e => e.name).join(' · '))}</p>
      <button class="btn wide" data-a="start" data-id="${r.id}">Inizia</button></div>`;
    }).join('') : `<div class="card empty"><span class="leaf">🔥</span>Nessuna scheda ancora.<br>Creane una con i tuoi esercizi e sei pronto.</div>`}
    <button class="btn ghost wide" data-a="new">+ Nuova scheda</button>`;
  },

  edit() {
    const d = route.draft;
    return `<div class="topbar"><button class="icon-btn" data-a="home" aria-label="Annulla">${ico('back')}</button><h3>${route.isNew ? 'Nuova scheda' : 'Modifica scheda'}</h3><span style="width:44px"></span></div>
    <label class="field"><span>Nome della scheda</span><input class="inp" data-f="rname" value="${esc(d.name)}" placeholder="Es. Giorno A – Petto" autocomplete="off"></label>
    <h2>Esercizi</h2>
    ${d.exercises.map((e, i) => `<div class="card"><div class="e-head"><span class="idx">${i + 1}</span>
      <button class="icon-btn" data-a="ex-up" data-i="${i}" aria-label="Sposta su" ${i ? '' : 'disabled style="opacity:.25"'}>${ico('up')}</button>
      <button class="icon-btn" data-a="ex-down" data-i="${i}" aria-label="Sposta giù" ${i < d.exercises.length - 1 ? '' : 'disabled style="opacity:.25"'}>${ico('down')}</button>
      <button class="icon-btn" data-a="ex-del" data-i="${i}" aria-label="Rimuovi">${ico('x')}</button></div>
      <label class="field"><span>Esercizio</span><input class="inp" data-f="ename" data-i="${i}" value="${esc(e.name)}" placeholder="Es. Panca piana" list="names" autocomplete="off" autocapitalize="sentences"></label>
      <div class="trio"><label class="field"><span>Serie</span><input class="inp c" inputmode="numeric" data-f="esets" data-i="${i}" value="${esc(e.sets)}"></label>
      <label class="field"><span>Rep</span><input class="inp c" inputmode="numbers-and-punctuation" data-f="ereps" data-i="${i}" value="${esc(e.reps)}" placeholder="8-10"></label>
      <label class="field"><span>Recupero s</span><input class="inp c" inputmode="numeric" data-f="erest" data-i="${i}" value="${esc(e.rest)}"></label></div></div>`).join('')}
    <datalist id="names">${knownNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <button class="btn ghost wide" data-a="ex-add">+ Aggiungi esercizio</button>
    <div style="height:18px"></div>
    <button class="btn wide" data-a="save-routine">Salva scheda</button>
    ${route.isNew ? '' : '<button class="btn soft wide" data-a="dup-routine">Duplica scheda</button><button class="btn danger wide" data-a="del-routine">Elimina scheda</button>'}`;
  },

  session() {
    const a = S.active;
    if (!a) { route = { view: 'home' }; return views.home(); }
    const all = a.exercises.flatMap(e => e.sets), done = all.filter(s => s.done).length;
    return `<header class="sbar"><button class="icon-btn" data-a="home" aria-label="Indietro">${ico('back')}</button>
      <div class="sbar-mid"><strong>${esc(a.name)}</strong><span><span id="elapsed">${clock(Date.now() - a.start)}</span> · <span>${done}/${all.length} serie</span></span></div>
      <button class="btn sm" data-a="finish">Fine</button></header>
    <div class="prog"><i style="width:${all.length ? done / all.length * 100 : 0}%"></i></div>
    ${a.exercises.map((ex, ei) => {
      const last = lastSets(ex.name), note = lastNote(ex.name), adv = advice(ex, last);
      const nd = ex.sets.filter(s => s.done).length, cur = ex.sets.findIndex(s => !s.done);
      return `<div class="card x-card"><div class="row"><p class="x-name grow">${esc(ex.name)}</p><span class="x-count ${nd === ex.sets.length ? 'all' : ''}">${nd}/${ex.sets.length}</span><button class="icon-btn x-more" data-a="ex-menu" data-e="${ei}" aria-label="Opzioni per ${esc(ex.name)}">${ico('more')}</button></div>
      <div class="x-chips"><span>${work(ex).length} × ${esc(ex.reps || '–')}</span><span>Recupero ${ex.rest}s</span></div>
      ${pinOf(ex.name) ? `<button class="x-pin" data-a="pin" data-e="${ei}"><span>📍 Promemoria fisso</span>${esc(pinOf(ex.name))}</button>` : ''}
      ${last ? `<div class="x-last"><p>Ultima volta<span>${ago(lastWhen(ex.name))}</span></p><div class="l-sets">${last.map((s, i) => `<div><i>${s.warm ? 'Riscaldamento' : last.slice(0, i + 1).filter(x => !x.warm).length + 'ª serie'}</i>${s.w ? `<b>${fmt(s.w)}</b><u>kg</u><em>×</em>` : ''}<b>${s.r}</b><u>rep</u></div>`).join('')}</div></div>` : ''}
      ${adv ? `<div class="x-up"><span class="grow"><b>${adv.w ? `Pronto a salire: prova ${fmt(adv.w)} kg` : 'Pronto a salire: prova una ripetizione in più'}</b>L’ultima volta hai chiuso tutte le serie${adv.w ? ` con ${fmt(adv.from)} kg` : ''}.</span><button data-a="adv-off" data-e="${ei}">${adv.w ? `Tengo ${fmt(adv.from)}` : 'No, uguale'}</button></div>` : ''}
      ${note ? `<div class="x-note"><span>📌 Nota · ${ago(note.t)}</span>${esc(note.text)}</div>` : ''}
      <div class="sets">
      ${ex.sets.map((s, si) => { const p = hint(ex, si, last), ed = editing && editing.ei === ei && editing.si === si, lk = s.done && !ed; return `<div class="set ${s.done ? 'done' : ''} ${ed ? 'edit' : ''} ${si === cur ? 'cur' : ''} ${s.warm ? 'warm' : ''}"><button class="n" data-a="warm" data-e="${ei}" data-s="${si}" aria-label="${s.warm ? 'Serie di riscaldamento: tocca per contarla come serie normale' : 'Tocca per segnarla come riscaldamento'}">${s.warm ? 'R' : ex.sets.slice(0, si + 1).filter(x => !x.warm).length}</button>
        <label class="fld" ${lk ? `data-a="set-edit" data-e="${ei}" data-s="${si}" data-k="w"` : ''}><input class="num" ${lk ? 'readonly' : ''} inputmode="decimal" data-f="w" data-e="${ei}" data-s="${si}" value="${esc(s.w)}" placeholder="${p.w == null ? '–' : fmt(p.w)}" aria-label="Kg"><i>kg</i></label>
        <label class="fld" ${lk ? `data-a="set-edit" data-e="${ei}" data-s="${si}" data-k="r"` : ''}><input class="num" ${lk ? 'readonly' : ''} inputmode="numeric" data-f="r" data-e="${ei}" data-s="${si}" value="${esc(s.r)}" placeholder="${esc(p.r ?? ex.reps ?? '')}" aria-label="Ripetizioni"><i>rep</i></label>
        ${ed ? `<button class="check ok" data-a="check" data-e="${ei}" data-s="${si}" aria-label="Conferma la modifica">Ok</button></div>
        <div class="s-edit"><button data-a="set-undone" data-e="${ei}" data-s="${si}">Segna come non fatta</button><button data-a="set-cancel">Annulla modifica</button></div>` : `<button class="check" data-a="check" data-e="${ei}" data-s="${si}" aria-label="${s.done ? 'Serie fatta: tocca per correggerla' : 'Segna serie ' + (si + 1)}">${ico('check')}</button></div>`}`; }).join('')}
      </div><div class="set-tools">${ex.sets.some(s => s.warm) ? `<span class="w-step"><button data-a="warm-del" data-e="${ei}" aria-label="Togli una serie di riscaldamento">−</button><span>Riscaldamento</span><button data-a="warm-add" data-e="${ei}" aria-label="Aggiungi una serie di riscaldamento">+</button></span>` : `<button class="w-add" data-a="warm-add" data-e="${ei}">+ Riscaldamento</button>`}<span class="w-step"><button data-a="set-del" data-e="${ei}" aria-label="Togli una serie" ${work(ex).length > 1 ? '' : 'disabled'}>−</button><span>Serie</span><button data-a="set-add" data-e="${ei}" aria-label="Aggiungi una serie">+</button></span></div>
      <label class="note-in">${ico('note')}<textarea data-f="note" data-e="${ei}" rows="1" maxlength="300" placeholder="${note ? 'Scrivi una nuova nota…' : 'Nota per la prossima volta…'}" aria-label="Nota">${esc(ex.note || '')}</textarea></label></div>`;
    }).join('')}
    <button class="btn ghost wide" data-a="x-add">+ Aggiungi esercizio</button>
    <div style="height:18px"></div>
    <button class="btn wide" data-a="finish">Termina allenamento</button>
    <button class="btn danger wide" data-a="discard">Annulla allenamento</button>`;
  },

  history() {
    const mode = S.settings.histMode || 'cal';
    const head = `<h1>Storico</h1><div class="seg h-seg">${[['cal', 'Calendario'], ['list', 'Per scheda']].map(([m, l]) => `<button class="${m === mode ? 'on' : ''}" data-a="hist-mode" data-m="${m}">${l}</button>`).join('')}</div>`;
    if (mode === 'cal') return head + calendar();
    if (!S.history.length) return head + `<div class="card empty"><span class="leaf">📓</span>Qui troverai gli allenamenti fatti, divisi per scheda.</div>`;
    const groups = new Map();
    S.routines.forEach(r => groups.set(r.id, { name: r.name, items: [] }));
    S.history.forEach(w => { const k = gkey(w); if (!groups.has(k)) groups.set(k, { name: w.name, items: [] }); groups.get(k).items.push(w); });
    return head + [...groups].filter(([, g]) => g.items.length).sort((a, b) => b[1].items[0].start - a[1].items[0].start).map(([k, g]) => {
      const open = histOpen === k, n = g.items.length;
      return `<button class="g-banner ${open ? 'open' : ''}" data-a="group" data-k="${esc(k)}" aria-expanded="${open}"><span class="grow"><b class="ellipsis">${esc(g.name)}</b><span>${n} ${n === 1 ? 'allenamento' : 'allenamenti'} · ultimo ${ago(g.items[0].start)}</span></span>${ico('chev', 'chev')}</button>
      ${open ? `<div class="g-list">${g.items.map(w => { const d = new Date(w.start); return `<button class="card h-item" data-a="detail" data-id="${w.id}">
        <span class="h-date"><b>${d.getDate()}</b><span>${d.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '')}</span></span>
        <span class="grow"><b class="ellipsis" style="display:block;text-transform:capitalize">${d.toLocaleDateString('it-IT', { weekday: 'long' })}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}</b><span class="small muted">${mins(w.end - w.start)} · ${setCount(w)} serie · ${fmt(Math.round(volume(w)))} kg</span></span>${ico('chev', 'chev')}</button>`; }).join('')}</div>` : ''}`;
    }).join('');
  },

  detail() {
    const idx = S.history.findIndex(w => w.id === route.id), w = S.history[idx];
    if (!w) { route = { view: 'history' }; return views.history(); }
    const older = S.history.slice(idx + 1);
    return `<div class="topbar"><button class="icon-btn" data-a="tab" data-v="history" aria-label="Indietro">${ico('back')}</button><h3>${esc(w.name)}</h3><span style="width:44px"></span></div>
    <p class="eyebrow" style="text-align:center;margin-bottom:14px">${dateLong(w.start)}</p>
    <div class="stats"><div class="stat"><b>${mins(w.end - w.start).replace(' min', '')}</b><span>minuti</span></div><div class="stat"><b>${setCount(w)}</b><span>serie</span></div><div class="stat"><b>${fmt(Math.round(volume(w)))}</b><span>kg totali</span></div></div>
    <h2>Esercizi</h2>
    ${w.exercises.map(e => {
      const ws = work(e), nw = e.sets.length - ws.length;
      const prev = older.flatMap(o => o.exercises.filter(x => norm(x.name) === norm(e.name)).flatMap(x => work(x).map(s => s.w || 0)));
      const pr = prev.length && ws.length && Math.max(...ws.map(s => s.w || 0)) > Math.max(...prev);
      const hasW = e.sets.some(s => s.w), top = Math.max(...ws.map(s => hasW ? s.w || 0 : s.r));
      const reps = ws.reduce((x, s) => x + s.r, 0), vol = ws.reduce((x, s) => x + (s.w || 0) * s.r, 0);
      return `<div class="card d-card"><p class="x-name">${esc(e.name)}${pr ? '<span class="badge">Record</span>' : ''}</p>
      <p class="x-meta">${ws.length} serie · ${reps} rep${hasW ? ' · ' + fmt(Math.round(vol)) + ' kg totali' : ' · corpo libero'}${nw ? ' · + ' + nw + ' di riscaldamento' : ''}</p>
      <div class="d-table ${hasW ? '' : 'no-w'}"><div class="d-row d-head"><span>#</span>${hasW ? '<span>Kg</span>' : ''}<span>Rep</span><span>Recupero</span></div>
      ${e.sets.map((s, i) => `<div class="d-row ${s.warm ? 'warm' : (hasW ? s.w || 0 : s.r) === top ? 'top' : ''}"><span class="d-n">${s.warm ? 'R' : e.sets.slice(0, i + 1).filter(x => !x.warm).length}</span>${hasW ? `<b>${fmt(s.w || 0)}</b>` : ''}<b>${s.r}</b><span class="d-rest">${s.rest ? mmss(s.rest) : '–'}</span></div>`).join('')}</div>${e.note ? `<div class="x-note"><span>📌 Nota</span>${esc(e.note)}</div>` : ''}</div>`;
    }).join('')}
    <button class="btn soft wide" data-a="fix" data-id="${w.id}">Correggi allenamento</button>
    <button class="btn danger wide" data-a="del-workout" data-id="${w.id}">Elimina allenamento</button>`;
  },

  done() {
    const idx = S.history.findIndex(w => w.id === route.id), w = S.history[idx];
    if (!w) { route = { view: 'home' }; return views.home(); }
    const older = S.history.slice(idx + 1), before = older.find(o => gkey(o) === gkey(w)), recs = records(w, older);
    const dv = before ? Math.round(volume(w) - volume(before)) : 0;
    return `<div class="hero"><span class="h-ok">${ico('check')}</span><h1>Allenamento completato</h1><p>${esc(w.name)} · ${dateLong(w.start)}</p></div>
    <div class="stats"><div class="stat"><b>${mins(w.end - w.start).replace(' min', '')}</b><span>minuti</span></div><div class="stat"><b>${setCount(w)}</b><span>serie</span></div><div class="stat"><b>${fmt(Math.round(volume(w)))}</b><span>kg totali</span></div></div>
    ${before ? `<p class="vs ${dv > 0 ? 'up' : ''}">${dv > 0 ? `<b>+${fmt(dv)} kg</b> rispetto all’ultima volta (${ago(before.start)})` : dv < 0 ? `<b>${fmt(dv).replace('-', '−')} kg</b> rispetto all’ultima volta (${ago(before.start)})` : `Stessi kg totali dell’ultima volta (${ago(before.start)})`}</p>` : `<p class="vs">Prima volta con questa scheda: da qui in poi vedrai i confronti.</p>`}
    <h2>${recs.length ? (recs.length === 1 ? 'Un record battuto' : recs.length + ' record battuti') : 'Record'}</h2>
    ${recs.length ? recs.map(r => `<div class="card rec"><span class="r-ico">🏆</span><span class="grow"><b class="ellipsis">${esc(r.name)}</b><span>${r.was}</span></span><strong>${r.now}</strong></div>`).join('') : `<div class="card empty" style="padding:18px">Nessun record stavolta.<br>Ci sei stato, ed è questo che fa i risultati.</div>`}
    <div style="height:8px"></div>
    <button class="btn wide" data-a="home">Torna alla Home</button>
    <button class="btn soft wide" data-a="detail" data-id="${w.id}">Vedi il dettaglio</button>`;
  },

  fix() {
    const d = route.draft, day = new Date(d.start - new Date(d.start).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    return `<div class="topbar"><button class="icon-btn" data-a="${d.isNew ? 'tab' : 'detail'}" data-v="history" data-id="${d.id}" aria-label="Annulla">${ico('back')}</button><h3>${d.isNew ? 'Aggiungi allenamento' : 'Correggi allenamento'}</h3><span style="width:44px"></span></div>
    <label class="field"><span>Giorno</span><input class="inp" type="date" data-f="hdate" value="${day}" max="${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}"></label>
    <h2>Esercizi</h2>
    ${d.exercises.map((e, ei) => `<div class="card x-card"><div class="row"><input class="inp grow" data-f="hname" data-e="${ei}" value="${esc(e.name)}" placeholder="Nome esercizio" list="names" autocomplete="off" autocapitalize="sentences" aria-label="Esercizio"><button class="icon-btn" data-a="fix-ex-del" data-e="${ei}" aria-label="Togli esercizio">${ico('x')}</button></div>
      <div class="sets">${e.sets.map((st, si) => `<div class="set ${st.warm ? 'warm' : ''}"><button class="n" data-a="fix-warm" data-e="${ei}" data-s="${si}" aria-label="${st.warm ? 'Riscaldamento: tocca per contarla come serie normale' : 'Tocca per segnarla come riscaldamento'}">${st.warm ? 'R' : e.sets.slice(0, si + 1).filter(x => !x.warm).length}</button>
        <label class="fld"><input class="num" inputmode="decimal" data-f="hw" data-e="${ei}" data-s="${si}" value="${esc(st.w)}" placeholder="–" aria-label="Kg"><i>kg</i></label>
        <label class="fld"><input class="num" inputmode="numeric" data-f="hr" data-e="${ei}" data-s="${si}" value="${esc(st.r)}" aria-label="Ripetizioni"><i>rep</i></label>
        <button class="icon-btn" data-a="fix-set-del" data-e="${ei}" data-s="${si}" aria-label="Togli serie ${si + 1}">${ico('x')}</button></div>`).join('')}</div>
      <div class="set-tools"><button data-a="fix-set-add" data-e="${ei}">+ Serie</button></div>
      <label class="note-in">${ico('note')}<textarea data-f="hnote" data-e="${ei}" rows="1" maxlength="300" placeholder="Nota…" aria-label="Nota">${esc(e.note || '')}</textarea></label></div>`).join('')}
    <datalist id="names">${knownNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <button class="btn ghost wide" data-a="fix-ex-add">+ Aggiungi esercizio</button>
    <div style="height:18px"></div>
    <button class="btn wide" data-a="fix-save">${d.isNew ? 'Salva allenamento' : 'Salva correzioni'}</button>`;
  },

  progress() {
    const mode = S.settings.progMode || 'ex';
    const head = `<h1>Progressi</h1><div class="seg h-seg">${[['ex', 'Esercizi'], ['body', 'Peso corporeo']].map(([m, l]) => `<button class="${m === mode ? 'on' : ''}" data-a="prog-mode" data-m="${m}">${l}</button>`).join('')}</div>`;
    return head + (mode === 'body' ? bodyView() : exProgress());
  },

  settings() {
    return `<h1>Altro</h1>
    <div class="card"><div class="s-row"><span class="grow">Recupero predefinito (secondi)</span><input class="inp c" inputmode="numeric" data-f="defrest" value="${S.settings.defaultRest}"></div>
    <button class="s-row" data-a="sound"><span class="grow">Suono a fine recupero</span><span class="switch ${S.settings.sound ? 'on' : ''}"></span></button></div>
    <h2>Backup</h2>
    <div class="card"><p class="small muted" style="margin:0 0 12px">I dati sono salvati solo su questo telefono. Ogni tanto esporta un backup e conservalo su File o iCloud.<br><b>${S.settings.lastBackup ? 'Ultimo backup: ' + ago(S.settings.lastBackup) : 'Nessun backup fatto finora'}</b>${unsaved() && S.settings.lastBackup ? ' · ' + unsaved() + ' allenamenti nuovi da allora' : ''}</p>
    <button class="btn soft wide" data-a="export">Esporta backup</button><div style="height:8px"></div>
    <button class="btn soft wide" data-a="import">Importa backup</button><input type="file" id="file" accept=".json,application/json" hidden></div>
    <h2>Installazione</h2>
    <div class="card"><b>Aggiungi alla schermata Home</b><ol class="steps"><li>Apri questa pagina in Safari</li><li>Tocca Condividi</li><li>Scegli “Aggiungi alla schermata Home”</li></ol></div>
    <button class="btn danger wide" data-a="wipe">Cancella tutti i dati</button>`;
  }
};

function exProgress() {
  const names = [...new Map(S.history.flatMap(w => w.exercises.filter(e => work(e).length).map(e => [norm(e.name), e.name]))).values()];
  if (!names.length) return `<div class="card empty"><span class="leaf">📈</span>Dopo il primo allenamento vedrai qui grafici e record.</div>`;
  const sel = names.find(n => norm(n) === route.ex) || names[0], k = norm(sel), metric = route.metric || 'peso';
  const pts = S.history.slice().reverse().map(w => { const sets = w.exercises.filter(e => norm(e.name) === k).flatMap(work); return sets.length ? { t: w.start, sets } : null; }).filter(Boolean);
  const all = pts.flatMap(p => p.sets);
  const best = all.reduce((a, s) => (s.w || 0) > (a.w || 0) || ((s.w || 0) === (a.w || 0) && s.r > a.r) ? s : a);
  const orm = Math.max(...all.map(s => (s.w || 0) * (1 + s.r / 30)));
  const val = { peso: p => Math.max(...p.sets.map(s => s.w || 0)), rep: p => Math.max(...p.sets.map(s => s.r)), volume: p => p.sets.reduce((a, s) => a + (s.w || 0) * s.r, 0) }[metric];
  return `<div class="chips">${names.map(n => `<button class="chip ${n === sel ? 'on' : ''}" data-a="pick" data-ex="${esc(norm(n))}">${esc(n)}</button>`).join('')}</div>
  <div class="grid2"><div class="stat"><b>${best.w ? fmt(best.w) + ' kg' : best.r + ' rep'}</b><span>record</span></div><div class="stat"><b>${setTxt(best)}</b><span>miglior serie</span></div>
  <div class="stat"><b>${orm ? fmt(Math.round(orm * 2) / 2) + ' kg' : '–'}</b><span>massimale stimato</span></div><div class="stat"><b>${pts.length}</b><span>sessioni</span></div></div>
  <div class="card"><div class="seg">${[['peso', 'Peso max'], ['rep', 'Rep max'], ['volume', 'Volume']].map(([m, l]) => `<button class="${m === metric ? 'on' : ''}" data-a="metric" data-m="${m}">${l}</button>`).join('')}</div>
  <p class="c-cap">${{ peso: 'Peso più alto di ogni allenamento, in kg', rep: 'Ripetizioni più alte in una serie, per allenamento', volume: 'Kg totali sollevati (peso × rep) per allenamento' }[metric]}</p>
  ${chart(pts.map(p => ({ t: p.t, v: val(p) })), '', metric === 'rep')}</div>`;
}
function bodyView() {
  const b = S.body, cur = b[0], first = b[b.length - 1];
  if (!cur) return `<div class="card empty"><span class="leaf">⚖️</span>Segna il tuo peso ogni tanto, per esempio una volta a settimana, la mattina.<br>Qui vedrai come cambia nel tempo.</div>
    <button class="btn wide" data-a="body-add">+ Segna il peso di oggi</button>`;
  const dv = Math.round((cur.kg - first.kg) * 10) / 10, today = startOfDay(cur.t) === startOfDay(Date.now());
  return `<div class="card b-now"><span class="small muted">Peso attuale · ${ago(cur.t)}</span><b>${fmt(cur.kg)}<u>kg</u></b>
    ${b.length > 1 ? `<span class="b-diff">${dv ? (dv > 0 ? '+' : '−') + fmt(Math.abs(dv)) + ' kg' : 'Uguale'} dal ${dateShort(first.t)}</span>` : ''}</div>
    <button class="btn wide" data-a="body-add">${today ? 'Correggi il peso di oggi' : '+ Segna il peso di oggi'}</button>
    ${b.length > 1 ? `<div class="card" style="margin-top:12px"><p class="c-cap">Peso corporeo in kg</p>${chart(b.slice(0, 40).reverse().map(x => ({ t: x.t, v: x.kg })))}</div>` : `<p class="small muted" style="text-align:center;margin:14px 8px">Dalla prossima volta vedrai il grafico.</p>`}
    <h2>Misurazioni</h2>
    <div class="card b-list">${b.map(x => `<div class="b-row"><span class="grow" style="text-transform:capitalize">${new Date(x.t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', ...(new Date(x.t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })}</span><b>${fmt(x.kg)} kg</b><button class="icon-btn" data-a="body-del" data-id="${x.id}" aria-label="Togli questa misurazione">${ico('x')}</button></div>`).join('')}</div>`;
}

/* ---------- calendario ---------- */
const cal = { y: new Date().getFullYear(), m: new Date().getMonth(), day: startOfDay(Date.now()) };
// allenamenti in programma: { id, day (mezzanotte del giorno), routineId }; quelli di schede eliminate non contano
const plans = () => (S.plans || (S.plans = [])).filter(p => S.routines.some(r => r.id === p.routineId));
const rname = id => (S.routines.find(r => r.id === id) || {}).name || '';
// ancora da fare: nessun allenamento di quella scheda in quel giorno
const pending = day => plans().filter(p => p.day === day && !S.history.some(w => w.routineId === p.routineId && startOfDay(w.start) === day));
function calendar() {
  const byDay = new Map(); S.history.forEach(w => { const d = startOfDay(w.start); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(w); });
  const today = startOfDay(Date.now()), first = new Date(cal.y, cal.m, 1), off = (first.getDay() + 6) % 7, n = new Date(cal.y, cal.m + 1, 0).getDate();
  const inMonth = S.history.filter(w => { const d = new Date(w.start); return d.getFullYear() === cal.y && d.getMonth() === cal.m; });
  const days = new Set(inMonth.map(w => startOfDay(w.start))).size, isNow = cal.y === new Date().getFullYear() && cal.m === new Date().getMonth();
  let cells = '<i></i>'.repeat(off), nPlan = 0;
  for (let d = 1; d <= n; d++) {
    const t = new Date(cal.y, cal.m, d).getTime(), ws = byDay.get(t), pl = ws ? [] : pending(t);
    if (pl.length && t >= today) nPlan++;
    cells += `<button class="c-day ${ws ? 'on' : pl.length ? (t < today ? 'plan miss' : 'plan') : ''} ${t === today ? 'today' : ''} ${t > today ? 'fut' : ''} ${t === cal.day ? 'sel' : ''}" data-a="cal-day" data-t="${t}" aria-label="${d}${ws ? ', ' + ws.map(w => w.name).join(', ') : pl.length ? ', in programma ' + pl.map(x => rname(x.routineId)).join(', ') : ''}"><span>${d}</span></button>`;
  }
  const todo = pending(cal.day);
  const sel = byDay.get(cal.day) || [], sd = new Date(cal.day);
  return `<div class="card cal"><div class="c-head"><button class="icon-btn" data-a="cal-go" data-d="-1" aria-label="Mese precedente">${ico('back')}</button>
    <div class="grow"><b>${first.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</b><span>${[inMonth.length ? `${days} ${days === 1 ? 'giorno' : 'giorni'} in palestra` : '', nPlan ? nPlan + ' in programma' : ''].filter(Boolean).join(' · ') || (first.getTime() > today ? 'Niente in programma' : 'Nessun allenamento')}</span></div>
    <button class="icon-btn" data-a="cal-go" data-d="1" aria-label="Mese successivo">${ico('chev')}</button></div>
    <div class="c-grid c-week">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<i>${x}</i>`).join('')}</div>
    <div class="c-grid">${cells}</div>
    <div class="c-legend"><span><i class="l-on"></i>Allenato</span><span><i class="l-plan"></i>In programma</span></div>
    ${isNow ? '' : '<button class="btn plain sm wide" data-a="cal-go" data-d="0">Torna a oggi</button>'}</div>
  <h2 style="text-transform:capitalize">${cal.day === today ? 'Oggi · ' : ''}${sd.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
  ${sel.map(w => `<button class="card c-item" data-a="detail" data-id="${w.id}"><span class="c-top"><span class="grow"><b class="ellipsis">${esc(w.name)}</b><span class="small muted">${mins(w.end - w.start)} · ${setCount(w)} serie · ${fmt(Math.round(volume(w)))} kg</span></span>${ico('chev', 'chev')}</span>
    ${w.exercises.map(e => { const ws = work(e); return `<span class="c-line"><span class="ellipsis">${esc(e.name)}</span><b>${ws.length ? esc(ws.every(x => x.w === ws[0].w) && ws[0].w ? fmt(ws[0].w) + ' kg × ' + ws.map(x => x.r).join(' · ') : ws.map(x => (x.w ? fmt(x.w) + '×' : '') + x.r).join(' · ')) : 'solo riscaldamento'}</b></span>`; }).join('')}</button>`).join('')}
  ${todo.map(p => { const r = S.routines.find(x => x.id === p.routineId), old = cal.day < today; return `<div class="card c-plan ${old ? 'miss' : ''}"><p>${old ? 'Era in programma · saltato' : cal.day === today ? 'In programma oggi' : 'In programma'}</p><b>${esc(r.name)}</b><span class="c-ex">${r.exercises.length} esercizi · ${esc(r.exercises.map(e => e.name).join(' · '))}</span>
    <div class="row">${cal.day === today ? `<button class="btn sm" data-a="start" data-id="${r.id}">Inizia</button>` : ''}<button class="btn soft sm" data-a="plan-del" data-id="${p.id}">Togli dal programma</button></div></div>`; }).join('')}
  ${sel.length || todo.length ? '' : `<div class="card empty" style="padding:18px">${cal.day > today ? 'Niente in programma per questo giorno.' : cal.day === today ? 'Oggi ancora nessun allenamento.' : 'Giorno di riposo: nessun allenamento segnato.'}</div>`}
  ${cal.day >= today && S.routines.length ? `<button class="btn ghost wide" data-a="plan-add">+ Programma un allenamento</button>` : ''}
  ${cal.day <= today ? `<button class="btn ghost wide" data-a="cal-add">+ Aggiungi un allenamento ${cal.day === today ? 'già fatto oggi' : 'di questo giorno'}</button>` : ''}`;
}
function addPlans(rid, weeks) {
  const d = new Date(cal.day); let n = 0;
  for (let k = 0; k < weeks; k++) { const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * k).getTime(); if (!plans().some(p => p.day === day && p.routineId === rid)) { S.plans.push({ id: uid(), day, routineId: rid }); n++; } }
  save(); render(); return n;
}
// allenamento fatto ma non segnato: si compila a mano partendo da una scheda
function addPast(r) {
  const start = cal.day === startOfDay(Date.now()) ? Date.now() : cal.day + 18 * 3600000;
  go('fix', { draft: { id: uid(), isNew: true, routineId: r ? r.id : null, name: r ? r.name : 'Allenamento libero', start, end: start,
    exercises: r ? r.exercises.map(e => ({ name: e.name, note: '', sets: Array.from({ length: e.sets }, () => ({ w: '', r: '', rest: 0 })) })) : [{ name: '', note: '', sets: [{ w: '', r: '', rest: 0 }] }] } });
}

/* record di un allenamento rispetto a tutti quelli prima: più peso, più rep allo stesso peso, più rep a corpo libero */
function records(w, older) {
  return w.exercises.map(e => {
    const ws = work(e), prev = older.flatMap(o => o.exercises.filter(x => norm(x.name) === norm(e.name)).flatMap(work));
    if (!ws.length || !prev.length) return null;
    const top = Math.max(...ws.map(s => s.w || 0)), ptop = Math.max(...prev.map(s => s.w || 0));
    const r = Math.max(...ws.filter(s => (s.w || 0) === top).map(s => s.r)), pr = Math.max(0, ...prev.filter(s => (s.w || 0) >= top).map(s => s.r));
    if (top > ptop) return { name: e.name, now: fmt(top) + ' kg', was: 'Prima ' + fmt(ptop) + ' kg' };
    if (top === ptop && r > pr) return { name: e.name, now: (top ? fmt(top) + ' kg × ' : '') + r + (top ? '' : ' rep'), was: 'Prima ' + (top ? '× ' : '') + pr + (top ? '' : ' rep') };
    return null;
  }).filter(Boolean);
}

/* progressione: se l'ultima volta ha chiuso tutte le serie previste al massimo delle ripetizioni, propone di salire */
function advice(ex, last) {
  const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/.exec(ex.reps || '');
  if (ex.noAdv || !m || !last) return null;
  last = last.filter(s => !s.warm);
  if (!last.length || last.length < work(ex).length) return null;
  const lo = +m[1], hi = +(m[2] || m[1]);
  if (!last.every(s => s.r >= hi)) return null;
  const top = Math.max(...last.map(s => s.w || 0));
  return top > 0 ? { w: top + 2.5, from: top, r: lo } : { plus: 1 };
}
function hint(ex, si, last) {
  // riscaldamento e serie vere si confrontano ciascuno con i propri dell'ultima volta
  const st = ex.sets[si], same = s => !s.warm === !st.warm, pool = last ? last.filter(same) : [];
  const p = si > 0 ? ex.sets[si - 1] : null, prev = p && p.done && same(p) ? p : null;
  const l = pool.length ? pool[Math.min(ex.sets.slice(0, si).filter(same).length, pool.length - 1)] : null;
  const tgt = /^\d+$/.test(ex.reps || '') ? +ex.reps : null, adv = st.warm ? null : advice(ex, last);
  if (adv) return adv.w ? { w: (prev && num(prev.w)) ?? adv.w, r: adv.r } : { w: (prev && num(prev.w)) ?? null, r: l.r + adv.plus };
  return { w: (prev && num(prev.w)) ?? (l ? l.w : null), r: (l ? l.r : null) ?? (prev && num(prev.r)) ?? tgt };
}

function chart(pts, unit, intOnly) {
  const W = 340, H = 210, L = 38, R = 16, T = 26, B = 34, vs = pts.map(p => p.v), n = pts.length - 1;
  const mn = Math.min(...vs), mx = Math.max(...vs), pad = Math.max((mx - mn) * .3, mx * .08, 1);
  const raw = (mx + pad * .6 - Math.max(0, mn - pad)) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw; if (intOnly) step = Math.max(1, Math.ceil(step));
  const lo = Math.floor(Math.max(0, mn - pad) / step) * step, hi = Math.ceil((mx + pad * .3) / step) * step;
  const ticks = []; for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);
  const x = i => n ? L + i * (W - L - R) / n : (L + W - R) / 2, y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const every = Math.ceil(pts.length / 6), showX = i => (n - i) % every === 0, showV = i => pts.length <= 8 || i === n || pts[i].v === mx && vs.indexOf(mx) === i;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Andamento nel tempo">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--primary)" stop-opacity=".28"/><stop offset="1" stop-color="var(--primary)" stop-opacity="0"/></linearGradient></defs>
  ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" ${v === lo ? '' : 'stroke-dasharray="3 4"'}/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11.5" fill="var(--muted)">${fmt(v)}</text>`).join('')}
  ${n ? `<polygon points="${x(0)},${H - B} ${line} ${x(n)},${H - B}" fill="url(#g)"/><polyline points="${line}" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
  ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${i === n ? 5 : 3.5}" fill="${i === n ? 'var(--primary)' : 'var(--bg)'}" stroke="var(--primary)" stroke-width="2"/>
  ${showV(i) ? `<text x="${x(i)}" y="${y(p.v) - 10}" text-anchor="middle" font-size="${i === n ? 13 : 11.5}" font-weight="700" fill="var(--ink)">${fmt(Math.round(p.v * 10) / 10)}</text>` : ''}
  ${showX(i) ? `<line x1="${x(i)}" x2="${x(i)}" y1="${H - B}" y2="${H - B + 4}" stroke="var(--line)"/><text x="${x(i)}" y="${H - B + 18}" text-anchor="middle" font-size="11" fill="var(--muted)">${dateShort(p.t)}</text>` : ''}`).join('')}
  </svg>`;
}

const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; };
const TABS = [['home', 'Schede', 'list'], ['history', 'Storico', 'clock'], ['progress', 'Progressi', 'chart'], ['settings', 'Altro', 'gear']];
const fit = el => el.classList.toggle('long', el.value.length > 4);   // numeri lunghi (es. 102,5): carattere più piccolo, così non vengono tagliati
function render(top) {
  app.innerHTML = views[route.view]();
  const v = route.view, full = v === 'session' || v === 'edit' || v === 'fix';
  tabsEl.hidden = full; document.body.classList.toggle('tabbed', !full);
  tabsEl.innerHTML = TABS.map(([id, l, i]) => `<button class="tab ${(v === 'detail' ? 'history' : v === 'done' ? 'home' : v) === id ? 'on' : ''}" data-a="tab" data-v="${id}">${ico(i)}${l}</button>`).join('');
  app.querySelectorAll('textarea').forEach(grow);
  app.querySelectorAll('.num').forEach(fit);
  if (top) window.scrollTo(0, 0);
  const on = app.querySelector('.chip.on'); if (on) on.parentElement.scrollLeft = on.offsetLeft - on.parentElement.offsetLeft - 16;
  wake();
}

/* ---------- foglio di conferma ---------- */
let sheetCb = null;
function sheet({ title, text = '', ok, danger, onOk, cancel = 'Indietro' }) {
  sheetCb = onOk; sheetEl.className = '';
  sheetEl.innerHTML = `<div class="sheet-bg" data-a="sheet-close"></div><div class="sheet-card"><h3>${esc(title)}</h3><p>${esc(text)}</p>
  ${ok ? `<button class="btn wide ${danger ? 'soft' : ''}" ${danger ? 'style="color:var(--danger)"' : ''} data-a="sheet-ok">${esc(ok)}</button>` : ''}<button class="btn soft wide" data-a="sheet-close">${esc(cancel)}</button></div>`;
  sheetEl.hidden = false;
}

// avviso in basso con "Annulla", visibile per qualche secondo dopo un'eliminazione
let undoCb = null, undoT = 0;
const toastEl = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'toast', hidden: true }));
function undo(text, fn) {
  clearTimeout(undoT); undoCb = fn;
  toastEl.innerHTML = `<span class="grow">${esc(text)}</span><button data-a="undo">Annulla</button>`; toastEl.hidden = false;
  undoT = setTimeout(() => { toastEl.hidden = true; undoCb = null; }, 7000);
}

// menu a più scelte: voci = [etichetta, azione, rosso?]
let menuCbs = [];
function menu(title, text, items) {
  menuCbs = items.map(i => i[1]); sheetEl.className = '';
  sheetEl.innerHTML = `<div class="sheet-bg" data-a="sheet-close"></div><div class="sheet-card"><h3>${esc(title)}</h3><p>${esc(text)}</p>
  ${items.map((it, i) => `<button class="btn soft wide" ${it[2] ? 'style="color:var(--danger)"' : ''} data-a="menu-pick" data-i="${i}">${esc(it[0])}</button>`).join('')}<button class="btn wide plain" data-a="sheet-close">Chiudi</button></div>`;
  sheetEl.hidden = false;
}
// richiesta del nome di un esercizio; il foglio sta in alto, così la tastiera non lo copre
// o: { value, ph, label, num } per usarlo anche con testi liberi e numeri
function ask(title, text, ok, cb, o = {}) {
  sheetCb = () => cb($('#ask-in').value.trim()); sheetEl.className = 'top';
  const named = !o.label;
  sheetEl.innerHTML = `<div class="sheet-bg" data-a="sheet-close"></div><div class="sheet-card"><h3>${esc(title)}</h3><p>${esc(text)}</p>
  <input id="ask-in" class="inp ${o.num ? 'big' : ''}" ${named ? 'list="ask-names"' : ''} ${o.num ? 'inputmode="decimal"' : 'autocapitalize="sentences" maxlength="140"'} value="${esc(o.value || '')}" placeholder="${esc(o.ph || 'Es. Panca piana')}" autocomplete="off" enterkeyhint="done" aria-label="${esc(o.label || 'Nome esercizio')}">
  ${named ? `<datalist id="ask-names">${knownNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>` : ''}
  <button class="btn wide" data-a="sheet-ok">${esc(ok)}</button><button class="btn soft wide" data-a="sheet-close">Annulla</button></div>`;
  sheetEl.hidden = false; const inp = $('#ask-in'); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
}
function pinEdit(name) {
  const had = pinOf(name);
  ask('Promemoria fisso', `Resta su ${name} ogni volta, in tutte le schede. Es. regolazioni della macchina o la presa.${had ? ' Lascialo vuoto per toglierlo.' : ''}`, 'Salva', v => {
    if (v) S.pins[norm(name)] = v; else delete S.pins[norm(name)];
    save(); render();
  }, { value: had, ph: 'Es. sedile al 4, presa stretta', label: 'Promemoria' });
}
function bodyAdd() {
  const last = S.body[0];
  ask('Peso corporeo', 'Quanto pesi oggi? Se l’hai già segnato oggi, viene sostituito.', 'Salva', v => {
    const kg = num(v);
    if (!(kg >= 25 && kg <= 300)) return v && sheet({ title: 'Numero non valido', text: 'Scrivi il peso in kg, per esempio 78,5.', cancel: 'Ok' });
    const day = startOfDay(Date.now());
    S.body = S.body.filter(b => startOfDay(b.t) !== day); S.body.unshift({ id: uid(), t: Date.now(), kg: Math.round(kg * 10) / 10 });
    S.body.sort((a, b) => b.t - a.t); save(); render();
  }, { num: true, value: last ? fmt(last.kg) : '', ph: 'Es. 78,5', label: 'Kg' });
}

/* ---------- correzione di una serie già spuntata: si sblocca, si cambia, si conferma con Ok ---------- */
let editing = null;   // { ei, si, w, r } con i valori di prima, per poter annullare
function stopEdit(keep) {
  const e = editing; editing = null; if (!e || !S.active) return;
  const st = S.active.exercises[e.ei] && S.active.exercises[e.ei].sets[e.si];
  if (st && !keep) { st.w = e.w; st.r = e.r; save(); }
}

/* ---------- modifiche agli esercizi durante l'allenamento ---------- */
// dopo uno spostamento il timer deve restare agganciato alla stessa serie
function reshape(fn) {
  const a = S.active, t = a.timer, st = t && a.exercises[t.ei] && a.exercises[t.ei].sets[t.si];
  stopEdit(false); fn();
  if (t) { t.ei = t.si = -1; a.exercises.forEach((e, i) => { const j = e.sets.indexOf(st); if (j >= 0) { t.ei = i; t.si = j; } }); if (t.ei < 0) { delete a.timer; hideTimer(); } }
  save(); render();
}
function newEx(name, base, n) {
  const k = S.routines.flatMap(r => r.exercises).find(e => norm(e.name) === norm(name));   // se è in una scheda, ne prende serie, rep e recupero
  return { name, note: '', reps: k ? k.reps : base ? base.reps : '10', rest: k ? k.rest : base ? base.rest : S.settings.defaultRest,
    sets: Array.from({ length: n || (k ? k.sets : base ? base.sets.length : 3) }, () => ({ w: '', r: '', done: false })) };
}
const showCard = i => { const c = app.querySelectorAll('.x-card')[i]; if (c) c.scrollIntoView({ block: 'center' }); };
function xReplace(i) {
  const ex = S.active.exercises[i], nd = ex.sets.filter(s => s.done).length;
  ask('Sostituisci esercizio', nd ? `Le ${nd} serie già fatte di ${ex.name} restano; il nuovo esercizio prende il posto di quelle mancanti.` : `Al posto di ${ex.name}, solo per questo allenamento.`, 'Sostituisci', name => {
    if (!name || norm(name) === norm(ex.name)) return;
    reshape(() => {
      if (!nd) S.active.exercises[i] = newEx(name, ex);
      else { const left = Math.max(1, ex.sets.length - nd); ex.sets = ex.sets.filter(s => s.done); S.active.exercises.splice(i + 1, 0, newEx(name, ex, left)); }
    });
    showCard(nd ? i + 1 : i);
  });
}
function xRemove(i) {
  const ex = S.active.exercises[i], nd = ex.sets.filter(s => s.done).length, go = () => reshape(() => S.active.exercises.splice(i, 1));
  if (nd) sheet({ title: `Togliere ${ex.name}?`, text: `Le ${nd} serie già segnate non verranno salvate.`, ok: 'Togli', danger: true, onOk: go }); else go();
}

/* ---------- timer di recupero ---------- */
let flash = 0, actx = null, overAt = 0;   // overAt: quando è scaduto un recupero finito mentre l'app non era in primo piano
function unlockAudio() { if (!S.settings.sound) return; try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { } }
function beep() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!S.settings.sound || !actx) return;
  const t = actx.currentTime;
  [0, .25, .5].forEach((d, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = i === 2 ? 1175 : 880; o.connect(g); g.connect(actx.destination); g.gain.setValueAtTime(.0001, t + d); g.gain.exponentialRampToValueAtTime(.4, t + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d + .2); o.start(t + d); o.stop(t + d + .22); });
}
function startTimer(sec, ei, si) { S.active.timer = { end: Date.now() + sec * 1000, total: sec, ei, si }; drawTimer(); }
function drawTimer() {
  clearTimeout(flash); overAt = 0; timerEl.className = ''; timerEl.hidden = false;
  timerEl.innerHTML = `<div class="t-fill"></div><button class="t-main" data-a="resume"><span class="t-label">Recupero</span><span class="t-time"></span></button>
  <button class="t-btn" data-a="t-adj" data-d="-15">−15</button><button class="t-btn" data-a="t-adj" data-d="15">+15</button><button class="t-btn" data-a="t-skip">Salta</button>`;
  tick();
}
function hideTimer() { clearTimeout(flash); overAt = 0; timerEl.hidden = true; }
function endTimer(natural) {
  const t = S.active && S.active.timer; if (!t) return;
  const ex = S.active.exercises[t.ei], st = ex && ex.sets[t.si];
  if (st) st.rest = natural ? t.total : Math.max(0, Math.round(t.total - (t.end - Date.now()) / 1000));
  delete S.active.timer; save();
  if (!natural) return hideTimer();
  const late = Date.now() - t.end > 4000;   // era scaduto mentre guardava altro: resta finché non lo tocca, e dice da quanto
  beep(); timerEl.className = 'over'; clearTimeout(flash); overAt = late ? t.end : 0;
  timerEl.innerHTML = `<button class="t-main" data-a="t-close"><span class="t-label">${late ? 'Recupero finito da' : 'Recupero finito'}</span><span class="t-time">${late ? mmss(Math.floor((Date.now() - t.end) / 1000)) : 'Via!'}</span></button>${late ? '<button class="t-btn" data-a="t-close">Ok</button>' : ''}`;
  if (!late) flash = setTimeout(hideTimer, 6000);
}
function tick() {
  const el = $('#elapsed'); if (el && S.active) el.textContent = clock(Date.now() - S.active.start);
  const t = S.active && S.active.timer;
  if (!t) { if (overAt && !timerEl.hidden) timerEl.querySelector('.t-time').textContent = mmss(Math.floor((Date.now() - overAt) / 1000)); return; }
  const left = t.end - Date.now(); if (left <= 0) return endTimer(true);
  timerEl.querySelector('.t-time').textContent = mmss(Math.ceil(left / 1000));
  timerEl.querySelector('.t-fill').style.transform = `scaleX(${Math.min(1, left / (t.total * 1000))})`;
}

let lock = null;
async function wake() {
  try {
    if (route.view === 'session' && document.visibilityState === 'visible') { if (!lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => lock = null); } }
    else if (lock) { await lock.release(); lock = null; }
  } catch (e) { lock = null; }
}

/* ---------- azioni ---------- */
const blankEx = () => ({ id: uid(), name: '', sets: 3, reps: '10', rest: S.settings.defaultRest });
function beginWorkout(r) {
  S.active = { routineId: r.id, name: r.name, start: Date.now(), exercises: r.exercises.map(e => { const nw = (lastSets(e.name) || []).filter(s => s.warm).length;   // riparte con il riscaldamento dell'ultima volta
    return { name: e.name, reps: e.reps, rest: e.rest, sets: Array.from({ length: nw + e.sets }, (_, i) => ({ w: '', r: '', done: false, ...(i < nw ? { warm: true } : {}) })) }; }) };
  save(); hideTimer(); go('session');
}
function saveWorkout() {
  stopEdit(false); const a = S.active;
  const exercises = a.exercises.map(e => ({ name: e.name, note: (e.note || '').trim(), sets: e.sets.filter(s => s.done).map(s => ({ w: num(s.w) || 0, r: num(s.r) || 0, rest: s.rest || 0, ...(s.warm ? { warm: true } : {}) })) })).filter(e => e.sets.length);
  const w = { id: uid(), routineId: a.routineId, name: a.name, start: a.start, end: Date.now(), exercises };
  S.history.unshift(w); S.active = null; histOpen = gkey(w); save(); hideTimer(); go('done', { id: w.id });
}
function dropActive() {
  stopEdit(false); const a = S.active; S.active = null; save(); hideTimer(); go('home');
  if (a && a.exercises.some(e => e.sets.some(s => s.done))) undo('Allenamento annullato', () => { if (S.active) return; delete a.timer; S.active = a; save(); go('session'); });
}
const move = (arr, i, d) => { const [x] = arr.splice(i, 1); arr.splice(i + d, 0, x); };

const actions = {
  tab: d => go(d.v), home: () => { stopEdit(false); go('home'); }, resume: () => S.active && go('session'),
  new: () => go('edit', { isNew: true, draft: { id: uid(), name: '', exercises: [blankEx()] } }),
  edit: d => go('edit', { draft: JSON.parse(JSON.stringify(S.routines.find(r => r.id === d.id))) }),
  'ex-add': () => { route.draft.exercises.push(blankEx()); render(); const i = app.querySelectorAll('[data-f=ename]'); i[i.length - 1].focus(); },
  'ex-del': d => { route.draft.exercises.splice(+d.i, 1); render(); },
  'ex-up': d => { move(route.draft.exercises, +d.i, -1); render(); },
  'ex-down': d => { move(route.draft.exercises, +d.i, 1); render(); },
  'save-routine': () => {
    const d = route.draft;
    d.name = d.name.trim() || 'Scheda ' + (S.routines.length + (route.isNew ? 1 : 0));
    d.exercises = d.exercises.filter(e => e.name.trim()).map(e => ({ ...e, name: e.name.trim(), sets: Math.min(12, Math.max(1, Math.round(num(e.sets) || 3))), reps: String(e.reps).trim(), rest: Math.max(0, Math.round(num(e.rest) ?? S.settings.defaultRest)) }));
    if (!d.exercises.length) return sheet({ title: 'Manca un esercizio', text: 'Aggiungi almeno un esercizio con un nome prima di salvare.', cancel: 'Ok' });
    const i = S.routines.findIndex(r => r.id === d.id); if (i < 0) S.routines.push(d); else S.routines[i] = d;
    save(); go('home');
  },
  'dup-routine': () => { const c = JSON.parse(JSON.stringify(route.draft)); c.id = uid(); c.name = (c.name.trim() || 'Scheda') + ' (copia)'; c.exercises.forEach(e => e.id = uid()); go('edit', { isNew: true, draft: c }); },
  'del-routine': () => sheet({ title: 'Eliminare la scheda?', text: 'Gli allenamenti già fatti restano nello storico.', ok: 'Elimina', danger: true, onOk: () => {
    const i = S.routines.findIndex(r => r.id === route.draft.id), r = S.routines[i]; if (i < 0) return go('home');
    S.routines.splice(i, 1); save(); go('home');
    undo('Scheda eliminata', () => { S.routines.splice(Math.min(i, S.routines.length), 0, r); save(); go('home'); });
  } }),
  start: d => {
    const r = S.routines.find(x => x.id === d.id);
    if (S.active) sheet({ title: 'Hai già un allenamento in corso', text: 'Iniziandone uno nuovo perdi quello aperto.', ok: 'Inizia comunque', danger: true, onOk: () => beginWorkout(r) }); else beginWorkout(r);
  },
  check: (d, btn) => {
    unlockAudio();
    const ei = +d.e, si = +d.s, ex = S.active.exercises[ei], st = ex.sets[si];
    if (st.done) {
      if (!(editing && editing.ei === ei && editing.si === si)) { stopEdit(false); editing = { ei, si, w: st.w, r: st.r }; return render(); }   // prima tocco: sblocca
      if (!(num(st.r) > 0)) { const box = btn.parentElement.querySelector('[data-f=r]').parentElement; box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); return; }
      stopEdit(true); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); save(); return render();
    }
    stopEdit(false);
    const p = hint(ex, si, lastSets(ex.name));
    if (st.w === '' && p.w != null) st.w = fmt(p.w);
    if (st.r === '' && p.r != null) st.r = String(p.r);
    if (!(num(st.r) > 0)) { const inp = btn.parentElement.querySelector('[data-f=r]'), box = inp.parentElement; box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); inp.focus(); return; }
    st.done = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const left = S.active.exercises.some(e => e.sets.some(s => !s.done));
    if (left && ex.rest > 0) startTimer(ex.rest, ei, si);
    save(); render();
  },
  'set-edit': d => {
    const ei = +d.e, si = +d.s, st = S.active.exercises[ei].sets[si];
    stopEdit(false); editing = { ei, si, w: st.w, r: st.r }; render();
    const inp = app.querySelector(`[data-f=${d.k}][data-e="${ei}"][data-s="${si}"]`); if (inp) inp.focus();
  },
  'set-cancel': () => { stopEdit(false); render(); },
  'set-undone': d => {
    const ei = +d.e, si = +d.s; stopEdit(true); S.active.exercises[ei].sets[si].done = false;
    const t = S.active.timer; if (t && t.ei === ei && t.si === si) { delete S.active.timer; hideTimer(); }
    save(); render();
  },
  'ex-menu': d => {
    const i = +d.e, list = S.active.exercises;
    menu(list[i].name, 'Sostituisci, sposta e togli valgono solo per questo allenamento.', [
      [pinOf(list[i].name) ? 'Modifica il promemoria fisso' : 'Aggiungi un promemoria fisso', () => pinEdit(list[i].name)],
      ['Sostituisci con un altro esercizio', () => xReplace(i)],
      ...(i > 0 ? [['Sposta su', () => { reshape(() => move(list, i, -1)); showCard(i - 1); }]] : []),
      ...(i < list.length - 1 ? [['Sposta giù', () => { reshape(() => move(list, i, 1)); showCard(i + 1); }]] : []),
      ['Togli dall\'allenamento', () => xRemove(i), true]]);
  },
  'menu-pick': d => { const cb = menuCbs[+d.i]; sheetEl.hidden = true; menuCbs = []; if (cb) cb(); },
  'x-add': () => ask('Aggiungi esercizio', 'Vale solo per questo allenamento: la scheda non cambia.', 'Aggiungi', name => {
    if (!name) return;
    reshape(() => S.active.exercises.push(newEx(name))); showCard(S.active.exercises.length - 1);
  }),
  pin: d => pinEdit(S.active.exercises[+d.e].name),
  'adv-off': d => { S.active.exercises[+d.e].noAdv = true; save(); render(); },
  warm: d => { const st = S.active.exercises[+d.e].sets[+d.s]; if (st.warm) delete st.warm; else st.warm = true; save(); render(); },
  'warm-add': d => reshape(() => { const ss = S.active.exercises[+d.e].sets; let i = 0; while (ss[i] && ss[i].warm) i++; ss.splice(i, 0, { w: '', r: '', done: false, warm: true }); }),
  'set-add': d => { S.active.exercises[+d.e].sets.push({ w: '', r: '', done: false }); save(); render(); },
  'set-del': d => reshape(() => { const ss = S.active.exercises[+d.e].sets, i = ss.map(x => !x.warm).lastIndexOf(true); if (i >= 0) ss.splice(i, 1); }),
  'warm-del': d => reshape(() => { const ss = S.active.exercises[+d.e].sets, w = ss.map((x, i) => x.warm ? i : -1).filter(i => i >= 0), free = w.filter(i => !ss[i].done); ss.splice((free.length ? free : w).pop(), 1); }),
  't-adj': d => { const t = S.active.timer; if (!t) return; t.end += d.d * 1000; t.total = Math.max(1, t.total + +d.d); save(); tick(); },
  't-skip': () => endTimer(false), 't-close': hideTimer,
  finish: () => {
    const all = S.active.exercises.flatMap(e => e.sets), done = all.filter(s => s.done).length;
    if (!done) return sheet({ title: 'Nessuna serie segnata', text: 'Non c\'è niente da salvare. Vuoi annullare l\'allenamento?', ok: 'Annulla allenamento', danger: true, onOk: dropActive, cancel: 'Continua' });
    sheet({ title: done < all.length ? 'Terminare qui?' : 'Ottimo lavoro!', text: `Hai completato ${done} serie su ${all.length}.`, ok: 'Salva allenamento', onOk: saveWorkout, cancel: 'Continua' });
  },
  discard: () => sheet({ title: 'Annullare l\'allenamento?', text: 'Le serie segnate finora non verranno salvate.', ok: 'Annulla allenamento', danger: true, onOk: dropActive, cancel: 'Continua' }),
  'hist-mode': d => { S.settings.histMode = d.m; save(); render(); },
  'cal-go': d => { const x = +d.d ? new Date(cal.y, cal.m + +d.d, 1) : new Date(); cal.y = x.getFullYear(); cal.m = x.getMonth(); if (!+d.d) cal.day = startOfDay(Date.now()); render(); },
  'cal-day': d => { cal.day = +d.t; render(); },
  'plan-add': () => menu('Cosa metti in programma?', new Date(cal.day).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }), S.routines.map(r => [r.name, () => {
    const wd = new Date(cal.day).toLocaleDateString('it-IT', { weekday: 'long' });
    menu(r.name, 'Solo quel giorno, o lo ripeti ogni settimana?', [['Solo questo giorno', () => addPlans(r.id, 1)], [`Ogni ${wd} per 4 settimane`, () => addPlans(r.id, 4)], [`Ogni ${wd} per 12 settimane`, () => addPlans(r.id, 12)]]);
  }])),
  'plan-del': d => { const i = S.plans.findIndex(p => p.id === d.id); if (i < 0) return; const [p] = S.plans.splice(i, 1); save(); render(); undo('Tolto dal programma', () => { S.plans.push(p); save(); render(); }); },
  'cal-add': () => menu('Che allenamento era?', 'Scegli la scheda: poi scrivi kg e ripetizioni che ricordi.', [...S.routines.map(r => [r.name, () => addPast(r)]), ['Allenamento libero', () => addPast(null)]]),
  group: d => { histOpen = histOpen === d.k ? null : d.k; render(); },
  detail: d => go('detail', { id: d.id }),
  fix: d => { const w = S.history.find(x => x.id === d.id); if (!w) return; const c = JSON.parse(JSON.stringify(w)); c.exercises.forEach(e => e.sets.forEach(st => { st.w = st.w ? fmt(st.w) : ''; st.r = String(st.r); })); go('fix', { draft: c }); },
  'fix-set-add': d => { const ss = route.draft.exercises[+d.e].sets, l = ss[ss.length - 1]; ss.push({ w: l ? l.w : '', r: l ? l.r : '', rest: 0 }); render(); },
  'fix-warm': d => { const st = route.draft.exercises[+d.e].sets[+d.s]; if (st.warm) delete st.warm; else st.warm = true; render(); },
  'fix-set-del': d => { route.draft.exercises[+d.e].sets.splice(+d.s, 1); render(); },
  'fix-ex-del': d => { route.draft.exercises.splice(+d.e, 1); render(); },
  'fix-ex-add': () => { route.draft.exercises.push({ name: '', note: '', sets: [{ w: '', r: '', rest: 0 }] }); render(); const i = app.querySelectorAll('[data-f=hname]'); i[i.length - 1].focus(); },
  'fix-save': () => {
    const d = route.draft;
    const exercises = d.exercises.map(e => ({ name: e.name.trim(), note: (e.note || '').trim(), sets: e.sets.filter(st => num(st.r) > 0).map(st => ({ w: num(st.w) || 0, r: num(st.r), rest: st.rest || 0, ...(st.warm ? { warm: true } : {}) })) })).filter(e => e.name && e.sets.length);
    if (!exercises.length) return sheet({ title: 'Non resta niente da salvare', text: 'Serve almeno un esercizio con un nome e una serie con le ripetizioni. Se vuoi toglierlo dallo storico, usa “Elimina allenamento”.', cancel: 'Ok' });
    const i = S.history.findIndex(w => w.id === d.id), w = { id: d.id, routineId: d.routineId, name: d.name, start: d.start, end: d.end, exercises };
    if (i >= 0) S.history[i] = w; else if (d.isNew) { S.history.push(w); const x = new Date(w.start); Object.assign(cal, { y: x.getFullYear(), m: x.getMonth(), day: startOfDay(w.start) }); } else return go('history');
    S.history.sort((a, b) => b.start - a.start); save(); go('detail', { id: d.id });
  },
  undo: () => { const cb = undoCb; clearTimeout(undoT); toastEl.hidden = true; undoCb = null; if (cb) cb(); },
  'del-workout': d => sheet({ title: 'Eliminare questo allenamento?', text: 'Sparisce da storico, grafici e record.', ok: 'Elimina', danger: true, onOk: () => {
    const w = S.history.find(x => x.id === d.id); S.history = S.history.filter(x => x.id !== d.id); save(); go('history');
    if (w) undo('Allenamento eliminato', () => { S.history.push(w); S.history.sort((a, b) => b.start - a.start); save(); go('detail', { id: w.id }); });
  } }),
  'prog-mode': d => { S.settings.progMode = d.m; save(); render(); },
  'body-add': bodyAdd,
  'body-del': d => { const i = S.body.findIndex(x => x.id === d.id); if (i < 0) return; const [x] = S.body.splice(i, 1); save(); render(); undo('Misurazione tolta', () => { S.body.push(x); S.body.sort((a, b) => b.t - a.t); save(); render(); }); },
  pick: d => { route.ex = d.ex; render(); }, metric: d => { route.metric = d.m; render(); },
  sound: () => { S.settings.sound = !S.settings.sound; save(); render(); },
  export: async () => {
    const name = `allenamento-backup-${new Date().toISOString().slice(0, 10)}.json`, file = new File([JSON.stringify(S)], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); backedUp(); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); backedUp();
  },
  'bk-later': () => { S.settings.backupLater = Date.now(); save(); render(); },
  import: () => $('#file').click(),
  wipe: () => sheet({ title: 'Cancellare tutto?', text: 'Schede, storico e progressi verranno eliminati da questo telefono.', ok: 'Cancella tutto', danger: true, onOk: () => { S = defaults(); save(); hideTimer(); go('home'); } }),
  'sheet-close': () => { sheetEl.hidden = true; sheetCb = null; },
  'sheet-ok': () => { const cb = sheetCb; sheetEl.hidden = true; sheetCb = null; if (cb) cb(); }
};

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && actions[b.dataset.a]) actions[b.dataset.a](b.dataset, b); });
document.addEventListener('input', e => {
  const t = e.target, f = t.dataset.f; if (!f) return;
  if (t.classList.contains('num')) fit(t);
  if (f === 'w' || f === 'r') { S.active.exercises[+t.dataset.e].sets[+t.dataset.s][f] = t.value.trim(); save(); }
  else if (f === 'note') { S.active.exercises[+t.dataset.e].note = t.value; save(); grow(t); }
  else if (f === 'hw' || f === 'hr') route.draft.exercises[+t.dataset.e].sets[+t.dataset.s][f[1]] = t.value.trim();
  else if (f === 'hname') route.draft.exercises[+t.dataset.e].name = t.value;
  else if (f === 'hnote') { route.draft.exercises[+t.dataset.e].note = t.value; grow(t); }
  else if (f === 'hdate') { const n = t.value && new Date(t.value + 'T00:00'), o = new Date(route.draft.start); if (n && !isNaN(n)) { n.setHours(o.getHours(), o.getMinutes(), o.getSeconds()); const dl = n.getTime() - route.draft.start; route.draft.start += dl; route.draft.end += dl; } }
  else if (f === 'rname') route.draft.name = t.value;
  else if (f === 'defrest') { const n = num(t.value); if (n != null && n >= 0) { S.settings.defaultRest = Math.round(n); save(); } }
  else { const ex = route.draft.exercises[+t.dataset.i]; ex[{ ename: 'name', esets: 'sets', ereps: 'reps', erest: 'rest' }[f]] = t.value; }
});
/* ---------- premi e trascina: rondella sui campi numerici ---------- */
let drag = null;
const ROW = 38;   // pixel di trascinamento per ogni scatto
// campo: [passo, minimo, unità, massimo]
const WHEEL = { w: [2.5, 0, 'kg'], r: [1, 1, 'rep'], hw: [2.5, 0, 'kg'], hr: [1, 1, 'rep'], esets: [1, 1, 'serie', 12], ereps: [1, 1, 'rep'], erest: [15, 0, 'sec'], defrest: [15, 0, 'sec'] };
function dragStart(target, y) {
  if (drag) dragEnd();   // non deve mai restarne una aperta
  if (!target.closest) return;
  const box = target.closest('.fld') || (target.matches('.inp.c') ? target : null); if (!box) return;
  const inp = box.matches('input') ? box : box.querySelector('.num'), cfg = WHEEL[inp.dataset.f]; if (!cfg || inp.readOnly) return;
  const d = drag = { box, inp, y, lastY: y, armed: false, moved: false };
  d.timer = setTimeout(() => {           // dito fermo per un attimo: si apre la rondella
    if (drag !== d) return;
    const [step, min, unit, max = Infinity] = cfg;
    Object.assign(d, { armed: true, y0: d.lastY, step, min, max, base: Math.min(max, Math.max(min, num(inp.value) ?? num(inp.placeholder) ?? min)) });
    box.classList.add('drag'); inp.blur(); const sel = window.getSelection && window.getSelection(); if (sel) sel.removeAllRanges();
    // la rondella compare sul campo accanto, così il dito non la copre
    const group = box.closest('.set, .trio'), c = box.getBoundingClientRect();
    const side = group && [...group.querySelectorAll('.fld, .inp.c')].find(f => f !== box && !box.contains(f) && (f.matches('.fld') || !f.closest('.fld')));
    const r = side ? side.getBoundingClientRect() : { left: Math.max(8, c.left - 128), width: 116 };
    d.wheel = document.createElement('div'); d.wheel.className = 'wheel';
    d.wheel.style.cssText = `left:${r.left}px;width:${r.width}px;top:${Math.min(innerHeight - 236, Math.max(8, c.top + c.height / 2 - 114))}px`;
    d.wheel.innerHTML = `<div class="w-band"></div><div class="w-items"></div><span class="w-unit">${unit}</span>`;
    document.body.appendChild(d.wheel); drawWheel(d, 0);
  }, 90);
}
function drawWheel(d, pos) {
  const n = Math.round(pos); let h = '';
  for (let j = n - 3; j <= n + 3; j++) {
    const v = d.base + j * d.step; if (v < d.min || v > d.max) continue;
    const k = j - pos, a = Math.abs(k);
    h += `<div class="w-item${j === n ? ' on' : ''}" style="transform:translateY(${(k * ROW).toFixed(1)}px) scale(${(1 - Math.min(a, 3) * .1).toFixed(3)});opacity:${Math.max(0, 1 - a * .3).toFixed(2)}">${fmt(v)}</div>`;
  }
  d.wheel.children[1].innerHTML = h;
}
function dragMove(y, e) {
  const d = drag; if (!d) return;
  d.lastY = y;
  if (!d.armed) { if (Math.abs(y - d.y) > 8) dragEnd(); return; }   // si è mosso subito: sta scorrendo la pagina
  if (e.cancelable) e.preventDefault();
  const pos = Math.min((d.max - d.base) / d.step, Math.max((d.min - d.base) / d.step, (d.y0 - y) / ROW)), n = Math.round(pos);   // dito in su = numero più alto
  drawWheel(d, pos);
  if (!n && !d.moved) return;
  d.moved = true;
  const txt = fmt(d.base + n * d.step);
  if (d.inp.value !== txt) { d.inp.value = txt; d.inp.dispatchEvent(new Event('input', { bubbles: true })); }   // stesso percorso della tastiera
}
function dragEnd(e) {
  const d = drag; if (!d) return;
  clearTimeout(d.timer); d.box.classList.remove('drag'); drag = null;
  document.querySelectorAll('.wheel').forEach(w => w.remove());   // tutte, anche una eventualmente rimasta
  if (d.moved) { d.inp.blur(); if (e && e.cancelable) e.preventDefault(); }   // dopo un trascinamento non apre la tastiera
}
document.addEventListener('touchstart', e => dragStart(e.target, e.touches[0].clientY), { passive: true });
document.addEventListener('touchmove', e => dragMove(e.touches[0].clientY, e), { passive: false });
document.addEventListener('touchend', dragEnd, { passive: false });
document.addEventListener('touchcancel', () => dragEnd());
document.addEventListener('mousedown', e => { if (e.button === 0) dragStart(e.target, e.clientY); });
document.addEventListener('mousemove', e => { if (drag && e.buttons === 0) dragEnd(); else dragMove(e.clientY, e); });   // tasto già rilasciato altrove
window.addEventListener('mouseup', dragEnd, true);
// il browser non deve avviare il suo trascinamento del testo selezionato: in quel caso il rilascio non arriva mai
document.addEventListener('dragstart', e => { if (drag || (e.target.closest && e.target.closest('.fld, .inp.c'))) e.preventDefault(); });
['dragend', 'pointercancel'].forEach(n => document.addEventListener(n, () => dragEnd()));
window.addEventListener('blur', () => dragEnd());
document.addEventListener('contextmenu', e => { if (e.target.closest('.fld, .inp.c')) e.preventDefault(); });

document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ask-in') { e.preventDefault(); actions['sheet-ok'](); } });
document.addEventListener('change', e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  const r = new FileReader();
  r.onload = () => {
    let d = null; try { d = JSON.parse(r.result); } catch (x) { }
    if (!d || !Array.isArray(d.routines) || !Array.isArray(d.history)) return sheet({ title: 'File non valido', text: 'Questo file non è un backup dell\'app.', cancel: 'Ok' });
    sheet({ title: 'Importare il backup?', text: `Contiene ${d.routines.length} schede e ${d.history.length} allenamenti. Sostituirà i dati attuali.`, ok: 'Importa', onOk: () => { S = hydrate(d); S.settings.lastBackup = Date.now(); save(); hideTimer(); go('home'); } });
  };
  r.readAsText(e.target.files[0]);
});
document.addEventListener('visibilitychange', () => { dragEnd(); tick(); wake(); });

setInterval(tick, 250);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
render();
if (S.active && S.active.timer) drawTimer();
