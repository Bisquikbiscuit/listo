/* Pause Point — a checklist app built around the principles of The Checklist Manifesto.
 *
 * Core ideas modelled here:
 *  - Pause points: a checklist is used at defined moments, not as a to-do dump.
 *  - Two checklist types: READ-DO (read each step, then do it) and
 *    DO-CONFIRM (do the work from memory, then pause and confirm).
 *  - Killer items: the steps that are most dangerous to skip. They can't be skipped in a run.
 *  - Keep it short (roughly 5–9 items per pause point) and use simple, exact wording.
 *  - Test in the real world, collect feedback, revise (versions).
 *  - Communication checks: make sure the right people have talked before critical moments.
 */

const STORAGE_KEY = 'pausepoint.v1';
const WELCOME_KEY = 'pausepoint.welcomeDismissed';
const PRIORITIES = { killer: 'Killer', important: 'Important', routine: 'Routine' };
const PRIORITY_RANK = { killer: 0, important: 1, routine: 2 };
const LIST_PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const AREA_COLORS = ['#1d5c4d', '#2b4ea2', '#b54708', '#6b2fa2', '#b42318', '#0e7490', '#4d7c0f', '#9d174d'];

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (ts) => ts ? new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
const fmtDateTime = (ts) => ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
const wordCount = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;

/* ---------------- Templates ---------------- */

const it = (text, priority = 'routine') => ({ id: uid(), text, priority });
const pp = (name, when, items) => ({ id: uid(), name, when, items });

const TEMPLATES = [
  {
    key: 'three-pause',
    name: 'Three-pause-point procedure',
    blurb: 'Before / Right before / After — the structure of the surgical safety checklist, adapted for any high-stakes task.',
    build: () => ({
      name: 'High-stakes task', type: 'readdo', priority: 'high', team: true,
      pausePoints: [
        pp('Sign In', 'Before starting any work', [
          it('Confirm the goal and scope out loud', 'killer'),
          it('All required tools and materials are present', 'important'),
          it('Known risks have been identified'),
          it('Backup plan exists if something fails', 'important'),
        ]),
        pp('Time Out', 'Right before the point of no return', [
          it('Everyone introduces themselves and their role', 'important'),
          it('Re-confirm the goal, target and plan', 'killer'),
          it('Each person states any concerns', 'killer'),
          it('Expected duration and critical steps reviewed'),
        ]),
        pp('Sign Out', 'Before anyone walks away', [
          it('Verify the result matches the goal', 'killer'),
          it('Nothing left behind or left open', 'important'),
          it('Problems noted for follow-up'),
          it('Hand-off: who owns what next', 'important'),
        ]),
      ],
    }),
  },
  {
    key: 'leave-house',
    name: 'Leaving the house',
    blurb: 'A classic DO-CONFIRM: do it from memory, then pause at the door and confirm.',
    build: () => ({
      name: 'Leaving the house', type: 'doconfirm', priority: 'normal', areaHint: 'Home',
      pausePoints: [
        pp('At the door', 'Hand on the doorknob', [
          it('Stove and oven off', 'killer'),
          it('Keys, wallet, phone'),
          it('Back door locked', 'important'),
          it('Pets have water'),
          it('Windows closed if rain is forecast'),
        ]),
      ],
    }),
  },
  {
    key: 'weekly-review',
    name: 'Weekly review',
    blurb: 'Keep your task system trustworthy. One pause point, done every week.',
    build: () => ({
      name: 'Weekly review', type: 'readdo', priority: 'normal', areaHint: 'Work',
      pausePoints: [
        pp('Friday afternoon', 'Last hour of the work week', [
          it('Empty every inbox to zero', 'important'),
          it('Review calendar: last week and next two weeks', 'killer'),
          it('Update status of each active project'),
          it('Pick top 3 outcomes for next week', 'killer'),
          it('Follow up on anything waiting on others'),
          it('Clear desk and close open tabs'),
        ]),
      ],
    }),
  },
  {
    key: 'project-kickoff',
    name: 'Project kickoff (communication checklist)',
    blurb: 'A communication checklist: it doesn’t tell people what to do — it makes sure they talk.',
    build: () => ({
      name: 'Project kickoff', type: 'doconfirm', priority: 'high', team: true, areaHint: 'Work',
      pausePoints: [
        pp('Kickoff meeting', 'Before any work is assigned', [
          it('Everyone knows each other’s name and role', 'important'),
          it('Decision-maker is named', 'killer'),
          it('Definition of “done” agreed in writing', 'killer'),
          it('Deadline and budget stated out loud'),
          it('Each person names their biggest risk', 'important'),
          it('Next check-in date set'),
        ]),
      ],
    }),
  },
  {
    key: 'big-decision',
    name: 'Big decision / purchase',
    blurb: 'Discipline for decisions — check the things that greed, excitement or fatigue make you skip.',
    build: () => ({
      name: 'Big purchase decision', type: 'readdo', priority: 'normal', areaHint: 'Home',
      pausePoints: [
        pp('Before committing', 'Before signing or paying', [
          it('Total cost written down, including ongoing costs', 'killer'),
          it('Compared at least two alternatives'),
          it('Slept on it at least one night', 'important'),
          it('Return or exit terms understood', 'killer'),
          it('Someone I trust has challenged it'),
        ]),
      ],
    }),
  },
  {
    key: 'blank',
    name: 'Blank checklist',
    blurb: 'Start from scratch with one pause point.',
    build: () => ({
      name: 'New checklist', type: 'readdo', priority: 'normal',
      pausePoints: [pp('Pause point 1', '', [it(''), it(''), it('')])],
    }),
  },
];

/* ---------------- State ---------------- */

let state = load();
const ui = { guideTab: 'book', view: 'lists', area: 'all', search: '', sort: 'priority', typeFilter: 'all', editId: null, draft: null, run: null };

function seed() {
  const areas = [
    { id: uid(), name: 'Work', color: AREA_COLORS[1] },
    { id: uid(), name: 'Home', color: AREA_COLORS[0] },
    { id: uid(), name: 'Health', color: AREA_COLORS[2] },
  ];
  const s = { areas, checklists: [], runs: [] };
  ['weekly-review', 'leave-house', 'project-kickoff', 'three-pause'].forEach((k) => {
    s.checklists.push(fromTemplate(TEMPLATES.find((t) => t.key === k), areas));
  });
  return s;
}

function fromTemplate(tpl, areas = state.areas) {
  const data = tpl.build();
  const area = areas.find((a) => a.name === data.areaHint) || areas[0];
  const now = Date.now();
  return {
    id: uid(), name: data.name, type: data.type, priority: data.priority || 'normal',
    areaId: area ? area.id : null, team: !!data.team, notes: '',
    pausePoints: data.pausePoints, version: 1, createdAt: now, updatedAt: now, feedback: [],
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.checklists)) return { areas: s.areas || [], checklists: s.checklists, runs: s.runs || [] };
    }
  } catch (e) { console.warn('Could not load saved data', e); }
  return null;
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
if (!state) { state = seed(); save(); }

const areaById = (id) => state.areas.find((a) => a.id === id);
const listById = (id) => state.checklists.find((c) => c.id === id);
const runsFor = (id) => state.runs.filter((r) => r.checklistId === id);

/* ---------------- Checklist health (the book's rules as a linter) ---------------- */

