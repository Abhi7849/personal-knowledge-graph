/**
 * logic.js — pure, dependency-free logic for Personal Knowledge Graph.
 * Works in the browser (window.PKGLogic) and in Node (module.exports),
 * so the same code the UI uses is directly unit-testable.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PKGLogic = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const STOP_PHRASES = new Set([
    'the', 'this', 'that', 'it', 'i', 'a', 'an', 'in', 'on', 'for', 'and',
    'but', 'if', 'when', 'my', 'we', 'you', 'he', 'she', 'they', 'there',
    'here', 'what', 'why', 'how', 'today', 'tomorrow', 'yesterday', 'note',
    'notes', 'example', 'remember', 'also', 'then', 'so', 'as', 'at', 'by',
    'to', 'of', 'is', 'are', 'was', 'be', 'do', 'does', 'can', 'will',
    // Common sentence openers / imperatives that are not entities.
    'start', 'see', 'build', 'builds', 'link', 'links', 'later', 'finish',
    'no', 'yes', 'first', 'second', 'third', 'next', 'finally', 'however',
    'therefore', 'meanwhile', 'overall', 'use', 'using', 'try', 'check',
    'read', 'write', 'make', 'keep', 'add', 'get', 'go', 'look', 'think',
    'about', 'with', 'from', 'into', 'over', 'under', 'after', 'before',
    'during', 'through', 'between', 'without', 'within', 'upon', 'per',
  ]);

  function normalizeTag(tag) {
    return String(tag == null ? '' : tag)
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function parseTagsInput(input) {
    const raw = Array.isArray(input) ? input : String(input || '').split(/[,\n]/);
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      const tag = normalizeTag(item);
      if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); }
    }
    return out;
  }

  function extractHashtags(text) {
    // A hashtag must not be glued to a word ("a#b" is not a tag).
    const found = [];
    const re = /(?:^|[^\w#])#([A-Za-z][A-Za-z0-9_-]*)/g;
    let m;
    const src = String(text || '');
    while ((m = re.exec(src)) !== null) found.push(m[1]);
    return parseTagsInput(found);
  }

  function extractWikiLinks(text) {
    const out = [];
    const seen = new Set();
    const re = /\[\[([^\[\]|]+)(?:\|[^\]]*)?\]\]/g;
    let m;
    const src = String(text || '');
    while ((m = re.exec(src)) !== null) {
      const title = m[1].trim().replace(/\s+/g, ' ');
      const key = title.toLowerCase();
      if (title && !seen.has(key)) { seen.add(key); out.push(title); }
    }
    return out;
  }

  /**
   * Capitalized phrases: "Ada Lovelace", "Machine Learning", "NASA".
   * A lone capitalized word is kept only when it is not a common
   * sentence-opener (so "The cat" yields nothing, "Paris is…" yields Paris
   * only if Paris is not in the stop list — it is not).
   */
  function extractCapitalizedPhrases(text) {
    // Strip wiki links and hashtags first: they are extracted separately
    // and would otherwise double-count as entities.
    const cleaned = String(text || '')
      .replace(/\[\[[^\]]*\]\]/g, ' ')
      .replace(/#[A-Za-z][A-Za-z0-9_-]*/g, ' ')
      // A line break ends a phrase; without this, phrases merge across lines.
      .replace(/\n+/g, '. ');
    const word = "(?:[A-Z][a-z]+(?:[A-Z][a-z]+)+|[A-Z][a-z]+(?:['-][A-Z]?[a-z]+)?|[A-Z]{2,})";
    const re = new RegExp('\\b' + word + '(?:[ \\t]+(?:' + word + '|of|the|de|van|von))*\\b', 'g');
    const out = [];
    const seen = new Set();
    let m;
    while ((m = re.exec(cleaned)) !== null) {
      let phrase = m[0].trim().replace(/\s+/g, ' ');
      // Trim trailing connector words swallowed by the pattern.
      phrase = phrase.replace(/\s+(of|the|de|van|von)$/i, '');
      const words = phrase.split(' ');
      // Drop a leading stop word from a longer phrase ("The Paris" -> "Paris").
      while (words.length > 1 && STOP_PHRASES.has(words[0].toLowerCase())) words.shift();
      phrase = words.join(' ');
      if (!phrase) continue;
      if (words.length === 1 && STOP_PHRASES.has(phrase.toLowerCase())) continue;
      if (phrase.length < 2) continue;
      const key = phrase.toLowerCase();
      if (!seen.has(key)) { seen.add(key); out.push(phrase); }
    }
    return out;
  }

  function extractEntities(note) {
    const title = note && note.title ? String(note.title) : '';
    const body = note && note.body ? String(note.body) : '';
    const text = title + '\n' + body;
    const hashtags = extractHashtags(text);
    const wikiLinks = extractWikiLinks(text);
    // Capitalized phrases come from the body only: titles are capitalized
    // by convention, so mining them would invent noisy entities.
    const capitalized = extractCapitalizedPhrases(body);
    const tags = parseTagsInput([...(note && note.tags ? note.tags : []), ...hashtags]);
    // Entities = capitalized phrases + wiki-link targets (deduped, case-insensitive).
    const seen = new Set();
    const entities = [];
    for (const e of [...capitalized, ...wikiLinks]) {
      const key = e.toLowerCase();
      if (!seen.has(key)) { seen.add(key); entities.push(e); }
    }
    return { entities, hashtags, wikiLinks, tags };
  }

  let idCounter = 0;
  function makeId(now) {
    idCounter += 1;
    const stamp = (typeof now === 'number' ? now : Date.now()).toString(36);
    return 'n-' + stamp + '-' + idCounter.toString(36) +
      Math.floor(Math.random() * 1e6).toString(36);
  }

  function createNote(partial, now) {
    const p = partial || {};
    const ts = typeof now === 'number' ? now : Date.now();
    return {
      id: p.id ? String(p.id) : makeId(ts),
      title: String(p.title || 'Untitled').trim() || 'Untitled',
      body: String(p.body || ''),
      tags: parseTagsInput(p.tags || []),
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : ts,
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : ts,
    };
  }

  function sanitizeNotes(input) {
    if (!Array.isArray(input)) throw new Error('Expected an array of notes.');
    const seenIds = new Set();
    return input.map(function (raw, i) {
      if (!raw || typeof raw !== 'object') {
        throw new Error('Note at index ' + i + ' is not an object.');
      }
      const note = createNote(raw);
      if (seenIds.has(note.id)) note.id = makeId();
      seenIds.add(note.id);
      return note;
    });
  }

  /**
   * Build the note graph. Two notes are linked when they share an entity,
   * share a tag, or one wiki-links to the other's title. Edge weight is
   * the number of distinct reasons; every reason is kept for display.
   */
  function buildGraph(notes) {
    const list = (notes || []).map(function (n) { return createNote(n); });
    const extracted = new Map(list.map(function (n) { return [n.id, extractEntities(n)]; }));
    const byTitle = new Map(list.map(function (n) { return [n.title.toLowerCase(), n]; }));

    const edgeMap = new Map(); // "a|b" (sorted ids) -> edge
    function addReason(aId, bId, type, value) {
      if (aId === bId) return;
      const key = aId < bId ? aId + '|' + bId : bId + '|' + aId;
      let edge = edgeMap.get(key);
      if (!edge) {
        const parts = key.split('|');
        edge = { source: parts[0], target: parts[1], weight: 0, reasons: [] };
        edgeMap.set(key, edge);
      }
      const dup = edge.reasons.some(function (r) {
        return r.type === type && r.value.toLowerCase() === String(value).toLowerCase();
      });
      if (!dup) { edge.reasons.push({ type: type, value: value }); edge.weight += 1; }
    }

    // Shared entities and shared tags, via inverted indexes (no O(n^2) scan
    // of note pairs — only notes sharing a key are ever paired).
    function linkShared(keyOf, type) {
      const index = new Map(); // key -> [noteIds]
      for (const note of list) {
        for (const value of keyOf(extracted.get(note.id))) {
          const k = value.toLowerCase();
          if (!index.has(k)) index.set(k, { value: value, ids: [] });
          index.get(k).ids.push(note.id);
        }
      }
      for (const entry of index.values()) {
        for (let i = 0; i < entry.ids.length; i++) {
          for (let j = i + 1; j < entry.ids.length; j++) {
            addReason(entry.ids[i], entry.ids[j], type, entry.value);
          }
        }
      }
      return index;
    }

    const entityIndex = linkShared(function (e) { return e.entities; }, 'entity');
    const tagIndex = linkShared(function (e) { return e.tags; }, 'tag');

    const unresolvedWikiLinks = [];
    for (const note of list) {
      for (const targetTitle of extracted.get(note.id).wikiLinks) {
        const target = byTitle.get(targetTitle.toLowerCase());
        if (target) addReason(note.id, target.id, 'wiki', target.title);
        else unresolvedWikiLinks.push({ fromId: note.id, fromTitle: note.title, target: targetTitle });
      }
    }

    const edges = Array.from(edgeMap.values())
      .sort(function (a, b) { return b.weight - a.weight; });
    const degree = new Map(list.map(function (n) { return [n.id, 0]; }));
    for (const e of edges) {
      degree.set(e.source, degree.get(e.source) + 1);
      degree.set(e.target, degree.get(e.target) + 1);
    }

    const nodes = list.map(function (n) {
      const ex = extracted.get(n.id);
      return {
        id: n.id, title: n.title, degree: degree.get(n.id),
        tags: ex.tags, entities: ex.entities, wikiLinks: ex.wikiLinks,
      };
    });

    return {
      nodes: nodes,
      edges: edges,
      entityIndex: entityIndex,
      tagIndex: tagIndex,
      unresolvedWikiLinks: unresolvedWikiLinks,
    };
  }

  function neighborsOf(graph, noteId) {
    const out = new Set();
    for (const e of (graph && graph.edges) || []) {
      if (e.source === noteId) out.add(e.target);
      if (e.target === noteId) out.add(e.source);
    }
    return out;
  }

  /**
   * Full-text search: every query token must match (AND). Title hits rank
   * above tag/entity hits, which rank above body hits. Optional tag filter.
   */
  function searchNotes(notes, query, tagFilter) {
    const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const wantedTag = tagFilter ? normalizeTag(tagFilter) : '';
    const scored = [];
    for (const raw of notes || []) {
      const note = createNote(raw);
      const ex = extractEntities(note);
      if (wantedTag && ex.tags.indexOf(wantedTag) === -1) continue;
      const title = note.title.toLowerCase();
      const body = note.body.toLowerCase();
      const tagText = ex.tags.join(' ');
      const entityText = ex.entities.join(' ').toLowerCase();
      let score = 0;
      let matched = true;
      for (const tok of tokens) {
        if (title.indexOf(tok) !== -1) score += 5;
        else if (tagText.indexOf(tok) !== -1 || entityText.indexOf(tok) !== -1) score += 3;
        else if (body.indexOf(tok) !== -1) score += 1;
        else { matched = false; break; }
      }
      if (matched) scored.push({ note: note, score: score });
    }
    scored.sort(function (a, b) {
      return b.score - a.score || b.note.updatedAt - a.note.updatedAt;
    });
    return scored.map(function (s) { return s.note; });
  }

  function topCounts(index, limit) {
    return Array.from(index.values())
      .map(function (e) { return { value: e.value, count: e.ids.length }; })
      .sort(function (a, b) { return b.count - a.count || a.value.localeCompare(b.value); })
      .slice(0, limit || 8);
  }

  function computeStats(notes, graph) {
    const list = notes || [];
    const g = graph || buildGraph(list);
    const orphans = g.nodes.filter(function (n) { return n.degree === 0; });
    const mostConnected = g.nodes.slice()
      .sort(function (a, b) { return b.degree - a.degree || a.title.localeCompare(b.title); })
      .slice(0, 5)
      .map(function (n) { return { id: n.id, title: n.title, degree: n.degree }; });
    return {
      noteCount: list.length,
      entityCount: g.entityIndex.size,
      tagCount: g.tagIndex.size,
      linkCount: g.edges.length,
      averageDegree: list.length
        ? Math.round((g.edges.length * 2 / list.length) * 100) / 100 : 0,
      orphanNotes: orphans.map(function (n) { return { id: n.id, title: n.title }; }),
      mostConnected: mostConnected,
      topEntities: topCounts(g.entityIndex, 8),
      topTags: topCounts(g.tagIndex, 8),
      unresolvedWikiLinks: g.unresolvedWikiLinks,
    };
  }

  function noteToMarkdown(note) {
    const n = createNote(note);
    const ex = extractEntities(n);
    const lines = ['# ' + n.title, ''];
    if (ex.tags.length) lines.push('Tags: ' + ex.tags.map(function (t) { return '#' + t; }).join(' '), '');
    if (n.body.trim()) lines.push(n.body.trim(), '');
    if (ex.entities.length) lines.push('Entities: ' + ex.entities.join(', '), '');
    return lines.join('\n');
  }

  function notesToMarkdown(notes) {
    const list = (notes || []).map(function (n) { return createNote(n); });
    const header = '# Personal Knowledge Graph Export\n\n' +
      list.length + ' note' + (list.length === 1 ? '' : 's') + '\n';
    if (!list.length) return header;
    return header + '\n---\n\n' + list.map(noteToMarkdown).join('\n---\n\n');
  }

  function exportJSON(notes) {
    return JSON.stringify({
      app: 'personal-knowledge-graph',
      version: 1,
      exportedAt: new Date().toISOString(),
      notes: (notes || []).map(function (n) { return createNote(n); }),
    }, null, 2);
  }

  function parseImportJSON(text) {
    let data;
    try { data = JSON.parse(String(text)); }
    catch (err) { throw new Error('That file is not valid JSON.'); }
    const raw = Array.isArray(data) ? data : data && data.notes;
    if (!Array.isArray(raw)) {
      throw new Error('JSON must be an array of notes or an object with a "notes" array.');
    }
    return sanitizeNotes(raw);
  }

  function seedNotes(now) {
    const base = typeof now === 'number' ? now : Date.now();
    const day = 86400000;
    const seeds = [
      ['Machine Learning Basics',
        'Machine Learning lets computers learn patterns from data. ' +
        'Start with Linear Regression, then move to Neural Networks. ' +
        'See [[Python for Data]] for the tools. #ai #learning',
        ['ai', 'study']],
      ['Python for Data',
        'Python with NumPy and Pandas is the everyday toolkit for Machine Learning. ' +
        'Jupyter Notebooks make experiments easy to repeat. #python #data',
        ['python', 'data']],
      ['Neural Networks',
        'Neural Networks stack layers of simple units. Deep Learning is the ' +
        'large-scale version, powered by PyTorch and lots of data. ' +
        'Builds on [[Machine Learning Basics]]. #ai',
        ['ai', 'deep-learning']],
      ['Reading List',
        'Finish Deep Work by Cal Newport, then revisit notes on Machine Learning. ' +
        'Ada Lovelace wrote the first algorithm — worth a biography. #books',
        ['books', 'learning']],
      ['Project Ideas',
        'Build a Personal Knowledge Graph in JavaScript with a canvas graph. ' +
        'Later: a habit tracker in Python. Links ideas from [[Reading List]]. #projects',
        ['projects', 'javascript']],
      ['Travel Wishlist',
        'Kyoto in spring, Reykjavik for the Northern Lights, and Lisbon for food. ' +
        'No tech here — just places. #travel',
        ['travel']],
    ];
    return seeds.map(function (s, i) {
      return createNote(
        { id: 'seed-' + (i + 1), title: s[0], body: s[1], tags: s[2],
          createdAt: base - (seeds.length - i) * day,
          updatedAt: base - (seeds.length - i) * day },
        base
      );
    });
  }

  return {
    normalizeTag: normalizeTag,
    parseTagsInput: parseTagsInput,
    extractHashtags: extractHashtags,
    extractWikiLinks: extractWikiLinks,
    extractCapitalizedPhrases: extractCapitalizedPhrases,
    extractEntities: extractEntities,
    createNote: createNote,
    sanitizeNotes: sanitizeNotes,
    buildGraph: buildGraph,
    neighborsOf: neighborsOf,
    searchNotes: searchNotes,
    computeStats: computeStats,
    noteToMarkdown: noteToMarkdown,
    notesToMarkdown: notesToMarkdown,
    exportJSON: exportJSON,
    parseImportJSON: parseImportJSON,
    seedNotes: seedNotes,
  };
});
