/* Listo — a mobile-friendly list app built around The Checklist Manifesto.
 *
 * Front and center: colorful lists you can create and check off fast.
 * Behind the scenes (List settings → Sections & health check, Step-by-step mode, Log, Guide):
 *  - Pause points (sections with a "When?")
 *  - READ-DO ("Step by step") vs DO-CONFIRM ("Check off")
 *  - Killer items ("Must-do") that can't be skipped
 *  - Keep it short (5–9 items), simple wording, test and revise
 */

// Storage key keeps its original name so lists saved under the app's old name carry over.
const STORAGE_KEY = 'pausepoint.v1';
const SESSION_KEY = 'listo.session';

// Cloud sync (Supabase). The anon key is meant to be public: row-level security in the
// database makes sure each signed-in user can only read and write their own data.
const SYNC_CONFIG = {
  url: 'https://avjrpbtclisuzwnirdaq.supabase.co',
  anonKey: 'sb_publishable_7NlOB39UvuyIxhyGfFeg6g_qgX9fIgV',
};
const PRIORITIES = { killer: 'Must-do', important: 'Important', routine: 'Normal' };
const PRIORITY_CYCLE = { routine: 'important', important: 'killer', killer: 'routine' };
const PRIORITY_RANK = { killer: 0, important: 1, routine: 2 };
const LIST_PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const COLORS = ['#3B82F6', '#10B981', '#F97316', '#8B5CF6', '#EC4899', '#EF4444', '#14B8A6', '#EAB308', '#6366F1', '#0EA5E9', '#84CC16', '#64748B'];
const ICONS = ['📋', '✅', '💼', '🏠', '💪', '🛒', '✈️', '💡', '📚', '🧹', '💰', '🎯', '🩺', '🚗', '🍳', '🎉', '🐶', '🌱', '🧳', '🛠️', '🎵', '👶', '🧘', '📅'];

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDateTime = (ts) => ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
const wordCount = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;

/* ---------------- Templates ---------------- */

const it = (text, priority = 'routine') => ({ id: uid(), text, priority, done: false });
const pp = (name, when, items) => ({ id: uid(), name, when, items });

const TEMPLATES = [
  {
    key: 'packing', icon: '🧳', color: '#0EA5E9', name: 'Packing for a trip', blurb: 'Never forget the essentials',
    build: () => ({
      type: 'doconfirm', areaHint: 'Home',
      pausePoints: [pp('Before zipping the bag', 'Bag open on the bed', [
        it('Passport / ID', 'killer'), it('Phone charger', 'important'), it('Medications', 'killer'),
        it('Toiletries'), it('Clothes for each day'), it('Headphones'),
      ])],
    }),
  },
  {
    key: 'leave-house', icon: '🏠', color: '#10B981', name: 'Leaving the house', blurb: 'A quick check at the door',
    build: () => ({
      type: 'doconfirm', areaHint: 'Home',
      pausePoints: [pp('At the door', 'Hand on the doorknob', [
        it('Stove and oven off', 'killer'), it('Keys, wallet, phone'), it('Back door locked', 'important'),
        it('Pets have water'), it('Windows closed if rain is forecast'),
      ])],
    }),
  },
  {
    key: 'weekly-review', icon: '📅', color: '#6366F1', name: 'Weekly review', blurb: 'Reset your week in 15 minutes',
    build: () => ({
      type: 'readdo', areaHint: 'Work',
      pausePoints: [pp('Friday afternoon', 'Last hour of the work week', [
        it('Empty every inbox to zero', 'important'), it('Review calendar: last week and next two weeks', 'killer'),
        it('Update status of each active project'), it('Pick top 3 outcomes for next week', 'killer'),
        it('Follow up on anything waiting on others'), it('Clear desk and close open tabs'),
      ])],
    }),
  },
  {
    key: 'project-kickoff', icon: '🎯', color: '#F97316', name: 'Project kickoff', blurb: 'Make sure the team talks',
    build: () => ({
      type: 'doconfirm', priority: 'high', team: true, areaHint: 'Work',
      pausePoints: [pp('Kickoff meeting', 'Before any work is assigned', [
        it('Everyone knows each other’s name and role', 'important'), it('Decision-maker is named', 'killer'),
        it('Definition of “done” agreed in writing', 'killer'), it('Deadline and budget stated out loud'),
        it('Each person names their biggest risk', 'important'), it('Next check-in date set'),
      ])],
    }),
  },
  {
    key: 'big-decision', icon: '💰', color: '#EAB308', name: 'Big purchase', blurb: 'Think before you buy',
    build: () => ({
      type: 'readdo', areaHint: 'Home',
      pausePoints: [pp('Before committing', 'Before signing or paying', [
        it('Total cost written down, including ongoing costs', 'killer'), it('Compared at least two alternatives'),
        it('Slept on it at least one night', 'important'), it('Return or exit terms understood', 'killer'),
        it('Someone I trust has challenged it'),
      ])],
    }),
  },
  {
    key: 'workout', icon: '💪', color: '#EF4444', name: 'Workout', blurb: 'Before, during, after',
    build: () => ({
      type: 'doconfirm', areaHint: 'Health',
      pausePoints: [
        pp('Before', 'Before leaving for the gym', [it('Water bottle filled', 'important'), it('Shoes and towel'), it('Ate something light')]),
        pp('After', 'Before leaving the gym', [it('Stretch for 5 minutes', 'important'), it('Log the workout'), it('Grab everything from the locker', 'killer')]),
      ],
    }),
  },
  {
    key: 'three-pause', icon: '🩺', color: '#8B5CF6', name: 'High-stakes task', blurb: 'The book’s 3-pause-point method',
    build: () => ({
      type: 'readdo', priority: 'high', team: true,
      pausePoints: [
        pp('Sign In', 'Before starting any work', [
          it('Confirm the goal and scope out loud', 'killer'), it('All required tools and materials are present', 'important'),
          it('Known risks have been identified'), it('Backup plan exists if something fails', 'important'),
        ]),
        pp('Time Out', 'Right before the point of no return', [
          it('Everyone introduces themselves and their role', 'important'), it('Re-confirm the goal, target and plan', 'killer'),
          it('Each person states any concerns', 'killer'), it('Expected duration and critical steps reviewed'),
        ]),
        pp('Sign Out', 'Before anyone walks away', [
          it('Verify the result matches the goal', 'killer'), it('Nothing left behind or left open', 'important'),
          it('Problems noted for follow-up'), it('Hand-off: who owns what next', 'important'),
        ]),
      ],
    }),
  },
];

/* ---------------- State ---------------- */

const ui = {
  view: 'home', area: localStorage.getItem('listo.area') || '', listId: null, editMode: false, newPriority: 'routine', addSection: 0,
  guideTab: 'book', editId: null, draft: null, run: null, arranging: false, homeIndex: 0, showDone: new Set(),
  calSelected: null, calMonth: null, sched: null, backView: 'home',
};
let state = load();
let snapshot = new Map(); // "c:<id>" / "a:<id>" -> JSON of that list/area at last save
let lastRunCount = 0;
if (!state) { state = seed(); state.pristine = true; } // pristine = untouched starter lists
snapshotState();
persist();

function seed() {
  const areas = [
    { id: uid(), name: 'Home', color: '#10B981' },
    { id: uid(), name: 'Work', color: '#3B82F6' },
    { id: uid(), name: 'Health', color: '#EF4444' },
  ];
  const s = { areas, checklists: [], runs: [], deleted: {} };
  ['packing', 'leave-house', 'weekly-review', 'project-kickoff'].forEach((k, i) => {
    const c = fromTemplate(TEMPLATES.find((t) => t.key === k), areas);
    c.position = i;
    s.checklists.push(c);
  });
  return s;
}

function newList({ name, icon = '📋', color, type = 'doconfirm', priority = 'normal', areaId, team = false, pausePoints }) {
  const now = Date.now();
  return {
    id: uid(), name, icon, color: color || COLORS[state ? state.checklists.length % COLORS.length : 0],
    type, priority, areaId, team, notes: '', pausePoints: pausePoints || [pp('Items', '', [])],
    version: 1, createdAt: now, updatedAt: now, feedback: [], position: nextPosition(),
  };
}

function nextPosition() {
  return state ? state.checklists.reduce((m, c) => Math.max(m, c.position ?? 0), -1) + 1 : 0;
}
function sortedLists() {
  return state.checklists.slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.createdAt - b.createdAt);
}

function fromTemplate(tpl, areas = state.areas) {
  const d = tpl.build();
  const area = areas.find((a) => a.name === d.areaHint) || areas[0];
  return newList({
    name: tpl.name, icon: tpl.icon, color: tpl.color, type: d.type, priority: d.priority || 'normal',
    areaId: area ? area.id : null, team: !!d.team, pausePoints: d.pausePoints,
  });
}

function migrate(s) {
  s.areas = s.areas || [];
  s.runs = s.runs || [];
  s.deleted = s.deleted || {};
  // Lists from before manual ordering existed get positions from the old sort (priority, then age).
  s.areas.forEach((a, i) => { if (typeof a.position !== 'number') a.position = i; });
  s.areas.sort((a, b) => a.position - b.position);
  if (s.checklists.some((c) => typeof c.position !== 'number')) {
    s.checklists.slice()
      .sort((a, b) => (LIST_PRIORITY_RANK[a.priority] ?? 1) - (LIST_PRIORITY_RANK[b.priority] ?? 1) || (a.createdAt || 0) - (b.createdAt || 0))
      .forEach((c, i) => { c.position = i; });
  }
  s.checklists.forEach((c, i) => {
    if (!c.color) c.color = COLORS[i % COLORS.length];
    if (!c.icon) c.icon = '📋';
    c.feedback = c.feedback || [];
    c.pausePoints.forEach((p) => p.items.forEach((x) => { if (x.done === undefined) x.done = false; }));
  });
  if (!s.areas.length) s.areas.push({ id: uid(), name: 'General', color: COLORS[0] });
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.checklists)) return migrate(s);
    }
  } catch (e) { console.warn('Could not load saved data', e); }
  return null;
}
function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

function stripMeta(o) { const { modifiedAt, ...rest } = o; return rest; }
function snapshotState() {
  snapshot = new Map();
  state.checklists.forEach((c) => snapshot.set('c:' + c.id, JSON.stringify(stripMeta(c))));
  state.areas.forEach((a) => snapshot.set('a:' + a.id, JSON.stringify(stripMeta(a))));
  lastRunCount = state.runs.length;
}

// Save to this device, stamping whatever changed so sync knows which version is newest.
function save() {
  const now = Date.now();
  const seen = new Set();
  let changed = false;
  [['c:', state.checklists], ['a:', state.areas]].forEach(([prefix, arr]) => {
    arr.forEach((o) => {
      const k = prefix + o.id;
      seen.add(k);
      const json = JSON.stringify(stripMeta(o));
      if (snapshot.get(k) !== json) { o.modifiedAt = now; snapshot.set(k, json); changed = true; }
    });
  });
  for (const k of [...snapshot.keys()]) {
    if (!seen.has(k)) { state.deleted[k.slice(2)] = now; snapshot.delete(k); changed = true; }
  }
  if (state.runs.length !== lastRunCount) { lastRunCount = state.runs.length; changed = true; }
  if (changed) state.pristine = false;
  persist();
  if (changed) scheduleSync();
}

/* ---------------- Cloud sync ---------------- */

const sync = {
  session: (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } })(),
  status: 'idle', error: '', lastSynced: 0, busy: false, again: false, timer: null, pendingEmail: '', authMode: 'signin',
  get enabled() { return !!(SYNC_CONFIG.url && SYNC_CONFIG.anonKey); },
};