function assess(cl) {
  const notes = [];
  let score = 100;
  const add = (level, text, cost) => { notes.push({ level, text }); score -= cost; };

  if (!cl.name.trim()) add('bad', 'Give the checklist a clear name.', 10);
  if (!cl.pausePoints.length) add('bad', 'Add at least one pause point — a defined moment when you stop and use the list.', 40);

  let allItems = [];
  cl.pausePoints.forEach((p) => {
    const items = p.items.filter((i) => i.text.trim());
    allItems = allItems.concat(items);
    const label = `“${p.name || 'Unnamed pause point'}”`;
    if (!p.when || !p.when.trim()) add('warn', `${label}: say exactly when to pause (e.g. “before leaving the room”).`, 8);
    if (items.length === 0) add('bad', `${label} has no items.`, 15);
    else if (items.length > 9) add('warn', `${label} has ${items.length} items. Aim for 5–9 — cut anything that isn’t a dangerous-to-skip step.`, 10);
    if (items.length && !items.some((i) => i.priority === 'killer')) add('warn', `${label}: mark the killer items — the steps most dangerous to miss.`, 8);
    if (items.length >= 3 && items.every((i) => i.priority === 'killer')) add('warn', `${label}: every item is a killer item. If everything is critical, nothing is.`, 6);
    items.filter((i) => wordCount(i.text) > 12).forEach((i) => add('warn', `Wordy item: “${i.text.slice(0, 50)}…” — keep wording simple and exact.`, 3));
  });

  if (cl.team) {
    const commWords = /(introduc|confirm|out loud|discuss|concern|agree|brief|talk|ask|role|hand-?off|speak|state)/i;
    if (allItems.length && !allItems.some((i) => commWords.test(i.text))) {
      add('warn', 'Team checklist with no communication check. Add an item that makes people talk (roles, concerns, hand-offs).', 8);
    }
  }

  const runs = runsFor(cl.id);
  if (!runs.length) add('info', 'Not tested yet. Run it for real — checklists only get good through use.', 5);
  const open = (cl.feedback || []).filter((f) => !f.resolved).length;
  if (open) add('warn', `${open} piece${open > 1 ? 's' : ''} of feedback from runs not yet addressed.`, 4 * open);
  const age = Date.now() - (cl.updatedAt || cl.createdAt);
  if (runs.length && age > 1000 * 60 * 60 * 24 * 90) add('info', 'Not revised in 90+ days. Is it still accurate?', 4);

  if (!notes.length) notes.push({ level: 'good', text: 'Short, precise, tested. This is what a good checklist looks like.' });
  return { score: Math.max(0, Math.min(100, score)), notes };
}
const healthClass = (s) => (s >= 80 ? 'health-good' : s >= 55 ? 'health-mid' : 'health-bad');

/* ---------------- Rendering: sidebar ---------------- */

const $main = document.getElementById('main');
const $sidebar = document.getElementById('sidebar');
const $modal = document.getElementById('modal');

function renderSidebar() {
  const navs = [
    ['lists', '☰', 'Checklists', state.checklists.length],
    ['history', '⟲', 'Run log', state.runs.length],
    ['guide', '✎', 'Guide', ''],
  ];
  const areaCount = (id) => state.checklists.filter((c) => c.areaId === id).length;
  $sidebar.innerHTML = `
    <div class="nav-group">
      ${navs.map(([v, icon, label, n]) => `
        <button class="nav-item ${ui.view === v || (v === 'lists' && ['edit', 'run'].includes(ui.view)) ? 'active' : ''}" data-action="nav" data-view="${v}">
          <span>${icon}</span>${label}<span class="count">${n}</span>
        </button>`).join('')}
    </div>
    <div class="nav-group">
      <div class="nav-title">Areas</div>
      <button class="nav-item ${ui.view === 'lists' && ui.area === 'all' ? 'active' : ''}" data-action="area" data-id="all">
        <span class="dot" style="background:#bbb"></span>All areas<span class="count">${state.checklists.length}</span>
      </button>
      ${state.areas.map((a) => `
        <button class="nav-item ${ui.view === 'lists' && ui.area === a.id ? 'active' : ''}" data-action="area" data-id="${a.id}">
          <span class="dot" style="background:${esc(a.color)}"></span>${esc(a.name)}<span class="count">${areaCount(a.id)}</span>
        </button>`).join('')}
      <button class="nav-item add-area" data-action="manage-areas">＋ Manage areas</button>
    </div>
    <div class="nav-group">
      <div class="nav-title">Item priority</div>
      <div style="padding:0 10px;font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:6px">
        <div><span class="badge killer">Killer</span> can’t be skipped</div>
        <div><span class="badge important">Important</span> skip only with reason</div>
        <div><span class="badge routine">Routine</span> nice to confirm</div>
      </div>
    </div>`;
}

/* ---------------- Rendering: checklist library ---------------- */

function renderLists() {
  let lists = state.checklists.slice();
  if (ui.area !== 'all') lists = lists.filter((c) => c.areaId === ui.area);
  if (ui.typeFilter !== 'all') lists = lists.filter((c) => c.type === ui.typeFilter);
  if (ui.search) {
    const q = ui.search.toLowerCase();
    lists = lists.filter((c) => c.name.toLowerCase().includes(q) || c.pausePoints.some((p) => p.items.some((i) => i.text.toLowerCase().includes(q))));
  }
  const lastRun = (c) => Math.max(0, ...runsFor(c.id).map((r) => r.finishedAt || 0));
  const sorters = {
    priority: (a, b) => LIST_PRIORITY_RANK[a.priority] - LIST_PRIORITY_RANK[b.priority] || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name),
    recent: (a, b) => lastRun(b) - lastRun(a),
    health: (a, b) => assess(a).score - assess(b).score,
  };
  lists.sort(sorters[ui.sort]);

  const area = ui.area !== 'all' ? areaById(ui.area) : null;
  $main.innerHTML = `
    <div class="page-head">
      <div>
        <h2>${area ? esc(area.name) : 'All checklists'}</h2>
        <p>Short, precise checklists for the moments that matter. Not a to-do list — a safety net.</p>
      </div>
      <button class="btn primary" data-action="new">＋ New checklist</button>
    </div>
    ${localStorage.getItem(WELCOME_KEY) ? '' : `
      <div class="welcome">
        <div>
          <strong>New here?</strong> This app is built on Atul Gawande’s <em>The Checklist Manifesto</em>.
          Take two minutes to read the core ideas. They’ll make your checklists far more useful.
        </div>
        <div class="welcome-actions">
          <button class="btn primary small" data-action="open-guide">Read the guide</button>
          <button class="icon-btn" data-action="dismiss-welcome" title="Dismiss">✕</button>
        </div>
      </div>`}
    <div class="toolbar">
      <input type="search" id="search" placeholder="Search checklists and items…" value="${esc(ui.search)}" />
      <select id="typeFilter">
        <option value="all">All types</option>
        <option value="readdo" ${ui.typeFilter === 'readdo' ? 'selected' : ''}>READ-DO</option>
        <option value="doconfirm" ${ui.typeFilter === 'doconfirm' ? 'selected' : ''}>DO-CONFIRM</option>
      </select>
      <select id="sort">
        <option value="priority" ${ui.sort === 'priority' ? 'selected' : ''}>Sort: Priority</option>
        <option value="recent" ${ui.sort === 'recent' ? 'selected' : ''}>Sort: Recently run</option>
        <option value="health" ${ui.sort === 'health' ? 'selected' : ''}>Sort: Needs work first</option>
        <option value="name" ${ui.sort === 'name' ? 'selected' : ''}>Sort: Name</option>
      </select>
    </div>
    ${lists.length ? `<div class="grid">${lists.map(cardHtml).join('')}</div>` : `
      <div class="empty">
        <p>No checklists here yet.</p>
        <button class="btn primary" data-action="new">Create one from a template</button>
      </div>`}`;
}

