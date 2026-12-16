-- Content error reports from the lesson screen (see reports.mjs for the fields)
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  lang TEXT NOT NULL,
  unit INTEGER,
  mode TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  context TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'unknown'
);
