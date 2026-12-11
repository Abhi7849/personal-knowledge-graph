/**
 * app.js — UI layer. All graph/search/stats logic lives in logic.js
 * (window.PKGLogic); this file owns state, localStorage, DOM and canvas.
 */
(function () {
  'use strict';
  var L = window.PKGLogic;
  var STORAGE_KEY = 'personal-knowledge-graph.notes.v1';

  var els = {};
  [
    'statusMessage', 'newNoteBtn', 'searchInput', 'tagFilter', 'tagChips',
    'noteList', 'emptyListMessage', 'editorHeading', 'saveState', 'noteTitle',
    'noteTags', 'noteBody', 'saveNoteBtn', 'deleteNoteBtn', 'entityPreview',
    'tagPreview', 'wikiPreview', 'connectionPreview', 'graphCanvas',
    'resetViewBtn', 'statNotes', 'statEntities', 'statLinks', 'statTags',
    'statAvgDegree', 'statOrphans', 'mostConnectedList', 'orphanList',
    'topEntities', 'unresolvedList', 'exportJsonBtn', 'exportMdBtn',
    'importFile', 'resetSeedBtn',
  ].forEach(function (id) { els[id] = document.getElementById(id); });

  var notes = loadNotes();
  var selectedId = notes.length ? notes[0].id : null;
  var dirty = false;
  var graph = L.buildGraph(notes);

  /* ---------------- persistence ---------------- */

  function loadNotes() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        var seeds = L.seedNotes();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeds));
        return seeds;
      }
      return L.sanitizeNotes(JSON.parse(raw));
    } catch (err) {
      // Corrupt storage or storage unavailable: start from samples in memory.
      return L.seedNotes();
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
      return true;
    } catch (err) {
      setStatus('Could not save to localStorage (it may be full or blocked). Export JSON to keep a backup.');
      return false;
    }
  }

  var statusTimer = null;
  function setStatus(message) {
    els.statusMessage.textContent = message || '';
    if (statusTimer) window.clearTimeout(statusTimer);
    if (message) {
      statusTimer = window.setTimeout(function () {
        els.statusMessage.textContent = '';
      }, 5000);
    }
  }

  /* ---------------- helpers ---------------- */

  function selectedNote() {
    return notes.find(function (n) { return n.id === selectedId; }) || null;
  }

  function draftNote() {
    var current = selectedNote();
    return L.createNote({
      id: current ? current.id : 'draft',
      title: els.noteTitle.value.trim() || 'Untitled',
      body: els.noteBody.value,
      tags: L.parseTagsInput(els.noteTags.value),
      createdAt: current ? current.createdAt : Date.now(),
      updatedAt: current ? current.updatedAt : Date.now(),
    });
  }

  function confirmDiscardIfDirty() {
    return !dirty || window.confirm('You have unsaved changes. Discard them?');
  }

  function formatDate(ts) {
    return new Date(ts).toLocaleDateString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
    });
  }

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------------- rendering ---------------- */

  function renderAll() {
    graph = L.buildGraph(notes);
    renderTagControls();
    renderList();
    renderStats();
    graphView.sync(graph, selectedId);
    renderPreview();
  }

  function renderTagControls() {
    var allTags = Array.from(graph.tagIndex.values())
      .map(function (e) { return e.value; })
      .sort();
    var current = els.tagFilter.value;
    els.tagFilter.innerHTML = '';
    var all = document.createElement('option');
    all.value = '';
    all.textContent = 'All tags';
    els.tagFilter.appendChild(all);
    allTags.forEach(function (tag) {
      var opt = document.createElement('option');
      opt.value = tag;
      opt.textContent = '#' + tag;
      els.tagFilter.appendChild(opt);
    });
    els.tagFilter.value = allTags.indexOf(current) !== -1 ? current : '';

    els.tagChips.innerHTML = '';
    allTags.forEach(function (tag) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (els.tagFilter.value === tag ? ' active' : '');
      chip.textContent = '#' + tag;
      chip.addEventListener('click', function () {
        els.tagFilter.value = els.tagFilter.value === tag ? '' : tag;
        renderTagControls();
        renderList();
      });
      els.tagChips.appendChild(chip);
    });
  }

  function renderList() {
    var visible = L.searchNotes(notes, els.searchInput.value, els.tagFilter.value);
    var degreeById = new Map(graph.nodes.map(function (n) { return [n.id, n.degree]; }));
    els.noteList.innerHTML = '';
    els.emptyListMessage.hidden = visible.length !== 0;
    visible.forEach(function (note) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'note-item' + (note.id === selectedId ? ' active' : '');

      var title = document.createElement('span');
      title.className = 'note-title';
      title.textContent = note.title;

      var meta = document.createElement('span');
      meta.className = 'note-meta';
      var degree = degreeById.get(note.id) || 0;
      meta.textContent = formatDate(note.updatedAt) + ' · ' +
        degree + ' connection' + (degree === 1 ? '' : 's') +
        (note.tags.length ? ' · ' + note.tags.map(function (t) { return '#' + t; }).join(' ') : '');

      var snippet = document.createElement('span');
      snippet.className = 'note-snippet';
      snippet.textContent = note.body.replace(/\s+/g, ' ').trim() || '(empty note)';

      btn.append(title, meta, snippet);
      btn.addEventListener('click', function () { openNote(note.id); });
      li.appendChild(btn);
      els.noteList.appendChild(li);
    });
  }

  function fillEditor(note) {
    els.noteTitle.value = note ? note.title : '';
    els.noteTags.value = note ? note.tags.join(', ') : '';
    els.noteBody.value = note ? note.body : '';
    els.editorHeading.textContent = note ? 'Edit note' : 'New note';
    els.deleteNoteBtn.disabled = !note;
    dirty = false;
    els.saveState.textContent = note ? 'Saved · ' + formatDate(note.updatedAt) : '';
    renderPreview();
  }

  function renderPreview() {
    var draft = draftNote();
    var ex = L.extractEntities(draft);
    els.entityPreview.textContent = ex.entities.length ? ex.entities.join(', ') : '—';
    els.tagPreview.textContent = ex.tags.length
      ? ex.tags.map(function (t) { return '#' + t; }).join(' ') : '—';
    els.wikiPreview.textContent = ex.wikiLinks.length
      ? ex.wikiLinks.map(function (t) { return '[[' + t + ']]'; }).join(' ') : '—';

    // Preview connections as if the draft were already saved.
    var previewNotes = notes.filter(function (n) { return n.id !== draft.id; }).concat([draft]);
    var previewGraph = L.buildGraph(previewNotes);
    var neighbourIds = L.neighborsOf(previewGraph, draft.id);
    var titles = previewNotes
      .filter(function (n) { return neighbourIds.has(n.id); })
      .map(function (n) { return n.title; });
    els.connectionPreview.textContent = titles.length ? titles.join(', ') : '— (orphan for now)';
  }

  function noteLinkButton(id, title) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'linklike';
    btn.textContent = title;
    btn.addEventListener('click', function () { openNote(id); });
    return btn;
  }

  function renderStats() {
    var stats = L.computeStats(notes, graph);
    els.statNotes.textContent = stats.noteCount;
    els.statEntities.textContent = stats.entityCount;
    els.statLinks.textContent = stats.linkCount;
    els.statTags.textContent = stats.tagCount;
    els.statAvgDegree.textContent = stats.averageDegree;
    els.statOrphans.textContent = stats.orphanNotes.length;

    els.mostConnectedList.innerHTML = '';
    if (!stats.mostConnected.length) {
      els.mostConnectedList.innerHTML = '<li class="muted">No notes yet.</li>';
    }
    stats.mostConnected.forEach(function (item) {
      var li = document.createElement('li');
      li.appendChild(noteLinkButton(item.id, item.title));
      li.appendChild(document.createTextNode(' — ' + item.degree + ' connection' + (item.degree === 1 ? '' : 's')));
      els.mostConnectedList.appendChild(li);
    });

    els.orphanList.innerHTML = '';
    if (!stats.orphanNotes.length) {
      els.orphanList.innerHTML = '<li class="muted">None — every note is connected. 🎉</li>';
    }
    stats.orphanNotes.forEach(function (item) {
      var li = document.createElement('li');
      li.appendChild(noteLinkButton(item.id, item.title));
      els.orphanList.appendChild(li);
    });

    els.topEntities.innerHTML = '';
    stats.topEntities.forEach(function (item) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = item.value + ' ×' + item.count;
      chip.title = 'Search for this entity';
      chip.addEventListener('click', function () {
        els.searchInput.value = item.value;
        renderList();
      });
      els.topEntities.appendChild(chip);
    });
    if (!stats.topEntities.length) {
      els.topEntities.innerHTML = '<span class="muted">No entities yet — capitalize a phrase in a note.</span>';
    }

    els.unresolvedList.innerHTML = '';
    if (!stats.unresolvedWikiLinks.length) {
      els.unresolvedList.innerHTML = '<li class="muted">None.</li>';
    }
    stats.unresolvedWikiLinks.forEach(function (item) {
      var li = document.createElement('li');
      li.appendChild(document.createTextNode('[[' + item.target + ']] in “' + item.fromTitle + '” — '));
      var create = document.createElement('button');
      create.type = 'button';
      create.className = 'linklike';
      create.textContent = 'create that note';
      create.addEventListener('click', function () {
        if (!confirmDiscardIfDirty()) return;
        var note = L.createNote({ title: item.target, body: '', tags: [] });
        notes.unshift(note);
        selectedId = note.id;
        persist();
        fillEditor(note);
        renderAll();
        setStatus('Created “' + note.title + '”.');
      });
      li.appendChild(create);
      els.unresolvedList.appendChild(li);
    });
  }

  /* ---------------- note actions ---------------- */

  function openNote(id) {
    if (id === selectedId) return;
    if (!confirmDiscardIfDirty()) return;
    selectedId = id;
    fillEditor(selectedNote());
    renderList();
    graphView.sync(graph, selectedId);
  }

  function markDirty() {
    dirty = true;
    els.saveState.textContent = 'Unsaved changes';
    renderPreview();
  }

  els.newNoteBtn.addEventListener('click', function () {
    if (!confirmDiscardIfDirty()) return;
    var note = L.createNote({ title: 'Untitled note', body: '', tags: [] });
    notes.unshift(note);
    selectedId = note.id;
    persist();
    fillEditor(note);
    renderAll();
    els.noteTitle.focus();
    els.noteTitle.select();
  });

  els.saveNoteBtn.addEventListener('click', saveNote);
  function saveNote() {
    var draft = draftNote();
    draft.updatedAt = Date.now();
    var index = notes.findIndex(function (n) { return n.id === draft.id; });
    if (index === -1) {
      draft.id = L.createNote({}).id;
      notes.unshift(draft);
    } else {
      notes[index] = draft;
    }
    selectedId = draft.id;
    dirty = false;
    persist();
    fillEditor(draft);
    renderAll();
    setStatus('Saved “' + draft.title + '”.');
  }

  els.deleteNoteBtn.addEventListener('click', function () {
    var note = selectedNote();
    if (!note) return;
    if (!window.confirm('Delete “' + note.title + '”? This cannot be undone.')) return;
    notes = notes.filter(function (n) { return n.id !== note.id; });
    selectedId = notes.length ? notes[0].id : null;
    persist();
    fillEditor(selectedNote());
    renderAll();
    setStatus('Deleted “' + note.title + '”.');
  });

  [els.noteTitle, els.noteTags, els.noteBody].forEach(function (input) {
    input.addEventListener('input', markDirty);
  });
  document.addEventListener('keydown', function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveNote();
    }
  });

  els.searchInput.addEventListener('input', renderList);
  els.tagFilter.addEventListener('change', function () {
    renderTagControls();
    renderList();
  });

  /* ---------------- import / export ---------------- */

  els.exportJsonBtn.addEventListener('click', function () {
    download('knowledge-graph.json', L.exportJSON(notes), 'application/json');
    setStatus('Exported ' + notes.length + ' notes as JSON.');
  });

  els.exportMdBtn.addEventListener('click', function () {
    download('knowledge-graph.md', L.notesToMarkdown(notes), 'text/markdown');
    setStatus('Exported ' + notes.length + ' notes as Markdown.');
  });

  els.importFile.addEventListener('change', function () {
    var file = els.importFile.files && els.importFile.files[0];
    els.importFile.value = '';
    if (!file) return;
    file.text().then(function (text) {
      var imported;
      try {
        imported = L.parseImportJSON(text);
      } catch (err) {
        setStatus('Import failed: ' + err.message);
        return;
      }
      if (!window.confirm(
        'Import ' + imported.length + ' notes? This replaces your current ' +
        notes.length + ' notes. Export JSON first if you want a backup.'
      )) return;
      notes = imported;
      selectedId = notes.length ? notes[0].id : null;
      persist();
      fillEditor(selectedNote());
      renderAll();
      setStatus('Imported ' + notes.length + ' notes.');
    }).catch(function () {
      setStatus('Import failed: could not read that file.');
    });
  });

  els.resetSeedBtn.addEventListener('click', function () {
    if (!window.confirm('Replace all notes with the sample notes?')) return;
    notes = L.seedNotes();
    selectedId = notes[0].id;
    persist();
    fillEditor(selectedNote());
    renderAll();
    setStatus('Sample notes restored.');
  });

  els.resetViewBtn.addEventListener('click', function () { graphView.resetView(); });

  /* ---------------- force-directed graph ---------------- */

  var graphView = (function () {
    var canvas = els.graphCanvas;
    var ctx = canvas.getContext('2d');
    var nodes = new Map(); // id -> {id,title,degree,x,y,vx,vy,r}
    var edges = [];
    var selected = null;
    var transform = { x: 0, y: 0, k: 1 };
    var alpha = 1;
    var dragNode = null;
    var panning = null;
    var downAt = null;
    var moved = false;
    var pointers = new Map();
    var lastPinchDistance = null;

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
    }
    window.addEventListener('resize', resize);
    resize();

    function sync(nextGraph, nextSelected) {
      edges = nextGraph.edges;
      selected = nextSelected;
      var seen = new Set();
      nextGraph.nodes.forEach(function (node, i) {
        seen.add(node.id);
        var existing = nodes.get(node.id);
        if (existing) {
          existing.title = node.title;
          existing.degree = node.degree;
          existing.r = radius(node.degree);
        } else {
          // Deterministic ring placement for new nodes (no random jumps).
          var angle = (i / Math.max(1, nextGraph.nodes.length)) * Math.PI * 2;
          var dist = 90 + (i % 3) * 45;
          nodes.set(node.id, {
            id: node.id, title: node.title, degree: node.degree,
            x: Math.cos(angle) * dist, y: Math.sin(angle) * dist,
            vx: 0, vy: 0, r: radius(node.degree),
          });
        }
      });
      Array.from(nodes.keys()).forEach(function (id) {
        if (!seen.has(id)) nodes.delete(id);
      });
      alpha = Math.max(alpha, 0.6);
    }

    function radius(degree) { return 9 + Math.min(15, degree * 2.5); }

    function resetView() {
      transform = { x: 0, y: 0, k: 1 };
      alpha = Math.max(alpha, 0.5);
    }

    function toWorld(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - rect.width / 2 - transform.x) / transform.k,
        y: (clientY - rect.top - rect.height / 2 - transform.y) / transform.k,
      };
    }

    function hitNode(world) {
      var list = Array.from(nodes.values()).reverse();
      for (var i = 0; i < list.length; i++) {
        var n = list[i];
        var dx = world.x - n.x;
        var dy = world.y - n.y;
        if (dx * dx + dy * dy <= (n.r + 4) * (n.r + 4)) return n;
      }
      return null;
    }

    function tick() {
      var list = Array.from(nodes.values());
      // Repulsion between every pair (fine for a personal graph).
      for (var i = 0; i < list.length; i++) {
        for (var j = i + 1; j < list.length; j++) {
          var a = list[i];
          var b = list[j];
          var dx = a.x - b.x;
          var dy = a.y - b.y;
          var distSq = dx * dx + dy * dy + 0.01;
          var force = 2600 / distSq;
          var dist = Math.sqrt(distSq);
          var fx = (dx / dist) * force;
          var fy = (dy / dist) * force;
          a.vx += fx; a.vy += fy;
          b.vx -= fx; b.vy -= fy;
        }
      }
      // Springs along edges; stronger links pull closer.
      edges.forEach(function (edge) {
        var a = nodes.get(edge.source);
        var b = nodes.get(edge.target);
        if (!a || !b) return;
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        var rest = 130 - Math.min(50, edge.weight * 12);
        var force = (dist - rest) * 0.012;
        var fx = (dx / dist) * force;
        var fy = (dy / dist) * force;
        a.vx += fx; a.vy += fy;
        b.vx -= fx; b.vy -= fy;
      });
      // Gentle gravity to the centre, damping, integration.
      list.forEach(function (n) {
        if (n === dragNode) { n.vx = 0; n.vy = 0; return; }
        n.vx += -n.x * 0.004;
        n.vy += -n.y * 0.004;
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x += n.vx * alpha;
        n.y += n.vy * alpha;
      });
      alpha *= 0.985;
    }

    function draw() {
      var rect = canvas.getBoundingClientRect();
      var dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.translate(rect.width / 2 + transform.x, rect.height / 2 + transform.y);
      ctx.scale(transform.k, transform.k);

      var neighbours = selected ? L.neighborsOf(graph, selected) : new Set();

      if (!nodes.size) {
        ctx.fillStyle = '#a7abd0';
        ctx.font = '14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('No notes yet — create one to start your graph.', 0, 0);
        return;
      }

      edges.forEach(function (edge) {
        var a = nodes.get(edge.source);
        var b = nodes.get(edge.target);
        if (!a || !b) return;
        var highlighted = selected && (edge.source === selected || edge.target === selected);
        ctx.strokeStyle = highlighted
          ? 'rgba(255,184,107,0.95)'
          : selected ? 'rgba(124,140,255,0.14)' : 'rgba(124,140,255,0.45)';
        ctx.lineWidth = (highlighted ? 2.2 : 1.1) + Math.min(2, edge.weight * 0.5);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      });

      nodes.forEach(function (n) {
        var isSelected = n.id === selected;
        var isNeighbour = neighbours.has(n.id);
        var dimmed = selected && !isSelected && !isNeighbour;
        ctx.globalAlpha = dimmed ? 0.35 : 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? '#ffb86b'
          : n.degree === 0 ? '#8a8fb5'
          : isNeighbour ? '#aeb9ff' : '#7c8cff';
        ctx.fill();
        ctx.lineWidth = isSelected ? 3 : 1.5;
        ctx.strokeStyle = isSelected ? '#fff3e0' : '#141830';
        ctx.stroke();

        ctx.fillStyle = '#eef0ff';
        ctx.font = (isSelected ? '650 ' : '') + '12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        var label = n.title.length > 26 ? n.title.slice(0, 25) + '…' : n.title;
        ctx.fillText(label, n.x, n.y + n.r + 15);
        ctx.globalAlpha = 1;
      });
    }

    function frame() {
      if (alpha > 0.004 || dragNode) tick();
      draw();
      window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);

    canvas.addEventListener('pointerdown', function (event) {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      moved = false;
      downAt = { x: event.clientX, y: event.clientY };
      if (pointers.size === 2) {
        dragNode = null;
        panning = null;
        var pts = Array.from(pointers.values());
        lastPinchDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        return;
      }
      var world = toWorld(event.clientX, event.clientY);
      dragNode = hitNode(world);
      if (!dragNode) {
        panning = { x: event.clientX - transform.x, y: event.clientY - transform.y };
      }
      alpha = Math.max(alpha, 0.35);
    });

    canvas.addEventListener('pointermove', function (event) {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (downAt && Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 4) {
        moved = true;
      }
      if (pointers.size === 2 && lastPinchDistance) {
        var pts = Array.from(pointers.values());
        var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        zoomAt((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2, dist / lastPinchDistance);
        lastPinchDistance = dist;
        moved = true;
        return;
      }
      if (dragNode) {
        var world = toWorld(event.clientX, event.clientY);
        dragNode.x = world.x;
        dragNode.y = world.y;
        alpha = Math.max(alpha, 0.35);
      } else if (panning) {
        transform.x = event.clientX - panning.x;
        transform.y = event.clientY - panning.y;
      }
    });

    function endPointer(event) {
      var wasClick = !moved && pointers.size === 1;
      var clicked = wasClick ? hitNode(toWorld(event.clientX, event.clientY)) : null;
      pointers.delete(event.pointerId);
      if (pointers.size < 2) lastPinchDistance = null;
      dragNode = null;
      panning = null;
      downAt = null;
      if (clicked) openNote(clicked.id);
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', function (event) {
      pointers.delete(event.pointerId);
      dragNode = null;
      panning = null;
      downAt = null;
      lastPinchDistance = null;
    });

    function zoomAt(clientX, clientY, factor) {
      var rect = canvas.getBoundingClientRect();
      var nextK = Math.min(3, Math.max(0.3, transform.k * factor));
      var applied = nextK / transform.k;
      // Keep the world point under the cursor fixed while zooming.
      var cx = clientX - rect.left - rect.width / 2;
      var cy = clientY - rect.top - rect.height / 2;
      transform.x = cx - (cx - transform.x) * applied;
      transform.y = cy - (cy - transform.y) * applied;
      transform.k = nextK;
    }

    canvas.addEventListener('wheel', function (event) {
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.1 : 0.9);
    }, { passive: false });

    return { sync: sync, resetView: resetView };
  })();

  /* ---------------- init ---------------- */

  fillEditor(selectedNote());
  renderAll();
})();