function cardHtml(c) {
  const area = areaById(c.areaId);
  const items = c.pausePoints.flatMap((p) => p.items.filter((i) => i.text.trim()));
  const killers = items.filter((i) => i.priority === 'killer').length;
  const runs = runsFor(c.id);
  const last = runs.length ? Math.max(...runs.map((r) => r.finishedAt || 0)) : 0;
  const { score } = assess(c);
  return `
    <div class="card" style="--area:${esc(area ? area.color : '#ccc')}">
      <div class="card-meta">
        <span class="badge ${c.type}">${c.type === 'readdo' ? 'READ-DO' : 'DO-CONFIRM'}</span>
        <span class="badge p-${c.priority}">${c.priority === 'high' ? '▲ High' : c.priority === 'low' ? '▽ Low' : 'Normal'}</span>
        ${c.team ? '<span class="badge">Team</span>' : ''}
        <span class="health-pill ${healthClass(score)}" title="Checklist health">${score}</span>
      </div>
      <h3>${esc(c.name)}</h3>
      <div class="card-meta">
        ${area ? `<span><span class="dot" style="display:inline-block;background:${esc(area.color)}"></span> ${esc(area.name)}</span> ·` : ''}
        <span>${c.pausePoints.length} pause point${c.pausePoints.length !== 1 ? 's' : ''}</span> ·
        <span>${items.length} items</span>
        ${killers ? `· <span style="color:var(--killer)">${killers} killer</span>` : ''}
      </div>
      <div class="card-meta">v${c.version} · ${runs.length} run${runs.length !== 1 ? 's' : ''} · last ${fmtDate(last)}</div>
      <div class="card-actions">
        <button class="btn primary small" data-action="run" data-id="${c.id}">▶ Run</button>
        <button class="btn small" data-action="edit" data-id="${c.id}">Edit</button>
        <span class="spacer"></span>
        <button class="icon-btn" title="Duplicate" data-action="duplicate" data-id="${c.id}">⧉</button>
        <button class="icon-btn" title="Delete" data-action="delete" data-id="${c.id}">🗑</button>
      </div>
    </div>`;
}

/* ---------------- Rendering: editor ---------------- */

