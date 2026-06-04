'use strict';

const path = require('path');
const express = require('express');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---- helpers --------------------------------------------------------------
const isMonth = (m) => /^\d{4}-\d{2}$/.test(m || '');
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

function wrap(handler) {
  return (req, res) => {
    try {
      handler(req, res);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  };
}

// ---- PEOPLE ---------------------------------------------------------------
app.get('/api/people', wrap((req, res) => {
  res.json(db.prepare('SELECT * FROM people ORDER BY sort_order, id').all());
}));

app.post('/api/people', wrap((req, res) => {
  const { name, color } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name required' });
  const max = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM people').get().m;
  const info = db.prepare(
    'INSERT INTO people (name, color, sort_order) VALUES (?, ?, ?)'
  ).run(name.trim(), color || '#6c8cff', max + 1);
  res.json(db.prepare('SELECT * FROM people WHERE id = ?').get(info.lastInsertRowid));
}));

app.put('/api/people/:id', wrap((req, res) => {
  const { name, color } = req.body;
  db.prepare('UPDATE people SET name = COALESCE(?, name), color = COALESCE(?, color) WHERE id = ?')
    .run(name ? name.trim() : null, color || null, req.params.id);
  res.json(db.prepare('SELECT * FROM people WHERE id = ?').get(req.params.id));
}));

app.delete('/api/people/:id', wrap((req, res) => {
  db.prepare('DELETE FROM people WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
}));

// ---- CHORES ---------------------------------------------------------------
app.get('/api/chores', wrap((req, res) => {
  res.json(db.prepare('SELECT * FROM chores ORDER BY sort_order, id').all());
}));

app.post('/api/chores', wrap((req, res) => {
  const { name, icon, points } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name required' });
  const max = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM chores').get().m;
  const info = db.prepare(
    'INSERT INTO chores (name, icon, points, sort_order) VALUES (?, ?, ?, ?)'
  ).run(name.trim(), icon || '', Number(points) || 1, max + 1);
  res.json(db.prepare('SELECT * FROM chores WHERE id = ?').get(info.lastInsertRowid));
}));

app.put('/api/chores/:id', wrap((req, res) => {
  const { name, icon, points, active } = req.body;
  db.prepare(`UPDATE chores SET
      name = COALESCE(?, name),
      icon = COALESCE(?, icon),
      points = COALESCE(?, points),
      active = COALESCE(?, active)
    WHERE id = ?`)
    .run(
      name ? name.trim() : null,
      icon === undefined ? null : icon,
      points === undefined ? null : Number(points),
      active === undefined ? null : (active ? 1 : 0),
      req.params.id
    );
  res.json(db.prepare('SELECT * FROM chores WHERE id = ?').get(req.params.id));
}));

app.delete('/api/chores/:id', wrap((req, res) => {
  db.prepare('DELETE FROM chores WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
}));

// ---- COMPLETIONS ----------------------------------------------------------
// Toggle: if a completion for (chore, person, day) exists, remove it; else add.
app.post('/api/toggle', wrap((req, res) => {
  const { choreId, personId, day } = req.body;
  if (!isDay(day)) return res.status(400).json({ error: 'Bad day' });
  const existing = db.prepare(
    'SELECT id FROM completions WHERE chore_id = ? AND person_id = ? AND day = ?'
  ).get(choreId, personId, day);
  if (existing) {
    db.prepare('DELETE FROM completions WHERE id = ?').run(existing.id);
    res.json({ done: false });
  } else {
    db.prepare('INSERT INTO completions (chore_id, person_id, day) VALUES (?, ?, ?)')
      .run(choreId, personId, day);
    res.json({ done: true });
  }
}));

// "Together": toggle a chore as done by EVERYONE for the day.
// If all active people already have it -> clear it for all; otherwise fill in
// the missing people so the whole household gets credit.
app.post('/api/toggle-together', wrap((req, res) => {
  const { choreId, day } = req.body;
  if (!isDay(day)) return res.status(400).json({ error: 'Bad day' });
  const people = db.prepare('SELECT id FROM people').all();
  if (!people.length) return res.json({ done: false });
  const have = db.prepare(
    'SELECT person_id FROM completions WHERE chore_id = ? AND day = ?'
  ).all(choreId, day).map((r) => r.person_id);
  const allHave = people.every((p) => have.includes(p.id));
  if (allHave) {
    db.prepare('DELETE FROM completions WHERE chore_id = ? AND day = ?').run(choreId, day);
    res.json({ done: false });
  } else {
    const ins = db.prepare('INSERT INTO completions (chore_id, person_id, day) VALUES (?, ?, ?)');
    const tx = db.transaction(() => {
      people.forEach((p) => { if (!have.includes(p.id)) ins.run(choreId, p.id, day); });
    });
    tx();
    res.json({ done: true });
  }
}));

// All completions for a given day
app.get('/api/day/:day', wrap((req, res) => {
  if (!isDay(req.params.day)) return res.status(400).json({ error: 'Bad day' });
  res.json(db.prepare(
    'SELECT chore_id, person_id FROM completions WHERE day = ?'
  ).all(req.params.day));
}));

// All completions for a month (joined with points), for calendar + stats
app.get('/api/month/:month', wrap((req, res) => {
  if (!isMonth(req.params.month)) return res.status(400).json({ error: 'Bad month' });
  const rows = db.prepare(`
    SELECT c.day, c.chore_id, c.person_id, ch.points, ch.name AS chore_name
    FROM completions c
    JOIN chores ch ON ch.id = c.chore_id
    WHERE c.day LIKE ?
  `).all(req.params.month + '-%');
  res.json(rows);
}));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Chore tracker running at http://0.0.0.0:${PORT}`);
});