async function api(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  const h = { apikey: SYNC_CONFIG.anonKey, 'Content-Type': 'application/json', ...headers };
  if (auth) {
    await ensureFreshToken();
    h.Authorization = `Bearer ${sync.session.access_token}`;
  }
  const res = await fetch(SYNC_CONFIG.url.replace(/\/$/, '') + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
  if (!res.ok) {
    const err = new Error((json && (json.msg || json.message || json.error_description || json.error)) || `Error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

function setSession(tok, email) {
  sync.session = {
    access_token: tok.access_token, refresh_token: tok.refresh_token,
    expires_at: Date.now() + (tok.expires_in || 3600) * 1000,
    email: email || tok.user?.email || sync.session?.email || '', user_id: tok.user?.id || sync.session?.user_id,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(sync.session));
}

function signOutLocal() {
  sync.session = null;
  sync.status = 'idle';
  sync.authMode = 'signin';
  localStorage.removeItem(SESSION_KEY);
  updateCloudButton();
}

async function ensureFreshToken() {
  if (!sync.session) throw new Error('Not signed in');
  if (sync.session.expires_at - 60000 > Date.now()) return;
  try {
    const tok = await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: sync.session.refresh_token } });
    setSession(tok);
  } catch (e) {
    if (e.status === 400 || e.status === 401) { signOutLocal(); toast('Signed out. Sign in again to keep syncing.'); }
    throw e;
  }
}

const cloudData = (s) => ({ areas: s.areas, checklists: s.checklists, runs: s.runs, deleted: s.deleted || {} });

async function fetchRemote() {
  const rows = await api('/rest/v1/listo_data?select=data');
  return rows && rows[0] ? rows[0].data : null;
}

async function pushRemote(data) {
  const body = { data, updated_at: new Date().toISOString() };
  if (sync.session.user_id) body.user_id = sync.session.user_id;
  await api('/rest/v1/listo_data?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body });
}

// Combine two copies: for each list/area keep the most recently changed version,
// respect deletions, and keep every log entry from both.
function mergeStates(local, remote) {
  const deleted = { ...(remote.deleted || {}) };
  Object.entries(local.deleted || {}).forEach(([id, t]) => { if (!deleted[id] || t > deleted[id]) deleted[id] = t; });
  const mt = (o) => o.modifiedAt || o.updatedAt || o.createdAt || 0;
  const mergeArr = (a = [], b = []) => {
    const byId = new Map();
    const order = [];
    [...a, ...b].forEach((o) => {
      const cur = byId.get(o.id);
      if (!cur) order.push(o.id);
      if (!cur || mt(o) > mt(cur)) byId.set(o.id, o);
    });
    return order.map((id) => byId.get(id)).filter((o) => !(deleted[o.id] && deleted[o.id] >= mt(o)));
  };
  const runs = new Map();
  [...(remote.runs || []), ...(local.runs || [])].forEach((r) => runs.set(r.id, r));
  return migrate(JSON.parse(JSON.stringify({
    areas: mergeArr(local.areas, remote.areas),
    checklists: mergeArr(local.checklists, remote.checklists),
    runs: [...runs.values()].sort((x, y) => (x.finishedAt || 0) - (y.finishedAt || 0)),
    deleted,
  })));
}

let pendingRender = false;
function applyState(next) {
  state = next;
  state.pristine = false;
  snapshotState();
  persist();
  if (ui.view === 'list' && !listById(ui.listId)) ui.view = 'home';
  safeRender();
}

// Re-render with synced data, unless that would interrupt typing or an open sheet.
function safeRender() {
  const a = document.activeElement;
  const typing = a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName);
  if (typing || drag.active || drag.pending || areaDrag.active || $sheet.classList.contains('open') || ['edit', 'run'].includes(ui.view)) { pendingRender = true; return; }
  render();
}

function scheduleSync(delay = 1200) {
  if (!sync.enabled || !sync.session) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(() => syncNow(), delay);
}

async function syncNow({ replaceLocal = false } = {}) {
  if (!sync.enabled || !sync.session) return;
  if (sync.busy) { sync.again = true; return; }
  sync.busy = true;
  setSyncStatus('syncing');
  try {
    const remote = await fetchRemote();
    let merged;
    if (!remote) merged = state;
    else if (replaceLocal || state.pristine) merged = migrate(JSON.parse(JSON.stringify(remote)));
    else merged = mergeStates(state, remote);
    const mergedJson = JSON.stringify(cloudData(merged));
    if (!remote || mergedJson !== JSON.stringify(cloudData(migrate(JSON.parse(JSON.stringify(remote)))))) await pushRemote(cloudData(merged));
    if (merged !== state && mergedJson !== JSON.stringify(cloudData(state))) applyState(merged);
    sync.lastSynced = Date.now();
    setSyncStatus('ok');
  } catch (e) {
    console.warn('Sync failed', e);
    setSyncStatus(sync.session ? 'error' : 'idle', navigator.onLine === false ? 'You’re offline' : e.message);
  } finally {
    sync.busy = false;
    if (sync.again) { sync.again = false; scheduleSync(300); }
  }
}

function setSyncStatus(status, error = '') {
  sync.status = status;
  sync.error = error;
  updateCloudButton();
}

function cloudButtonHtml() {
  if (!sync.enabled) return '';
  const s = !sync.session ? 'off' : sync.status;
  const title = { off: 'Sync is off', idle: 'Synced', ok: 'Synced', syncing: 'Syncing…', error: 'Sync problem' }[s];
  return `<button class="round-btn cloud ${s}" data-action="sync-sheet" aria-label="${title}" title="${title}">${s === 'error' ? '!' : s === 'syncing' ? '↻' : '☁︎'}</button>`;
}
function updateCloudButton() {
  document.querySelectorAll('.round-btn.cloud').forEach((b) => { b.outerHTML = cloudButtonHtml(); });
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return fmtDateTime(ts);
}

function openSyncSheet(step) {
  if (sync.session) {
    openSheet(`
      ${sheetHead('Sync')}
      <div class="sync-hero ${sync.status === 'error' ? 'error' : 'ok'}">${sync.status === 'error' ? '!' : '☁︎'}</div>
      <p class="center" style="margin:0"><strong>${esc(sync.session.email)}</strong></p>
      <p class="muted center small">${sync.status === 'error' ? `Couldn’t sync: ${esc(sync.error)}` : sync.lastSynced ? `Synced ${timeAgo(sync.lastSynced)}` : 'Your lists sync automatically.'}</p>
      <div class="sheet-actions">
        <button class="btn" data-action="sync-signout">Sign out</button>
        <button class="btn primary" data-action="sync-now">Sync now</button>
      </div>`);
  } else {
    const signup = sync.authMode === 'signup';
    openSheet(`
      ${sheetHead('Sync')}
      <div class="sync-hero">☁︎</div>
      <h3 class="center">${signup ? 'Create your account' : 'Your lists on every device'}</h3>
      <p class="muted center">${signup ? 'Use the same email and password on each device.' : 'Sign in to keep your lists in sync.'}</p>
      <form data-form="sync-auth">
        <input class="input" id="syncEmail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="Email" value="${esc(sync.pendingEmail)}" />
        <input class="input" id="syncPassword" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="${signup ? 'Password (6+ characters)' : 'Password'}" style="margin-top:8px" />
        <button class="btn primary block" type="submit">${signup ? 'Create account' : 'Sign in'}</button>
      </form>
      <button class="link center" data-action="sync-toggle-mode">${signup ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>`);
  }
}

function askMergeOrReplace() {
  openSheet(`
    <h3 class="center">This device already has lists</h3>
    <p class="muted center">Combine them with the lists in your account, or replace them with your account’s lists?</p>
    <div class="sheet-actions">
      <button class="btn" id="syncReplace">Replace</button>
      <button class="btn primary" id="syncMerge">Combine</button>
    </div>`);
  const done = async (replaceLocal) => {
    closeSheet();
    await syncNow({ replaceLocal });
    toast(sync.status === 'ok' ? 'Synced ✓' : 'Couldn’t sync. Try again from the ☁︎ button.');
  };
  document.getElementById('syncReplace').onclick = () => done(true);
  document.getElementById('syncMerge').onclick = () => done(false);
}

const areaById = (id) => state.areas.find((a) => a.id === id);
const listById = (id) => state.checklists.find((c) => c.id === id);
const runsFor = (id) => state.runs.filter((r) => r.checklistId === id);
const itemsOf = (c) => c.pausePoints.flatMap((p) => p.items.filter((i) => i.text.trim()));
function findItem(c, id) {
  for (const p of c.pausePoints) {
    const idx = p.items.findIndex((i) => i.id === id);
    if (idx > -1) return { p, idx, item: p.items[idx] };
  }
  return null;
}

/* ---------------- Checklist health (the book's rules as a linter) ---------------- */

function assess(cl) {
  const notes = [];
  let score = 100;
  const add = (level, text, cost) => { notes.push({ level, text }); score -= cost; };

  if (!cl.name.trim()) add('bad', 'Give the list a clear name.', 10);
  if (!cl.pausePoints.length) add('bad', 'Add at least one section (pause point).', 40);

  let all = [];
  cl.pausePoints.forEach((p) => {
    const items = p.items.filter((i) => i.text.trim());
    all = all.concat(items);
    const label = `“${p.name || 'Unnamed section'}”`;
    if (!p.when || !p.when.trim()) add('warn', `${label}: say exactly when to use it (e.g. “before leaving the room”).`, 8);
    if (items.length === 0) add('bad', `${label} has no items.`, 15);
    else if (items.length > 9) add('warn', `${label} has ${items.length} items. Aim for 5–9.`, 10);
    if (items.length && !items.some((i) => i.priority === 'killer')) add('warn', `${label}: mark the must-do items, the steps most dangerous to miss.`, 8);
    if (items.length >= 3 && items.every((i) => i.priority === 'killer')) add('warn', `${label}: every item is must-do. If everything is critical, nothing is.`, 6);
    items.filter((i) => wordCount(i.text) > 12).forEach((i) => add('warn', `Wordy: “${i.text.slice(0, 40)}…” Keep it short and exact.`, 3));
  });

  if (cl.team) {
    const comm = /(introduc|confirm|out loud|discuss|concern|agree|brief|talk|ask|role|hand-?off|speak|state)/i;
    if (all.length && !all.some((i) => comm.test(i.text))) add('warn', 'Team list with no communication check. Add an item that makes people talk.', 8);
  }
  if (!runsFor(cl.id).length) add('info', 'Not tested yet. Use it for real, then log it.', 5);
  const open = (cl.feedback || []).filter((f) => !f.resolved).length;
  if (open) add('warn', `${open} note${open > 1 ? 's' : ''} from past runs not yet addressed.`, 4 * open);

  if (!notes.length) notes.push({ level: 'good', text: 'Short, precise, tested. Great checklist.' });
  return { score: Math.max(0, Math.min(100, score)), notes };
}
const healthClass = (s) => (s >= 80 ? 'good' : s >= 55 ? 'mid' : 'bad');

/* ---------------- Nav ---------------- */

const $main = document.getElementById('main');
const $nav = document.getElementById('nav');
const $sheet = document.getElementById('sheet');

const SVG = {
  lists: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
  log: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  calendar: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18"/><path d="M8 2.5v4"/><path d="M16 2.5v4"/><circle cx="8" cy="14" r=".6"/><circle cx="12" cy="14" r=".6"/><circle cx="16" cy="14" r=".6"/></svg>',
  guide: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 8h5"/></svg>',
};

function renderNav() {
  const active = ['list', 'edit', 'run'].includes(ui.view) ? ui.backView : ui.view;
  $nav.innerHTML = `
    <div class="nav-brand"><span class="logo">✓</span><span>Listo</span></div>
    ${[['home', 'Lists', SVG.lists], ['calendar', 'Calendar', SVG.calendar], ['log', 'Log', SVG.log], ['guide', 'Guide', SVG.guide]].map(([v, l, icon]) => `
      <button class="nav-btn ${active === v ? 'active' : ''}" data-action="nav" data-view="${v}">${icon}<span>${l}</span></button>`).join('')}`;
}

/* ---------------- Home ---------------- */

function renderHome() {
  // There's no "All": one area is always selected. Lists whose area no longer exists show under the first area.
  if (!areaById(ui.area)) ui.area = state.areas[0]?.id;
  const firstArea = state.areas[0]?.id;
  const lists = sortedLists().filter((c) => c.areaId === ui.area || (ui.area === firstArea && !areaById(c.areaId)));
  if (!lists.length) ui.arranging = false;
  const now = new Date();
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });
  const monthDay = now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });

  $main.innerHTML = `
    <div class="screen home-screen ${ui.arranging ? 'arranging' : ''}">
      <header class="home-head">
        <div class="home-date"><span class="home-md">${esc(monthDay)}</span><h1>${esc(weekday)}</h1></div>
        <div class="head-actions">${headActionsHtml()}</div>
      </header>
      ${todayStripHtml()}
      <nav class="filters" aria-label="Areas">
        ${state.areas.map((a) => `<button class="${ui.area === a.id ? 'active' : ''}" style="--c:${esc(a.color)}" data-action="area" data-id="${a.id}">${esc(a.name)}</button>`).join('')}
        <button class="filter-add" data-action="manage-areas" aria-label="Add or edit areas">＋</button>
      </nav>
      ${ui.arranging ? `
        <div class="tiles">${lists.map(tileHtml).join('')}</div>` : `
        <div class="carousel" id="carousel">
          ${lists.map(cardHtml).join('')}
          <button class="list-card add-card" data-action="new-list-sheet"><span class="add-plus">＋</span><span>New list</span></button>
        </div>
        <div class="pager" id="pager">${[...lists, null].map((_, i) => `<i class="${i === ui.homeIndex ? 'on' : ''}"></i>`).join('')}</div>`}
    </div>`;
  if (!ui.arranging) setupCarousel(lists.length + 1);
}

// One big card per list: the title opens the list, each row checks an item off in place.
function cardHtml(c) {
  const all = itemsOf(c);
  const showDone = ui.showDone.has(c.id);
  const items = showDone ? all : all.filter((i) => !i.done);
  return `
    <div class="list-card" style="--c:${esc(c.color)}" data-id="${c.id}">
      <button class="card-title" data-action="open" data-id="${c.id}">${esc(c.name)}</button>
      <div class="card-rows">
        ${items.map((i) => `
          <button class="card-row ${i.done ? 'done' : ''}" data-action="card-toggle" data-id="${i.id}">
            <span class="card-row-text">${esc(i.text)}</span>
            ${i.priority === 'killer' ? '<span class="card-flag">Must-do</span>' : i.priority === 'important' ? '<span class="card-flag">Important</span>' : ''}
            <span class="card-check">✓</span>
          </button>`).join('')}
        ${items.length ? '' : `<p class="card-empty">${all.length ? 'All done 🎉' : 'No items yet'}</p>`}
      </div>
      <div class="card-foot">
        <button class="card-add" data-action="card-add" data-id="${c.id}">＋ Add item</button>
        ${cardDoneToggleHtml(c)}
      </div>
    </div>`;
}

function cardDoneToggleHtml(c) {
  const n = itemsOf(c).filter((i) => i.done).length;
  if (!n) return '';
  return `<button class="card-done-toggle" data-action="toggle-show-done" data-id="${c.id}">${ui.showDone.has(c.id) ? 'Hide done' : `✓ ${n} done`}</button>`;
}

// Re-draw one card in place (keeps the carousel where it is).
function refreshCard(id) {
  const old = document.querySelector(`.list-card[data-id="${id}"]`);
  const c = listById(id);
  if (!old || !c) return render();
  const scroll = old.querySelector('.card-rows').scrollTop;
  old.outerHTML = cardHtml(c);
  const fresh = document.querySelector(`.list-card[data-id="${id}"]`);
  fresh.querySelector('.card-rows').scrollTop = scroll;
}

// Center the remembered card (the first one on a fresh open) and keep the dots in step while swiping.
function setupCarousel(count) {
  const car = document.getElementById('carousel');
  if (!car) return;
  if (ui.homeIndex >= count) ui.homeIndex = 0;
  const center = (i) => {
    const el = car.children[i];
    return el ? el.offsetLeft - (car.clientWidth - el.offsetWidth) / 2 : 0;
  };
  car.scrollLeft = center(ui.homeIndex);
  const dots = document.getElementById('pager').children;
  car.addEventListener('scroll', () => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < car.children.length; i++) {
      const d = Math.abs(center(i) - car.scrollLeft);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    if (best !== ui.homeIndex) {
      ui.homeIndex = best;
      [...dots].forEach((dot, i) => dot.classList.toggle('on', i === best));
    }
  }, { passive: true });
}

function openNewListSheet() {
  openSheet(`
    ${sheetHead('New list')}
    <form data-form="new-list" class="new-list-form">
      <input class="input" id="newListName" type="text" placeholder="List name" autocomplete="off" enterkeyhint="go" />
      <button class="btn primary" type="submit">Create</button>
    </form>
    <label class="label">Or start from a template</label>
    <div class="template-grid">
      ${TEMPLATES.map((t) => `
        <button class="template-card" style="--c:${t.color}" data-action="use-template" data-key="${t.key}">
          <span class="tile-icon">${t.icon}</span>
          <strong>${esc(t.name)}</strong>
          <span>${esc(t.blurb)}</span>
        </button>`).join('')}
    </div>`);
  document.getElementById('newListName').focus();
}

function headActionsHtml() {
  return ui.arranging
    ? '<button class="done-pill" data-action="arrange-done">Done</button>'
    : `${cloudButtonHtml()}<button class="round-btn" data-action="menu" aria-label="More">•••</button>`;
}

function tileHtml(c) {
  const items = itemsOf(c);
  const done = items.filter((i) => i.done).length;
  const left = items.length - done;
  const mustLeft = items.filter((i) => i.priority === 'killer' && !i.done).length;
  const pct = items.length ? (done / items.length) * 100 : 0;
  const sub = !items.length ? 'Empty' : left === 0 ? 'All done ✓' : mustLeft ? `${mustLeft} must-do left` : `${done} of ${items.length}`;
  return `
    <div class="tile" role="button" tabindex="0" style="--c:${esc(c.color)}" data-action="open" data-id="${c.id}">
      <button class="tile-x" data-action="tile-remove" data-id="${c.id}" aria-label="Remove ${esc(c.name)}">✕</button>
      <div class="tile-top">
        <span class="tile-icon">${esc(c.icon)}</span>
        ${c.priority === 'high' ? '<span class="tile-star" title="High priority">★</span>' : ''}
        <span class="tile-count">${items.length ? left : ''}</span>
      </div>
      <div class="tile-name">${esc(c.name)}</div>
      <div class="tile-bar"><div style="width:${pct}%"></div></div>
      <div class="tile-sub">${sub}</div>
    </div>`;
}

/* ---------------- List detail ---------------- */

function renderList() {
  const c = listById(ui.listId);
  if (!c) { ui.view = 'home'; return renderHome(); }
  const items = itemsOf(c);
  const done = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && done === items.length;
  const multi = c.pausePoints.length > 1;
  if (ui.addSection >= c.pausePoints.length) ui.addSection = 0;

  $main.innerHTML = `
    <div class="screen list-screen" style="--c:${esc(c.color)}">
      <div class="hero">
        <div class="hero-bar">
          <button class="hero-btn" data-action="nav" data-view="${ui.backView}">‹ ${ui.backView === 'calendar' ? 'Calendar' : 'Lists'}</button>
          <div class="hero-actions">
            ${c.type === 'readdo' && items.length ? `<button class="hero-btn" data-action="run" data-id="${c.id}">▶ Step</button>` : ''}
            <button class="hero-btn" data-action="toggle-edit">${ui.editMode ? 'Done' : 'Edit'}</button>
            <button class="hero-btn" data-action="list-settings" aria-label="List settings">⚙︎</button>
          </div>
        </div>
        <div class="hero-title"><span class="hero-icon">${esc(c.icon)}</span><h1>${esc(c.name)}</h1></div>
        ${c.schedule ? `<button class="hero-sched" data-action="schedule-list" data-id="${c.id}">📅 ${esc(describeSchedule(c.schedule))}</button>` : ''}
        <div class="hero-progress">
          <div class="bar"><div style="width:${items.length ? (done / items.length) * 100 : 0}%"></div></div>
          <span>${done}/${items.length}</span>
        </div>
      </div>

      ${allDone ? `
        <div class="celebrate">
          <span class="celebrate-emoji">🎉</span>
          <div><strong>All done!</strong><span>Log it and reset for next time.</span></div>
          <button class="btn primary" data-action="log-reset">Log & reset</button>
        </div>` : ''}

      <div class="sections">
        ${c.pausePoints.map((p) => sectionHtml(p, multi)).join('')}
        ${!items.length ? `<div class="empty small"><div class="empty-icon">${esc(c.icon)}</div><p>Add your first item below</p></div>` : ''}
      </div>

      ${done ? `
        <div class="list-foot">
          <button class="link" data-action="toggle-show-done" data-id="${c.id}">${ui.showDone.has(c.id) ? 'Hide checked' : `Show checked (${done})`}</button>
          ${allDone ? '' : '<button class="link" data-action="uncheck-all">Uncheck all</button>'}
          <button class="link" data-action="clear-done">Remove checked</button>
        </div>` : ''}

      <form class="add-bar" data-form="add-item">
        ${multi ? `<select id="addSection" aria-label="Section">${c.pausePoints.map((p, i) => `<option value="${i}" ${i === ui.addSection ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
        <button type="button" class="flag-btn p-${ui.newPriority}" data-action="cycle-new" title="Priority: ${PRIORITIES[ui.newPriority]}">⚑</button>
        <input id="newItem" type="text" placeholder="${ui.newPriority === 'routine' ? 'Add item' : `Add ${PRIORITIES[ui.newPriority].toLowerCase()} item`}" autocomplete="off" enterkeyhint="enter" />
        <button type="submit" class="add-btn" aria-label="Add">＋</button>
      </form>
    </div>`;
}

function sectionHtml(p, multi) {
  const showDone = ui.editMode || ui.showDone.has(ui.listId);
  const items = p.items.filter((i) => (i.text.trim() || ui.editMode) && (showDone || !i.done));
  return `
    <section class="section">
      ${multi ? `<div class="section-head"><h3>${esc(p.name)}</h3>${p.when ? `<span>${esc(p.when)}</span>` : ''}</div>` : ''}
      ${items.length ? `<ul class="todos">${items.map((i) => (ui.editMode ? editRowHtml(i) : rowHtml(i))).join('')}</ul>` : ''}
    </section>`;
}

function rowHtml(i) {
  return `
    <li class="todo p-${i.priority} ${i.done ? 'done' : ''}" data-action="toggle-item" data-id="${i.id}">
      <span class="check"></span>
      <span class="todo-text">${esc(i.text)}${i.due || i.pomos ? `<small class="todo-sub">${dueChipHtml(i)}${i.pomos ? `<span class="pomo-count">◷ ${i.pomos}</span>` : ''}</small>` : ''}</span>
      ${i.priority !== 'routine' ? `<span class="tag p-${i.priority}">${PRIORITIES[i.priority]}</span>` : ''}
      ${i.done ? '' : `<button class="row-timer" data-action="focus-item" data-id="${i.id}" aria-label="Focus timer">${ICON.stopwatch}</button>`}
    </li>`;
}

function editRowHtml(i) {
  return `
    <li class="todo editing p-${i.priority}">
      <button class="flag-btn p-${i.priority}" data-action="li-prio" data-id="${i.id}" title="Priority: ${PRIORITIES[i.priority]}">⚑</button>
      <input type="text" class="todo-input" data-edit-item="${i.id}" value="${esc(i.text)}" />
      <button class="mini ${i.due ? 'has-date' : ''}" data-action="schedule-item" data-id="${i.id}" aria-label="Due date">📅</button>
      <button class="mini" data-action="li-up" data-id="${i.id}" aria-label="Move up">↑</button>
      <button class="mini" data-action="li-down" data-id="${i.id}" aria-label="Move down">↓</button>
      <button class="mini danger" data-action="li-del" data-id="${i.id}" aria-label="Delete">✕</button>
    </li>`;
}

function addItemFromBar() {
  const input = document.getElementById('newItem');
  const text = input.value.trim();
  if (!text) return input.focus();
  const c = listById(ui.listId);
  if (!c.pausePoints.length) c.pausePoints.push(pp('Items', '', []));
  c.pausePoints[Math.min(ui.addSection, c.pausePoints.length - 1)].items.push(it(text, ui.newPriority));
  c.updatedAt = Date.now();
  ui.newPriority = 'routine';
  save();
  render();
  document.getElementById('newItem')?.focus();
}

/* ---------------- Advanced editor (sections & health check) ---------------- */

function renderEditor() {
  const d = ui.draft;
  $main.innerHTML = `
    <div class="screen">
      <header class="screen-head">
        <div><div class="eyebrow">${esc(d.icon)} ${esc(d.name)}</div><h1>Sections</h1></div>
      </header>
      <p class="muted">Split a list into sections, one for each moment you stop and check (the book calls these pause points). Keep each to 5–9 items.</p>

      <div class="card health-card" id="healthPanel"></div>

      ${d.pausePoints.map((p, pi) => ppHtml(p, pi, d.pausePoints.length)).join('')}
      <button class="btn block" data-action="add-pp">＋ Add section</button>

      <div class="card">
        <label class="label">Used by</label>
        <div class="seg">
          <button class="${!d.team ? 'sel' : ''}" data-action="draft-team" data-v="false">Just me</button>
          <button class="${d.team ? 'sel' : ''}" data-action="draft-team" data-v="true">A team</button>
        </div>
        <label class="label">Notes</label>
        <textarea data-bind="notes" placeholder="Why this list exists, what went wrong before…">${esc(d.notes)}</textarea>
      </div>

      ${feedbackPanelHtml(d)}

      <div class="sticky-actions">
        <button class="btn" data-action="cancel-edit">Cancel</button>
        <button class="btn primary" data-action="save-edit">Save</button>
      </div>
    </div>`;
  renderHealth();
}

function ppHtml(p, pi, total) {
  const n = p.items.filter((i) => i.text.trim()).length;
  return `
    <div class="card pp">
      <div class="pp-head">
        <input type="text" class="pp-name" data-pp="${pi}" data-field="name" value="${esc(p.name)}" placeholder="Section name" />
        <span class="pp-count ${n > 9 ? 'warn' : ''}" id="ppcount-${pi}">${n}/9</span>
        <button class="mini" data-action="pp-up" data-pp="${pi}" ${pi === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
        <button class="mini" data-action="pp-down" data-pp="${pi}" ${pi === total - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
        <button class="mini danger" data-action="pp-del" data-pp="${pi}" aria-label="Delete section">✕</button>
      </div>
      <input type="text" class="pp-when" data-pp="${pi}" data-field="when" value="${esc(p.when)}" placeholder="When? e.g. Before leaving the house" />
      <ul class="edit-items">
        ${p.items.map((i, ii) => `
          <li class="edit-item p-${i.priority}" id="row-${pi}-${ii}">
            <input type="text" data-pp="${pi}" data-item="${ii}" data-field="text" value="${esc(i.text)}" placeholder="Short, exact step" />
            <select data-pp="${pi}" data-item="${ii}" data-field="priority">
              ${Object.entries(PRIORITIES).map(([k, v]) => `<option value="${k}" ${k === i.priority ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
            <button class="mini danger" data-action="item-del" data-pp="${pi}" data-item="${ii}" aria-label="Delete">✕</button>
          </li>`).join('')}
      </ul>
      <div class="pp-foot">
        <button class="link" data-action="add-item" data-pp="${pi}">＋ Add item</button>
        <button class="link" data-action="sort-items" data-pp="${pi}">Must-do first</button>
      </div>
    </div>`;
}

function feedbackPanelHtml(d) {
  const fb = (d.feedback || []).slice().reverse();
  if (!fb.length) return '';
  return `
    <div class="card">
      <h3>Notes from past runs</h3>
      ${fb.map((f) => `
        <div class="feedback-item ${f.resolved ? 'resolved' : ''}">
          <div class="fb-meta">${fmtDateTime(f.at)}${f.resolved ? ' · addressed' : ''}</div>
          ${esc(f.text)}
          ${f.resolved ? '' : `<div><button class="link" data-action="resolve-fb" data-id="${f.id}">Mark addressed</button></div>`}
        </div>`).join('')}
    </div>`;
}

function renderHealth() {
  const el = document.getElementById('healthPanel');
  if (!el) return;
  const { score, notes } = assess(ui.draft);
  el.innerHTML = `
    <div class="health-top">
      <div class="score-ring ${healthClass(score)}" style="--p:${score}"><span>${score}</span></div>
      <div><h3>Checklist health</h3><span class="muted small">Based on the book’s rules</span></div>
    </div>
    <ul class="health-list">${notes.map((n) => `<li class="${n.level}">${esc(n.text)}</li>`).join('')}</ul>`;
  ui.draft.pausePoints.forEach((p, pi) => {
    const c = document.getElementById(`ppcount-${pi}`);
    if (c) {
      const n = p.items.filter((i) => i.text.trim()).length;
      c.textContent = `${n}/9`;
      c.classList.toggle('warn', n > 9);
    }
  });
}

/* ---------------- Step-by-step run (READ-DO) ---------------- */

function startRun(id) {
  const cl = listById(id);
  if (!cl) return;
  const pausePoints = cl.pausePoints
    .map((p) => ({ ...p, items: p.items.filter((i) => i.text.trim()) }))
    .filter((p) => p.items.length);
  if (!pausePoints.length) return toast('Add some items first.');
  ui.run = {
    id: uid(), checklistId: cl.id, name: cl.name, icon: cl.icon, color: cl.color, type: cl.type, version: cl.version,
    pausePoints, ppIndex: 0, itemIndex: 0, results: {}, skipReasons: {}, startedAt: Date.now(), stage: 'running',
  };
  ui.view = 'run';
  render();
}

function renderRun() {
  const r = ui.run;
  if (r.stage === 'finished') return renderRunFinish();
  const p = r.pausePoints[r.ppIndex];
  const total = r.pausePoints.reduce((n, x) => n + x.items.length, 0);
  const handled = Object.keys(r.results).length;
  const item = p.items[r.itemIndex];

  $main.innerHTML = `
    <div class="screen run" style="--c:${esc(r.color)}">
      <div class="run-top">
        <button class="link" data-action="run-abort">✕ Stop</button>
        <span class="muted small">${esc(r.icon)} ${esc(r.name)}</span>
        <span class="muted small">${handled}/${total}</span>
      </div>
      <div class="run-progress"><div style="width:${(handled / total) * 100}%"></div></div>
      ${r.pausePoints.length > 1 || p.when ? `
        <div class="run-section">
          <strong>${esc(p.name)}</strong>${p.when ? `<span>${esc(p.when)}</span>` : ''}
        </div>` : ''}
      ${item ? `
        <div class="step-card ${item.priority === 'killer' ? 'must' : ''}">
          <div class="step-num">${r.itemIndex + 1} of ${p.items.length}${item.priority !== 'routine' ? ` · <span class="tag p-${item.priority}">${PRIORITIES[item.priority]}</span>` : ''}</div>
          <div class="step-text">${esc(item.text)}</div>
          <div class="step-actions">
            ${item.priority === 'killer' ? '' : '<button class="btn big" data-action="rd-skip">Skip</button>'}
            <button class="btn primary big" data-action="rd-done">✓ Done</button>
          </div>
          ${item.priority === 'killer' ? '<p class="muted small">Must-do: this can’t be skipped.</p>' : ''}
        </div>
        ${r.itemIndex > 0 ? '<button class="link center" data-action="rd-back">← Back</button>' : ''}
      ` : `
        <div class="step-card">
          <div class="step-text">✓ ${esc(p.name)} complete</div>
          <div class="step-actions"><button class="btn primary big" data-action="pp-next">${r.ppIndex < r.pausePoints.length - 1 ? 'Next section →' : 'Finish'}</button></div>
        </div>`}
    </div>`;
}

function renderRunFinish() {
  const r = ui.run;
  const all = r.pausePoints.flatMap((p) => p.items);
  const done = all.filter((i) => r.results[i.id] === 'done').length;
  const skipped = all.filter((i) => r.results[i.id] === 'skipped');
  $main.innerHTML = `
    <div class="screen run" style="--c:${esc(r.color)}">
      <div class="finish-hero">
        <div class="finish-emoji">${r.aborted ? '✋' : '🎉'}</div>
        <h1>${r.aborted ? 'Stopped' : 'Complete!'}</h1>
        <p class="muted">${done} of ${all.length} done${skipped.length ? ` · ${skipped.length} skipped` : ''}</p>
      </div>
      <div class="card">
        <label class="label">Anything to improve next time?</label>
        <textarea id="runFeedback" placeholder="Optional"></textarea>
        <button class="btn primary block" data-action="run-save">Save</button>
      </div>
    </div>`;
}

function finishRun(aborted) {
  ui.run.stage = 'finished';
  ui.run.aborted = aborted;
  ui.run.finishedAt = Date.now();
  render();
}

function recordRun({ checklistId, name, version, startedAt, finishedAt, aborted, total, done, skipped, feedback }) {
  state.runs.push({ id: uid(), checklistId, name, version, startedAt, finishedAt, aborted, total, done, skipped, feedback });
  const cl = listById(checklistId);
  if (cl && feedback) cl.feedback.push({ id: uid(), text: feedback, at: Date.now(), version, resolved: false });
  save();
}

function saveRun() {
  const r = ui.run;
  const feedback = (document.getElementById('runFeedback')?.value || '').trim();
  const all = r.pausePoints.flatMap((p) => p.items);
  recordRun({
    checklistId: r.checklistId, name: r.name, version: r.version, startedAt: r.startedAt, finishedAt: r.finishedAt,
    aborted: !!r.aborted, total: all.length,
    done: all.filter((i) => r.results[i.id] === 'done').length,
    skipped: all.filter((i) => r.results[i.id] === 'skipped').map((i) => ({ text: i.text, reason: r.skipReasons[i.id] || '' })),
    feedback,
  });
  ui.run = null;
  ui.view = listById(ui.listId) ? 'list' : 'home';
  toast('Logged ✓');
  render();
}

/* ---------------- Log ---------------- */

function renderLog() {
  const runs = state.runs.slice().sort((a, b) => b.finishedAt - a.finishedAt);
  const completed = runs.filter((r) => !r.aborted).length;
  const openFb = state.checklists.reduce((n, c) => n + c.feedback.filter((f) => !f.resolved).length, 0);
  $main.innerHTML = `
    <div class="screen">
      <header class="screen-head"><div><div class="eyebrow">History</div><h1>Log</h1></div></header>
      <div class="stat-row">
        <div class="stat" style="--c:#3B82F6"><div class="v">${runs.length}</div><div class="l">Runs</div></div>
        <div class="stat" style="--c:#10B981"><div class="v">${completed}</div><div class="l">Completed</div></div>
        <div class="stat" style="--c:#F97316"><div class="v">${openFb}</div><div class="l">Notes to review</div></div>
      </div>
      ${skipInsightsHtml(runs)}
      ${runs.length ? `<div class="log-list">${runs.map((r) => {
        const c = listById(r.checklistId);
        return `
          <div class="log-item" style="--c:${esc(c ? c.color : '#94A3B8')}">
            <span class="log-icon">${esc(c ? c.icon : '📋')}</span>
            <div class="log-main">
              <strong>${esc(r.name)}</strong>
              <span>${fmtDateTime(r.finishedAt)} · ${r.done}/${r.total}${r.aborted ? ' · stopped' : ''}${r.skipped.length ? ` · ${r.skipped.length} skipped` : ''}</span>
              ${r.feedback ? `<em>“${esc(r.feedback)}”</em>` : ''}
            </div>
          </div>`;
      }).join('')}</div>` : `
        <div class="empty"><div class="empty-icon">🕘</div><p>Nothing logged yet.<br>Finish a list and tap <strong>Log & reset</strong>.</p></div>`}
    </div>`;
}

function skipInsightsHtml(runs) {
  const counts = {};
  runs.forEach((r) => r.skipped.forEach((s) => {
    const key = `${r.name}: ${s.text}`;
    counts[key] = (counts[key] || 0) + 1;
  }));
  const top = Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!top.length) return '';
  return `
    <div class="card">
      <h3>Often skipped</h3>
      <p class="muted small">Not needed? Cut it. Unclear? Reword it.</p>
      <ul class="plain">${top.map(([k, n]) => `<li>${esc(k)} <strong>×${n}</strong></li>`).join('')}</ul>
    </div>`;
}

/* ---------------- Guide ---------------- */

const PRINCIPLES = [
  {
    title: 'Errors of ineptitude, not ignorance',
    short: 'We usually fail because we don’t apply what we already know.',
    idea: 'Gawande separates two kinds of failure: ignorance (we don’t know enough yet) and ineptitude (we know, but we don’t apply that knowledge correctly every time). In modern work, the second kind is now the bigger problem. Even experts skip simple steps when they’re tired, rushed or interrupted.',
    example: 'In an intensive care unit at Johns Hopkins, a simple five-step checklist for inserting central lines (wash hands, clean the skin, use a sterile drape, and so on) brought the line infection rate from about 11% to nearly zero. The doctors already knew every step. The checklist just made sure all the steps got done every time.',
    app: 'Only add what you already know but might forget under pressure.',
  },
  {
    title: 'Use clear pause points',
    short: 'A checklist is used at a specific moment.',
    idea: 'A good checklist names exactly when to stop and run it: before you start, right before the point of no return, or before you walk away.',
    example: 'The WHO Safe Surgery Checklist has three pause points: Sign In, Time Out and Sign Out. In eight hospitals around the world, major complications fell by about a third and deaths by almost half.',
    app: 'List settings ⚙︎ → Sections & health check lets you split a list into sections, each with a “When?”.',
  },
  {
    title: 'READ-DO vs DO-CONFIRM',
    short: 'Two ways to use a checklist.',
    idea: 'READ-DO: read a step, then do it, one at a time. DO-CONFIRM: do the work from memory, then stop and confirm nothing was missed. DO-CONFIRM is quicker; READ-DO is safer for rare or unfamiliar tasks.',
    example: 'Pilots use DO-CONFIRM for routine checks and READ-DO for emergency procedures nobody can be expected to remember.',
    app: 'In List settings ⚙︎, choose “Check off” (DO-CONFIRM) or “Step by step” (READ-DO). Step-by-step lists get a ▶ Step button.',
  },
  {
    title: 'Keep it short: 5 to 9 items',
    short: 'If it takes more than a minute or so, people stop using it.',
    idea: 'Long checklists get skipped. A good one fits on a page and takes about 60 to 90 seconds. It’s a reminder of the critical steps, not a manual.',
    example: 'Boeing’s checklist designers deliberately leave out steps that pilots reliably do without a reminder.',
    app: 'The health check warns when a section goes past 9 items.',
  },
  {
    title: 'Focus on the killer items',
    short: 'Prioritize the steps that are dangerous to skip.',
    idea: '“Killer items” are steps that are easy to overlook and dangerous to miss. They deserve a place on the list; most other things don’t.',
    example: 'When US Airways Flight 1549 lost both engines in 2009, the crew worked through a short engine-failure checklist while the captain flew the plane, and they landed safely on the Hudson River.',
    app: 'Tap the ⚑ flag to mark items Important or Must-do (the book’s killer items). Must-do items can’t be skipped in step-by-step mode.',
  },
  {
    title: 'Simple, exact wording',
    short: 'Short phrases in the everyday language of the work.',
    idea: 'Vague items like “check everything is OK” get interpreted differently by different people. Keep each item short, precise and quick to read.',
    example: 'Aviation checklists use terse, standard phrasing (“Fuel pumps — ON”) so they can be read under stress.',
    app: 'The health check flags items longer than 12 words.',
  },
  {
    title: 'Make people talk',
    short: 'In complex work, a checklist makes sure people communicate.',
    idea: 'Some problems are too complex for one person. Then the checklist’s job is to make the right people talk at the right time: introductions, the plan out loud, concerns voiced.',
    example: 'In the surgical checklist, team members introduce themselves by name and role, and people who speak at the start are more likely to speak up later if something looks wrong.',
    app: 'Set “Used by: A team” in Sections & health check, or try the Project kickoff template.',
  },
  {
    title: 'Test it and keep revising',
    short: 'No checklist is right the first time.',
    idea: 'Use it in real situations, see where it slows you down or misses something, and fix it. Then repeat.',
    example: 'The WHO surgical checklist went through several drafts and real-world trials before it worked well.',
    app: 'When a list is all done, tap Log & reset and jot what to improve. The Log tab shows what keeps getting skipped.',
  },
  {
    title: 'It supports judgment, it doesn’t replace it',
    short: 'Handle the simple things so your attention is free for the hard ones.',
    idea: 'A checklist isn’t a rigid script. It takes care of the easy-to-forget steps so you can think about what actually needs thinking. Using one takes discipline and humility, not a lack of skill.',
    example: 'Some investors who adopted checklists found they stopped skipping basic checks when excitement or fear took over.',
    app: 'In step-by-step mode, ✕ Stop is always available, and stopping gets logged.',
  },
];

const HOW_TO_STEPS = [
  ['Create a list', 'Swipe to the last card and tap ＋ New list, then type a name or pick a template.'],
  ['Add items', 'Tap ⚑ before adding to mark an item Important or Must-do.'],
  ['Keep it short', '5–9 items. Only what matters and is easy to forget.'],
  ['Check items off', 'Tap an item to check it. Step-by-step lists get a ▶ Step button.'],
  ['Log & reset', 'When everything’s done, log it and note anything to improve.'],
  ['Focus', 'Tap the faint stopwatch on a task to start a Pomodoro timer: spin the dial (25 min by default), then take a 5-minute break.'],
  ['Plan it', 'In a list, tap Edit then 📅 to give an item a due date, or use ⚙︎ → Put on calendar for the whole list. Both can repeat.'],
  ['Revise', 'Use your notes to tweak the list. Good checklists evolve.'],
  ['Organize', 'Swipe between your list cards. Use the area filter and colors to separate lists. Press and hold a card to rearrange or remove lists.'],
];

function renderGuide() {
  const tabs = [['book', 'The book'], ['principles', 'Principles'], ['howto', 'How to use']];
  const tab = ui.guideTab;
  let body = '';
  if (tab === 'book') {
    body = `
      <div class="card book-card">
        <div class="book-cover">✓</div>
        <div>
          <h3>The Checklist Manifesto</h3>
          <p class="muted small">Atul Gawande · 2009</p>
        </div>
      </div>
      <div class="card">
        <p class="pull">Under pressure, even experts skip simple steps. A short checklist at the right moment catches those mistakes, so you can focus on what needs real thought.</p>
      </div>
      <div class="card prose">
        <p>Modern work in medicine, aviation, construction, finance and everyday life is too complex for anyone to handle reliably from memory. Gawande argues our biggest problem is often not a lack of knowledge but failing to apply what we already know, correctly and consistently.</p>
        <p>His answer is a well-designed checklist: not a long manual, but a short list of the critical, easy-to-miss steps, used at defined moments. He shows how checklists reduced infections in intensive care units, cut surgical deaths, keep airliners safe and help skyscrapers go up.</p>
        <p>Using one doesn’t mean you lack skill. It takes discipline and humility, and it frees your attention for the parts of the work that need judgment.</p>
      </div>
      <div class="card prose">
        <h3>About the author</h3>
        <p>Atul Gawande is a surgeon, Harvard professor and longtime writer for <em>The New Yorker</em>. He led the World Health Organization project that created the Safe Surgery Checklist and founded Ariadne Labs. His other books are <em>Complications</em>, <em>Better</em> and <em>Being Mortal</em>.</p>
      </div>
      <button class="btn primary block" data-action="guide-tab" data-tab="principles">Next: Principles →</button>`;
  } else if (tab === 'principles') {
    body = `
      <div class="principle-list">
        ${PRINCIPLES.map((p, i) => `
          <details class="card principle" style="--c:${COLORS[i % COLORS.length]}">
            <summary>
              <span class="p-num">${i + 1}</span>
              <span class="p-title"><strong>${esc(p.title)}</strong><span>${esc(p.short)}</span></span>
              <span class="chev">▾</span>
            </summary>
            <div class="p-body">
              <p>${esc(p.idea)}</p>
              <div class="p-ex"><span class="label">From the book</span><p>${esc(p.example)}</p></div>
              <div class="p-how"><span class="label">In the app</span><p>${esc(p.app)}</p></div>
            </div>
          </details>`).join('')}
      </div>
      <button class="btn primary block" data-action="guide-tab" data-tab="howto">Next: How to use →</button>`;
  } else {
    body = `
      <div class="card">
        <ol class="steps">${HOW_TO_STEPS.map(([t, d], i) => `<li style="--c:${COLORS[i % COLORS.length]}"><span class="step-dot">${i + 1}</span><div><strong>${esc(t)}</strong><p>${esc(d)}</p></div></li>`).join('')}</ol>
      </div>
      <div class="card">
        <h3>Priority flags</h3>
        <div class="legend">
          <div><span class="tag p-killer">Must-do</span> Dangerous to miss. Can’t be skipped.</div>
          <div><span class="tag p-important">Important</span> Skipping needs a reason.</div>
          <div><span class="tag p-routine">Normal</span> Everything else.</div>
        </div>
      </div>
      <button class="btn primary block" data-action="nav" data-view="home">Go to my lists</button>`;
  }

  $main.innerHTML = `
    <div class="screen">
      <header class="screen-head"><div><div class="eyebrow">Learn</div><h1>Guide</h1></div></header>
      <div class="seg tabs">
        ${tabs.map(([k, l]) => `<button class="${k === tab ? 'sel' : ''}" data-action="guide-tab" data-tab="${k}">${l}</button>`).join('')}
      </div>
      ${body}
    </div>`;
}

/* ---------------- Sheets (bottom sheet on phone, dialog on desktop) ---------------- */

function openSheet(html) {
  $sheet.innerHTML = `<div class="sheet-panel"><div class="grabber"></div>${html}</div>`;
  $sheet.classList.add('open');
}
function closeSheet() {
  if (!$sheet.classList.contains('open')) return;
  $sheet.classList.remove('open');
  $sheet.innerHTML = '';
  render();
}

function sheetHead(title) {
  return `<div class="sheet-head"><h3>${esc(title)}</h3><button class="link" data-action="close-sheet">Done</button></div>`;
}

function openMenu() {
  openSheet(`
    ${sheetHead('More')}
    <div class="rows">
      ${sync.enabled ? `<button class="row-btn" data-action="sync-sheet"><span>☁️</span>${sync.session ? 'Sync: on' : 'Sync across devices'}<span class="chev-r">›</span></button>` : ''}
      <button class="row-btn" data-action="focus-blank"><span>⏱️</span>Focus timer<span class="chev-r">›</span></button>
      <button class="row-btn" data-action="arrange-start"><span>↕️</span>Rearrange lists<span class="chev-r">›</span></button>
      <button class="row-btn" data-action="manage-areas"><span>🏷️</span>Manage areas<span class="chev-r">›</span></button>
      <button class="row-btn" data-action="templates"><span>✨</span>Templates<span class="chev-r">›</span></button>
      <button class="row-btn" data-action="export"><span>💾</span>Back up (export)<span class="chev-r">›</span></button>
      <label class="row-btn"><span>📥</span>Restore backup (import)<span class="chev-r">›</span><input type="file" id="importFile" accept="application/json" hidden /></label>
      <button class="row-btn" data-action="nav" data-view="guide"><span>📖</span>Guide<span class="chev-r">›</span></button>
    </div>`);
}

function openTemplates() {
  openSheet(`
    ${sheetHead('Templates')}
    <div class="template-grid">
      ${TEMPLATES.map((t) => `
        <button class="template-card" style="--c:${t.color}" data-action="use-template" data-key="${t.key}">
          <span class="tile-icon">${t.icon}</span>
          <strong>${esc(t.name)}</strong>
          <span>${esc(t.blurb)}</span>
        </button>`).join('')}
    </div>`);
}

function openAreaManager() {
  openSheet(`
    ${sheetHead('Areas')}
    <div class="rows">
      ${state.areas.map((a) => `
        <div class="area-row">
          <input type="color" value="${esc(a.color)}" data-area-color="${a.id}" aria-label="Color" />
          <input type="text" class="input" value="${esc(a.name)}" data-area-name="${a.id}" />
          <button class="mini" data-action="area-move" data-id="${a.id}" data-dir="-1" aria-label="Move up" ${state.areas[0] === a ? 'disabled' : ''}>↑</button>
          <button class="mini" data-action="area-move" data-id="${a.id}" data-dir="1" aria-label="Move down" ${state.areas[state.areas.length - 1] === a ? 'disabled' : ''}>↓</button>
          <button class="mini danger" data-action="del-area" data-id="${a.id}" aria-label="Delete area">✕</button>
        </div>`).join('')}
    </div>
    <form class="area-row" data-form="add-area">
      <input type="text" class="input" id="newAreaName" placeholder="New area (e.g. Finance)" />
      <button class="btn primary" type="submit">Add</button>
    </form>`);
}

function openListSettings() {
  const c = listById(ui.listId);
  openSheet(`
    ${sheetHead('List settings')}
    <label class="label">Name</label>
    <input type="text" class="input" data-list-name value="${esc(c.name)}" />
    <label class="label">Icon</label>
    <div class="icon-grid">${ICONS.map((ic) => `<button class="icon-opt ${ic === c.icon ? 'sel' : ''}" data-action="pick-icon" data-icon="${ic}">${ic}</button>`).join('')}</div>
    <label class="label">Color</label>
    <div class="swatches">${COLORS.map((col) => `<button class="swatch ${col === c.color ? 'sel' : ''}" style="--c:${col}" data-action="pick-color" data-color="${col}" aria-label="${col}"></button>`).join('')}</div>
    <label class="label">Area</label>
    <div class="seg wrap">${state.areas.map((a) => `<button class="${a.id === c.areaId ? 'sel' : ''}" data-action="set-list-area" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div>
    <label class="label">Priority</label>
    <div class="seg">${[['high', '★ High'], ['normal', 'Normal'], ['low', 'Low']].map(([k, l]) => `<button class="${k === c.priority ? 'sel' : ''}" data-action="set-list-priority" data-v="${k}">${l}</button>`).join('')}</div>
    <label class="label">Style</label>
    <div class="seg two">
      <button class="${c.type === 'doconfirm' ? 'sel' : ''}" data-action="set-list-type" data-v="doconfirm"><strong>Check off</strong><small>Do it, then confirm</small></button>
      <button class="${c.type === 'readdo' ? 'sel' : ''}" data-action="set-list-type" data-v="readdo"><strong>Step by step</strong><small>One item at a time</small></button>
    </div>
    <div class="rows" style="margin-top:16px">
      <button class="row-btn" data-action="schedule-list" data-id="${c.id}"><span>📅</span>${c.schedule ? `Scheduled: ${esc(describeSchedule(c.schedule))}` : 'Put on calendar'}<span class="chev-r">›</span></button>
      <button class="row-btn" data-action="advanced-edit"><span>🧩</span>Sections & health check<span class="chev-r">›</span></button>
      <button class="row-btn" data-action="duplicate"><span>⧉</span>Duplicate list<span class="chev-r">›</span></button>
      <button class="row-btn danger" data-action="delete-list"><span>🗑</span>Delete list</button>
    </div>`);
}

function confirmSheet(title, message, okLabel, onOk, danger = false) {
  openSheet(`
    <h3 class="center">${esc(title)}</h3>
    <p class="muted center">${esc(message)}</p>
    <div class="sheet-actions">
      <button class="btn" data-action="close-sheet">Cancel</button>
      <button class="btn ${danger ? 'danger-fill' : 'primary'}" id="okBtn">${esc(okLabel)}</button>
    </div>`);
  document.getElementById('okBtn').onclick = () => { closeSheet(); onOk(); };
}

function askSkipReason(item, onConfirm) {
  openSheet(`
    <h3>Skip “${esc(item.text)}”?</h3>
    <p class="muted">It’s marked Important. Why skip it?</p>
    <textarea id="skipReason" placeholder="Reason"></textarea>
    <div class="sheet-actions">
      <button class="btn" data-action="close-sheet">Cancel</button>
      <button class="btn primary" id="confirmSkip">Skip</button>
    </div>`);
  const ta = document.getElementById('skipReason');
  ta.focus();
  document.getElementById('confirmSkip').onclick = () => {
    const reason = ta.value.trim();
    if (!reason) { ta.focus(); ta.classList.add('invalid'); return; }
    closeSheet();
    onConfirm(reason);
  };
}

function openLogReset() {
  const c = listById(ui.listId);
  openSheet(`
    <div class="center finish-emoji">🎉</div>
    <h3 class="center">Nice work!</h3>
    <p class="muted center">Anything to improve on this list next time?</p>
    <textarea id="logNote" placeholder="Optional"></textarea>
    <div class="sheet-actions">
      <button class="btn" data-action="close-sheet">Cancel</button>
      <button class="btn primary" id="logSave">Log & reset</button>
    </div>`);
  document.getElementById('logSave').onclick = () => {
    const items = itemsOf(c);
    const now = Date.now();
    recordRun({
      checklistId: c.id, name: c.name, version: c.version, startedAt: now, finishedAt: now, aborted: false,
      total: items.length, done: items.length, skipped: [], feedback: document.getElementById('logNote').value.trim(),
    });
    items.forEach((i) => {
      if (i.done && i.due && !isRepeating(i.due)) delete i.due;
      i.done = false;
    });
    save();
    closeSheet();
    toast('Logged ✓ Ready for next time');
  };
}

let toastTimer;
function toast(msg, action) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="toast-btn">${esc(action.label)}</button>` : ''}`;
  t.classList.toggle('has-action', !!action);
  if (action) {
    t.querySelector('.toast-btn').onclick = () => {
      t.classList.remove('show', 'has-action');
      clearTimeout(toastTimer);
      action.fn();
    };
  }
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show', 'has-action'), action ? 5000 : 2400);
}

// Check an item and offer Undo. Unchecking doesn't need an undo.
function checkWithUndo(item, onUndo) {
  const prev = { done: !!item.done, due: item.due ? JSON.parse(JSON.stringify(item.due)) : null, doneDates: item.doneDates ? [...item.doneDates] : null };
  const msg = toggleItem(item);
  if (prev.done) return;
  const id = item.id;
  toast(msg || 'Checked off', {
    label: 'Undo',
    fn: () => {
      const f = findItemAnywhere(id); // look it up again in case a sync replaced the data
      if (!f) return;
      f.item.done = prev.done;
      if (prev.due) f.item.due = prev.due; else delete f.item.due;
      if (prev.doneDates) f.item.doneDates = prev.doneDates; else delete f.item.doneDates;
      save();
      if (onUndo) onUndo(); else render();
    },
  });
}

// Fade a checked row out, then hide it.
function leaveThen(el, fn) {
  el.classList.add('leaving');
  setTimeout(fn, 230);
}

/* ---------------- Actions ---------------- */

function skipItem(item, then) {
  const r = ui.run;
  const doSkip = (reason) => { r.results[item.id] = 'skipped'; if (reason) r.skipReasons[item.id] = reason; then(); };
  if (item.priority === 'killer') return toast('Must-do items can’t be skipped.');
  if (item.priority === 'important') askSkipReason(item, doSkip);
  else doSkip('');
}

function advancePausePoint() {
  const r = ui.run;
  if (r.ppIndex < r.pausePoints.length - 1) { r.ppIndex++; r.itemIndex = 0; render(); }
  else finishRun(false);
}

function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

function openList(id) {
  if (ui.view === 'home' || ui.view === 'calendar') ui.backView = ui.view;
  ui.listId = id;
  ui.view = 'list';
  ui.editMode = false;
  ui.newPriority = 'routine';
  ui.addSection = 0;
  render();
}

const currentList = () => listById(ui.listId);
const refreshSettings = () => { save(); render(); openListSettings(); };

const actions = {
  nav: (el) => {
    const go = () => { $sheet.classList.remove('open'); $sheet.innerHTML = ''; ui.view = el.dataset.view; ui.run = null; ui.arranging = false; render(); };
    if (ui.view === 'run' && ui.run && ui.run.stage !== 'finished') {
      return confirmSheet('Leave this run?', 'Your progress in this run won’t be saved.', 'Leave', go, true);
    }
    go();
  },
  area: (el) => { ui.area = el.dataset.id; localStorage.setItem('listo.area', ui.area); ui.homeIndex = 0; render(); },
  'card-toggle': (el) => {
    const f = findItemAnywhere(el.dataset.id);
    if (!f) return;
    const listId = f.c.id;
    checkWithUndo(f.item, () => (ui.view === 'home' ? refreshCard(listId) : render()));
    save();
    if (f.item.done && !ui.showDone.has(listId)) leaveThen(el, () => refreshCard(listId));
    else refreshCard(listId);
  },
  'toggle-show-done': (el) => {
    const id = el.dataset.id;
    if (ui.showDone.has(id)) ui.showDone.delete(id); else ui.showDone.add(id);
    if (ui.view === 'home') refreshCard(id); else render();
  },
  'card-add': (el) => {
    openList(el.dataset.id);
    document.getElementById('newItem')?.focus();
  },
  'new-list-sheet': () => openNewListSheet(),
  open: (el) => { if (!ui.arranging) openList(el.dataset.id); },
  'arrange-start': () => { $sheet.classList.remove('open'); $sheet.innerHTML = ''; ui.arranging = true; render(); toast('Drag to move · ✕ to remove'); },
  'arrange-done': () => { ui.arranging = false; render(); },
  'tile-remove': (el) => {
    const c = listById(el.dataset.id);
    if (!c) return;
    confirmSheet(`Delete “${c.name}”?`, 'This removes the list from all your devices.', 'Delete', () => {
      state.checklists = state.checklists.filter((x) => x.id !== c.id);
      save(); render(); toast('Deleted');
    }, true);
  },
  menu: () => openMenu(),
  templates: () => openTemplates(),
  'use-template': (el) => {
    const c = fromTemplate(TEMPLATES.find((t) => t.key === el.dataset.key));
    if (ui.area !== 'all') c.areaId = ui.area;
    state.checklists.push(c);
    save();
    $sheet.classList.remove('open'); $sheet.innerHTML = '';
    openList(c.id);
  },
  'close-sheet': () => closeSheet(),

  // list detail
  'toggle-item': (el) => {
    const f = findItem(currentList(), el.dataset.id);
    if (!f) return;
    checkWithUndo(f.item);
    save();
    if (f.item.done && !ui.showDone.has(ui.listId)) leaveThen(el, render);
    else render();
  },
  'toggle-edit': () => { ui.editMode = !ui.editMode; render(); },
  'cycle-new': () => {
    ui.newPriority = PRIORITY_CYCLE[ui.newPriority];
    const text = document.getElementById('newItem').value;
    render();
    const input = document.getElementById('newItem');
    input.value = text;
    toast(`New items: ${PRIORITIES[ui.newPriority]}`);
  },
  'li-prio': (el) => { const f = findItem(currentList(), el.dataset.id); f.item.priority = PRIORITY_CYCLE[f.item.priority]; save(); render(); },
  'li-up': (el) => { const f = findItem(currentList(), el.dataset.id); move(f.p.items, f.idx, -1); save(); render(); },
  'li-down': (el) => { const f = findItem(currentList(), el.dataset.id); move(f.p.items, f.idx, 1); save(); render(); },
  'li-del': (el) => { const f = findItem(currentList(), el.dataset.id); f.p.items.splice(f.idx, 1); save(); render(); },
  'uncheck-all': () => { itemsOf(currentList()).forEach((i) => { i.done = false; }); save(); render(); },
  'clear-done': () => {
    const c = currentList();
    const n = itemsOf(c).filter((i) => i.done).length;
    confirmSheet('Remove checked items?', `${n} item${n !== 1 ? 's' : ''} will be deleted from this list.`, 'Remove', () => {
      c.pausePoints.forEach((p) => { p.items = p.items.filter((i) => !i.done); });
      save(); render();
    }, true);
  },
  'log-reset': () => openLogReset(),
  run: (el) => startRun(el.dataset.id),

  // list settings
  'list-settings': () => openListSettings(),
  'pick-icon': (el) => { currentList().icon = el.dataset.icon; refreshSettings(); },
  'pick-color': (el) => { currentList().color = el.dataset.color; refreshSettings(); },
  'set-list-area': (el) => { currentList().areaId = el.dataset.id; refreshSettings(); },
  'set-list-priority': (el) => { currentList().priority = el.dataset.v; refreshSettings(); },
  'set-list-type': (el) => { currentList().type = el.dataset.v; refreshSettings(); },
  'advanced-edit': () => {
    $sheet.classList.remove('open'); $sheet.innerHTML = '';
    ui.editId = ui.listId;
    ui.draft = JSON.parse(JSON.stringify(currentList()));
    ui.view = 'edit';
    render();
  },
  duplicate: () => {
    const copy = JSON.parse(JSON.stringify(currentList()));
    Object.assign(copy, { id: uid(), name: copy.name + ' copy', version: 1, createdAt: Date.now(), updatedAt: Date.now(), feedback: [], position: nextPosition() });
    copy.pausePoints.forEach((p) => { p.id = uid(); p.items.forEach((i) => { i.id = uid(); i.done = false; }); });
    state.checklists.push(copy);
    save();
    $sheet.classList.remove('open'); $sheet.innerHTML = '';
    openList(copy.id);
    toast('Duplicated');
  },
  'delete-list': () => {
    const c = currentList();
    confirmSheet(`Delete “${c.name}”?`, 'This can’t be undone. Its log entries are kept.', 'Delete', () => {
      state.checklists = state.checklists.filter((x) => x.id !== c.id);
      save(); ui.view = 'home'; render();
    }, true);
  },

  // advanced editor
  'cancel-edit': () => { ui.view = 'list'; ui.draft = null; render(); },
  'save-edit': () => {
    const d = ui.draft;
    d.pausePoints.forEach((p) => { p.items = p.items.filter((i) => i.text.trim()); });
    d.updatedAt = Date.now();
    d.version += 1;
    state.checklists = state.checklists.map((c) => (c.id === ui.editId ? d : c));
    save();
    ui.view = 'list'; ui.draft = null;
    toast('Saved');
    render();
  },
  'draft-team': (el) => { ui.draft.team = el.dataset.v === 'true'; render(); },
  'add-pp': () => { ui.draft.pausePoints.push(pp(`Section ${ui.draft.pausePoints.length + 1}`, '', [it('')])); render(); },
  'pp-del': (el) => { ui.draft.pausePoints.splice(+el.dataset.pp, 1); render(); },
  'pp-up': (el) => { move(ui.draft.pausePoints, +el.dataset.pp, -1); render(); },
  'pp-down': (el) => { move(ui.draft.pausePoints, +el.dataset.pp, 1); render(); },
  'add-item': (el) => {
    const pi = +el.dataset.pp;
    ui.draft.pausePoints[pi].items.push(it(''));
    render();
    const inputs = document.querySelectorAll(`input[data-pp="${pi}"][data-field="text"]`);
    inputs[inputs.length - 1]?.focus();
  },
  'item-del': (el) => { ui.draft.pausePoints[+el.dataset.pp].items.splice(+el.dataset.item, 1); render(); },
  'sort-items': (el) => {
    ui.draft.pausePoints[+el.dataset.pp].items.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    render();
  },
  'resolve-fb': (el) => { const f = ui.draft.feedback.find((x) => x.id === el.dataset.id); if (f) f.resolved = true; render(); },

  // step-by-step run
  'rd-done': () => {
    const r = ui.run; const item = r.pausePoints[r.ppIndex].items[r.itemIndex];
    r.results[item.id] = 'done'; r.itemIndex++; render();
  },
  'rd-skip': () => {
    const r = ui.run; const item = r.pausePoints[r.ppIndex].items[r.itemIndex];
    skipItem(item, () => { r.itemIndex++; render(); });
  },
  'rd-back': () => {
    const r = ui.run; r.itemIndex = Math.max(0, r.itemIndex - 1);
    const item = r.pausePoints[r.ppIndex].items[r.itemIndex];
    delete r.results[item.id]; delete r.skipReasons[item.id];
    render();
  },
  'pp-next': () => advancePausePoint(),
  'run-abort': () => confirmSheet('Stop here?', 'Stopping is a valid outcome. It’ll be logged.', 'Stop', () => finishRun(true), true),
  'run-save': () => saveRun(),

  // guide
  'guide-tab': (el) => { ui.guideTab = el.dataset.tab; render(); window.scrollTo(0, 0); },

  // areas
  'manage-areas': () => openAreaManager(),
  'area-move': (el) => {
    const i = state.areas.findIndex((a) => a.id === el.dataset.id);
    move(state.areas, i, Number(el.dataset.dir));
    setAreaOrder(state.areas.map((a) => a.id));
    render();
    openAreaManager();
  },
  'del-area': (el) => {
    const id = el.dataset.id;
    if (state.areas.length <= 1) return toast('Keep at least one area.');
    const fallback = state.areas.find((a) => a.id !== id);
    state.areas = state.areas.filter((a) => a.id !== id);
    state.checklists.forEach((c) => { if (c.areaId === id) c.areaId = fallback.id; });
    if (ui.area === id) ui.area = 'all';
    save(); render(); openAreaManager();
  },

  export: () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `listo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

Object.assign(actions, {
  'sync-sheet': () => openSyncSheet(),
  'sync-toggle-mode': () => {
    sync.pendingEmail = document.getElementById('syncEmail')?.value.trim() || sync.pendingEmail;
    sync.authMode = sync.authMode === 'signup' ? 'signin' : 'signup';
    openSyncSheet();
  },
  'sync-now': async () => { await syncNow(); if ($sheet.classList.contains('open')) openSyncSheet(); toast(sync.status === 'ok' ? 'Synced ✓' : 'Couldn’t sync'); },
  'sync-signout': () => confirmSheet('Sign out?', 'Your lists stay on this device but will stop syncing.', 'Sign out', () => {
    api('/auth/v1/logout', { method: 'POST' }).catch(() => {});
    signOutLocal();
    render();
    toast('Signed out');
  }, true),
});

async function withBusy(form, fn) {
  const btn = form.querySelector('button[type="submit"]');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'One moment…';
  try { await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
}

const forms = {
  'sync-auth': (form) => withBusy(form, async () => {
    const email = document.getElementById('syncEmail').value.trim();
    const password = document.getElementById('syncPassword').value;
    const signup = sync.authMode === 'signup';
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter a valid email');
    if (password.length < 6) return toast('Password needs at least 6 characters');
    sync.pendingEmail = email;
    try {
      const tok = signup
        ? await api('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password } })
        : await api('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } });
      if (!tok || !tok.access_token) return toast('Account created. Confirm your email, then sign in.');
      setSession(tok, email);
    } catch (e) {
      if (e.status === 429) return toast('Too many tries. Wait a minute and try again.');
      if (signup && /registered|exists/i.test(e.message)) return toast('That email already has an account. Sign in instead.');
      if (!signup && e.status === 400) return toast('Wrong email or password.');
      return toast(e.message);
    }
    let remote = null;
    try { remote = await fetchRemote(); } catch (e) { /* handled by syncNow below */ }
    if (remote && remote.checklists && remote.checklists.length && !state.pristine) return askMergeOrReplace();
    closeSheet();
    await syncNow();
    toast(sync.status === 'ok' ? 'Signed in. Sync is on ✓' : 'Signed in, but couldn’t sync yet.');
  }),
  'new-list': () => {
    const input = document.getElementById('newListName');
    const name = input.value.trim();
    if (!name) return input.focus();
    const areaId = ui.area !== 'all' ? ui.area : state.areas[0]?.id;
    const c = newList({ name, areaId });
    state.checklists.push(c);
    save();
    $sheet.classList.remove('open');
    $sheet.innerHTML = '';
    openList(c.id);
    document.getElementById('newItem')?.focus();
  },
  'add-item': () => addItemFromBar(),
  'add-area': () => {
    const input = document.getElementById('newAreaName');
    const name = input.value.trim();
    if (!name) return input.focus();
    state.areas.push({ id: uid(), name, color: COLORS[(state.areas.length * 3) % COLORS.length], position: state.areas.length });
    save(); render(); openAreaManager();
  },
};

/* ---------------- Calendar ---------------- */

// A schedule (list.schedule or item.due) looks like:
//   { date: 'YYYY-MM-DD', time?: 'HH:MM', repeat: 'none'|'daily'|'weekdays'|'weekly'|'monthly', days?: [0-6] }
// For a repeating task, `date` is its next open occurrence; checking it off moves it forward.

const REPEATS = [['none', 'Never'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
const pad2 = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const todayKey = () => dateKey(new Date());
const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); };
const isRepeating = (s) => !!(s && s.repeat && s.repeat !== 'none');
const weekdayName = (i, style = 'short') => new Date(2024, 0, 7 + i).toLocaleDateString(undefined, { weekday: style }); // Jan 7 2024 was a Sunday

function occursOn(s, k) {
  if (!s || !s.date || k < s.date) return false;
  const d = parseKey(k);
  const dow = d.getDay();
  switch (s.repeat) {
    case 'daily': return true;
    case 'weekdays': return dow >= 1 && dow <= 5;
    case 'weekly': return weeklyDays(s).includes(dow);
    case 'monthly': {
      const want = parseKey(s.date).getDate();
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(want, last);
    }
    default: return k === s.date;
  }
}
const weeklyDays = (s) => (s.days && s.days.length ? s.days : [parseKey(s.date).getDay()]);

// First date on or after k (and not before the schedule starts) when the schedule occurs.
function firstOccurrenceFrom(s, k) {
  let cur = k < s.date ? s.date : k;
  for (let i = 0; i < 400; i++) {
    if (occursOn(s, cur)) return cur;
    cur = addDays(cur, 1);
  }
  return s.date;
}
const nextOccurrenceAfter = (s, k) => firstOccurrenceFrom(s, addDays(k, 1));

function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return new Date(2024, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function fmtDay(k) {
  const t = todayKey();
  if (k === t) return 'Today';
  if (k === addDays(t, 1)) return 'Tomorrow';
  if (k === addDays(t, -1)) return 'Yesterday';
  const d = parseKey(k);
  if (k > t && k <= addDays(t, 6)) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

function describeSchedule(s) {
  if (!s) return '';
  let txt;
  switch (s.repeat) {
    case 'daily': txt = 'Every day'; break;
    case 'weekdays': txt = 'Weekdays'; break;
    case 'weekly': txt = `Every ${weeklyDays(s).slice().sort().map((i) => weekdayName(i)).join(', ')}`; break;
    case 'monthly': txt = `Monthly on the ${ordinal(parseKey(s.date).getDate())}`; break;
    default: txt = fmtDay(s.date);
  }
  return s.time ? `${txt} · ${fmtTime(s.time)}` : txt;
}
function ordinal(n) {
  const sfx = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (sfx[(v - 20) % 10] || sfx[v] || sfx[0]);
}

function dueChipHtml(item) {
  if (!item.due || !item.due.date) return '';
  const t = todayKey();
  const overdue = !item.done && item.due.date < t;
  const cls = overdue ? 'overdue' : item.due.date === t ? 'today' : '';
  const label = `${overdue ? 'Overdue · ' : ''}${fmtDay(item.due.date)}${item.due.time ? ` ${fmtTime(item.due.time)}` : ''}`;
  return `<span class="due-chip ${cls}">${isRepeating(item.due) ? '↻ ' : ''}${esc(label)}</span>`;
}

function findItemAnywhere(id) {
  for (const c of state.checklists) {
    const f = findItem(c, id);
    if (f) return { c, ...f };
  }
  return null;
}

// Check or uncheck an item. A repeating task doesn't stay checked: it moves to its next date.
function toggleItem(item) {
  if (!item.done && isRepeating(item.due)) {
    const t = todayKey();
    item.doneDates = [...(item.doneDates || []).filter((d) => d !== item.due.date), item.due.date].slice(-120);
    item.due.date = nextOccurrenceAfter(item.due, item.due.date > t ? item.due.date : t);
    if (navigator.vibrate) navigator.vibrate(8);
    return `Done ✓ Next: ${fmtDay(item.due.date)}`;
  }
  item.done = !item.done;
  if (item.done && navigator.vibrate) navigator.vibrate(8);
  return '';
}

const loggedOn = (c, k) => state.runs.some((r) => r.checklistId === c.id && !r.aborted && dateKey(new Date(r.finishedAt)) === k);
const byTime = (a, b) => (a || '').localeCompare(b || '');

function entriesOn(k) {
  const lists = sortedLists().filter((c) => occursOn(c.schedule, k)).sort((a, b) => byTime(a.schedule.time, b.schedule.time));
  const tasks = [];
  state.checklists.forEach((c) => c.pausePoints.forEach((p) => p.items.forEach((item) => {
    if (!item.text.trim() || !item.due || !item.due.date) return;
    if (occursOn(item.due, k)) tasks.push({ c, item });
    else if ((item.doneDates || []).includes(k)) tasks.push({ c, item, doneOn: k });
  })));
  tasks.sort((a, b) => byTime(a.item.due.time, b.item.due.time));
  return { lists, tasks };
}

function overdueTasks() {
  const t = todayKey();
  const out = [];
  state.checklists.forEach((c) => c.pausePoints.forEach((p) => p.items.forEach((item) => {
    if (item.text.trim() && item.due && item.due.date < t && !item.done) out.push({ c, item });
  })));
  return out.sort((a, b) => a.item.due.date.localeCompare(b.item.due.date));
}

function todayStripHtml() {
  const t = todayKey();
  const { lists, tasks } = entriesOn(t);
  const overdueList = overdueTasks();
  const overdueIds = new Set(overdueList.map((x) => x.item.id));
  const listsLeft = lists.filter((c) => !loggedOn(c, t)).length;
  const tasksLeft = tasks.filter((x) => !x.item.done && !overdueIds.has(x.item.id)).length;
  const overdue = overdueList.length;
  if (!listsLeft && !tasksLeft && !overdue) return '';
  const parts = [];
  if (listsLeft) parts.push(`${listsLeft} list${listsLeft > 1 ? 's' : ''}`);
  if (tasksLeft) parts.push(`${tasksLeft} task${tasksLeft > 1 ? 's' : ''}`);
  return `
    <button class="today-strip" data-action="cal-today">
      <span class="today-icon">📅</span>
      <span class="today-text"><strong>Today</strong><span>${parts.join(' · ') || 'Nothing else planned'}${overdue ? ` <em>· ${overdue} overdue</em>` : ''}</span></span>
      <span class="chev-r">›</span>
    </button>`;
}

function renderCalendar() {
  const t = todayKey();
  if (!ui.calSelected) ui.calSelected = t;
  if (!ui.calMonth) ui.calMonth = ui.calSelected.slice(0, 7);
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const lead = first.getDay();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="cal-blank"></span>');
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad2(m)}-${pad2(d)}`;
    const { lists, tasks } = entriesOn(k);
    const colors = [...new Set([...lists.map((c) => c.color), ...tasks.map((x) => x.c.color)])].slice(0, 3);
    cells.push(`
      <button class="cal-day ${k === t ? 'today' : ''} ${k === ui.calSelected ? 'sel' : ''} ${k < t ? 'past' : ''}" data-action="cal-select" data-key="${k}">
        <span class="cal-num">${d}</span>
        <span class="cal-dots">${colors.map((col) => `<i style="--c:${esc(col)}"></i>`).join('')}</span>
      </button>`);
  }
  const sel = ui.calSelected;
  const overdue = sel === t ? overdueTasks() : [];
  const overdueIds = new Set(overdue.map((x) => x.item.id));
  const { lists } = entriesOn(sel);
  const tasks = entriesOn(sel).tasks.filter((x) => !overdueIds.has(x.item.id));
  const title = sel === t ? 'Today' : parseKey(sel).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  $main.innerHTML = `
    <div class="screen">
      <header class="screen-head">
        <div><div class="eyebrow">Plan</div><h1>Calendar</h1></div>
        ${sel !== t || ui.calMonth !== t.slice(0, 7) ? '<button class="done-pill" data-action="cal-today">Today</button>' : ''}
      </header>
      <div class="card cal-card">
        <div class="cal-head">
          <button class="round-btn" data-action="cal-month" data-dir="-1" aria-label="Previous month">‹</button>
          <h3>${esc(first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))}</h3>
          <button class="round-btn" data-action="cal-month" data-dir="1" aria-label="Next month">›</button>
        </div>
        <div class="cal-grid">
          ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span class="cal-wd">${weekdayName(i, 'narrow')}</span>`).join('')}
          ${cells.join('')}
        </div>
      </div>

      <div class="agenda-head">
        <h3>${esc(title)}</h3>
        <button class="round-btn add-round" data-action="cal-add" aria-label="Add to this day">＋</button>
      </div>
      ${overdue.length ? `<div class="agenda-label overdue">Overdue</div><ul class="todos">${overdue.map(agendaTaskHtml).join('')}</ul>` : ''}
      ${lists.length ? `<div class="agenda-label">Lists</div>${lists.map((c) => agendaListHtml(c, sel)).join('')}` : ''}
      ${tasks.length ? `<div class="agenda-label">Tasks</div><ul class="todos">${tasks.map(agendaTaskHtml).join('')}</ul>` : ''}
      ${!lists.length && !tasks.length && !overdue.length ? `
        <div class="empty small"><p>Nothing planned</p>
          <button class="btn" data-action="cal-add" style="margin-top:12px">＋ Add something</button></div>` : ''}
    </div>`;
}

function agendaListHtml(c, k) {
  const items = itemsOf(c);
  const done = items.filter((i) => i.done).length;
  const status = loggedOn(c, k) ? 'Done ✓' : items.length ? `${done}/${items.length}` : '';
  return `
    <div class="agenda-list" role="button" tabindex="0" style="--c:${esc(c.color)}" data-action="open" data-id="${c.id}">
      <span class="agenda-icon">${esc(c.icon)}</span>
      <span class="agenda-main"><strong>${esc(c.name)}</strong><span>${esc(describeSchedule(c.schedule))}</span></span>
      <span class="agenda-status">${status}</span>
      <button class="mini" data-action="schedule-list" data-id="${c.id}" aria-label="Edit schedule">📅</button>
    </div>`;
}

function agendaTaskHtml({ c, item, doneOn }) {
  const meta = [`${c.icon} ${c.name}`];
  if (item.due.time) meta.push(fmtTime(item.due.time));
  if (isRepeating(item.due)) meta.push(`↻ ${describeSchedule({ ...item.due, time: '' })}`);
  return `
    <li class="todo p-${item.priority} ${item.done || doneOn ? 'done' : ''}" style="--c:${esc(c.color)}" data-action="${doneOn ? 'cal-undo-day' : 'cal-toggle'}" data-id="${item.id}" ${doneOn ? `data-day="${doneOn}"` : ''}>
      <span class="check"></span>
      <span class="todo-text">${esc(item.text)}<small class="todo-sub">${esc(meta.join(' · '))}</small></span>
      ${item.priority !== 'routine' ? `<span class="tag p-${item.priority}">${PRIORITIES[item.priority]}</span>` : ''}
      ${item.done || doneOn ? '' : `<button class="row-timer" data-action="focus-item" data-id="${item.id}" aria-label="Focus timer">${ICON.stopwatch}</button>`}
      <button class="mini" data-action="schedule-item" data-id="${item.id}" aria-label="Edit date">📅</button>
    </li>`;
}

function openCalAdd() {
  const label = ui.calSelected === todayKey() ? 'today' : fmtDay(ui.calSelected);
  const lists = sortedLists();
  openSheet(`
    ${sheetHead(`Add to ${label}`)}
    <form data-form="cal-new-task">
      <label class="label" style="margin-top:0">New task</label>
      <input class="input" id="calTaskText" placeholder="e.g. Call the dentist" autocomplete="off" />
      <label class="label">In list</label>
      <select class="input" id="calTaskList">
        ${lists.map((c) => `<option value="${c.id}">${esc(c.icon)} ${esc(c.name)}</option>`).join('')}
        <option value="__new">＋ New “Tasks” list</option>
      </select>
      <div class="row2">
        <div><label class="label">Time</label><input class="input" id="calTaskTime" type="time" /></div>
        <div><label class="label">Repeat</label>
          <select class="input" id="calTaskRepeat">${REPEATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      </div>
      <button class="btn primary block" type="submit">Add task</button>
    </form>
    ${lists.length ? `
      <label class="label">Or schedule a whole list</label>
      <div class="rows">
        ${lists.map((c) => `<button class="row-btn" data-action="schedule-list" data-id="${c.id}" data-preset="${ui.calSelected}"><span>${esc(c.icon)}</span>${esc(c.name)}<span class="chev-r">›</span></button>`).join('')}
      </div>` : ''}`);
  document.getElementById('calTaskText').focus();
}

function openScheduleSheet(kind, id, preset) {
  const target = kind === 'list' ? listById(id) : findItemAnywhere(id)?.item;
  if (!target) return;
  const cur = (kind === 'list' ? target.schedule : target.due) || {};
  ui.sched = {
    kind, id, existed: !!cur.date,
    date: preset || cur.date || (ui.view === 'calendar' && ui.calSelected) || todayKey(),
    time: cur.time || '', repeat: cur.repeat || 'none', days: cur.days ? [...cur.days] : [],
  };
  renderScheduleSheet();
}

function renderScheduleSheet() {
  const d = ui.sched;
  const name = d.kind === 'list' ? listById(d.id)?.name : findItemAnywhere(d.id)?.item.text;
  const days = d.repeat === 'weekly' ? (d.days.length ? d.days : [parseKey(d.date).getDay()]) : [];
  openSheet(`
    <div class="sheet-head"><h3>${d.kind === 'list' ? 'Schedule list' : 'Due date'}</h3></div>
    <p class="muted" style="margin:0 0 4px">${esc(name || '')}</p>
    <div class="row2">
      <div><label class="label">${d.repeat === 'none' ? 'Date' : 'Starting'}</label><input class="input" id="schedDate" type="date" value="${d.date}" /></div>
      <div><label class="label">Time</label><input class="input" id="schedTime" type="time" value="${d.time}" /></div>
    </div>
    <label class="label">Repeat</label>
    <div class="seg wrap">${REPEATS.map(([k, l]) => `<button class="${d.repeat === k ? 'sel' : ''}" data-action="sched-repeat" data-v="${k}">${l}</button>`).join('')}</div>
    ${d.repeat === 'weekly' ? `
      <div class="daypick">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<button class="${days.includes(i) ? 'sel' : ''}" data-action="sched-day" data-v="${i}" aria-label="${weekdayName(i, 'long')}">${weekdayName(i, 'narrow')}</button>`).join('')}</div>` : ''}
    <div class="sheet-actions">
      ${d.existed ? '<button class="btn danger-text" data-action="sched-clear">Remove date</button>' : '<button class="btn" data-action="close-sheet">Cancel</button>'}
      <button class="btn primary" data-action="sched-save">Save</button>
    </div>`);
}

function readSchedInputs() {
  const date = document.getElementById('schedDate');
  const time = document.getElementById('schedTime');
  if (date && date.value) ui.sched.date = date.value;
  if (time) ui.sched.time = time.value;
}

Object.assign(actions, {
  'cal-select': (el) => { ui.calSelected = el.dataset.key; render(); },
  'cal-month': (el) => {
    const [y, m] = ui.calMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + Number(el.dataset.dir), 1);
    ui.calMonth = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    ui.calSelected = ui.calMonth === todayKey().slice(0, 7) ? todayKey() : `${ui.calMonth}-01`;
    render();
  },
  'cal-today': () => { ui.view = 'calendar'; ui.arranging = false; ui.calSelected = todayKey(); ui.calMonth = ui.calSelected.slice(0, 7); render(); },
  'cal-add': () => openCalAdd(),
  'cal-toggle': (el) => {
    const f = findItemAnywhere(el.dataset.id);
    if (!f) return;
    checkWithUndo(f.item);
    save(); render();
  },
  'cal-undo-day': (el) => {
    const f = findItemAnywhere(el.dataset.id);
    if (!f) return;
    f.item.doneDates = (f.item.doneDates || []).filter((d) => d !== el.dataset.day);
    save(); render();
    toast('Marked not done for that day');
  },
  'schedule-item': (el) => openScheduleSheet('item', el.dataset.id),
  'schedule-list': (el) => openScheduleSheet('list', el.dataset.id || ui.listId, el.dataset.preset),
  'sched-repeat': (el) => { readSchedInputs(); ui.sched.repeat = el.dataset.v; renderScheduleSheet(); },
  'sched-day': (el) => {
    readSchedInputs();
    const d = ui.sched;
    const i = Number(el.dataset.v);
    if (!d.days.length) d.days = [parseKey(d.date).getDay()];
    d.days = d.days.includes(i) ? d.days.filter((x) => x !== i) : [...d.days, i];
    if (!d.days.length) d.days = [i];
    renderScheduleSheet();
  },
  'sched-save': () => {
    readSchedInputs();
    const d = ui.sched;
    if (!d.date) return toast('Pick a date');
    const s = { date: d.date, repeat: d.repeat };
    if (d.time) s.time = d.time;
    if (d.repeat === 'weekly') s.days = d.days.length ? d.days.slice().sort() : [parseKey(d.date).getDay()];
    if (isRepeating(s)) s.date = firstOccurrenceFrom(s, s.date);
    if (d.kind === 'list') {
      const c = listById(d.id);
      if (c) c.schedule = s;
    } else {
      const f = findItemAnywhere(d.id);
      if (f) { f.item.due = s; f.item.done = false; }
    }
    save();
    closeSheet();
    toast(`📅 ${describeSchedule(s)}`);
  },
  'sched-clear': () => {
    const d = ui.sched;
    if (d.kind === 'list') { const c = listById(d.id); if (c) delete c.schedule; }
    else { const f = findItemAnywhere(d.id); if (f) delete f.item.due; }
    save();
    closeSheet();
    toast('Date removed');
  },
});

forms['cal-new-task'] = () => {
  const text = document.getElementById('calTaskText').value.trim();
  if (!text) return document.getElementById('calTaskText').focus();
  let c = listById(document.getElementById('calTaskList').value);
  if (!c) {
    c = state.checklists.find((x) => x.name === 'Tasks') || newList({ name: 'Tasks', icon: '✅', areaId: state.areas[0]?.id });
    if (!state.checklists.includes(c)) state.checklists.push(c);
  }
  if (!c.pausePoints.length) c.pausePoints.push(pp('Items', '', []));
  const item = it(text);
  const repeat = document.getElementById('calTaskRepeat').value;
  item.due = { date: ui.calSelected || todayKey(), repeat };
  const time = document.getElementById('calTaskTime').value;
  if (time) item.due.time = time;
  if (repeat === 'weekly') item.due.days = [parseKey(item.due.date).getDay()];
  c.pausePoints[0].items.push(item);
  save();
  closeSheet();
  toast(`Added to ${c.name}`);
};

/* ---------------- Focus timer (Pomodoro) ---------------- */

// Focus for 25 minutes (adjustable 1–60 by spinning the dial), then a 5-minute break.
// Every 4th break is a longer 15-minute break. The timer is stored on this device only
// and keeps time from an end timestamp, so it survives closing or backgrounding the app.

const TIMER_KEY = 'listo.timer';
const FOCUS_MIN_KEY = 'listo.focusMin';
const BREAK_MIN = 5;
const LONG_BREAK_MIN = 15;
const LONG_EVERY = 4;
const DIAL_R = 118;
const DIAL_C = 2 * Math.PI * DIAL_R;

const ICON = {
  stopwatch: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.8"/><path d="M10 2.5h4"/><path d="M12 2.5V6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6.5" y="5" width="4" height="14" rx="1.3"/><rect x="13.5" y="5" width="4" height="14" rx="1.3"/></svg>',
  reset: '<svg class="stroke" viewBox="0 0 24 24"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/></svg>',
  skip: '<svg viewBox="0 0 24 24"><path d="M5 6.2v11.6a.8.8 0 0 0 1.2.7l8.6-5.8a.8.8 0 0 0 0-1.4L6.2 5.5A.8.8 0 0 0 5 6.2z"/><rect x="16.5" y="5.5" width="3" height="13" rx="1.2"/></svg>',
};

let timer = (() => { try { return JSON.parse(localStorage.getItem(TIMER_KEY)); } catch (e) { return null; } })();
let focusOpen = false;
let timerInterval = null;
let audioCtx = null;
let wakeLock = null;
const $focus = document.getElementById('focus');
const $pill = document.getElementById('focusPill');

const lastFocusMin = () => Math.min(60, Math.max(1, Number(localStorage.getItem(FOCUS_MIN_KEY)) || 25));
function saveTimer() {
  if (timer) localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  else localStorage.removeItem(TIMER_KEY);
}
const timerActive = () => !!(timer && (timer.endAt || timer.pausedLeft != null));
const timerTask = () => (timer && timer.itemId ? findItemAnywhere(timer.itemId) : null);

function remainingMs() {
  if (!timer) return 0;
  if (timer.endAt) return Math.max(0, timer.endAt - Date.now());
  if (timer.pausedLeft != null) return timer.pausedLeft;
  return timer.phase === 'focus' ? timer.focusMin * 60000 : timer.total;
}

function fmtClock(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

function openFocusFor(itemId) {
  $sheet.classList.remove('open');
  $sheet.innerHTML = '';
  if (timerActive() && timer.itemId !== itemId) {
    toast('Finish or end the current timer first');
  } else if (!timer || timer.itemId !== itemId) {
    const m = lastFocusMin();
    timer = { itemId, phase: 'focus', focusMin: m, total: m * 60000, endAt: null, pausedLeft: null, count: 0, msg: '' };
    saveTimer();
  }
  focusOpen = true;
  renderFocus();
  updatePill();
  startTicking();
}

function renderFocus() {
  document.body.classList.toggle('focus-open', focusOpen && !!timer);
  if (!focusOpen || !timer) {
    $focus.classList.remove('open');
    $focus.innerHTML = '';
    releaseWake();
    return;
  }
  const f = timerTask();
  const isBreak = timer.phase !== 'focus';
  const running = !!timer.endAt;
  const paused = timer.pausedLeft != null;
  const settable = !running && !paused && !isBreak;
  const color = isBreak ? '#10B981' : f ? f.c.color : '#6366F1';
  const inCycle = timer.phase === 'longbreak' ? LONG_EVERY : timer.count % LONG_EVERY;
  const label = settable ? 'Spin to set' : paused ? 'Paused' : timer.phase === 'longbreak' ? 'Long break' : isBreak ? 'Break' : 'Focus';
  const ticks = Array.from({ length: 60 }, (_, i) => `<line class="${i % 5 ? '' : 'major'}" x1="150" y1="${i % 5 ? 7 : 3}" x2="150" y2="14" transform="rotate(${i * 6} 150 150)"/>`).join('');

  let left = '<span class="focus-btn ghost"></span>';
  let center = `<button class="focus-btn primary" data-action="focus-start" aria-label="Start">${ICON.play}</button>`;
  let right = '<span class="focus-btn ghost"></span>';
  if (running) center = `<button class="focus-btn primary" data-action="focus-pause" aria-label="Pause">${ICON.pause}</button>`;
  if (paused) center = `<button class="focus-btn primary" data-action="focus-resume" aria-label="Resume">${ICON.play}</button>`;
  if (!isBreak && (running || paused)) left = `<button class="focus-btn" data-action="focus-reset" aria-label="Reset">${ICON.reset}</button>`;
  if (isBreak) right = `<button class="focus-btn" data-action="focus-skip" aria-label="Skip break">${ICON.skip}</button>`;

  $focus.innerHTML = `
    <div class="focus-panel" style="--c:${esc(color)}">
      <div class="focus-top">
        <button class="focus-icon" data-action="focus-minimize" aria-label="Minimize">⌄</button>
        <div class="focus-task">${f ? `${esc(f.c.icon)} ${esc(f.item.text)}` : 'Focus'}</div>
        <button class="focus-icon" data-action="focus-end" aria-label="End timer">✕</button>
      </div>
      <div class="dial-wrap ${settable ? 'settable' : ''}">
        <svg class="dial" id="dial" viewBox="0 0 300 300" aria-hidden="true">
          <g class="dial-ticks">${ticks}</g>
          <circle class="dial-track" cx="150" cy="150" r="${DIAL_R}"/>
          <circle class="dial-arc" id="dialArc" cx="150" cy="150" r="${DIAL_R}" stroke-dasharray="${DIAL_C}"/>
          <circle class="dial-knob" id="dialKnob" r="13"/>
        </svg>
        <div class="dial-center">
          <div class="dial-time" id="dialTime"></div>
          <div class="dial-label">${label}</div>
        </div>
      </div>
      <div class="focus-dots" aria-label="${inCycle} of ${LONG_EVERY} sessions">${Array.from({ length: LONG_EVERY }, (_, i) => `<i class="${i < inCycle ? 'on' : ''}"></i>`).join('')}</div>
      <p class="focus-msg">${esc(timer.msg || '')}</p>
      <div class="focus-actions">${left}${center}${right}</div>
      ${f && !f.item.done && timer.count ? '<button class="focus-link" data-action="focus-done-task">✓ Mark task done</button>' : ''}
    </div>`;
  $focus.classList.add('open');
  updateFocusLive();
  if (settable) document.getElementById('dial').addEventListener('pointerdown', dialDown);
  if (running) requestWake(); else releaseWake();
}

function setDial(frac) {
  const arc = document.getElementById('dialArc');
  const knob = document.getElementById('dialKnob');
  if (!arc) return;
  arc.setAttribute('stroke-dashoffset', DIAL_C * (1 - Math.min(1, frac)));
  const a = Math.min(1, frac) * 2 * Math.PI;
  knob.setAttribute('cx', 150 + DIAL_R * Math.sin(a));
  knob.setAttribute('cy', 150 - DIAL_R * Math.cos(a));
}

function updateFocusLive() {
  if (!focusOpen || !timer) return;
  const t = document.getElementById('dialTime');
  if (!t) return;
  const rem = remainingMs();
  t.textContent = fmtClock(rem);
  setDial(rem / 3600000); // the dial face is 60 minutes
}

// Spin the dial: the angle around the face sets the focus length in whole minutes.
function dialPoint(e) {
  const r = document.getElementById('dial').getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 300, ((e.clientY - r.top) / r.height) * 300];
}
function dialDown(e) {
  const svg = e.currentTarget;
  const [x, y] = dialPoint(e);
  if (Math.hypot(x - 150, y - 150) < 70) return; // ignore taps on the time in the middle
  e.preventDefault();
  svg.setPointerCapture(e.pointerId);
  svg.classList.add('dragging');
  dialSet(x, y);
  svg.onpointermove = (ev) => dialSet(...dialPoint(ev));
  svg.onpointerup = svg.onpointercancel = () => {
    svg.onpointermove = null;
    svg.classList.remove('dragging');
    localStorage.setItem(FOCUS_MIN_KEY, timer.focusMin);
    saveTimer();
  };
}
function dialSet(x, y) {
  const deg = ((Math.atan2(x - 150, -(y - 150)) * 180) / Math.PI + 360) % 360;
  const prev = timer.focusMin;
  let m = Math.round(deg / 6);
  if (m === 0) m = prev > 30 ? 60 : 1;
  if (prev >= 50 && m <= 10) m = 60; // don't wrap past the top
  else if (prev <= 10 && m >= 50) m = 1;
  m = Math.min(60, Math.max(1, m));
  if (m !== prev) {
    timer.focusMin = m;
    timer.total = m * 60000;
    if (navigator.vibrate) navigator.vibrate(3);
  }
  updateFocusLive();
}

function startTicking() {
  if (!timerInterval) timerInterval = setInterval(tick, 250);
}
function tick() {
  if (!timer) { clearInterval(timerInterval); timerInterval = null; return; }
  if (timer.endAt && Date.now() >= timer.endAt) phaseComplete();
  updateFocusLive();
  updatePill();
}

function toFocusIdle(msg) {
  timer.phase = 'focus';
  timer.endAt = null;
  timer.pausedLeft = null;
  timer.total = timer.focusMin * 60000;
  timer.msg = msg;
}

function phaseComplete() {
  const endedAt = timer.endAt;
  chime();
  if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
  if (timer.phase === 'focus') {
    timer.count += 1;
    const f = timerTask();
    if (f) { f.item.pomos = (f.item.pomos || 0) + 1; save(); safeRender(); }
    const long = timer.count % LONG_EVERY === 0;
    const len = (long ? LONG_BREAK_MIN : BREAK_MIN) * 60000;
    timer.phase = long ? 'longbreak' : 'break';
    timer.total = len;
    timer.endAt = endedAt + len; // the break started when focus ended, even if the app was closed
    timer.msg = long ? `${LONG_EVERY} sessions done. Take a longer break.` : 'Nice work. Take a short break.';
    if (timer.endAt <= Date.now()) toFocusIdle('Break’s over. Ready for another?');
  } else {
    toFocusIdle('Break’s over. Ready for another?');
  }
  saveTimer();
  renderFocus();
}

function updatePill() {
  const show = !!timer && !focusOpen;
  $pill.classList.toggle('show', show);
  document.body.classList.toggle('has-pill', show);
  if (!show) return;
  const isBreak = timer.phase !== 'focus';
  const text = timerActive() ? fmtClock(remainingMs()) : 'Ready';
  $pill.innerHTML = `<span class="pill-dot ${isBreak ? 'break' : ''} ${timer.endAt ? 'live' : ''}"></span>${text}${timer.pausedLeft != null ? '<span class="pill-paused">paused</span>' : ''}`;
}

function endTimer() {
  timer = null;
  saveTimer();
  focusOpen = false;
  renderFocus();
  updatePill();
}

// A soft three-note chime. Browsers only allow sound after a tap, so it's unlocked on Start.
function ensureAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* no audio */ }
}
function chime() {
  if (!audioCtx || document.visibilityState !== 'visible') return;
  const now = audioCtx.currentTime;
  [[0, 880], [0.18, 1175], [0.36, 1568]].forEach(([t, freq]) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, now + t);
    g.gain.exponentialRampToValueAtTime(0.16, now + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.7);
    o.connect(g).connect(audioCtx.destination);
    o.start(now + t);
    o.stop(now + t + 0.75);
  });
}

// Keep the screen awake while a session runs with the timer open (where supported).
async function requestWake() {
  if (wakeLock || !('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch (e) { wakeLock = null; }
}
function releaseWake() {
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && timer) {
    tick();
    if (focusOpen && timer.endAt) requestWake();
  }
});

Object.assign(actions, {
  'focus-item': (el) => openFocusFor(el.dataset.id),
  'focus-blank': () => openFocusFor(null),
  'focus-open': () => { focusOpen = true; renderFocus(); updatePill(); },
  'focus-minimize': () => { focusOpen = false; renderFocus(); updatePill(); },
  'focus-start': () => {
    ensureAudio();
    timer.total = timer.focusMin * 60000;
    timer.endAt = Date.now() + timer.total;
    timer.pausedLeft = null;
    timer.msg = '';
    localStorage.setItem(FOCUS_MIN_KEY, timer.focusMin);
    saveTimer(); startTicking(); renderFocus();
  },
  'focus-pause': () => { timer.pausedLeft = remainingMs(); timer.endAt = null; saveTimer(); renderFocus(); },
  'focus-resume': () => { ensureAudio(); timer.endAt = Date.now() + timer.pausedLeft; timer.pausedLeft = null; saveTimer(); renderFocus(); },
  'focus-reset': () => { toFocusIdle(''); saveTimer(); renderFocus(); },
  'focus-skip': () => { toFocusIdle('Ready when you are.'); saveTimer(); renderFocus(); },
  'focus-end': () => {
    if (timerActive()) confirmSheet('End this timer?', 'The current session won’t count.', 'End', endTimer, true);
    else endTimer();
  },
  'focus-done-task': () => {
    const f = timerTask();
    if (f && !f.item.done) { checkWithUndo(f.item); save(); safeRender(); }
    renderFocus();
  },
});

if (timer) { startTicking(); updatePill(); }

/* ---------------- Rearranging tiles (press and hold, then drag) ---------------- */

const drag = { pending: null, active: null };
let suppressClickUntil = 0;

function updateArrangeChrome() {
  document.querySelector('.home-screen')?.classList.toggle('arranging', !!ui.arranging);
  const head = document.querySelector('.home-screen .head-actions');
  if (head) head.innerHTML = headActionsHtml();
}

function cancelPending() {
  if (drag.pending) { clearTimeout(drag.pending.timer); drag.pending = null; }
}

document.addEventListener('pointerdown', (e) => {
  if (ui.view !== 'home' || e.button > 0 || drag.active) return;
  if (e.target.closest('.tile-x')) return;
  const el = e.target.closest('.tile[data-id]');
  if (!el) return;
  cancelPending();
  drag.pending = {
    el, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY,
    // Already arranging: a short hold picks the tile up. Otherwise a long press starts arranging.
    timer: setTimeout(startDrag, ui.arranging ? 150 : 450),
  };
});

function startDrag() {
  const p = drag.pending;
  drag.pending = null;
  if (!p || !p.el.isConnected) return;
  if (navigator.vibrate) navigator.vibrate(12);
  if (!ui.arranging) {
    ui.arranging = true;
    updateArrangeChrome(); // update in place so the finger keeps hold of this tile
    toast('Drag to move · ✕ to remove');
  }
  const r = p.el.getBoundingClientRect();
  drag.active = { el: p.el, pointerId: p.pointerId, offX: p.x - r.left, offY: p.y - r.top, x: p.x, y: p.y, raf: 0 };
  p.el.classList.add('dragging');
  positionDragged();
  drag.active.raf = requestAnimationFrame(autoScroll);
}

// Keep the lifted tile under the finger, measured from its slot in the grid.
function positionDragged() {
  const d = drag.active;
  const box = d.el.parentElement.getBoundingClientRect();
  const left = box.left + d.el.offsetLeft;
  const top = box.top + d.el.offsetTop;
  d.el.style.transform = `translate(${d.x - d.offX - left}px, ${d.y - d.offY - top}px) scale(1.05)`;
}

// If the finger is over another tile's slot, move the lifted tile there and slide the others.
function reorderUnderPointer() {
  const d = drag.active;
  const grid = d.el.parentElement;
  const b = grid.getBoundingClientRect();
  const px = d.x - b.left;
  const py = d.y - b.top;
  const tiles = [...grid.querySelectorAll('.tile[data-id]')];
  const target = tiles.find((t) => t !== d.el && px >= t.offsetLeft && px <= t.offsetLeft + t.offsetWidth && py >= t.offsetTop && py <= t.offsetTop + t.offsetHeight);
  if (!target) return;
  const before = new Map(tiles.map((t) => [t, [t.offsetLeft, t.offsetTop]]));
  if (tiles.indexOf(d.el) < tiles.indexOf(target)) target.after(d.el);
  else target.before(d.el);
  tiles.forEach((t) => {
    if (t === d.el) return;
    const [x0, y0] = before.get(t);
    const dx = x0 - t.offsetLeft;
    const dy = y0 - t.offsetTop;
    if (dx || dy) t.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  });
}

// Scroll the page while holding a tile near the top or bottom edge.
function autoScroll() {
  const d = drag.active;
  if (!d) return;
  const edge = 90;
  let dy = 0;
  if (d.y < edge) dy = -Math.ceil((edge - d.y) / 6);
  else if (d.y > innerHeight - edge) dy = Math.ceil((d.y - (innerHeight - edge)) / 6);
  if (dy) {
    window.scrollBy(0, dy);
    reorderUnderPointer();
    positionDragged();
  }
  d.raf = requestAnimationFrame(autoScroll);
}

function endDrag() {
  const d = drag.active;
  drag.active = null;
  cancelAnimationFrame(d.raf);
  const el = d.el;
  const r0 = el.getBoundingClientRect();
  el.classList.remove('dragging');
  el.style.transform = '';
  const r1 = el.getBoundingClientRect();
  el.animate([{ transform: `translate(${r0.left - r1.left}px, ${r0.top - r1.top}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  suppressClickUntil = Date.now() + 400;
  applyOrder([...el.parentElement.querySelectorAll('.tile[data-id]')].map((t) => t.dataset.id));
  if (pendingRender) setTimeout(safeRender, 250);
}

// Save the new order. With an area filter on, only the visible lists swap places among themselves.
function applyOrder(ids) {
  sortedLists().forEach((c, i) => { c.position = i; });
  const lists = ids.map(listById).filter(Boolean);
  const slots = lists.map((c) => c.position).sort((a, b) => a - b);
  lists.forEach((c, i) => { c.position = slots[i]; });
  save();
}

document.addEventListener('pointermove', (e) => {
  const p = drag.pending;
  if (p && e.pointerId === p.pointerId) {
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) cancelPending(); // it's a scroll or swipe
    return;
  }
  const d = drag.active;
  if (!d || e.pointerId !== d.pointerId) return;
  d.x = e.clientX;
  d.y = e.clientY;
  reorderUnderPointer();
  positionDragged();
});

const endPointer = (e) => {
  if (drag.pending && e.pointerId === drag.pending.pointerId) cancelPending();
  if (drag.active && e.pointerId === drag.active.pointerId) endDrag();
};
document.addEventListener('pointerup', endPointer);
document.addEventListener('pointercancel', endPointer);
// While a tile is lifted, stop the page from scrolling under the finger.
document.addEventListener('touchmove', (e) => { if (drag.active || areaDrag.active) e.preventDefault(); }, { passive: false });

/* ---------------- Reordering areas (hold an area name, slide it) ---------------- */

const areaDrag = { pending: null, active: null };

function setAreaOrder(ids) {
  state.areas.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  state.areas.forEach((a, i) => { a.position = i; });
  save();
}

const cancelAreaPending = () => { if (areaDrag.pending) { clearTimeout(areaDrag.pending.timer); areaDrag.pending = null; } };

document.addEventListener('pointerdown', (e) => {
  if (ui.view !== 'home' || e.button > 0) return;
  const el = e.target.closest('.filters button[data-action="area"]');
  if (!el) return;
  cancelAreaPending();
  areaDrag.pending = {
    el, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX,
    timer: setTimeout(() => {
      const p = areaDrag.pending;
      areaDrag.pending = null;
      if (!p || !p.el.isConnected) return;
      if (navigator.vibrate) navigator.vibrate(12);
      const bar = p.el.parentElement;
      const contentX = p.x - bar.getBoundingClientRect().left + bar.scrollLeft;
      areaDrag.active = { el: p.el, bar, pointerId: p.pointerId, offX: contentX - p.el.offsetLeft, x: p.x };
      p.el.classList.add('lifted');
      bar.classList.add('reordering');
      positionArea();
    }, 400),
  };
});

function positionArea() {
  const d = areaDrag.active;
  const contentX = d.x - d.bar.getBoundingClientRect().left + d.bar.scrollLeft;
  d.el.style.transform = `translateX(${contentX - d.offX - d.el.offsetLeft}px) scale(1.08)`;
}

// Swap with a neighbor once the finger passes its middle.
function reorderAreas() {
  const d = areaDrag.active;
  const contentX = d.x - d.bar.getBoundingClientRect().left + d.bar.scrollLeft;
  const btns = [...d.bar.querySelectorAll('button[data-action="area"]')];
  const i = btns.indexOf(d.el);
  const prev = btns[i - 1];
  const next = btns[i + 1];
  let target = null;
  if (next && contentX > next.offsetLeft + next.offsetWidth / 2) target = next;
  else if (prev && contentX < prev.offsetLeft + prev.offsetWidth / 2) target = prev;
  if (!target) return;
  const before = new Map(btns.map((b) => [b, b.offsetLeft]));
  if (target === next) next.after(d.el); else prev.before(d.el);
  btns.forEach((b) => {
    if (b === d.el) return;
    const dx = before.get(b) - b.offsetLeft;
    if (dx) b.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  });
}

document.addEventListener('pointermove', (e) => {
  const p = areaDrag.pending;
  if (p && e.pointerId === p.pointerId) {
    p.x = e.clientX;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) cancelAreaPending(); // scrolling the row
    return;
  }
  const d = areaDrag.active;
  if (!d || e.pointerId !== d.pointerId) return;
  d.x = e.clientX;
  reorderAreas();
  positionArea();
});

function endAreaPointer(e) {
  if (areaDrag.pending && e.pointerId === areaDrag.pending.pointerId) cancelAreaPending();
  const d = areaDrag.active;
  if (!d || e.pointerId !== d.pointerId) return;
  areaDrag.active = null;
  d.el.classList.remove('lifted');
  d.bar.classList.remove('reordering');
  d.el.style.transform = '';
  suppressClickUntil = Date.now() + 400;
  setAreaOrder([...d.bar.querySelectorAll('button[data-action="area"]')].map((b) => b.dataset.id));
  render();
}
document.addEventListener('pointerup', endAreaPointer);
document.addEventListener('pointercancel', endAreaPointer);
// No long-press menus or text selection on tiles.
document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.tile, .list-card, .filters')) e.preventDefault(); });

let cardPress = null;
const clearCardPress = () => { if (cardPress) { clearTimeout(cardPress.timer); cardPress = null; } };
document.addEventListener('pointerdown', (e) => {
  if (ui.view !== 'home' || ui.arranging || e.button > 0) return;
  if (!e.target.closest('.list-card[data-id]')) return;
  clearCardPress();
  cardPress = {
    pointerId: e.pointerId, x: e.clientX, y: e.clientY,
    timer: setTimeout(() => {
      cardPress = null;
      suppressClickUntil = Date.now() + 600;
      if (navigator.vibrate) navigator.vibrate(12);
      ui.arranging = true;
      render();
      toast('Drag to move · ✕ to remove');
    }, 500),
  };
});
document.addEventListener('pointermove', (e) => {
  if (cardPress && e.pointerId === cardPress.pointerId && Math.hypot(e.clientX - cardPress.x, e.clientY - cardPress.y) > 8) clearCardPress();
});
document.addEventListener('pointerup', clearCardPress);
document.addEventListener('pointercancel', clearCardPress);

/* ---------------- Events ---------------- */

document.addEventListener('click', (e) => {
  if (e.target === $sheet) return closeSheet();
  if (Date.now() < suppressClickUntil && e.target.closest('.tiles, .carousel, .filters')) return;
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el); }
});

document.addEventListener('submit', (e) => {
  const fn = forms[e.target.dataset.form];
  if (fn) { e.preventDefault(); fn(e.target); }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.areaName) { areaById(t.dataset.areaName).name = t.value; save(); return; }
  if (t.dataset.areaColor) { areaById(t.dataset.areaColor).color = t.value; save(); return; }
  if (t.hasAttribute('data-list-name')) { currentList().name = t.value; save(); return; }
  if (t.dataset.editItem) { const f = findItem(currentList(), t.dataset.editItem); if (f) { f.item.text = t.value; save(); } return; }
  if (ui.view !== 'edit' || !ui.draft) return;
  if (t.dataset.bind) {
    ui.draft[t.dataset.bind] = t.value;
  } else if (t.dataset.pp !== undefined && t.dataset.field) {
    const p = ui.draft.pausePoints[+t.dataset.pp];
    if (t.dataset.item !== undefined) {
      const item = p.items[+t.dataset.item];
      item[t.dataset.field] = t.value;
      if (t.dataset.field === 'priority') document.getElementById(`row-${t.dataset.pp}-${t.dataset.item}`).className = `edit-item p-${t.value}`;
    } else {
      p[t.dataset.field] = t.value;
    }
  }
  renderHealth();
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'addSection') ui.addSection = +e.target.value;
  if (e.target.id === 'importFile') importFile(e.target);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $sheet.classList.contains('open')) return closeSheet();
  if (e.key === 'Escape' && focusOpen) return actions['focus-minimize']();
  if (e.key === 'Escape' && ui.arranging) return actions['arrange-done']();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-action]')) {
    e.preventDefault();
    return e.target.click();
  }
  if (e.key === 'Enter' && ui.view === 'edit' && e.target.dataset.field === 'text' && e.target.dataset.item !== undefined) {
    e.preventDefault();
    const pi = +e.target.dataset.pp; const ii = +e.target.dataset.item;
    ui.draft.pausePoints[pi].items.splice(ii + 1, 0, it(''));
    render();
    document.querySelector(`input[data-pp="${pi}"][data-item="${ii + 1}"][data-field="text"]`)?.focus();
  }
  if (ui.view === 'run' && !focusOpen && !$sheet.classList.contains('open') && e.target.tagName !== 'TEXTAREA' && (e.key === 'Enter' || e.key === ' ')) {
    const btn = document.querySelector('[data-action="rd-done"], [data-action="pp-next"]');
    if (btn) { e.preventDefault(); btn.click(); }
  }
});

function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data.checklists)) throw new Error('missing checklists');
      confirmSheet('Replace everything?', `Restore ${data.checklists.length} lists from this backup. Current lists will be replaced.`, 'Restore', () => {
        state = migrate({ areas: data.areas, checklists: data.checklists, runs: data.runs });
        save(); ui.view = 'home'; ui.area = 'all'; render(); toast('Restored');
      }, true);
    } catch (err) {
      toast('That file isn’t a Listo backup.');
    }
  };
  reader.readAsText(file);
}

window.addEventListener('beforeunload', (e) => {
  if (ui.view === 'run' && ui.run && ui.run.stage !== 'finished') { e.preventDefault(); e.returnValue = ''; }
});

/* ---------------- Main render ---------------- */

let lastRendered = '';
function render() {
  pendingRender = false;
  document.body.dataset.view = ui.view;
  renderNav();
  ({ home: renderHome, list: renderList, edit: renderEditor, run: renderRun, log: renderLog, guide: renderGuide, calendar: renderCalendar })[ui.view]();
  const key = `${ui.view}:${ui.listId}:${ui.run?.ppIndex ?? ''}:${ui.run?.stage ?? ''}`;
  if (key !== lastRendered) window.scrollTo(0, 0);
  lastRendered = key;
}

render();

document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender) safeRender(); }, 100));
const syncIfVisible = () => { if (document.visibilityState === 'visible') syncNow(); };
document.addEventListener('visibilitychange', syncIfVisible);
window.addEventListener('online', syncIfVisible);
setInterval(syncIfVisible, 60000);
syncIfVisible();