function renderEditor() {
  const d = ui.draft;
  $main.innerHTML = `
    <div class="page-head">
      <div>
        <h2>${ui.editId ? 'Edit checklist' : 'New checklist'}</h2>
        <p>Keep it short. Use exact words. Include only the steps that matter most and are easy to miss.</p>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn" data-action="cancel-edit">Cancel</button>
        <button class="btn primary" data-action="save-edit">Save${ui.editId ? ` as v${d.version + 1}` : ''}</button>
      </div>
    </div>
    <div class="editor">
      <div>
        <div class="panel">
          <div class="field">
            <label>Name</label>
            <input type="text" data-bind="name" value="${esc(d.name)}" placeholder="e.g. Before deploying to production" />
          </div>
          <div class="row">
            <div class="field">
              <label>Area</label>
              <select data-bind="areaId">
                ${state.areas.map((a) => `<option value="${a.id}" ${a.id === d.areaId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Checklist priority</label>
              <select data-bind="priority">
                ${['high', 'normal', 'low'].map((p) => `<option value="${p}" ${p === d.priority ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Used by</label>
              <select data-bind="team">
                <option value="false" ${!d.team ? 'selected' : ''}>Just me</option>
                <option value="true" ${d.team ? 'selected' : ''}>A team</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>Type</label>
            <div class="type-picker">
              <button class="type-option ${d.type === 'readdo' ? 'selected' : ''}" data-action="set-type" data-type="readdo">
                <strong>READ-DO</strong><span>Read each item, then do it. One step at a time. Best for unfamiliar or rare tasks.</span>
              </button>
              <button class="type-option ${d.type === 'doconfirm' ? 'selected' : ''}" data-action="set-type" data-type="doconfirm">
                <strong>DO-CONFIRM</strong><span>Do the work from memory, then pause and confirm nothing was missed. Best for experts and routines.</span>
              </button>
            </div>
          </div>
        </div>

        <div class="panel">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h3>Pause points</h3>
            <button class="btn small" data-action="add-pp">＋ Add pause point</button>
          </div>
          <p class="instruction" style="margin:6px 0 0">A pause point is a specific moment when you stop and run the list. Separate a long process into several short pause points instead of one long list.</p>
          ${d.pausePoints.map((p, pi) => ppHtml(p, pi, d.pausePoints.length)).join('')}
        </div>

        <div class="panel">
          <div class="field" style="margin:0">
            <label>Notes</label>
            <textarea data-bind="notes" placeholder="Why this checklist exists, what went wrong before, who owns it…">${esc(d.notes)}</textarea>
          </div>
        </div>
      </div>

      <aside>
        <div class="panel" id="healthPanel"></div>
        ${feedbackPanelHtml(d)}
      </aside>
    </div>`;
  renderHealth();
}

function ppHtml(p, pi, total) {
  const n = p.items.filter((i) => i.text.trim()).length;
  return `
    <div class="pp">
      <div class="pp-head">
        <input type="text" class="pp-name" data-pp="${pi}" data-field="name" value="${esc(p.name)}" placeholder="Pause point name" />
        <input type="text" class="pp-when" data-pp="${pi}" data-field="when" value="${esc(p.when)}" placeholder="When? e.g. Before leaving the room" />
        <span class="pp-count ${n > 9 ? 'warn' : ''}" id="ppcount-${pi}">${n}/9</span>
        <button class="icon-btn" title="Move up" data-action="pp-up" data-pp="${pi}" ${pi === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" title="Move down" data-action="pp-down" data-pp="${pi}" ${pi === total - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-btn" title="Remove pause point" data-action="pp-del" data-pp="${pi}">✕</button>
      </div>
      <ul class="items">
        ${p.items.map((i, ii) => `
          <li class="item-row ${i.priority}" id="row-${pi}-${ii}">
            <input type="text" data-pp="${pi}" data-item="${ii}" data-field="text" value="${esc(i.text)}" placeholder="Short, exact action or check" />
            <select data-pp="${pi}" data-item="${ii}" data-field="priority">
              ${Object.entries(PRIORITIES).map(([k, v]) => `<option value="${k}" ${k === i.priority ? 'selected' : ''}>${v}</option>`).join('')}
            </select>
            <button class="icon-btn" title="Move up" data-action="item-up" data-pp="${pi}" data-item="${ii}" ${ii === 0 ? 'disabled' : ''}>↑</button>
            <button class="icon-btn" title="Move down" data-action="item-down" data-pp="${pi}" data-item="${ii}" ${ii === p.items.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="icon-btn" title="Remove" data-action="item-del" data-pp="${pi}" data-item="${ii}">✕</button>
          </li>`).join('')}
      </ul>
      <div class="add-item" style="display:flex;gap:8px">
        <button class="btn small" data-action="add-item" data-pp="${pi}">＋ Add item</button>
        <button class="btn small ghost" data-action="sort-items" data-pp="${pi}" title="Put killer items first">Sort by priority</button>
      </div>
    </div>`;
}

function feedbackPanelHtml(d) {
  const fb = (d.feedback || []).slice().reverse();
  if (!fb.length) return '';
  return `
    <div class="panel">
      <h3>Feedback from runs</h3>
      <p class="instruction" style="margin:4px 0 0">Use what happened in real runs to revise the list.</p>
      ${fb.map((f) => `
        <div class="feedback-item" style="${f.resolved ? 'opacity:.5' : ''}">
          <div class="fb-meta">${fmtDateTime(f.at)} · v${f.version}${f.resolved ? ' · addressed' : ''}</div>
          ${esc(f.text)}
          ${f.resolved ? '' : `<div style="margin-top:6px"><button class="btn small" data-action="resolve-fb" data-id="${f.id}">Mark addressed</button></div>`}
        </div>`).join('')}
    </div>`;
}

function renderHealth() {
  const el = document.getElementById('healthPanel');
  if (!el) return;
  const { score, notes } = assess(ui.draft);
  el.innerHTML = `
    <h3>Checklist health</h3>
    <div class="score ${healthClass(score)}">${score}<span style="font-size:16px;color:var(--muted)">/100</span></div>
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

/* ---------------- Rendering: run mode ---------------- */

function startRun(id) {
  const cl = listById(id);
  if (!cl) return;
  const pausePoints = cl.pausePoints
    .map((p) => ({ ...p, items: p.items.filter((i) => i.text.trim()) }))
    .filter((p) => p.items.length);
  if (!pausePoints.length) return toast('This checklist has no items yet.');
  ui.run = {
    id: uid(), checklistId: cl.id, name: cl.name, type: cl.type, version: cl.version,
    pausePoints, ppIndex: 0, itemIndex: 0, results: {}, skipReasons: {}, startedAt: Date.now(), stage: 'running',
  };
  ui.view = 'run';
  render();
}

function renderRun() {
  const r = ui.run;
  const cl = listById(r.checklistId);
  if (r.stage === 'finished') return renderRunFinish();
  const p = r.pausePoints[r.ppIndex];
  const total = r.pausePoints.reduce((n, x) => n + x.items.length, 0);
  const handled = Object.keys(r.results).length;

  const header = `
    <div class="run-head">
      <div class="card-meta">
        <span class="badge ${r.type}">${r.type === 'readdo' ? 'READ-DO' : 'DO-CONFIRM'}</span>
        <span>v${r.version}</span>
      </div>
      <h2>${esc(r.name)}</h2>
      <div class="progress"><div style="width:${(handled / total) * 100}%"></div></div>
      <div class="stepper">
        ${r.pausePoints.map((x, i) => `<span class="step ${i === r.ppIndex ? 'current' : i < r.ppIndex ? 'done' : ''}">${i < r.ppIndex ? '✓ ' : ''}${esc(x.name)}</span>`).join('')}
      </div>
    </div>
    <div class="pause-banner">
      <small>Pause point ${r.ppIndex + 1} of ${r.pausePoints.length}</small>
      <h3>${esc(p.name)}</h3>
      ${p.when ? `<p>${esc(p.when)}</p>` : ''}
    </div>`;

  let body;
  if (r.type === 'readdo') {
    const idx = r.itemIndex;
    const item = p.items[idx];
    body = item ? `
      <p class="instruction">READ-DO: read the item out loud, do it, then mark it done.</p>
      <div class="readdo-card ${item.priority === 'killer' ? 'killer' : ''}">
        <div class="num">Item ${idx + 1} of ${p.items.length} ${item.priority !== 'routine' ? `· <span class="badge ${item.priority}">${PRIORITIES[item.priority]}</span>` : ''}</div>
        <div class="big">${esc(item.text)}</div>
        <div class="readdo-actions">
          ${item.priority === 'killer' ? '' : `<button class="btn" data-action="rd-skip">Skip</button>`}
          <button class="btn primary" data-action="rd-done">✓ Done</button>
        </div>
        ${item.priority === 'killer' ? '<p class="instruction" style="margin:14px 0 0">Killer item — this can’t be skipped. If you can’t do it, stop the procedure.</p>' : ''}
      </div>
      ${p.items.length > idx + 1 ? `<div class="upnext">Up next:<ol start="${idx + 2}">${p.items.slice(idx + 1).map((i) => `<li>${esc(i.text)}</li>`).join('')}</ol></div>` : ''}
      ${idx > 0 ? `<div style="margin-top:12px"><button class="btn small ghost" data-action="rd-back">← Back one item</button></div>` : ''}
    ` : `
      <div class="readdo-card">
        <div class="big">Pause point complete</div>
        <div class="readdo-actions"><button class="btn primary" data-action="pp-next">${r.ppIndex < r.pausePoints.length - 1 ? 'Continue to next pause point →' : 'Finish run'}</button></div>
      </div>`;
  } else {
    const killersLeft = p.items.filter((i) => i.priority === 'killer' && r.results[i.id] !== 'done').length;
    body = `
      <p class="instruction">DO-CONFIRM: you’ve done the work from memory. Now stop and confirm each item. Tap to check; killer items must all be confirmed.</p>
      <ul class="check-list">
        ${p.items.map((i) => {
          const res = r.results[i.id];
          return `
          <li class="check-item ${i.priority === 'killer' ? 'killer' : ''} ${res === 'done' ? 'checked' : ''} ${res === 'skipped' ? 'skipped' : ''}" data-action="dc-toggle" data-item="${i.id}">
            <span class="box">${res === 'done' ? '✓' : ''}</span>
            <span class="ci-text">${esc(i.text)}</span>
            ${i.priority !== 'routine' ? `<span class="badge ${i.priority}">${PRIORITIES[i.priority]}</span>` : ''}
          </li>`;
        }).join('')}
      </ul>
      <div class="run-foot">
        <span class="instruction" style="margin:0">${killersLeft ? `<strong style="color:var(--killer)">${killersLeft} killer item${killersLeft > 1 ? 's' : ''} not confirmed</strong>` : 'All killer items confirmed.'}</span>
        <button class="btn primary" data-action="dc-confirm" ${killersLeft ? 'disabled' : ''}>${r.ppIndex < r.pausePoints.length - 1 ? 'Confirm & continue →' : 'Confirm & finish'}</button>
      </div>`;
  }

  $main.innerHTML = `
    <div class="run">
      ${header}
      ${body}
      <div class="run-foot" style="border-top:1px solid var(--line);padding-top:14px;margin-top:28px">
        <button class="btn ghost danger" data-action="run-abort">Stop the procedure</button>
        <span class="instruction" style="margin:0">${cl ? `${esc(areaById(cl.areaId)?.name || '')}` : ''}</span>
      </div>
    </div>`;
}

function renderRunFinish() {
  const r = ui.run;
  const all = r.pausePoints.flatMap((p) => p.items);
  const done = all.filter((i) => r.results[i.id] === 'done').length;
  const skipped = all.filter((i) => r.results[i.id] === 'skipped');
  $main.innerHTML = `
    <div class="run">
      <div class="run-head">
        <h2>${r.aborted ? 'Procedure stopped' : 'Checklist complete'}</h2>
        <p class="instruction">${esc(r.name)} · v${r.version}</p>
      </div>
      <div class="stats">
        <div class="stat"><div class="v">${done}/${all.length}</div><div class="l">Items confirmed</div></div>
        <div class="stat"><div class="v">${skipped.length}</div><div class="l">Skipped</div></div>
        <div class="stat"><div class="v">${Math.max(1, Math.round((Date.now() - r.startedAt) / 60000))} min</div><div class="l">Duration</div></div>
      </div>
      ${skipped.length ? `<div class="panel"><h3>Skipped items</h3><ul>${skipped.map((i) => `<li>${esc(i.text)}${r.skipReasons[i.id] ? ` — <em>${esc(r.skipReasons[i.id])}</em>` : ''}</li>`).join('')}</ul></div>` : ''}
      <div class="panel">
        <h3>Debrief: how did the checklist perform?</h3>
        <p class="instruction" style="margin:4px 0 10px">A checklist is never finished. Was an item confusing, missing, or useless? Did it slow you down? Your notes show up when you next edit it.</p>
        <textarea id="runFeedback" placeholder="e.g. 'Item 3 is ambiguous', 'We forgot to check X — add it', 'Pause point 2 came too late'"></textarea>
        <div class="modal-actions">
          <button class="btn primary" data-action="run-save">Save to run log</button>
        </div>
      </div>
    </div>`;
}

function finishRun(aborted = false) {
  ui.run.stage = 'finished';
  ui.run.aborted = aborted;
  ui.run.finishedAt = Date.now();
  render();
}

function saveRun() {
  const r = ui.run;
  const text = (document.getElementById('runFeedback')?.value || '').trim();
  const all = r.pausePoints.flatMap((p) => p.items);
  state.runs.push({
    id: r.id, checklistId: r.checklistId, name: r.name, version: r.version,
    startedAt: r.startedAt, finishedAt: r.finishedAt, aborted: !!r.aborted,
    total: all.length,
    done: all.filter((i) => r.results[i.id] === 'done').length,
    skipped: all.filter((i) => r.results[i.id] === 'skipped').map((i) => ({ text: i.text, reason: r.skipReasons[i.id] || '' })),
    feedback: text,
  });
  const cl = listById(r.checklistId);
  if (cl && text) {
    cl.feedback = cl.feedback || [];
    cl.feedback.push({ id: uid(), text, at: Date.now(), version: r.version, resolved: false });
  }
  save();
  ui.run = null;
  ui.view = 'lists';
  toast(text ? 'Run saved. Feedback added to the checklist.' : 'Run saved.');
  render();
}

/* ---------------- Rendering: run log ---------------- */

function renderHistory() {
  const runs = state.runs.slice().sort((a, b) => b.finishedAt - a.finishedAt);
  const completed = runs.filter((r) => !r.aborted).length;
  const totalSkips = runs.reduce((n, r) => n + r.skipped.length, 0);
  const openFb = state.checklists.reduce((n, c) => n + (c.feedback || []).filter((f) => !f.resolved).length, 0);
  $main.innerHTML = `
    <div class="page-head">
      <div>
        <h2>Run log</h2>
        <p>Every run is a test. Look for items that are always skipped (cut them) and problems that keep coming up (add a check).</p>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><div class="v">${runs.length}</div><div class="l">Total runs</div></div>
      <div class="stat"><div class="v">${completed}</div><div class="l">Completed</div></div>
      <div class="stat"><div class="v">${runs.length - completed}</div><div class="l">Stopped early</div></div>
      <div class="stat"><div class="v">${totalSkips}</div><div class="l">Items skipped</div></div>
      <div class="stat"><div class="v">${openFb}</div><div class="l">Open feedback</div></div>
    </div>
    ${skipInsightsHtml(runs)}
    ${runs.length ? `
      <table class="table">
        <thead><tr><th>When</th><th>Checklist</th><th>Result</th><th>Skipped</th><th>Feedback</th></tr></thead>
        <tbody>
          ${runs.map((r) => `
            <tr>
              <td>${fmtDateTime(r.finishedAt)}</td>
              <td>${esc(r.name)} <span class="instruction">v${r.version}</span></td>
              <td>${r.aborted ? '<span class="badge killer">Stopped</span>' : '<span class="badge ok">Complete</span>'} ${r.done}/${r.total}</td>
              <td>${r.skipped.length ? r.skipped.map((s) => esc(s.text) + (s.reason ? ` <em class="instruction">(${esc(s.reason)})</em>` : '')).join('<br>') : '—'}</td>
              <td>${esc(r.feedback) || '—'}</td>
            </tr>`).join('')}
        </tbody>
      </table>` : '<div class="empty">No runs yet. Run a checklist to start building its track record.</div>'}`;
}

function skipInsightsHtml(runs) {
  const counts = {};
  runs.forEach((r) => r.skipped.forEach((s) => {
    const key = `${r.name} → ${s.text}`;
    counts[key] = (counts[key] || 0) + 1;
  }));
  const top = Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!top.length) return '';
  return `
    <div class="panel" style="margin-bottom:18px">
      <h3>Frequently skipped</h3>
      <p class="instruction" style="margin:4px 0 8px">If an item keeps getting skipped, it’s either not needed (cut it) or badly worded (fix it).</p>
      <ul style="margin:0">${top.map(([k, n]) => `<li>${esc(k)} <strong>×${n}</strong></li>`).join('')}</ul>
    </div>`;
}

/* ---------------- Rendering: guide ---------------- */

// Each principle: title, one-line summary, the idea, an example from the book, and how this app applies it.
const PRINCIPLES = [
  {
    title: 'Errors of ineptitude, not ignorance',
    short: 'We usually fail because we don’t apply what we already know, not because we don’t know enough.',
    idea: 'Gawande separates two kinds of failure: ignorance (we don’t know enough yet) and ineptitude (we know, but we don’t apply that knowledge correctly every time). In modern work, the second kind is now the bigger problem. Knowledge has grown so large and complex that even experts skip simple steps when they’re tired, rushed or interrupted.',
    example: 'In an intensive care unit at Johns Hopkins, a simple five-step checklist for inserting central lines (wash hands, clean the skin, use a sterile drape, and so on) brought the line infection rate from about 11% to nearly zero. The doctors already knew every step. The checklist just made sure all the steps got done every time.',
    app: 'Only write down what you already know but might forget under pressure. Don’t try to teach the whole job in a checklist.',
  },
  {
    title: 'Use clear pause points',
    short: 'A checklist is used at a specific moment, not kept as a running list.',
    idea: 'A good checklist names exactly when to stop and run it. Those moments, the pause points, are usually before you start, right before the point of no return, and before you walk away. A list without a defined moment gets ignored.',
    example: 'The WHO Safe Surgery Checklist has three pause points: Sign In (before anesthesia), Time Out (before the first incision) and Sign Out (before the patient leaves the room). In eight hospitals around the world, major complications fell by about a third and deaths by almost half.',
    app: 'Every pause point has a “When?” field, and the health check warns you if it’s empty. Split a long process into several short pause points.',
  },
  {
    title: 'READ-DO vs DO-CONFIRM',
    short: 'Two ways to use a checklist. Pick the one that matches the job.',
    idea: 'With READ-DO, you read a step and then do it, one at a time, like following a recipe. With DO-CONFIRM, you do the work from memory and experience, then stop and confirm nothing was missed. DO-CONFIRM respects expertise and is quicker. READ-DO is safer for rare or unfamiliar tasks.',
    example: 'Pilots use both. Normal routines like the pre-takeoff check are usually DO-CONFIRM. Emergency procedures for rare situations are READ-DO, because nobody can be expected to remember them.',
    app: 'Choose a type for each checklist. READ-DO runs show one big item at a time. DO-CONFIRM runs show the full list so you can confirm it.',
  },
  {
    title: 'Keep it short: 5 to 9 items',
    short: 'If it takes more than a minute or so, people stop using it.',
    idea: 'Long checklists get skipped, skimmed or resented. A good one fits on a single page, usually 5 to 9 items for each pause point, and takes about 60 to 90 seconds. It isn’t a full how-to manual. It’s a reminder of the most critical steps.',
    example: 'Boeing’s checklist designers deliberately keep checklists short and leave out steps that pilots reliably do without a reminder.',
    app: 'Each pause point shows a count out of 9, and going over is flagged. If it’s getting long, split it into another pause point or cut routine items.',
  },
  {
    title: 'Focus on the killer items',
    short: 'Not every step is equal. Prioritize the ones that are dangerous to skip.',
    idea: 'The items that deserve a place on a checklist are the “killer items”: steps that are easy to overlook and dangerous to miss. Everything else is a candidate for cutting.',
    example: 'When US Airways Flight 1549 lost both engines in 2009, the crew worked through a short engine-failure checklist while the captain flew the plane, and they landed safely on the Hudson River. Every item on that checklist mattered.',
    app: 'Mark items as Killer, Important or Routine. Killer items can’t be skipped during a run. Skipping an Important item requires a reason. Use “Sort by priority” to put killer items first.',
  },
  {
    title: 'Simple, exact wording',
    short: 'Short phrases in the everyday language of the work.',
    idea: 'Items should be precise and quick to read, using the words people in that field actually use. Vague items like “check everything is OK” get interpreted differently by different people. The layout should be clean and uncluttered.',
    example: 'Aviation checklists use terse, standard phrasing (“Fuel pumps — ON”) so they can be read quickly under stress.',
    app: 'Items longer than 12 words are flagged as wordy. Start with a verb or the thing being checked.',
  },
  {
    title: 'Make people talk',
    short: 'In complex work, a checklist’s main job is often to make sure people communicate.',
    idea: 'Some problems are too complex for any single person to manage. In those cases, the checklist doesn’t spell out every action. It makes sure the right people talk at the right time. Introductions, stating the plan out loud and voicing concerns give everyone permission to speak up.',
    example: 'In the surgical checklist, team members introduce themselves by name and role, and once people have spoken at the start, they’re more likely to speak up later if they see a problem. In building construction, a schedule of required meetings between trades plays the same role.',
    app: 'Set “Used by” to “A team” and the health check will look for a communication item. Try the Project kickoff template.',
  },
  {
    title: 'Test it and keep revising',
    short: 'No checklist is right the first time.',
    idea: 'Checklists have to be tried in real situations, then revised based on where they slowed people down, confused them or failed to catch a problem. It’s a cycle that never really ends.',
    example: 'The WHO surgical checklist went through several drafts and real-world trials. Early versions were too long and confusing, and testing is what fixed them.',
    app: 'Every run ends with a debrief. Your feedback attaches to the checklist, and saving an edit creates a new version. The run log highlights items that keep getting skipped.',
  },
  {
    title: 'It supports judgment, it doesn’t replace it',
    short: 'Handle the simple things automatically so your attention is free for the hard ones.',
    idea: 'A checklist isn’t a rigid script. It takes care of the simple, easy-to-forget steps so skilled people can focus on what actually needs thinking. Experts often resist checklists because they feel insulting. The book argues that using them takes discipline and humility, not a lack of skill.',
    example: 'Some investors who adopted checklists for due diligence found that the list kept them from skipping basic checks when excitement or fear took over.',
    app: 'Use “Stop the procedure” whenever your judgment says stop. That’s a valid outcome, and it’s logged.',
  },
];

const HOW_TO_STEPS = [
  ['Pick the right moment', 'Choose a recurring situation where mistakes are costly or easy to make, like leaving for a trip, launching a project or making a big purchase. Don’t make a checklist for things you’d never forget, and don’t use one as a to-do list.'],
  ['Choose READ-DO or DO-CONFIRM', 'Is this rare or unfamiliar? Use READ-DO. Do you do it often and know it well? Use DO-CONFIRM.'],
  ['Define the pause points', 'Name the exact moment you stop and fill in the “When?” field. If the process has a point of no return, add a pause point right before it.'],
  ['Write 5–9 items and mark the killer items', 'Short, exact phrases. Then ask of each item: “What happens if this is missed?” Mark the dangerous ones as Killer. Cut anything you’d never actually forget.'],
  ['Run it every time', 'Especially when you feel confident, because that’s when steps get skipped. Use the Run button rather than reading the list over.'],
  ['Debrief and revise', 'After each run, write one line about what worked or didn’t. When feedback builds up, edit the checklist. The health score shows what needs attention.'],
  ['Organize by area and priority', 'Use areas to separate parts of your life (Work, Home, Health…). Set high-stakes checklists to High priority so they sort to the top.'],
];

const COMMON_MISTAKES = [
  'Turning a checklist into a to-do list or a full instruction manual',
  'Letting a pause point grow past 9 items',
  'Marking everything as Killer (if everything is critical, nothing is)',
  'Vague items like “Double-check everything”',
  'Writing it once and never revising it',
  'Skipping the list because “I know this already”',
];

function renderGuide() {
  const tabs = [['book', 'The book'], ['principles', 'Core principles'], ['howto', 'Using Pause Point']];
  const tab = ui.guideTab || 'book';
  let body = '';

  if (tab === 'book') {
    body = `
      <div class="panel guide-hero">
        <h3>The Checklist Manifesto: How to Get Things Right</h3>
        <p class="byline">Atul Gawande · 2009</p>
        <p>Modern work in medicine, aviation, construction, finance and everyday life has become too complex for any one person to handle reliably from memory. Gawande argues that our biggest problem today is often not a lack of knowledge but the failure to apply what we already know, correctly and consistently.</p>
        <p>His answer is surprisingly simple: a well-designed checklist. Not a long manual, but a short list of the critical, easy-to-miss steps, used at defined moments. He shows how checklists reduced infections in intensive care units, cut surgical deaths around the world, keep airliners safe, and help skyscrapers go up without collapsing.</p>
        <p>The book is also honest about resistance. Experts often feel checklists are beneath them. Gawande’s point is that using one doesn’t mean you lack skill. It takes discipline and humility, and it frees your attention for the parts of the work that actually need judgment.</p>
      </div>
      <div class="guide-cols">
        <div class="panel">
          <h3>About the author</h3>
          <p>Atul Gawande is a surgeon at Brigham and Women’s Hospital in Boston, a professor at Harvard, and a longtime writer for <em>The New Yorker</em>. He led the World Health Organization project that created the Safe Surgery Checklist and founded Ariadne Labs, a center that develops tools like it. His other books are <em>Complications</em>, <em>Better</em> and <em>Being Mortal</em>.</p>
        </div>
        <div class="panel">
          <h3>The idea in one sentence</h3>
          <p class="pull">Under real-world pressure, even experts skip simple steps. A short checklist at the right moment catches those mistakes, so people can focus on what needs real thought.</p>
        </div>
      </div>
      <div class="guide-next"><button class="btn primary" data-action="guide-tab" data-tab="principles">Next: Core principles →</button></div>`;
  } else if (tab === 'principles') {
    body = `
      <p class="instruction">Click a principle to read the idea, an example from the book, and how this app uses it.</p>
      <div class="principle-list">
        ${PRINCIPLES.map((p, i) => `
          <details class="panel principle" ${i === 0 ? 'open' : ''}>
            <summary>
              <span class="p-num">${i + 1}</span>
              <span class="p-title"><strong>${esc(p.title)}</strong><span>${esc(p.short)}</span></span>
              <span class="chev">▾</span>
            </summary>
            <div class="p-body">
              <div class="p-sec"><h4>The idea</h4><p>${esc(p.idea)}</p></div>
              <div class="p-sec"><h4>From the book</h4><p>${esc(p.example)}</p></div>
              <div class="p-sec how"><h4>In Pause Point</h4><p>${esc(p.app)}</p></div>
            </div>
          </details>`).join('')}
      </div>
      <div class="guide-next"><button class="btn primary" data-action="guide-tab" data-tab="howto">Next: Using Pause Point →</button></div>`;
  } else {
    body = `
      <div class="panel">
        <h3>Getting the most out of your checklists</h3>
        <ol class="steps">
          ${HOW_TO_STEPS.map(([t, d]) => `<li><strong>${esc(t)}</strong><p>${esc(d)}</p></li>`).join('')}
        </ol>
      </div>
      <div class="guide-cols">
        <div class="panel">
          <h3>Common mistakes</h3>
          <ul class="mistakes">${COMMON_MISTAKES.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
        </div>
        <div class="panel">
          <h3>Quick reference</h3>
          <dl class="ref">
            <dt><span class="badge killer">Killer</span></dt><dd>Dangerous to miss. Can’t be skipped.</dd>
            <dt><span class="badge important">Important</span></dt><dd>Can be skipped with a written reason.</dd>
            <dt><span class="badge routine">Routine</span></dt><dd>Worth confirming, can be skipped freely.</dd>
            <dt><span class="badge readdo">READ-DO</span></dt><dd>Read a step, do it, repeat.</dd>
            <dt><span class="badge doconfirm">DO-CONFIRM</span></dt><dd>Do it from memory, then confirm.</dd>
            <dt><strong class="health-good">80+</strong></dt><dd>Health score: follows the book’s rules.</dd>
            <dt><kbd>Enter</kbd></dt><dd>Mark done in a READ-DO run. In the editor, adds a new item.</dd>
          </dl>
        </div>
      </div>
      <div class="guide-next"><button class="btn primary" data-action="new">＋ Create a checklist</button></div>`;
  }

  $main.innerHTML = `
    <div class="page-head">
      <div>
        <h2>Guide</h2>
        <p>What the book teaches, and how to put it to work in this app.</p>
      </div>
    </div>
    <div class="tabs">
      ${tabs.map(([k, l]) => `<button class="tab ${k === tab ? 'active' : ''}" data-action="guide-tab" data-tab="${k}">${l}</button>`).join('')}
    </div>
    ${body}`;
}

/* ---------------- Modals ---------------- */

function openModal(html) { $modal.innerHTML = `<div class="modal-box">${html}</div>`; $modal.classList.remove('hidden'); }
function closeModal() { $modal.classList.add('hidden'); $modal.innerHTML = ''; }

function openTemplatePicker() {
  openModal(`
    <h3>New checklist</h3>
    <p>Start from a template built on the book’s principles, or start blank.</p>
    <div class="template-list">
      ${TEMPLATES.map((t) => `<button class="template-opt" data-action="use-template" data-key="${t.key}"><strong>${esc(t.name)}</strong><span>${esc(t.blurb)}</span></button>`).join('')}
    </div>
    <div class="modal-actions"><button class="btn" data-action="close-modal">Cancel</button></div>`);
}

function openAreaManager() {
  openModal(`
    <h3>Areas</h3>
    <p>Separate your checklists by area of life or work.</p>
    <div id="areaRows" style="display:flex;flex-direction:column;gap:8px">
      ${state.areas.map((a) => `
        <div class="item-row">
          <input type="color" value="${esc(a.color)}" data-area-color="${a.id}" style="width:40px;height:34px;border:0;background:none" />
          <input type="text" value="${esc(a.name)}" data-area-name="${a.id}" />
          <button class="icon-btn" data-action="del-area" data-id="${a.id}" title="Delete area">✕</button>
        </div>`).join('')}
    </div>
    <div class="item-row" style="margin-top:12px">
      <input type="text" id="newAreaName" placeholder="New area name (e.g. Finance, Travel, Kids)" />
      <button class="btn" data-action="add-area">Add</button>
    </div>
    <div class="modal-actions"><button class="btn primary" data-action="close-modal">Done</button></div>`);
}

function askSkipReason(item, onConfirm) {
  openModal(`
    <h3>Skip “${esc(item.text)}”?</h3>
    <p>This is marked <strong>Important</strong>. Note why it’s being skipped — the reason is kept in the run log.</p>
    <textarea id="skipReason" placeholder="Reason (required)"></textarea>
    <div class="modal-actions">
      <button class="btn" data-action="close-modal">Cancel</button>
      <button class="btn primary" id="confirmSkip">Skip item</button>
    </div>`);
  const ta = document.getElementById('skipReason');
  ta.focus();
  document.getElementById('confirmSkip').onclick = () => {
    const reason = ta.value.trim();
    if (!reason) { ta.focus(); ta.style.borderColor = 'var(--killer)'; return; }
    closeModal();
    onConfirm(reason);
  };
}

function confirmModal(title, message, okLabel, onOk) {
  openModal(`
    <h3>${esc(title)}</h3><p>${esc(message)}</p>
    <div class="modal-actions">
      <button class="btn" data-action="close-modal">Cancel</button>
      <button class="btn primary" id="okBtn">${esc(okLabel)}</button>
    </div>`);
  document.getElementById('okBtn').onclick = () => { closeModal(); onOk(); };
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}

/* ---------------- Actions ---------------- */

function skipItem(item, then) {
  const r = ui.run;
  const doSkip = (reason) => { r.results[item.id] = 'skipped'; if (reason) r.skipReasons[item.id] = reason; then(); };
  if (item.priority === 'killer') return toast('Killer items can’t be skipped.');
  if (item.priority === 'important') askSkipReason(item, doSkip);
  else doSkip('');
}

function advancePausePoint() {
  const r = ui.run;
  if (r.ppIndex < r.pausePoints.length - 1) { r.ppIndex++; r.itemIndex = 0; render(); }
  else finishRun(false);
}

const actions = {
  nav: (el) => { ui.view = el.dataset.view; if (el.dataset.view === 'lists') ui.area = 'all'; render(); },
  area: (el) => { ui.view = 'lists'; ui.area = el.dataset.id; render(); },
  new: () => openTemplatePicker(),
  'use-template': (el) => {
    const tpl = TEMPLATES.find((t) => t.key === el.dataset.key);
    const cl = fromTemplate(tpl);
    if (ui.area !== 'all') cl.areaId = ui.area;
    closeModal();
    ui.editId = null;
    ui.draft = cl;
    ui.view = 'edit';
    render();
  },
  edit: (el) => {
    ui.editId = el.dataset.id;
    ui.draft = JSON.parse(JSON.stringify(listById(el.dataset.id)));
    ui.view = 'edit';
    render();
  },
  duplicate: (el) => {
    const copy = JSON.parse(JSON.stringify(listById(el.dataset.id)));
    Object.assign(copy, { id: uid(), name: copy.name + ' (copy)', version: 1, createdAt: Date.now(), updatedAt: Date.now(), feedback: [] });
    copy.pausePoints.forEach((p) => { p.id = uid(); p.items.forEach((i) => { i.id = uid(); }); });
    state.checklists.push(copy);
    save(); render(); toast('Duplicated.');
  },
  delete: (el) => {
    const cl = listById(el.dataset.id);
    confirmModal('Delete checklist?', `“${cl.name}” will be removed. Its run log entries are kept.`, 'Delete', () => {
      state.checklists = state.checklists.filter((c) => c.id !== cl.id);
      save(); render();
    });
  },
  run: (el) => startRun(el.dataset.id),

  // editor
  'cancel-edit': () => { ui.view = 'lists'; ui.draft = null; render(); },
  'save-edit': () => {
    const d = ui.draft;
    if (!d.name.trim()) return toast('Give the checklist a name.');
    d.pausePoints.forEach((p) => { p.items = p.items.filter((i) => i.text.trim()); });
    d.updatedAt = Date.now();
    if (ui.editId) {
      d.version += 1;
      state.checklists = state.checklists.map((c) => (c.id === ui.editId ? d : c));
    } else {
      state.checklists.push(d);
    }
    save();
    ui.view = 'lists'; ui.draft = null; ui.editId = null;
    toast(`Saved “${d.name}” (v${d.version}).`);
    render();
  },
  'set-type': (el) => { ui.draft.type = el.dataset.type; render(); },
  'add-pp': () => { ui.draft.pausePoints.push(pp(`Pause point ${ui.draft.pausePoints.length + 1}`, '', [it('')])); render(); },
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
  'item-up': (el) => { move(ui.draft.pausePoints[+el.dataset.pp].items, +el.dataset.item, -1); render(); },
  'item-down': (el) => { move(ui.draft.pausePoints[+el.dataset.pp].items, +el.dataset.item, 1); render(); },
  'sort-items': (el) => {
    ui.draft.pausePoints[+el.dataset.pp].items.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    render();
  },
  'resolve-fb': (el) => {
    const f = ui.draft.feedback.find((x) => x.id === el.dataset.id);
    if (f) f.resolved = true;
    render();
  },

  // run: READ-DO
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

  // run: DO-CONFIRM
  'dc-toggle': (el) => {
    const r = ui.run; const id = el.dataset.item;
    if (r.results[id] === 'done' || r.results[id] === 'skipped') { delete r.results[id]; delete r.skipReasons[id]; }
    else r.results[id] = 'done';
    render();
  },
  'dc-confirm': () => {
    const r = ui.run;
    const unchecked = r.pausePoints[r.ppIndex].items.filter((i) => !r.results[i.id]);
    const queue = unchecked.slice();
    const next = () => {
      const item = queue.shift();
      if (!item) return advancePausePoint();
      skipItem(item, next);
    };
    if (unchecked.length) {
      confirmModal('Some items aren’t confirmed', `${unchecked.length} item(s) unchecked: ${unchecked.map((i) => i.text).join('; ')}. Mark them as skipped and continue?`, 'Skip & continue', next);
    } else next();
  },
  'run-abort': () => confirmModal('Stop the procedure?', 'Stopping is a legitimate outcome — the run will be logged as stopped early.', 'Stop', () => finishRun(true)),
  'run-save': () => saveRun(),

  // areas
  'manage-areas': () => openAreaManager(),
  'add-area': () => {
    const input = document.getElementById('newAreaName');
    const name = input.value.trim();
    if (!name) return input.focus();
    state.areas.push({ id: uid(), name, color: AREA_COLORS[state.areas.length % AREA_COLORS.length] });
    save(); renderSidebar(); openAreaManager();
  },
  'del-area': (el) => {
    const id = el.dataset.id;
    if (state.areas.length <= 1) return toast('Keep at least one area.');
    const fallback = state.areas.find((a) => a.id !== id);
    const n = state.checklists.filter((c) => c.areaId === id).length;
    state.areas = state.areas.filter((a) => a.id !== id);
    state.checklists.forEach((c) => { if (c.areaId === id) c.areaId = fallback.id; });
    if (ui.area === id) ui.area = 'all';
    save(); render(); openAreaManager();
    if (n) toast(`${n} checklist(s) moved to ${fallback.name}.`);
  },
  'close-modal': () => closeModal(),
  'guide-tab': (el) => { ui.view = 'guide'; ui.guideTab = el.dataset.tab; render(); window.scrollTo(0, 0); },
  'open-guide': () => { ui.view = 'guide'; ui.guideTab = 'book'; render(); },
  'dismiss-welcome': () => { localStorage.setItem(WELCOME_KEY, '1'); renderLists(); },

  export: () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pause-point-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  },
};

function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

/* ---------------- Events ---------------- */

document.addEventListener('click', (e) => {
  if (e.target === $modal) return closeModal();
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el); }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'search') { ui.search = t.value; renderLists(); const s = document.getElementById('search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); return; }
  if (t.dataset.areaName) { const a = areaById(t.dataset.areaName); a.name = t.value; save(); renderSidebar(); return; }
  if (t.dataset.areaColor) { const a = areaById(t.dataset.areaColor); a.color = t.value; save(); renderSidebar(); return; }
  if (ui.view !== 'edit' || !ui.draft) return;
  if (t.dataset.bind) {
    const k = t.dataset.bind;
    ui.draft[k] = k === 'team' ? t.value === 'true' : t.value;
  } else if (t.dataset.pp !== undefined && t.dataset.field) {
    const p = ui.draft.pausePoints[+t.dataset.pp];
    if (t.dataset.item !== undefined) {
      const item = p.items[+t.dataset.item];
      item[t.dataset.field] = t.value;
      if (t.dataset.field === 'priority') {
        const row = document.getElementById(`row-${t.dataset.pp}-${t.dataset.item}`);
        row.className = `item-row ${t.value}`;
      }
    } else {
      p[t.dataset.field] = t.value;
    }
  }
  renderHealth();
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'sort') { ui.sort = e.target.value; renderLists(); }
  if (e.target.id === 'typeFilter') { ui.typeFilter = e.target.value; renderLists(); }
  if (e.target.id === 'importFile') importFile(e.target);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$modal.classList.contains('hidden')) return closeModal();
  // Enter in an item field adds a new item below
  if (e.key === 'Enter' && ui.view === 'edit' && e.target.dataset.field === 'text' && e.target.dataset.item !== undefined) {
    e.preventDefault();
    const pi = +e.target.dataset.pp; const ii = +e.target.dataset.item;
    ui.draft.pausePoints[pi].items.splice(ii + 1, 0, it(''));
    render();
    document.querySelector(`input[data-pp="${pi}"][data-item="${ii + 1}"][data-field="text"]`)?.focus();
  }
  // Keyboard shortcuts in READ-DO run mode
  if (ui.view === 'run' && ui.run?.type === 'readdo' && $modal.classList.contains('hidden') && e.target.tagName !== 'TEXTAREA') {
    if (e.key === 'Enter' || e.key === ' ') {
      const btn = document.querySelector('[data-action="rd-done"], [data-action="pp-next"]');
      if (btn) { e.preventDefault(); btn.click(); }
    }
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
      confirmModal('Replace all data?', `Import ${data.checklists.length} checklists and ${(data.runs || []).length} runs. This replaces what’s here now.`, 'Import', () => {
        state = { areas: data.areas || [], checklists: data.checklists, runs: data.runs || [] };
        if (!state.areas.length) state.areas.push({ id: uid(), name: 'General', color: AREA_COLORS[0] });
        save(); ui.view = 'lists'; ui.area = 'all'; render(); toast('Imported.');
      });
    } catch (err) {
      toast('That file isn’t a Pause Point export.');
    }
    input.value = '';
  };
  reader.readAsText(file);
}

window.addEventListener('beforeunload', (e) => {
  if (ui.view === 'run' && ui.run && ui.run.stage !== 'finished') { e.preventDefault(); e.returnValue = ''; }
});

/* ---------------- Main render ---------------- */

let lastRendered = '';
function render() {
  renderSidebar();
  ({ lists: renderLists, edit: renderEditor, run: renderRun, history: renderHistory, guide: renderGuide })[ui.view]();
  const key = `${ui.view}:${ui.run?.ppIndex ?? ''}:${ui.run?.stage ?? ''}`;
  if (key !== lastRendered) window.scrollTo(0, 0);
  lastRendered = key;
}

render();
