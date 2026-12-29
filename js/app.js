import { createBackend } from './db.js';

// ================================================================ helpers

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const COLORS = ['#2563eb', '#e11d48', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d'];
const DEFAULT_CENTER = [52.1326, 5.2913]; // midden van Nederland
const DAY = 24 * 3600e3;
const TANK_LITERS = 60; // tankinhoud van de Giulietta
const DEFAULT_L_PER_KM = 0.07; // aanname zolang er te weinig tankbeurten en ritten zijn

// Lijn-iconen (stijl van Lucide, MIT)
const ICONS = {
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  fuel: '<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8a2 2 0 0 0-.6-1.4L18 5"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  euro: '<path d="M4 10h12"/><path d="M4 14h9"/><path d="M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>',
  transfer: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  route: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const eurFmt = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' });
const eur = (n) => eurFmt.format(Math.abs(n) < 0.005 ? 0 : n);
const num = (n, d = 0) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);

// "1,85", "1.85" en "1.234,50" allemaal accepteren
const parseDec = (s) => {
  let t = String(s).replace(/[\s€]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); // komma = decimaalteken
  const v = parseFloat(t);
  return Number.isFinite(v) ? v : NaN;
};
// kilometerstand: alleen cijfers ("84.512" → 84512)
const parseKm = (s) => {
  const digits = String(s).replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : NaN;
};

const rtf = new Intl.RelativeTimeFormat('nl', { numeric: 'auto' });
function ago(date) {
  const sec = (new Date(date) - Date.now()) / 1000;
  const abs = Math.abs(sec);
  if (abs < 60) return 'zojuist';
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(sec / 86400), 'day');
  return new Date(date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
}

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtTime = (d) => new Date(d).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
function fmtDay(d) {
  const diff = Math.round((startOfDay(d) - startOfDay(new Date())) / DAY);
  if (diff === 0) return 'vandaag';
  if (diff === 1) return 'morgen';
  if (diff === -1) return 'gisteren';
  return new Date(d).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
}
const fmtWhen = (d) => `${fmtDay(d)} ${fmtTime(d)}`;
function fmtRange(s, e) {
  const sameDay = startOfDay(s).getTime() === startOfDay(e).getTime();
  return sameDay ? `${fmtDay(s)} ${fmtTime(s)} – ${fmtTime(e)}` : `${fmtWhen(s)} – ${fmtWhen(e)}`;
}
// Date → waarde voor <input type="datetime-local">
const toLocalInput = (d) => {
  const x = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`;
};
const nextQuarter = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil((d.getMinutes() + 1) / 15) * 15);
  return d;
};

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* geen opslag */ } },
};

const sheet = $('#sheet');
const toastEl = $('#toast');
let toastTimer;
function toast(msg, isError = false) {
  // Een open <dialog> ligt boven alles; zet de melding er dan in, anders is hij onzichtbaar.
  const host = sheet.open ? sheet : document.body;
  if (toastEl.parentElement !== host) host.appendChild(toastEl);
  toastEl.textContent = msg;
  toastEl.classList.toggle('error', isError);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), isError ? 5000 : 2500);
}

function friendlyError(err) {
  if (err?.code === '23P01') return 'Die tijd overlapt met een andere reservering.';
  if (err?.code === '23505') return 'Dit e-mailadres is al uitgenodigd.';
  if (err?.code === 'PGRST205' || err?.code === '42P01') return 'De database is nog niet bijgewerkt. Zie "Database bijwerken" in de README.';
  if (err?.code === '42501') return 'Dat mag je niet wijzigen.';
  if (/fetch|network/i.test(err?.message)) return 'Geen verbinding. Probeer het opnieuw.';
  return err?.message || 'Er ging iets mis.';
}

// ================================================================ state

let api;
let me = null;
let data = { profiles: [], invites: [], trips: [], fuelings: [], reservations: [], payments: [], tank_readings: [] };
let people = new Map();
let started = false;
let agendaMode = store.get('fairshare-agenda') === 'month' ? 'month' : 'week';
let weekOffset = 0;
let monthOffset = 0;
let homeMap, carMarker, shownLocId;

const byDate = (key) => (a, b) => new Date(a[key]) - new Date(b[key]);
const tripKm = (t) => t.end_km - t.start_km;
const same = (a, b) => String(a) === String(b);
const person = (id) => people.get(String(id)) || { id, name: 'Onbekend', color: '#9ca3af', active: false };
const activeMembers = () => [...people.values()].filter((p) => p.active);
const isMine = (row, key = 'user_id') => same(row[key], me);
const amAdmin = () => !!person(me).is_admin;

// De vorige kilometerstand komt alleen uit ritten, zodat elke rit precies aansluit op de vorige.
function currentKm() {
  let m = null;
  for (const t of data.trips) m = Math.max(m ?? 0, t.end_km);
  return m;
}
function lastLocation() {
  for (let i = data.trips.length - 1; i >= 0; i--) {
    const t = data.trips[i];
    if (t.lat != null && t.lng != null) return t;
  }
  return null;
}
// Verbruik in liter per km: wat er ná de eerste tankbeurt is bijgetankt, vervangt wat er
// tussen de eerste en de laatste tankbeurt is verreden. Zo telt een net gevulde tank niet als verbruikt.
function consumption() {
  const f = data.fuelings;
  if (f.length >= 2) {
    const from = new Date(f[0].created_at), to = new Date(f[f.length - 1].created_at);
    const liters = f.slice(1).reduce((a, x) => a + Number(x.liters), 0);
    const km = data.trips.filter((t) => new Date(t.created_at) > from && new Date(t.created_at) <= to).reduce((a, t) => a + tripKm(t), 0);
    const perKm = liters / km;
    if (km >= 100 && perKm >= 0.035 && perKm <= 0.2) return { perKm, measured: true };
  }
  return { perKm: DEFAULT_L_PER_KM, measured: false };
}

// Verwachte tankinhoud: laatst ingestelde stand + getankt − verbruik van de ritten daarna.
// Geeft null zolang niemand een stand heeft ingesteld.
function tankLevel() {
  const reading = data.tank_readings?.at(-1);
  if (!reading) return null;
  const since = new Date(reading.created_at);
  const { perKm } = consumption();
  let liters = Number(reading.liters);
  const events = [...data.trips.map((t) => ({ at: t.created_at, km: tripKm(t) })), ...data.fuelings.map((f) => ({ at: f.created_at, fuel: Number(f.liters) }))]
    .filter((x) => new Date(x.at) > since)
    .sort(byDate('at'));
  // Tanken gebeurt vaak halverwege een rit, en de volgorde van invoeren verschilt. Daarom pas
  // na een rit begrenzen op een volle tank, en pas na het tanken op een lege.
  for (const x of events) liters = x.fuel != null ? Math.max(0, liters + x.fuel) : Math.min(TANK_LITERS, liters - x.km * perKm);
  return { liters: Math.min(TANK_LITERS, Math.max(0, liters)), reading };
}

const overlapping = (from, to, exceptId = null) => data.reservations.filter((r) => !same(r.id, exceptId) && new Date(r.start_at) < to && new Date(r.end_at) > from);

// ================================================================ boot

boot();

// Service worker: laadt altijd de nieuwste versie en maakt installeren als app mogelijk.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}

async function boot() {
  for (const el of $$('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
  try {
    api = await createBackend();
  } catch (err) {
    document.body.innerHTML = `<p style="padding:24px">Kon de app niet laden: ${esc(err.message)}</p>`;
    return;
  }
  $('#demo-banner').hidden = !api.demo;
  me = await api.getUserId();
  if (me) startApp();
  else showLogin();
}

function showLoginScreen(html) {
  if (sheet.open) sheet.close();
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-body').innerHTML = html;
}

function showLogin(mode = 'login') {
  if (api.demo) {
    const invites = api.pendingInvites();
    showLoginScreen(`
      <p class="hint">Demo-modus: kies als wie je wilt rondkijken.</p>
      <div class="login-people">
        ${api.people().map((p) => `<button class="btn btn-block btn-lg" data-demo-user="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
        ${invites.map((e) => `<button class="btn btn-block" data-demo-user="${esc(e)}">Uitnodiging accepteren als ${esc(e)}</button>`).join('')}
      </div>`);
    $('#login-body').onclick = async (e) => {
      const b = e.target.closest('[data-demo-user]');
      if (!b) return;
      me = await api.signIn(b.dataset.demoUser);
      startApp();
    };
    return;
  }

  const signup = mode === 'signup';
  showLoginScreen(`
    <div class="segmented">
      <button type="button" data-login-mode="login" class="${signup ? '' : 'active'}">Inloggen</button>
      <button type="button" data-login-mode="signup" class="${signup ? 'active' : ''}">Account maken</button>
    </div>
    <form id="login-form" class="sheet-form">
      <label class="field"><span>E-mailadres</span>
        <input name="email" type="email" autocomplete="email" required></label>
      <label class="field"><span>Wachtwoord${signup ? ' <span class="muted">(minstens 6 tekens)</span>' : ''}</span>
        <input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required></label>
      <button class="btn btn-primary btn-block btn-lg" type="submit">${signup ? 'Account maken' : 'Inloggen'}</button>
      <p class="hint center">${signup
        ? 'Gebruik het e-mailadres waarop een beheerder je heeft uitgenodigd.'
        : 'Nieuw? Kies "Account maken" en gebruik het e-mailadres waarop je bent uitgenodigd.'}</p>
    </form>`);

  $('#login-body').onclick = (e) => {
    const b = e.target.closest('[data-login-mode]');
    if (b) showLogin(b.dataset.loginMode);
  };
  $('#login-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const email = f.email.value.trim().toLowerCase();
    const password = f.password.value;
    const btn = f.querySelector('[type=submit]');
    if (signup && password.length < 6) return toast('Kies een wachtwoord van minstens 6 tekens.', true);
    btn.disabled = true;
    try {
      if (signup) {
        const { needsConfirm } = await api.signUp(email, password);
        if (needsConfirm) {
          showLoginScreen(`
            <div class="notice"><strong>Check je mail</strong>
              <p>We hebben een bevestigingslink gestuurd naar <strong>${esc(email)}</strong>. Klik daarop en log daarna hier in.</p></div>
            <button class="btn btn-block btn-lg" id="to-login">Naar inloggen</button>`);
          $('#to-login').onclick = () => showLogin('login');
          return;
        }
      } else {
        await api.signIn(email, password);
      }
      me = await api.getUserId();
      startApp();
    } catch (err) {
      if (signup) toast(friendlyError(err), true);
      else if (/confirm/i.test(err.message)) toast('Bevestig eerst je e-mailadres via de link in je mail.', true);
      else toast('Onjuist e-mailadres of wachtwoord.', true);
    } finally {
      btn.disabled = false;
    }
  };
}

async function showNotMember() {
  const email = await api.getEmail();
  showLoginScreen(`
    <div class="notice"><strong>Je bent (nog) geen lid</strong>
      <p>Vraag een beheerder om <strong>${esc(email)}</strong> toe te voegen via <em>Leden</em>. Tik daarna op "Opnieuw proberen".</p></div>
    <div class="login-people">
      <button class="btn btn-primary btn-block btn-lg" id="retry">Opnieuw proberen</button>
      <button class="btn btn-block" id="logout-nm">Uitloggen</button>
    </div>`);
  $('#retry').onclick = () => startApp();
  $('#logout-nm').onclick = logout;
}

async function logout() {
  await api.signOut();
  me = null;
  showLogin();
}

async function startApp() {
  let ok = false;
  try {
    ok = await api.join();
  } catch (err) {
    toast(friendlyError(err), true);
  }
  if (!ok) return showNotMember();

  $('#login').hidden = true;
  $('#app').hidden = false;

  if (!started) {
    started = true;
    initHomeMap();
    bindUi();
    api.subscribe(scheduleRefresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && me) scheduleRefresh(); });
    setInterval(() => { if (!document.hidden && me) render(); }, 60e3); // "x minuten geleden" bijwerken
  }
  await refresh();
  if ($('#app').hidden) return;

  if (person(me).name === 'Nieuw') openProfile(true);

  // Snelkoppelingen: .../#rit, #tank, #reserveren (handig als bladwijzer op je beginscherm)
  const hash = location.hash.slice(1);
  if (hash) {
    history.replaceState(null, '', location.pathname + location.search);
    ({ rit: openTrip, tank: openFuel, reserveren: () => openReserve() })[hash]?.();
  }
}

