'use strict';

const path = require('path');
const Database = require('better-sqlite3');

// DB location is configurable so it can live on a mounted volume (Docker).
// Defaults to chores.db next to this file for plain `npm start`.
const dbPath = process.env.DB_PATH || path.join(__dirname, 'chores.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS people (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    color      TEXT NOT NULL DEFAULT '#6c8cff',
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS chores (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    icon       TEXT NOT NULL DEFAULT '',
    points     INTEGER NOT NULL DEFAULT 1,
    active     INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS completions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    chore_id   INTEGER NOT NULL REFERENCES chores(id) ON DELETE CASCADE,
    person_id  INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,           -- 'YYYY-MM-DD'
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_completions_day ON completions(day);
  CREATE INDEX IF NOT EXISTS idx_completions_person ON completions(person_id);
`);

// ---- Seed defaults on first run -------------------------------------------
const peopleCount = db.prepare('SELECT COUNT(*) AS n FROM people').get().n;
if (peopleCount === 0) {
  const insPerson = db.prepare(
    'INSERT INTO people (name, color, sort_order) VALUES (?, ?, ?)'
  );
  insPerson.run('User 1', '#6c8cff', 0);
  insPerson.run('User 2', '#ff7eb6', 1);
}

const choreCount = db.prepare('SELECT COUNT(*) AS n FROM chores').get().n;
if (choreCount === 0) {
  const insChore = db.prepare(
    'INSERT INTO chores (name, icon, points, sort_order) VALUES (?, ?, ?, ?)'
  );
  const defaults = [
    ['Dishes', '🍽️', 2],
    ['Cooking', '🍳', 3],
    ['Take out bins', '🗑️', 1],
    ['Laundry', '🧺', 3],
    ['Hoovering', '🧹', 2],
    ['Bathroom clean', '🛁', 3],
    ['Tidy up', '🧽', 1],
    ['Food shop', '🛒', 2],
  ];
  defaults.forEach((c, i) => insChore.run(c[0], c[1], c[2], i));
}

module.exports = db;
