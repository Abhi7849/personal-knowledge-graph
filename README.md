# Personal Knowledge Graph 🕸️

Write notes — and watch them connect themselves.

Most note apps make you organize everything by hand. This one reads what you
write and builds the connections for you: **Capitalized Phrases** become
entities, `#hashtags` become tags, and `[[Wiki Links]]` point at other notes.
Notes that share an entity or a tag — or link to each other — are joined in an
interactive force-directed graph you can drag, zoom and explore.

No account, no server, no build step, no dependencies. Your notes live in your
browser's `localStorage` and never leave your machine.

## Features

- **Notes editor** — create, edit and delete notes with title, body and
  comma-separated tags. `Ctrl/Cmd + S` saves; unsaved changes are flagged and
  you are warned before discarding them.
- **Automatic entity extraction** — as you type, the editor shows the entities
  it detected: capitalized phrases (`Ada Lovelace`, `Machine Learning`),
  acronyms (`NASA`), CamelCase names (`NumPy`, `JavaScript`), `#hashtags`,
  and `[[wiki links]]` (including `[[Target|alias]]` form).
- **Automatic linking** — two notes are linked when they share an entity,
  share a tag, or one wiki-links to the other's title. Every link remembers
  *why* it exists, and stronger links (more shared reasons) pull notes closer
  in the graph.
- **Interactive graph** — a hand-written force-directed layout on `<canvas>`
  (repulsion + springs + centre gravity, no libraries):
  - drag nodes to rearrange them,
  - scroll to zoom (toward your cursor), drag empty space to pan,
    pinch to zoom on touch screens,
  - click a node to open that note,
  - the selected note's neighbours and links are highlighted, the rest dims,
  - node size grows with its number of connections; orphans are grey.
- **Search & filter** — full-text search across title, body, tags and
  entities (all words must match; title hits rank first), plus a tag filter
  with clickable tag chips.
- **Stats** — note / entity / link / tag counts, average connections,
  most-connected notes, orphan notes (no links yet), top entities, and
  unresolved `[[wiki links]]` — with one click to create the missing note.
- **Persistence** — notes are saved to `localStorage` and restored on reload.
  First visit loads six sample notes (including one deliberate orphan) so the
  graph is alive immediately.
- **Import / export** — export all notes as JSON (full backup, re-importable)
  or as a single Markdown document; import JSON from a previous export
  (a bare array of notes also works). Invalid files are rejected with a
  clear message instead of corrupting your data.

## How linking works

| Signal in your text        | Example              | Effect                                  |
| --------------------------- | -------------------- | --------------------------------------- |
| Capitalized phrase          | `Machine Learning`   | Entity; shared entities link notes      |
| Hashtag or Tags field       | `#ai`, `ai, study`   | Tag; shared tags link notes             |
| Wiki link                   | `[[Python for Data]]`| Direct link to the note with that title |

Entity extraction is a transparent heuristic, not an ML model: it mines the
note **body** (titles are capitalized by convention, so mining them would
invent noise), skips common sentence openers (`The`, `Start`, `See`, …), and
treats wiki-link targets as entities too. It will occasionally catch a phrase
that is not really an entity — that only matters if the same phrase appears in
another note, in which case you probably *did* mean the connection.

## Run it

Just open `index.html` in a browser — that's it. Or serve the folder:

```bash
# any static server works, e.g.
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Tests

The core logic is pure and runs in Node with the built-in test runner —
no packages to install:

```bash
node --test tests/logic.test.js
```

## Architecture

```
personal-knowledge-graph/
├── index.html          # page structure (three panels: list / editor / graph+stats)
├── styles.css          # all styling, responsive grid, no frameworks
├── logic.js            # pure logic — no DOM, no storage
├── app.js              # UI: state, localStorage, DOM rendering, canvas graph
└── tests/
    └── logic.test.js   # node:test suite for logic.js
```

- **`logic.js`** is the brain and the only place decisions are made: entity
  extraction, graph building (via inverted indexes, so only notes that share
  a key are ever paired), ranked search, stats, Markdown/JSON
  serialization, and the seed notes. It is a UMD-style module: in the browser
  it exposes `window.PKGLogic`; in Node it is `require()`-able, which is how
  the tests exercise the exact code the UI runs.
- **`app.js`** is a thin shell over it: it owns the note list state,
  `localStorage` persistence, DOM rendering (using `textContent`, so note
  text can never inject HTML), import/export downloads, and the canvas
  force-directed graph with drag / pan / zoom / pinch.
- **Data model** — a note is `{ id, title, body, tags[], createdAt, updatedAt }`.
  Entities, links and stats are always *derived* from the notes, never stored,
  so they can never drift out of sync with the text.

## Limitations

- Entity extraction is heuristic (see above) — it favours recall over
  precision and only understands capitalized phrases, hashtags and wiki links.
- Notes are stored per-browser in `localStorage` (~5 MB typical quota);
  export JSON regularly for backup or to move between machines. There is no
  sync.
- Graph physics is O(n²) repulsion, which is comfortable for hundreds of
  notes but not tens of thousands.
- Search is substring-based (no stemming or fuzzy matching).

## License

[MIT](LICENSE) © 2026 Abhishek Pradhan G