async function refresh() {
  if (!me) return;
  let fresh;
  try {
    fresh = await api.fetchAll();
  } catch (err) {
    toast('Kon gegevens niet laden: ' + friendlyError(err), true);
    return;
  }
  data = { profiles: [], invites: [], trips: [], fuelings: [], reservations: [], payments: [], ...fresh };
  data.trips.sort(byDate('created_at'));
  data.fuelings.sort(byDate('created_at'));
  data.payments.sort(byDate('created_at'));
  data.reservations.sort(byDate('start_at'));
  data.tank_readings?.sort(byDate('created_at')); // null als de database nog niet is bijgewerkt

  people = new Map();
  [...data.profiles]
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.name.localeCompare(b.name))
    .forEach((p, i) => people.set(String(p.id), { ...p, color: COLORS[i % COLORS.length] }));

  // Inmiddels verwijderd als lid?
  if (!person(me).active) return showNotMember();

  render();
}

let refreshTimer;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 250);
}

// ================================================================ navigatie & events

function showView(name) {
  for (const s of $$('.view')) s.hidden = s.id !== `view-${name}`;
  for (const b of $$('.tabbar [data-view]')) b.classList.toggle('active', b.dataset.view === name);
  window.scrollTo(0, 0);
  if (name === 'home') setTimeout(() => homeMap.invalidateSize(), 0);
}

function bindUi() {
  const actions = {
    trip: openTrip,
    tank: openTank,
    fuel: openFuel,
    reserve: () => openReserve(),
    payment: () => openPayment(),
    profile: () => openProfile(false),
    members: openMembers,
    explain: openExplain,
    export: exportExcel,
    nextfact: () => { carFactIdx++; renderCarFact(); },
  };

  document.addEventListener('click', (e) => {
    const el = (sel) => e.target.closest(sel);
    let t;
    if ((t = el('[data-close]'))) return closeSheet();
    if ((t = el('[data-action]'))) return actions[t.dataset.action]?.();
    if ((t = el('[data-view]'))) return showView(t.dataset.view);
    if ((t = el('[data-mode]'))) { agendaMode = t.dataset.mode; store.set('fairshare-agenda', agendaMode); return renderAgenda(); }
    if ((t = el('[data-del]'))) return deleteRow(t.dataset.del, t.dataset.id);
    if ((t = el('[data-pay]'))) return openPayment(t.dataset.from, t.dataset.to, Number(t.dataset.amount));
    if ((t = el('[data-res]'))) return openReservationDetail(t.dataset.res);
    if ((t = el('[data-res-edit]'))) return openReservationEdit(t.dataset.resEdit);
    if ((t = el('[data-reserve-day]'))) return openReserve(new Date(t.dataset.reserveDay));
    if ((t = el('[data-day]'))) return openDay(new Date(t.dataset.day));
    if ((t = el('[data-member-remove]'))) return removeMember(t.dataset.memberRemove);
    if ((t = el('[data-member-restore]'))) return memberOp(() => api.setMemberActive(t.dataset.memberRestore, true), 'Lid teruggezet');
    if ((t = el('[data-member-admin]'))) {
      const makeAdmin = t.dataset.value === '1';
      return memberOp(() => api.setAdmin(t.dataset.memberAdmin, makeAdmin), makeAdmin ? 'Is nu beheerder' : 'Is geen beheerder meer');
    }
    if ((t = el('[data-invite-cancel]'))) return memberOp(() => api.cancelInvite(t.dataset.inviteCancel), 'Uitnodiging ingetrokken');
  });

  const shift = (n) => {
    if (agendaMode === 'month') monthOffset += n;
    else weekOffset += n;
    renderAgenda();
  };
  $('#cal-prev').onclick = () => shift(-1);
  $('#cal-next').onclick = () => shift(1);
  $('#cal-label').onclick = () => { weekOffset = 0; monthOffset = 0; renderAgenda(); };
}

async function deleteRow(table, id) {
  if (!confirm('Weet je zeker dat je dit wilt verwijderen?')) return;
  try {
    await api.remove(table, id);
    closeSheet();
    toast('Verwijderd');
    await refresh();
  } catch (err) {
    toast(friendlyError(err), true);
  }
}

// ================================================================ kaart

