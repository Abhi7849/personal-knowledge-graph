'use strict';
/** Run with: node --test tests/logic.test.js   (or: node tests/logic.test.js) */
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

const note = (id, title, body, tags) =>
  L.createNote({ id, title, body, tags: tags || [], createdAt: 1, updatedAt: 1 });

test('normalizeTag and parseTagsInput clean and dedupe tags', () => {
  assert.equal(L.normalizeTag(' #Machine Learning '), 'machine-learning');
  assert.deepEqual(L.parseTagsInput('AI, ai, #Deep_Learning,, python'),
    ['ai', 'deep-learning', 'python']);
  assert.deepEqual(L.parseTagsInput(['One', 'one', 'Two']), ['one', 'two']);
  assert.deepEqual(L.parseTagsInput(''), []);
});

test('extractHashtags finds hashtags, ignoring plain hashes', () => {
  assert.deepEqual(
    L.extractHashtags('Learning #AI and #machine-learning, not #123 or a#b'),
    ['ai', 'machine-learning']);
});

test('extractWikiLinks handles aliases and dedupes', () => {
  assert.deepEqual(
    L.extractWikiLinks('See [[Python for Data]] and [[Neural Networks|NN]] and [[Python for Data]]'),
    ['Python for Data', 'Neural Networks']);
  assert.deepEqual(L.extractWikiLinks('no links [here]'), []);
});

test('extractCapitalizedPhrases finds names, acronyms and CamelCase', () => {
  const found = L.extractCapitalizedPhrases(
    'The cat sat. Ada Lovelace used NumPy and JavaScript in London. NASA agreed.');
  assert.deepEqual(found, ['Ada Lovelace', 'NumPy', 'JavaScript', 'London', 'NASA']);
});

test('extractCapitalizedPhrases does not merge across lines or keep openers', () => {
  assert.deepEqual(
    L.extractCapitalizedPhrases('Start with Python\nSee the Docs page'),
    ['Python', 'Docs']);
});

test('extractEntities merges body entities, wiki targets, field tags and hashtags', () => {
  const ex = L.extractEntities(note('a', 'My Title Words',
    'About Machine Learning. See [[Other Note]]. #ai', ['Study']));
  assert.ok(ex.entities.includes('Machine Learning'));
  assert.ok(ex.entities.includes('Other Note'));
  assert.ok(!ex.entities.includes('My Title Words'), 'title words are not mined');
  assert.deepEqual(ex.tags, ['study', 'ai']);
  assert.deepEqual(ex.wikiLinks, ['Other Note']);
});

test('buildGraph links notes by shared entity, tag and wiki link with reasons', () => {
  const notes = [
    note('a', 'Alpha', 'Machine Learning is fun. See [[Beta]]. #ai'),
    note('b', 'Beta', 'Machine Learning again. #ai'),
    note('c', 'Gamma', 'Completely unrelated travel notes. #travel'),
  ];
  const graph = L.buildGraph(notes);
  assert.equal(graph.edges.length, 1);
  const edge = graph.edges[0];
  assert.deepEqual([edge.source, edge.target], ['a', 'b']);
  assert.equal(edge.weight, 3, 'entity + tag + wiki');
  assert.deepEqual(edge.reasons.map((r) => r.type).sort(), ['entity', 'tag', 'wiki']);
  const degree = Object.fromEntries(graph.nodes.map((n) => [n.id, n.degree]));
  assert.deepEqual(degree, { a: 1, b: 1, c: 0 });
  assert.deepEqual([...L.neighborsOf(graph, 'a')], ['b']);
  assert.equal(L.neighborsOf(graph, 'c').size, 0);
});

test('buildGraph reports unresolved wiki links and never self-links', () => {
  const graph = L.buildGraph([note('a', 'Alpha', 'Links to [[Alpha]] and [[Missing Note]].')]);
  assert.equal(graph.edges.length, 0);
  assert.deepEqual(graph.unresolvedWikiLinks,
    [{ fromId: 'a', fromTitle: 'Alpha', target: 'Missing Note' }]);
});

