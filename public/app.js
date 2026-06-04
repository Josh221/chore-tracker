'use strict';

// ---------- tiny helpers ----------
const $ = (sel, el = document) => el.querySelector(sel);
const api = async (url, opts) => {
  const r = await fetch(url, opts && {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
};
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ym = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const initials = (name) => name.trim().slice(0, 2).toUpperCase();
const contrast = (hex) => {
  const c = hex.replace('#', '');
  const r = parseInt(c.slice(0,2),16), g = parseInt(c.slice(2,4),16), b = parseInt(c.slice(4,6),16);
  return (r*299 + g*587 + b*114) / 1000 > 140 ? '#0d0f15' : '#ffffff';
};

let toastTimer;
function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}

// ---------- state ----------
const state = {
  tab: 'today',
  people: [],
  chores: [],
  selDay: new Date(),     // for Today view
  calMonth: new Date(),   // for Month/Stats views
};

async function loadCore() {
  [state.people, state.chores] = await Promise.all([
    api('/api/people'),
    api('/api/chores'),
  ]);
}

// =====================================================================
// TODAY
// =====================================================================
async function renderToday() {
  const view = $('#view');
  const dayStr = ymd(state.selDay);
  const done = await api('/api/day/' + dayStr); // [{chore_id, person_id}]
  const doneSet = new Set(done.map((d) => d.chore_id + ':' + d.person_id));
  const activeChores = state.chores.filter((c) => c.active);

  // day strip: 7 days ending today-ish, centered on selected
  const strip = [];
  for (let i = -3; i <= 3; i++) {
    const d = new Date(state.selDay);
    d.setDate(d.getDate() + i);
    strip.push(d);
  }
  const stripHtml = strip.map((d) => {
    const sel = ymd(d) === dayStr ? ' sel' : '';
    return `<div class="daycell${sel}" data-day="${ymd(d)}">
        <div class="dow">${DOW[d.getDay()]}</div>
        <div class="dnum">${d.getDate()}</div>
      </div>`;
  }).join('');

  const choreHtml = activeChores.length ? activeChores.map((c) => {
    const btns = state.people.map((p) => {
      const on = doneSet.has(c.id + ':' + p.id);
      const style = on ? `style="background:${p.color};color:${contrast(p.color)}"` : '';
      return `<button class="pbtn${on ? ' done' : ''}" ${style}
        data-chore="${c.id}" data-person="${p.id}">${esc(initials(p.name))}</button>`;
    }).join('');
    // "Together" is on when every person has this chore for the day.
    const togetherOn = state.people.length > 0 &&
      state.people.every((p) => doneSet.has(c.id + ':' + p.id));
    const tbtn = state.people.length >= 2
      ? `<button class="tbtn${togetherOn ? ' done' : ''}" data-chore="${c.id}"
           aria-label="Mark done together" title="We did this together">🤝</button>`
      : '';
    return `<div class="chore-row">
        <div class="chore-main">
          <div class="chore-name">${c.icon ? esc(c.icon) + ' ' : ''}${esc(c.name)}</div>
          <div class="chore-meta"><span class="chip-points">${c.points} pt${c.points === 1 ? '' : 's'}</span></div>
        </div>
        <div class="action-btns">${btns}${tbtn}</div>
      </div>`;
  }).join('') : `<div class="empty-msg">No chores yet. Add some in the <b>Manage</b> tab.</div>`;

  view.innerHTML = `
    <div class="daystrip">${stripHtml}</div>
    <div class="section-label">Tap who did each chore</div>
    ${choreHtml}
  `;

  view.querySelectorAll('.daycell').forEach((el) =>
    el.addEventListener('click', () => { state.selDay = new Date(el.dataset.day + 'T12:00:00'); renderToday(); }));

  view.querySelectorAll('.pbtn').forEach((el) =>
    el.addEventListener('click', async () => {
      const choreId = Number(el.dataset.chore), personId = Number(el.dataset.person);
      const res = await api('/api/toggle', { method: 'POST', body: { choreId, personId, day: dayStr } });
      const p = state.people.find((x) => x.id === personId);
      if (res.done) {
        el.classList.add('done');
        el.style.background = p.color; el.style.color = contrast(p.color);
      } else {
        el.classList.remove('done'); el.style.background = ''; el.style.color = '';
      }
    }));

  view.querySelectorAll('.tbtn').forEach((el) =>
    el.addEventListener('click', async () => {
      const choreId = Number(el.dataset.chore);
      const res = await api('/api/toggle-together', { method: 'POST', body: { choreId, day: dayStr } });
      toast(res.done ? 'Logged for both of you 🤝' : 'Cleared');
      renderToday(); // re-render so every person button reflects the change
    }));
}

// =====================================================================
// MONTH
// =====================================================================
async function renderMonth() {
  const view = $('#view');
  const monthStr = ym(state.calMonth);
  const rows = await api('/api/month/' + monthStr); // {day, chore_id, person_id, points,...}
  // map day -> set of person_ids
  const byDay = {};
  rows.forEach((r) => { (byDay[r.day] = byDay[r.day] || new Set()).add(r.person_id); });

  const year = state.calMonth.getFullYear(), mon = state.calMonth.getMonth();
  const first = new Date(year, mon, 1);
  const daysInMonth = new Date(year, mon + 1, 0).getDate();
  const lead = first.getDay();
  const todayStr = ymd(new Date());

  let cells = DOW.map((d) => `<div class="cal-dow">${d}</div>`).join('');
  for (let i = 0; i < lead; i++) cells += `<div class="cal-day empty"></div>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const ds = `${monthStr}-${pad(day)}`;
    const ppl = byDay[ds];
    const dots = ppl ? [...ppl].map((pid) => {
      const p = state.people.find((x) => x.id === pid);
      return `<span class="cal-dot" style="background:${p ? p.color : '#888'}"></span>`;
    }).join('') : '';
    cells += `<div class="cal-day${ds === todayStr ? ' today' : ''}" data-day="${ds}">
        <div class="num">${day}</div>
        <div class="cal-dots">${dots}</div>
      </div>`;
  }

  const legend = state.people.map((p) =>
    `<span class="streak"><span class="cal-dot" style="background:${p.color};display:inline-block;vertical-align:middle"></span> ${esc(p.name)}</span>`
  ).join('  ');

  view.innerHTML = `
    <div class="cal-grid">${cells}</div>
    <div style="text-align:center;margin-top:14px;display:flex;gap:14px;justify-content:center;flex-wrap:wrap">${legend}</div>
    <div class="empty-msg" style="padding:14px">Tap any day to log chores for it.</div>
  `;

  view.querySelectorAll('.cal-day[data-day]').forEach((el) =>
    el.addEventListener('click', () => {
      state.selDay = new Date(el.dataset.day + 'T12:00:00');
      switchTab('today');
    }));
}

// =====================================================================
// STATS
// =====================================================================
async function renderStats() {
  const view = $('#view');
  const monthStr = ym(state.calMonth);
  const rows = await api('/api/month/' + monthStr);

  const per = {}; // person_id -> {count, points, days:Set}
  state.people.forEach((p) => { per[p.id] = { count: 0, points: 0, days: new Set() }; });
  rows.forEach((r) => {
    const s = per[r.person_id]; if (!s) return;
    s.count++; s.points += r.points; s.days.add(r.day);
  });

  const totalPts = state.people.reduce((a, p) => a + per[p.id].points, 0) || 1;
  const totalCnt = rows.length;

  // current streak: consecutive days up to today with >=1 completion (any person, household)
  const allDays = new Set(rows.map((r) => r.day));
  const today = new Date();
  let streak = 0;
  if (ym(today) === monthStr || true) {
    let d = new Date(today);
    while (allDays.has(ymd(d))) { streak++; d.setDate(d.getDate() - 1); }
  }

  // per-person streak (consecutive days ending today they logged something)
  const personStreak = (pid) => {
    let n = 0; const d = new Date(today);
    while (per[pid].days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  };

  // fairness bar
  const fairSegs = state.people.map((p) => {
    const w = (per[p.id].points / totalPts) * 100;
    return `<div class="fair-seg" style="width:${w}%;background:${p.color}"></div>`;
  }).join('');
  const fairLegend = state.people.map((p) =>
    `<span>${esc(p.name)} · ${Math.round((per[p.id].points / totalPts) * 100)}%</span>`
  ).join('');

  // leaderboard by points
  const ranked = [...state.people].sort((a, b) => per[b.id].points - per[a.id].points);
  const lead = ranked.map((p) => `
    <div class="lead-row">
      <span class="dot-lg" style="background:${p.color}"></span>
      <span class="lead-name">${esc(p.name)}</span>
      <span class="streak">${per[p.id].count} chores</span>
      <span class="lead-val">${per[p.id].points} pts</span>
    </div>`).join('');

  // chore breakdown
  const choreCounts = {};
  rows.forEach((r) => { choreCounts[r.chore_name] = (choreCounts[r.chore_name] || 0) + 1; });
  const bdEntries = Object.entries(choreCounts).sort((a, b) => b[1] - a[1]);
  const breakdown = bdEntries.length ? bdEntries.map(([n, c]) =>
    `<div class="bd-row"><span>${esc(n)}</span><span>${c}×</span></div>`).join('')
    : `<div class="empty-msg" style="padding:12px">Nothing logged yet this month.</div>`;

  const streakLines = state.people.map((p) => {
    const n = personStreak(p.id);
    return `<div class="streak" style="margin:2px 0">${esc(p.name)}: <b>${n}</b> day streak</div>`;
  }).join('');

  view.innerHTML = `
    <div class="card">
      <div class="section-label" style="margin:0 0 8px">Fairness — points split</div>
      <div class="fair-bar">${fairSegs || '<div class="fair-seg" style="width:100%;background:var(--surface-2)"></div>'}</div>
      <div class="fair-legend">${fairLegend}</div>
    </div>

    <div class="card">
      <div class="section-label" style="margin:0 0 4px">Leaderboard</div>
      ${lead}
    </div>

    <div class="card">
      <div class="section-label" style="margin:0 0 8px">Streaks</div>
      <div class="streak" style="margin-bottom:8px">Household: <b>${streak}</b> day${streak === 1 ? '' : 's'} in a row 🔥</div>
      ${streakLines}
    </div>

    <div class="card">
      <div class="section-label" style="margin:0 0 6px">This month so far</div>
      <div class="bd-row"><span>Total chores done</span><span>${totalCnt}</span></div>
      <div class="bd-row"><span>Active days</span><span>${allDays.size}</span></div>
    </div>

    <div class="card">
      <div class="section-label" style="margin:0 0 6px">Chore breakdown</div>
      ${breakdown}
    </div>
  `;
}

// =====================================================================
// MANAGE
// =====================================================================
async function renderManage() {
  const view = $('#view');

  const peopleRows = state.people.map((p) => `
    <div class="man-row" data-pid="${p.id}">
      <input type="color" value="${p.color}" data-field="color" />
      <input type="text" value="${esc(p.name)}" data-field="name" />
      <button class="btn ghost sm save-person">Save</button>
      <button class="btn danger sm del-person">✕</button>
    </div>`).join('');

  const choreRows = state.chores.map((c) => `
    <div class="man-row" data-cid="${c.id}">
      <input type="text" value="${esc(c.icon)}" data-field="icon" style="width:46px;text-align:center" />
      <input type="text" value="${esc(c.name)}" data-field="name" />
      <input type="number" value="${c.points}" data-field="points" class="w-points" min="0" />
      <button class="btn ghost sm save-chore">Save</button>
      <button class="btn danger sm del-chore">✕</button>
    </div>`).join('');

  view.innerHTML = `
    <div class="card">
      <div class="section-label" style="margin:0 0 8px">People</div>
      ${peopleRows}
      <div class="add-form">
        <input type="color" id="newPersonColor" value="#9b8cff" />
        <input type="text" id="newPersonName" placeholder="Add a person…" />
        <button class="btn sm" id="addPerson">Add</button>
      </div>
    </div>

    <div class="card">
      <div class="section-label" style="margin:0 0 8px">Chores</div>
      ${choreRows}
      <div class="add-form">
        <input type="text" id="newChoreIcon" placeholder="🧽" style="width:46px;text-align:center" />
        <input type="text" id="newChoreName" placeholder="New chore…" style="flex:1" />
        <input type="number" id="newChorePoints" value="1" class="w-points" min="0" />
        <button class="btn sm" id="addChore">Add</button>
      </div>
    </div>

    <div class="card">
      <div class="section-label" style="margin:0 0 6px">Tip</div>
      <div class="streak">Higher points = harder/bigger chores. The Stats tab uses points to show a fair split.</div>
    </div>
  `;

  // people handlers
  view.querySelectorAll('.man-row[data-pid]').forEach((row) => {
    const pid = row.dataset.pid;
    row.querySelector('.save-person').addEventListener('click', async () => {
      await api('/api/people/' + pid, { method: 'PUT', body: {
        name: row.querySelector('[data-field=name]').value,
        color: row.querySelector('[data-field=color]').value,
      }});
      await loadCore(); toast('Saved');
    });
    row.querySelector('.del-person').addEventListener('click', async () => {
      if (!confirm('Remove this person and all their logged chores?')) return;
      await api('/api/people/' + pid, { method: 'DELETE' });
      await loadCore(); renderManage(); toast('Removed');
    });
  });
  $('#addPerson').addEventListener('click', async () => {
    const name = $('#newPersonName').value.trim();
    if (!name) return toast('Enter a name');
    await api('/api/people', { method: 'POST', body: { name, color: $('#newPersonColor').value } });
    await loadCore(); renderManage(); toast('Added');
  });

  // chore handlers
  view.querySelectorAll('.man-row[data-cid]').forEach((row) => {
    const cid = row.dataset.cid;
    row.querySelector('.save-chore').addEventListener('click', async () => {
      await api('/api/chores/' + cid, { method: 'PUT', body: {
        name: row.querySelector('[data-field=name]').value,
        icon: row.querySelector('[data-field=icon]').value,
        points: row.querySelector('[data-field=points]').value,
      }});
      await loadCore(); toast('Saved');
    });
    row.querySelector('.del-chore').addEventListener('click', async () => {
      if (!confirm('Delete this chore and its history?')) return;
      await api('/api/chores/' + cid, { method: 'DELETE' });
      await loadCore(); renderManage(); toast('Deleted');
    });
  });
  $('#addChore').addEventListener('click', async () => {
    const name = $('#newChoreName').value.trim();
    if (!name) return toast('Enter a chore name');
    await api('/api/chores', { method: 'POST', body: {
      name, icon: $('#newChoreIcon').value, points: $('#newChorePoints').value,
    }});
    await loadCore(); renderManage(); toast('Added');
  });
}

// =====================================================================
// shell / routing
// =====================================================================
const RENDERERS = { today: renderToday, month: renderMonth, stats: renderStats, manage: renderManage };

function updateHeader() {
  const title = $('#headerTitle');
  const prev = $('#prevBtn'), next = $('#nextBtn');
  if (state.tab === 'today') {
    const d = state.selDay, isToday = ymd(d) === ymd(new Date());
    title.textContent = isToday ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    prev.classList.remove('hidden'); next.classList.remove('hidden');
  } else if (state.tab === 'month' || state.tab === 'stats') {
    title.textContent = `${MONTHS[state.calMonth.getMonth()]} ${state.calMonth.getFullYear()}`;
    prev.classList.remove('hidden'); next.classList.remove('hidden');
  } else {
    title.textContent = 'Manage';
    prev.classList.add('hidden'); next.classList.add('hidden');
  }
}

function step(dir) {
  if (state.tab === 'today') {
    state.selDay.setDate(state.selDay.getDate() + dir);
    state.selDay = new Date(state.selDay);
  } else if (state.tab === 'month' || state.tab === 'stats') {
    state.calMonth.setMonth(state.calMonth.getMonth() + dir);
    state.calMonth = new Date(state.calMonth);
  } else return;
  render();
}

async function render() {
  updateHeader();
  try { await RENDERERS[state.tab](); }
  catch (e) { $('#view').innerHTML = `<div class="empty-msg">Error: ${esc(e.message)}</div>`; }
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  render();
}

document.querySelectorAll('.tab').forEach((t) =>
  t.addEventListener('click', () => switchTab(t.dataset.tab)));
$('#prevBtn').addEventListener('click', () => step(-1));
$('#nextBtn').addEventListener('click', () => step(1));

(async function init() {
  try {
    await loadCore();
    render();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty-msg">Could not load: ${esc(e.message)}</div>`;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