function tiles(map) {
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
}
const carIcon = () => L.divIcon({ className: 'car-pin', html: `<span>${icon('car')}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] });

function initHomeMap() {
  homeMap = L.map('map', { zoomControl: false }).setView(DEFAULT_CENTER, 7);
  tiles(homeMap);
}

function placeCar(loc) {
  const ll = [loc.lat, loc.lng];
  const p = person(loc.user_id);
  if (!carMarker) carMarker = L.marker(ll, { icon: carIcon() }).addTo(homeMap);
  carMarker.setLatLng(ll).bindPopup(`<strong>Hier staat de auto</strong><br>Geparkeerd door ${esc(p.name)}, ${ago(loc.created_at)}`);
  if (shownLocId !== loc.id) {
    shownLocId = loc.id;
    homeMap.setView(ll, 16);
  }
}

const routeUrl = (loc) => `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`;

// ================================================================ render

function render() {
  const p = person(me);
  const btn = $('#me-btn');
  btn.textContent = (p.name || '?').slice(0, 1).toUpperCase();
  btn.style.background = p.color;
  renderHome();
  renderAgenda();
  renderCosts();
}

const chip = (id) => {
  const p = person(id);
  const extra = same(id, me) ? ' <span class="muted">(jij)</span>' : !p.active ? ' <span class="muted">(oud lid)</span>' : '';
  return `<span class="chip"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${extra}</span>`;
};
const delBtn = (table, id) => `<button class="icon-btn small" data-del="${table}" data-id="${esc(id)}" aria-label="Verwijderen">${icon('x')}</button>`;
const empty = (text) => `<li class="empty">${text}</li>`;
const liIcon = (name) => `<span class="li-icon">${icon(name)}</span>`;
const resItem = (r) => `
  <li data-res="${esc(r.id)}" class="clickable">
    <span class="bar" style="background:${person(r.user_id).color}"></span>
    <div class="li-main"><div>${chip(r.user_id)}</div><div class="small">${fmtRange(r.start_at, r.end_at)}${r.note ? ` · <span class="muted">${esc(r.note)}</span>` : ''}</div></div>
  </li>`;

// ---------------------------------------------------------------- auto (home)

// Benzinemeter: halve cirkel met wijzer. liters = null → nog niet ingesteld.
function gaugeSvg(liters) {
  const pct = liters == null ? 0 : Math.min(1, Math.max(0, liters / TANK_LITERS));
  const arc = 'M4 17A12 12 0 0 1 28 17';
  return `<svg class="gauge${liters != null && liters < 8 ? ' low' : ''}" viewBox="0 0 32 20" fill="none" aria-hidden="true">
    <path class="g-track" d="${arc}"/>
    ${pct > 0 ? `<path class="g-fill" d="${arc}" pathLength="100" stroke-dasharray="${pct * 100} 200"/>` : ''}
    <path class="g-ticks" d="M7.6 17H9M10.1 11.1l1 1M16 8.6v1.4M21.9 11.1l-1 1M24.4 17H23"/>
    ${liters == null ? '' : `<path class="g-needle" d="M16 17V8.5" transform="rotate(${pct * 180 - 90} 16 17)"/>`}
    <circle class="g-hub" cx="16" cy="17" r="2"/>
  </svg>`;
}

function tankButton() {
  const t = tankLevel();
  const label = t ? `Verwachte tankinhoud ongeveer ${num(t.liters)} liter, tik om aan te passen` : 'Tankstand instellen';
  return `<button class="btn btn-small tank-btn" data-action="tank" aria-label="${label}" title="${label}">${gaugeSvg(t?.liters)}<span>${t ? `± ${num(t.liters)} L` : 'Instellen'}</span></button>`;
}

function renderHome() {
  const loc = lastLocation();
  const km = currentKm();
  const status = $('#car-status');

  if (loc) {
    placeCar(loc);
    status.innerHTML = `
      <div class="car-line">
        <div>Geparkeerd door ${chip(loc.user_id)}<div class="muted small">${ago(loc.created_at)}${km != null ? ` · ${num(km)} km` : ''}</div></div>
        <div class="car-actions">
          ${tankButton()}
          <a class="btn btn-small" href="${routeUrl(loc)}" target="_blank" rel="noopener">${icon('route')} Route</a>
        </div>
      </div>`;
  } else {
    status.innerHTML = `<div class="car-line"><div class="muted">Nog geen locatie. Na de eerste rit verschijnt de auto hier op de kaart.</div>${tankButton()}</div>`;
  }

  // Beschikbaarheid
  const now = new Date();
  const coming = data.reservations.filter((r) => new Date(r.end_at) > now);
  const current = coming.find((r) => new Date(r.start_at) <= now);
  const next = coming.find((r) => new Date(r.start_at) > now);
  $('#now-status').innerHTML = current
    ? `<div class="avail busy"><span class="pulse"></span><div><strong>Nu in gebruik</strong> door ${esc(person(current.user_id).name)} tot ${fmtWhen(current.end_at)}</div></div>`
    : `<div class="avail free"><span class="pulse"></span><div><strong>Nu vrij</strong>${next ? ` · volgende: ${esc(person(next.user_id).name)}, ${fmtWhen(next.start_at)}` : ' · geen reserveringen gepland'}</div></div>`;

  // Recente activiteit
  const items = [
    ...data.trips.map((t) => ({ at: t.created_at, icon: 'gauge', text: `<strong>${esc(person(t.user_id).name)}</strong> reed ${num(tripKm(t))} km` })),
    ...data.fuelings.map((f) => ({ at: f.created_at, icon: 'fuel', text: `<strong>${esc(person(f.user_id).name)}</strong> tankte ${num(f.liters, 1)} L voor ${eur(f.price)}` })),
    ...data.reservations.map((r) => ({ at: r.created_at, icon: 'calendar', text: `<strong>${esc(person(r.user_id).name)}</strong> reserveerde ${fmtRange(r.start_at, r.end_at)}` })),
    ...data.payments.map((p) => ({ at: p.created_at, icon: 'transfer', text: `<strong>${esc(person(p.from_user).name)}</strong> betaalde ${eur(p.amount)} aan ${esc(person(p.to_user).name)}` })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8);

  $('#activity').innerHTML = items.length
    ? items.map((i) => `<li>${liIcon(i.icon)}<div class="li-main">${i.text}</div><span class="muted small nowrap">${ago(i.at)}</span></li>`).join('')
    : empty('Nog niets gebeurd. Begin met een rit of reservering.');

  renderDriverFacts();
  renderCarFact();
}

// ---------------------------------------------------------------- feitjes (zijkolom op de auto-pagina)

function renderDriverFacts() {
  const facts = [];
  const add = (ic, html) => facts.push(`<li>${liIcon(ic)}<div class="li-main">${html}</div></li>`);
  const name = (id) => `<strong>${esc(person(id).name)}</strong>`;
  const top = (list, val) => list.filter((x) => val(x) > 0).sort((a, b) => val(b) - val(a))[0];

  // per bestuurder
  const stats = new Map();
  const st = (id) => {
    if (!stats.has(String(id))) stats.set(String(id), { id, km: 0, n: 0, late: 0, early: 0, weekend: 0, fuels: 0, paid: 0, liters: 0, resH: 0 });
    return stats.get(String(id));
  };
  let longest = null, totalKm = 0;
  for (const t of data.trips) {
    const s = st(t.user_id), k = tripKm(t), d = new Date(t.created_at), h = d.getHours();
    s.km += k; s.n++; totalKm += k;
    if (h >= 22 || h < 5) s.late++;
    if (h >= 5 && h < 9) s.early++;
    if (d.getDay() === 0 || d.getDay() === 6) s.weekend++;
    if (!longest || k > tripKm(longest)) longest = t;
  }
  for (const f of data.fuelings) { const s = st(f.user_id); s.fuels++; s.paid += Number(f.price); s.liters += Number(f.liters); }
  for (const r of data.reservations) st(r.user_id).resH += (new Date(r.end_at) - new Date(r.start_at)) / 3600e3;
  const list = [...stats.values()];

  const kmKing = top(list, (s) => s.km);
  if (kmKing) add('gauge', `${name(kmKing.id)} reed de meeste kilometers: ${num(kmKing.km)} km, ${num((kmKing.km / totalKm) * 100)}% van alles.`);
  if (longest) add('route', `Langste rit: ${name(longest.user_id)}, ${num(tripKm(longest))} km (${new Date(longest.created_at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}).`);

  const often = top(list, (s) => s.n);
  if (often && often !== kmKing) add('car', `Vaakst op pad: ${name(often.id)}, ${often.n} ritten.`);

  const avgs = list.filter((s) => s.n >= 2);
  if (avgs.length >= 2) {
    avgs.sort((a, b) => a.km / a.n - b.km / b.n);
    const short = avgs[0], long = avgs[avgs.length - 1];
    add('gauge', `Gemiddelde rit: ${name(long.id)} ${num(long.km / long.n)} km, ${name(short.id)} maar ${num(short.km / short.n)} km.`);
  }

  const late = top(list, (s) => s.late);
  if (late) add('moon', `Nachtbraker: ${name(late.id)} zette de auto ${late.late}× na 22:00 terug.`);
  const early = top(list, (s) => s.early);
  if (early) add('sun', `Vroege vogel: ${name(early.id)} was ${early.early}× al vóór 9:00 terug.`);
  const weekend = top(list, (s) => s.weekend / s.n);
  if (weekend && weekend.n >= 2) add('calendar', `Weekendrijder: ${name(weekend.id)} rijdt ${num((weekend.weekend / weekend.n) * 100)}% van de ritten in het weekend.`);

  const tanker = top(list, (s) => s.fuels);
  if (tanker?.fuels >= 2) add('fuel', `Tankt het vaakst: ${name(tanker.id)}, ${tanker.fuels}× voor samen ${eur(tanker.paid)}.`);
  const buyers = list.filter((s) => s.liters > 0);
  if (buyers.length >= 2) {
    const cheap = buyers.sort((a, b) => a.paid / a.liters - b.paid / b.liters)[0];
    add('euro', `Scherpste tanker: ${name(cheap.id)} betaalt gemiddeld ${eur(cheap.paid / cheap.liters)} per liter.`);
  }

  const planner = top(list, (s) => s.resH);
  if (planner) add('calendar', `Grootste planner: ${name(planner.id)} reserveerde in totaal ${num(planner.resH)} uur.`);

  // samen
  const liters = data.fuelings.reduce((a, f) => a + Number(f.liters), 0);
  if (liters > 0 && totalKm > 0) add('fuel', `Samen rijden jullie 1 op ${num(totalKm / liters, 1)}: ${num((liters / totalKm) * 100, 1)} liter per 100 km.`);
  if (totalKm > 0) add('globe', `Samen ${num(totalKm)} km gereden: ${num((totalKm / 40075) * 100, 1)}% van een rondje om de aarde.`);

  $('#driver-facts').innerHTML = facts.length
    ? facts.join('')
    : empty('Na de eerste ritten verschijnen hier feitjes.');
}

const GIULIETTA_FACTS = [
  'De Giulietta werd in maart 2010 gepresenteerd op de autosalon van Genève, als opvolger van de Alfa 147.',
  'De naam komt van de eerste Giulietta uit 1954: een knipoog naar Romeo en Julia, want Alfa Romeo maakte er zo een stel van.',
  'De achterdeurgrepen zitten verstopt in de zwarte hoek bij de achterruit. Daardoor lijkt het op het eerste gezicht een driedeurs.',
  'Met de DNA-knop naast de pook kies je hoe de auto reageert: Dynamic (sportief), Natural (normaal) of All Weather (glad wegdek).',
  'Hij werd gebouwd in de Italiaanse fabriek van Cassino, tussen Rome en Napels.',
  'De Giulietta was de eerste auto op het nieuwe Compact-platform van Fiat. Dat werd later ook de basis van de Amerikaanse Dodge Dart.',
  'Bij de Euro NCAP-botsproeven van 2010 kreeg de Giulietta de maximale vijf sterren.',
  'De snelste versie, de Quadrifoglio Verde, had een 1750 TBi-motor met 235 pk.',
  'Het klavertjevier van de Quadrifoglio gaat terug tot 1923: coureur Ugo Sivocci schilderde het als geluksbrenger op zijn auto en won de Targa Florio.',
  'Veel Giulietta\'s hebben een MultiAir-motor: daarin regelt een hydraulisch systeem per cilinder hoe ver de inlaatkleppen opengaan. Dat scheelt brandstof.',
  'De kofferbak is ongeveer 350 liter, en de auto is zo\'n 4,35 meter lang.',
  'Het Alfa-logo combineert het rode kruis van Milaan met de slang (biscione) van de familie Visconti, ooit heersers over de stad.',
  'Alfa Romeo begon in 1910 als A.L.F.A.: Anonima Lombarda Fabbrica Automobili. Romeo kwam er later bij, toen ondernemer Nicola Romeo het bedrijf overnam.',
  'De productie van de Giulietta stopte eind 2020, na tien jaar en zonder directe opvolger.',
  'De eerste Giulietta Sprint, een coupé ontworpen door Bertone, stond in 1954 op de autosalon van Turijn.',
  'In 2010 speelde Uma Thurman in de reclame van de Giulietta, met de slogan "Senza cuore saremmo solo macchine": zonder hart zouden we alleen maar machines zijn.',
  'De Giulietta heeft voorwielaandrijving, net als de 147 die hij opvolgde.',
  'Bij de facelift van 2016 kreeg de Giulietta een nieuwe grille, een nieuw logo en de sportieve uitvoering Veloce.',
  'De driehoekige grille in het midden van de neus heet het scudetto, het kleine schild. Elke Alfa heeft er een.',
  'Alfa Romeo hielp de common-rail-diesel groot te maken: de Alfa 156 JTD uit 1997 was een van de eerste auto\'s die ermee te koop was. De dieselversies van de Giulietta heten nog steeds JTDm.',
  'Voor wie niet zelf wil schakelen was er de TCT: een automaat met twee koppelingen, die razendsnel schakelt.',
  'Alfa Romeo won het allereerste Formule 1-kampioenschap in 1950, met Giuseppe Farina in de Alfetta 158. Een jaar later won Juan Manuel Fangio in een Alfa.',
  'Enzo Ferrari begon als coureur bij Alfa Romeo. Zijn Scuderia Ferrari was in de jaren dertig het raceteam van Alfa, nog voordat hij zelf auto\'s bouwde.',
  'In Arese bij Milaan staat het Museo Storico Alfa Romeo, met meer dan honderd jaar Alfa\'s onder één dak.',
  'Sinds 2021 hoort Alfa Romeo bij Stellantis, samen met onder meer Fiat, Peugeot, Citroën, Opel en Jeep.',
  'Alfa Romeo begon in de Milanese wijk Portello. Daar stond tot in de jaren zestig de fabriek.',
  'De allereerste auto van het merk was de A.L.F.A. 24 HP uit 1910.',
  'In 1925 won Alfa Romeo met de P2 het allereerste wereldkampioenschap voor automerken.',
  'Alfa Romeo won de 24 uur van Le Mans vier keer op rij, van 1931 tot en met 1934, met de 8C 2300.',
  'In 1935 versloeg Tazio Nuvolari in een Alfa Romeo P3 de veel snellere Duitse Mercedes- en Auto Union-wagens, op de Nürburgring nog wel.',
  "Ugo Sivocci, de man van het klavertjevier, verongelukte later in 1923 bij Monza, in een auto waar het klavertje nog niet op stond. Sindsdien rijden de snelste Alfa's ermee.",
  "Het woord Alfetta betekent 'kleine Alfa'. Zo heette de raceauto uit 1950, maar later ook een sedan uit 1972.",
  'In de film The Graduate (1967) rijdt Dustin Hoffman in een rode Alfa Romeo Spider Duetto.',
  'Na de Giulietta van 1954 kwam er in 1977 een tweede: een hoekige sedan. De Giulietta van 2010 is dus al de derde met die naam.',
  'Naast de gewone Giulietta waren er in de jaren vijftig ook een Spider en de supersnelle, lichte SZ van Zagato.',
  'Van 1933 tot 1986 was Alfa Romeo eigendom van de Italiaanse staat. Daarna nam Fiat het merk over.',
  'In 1972 opende Alfa Romeo een fabriek bij Napels voor de Alfasud, de eerste Alfa met voorwielaandrijving.',
  'De Alfa Romeo Montreal uit 1970 is genoemd naar de wereldtentoonstelling Expo 67 in Montreal, waar hij als conceptauto te zien was.',
  'De Alfa 75 uit 1985 dankt zijn naam aan het 75-jarig bestaan van het merk.',
  "Twin Spark betekent twee bougies per cilinder. Alfa gebruikte dat voor een betere verbranding, eerst in de race en later in gewone auto's.",
  'De Alfa 156 won in 1998 de verkiezing tot Auto van het Jaar, en de 147 won die in 2001.',
  'Die verstopte achterdeurgrepen gebruikte Alfa voor het eerst op de 156 uit 1997. De Giulietta nam dat trucje over.',
  "De 33 Stradale uit 1967 geldt als een van de mooiste auto's ooit. In 2023 kwam er een nieuwe, gebouwd in precies 33 exemplaren.",
  'De Alfa Romeo 4C uit 2013 heeft een chassis van koolstofvezel, iets wat je verder vooral in supercars ziet.',
  "In 2015 werd het logo vernieuwd. Het woord 'Milano' verdween, en de slang en het kruis staan sindsdien naast elkaar zonder lijn ertussen.",
  'In de bek van de slang op het logo zit een mens. Wie dat precies is, daarover verschillen de verhalen.',
  'Fans van het merk noemen zichzelf Alfisti. Ze rijden vaak hun hele leven Alfa.',
  'In de fabriek in Cassino, waar de Giulietta van de band rolde, worden ook de Giulia en de Stelvio gebouwd.',
  'Van 2019 tot en met 2023 reed het Formule 1-team van Sauber onder de naam Alfa Romeo.',
  'In 2024 moest de Alfa Romeo Milano op het laatste moment Junior gaan heten: de Italiaanse regering vond dat een auto die in Polen wordt gebouwd niet naar Milaan mocht heten.',
];
let carFactIdx = Math.floor(Math.random() * 1000);

function renderCarFact() {
  const facts = [...GIULIETTA_FACTS];
  // Een feitje met jullie eigen cijfers, als die er zijn.
  const liters = data.fuelings.reduce((a, f) => a + Number(f.liters), 0);
  const spent = data.fuelings.reduce((a, f) => a + Number(f.price), 0);
  let totalKm = 0;
  for (const t of data.trips) totalKm += tripKm(t);
  if (liters > 0) {
    const range = totalKm > 0 ? ` Met jullie verbruik kom je daar zo'n ${num((totalKm / liters) * 60)} km ver mee.` : '';
    facts.push(`De tank van de Giulietta past ongeveer 60 liter. Tegen jullie gemiddelde prijs van ${eur(spent / liters)} per liter kost een lege tank vullen zo'n ${eur((spent / liters) * 60)}.${range}`);
  }
  const i = carFactIdx % facts.length;
  $('#car-fact').innerHTML = `
    <p>${esc(facts[i])}</p>
    <div class="fact-foot"><span class="muted small">Feitje ${i + 1} van ${facts.length}</span>
      <button class="btn btn-small" data-action="nextfact">Nog een</button></div>`;
}

// ---------------------------------------------------------------- agenda

function renderAgenda() {
  for (const b of $$('#agenda-mode [data-mode]')) b.classList.toggle('active', b.dataset.mode === agendaMode);
  if (agendaMode === 'month') renderMonth();
  else renderWeek();

  $('#legend').innerHTML = activeMembers().map((p) => chip(p.id)).join('');

  const coming = data.reservations.filter((r) => new Date(r.end_at) > new Date());
  $('#upcoming').innerHTML = coming.length ? coming.map(resItem).join('') : empty('Geen reserveringen gepland.');
}

function renderWeek() {
  const start = startOfDay(new Date());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + weekOffset * 7); // maandag
  const end = addDays(start, 6);
  const fmtShort = (d) => `${d.getDate()} ${d.toLocaleDateString('nl-NL', { month: 'short' })}`;
  const title = { 0: 'Deze week', 1: 'Volgende week', '-1': 'Vorige week' }[weekOffset] || `Week van ${fmtShort(start)}`;
  $('#cal-label').innerHTML = `<strong>${title}</strong><span class="muted small">${fmtShort(start)} – ${fmtShort(end)}</span>`;

  const now = new Date();
  let html = '';
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const dayEnd = addDays(start, i + 1);
    const len = dayEnd - day;
    const isToday = day.getTime() === startOfDay(now).getTime();
    const isPast = dayEnd <= now;

    html += `
      <div class="day${isToday ? ' today' : ''}${isPast ? ' past' : ''}" data-day="${day.toISOString()}">
        <div class="day-label"><span>${day.toLocaleDateString('nl-NL', { weekday: 'short' })}</span><strong>${day.getDate()}</strong></div>
        <div class="track">
          ${overlapping(day, dayEnd).map((r) => {
            const s = Math.max(+new Date(r.start_at), +day);
            const e = Math.min(+new Date(r.end_at), +dayEnd);
            const p = person(r.user_id);
            return `<button class="block" data-res="${esc(r.id)}" style="left:${((s - day) / len) * 100}%;width:${((e - s) / len) * 100}%;background:${p.color}" title="${esc(p.name)}: ${esc(fmtRange(r.start_at, r.end_at))}">${esc(p.name)}</button>`;
          }).join('')}
          ${isToday ? `<div class="now-line" style="left:${((now - day) / len) * 100}%"></div>` : ''}
        </div>
      </div>`;
  }
  html += `<div class="axis"><div></div><div class="axis-track"><span style="left:0">0</span><span style="left:25%">6</span><span style="left:50%">12</span><span style="left:75%">18</span><span style="left:100%">24</span></div></div>`;
  const cal = $('#calendar');
  cal.className = 'card week';
  cal.innerHTML = html;
}