test('searchNotes is AND full-text, title-ranked, with tag filter', () => {
  const notes = [
    note('a', 'Machine Learning', 'basics', ['ai']),
    note('b', 'Cooking', 'machine learning in the kitchen', ['food']),
    note('c', 'Machine Tools', 'learning to weld', ['diy']),
  ];
  assert.deepEqual(L.searchNotes(notes, 'machine learning').map((n) => n.id),
    ['a', 'c', 'b'], 'title match first, then split title/body, then body only');
  assert.deepEqual(L.searchNotes(notes, 'machine', 'food').map((n) => n.id), ['b']);
  assert.deepEqual(L.searchNotes(notes, 'nonexistent'), []);
  assert.equal(L.searchNotes(notes, '').length, 3);
});

test('computeStats counts, orphans and most connected', () => {
  const notes = L.seedNotes(1700000000000);
  const stats = L.computeStats(notes);
  assert.equal(stats.noteCount, 6);
  assert.equal(stats.linkCount, 6);
  assert.ok(stats.entityCount > 10);
  assert.equal(stats.averageDegree, 2);
  assert.deepEqual(stats.orphanNotes.map((n) => n.title), ['Travel Wishlist']);
  assert.equal(stats.mostConnected[0].degree, 3);
  assert.ok(stats.topEntities.some((e) => e.value === 'Machine Learning' && e.count === 3));
  assert.deepEqual(stats.unresolvedWikiLinks, []);
});

test('seed notes form a connected graph plus one deliberate orphan', () => {
  const graph = L.buildGraph(L.seedNotes(1700000000000));
  assert.equal(graph.nodes.filter((n) => n.degree === 0).length, 1);
  assert.ok(graph.edges.every((e) => e.weight >= 1 && e.reasons.length === e.weight));
});

test('JSON export/import round-trips and rejects bad input', () => {
  const notes = L.seedNotes(1700000000000);
  const restored = L.parseImportJSON(L.exportJSON(notes));
  assert.deepEqual(restored.map((n) => n.id), notes.map((n) => n.id));
  assert.deepEqual(restored.map((n) => n.title), notes.map((n) => n.title));
  // A bare array is also accepted.
  assert.equal(L.parseImportJSON(JSON.stringify(notes)).length, 6);
  assert.throws(() => L.parseImportJSON('not json'), /not valid JSON/);
  assert.throws(() => L.parseImportJSON('{"nope":1}'), /notes/);
  assert.throws(() => L.parseImportJSON('[42]'), /not an object/);
});

test('sanitizeNotes renames duplicate ids instead of colliding', () => {
  const cleaned = L.sanitizeNotes([
    { id: 'x', title: 'One', body: '' },
    { id: 'x', title: 'Two', body: '' },
  ]);
  assert.notEqual(cleaned[0].id, cleaned[1].id);
});

test('Markdown export contains titles, tags, body and entities', () => {
  const md = L.notesToMarkdown([
    note('a', 'Alpha', 'About Machine Learning.', ['ai']),
    note('b', 'Beta', 'Second body.', []),
  ]);
  assert.match(md, /^# Personal Knowledge Graph Export/);
  assert.match(md, /# Alpha/);
  assert.match(md, /Tags: #ai/);
  assert.match(md, /Entities: Machine Learning/);
  assert.match(md, /---/);
  assert.match(L.notesToMarkdown([]), /0 notes/);
});

test('createNote fills defaults', () => {
  const n = L.createNote({}, 1234);
  assert.equal(n.title, 'Untitled');
  assert.equal(n.body, '');
  assert.deepEqual(n.tags, []);
  assert.equal(n.createdAt, 1234);
  assert.ok(n.id.length > 0);
});
