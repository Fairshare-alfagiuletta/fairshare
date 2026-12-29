// Data-laag: Supabase als die is ingesteld, anders een lokale demo-database.
// Beide hebben dezelfde functies, zodat de rest van de app er niets van merkt.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const TABLES = ['profiles', 'invites', 'trips', 'fuelings', 'reservations', 'payments', 'tank_readings'];
// Later toegevoegd: ontbreekt zo'n tabel nog (database niet bijgewerkt), dan geeft fetchAll null en werkt de rest gewoon door.
const OPTIONAL = ['tank_readings'];
const isMissingTable = (error) => ['PGRST205', '42P01'].includes(error?.code);
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';

export async function createBackend() {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) return createSupabase();
  return createDemo();
}

// ---------------------------------------------------------------- Supabase

async function createSupabase() {
  const { createClient } = await import(SUPABASE_JS);
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const check = ({ data, error }) => {
    if (error) {
      const err = new Error(error.message);
      err.code = error.code;
      throw err;
    }
    return data;
  };
  const session = async () => (await sb.auth.getSession()).data.session;

  return {
    demo: false,

    // --- account
    async getUserId() { return (await session())?.user.id ?? null; },
    async getEmail() { return (await session())?.user.email ?? ''; },
    async signIn(email, password) {
      check(await sb.auth.signInWithPassword({ email, password }));
    },
    async signUp(email, password) {
      const data = check(await sb.auth.signUp({ email, password }));
      return { needsConfirm: !data.session };
    },
    async signOut() { await sb.auth.signOut(); },
    // Lid worden: lukt als je bent uitgenodigd (of als allereerste gebruiker). Geeft true als je lid bent.
    async join() { return check(await sb.rpc('join')) === true; },

    // --- leden (alleen beheerders; de database controleert dat)
    async invite(email) { check(await sb.from('invites').insert({ email })); },
    async cancelInvite(email) { check(await sb.from('invites').delete().eq('email', email)); },
    async setMemberActive(id, active) { check(await sb.rpc('set_member_active', { p_id: id, p_active: active })); },
    async setAdmin(id, admin) { check(await sb.rpc('set_member_admin', { p_id: id, p_admin: admin })); },

    // --- gegevens
    async fetchAll() {
      const results = await Promise.all(TABLES.map((t) => sb.from(t).select('*')));
      const out = {};
      TABLES.forEach((t, i) => {
        out[t] = OPTIONAL.includes(t) && isMissingTable(results[i].error) ? null : check(results[i]);
      });
      return out;
    },
    async insert(table, row) {
      return check(await sb.from(table).insert(row).select().single());
    },
    async update(table, id, patch) {
      check(await sb.from(table).update(patch).eq('id', id));
    },
    async remove(table, id) {
      check(await sb.from(table).delete().eq('id', id));
    },

    // Live updates: bij elke wijziging door wie dan ook wordt cb aangeroepen.
    subscribe(cb) {
      sb.channel('fairshare')
        .on('postgres_changes', { event: '*', schema: 'public' }, () => cb())
        .subscribe();
    },
  };
}

// ---------------------------------------------------------------- Demo