function renderMonth() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const lead = (first.getDay() + 6) % 7; // dagen van de vorige maand vóór de 1e
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((lead + daysInMonth) / 7) * 7;
  const gridStart = addDays(first, -lead);
  const today = startOfDay(now).getTime();

  $('#cal-label').innerHTML = `<strong>${cap(first.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }))}</strong><span class="muted small">${monthOffset === 0 ? 'Deze maand' : 'Tik om naar vandaag te gaan'}</span>`;

  let html = `<div class="mgrid mhead">${['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map((d) => `<span>${d}</span>`).join('')}</div><div class="mgrid">`;
  for (let i = 0; i < cells; i++) {
    const day = addDays(gridStart, i);
    const next = addDays(gridStart, i + 1);
    const res = overlapping(day, next);
    const cls = ['mday', day.getMonth() !== first.getMonth() && 'other', day.getTime() === today && 'today', next <= now && 'past'].filter(Boolean).join(' ');
    html += `
      <button class="${cls}" data-day="${day.toISOString()}" aria-label="${day.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })}${res.length ? `, ${res.length} reservering(en)` : ''}">
        <span class="mnum">${day.getDate()}</span>
        ${res.slice(0, 3).map((r) => { const p = person(r.user_id); return `<span class="mbar" style="background:${p.color}">${esc(p.name)}</span>`; }).join('')}
        ${res.length > 3 ? `<span class="mmore">+${res.length - 3}</span>` : ''}
      </button>`;
  }
  html += '</div>';
  const cal = $('#calendar');
  cal.className = 'card month';
  cal.innerHTML = html;
}