function createDemo() {
  const KEY = 'fairshare-demo-v2';
  const USER_KEY = 'fairshare-demo-user';

  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => {
    try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* geen opslag */ }
  };

  let state = null;
  try { state = JSON.parse(read(KEY)); } catch { /* kapotte data */ }
  if (!state || !Array.isArray(state.profiles) || !Array.isArray(state.invites)) state = seedDemo();
  state.tank_readings ??= []; // demo-data van vóór de tankmeter
  const persist = () => write(KEY, JSON.stringify(state));
  persist();

  const listeners = new Set();
  // Wijzigingen in een ander tabblad doorgeven, zoals bij echte live updates.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    try { state = JSON.parse(e.newValue) || seedDemo(); } catch { state = seedDemo(); }
    state.tank_readings ??= [];
    listeners.forEach((f) => f());
  });

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  const same = (a, b) => String(a) === String(b);
  const fail = (message, code) => { const err = new Error(message); err.code = code; throw err; };
  const profile = (id) => state.profiles.find((p) => same(p.id, id));
  const currentId = () => read(USER_KEY);
  // Zelfde regel als de database: reserveringen mogen elkaar niet overlappen.
  const checkOverlap = (row) => {
    const s = new Date(row.start_at), e = new Date(row.end_at);
    if (state.reservations.some((r) => !same(r.id, row.id) && new Date(r.start_at) < e && new Date(r.end_at) > s)) {
      fail('Overlapt met een andere reservering', '23P01');
    }
  };
  const requireAdmin = () => { if (!profile(currentId())?.is_admin) fail('Alleen beheerders kunnen leden beheren.'); };

  return {
    demo: true,
    people: () => clone(state.profiles.filter((p) => p.active)),
    pendingInvites: () => state.invites.map((i) => i.email),

    // --- account
    async getUserId() {
      const id = currentId();
      return profile(id) ? id : null;
    },
    async getEmail() { return profile(currentId())?.email ?? ''; },
    // In de demo log je in door een persoon te kiezen, of door een uitnodiging (e-mailadres) te accepteren.
    async signIn(idOrEmail) {
      const invite = state.invites.find((i) => i.email === idOrEmail);
      if (invite) {
        const p = { id: newId(), name: 'Nieuw', email: invite.email, is_admin: false, active: true, created_at: new Date().toISOString() };
        state.profiles.push(p);
        state.invites = state.invites.filter((i) => i !== invite);
        persist();
        write(USER_KEY, p.id);
        return p.id;
      }
      write(USER_KEY, idOrEmail);
      return idOrEmail;
    },
    async signOut() { write(USER_KEY, null); },
    async join() { return !!profile(currentId())?.active; },

    // --- leden
    async invite(email) {
      requireAdmin();
      if (state.invites.some((i) => i.email === email)) fail('duplicate', '23505');
      state.invites.push({ email, invited_by: currentId(), created_at: new Date().toISOString() });
      persist();
    },
    async cancelInvite(email) {
      requireAdmin();
      state.invites = state.invites.filter((i) => i.email !== email);
      persist();
    },
    async setMemberActive(id, active) {
      requireAdmin();
      const p = profile(id);
      if (!p) return;
      if (!active) {
        if (same(id, currentId())) fail('Je kunt jezelf niet verwijderen.');
        p.active = false;
        p.is_admin = false;
        const now = new Date();
        state.reservations = state.reservations.filter((r) => !(same(r.user_id, id) && new Date(r.start_at) > now));
      } else {
        p.active = true;
      }
      persist();
    },
    async setAdmin(id, admin) {
      requireAdmin();
      const others = state.profiles.filter((p) => p.active && p.is_admin && !same(p.id, id));
      if (!admin && others.length === 0) fail('Er moet minstens één beheerder blijven.');
      const p = profile(id);
      if (p?.active) p.is_admin = admin;
      persist();
    },

    // --- gegevens
    async fetchAll() { return clone(state); },
    async insert(table, row) {
      const full = { id: newId(), created_at: new Date().toISOString(), ...row };
      if (table === 'reservations') checkOverlap(full);
      // Net als de trigger in de database: vastleggen wie er nu lid zijn.
      if (table === 'trips' && full.shared) full.shared_with = state.profiles.filter((p) => p.active).map((p) => p.id);
      state[table].push(full);
      persist();
      return clone(full);
    },
    async update(table, id, patch) {
      const row = state[table].find((x) => same(x.id, id));
      if (row && table === 'reservations') checkOverlap({ ...row, ...patch });
      if (row) Object.assign(row, patch);
      persist();
    },
    async remove(table, id) {
      state[table] = state[table].filter((x) => !same(x.id, id));
      persist();
    },
    subscribe(cb) { listeners.add(cb); },

    reset() { state = seedDemo(); persist(); },
  };
}

function seedDemo() {
  const now = Date.now();
  const H = 3600e3, D = 24 * H;
  const iso = (t) => new Date(t).toISOString();
  const at = (days, hour) => {
    const d = new Date();
    d.setHours(hour, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return d.toISOString();
  };

  return {
    profiles: [
      { id: 'demo-jij', name: 'Jij', email: 'jij@voorbeeld.nl', is_admin: true, active: true, created_at: iso(now - 30 * D) },
      { id: 'demo-sanne', name: 'Sanne', email: 'sanne@voorbeeld.nl', is_admin: false, active: true, created_at: iso(now - 30 * D + 1) },
      { id: 'demo-tom', name: 'Tom', email: 'tom@voorbeeld.nl', is_admin: false, active: true, created_at: iso(now - 30 * D + 2) },
    ],
    invites: [],
    trips: [
      { id: 't1', user_id: 'demo-sanne', start_km: 84120, end_km: 84310, lat: 52.0907, lng: 5.1214, created_at: iso(now - 9 * D) },
      { id: 't2', user_id: 'demo-tom', start_km: 84310, end_km: 84355, lat: 52.0841, lng: 5.1129, created_at: iso(now - 6 * D) },
      { id: 't3', user_id: 'demo-jij', start_km: 84355, end_km: 84512, lat: 52.0989, lng: 5.131, created_at: iso(now - 3 * D) },
      { id: 't4', user_id: 'demo-sanne', start_km: 84512, end_km: 84580, lat: 52.0925, lng: 5.118, created_at: iso(now - 5 * H) },
    ],
    fuelings: [
      { id: 'f1', user_id: 'demo-tom', liters: 38.5, price: 74.12, created_at: iso(now - 8 * D) },
      { id: 'f2', user_id: 'demo-jij', liters: 12.1, price: 23.3, created_at: iso(now - 3 * D + H) },
    ],
    reservations: [
      { id: 'r1', user_id: 'demo-tom', start_at: at(1, 9), end_at: at(1, 17), note: 'Naar IKEA', created_at: iso(now - D) },
      { id: 'r2', user_id: 'demo-jij', start_at: at(3, 18), end_at: at(4, 12), note: '', created_at: iso(now - 2 * H) },
      { id: 'r3', user_id: 'demo-sanne', start_at: at(6, 10), end_at: at(6, 14), note: 'Verhuizing zus', created_at: iso(now - H) },
      { id: 'r4', user_id: 'demo-tom', start_at: at(12, 8), end_at: at(14, 20), note: 'Weekendje Ardennen', created_at: iso(now - H) },
    ],
    payments: [],
    tank_readings: [
      { id: 'm1', user_id: 'demo-sanne', liters: 35, created_at: iso(now - 7 * D) },
    ],
  };
}