// Tik op een dag: lege dag → direct reserveren; anders eerst laten zien wie de auto heeft.
function openDay(date) {
  const start = startOfDay(date);
  const end = addDays(start, 1);
  const list = overlapping(start, end);
  const past = end <= new Date();
  if (!list.length && !past) return openReserve(start);

  openSheet(cap(start.toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' })), `
    <div class="sheet-form">
      <ul class="list flat">${list.length ? list.map(resItem).join('') : empty('Geen reserveringen.')}</ul>
      ${past ? '' : `<button class="btn btn-primary btn-block btn-lg" data-reserve-day="${start.toISOString()}">Reserveren op deze dag</button>`}
    </div>`);
}

// ---------------------------------------------------------------- kosten

function computeCosts() {
  const blank = (id) => ({ id: String(id), km: 0, paid: 0, share: 0, transfers: 0, balance: 0 });
  const rows = new Map(activeMembers().map((p) => [String(p.id), blank(p.id)]));
  const row = (id) => {
    if (!rows.has(String(id))) rows.set(String(id), blank(id)); // oud-lid met historie
    return rows.get(String(id));
  };

  let totalKm = 0, totalFuel = 0, totalLiters = 0;
  // Gedeelde ritten (bv. naar de garage) worden gelijk verdeeld over wie er lid was toen de rit werd
  // ingevoerd (shared_with). Staat dat er niet bij (database nog niet bijgewerkt), dan over de huidige leden.
  const current = activeMembers().map((p) => p.id);
  for (const t of data.trips) {
    const k = tripKm(t);
    totalKm += k;
    const members = t.shared_with?.length ? t.shared_with : current;
    if (t.shared && members.length) for (const id of members) row(id).km += k / members.length;
    else row(t.user_id).km += k;
  }
  for (const f of data.fuelings) { row(f.user_id).paid += Number(f.price); totalFuel += Number(f.price); totalLiters += Number(f.liters); }

  const perKm = totalKm > 0 ? totalFuel / totalKm : 0;
  for (const p of data.payments) {
    row(p.from_user).transfers += Number(p.amount);
    row(p.to_user).transfers -= Number(p.amount);
  }
  for (const r of rows.values()) {
    r.share = r.km * perKm;
    r.balance = r.paid - r.share + r.transfers;
  }
  return { rows: [...rows.values()], totalKm, totalFuel, totalLiters, perKm };
}

// Zo min mogelijk betalingen om iedereen op 0 te krijgen.
function settlements(rows) {
  const debt = rows.filter((r) => r.balance < -0.005).map((r) => ({ id: r.id, amt: -r.balance })).sort((a, b) => b.amt - a.amt);
  const cred = rows.filter((r) => r.balance > 0.005).map((r) => ({ id: r.id, amt: r.balance })).sort((a, b) => b.amt - a.amt);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i].amt, cred[j].amt);
    if (amt >= 0.01) out.push({ from: debt[i].id, to: cred[j].id, amount: Math.round(amt * 100) / 100 });
    debt[i].amt -= amt;
    cred[j].amt -= amt;
    if (debt[i].amt < 0.005) i++;
    if (cred[j].amt < 0.005) j++;
  }
  return out;
}

function renderCosts() {
  const c = computeCosts();
  const kmPerL = c.totalLiters > 0 && c.totalKm > 0 ? c.totalKm / c.totalLiters : null;

  $('#stats').innerHTML = [
    ['Getankt', eur(c.totalFuel)],
    ['Gereden', `${num(c.totalKm)} km`],
    ['Per km', c.totalKm ? `€ ${num(c.perKm, 3)}` : '–'],
    ['Verbruik', kmPerL ? `1 op ${num(kmPerL, 1)}` : '–'],
  ].map(([k, v]) => `<div class="stat"><span class="muted small">${k}</span><strong>${v}</strong></div>`).join('');

  $('#balances').innerHTML = !c.rows.length
    ? '<p class="muted pad">Nog geen leden.</p>'
    : `<table class="table">
        <thead><tr><th></th><th>km</th><th>getankt</th><th>aandeel</th><th>saldo</th></tr></thead>
        <tbody>${c.rows.map((r) => `
          <tr${same(r.id, me) ? ' class="me"' : ''}>
            <td>${chip(r.id)}</td>
            <td>${num(r.km)}</td>
            <td>${eur(r.paid)}</td>
            <td>${eur(r.share)}</td>
            <td class="${r.balance > 0.005 ? 'pos' : r.balance < -0.005 ? 'neg' : ''}"><strong>${r.balance > 0.005 ? '+' : ''}${eur(r.balance)}</strong></td>
          </tr>`).join('')}
        </tbody>
      </table>`;

  const s = c.totalKm > 0 ? settlements(c.rows) : [];
  $('#settle').innerHTML = c.totalKm === 0
    ? '<p class="muted pad">Nog geen ritten gereden, dus nog niets te verdelen.</p>'
    : s.length
      ? s.map((x) => `
          <div class="settle-row">
            <div>${esc(person(x.from).name)} <span class="muted">→</span> ${esc(person(x.to).name)}</div>
            <strong>${eur(x.amount)}</strong>
            <button class="btn btn-small" data-pay data-from="${esc(x.from)}" data-to="${esc(x.to)}" data-amount="${x.amount}">Betaald</button>
          </div>`).join('')
      : '<p class="muted pad">Iedereen staat quitte.</p>';

  const recent = (arr) => [...arr].reverse().slice(0, 30);

  $('#fuel-list').innerHTML = data.fuelings.length
    ? recent(data.fuelings).map((f) => `
        <li>${liIcon('fuel')}
          <div class="li-main"><div><strong>${eur(f.price)}</strong> · ${num(f.liters, 2)} L · ${eur(f.price / f.liters)}/L</div>
          <div class="muted small">${esc(person(f.user_id).name)} · ${ago(f.created_at)}</div></div>
          ${isMine(f) ? delBtn('fuelings', f.id) : ''}</li>`).join('')
    : empty('Nog geen tankbeurten.');

  $('#trip-list').innerHTML = data.trips.length
    ? recent(data.trips).map((t) => `
        <li>${liIcon('gauge')}
          <div class="li-main"><div><strong>${num(tripKm(t))} km</strong> <span class="muted small">(${num(t.start_km)} → ${num(t.end_km)})</span>${t.shared ? ' <span class="tag">gedeeld</span>' : ''}</div>
          <div class="muted small">${esc(person(t.user_id).name)} · ${ago(t.created_at)}</div></div>
          ${isMine(t) ? delBtn('trips', t.id) : ''}</li>`).join('')
    : empty('Nog geen ritten.');

  $('#payment-list').innerHTML = data.payments.length
    ? recent(data.payments).map((p) => `
        <li>${liIcon('transfer')}
          <div class="li-main"><div><strong>${eur(p.amount)}</strong> · ${esc(person(p.from_user).name)} → ${esc(person(p.to_user).name)}</div>
          <div class="muted small">${ago(p.created_at)}</div></div>
          ${isMine(p, 'created_by') ? delBtn('payments', p.id) : ''}</li>`).join('')
    : empty('Nog geen betalingen.');
}

// ---------------------------------------------------------------- uitleg berekening

function openExplain() {
  const c = computeCosts();
  const r = c.rows.find((x) => same(x.id, me)) || { km: 0, paid: 0, share: 0, transfers: 0, balance: 0 };
  const kmPerL = c.totalLiters > 0 && c.totalKm > 0 ? c.totalKm / c.totalLiters : null;
  const pk = `€ ${num(c.perKm, 3)}`;
  const sign = (n) => (n > 0.005 ? '+' : '') + eur(n);

  openSheet('Zo rekenen we', `
    <div class="explain">
      <p>Alle tankkosten worden eerlijk verdeeld naar hoeveel kilometer iedereen gereden heeft. Wie meer rijdt, betaalt meer.</p>

      <div class="step"><span class="step-n">1</span><div>
        <strong>Prijs per kilometer</strong>
        <p>Alles wat ooit getankt is, gedeeld door alle gereden kilometers.</p>
        <div class="calc">${eur(c.totalFuel)} ÷ ${num(c.totalKm)} km = <strong>${c.totalKm ? pk : '–'}</strong></div>
      </div></div>

      <div class="step"><span class="step-n">2</span><div>
        <strong>Jouw aandeel</strong>
        <p>Jouw gereden kilometers × de prijs per kilometer.</p>
        <div class="calc">${num(r.km)} km × ${pk} = <strong>${eur(r.share)}</strong></div>
      </div></div>

      <div class="step"><span class="step-n">3</span><div>
        <strong>Jouw saldo</strong>
        <p>Wat je zelf getankt hebt, min je aandeel. Betalingen aan anderen tellen erbij op, betalingen die je ontvangen hebt gaan eraf.</p>
        <div class="calc">${eur(r.paid)} − ${eur(r.share)}${Math.abs(r.transfers) > 0.005 ? ` ${r.transfers > 0 ? '+' : '−'} ${eur(Math.abs(r.transfers))}` : ''} = <strong class="${r.balance > 0.005 ? 'pos' : r.balance < -0.005 ? 'neg' : ''}">${sign(r.balance)}</strong></div>
        <p class="muted small">Positief: je krijgt geld terug. Negatief: je moet nog bijleggen. Alle saldo's samen zijn altijd € 0.</p>
      </div></div>

      <h3>Goed om te weten</h3>
      <ul class="explain-list">
        <li><strong>De prijs per km schommelt.</strong> Direct na het tanken stijgt hij even: er is betaald voor brandstof waar nog niet mee gereden is. Daarna zakt hij weer. Hoe langer jullie de app gebruiken, hoe kleiner dat effect.</li>
        <li><strong>Na het tanken</strong> stijgt het saldo van de tanker met het bedrag, min zijn of haar eigen deel daarvan. De rest gaat naar verhouding van de km af bij de anderen.</li>
        <li><strong>Afrekenen</strong> laat het kleinste aantal betalingen zien om iedereen op € 0 te krijgen. Een simpele vuistregel: wie het meest in de min staat, tankt de volgende keer.</li>
        <li><strong>Kilometers</strong> komen uit "Rit afgerond": eindstand min de eindstand van de vorige rit. Bij tanken vragen we bewust geen stand.</li>
        <li><strong>Gedeelde ritten</strong> (bijvoorbeeld naar de garage) worden gelijk verdeeld over iedereen die lid was toen de rit werd ingevoerd, in plaats van alleen bij de bestuurder te tellen.</li>
        <li><strong>Verbruik</strong> (${kmPerL ? `nu 1 op ${num(kmPerL, 1)}` : 'nog onbekend'}) is alle km gedeeld door alle getankte liters.</li>
        <li><strong>Oud-leden</strong> blijven meetellen met hun ritten, tankbeurten en betalingen, zodat de verdeling blijft kloppen.</li>
      </ul>
      <button class="btn btn-block btn-lg" data-close>Sluiten</button>
    </div>`);
}

// ---------------------------------------------------------------- Excel-export

// SheetJS wordt pas geladen als iemand op de knop drukt.
const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs';
let exporting = false;

async function exportExcel() {
  if (exporting) return;
  exporting = true;
  try {
    let XLSX;
    try {
      XLSX = await import(XLSX_URL);
    } catch {
      return toast('Kon de Excel-module niet laden. Controleer je verbinding.', true);
    }
    const c = computeCosts();
    const nm = (id) => person(id).name;
    // Datum als Excel-getal in lokale tijd, zodat Excel er echt mee kan rekenen en sorteren.
    const xlDate = (v) => { const t = new Date(v); return (t.getTime() - t.getTimezoneOffset() * 60e3) / DAY + 25569; };
    const EUR = '"€ "#,##0.00', EUR3 = '"€ "#,##0.000', DATE = 'dd-mm-yyyy hh:mm', KM = '#,##0', DEC = '#,##0.00';

    // rows: eerste rij = kop; formats: per kolom een getalnotatie (of een functie (rij, kolom) → notatie)
    const sheet = (rows, formats, widths) => {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      rows.forEach((row, ri) => row.forEach((v, ci) => {
        if (typeof v !== 'number') return;
        const z = typeof formats === 'function' ? formats(ri, ci) : ri > 0 && formats[ci];
        if (z) ws[XLSX.utils.encode_cell({ r: ri, c: ci })].z = z;
      }));
      ws['!cols'] = widths.map((wch) => ({ wch }));
      return ws;
    };

    const settle = c.totalKm > 0 ? settlements(c.rows) : [];
    const ov = [
      ['Fairshare – overzicht'],
      ['Gemaakt op', xlDate(new Date())],
      [],
      ['Totaal getankt', c.totalFuel],
      ['Totaal gereden km', c.totalKm],
      ['Totaal liters', c.totalLiters],
      ['Prijs per km', c.perKm],
      [],
      ['Lid', 'Gereden km', 'Zelf getankt', 'Aandeel', 'Betalingen (netto)', 'Saldo'],
      ...c.rows.map((r) => [nm(r.id), r.km, r.paid, r.share, r.transfers, r.balance]),
      [],
      ['Afrekenen: van', 'Aan', 'Bedrag'],
      ...settle.map((x) => [nm(x.from), nm(x.to), x.amount]),
    ];
    const tableStart = 9, settleStart = tableStart + c.rows.length + 2;
    const ovFmt = (ri, ci) => {
      if (ri === 1) return DATE;
      if (ri === 3) return EUR;
      if (ri === 4) return KM;
      if (ri === 5) return DEC;
      if (ri === 6) return EUR3;
      if (ri >= tableStart && ri < tableStart + c.rows.length) return ci === 1 ? KM : EUR;
      if (ri >= settleStart) return EUR;
      return null;
    };

    const trips = [
      ['Datum', 'Bestuurder', 'Beginstand', 'Eindstand', 'Km', 'Kosten (huidige prijs per km)', 'Gedeeld', 'Breedtegraad', 'Lengtegraad'],
      ...data.trips.map((t) => [xlDate(t.created_at), nm(t.user_id), t.start_km, t.end_km, tripKm(t), tripKm(t) * c.perKm, t.shared ? 'ja' : '', t.lat ?? '', t.lng ?? '']),
    ];
    const fuels = [
      ['Datum', 'Getankt door', 'Liters', 'Bedrag', 'Prijs per liter'],
      ...data.fuelings.map((f) => [xlDate(f.created_at), nm(f.user_id), Number(f.liters), Number(f.price), Number(f.price) / Number(f.liters)]),
    ];
    const pays = [
      ['Datum', 'Van', 'Aan', 'Bedrag'],
      ...data.payments.map((p) => [xlDate(p.created_at), nm(p.from_user), nm(p.to_user), Number(p.amount)]),
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet(ov, ovFmt, [22, 14, 14, 14, 18, 14]), 'Overzicht');
    XLSX.utils.book_append_sheet(wb, sheet(trips, [DATE, null, KM, KM, KM, EUR, null, null, null], [17, 16, 12, 12, 8, 28, 9, 13, 13]), 'Ritten');
    XLSX.utils.book_append_sheet(wb, sheet(fuels, [DATE, null, DEC, EUR, EUR3], [17, 16, 10, 12, 15]), 'Tankbeurten');
    XLSX.utils.book_append_sheet(wb, sheet(pays, [DATE, null, null, EUR], [17, 16, 16, 12]), 'Betalingen');
    XLSX.writeFile(wb, `fairshare-${toLocalInput(new Date()).slice(0, 10)}.xlsx`);
    toast('Excel-bestand gedownload');
  } catch (err) {
    toast('Exporteren mislukt: ' + friendlyError(err), true);
  } finally {
    exporting = false;
  }
}

// ================================================================ invoerschermen (bottom sheets)

let sheetCleanup = null;

function resetSheet() {
  sheetCleanup?.();
  sheetCleanup = null;
  if (toastEl.parentElement === sheet) document.body.appendChild(toastEl);
  sheet.innerHTML = '';
}

function openSheet(title, bodyHtml) {
  if (sheet.open) sheet.close();
  resetSheet();
  sheet.innerHTML = `
    <div class="sheet-inner">
      <div class="sheet-grip"></div>
      <div class="sheet-head"><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="Sluiten">${icon('x')}</button></div>
      ${bodyHtml}
    </div>`;
  sheet.showModal();
  sheet.querySelector('[autofocus]')?.focus();
}
function closeSheet() {
  if (sheet.open) sheet.close();
}
// 'close' komt asynchroon; is er intussen al een nieuw scherm geopend, dan niets wissen.
sheet.addEventListener('close', () => { if (!sheet.open) resetSheet(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); }); // tik naast het venster

async function save(form, fn, okMsg) {
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true;
  try {
    await fn();
    closeSheet();
    toast(okMsg);
    await refresh();
  } catch (err) {
    toast(friendlyError(err), true);
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- rit

function openTrip() {
  const prev = currentKm();
  openSheet('Rit afgerond', `
    <form class="sheet-form" id="trip-form" novalidate>
      <label class="field"><span>Kilometerstand nu</span>
        <input name="end_km" class="big-input" inputmode="numeric" autocomplete="off" enterkeyhint="done"
               placeholder="${prev != null ? num(prev) : 'bv. 84250'}" autofocus>
      </label>
      <div class="hint" id="km-hint">${prev != null ? `Vorige stand: ${num(prev)} km` : 'Eerste rit: vul hieronder ook de beginstand in.'}</div>

      <label class="field${prev != null ? ' collapsed' : ''}" id="start-field"><span>Beginstand</span>
        <input name="start_km" inputmode="numeric" autocomplete="off" value="${prev ?? ''}">
      </label>
      ${prev != null ? '<button type="button" class="link small" id="edit-start">Vorige stand klopt niet?</button>' : ''}

      <label class="check">
        <input type="checkbox" name="shared">
        <span><strong>Kosten delen met iedereen</strong><br><span class="muted small">Bijvoorbeeld een ritje naar de garage</span></span>
      </label>

      <div class="field"><span>Waar staat de auto?</span>
        <div class="pick-map" id="pick-map"></div>
        <div class="hint" id="loc-hint">Locatie bepalen…</div>
      </div>

      <button class="btn btn-primary btn-block btn-lg" type="submit">Opslaan</button>
    </form>`);

  const form = $('#trip-form');
  const hint = $('#km-hint');
  const locHint = $('#loc-hint');

  const values = () => ({ s: parseKm(form.start_km.value), e: parseKm(form.end_km.value) });
  const updateHint = () => {
    const { s, e } = values();
    hint.classList.remove('warn', 'ok');
    if (!Number.isFinite(e)) {
      hint.textContent = Number.isFinite(s) ? `Vorige stand: ${num(s)} km` : 'Vul de kilometerstand in.';
    } else if (!Number.isFinite(s)) {
      hint.textContent = 'Vul ook de beginstand in.';
    } else if (e <= s) {
      hint.textContent = `Moet hoger zijn dan ${num(s)} km`;
      hint.classList.add('warn');
    } else {
      hint.textContent = `= ${num(e - s)} km gereden`;
      hint.classList.add('ok');
    }
  };
  form.end_km.addEventListener('input', updateHint);
  form.start_km.addEventListener('input', updateHint);
  $('#edit-start')?.addEventListener('click', (e) => {
    $('#start-field').classList.remove('collapsed');
    e.target.remove();
    form.start_km.focus();
  });

  // Kaartje: pin op je huidige locatie, te verslepen of verplaatsen door te tikken.
  const last = lastLocation();
  const startLL = last ? [last.lat, last.lng] : DEFAULT_CENTER;
  const map = L.map('pick-map', { zoomControl: false, attributionControl: false }).setView(startLL, last ? 16 : 7);
  tiles(map);
  const marker = L.marker(startLL, { draggable: true, icon: carIcon() }).addTo(map);
  let picked = last ? { lat: last.lat, lng: last.lng } : null;
  let touched = false;
  const setPicked = (ll) => { picked = { lat: ll.lat, lng: ll.lng }; touched = true; locHint.textContent = 'Plek handmatig gekozen.'; };
  marker.on('dragend', () => setPicked(marker.getLatLng()));
  map.on('click', (e) => { marker.setLatLng(e.latlng); setPicked(e.latlng); });
  setTimeout(() => map.invalidateSize(), 60);
  sheetCleanup = () => map.remove();

  const noGps = last
    ? 'Locatie niet beschikbaar: de pin staat op de vorige plek. Tik op de kaart om aan te passen.'
    : 'Locatie niet beschikbaar: tik op de kaart waar de auto staat.';
  if ('geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (touched || !form.isConnected) return;
        const ll = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        marker.setLatLng(ll);
        map.setView(ll, 17);
        picked = ll;
        locHint.textContent = `Je huidige locatie (±${Math.round(pos.coords.accuracy)} m). Sleep de pin om aan te passen.`;
      },
      () => { if (form.isConnected && !touched) locHint.textContent = noGps; },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  } else {
    locHint.textContent = noGps;
  }

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const { s, e } = values();
    if (!Number.isFinite(e)) return toast('Vul de kilometerstand in.', true);
    if (!Number.isFinite(s)) return toast('Vul de beginstand in.', true);
    if (e <= s) return toast(`De stand moet hoger zijn dan ${num(s)} km.`, true);
    if (e - s > 1500 && !confirm(`Dat is ${num(e - s)} km in één rit. Klopt dat?`)) return;
    if (!picked) return toast('Tik op de kaart waar de auto staat.', true);
    save(form, () => api.insert('trips', { user_id: me, start_km: s, end_km: e, lat: picked.lat, lng: picked.lng, shared: form.shared.checked }), 'Rit opgeslagen');
  };
}

// ---------------------------------------------------------------- tanken

function openFuel() {
  openSheet('Getankt', `
    <form class="sheet-form" id="fuel-form" novalidate>
      <div class="row-2">
        <label class="field"><span>Bedrag (€)</span>
          <input name="price" class="big-input" inputmode="decimal" autocomplete="off" placeholder="0,00" autofocus></label>
        <label class="field"><span>Liters</span>
          <input name="liters" class="big-input" inputmode="decimal" autocomplete="off" placeholder="0,0"></label>
      </div>
      <div class="hint" id="fuel-hint">Beide staan op de bon of op de pomp.</div>
      <p class="note">Je hoeft hier geen kilometerstand in te vullen. Die vul je in als je rit klaar is, via <strong>Rit afgerond</strong>.</p>
      <button class="btn btn-primary btn-block btn-lg" type="submit">Opslaan</button>
    </form>`);

  const form = $('#fuel-form');
  const hint = $('#fuel-hint');
  const update = () => {
    const p = parseDec(form.price.value), l = parseDec(form.liters.value);
    hint.textContent = p > 0 && l > 0 ? `= ${eur(p / l)} per liter` : 'Beide staan op de bon of op de pomp.';
  };
  form.price.addEventListener('input', update);
  form.liters.addEventListener('input', update);

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const price = parseDec(form.price.value);
    const liters = parseDec(form.liters.value);
    if (!(price > 0)) return toast('Vul het bedrag in.', true);
    if (!(liters > 0)) return toast('Vul het aantal liters in.', true);
    const ppl = price / liters;
    if ((ppl < 0.8 || ppl > 4) && !confirm(`Dat is ${eur(ppl)} per liter. Klopt dat?`)) return;
    save(form, () => api.insert('fuelings', {
      user_id: me,
      price: Math.round(price * 100) / 100,
      liters: Math.round(liters * 100) / 100,
    }), 'Tankbeurt opgeslagen');
  };
}

// ---------------------------------------------------------------- tankstand

function openTank() {
  const t = tankLevel();
  const c = consumption();
  const usage = `1 op ${num(1 / c.perKm, 1)}`;
  openSheet('Tankinhoud', `
    <form class="sheet-form" id="tank-form" novalidate>
      <div class="tank-dial">
        <div id="tank-gauge"></div>
        <div class="tank-ends"><span>Leeg</span><span>Vol</span></div>
        <div class="tank-value" id="tank-value"></div>
        <div class="hint" id="tank-range"></div>
      </div>
      <input class="tank-slider" name="liters" type="range" min="0" max="${TANK_LITERS}" step="1" value="${Math.round(t?.liters ?? TANK_LITERS / 2)}" aria-label="Tankinhoud in liters">
      <div class="tank-steps">
        ${[['Leeg', 0], ['¼', 0.25], ['½', 0.5], ['¾', 0.75], ['Vol', 1]].map(([l, f]) => `<button type="button" class="chip-btn" data-level="${f * TANK_LITERS}">${l}</button>`).join('')}
      </div>
      <p class="note">${t
        ? `Schatting op basis van de stand die ${esc(person(t.reading.user_id).name)} ${ago(t.reading.created_at)} instelde (${num(t.reading.liters)} L), plus wat er daarna getankt is, min de ritten.`
        : 'Kijk op de meter in de auto en stel de stand één keer in. Daarna rekent de app zelf verder met jullie tankbeurten en ritten.'}
        ${c.measured ? `Gerekend met jullie verbruik: ${usage}.` : `Er zijn nog te weinig gegevens voor jullie eigen verbruik, dus we gaan uit van ${usage}.`}
        Voer eerst je rit en tankbeurt in, en pas daarna de stand aan.</p>
      <button class="btn btn-primary btn-block btn-lg" type="submit">Stand opslaan</button>
    </form>`);

  const form = $('#tank-form');
  const update = () => {
    const l = Number(form.liters.value);
    $('#tank-gauge').innerHTML = gaugeSvg(l);
    $('#tank-value').textContent = `${num(l)} liter`;
    $('#tank-range').textContent = `Goed voor ongeveer ${num(Math.round(l / c.perKm / 10) * 10)} km`;
    for (const b of $$('[data-level]', form)) b.classList.toggle('active', Number(b.dataset.level) === l);
  };
  form.liters.addEventListener('input', update);
  form.querySelector('.tank-steps').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-level]');
    if (!b) return;
    form.liters.value = b.dataset.level;
    update();
  });
  update();

  form.onsubmit = (ev) => {
    ev.preventDefault();
    save(form, () => api.insert('tank_readings', { user_id: me, liters: Number(form.liters.value) }), 'Tankstand opgeslagen');
  };
}

// ---------------------------------------------------------------- reserveren

// Nieuwe reservering, of met `existing` een eigen reservering wijzigen.
function openReserve(day, existing = null) {
  let s = nextQuarter();
  if (day && startOfDay(day) > startOfDay(new Date())) { s = new Date(day); s.setHours(9, 0, 0, 0); }
  let e = new Date(s.getTime() + 3 * 3600e3);
  if (existing) { s = new Date(existing.start_at); e = new Date(existing.end_at); }

  openSheet(existing ? 'Reservering wijzigen' : 'Auto reserveren', `
    <form class="sheet-form" id="res-form" novalidate>
      ${existing ? '' : `<div class="chips">
        <button type="button" class="chip-btn" data-preset="now2">Nu, 2 uur</button>
        <button type="button" class="chip-btn" data-preset="tonight">Vanavond</button>
        <button type="button" class="chip-btn" data-preset="tomorrow">Morgen hele dag</button>
        <button type="button" class="chip-btn" data-preset="weekend">Weekend</button>
      </div>`}
      <div class="row-2">
        <label class="field"><span>Van</span><input name="start" type="datetime-local" step="900" value="${toLocalInput(s)}"></label>
        <label class="field"><span>Tot</span><input name="end" type="datetime-local" step="900" value="${toLocalInput(e)}"></label>
      </div>
      <div class="hint" id="res-hint"></div>
      <label class="field"><span>Notitie <span class="muted">(optioneel)</span></span>
        <input name="note" maxlength="140" autocomplete="off" placeholder="bv. naar oma in Zwolle" value="${esc(existing?.note)}"></label>
      <button class="btn btn-primary btn-block btn-lg" type="submit">${existing ? 'Wijziging opslaan' : 'Reserveren'}</button>
    </form>`);

  const form = $('#res-form');
  const hint = $('#res-hint');
  const range = () => ({ s: new Date(form.start.value), e: new Date(form.end.value) });

  const update = () => {
    const { s, e } = range();
    hint.classList.remove('warn', 'ok');
    if (isNaN(s) || isNaN(e)) { hint.textContent = ''; return; }
    if (e <= s) { hint.textContent = 'De eindtijd moet na de begintijd liggen.'; hint.classList.add('warn'); return; }
    const c = overlapping(s, e, existing?.id)[0];
    if (c) {
      hint.textContent = `Overlapt met ${person(c.user_id).name} (${fmtRange(c.start_at, c.end_at)})`;
      hint.classList.add('warn');
    } else {
      const h = (e - s) / 3600e3;
      hint.textContent = `Beschikbaar · ${h < 24 ? `${num(h, h % 1 ? 1 : 0)} uur` : `${num(h / 24, 1)} dagen`}`;
      hint.classList.add('ok');
    }
  };

  // Na het wijzigen van "Van" schuift "Tot" mee, met dezelfde duur.
  let duration = e - s;
  form.start.addEventListener('change', () => {
    const ns = new Date(form.start.value);
    if (!isNaN(ns)) form.end.value = toLocalInput(new Date(ns.getTime() + duration));
    update();
  });
  form.end.addEventListener('change', () => {
    const { s, e } = range();
    if (!isNaN(s) && !isNaN(e) && e > s) duration = e - s;
    update();
  });

  form.querySelector('.chips')?.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-preset]');
    if (!b) return;
    const today = startOfDay(new Date());
    const at = (days, h) => { const d = addDays(today, days); d.setHours(h, 0, 0, 0); return d; };
    let ps, pe;
    switch (b.dataset.preset) {
      case 'now2': ps = nextQuarter(); pe = new Date(ps.getTime() + 2 * 3600e3); break;
      case 'tonight': ps = new Date(Math.max(at(0, 18), nextQuarter())); pe = at(0, 23); break;
      case 'tomorrow': ps = at(1, 8); pe = at(1, 20); break;
      case 'weekend': {
        if (today.getDay() === 0) { ps = nextQuarter(); pe = at(0, 20); break; } // zondag: rest van vandaag
        const toSat = 6 - today.getDay();
        ps = at(toSat, 9);
        if (ps < new Date()) ps = nextQuarter();
        pe = at(toSat + 1, 20);
        break;
      }
    }
    if (pe <= ps) pe = new Date(ps.getTime() + 2 * 3600e3);
    form.start.value = toLocalInput(ps);
    form.end.value = toLocalInput(pe);
    duration = pe - ps;
    for (const c of form.querySelectorAll('.chip-btn')) c.classList.toggle('active', c === b);
    update();
  });
  update();

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const { s, e } = range();
    if (isNaN(s) || isNaN(e)) return toast('Kies een begin- en eindtijd.', true);
    if (e <= s) return toast('De eindtijd moet na de begintijd liggen.', true);
    if (overlapping(s, e, existing?.id).length) return toast('Die tijd is al gereserveerd.', true);
    const values = { start_at: s.toISOString(), end_at: e.toISOString(), note: form.note.value.trim() || null };
    if (!existing) return save(form, () => api.insert('reservations', { user_id: me, ...values }), 'Gereserveerd');
    // Ondertussen geannuleerd, bv. op een ander apparaat?
    if (!data.reservations.some((r) => same(r.id, existing.id))) return toast('Deze reservering bestaat niet meer.', true);
    save(form, () => api.update('reservations', existing.id, values), 'Reservering gewijzigd');
  };
}

function openReservationEdit(id) {
  const r = data.reservations.find((x) => same(x.id, id));
  if (r && isMine(r)) openReserve(null, r);
}

function openReservationDetail(id) {
  const r = data.reservations.find((x) => same(x.id, id));
  if (!r) return;
  openSheet('Reservering', `
    <div class="sheet-form">
      <div class="detail">
        <div>${chip(r.user_id)}</div>
        <div class="big">${fmtRange(r.start_at, r.end_at)}</div>
        ${r.note ? `<p>${esc(r.note)}</p>` : ''}
        <p class="muted small">Aangemaakt ${ago(r.created_at)}</p>
      </div>
      ${isMine(r) ? `<button class="btn btn-primary btn-block btn-lg" data-res-edit="${esc(r.id)}">Reservering wijzigen</button>
      <button class="btn btn-danger btn-block" data-del="reservations" data-id="${esc(r.id)}">Reservering annuleren</button>` : ''}
      <button class="btn btn-block" data-close>Sluiten</button>
    </div>`);
}

// ---------------------------------------------------------------- betaling

function openPayment(from = me, to = '', amount = '') {
  // Actieve leden, plus oud-leden (die kunnen nog iets moeten betalen of krijgen)
  const list = [...activeMembers(), ...[...people.values()].filter((p) => !p.active)];
  const options = (sel) => list
    .map((p) => `<option value="${esc(p.id)}"${same(p.id, sel) ? ' selected' : ''}>${esc(p.name)}${same(p.id, me) ? ' (jij)' : !p.active ? ' (oud lid)' : ''}</option>`).join('');
  if (!to) to = activeMembers().find((p) => !same(p.id, from))?.id || '';

  openSheet('Betaling invoeren', `
    <form class="sheet-form" id="pay-form" novalidate>
      <p class="hint">Heeft iemand de ander terugbetaald (Tikkie, contant)? Leg het hier vast, dan klopt het saldo weer.</p>
      <div class="row-2">
        <label class="field"><span>Van</span><select name="from">${options(from)}</select></label>
        <label class="field"><span>Aan</span><select name="to">${options(to)}</select></label>
      </div>
      <label class="field"><span>Bedrag (€)</span>
        <input name="amount" class="big-input" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${amount ? num(amount, 2) : ''}" ${amount ? '' : 'autofocus'}></label>
      <button class="btn btn-primary btn-block btn-lg" type="submit">Opslaan</button>
    </form>`);

  const form = $('#pay-form');
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const amt = parseDec(form.amount.value);
    if (form.from.value === form.to.value) return toast('Kies twee verschillende personen.', true);
    if (!(amt > 0)) return toast('Vul het bedrag in.', true);
    save(form, () => api.insert('payments', {
      from_user: form.from.value,
      to_user: form.to.value,
      amount: Math.round(amt * 100) / 100,
      created_by: me,
    }), 'Betaling opgeslagen');
  };
}

// ---------------------------------------------------------------- profiel

function openProfile(firstTime) {
  const p = person(me);
  openSheet(firstTime ? 'Welkom!' : 'Profiel', `
    <form class="sheet-form" id="profile-form" novalidate>
      ${firstTime ? '<p class="hint">Hoe moeten de anderen je zien?</p>' : ''}
      <label class="field"><span>Je naam</span>
        <input name="name" maxlength="30" autocomplete="given-name" value="${firstTime ? '' : esc(p.name)}" ${firstTime ? 'autofocus' : ''}></label>
      <button class="btn btn-primary btn-block btn-lg" type="submit">Opslaan</button>
      ${firstTime ? '' : `
        <button type="button" class="btn btn-block" data-action="members">Leden${amAdmin() ? ' beheren' : ''}</button>
        ${api.demo ? '<button type="button" class="btn btn-block" id="demo-reset">Demo-gegevens opnieuw beginnen</button>' : ''}
        <button type="button" class="btn btn-block" id="logout">${api.demo ? 'Andere persoon kiezen' : 'Uitloggen'}</button>`}
    </form>`);

  const form = $('#profile-form');
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const name = form.name.value.trim();
    if (!name) return toast('Vul je naam in.', true);
    if (name === 'Nieuw') return toast('Kies een andere naam.', true);
    save(form, () => api.update('profiles', me, { name }), 'Opgeslagen');
  };
  $('#logout')?.addEventListener('click', logout);
  $('#demo-reset')?.addEventListener('click', async () => {
    if (!confirm('Alle demo-gegevens wissen en opnieuw beginnen?')) return;
    api.reset();
    closeSheet();
    await refresh();
  });
}

// ---------------------------------------------------------------- leden

function openMembers() {
  const admin = amAdmin();
  const former = [...people.values()].filter((p) => !p.active);
  const invites = data.invites || [];

  const memberRow = (p) => `
    <li>
      <span class="dot" style="background:${p.color}"></span>
      <div class="li-main">
        <div><strong>${esc(p.name)}</strong>${same(p.id, me) ? ' <span class="muted">(jij)</span>' : ''}${p.is_admin ? ' <span class="tag">beheerder</span>' : ''}</div>
        ${p.email ? `<div class="muted small ellipsis">${esc(p.email)}</div>` : ''}
      </div>
      ${admin && !same(p.id, me) ? `
        <div class="row-actions">
          <button class="btn btn-small" data-member-admin="${esc(p.id)}" data-value="${p.is_admin ? '0' : '1'}">${p.is_admin ? 'Geen beheerder' : 'Beheerder'}</button>
          <button class="btn btn-small btn-danger" data-member-remove="${esc(p.id)}">Verwijderen</button>
        </div>` : ''}
    </li>`;

  openSheet('Leden', `
    <div class="sheet-form">
      <ul class="list flat">${activeMembers().map(memberRow).join('')}</ul>

      ${admin ? `
        <form id="invite-form" class="sheet-form invite" novalidate>
          <label class="field"><span>Lid toevoegen</span>
            <div class="input-row">
              <input name="email" type="email" inputmode="email" autocomplete="off" autocapitalize="off" placeholder="e-mailadres">
              <button class="btn btn-primary" type="submit">Uitnodigen</button>
            </div>
          </label>
          <p class="hint">${api.demo
            ? 'In de demo accepteer je de uitnodiging via Profiel → Andere persoon kiezen.'
            : 'Stuur diegene daarna de link naar de app. Met dit e-mailadres maakt diegene zelf een account aan en is dan meteen lid.'}</p>
          ${api.demo ? '' : '<button type="button" class="btn btn-small" id="copy-link">Link naar de app kopiëren</button>'}
        </form>`
        : '<p class="hint">Alleen beheerders kunnen leden toevoegen of verwijderen.</p>'}

      ${invites.length ? `
        <h3>Uitgenodigd</h3>
        <ul class="list flat">${invites.map((i) => `
          <li><div class="li-main"><div class="ellipsis">${esc(i.email)}</div><div class="muted small">nog geen account</div></div>
            ${admin ? `<button class="btn btn-small" data-invite-cancel="${esc(i.email)}">Intrekken</button>` : ''}</li>`).join('')}
        </ul>` : ''}

      ${former.length ? `
        <h3>Oud-leden</h3>
        <ul class="list flat">${former.map((p) => `
          <li><span class="dot" style="background:${p.color}"></span>
            <div class="li-main"><div>${esc(p.name)}</div>${p.email ? `<div class="muted small ellipsis">${esc(p.email)}</div>` : ''}</div>
            ${admin ? `<button class="btn btn-small" data-member-restore="${esc(p.id)}">Terugzetten</button>` : ''}</li>`).join('')}
        </ul>
        <p class="hint">Ritten en tankbeurten van oud-leden tellen gewoon mee in de kosten.</p>` : ''}
    </div>`);

  const form = $('#invite-form');
  if (form) {
    form.onsubmit = (ev) => {
      ev.preventDefault();
      const email = form.email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Vul een geldig e-mailadres in.', true);
      const existing = [...people.values()].find((p) => p.email === email);
      if (existing?.active) return toast(`${existing.name} is al lid.`, true);
      if (existing) return toast(`${existing.name} is oud-lid: gebruik "Terugzetten".`, true);
      memberOp(() => api.invite(email), `${email} is uitgenodigd`);
    };
  }
  $('#copy-link')?.addEventListener('click', async () => {
    const url = location.origin + location.pathname;
    try {
      await navigator.clipboard.writeText(url);
      toast('Link gekopieerd');
    } catch {
      prompt('Kopieer deze link:', url);
    }
  });
}

async function memberOp(fn, okMsg) {
  try {
    await fn();
    toast(okMsg);
    await refresh();
    if (!$('#app').hidden) openMembers();
  } catch (err) {
    toast(friendlyError(err), true);
  }
}

function removeMember(id) {
  const p = person(id);
  const ok = confirm(`${p.name} verwijderen uit de groep?\n\nRitten, tankbeurten en betalingen blijven bewaard, zodat de kosten blijven kloppen. Toekomstige reserveringen van ${p.name} worden geannuleerd.`);
  if (ok) memberOp(() => api.setMemberActive(id, false), `${p.name} is verwijderd`);
}
