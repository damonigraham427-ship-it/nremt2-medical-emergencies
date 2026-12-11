/* Medical Emergencies subtest engine (Scene pattern). test.html?section=<slug>&view=test|missed|correct.
   Progress CARRIES OVER: bare "<Q>" entries in the existing state blob,
   same numbers/merge as the mainline. Bullets are
   'subtest-<slug>-<view>:<Q>' in the existing comment blob, fresh ts,
   tombstone when emptied. Old bullets untouched; Tier 1 epoch filter hides pre-epoch. */
var SubtestEngine = (function () {
  'use strict';
  var KEY = 'nremt2-state-v2-medical-emergencies';
  var COMMENT_KEY = 'nremt2-comments-medical-emergencies';
  var BEACON_URL = 'https://docs.google.com/forms/d/e/1FAIpQLScYrlXlf78Ba9O72MuGe3WTfD0zzgCr5krczguU8C_8BpbS9g/formResponse';
  var BEACON_SUBJECT = 'Medical Emergencies';
  var ENTRY_PREFIX = ''; /* bare Q = carry-over */
  function stateKey(num) { return ENTRY_PREFIX + String(num); }

  var SECTIONS = [{"slug":"diabetes-and-endocrine","name":"Diabetes and Endocrine Emergencies","scope":"Oral glucose indications and contraindications, hypoglycemia signs and mimics, the three Ps, DKA, hyperosmolar states, long-term complications, myxedema coma, and adrenal crisis triggers.","questions":[2,3,13,15,18,28,41,49,50,61,65,66,69,80,84,88,94,96,111,121,123,125,133]},{"slug":"stroke-seizures-and-mental-status","name":"Stroke, Seizures, Mental Status, and Behavior","scope":"FAST and Cincinnati scales, last known well and thrombolytic windows, TIA, hemorrhagic stroke and pronator drift, absence and tonic-clonic seizures, postictal state, GCS, syncope, SSRIs, suicide risk, and delusions.","questions":[9,22,24,31,35,36,37,40,47,57,67,75,76,78,79,83,86,87,89,104,106,109,110,112,116,134]},{"slug":"abdomen-and-gi-bleeding","name":"Abdomen and GI Bleeding","scope":"Diverticulitis, cholecystitis, pancreatitis, appendicitis, peritonitis, hernia, peptic ulcers, liver failure, upper versus lower GI bleeding, hollow and solid organs, referred pain, and ectopic pregnancy.","questions":[5,21,23,32,34,38,39,45,46,48,53,54,58,59,68,71,73,91,98,105,114,126,131]},{"slug":"toxicology-allergy-and-environment","name":"Toxicology, Allergy, Environment, and Medication Routes","scope":"Activated charcoal, beta-blocker, opioid, sedative, sympathomimetic, organophosphate, and carbon monoxide poisoning; anaphylaxis and epinephrine; stings, heat stroke, hypothermia, altitude, decontamination, EMT medications, and routes of administration.","questions":[1,7,8,10,14,16,20,25,27,29,52,55,56,62,63,64,70,77,82,85,93,95,97,99,100,113,115,122,127,132]},{"slug":"kidney-blood-circulation-and-breathing","name":"Kidney, Blood, Circulation, and Breathing","scope":"Renal failure, dialysis and fistula emergencies, stones, UTI and pyelonephritis, anemia, sickle cell, hemophilia and DIC, septic shock, aneurysm and dissection, ACS medications, DVT, and respiratory failure, emphysema, COPD, and pulmonary edema.","questions":[4,6,11,12,17,19,26,30,33,42,43,44,51,60,72,74,81,90,92,101,102,103,107,108,117,118,119,120,124,128,129,130]}];

  /* ---- pure logic (unit-tested in Node with fixture entries only) ---- */
  function classify(saved) {
    if (!saved || !saved.judged) return 'unanswered';
    return saved.correct ? 'correct' : 'missed';
  }
  function viewShows(view, saved) {
    var c = classify(saved);
    return view === 'index' ? c === 'unanswered' : c === view;
  }
  function counts(nums, questionsState) {
    var out = { total: nums.length, unanswered: 0, missed: 0, correct: 0 };
    nums.forEach(function (n) { out[classify(questionsState[stateKey(n)])]++; });
    return out;
  }
  /* Merge rule matching the existing subject pages: a judged entry beats
     an unjudged one, otherwise the in-memory entry wins, and entries
     present on only one side are kept. Consequence: deleting a question
     here would be undone by the merge -- which is why there is no reset. */
  function betterQuestion(mine, theirs) {
    if (!theirs) return mine;
    if (!mine) return theirs;
    if (theirs.judged && !mine.judged) return theirs;
    return mine;
  }
  function mergeQuestions(mine, theirs) {
    var out = {}, keys = {};
    Object.keys(mine || {}).forEach(function (k) { keys[k] = true; });
    Object.keys(theirs || {}).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var v = betterQuestion((mine || {})[k], (theirs || {})[k]);
      if (v) out[k] = v;
    });
    return out;
  }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    var s = {};
    a.forEach(function (x) { s[x] = true; });
    return b.every(function (x) { return s[x]; });
  }
  function sameArray(a, b) {
    return !!a && !!b && a.length === b.length &&
      a.every(function (x, i) { return x === b[i]; });
  }
  function judgePicked(q, picked) {
    if (q.kind === 'regular') return sameSet(picked, q.correctLetters);
    if (q.kind === 'build-list') return sameArray(picked, q.answerOrder);
    return q.rows.every(function (r, i) { return picked[i] === r.answer; });
  }
  function pickedComplete(q, picked) {
    if (q.kind === 'regular') return picked.length > 0;
    if (q.kind === 'build-list') return picked.length === q.options.length;
    return q.rows.every(function (r, i) { return !!picked[i]; });
  }
  /* One colon only: Tier 1 splits a comment key at the FIRST colon into
     page + qnum, so the page part carries the section and the qnum part
     stays the plain original question number. */
  function commentPage(slug, view) { return 'subtest-' + slug + '-' + view; }
  function commentEntryKey(slug, view, num) { return commentPage(slug, view) + ':' + num; }
  function makeCommentEntry(slug, view, num, text, now) {
    return { text: text, ts: now, section: slug, qnum: Number(num), view: view };
  }
  function bulletItems(entry) {
    var text = typeof entry === 'string' ? entry : (entry && entry.text ? entry.text : '');
    return text.split(/\r?\n/).map(function (l) { return l.trim(); })
      .filter(function (l) { return l.length > 0; });
  }

  /* URL routing. The public view name is 'test'; the internal view stays
     'index', so bullet entry keys keep their original shape
     ('subtest-<slug>-index:<Q>') and Tier 1 reads them unchanged. */
  function sectionUrl(slug, viewParam) {
    return 'test.html?section=' + encodeURIComponent(slug) +
      '&view=' + encodeURIComponent(viewParam);
  }
  function resolveRoute(search) {
    var params = new URLSearchParams(search || '');
    var slug = params.get('section') || '';
    var viewParam = params.get('view') || 'test';
    var views = { test: 'index', missed: 'missed', correct: 'correct' };
    var section = null;
    SECTIONS.forEach(function (s) { if (s.slug === slug) section = s; });
    if (!section) return { error: 'unknown-section', slug: slug };
    if (!Object.prototype.hasOwnProperty.call(views, viewParam)) {
      return { error: 'unknown-view', slug: slug, section: section };
    }
    return { section: section, view: views[viewParam], viewParam: viewParam };
  }

  var api = { KEY: KEY, COMMENT_KEY: COMMENT_KEY, SECTIONS: SECTIONS, stateKey: stateKey,
    sectionUrl: sectionUrl, resolveRoute: resolveRoute, classify: classify,
    viewShows: viewShows, counts: counts, betterQuestion: betterQuestion,
    mergeQuestions: mergeQuestions, judgePicked: judgePicked,
    pickedComplete: pickedComplete, commentPage: commentPage,
    commentEntryKey: commentEntryKey, makeCommentEntry: makeCommentEntry,
    bulletItems: bulletItems };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return api;

  /* ---- browser ---- */
  var config = window.SUBTEST || {};
  var route = config.page === 'test'
    ? resolveRoute(window.location && window.location.search) : null;
  var view = (route && route.view) || 'index';
  var section = (route && !route.error) ? route.section : null;

  function readStored() {
    try {
      var p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (p && typeof p === 'object') return { questions: p.questions || {}, scrollY: p.scrollY || 0 };
    } catch (e) {}
    return { questions: {}, scrollY: 0 };
  }
  var state = readStored();
  function save() {
    var stored = readStored();
    /* scrollY belongs to the mainline page: always keep the stored one. */
    var merged = { questions: mergeQuestions(state.questions, stored.questions),
                   scrollY: stored.scrollY };
    state = merged;
    try { localStorage.setItem(KEY, JSON.stringify(merged)); } catch (e) {}
  }
  function record(num, picked, judged, correct) {
    state.questions[stateKey(num)] =
      { picked: picked.slice(), judged: !!judged, correct: !!correct, ts: Date.now() };
    save(); updateCount();
  }
  function countText(c) {
    return c.total + ' questions \u00b7 ' + c.unanswered + ' unanswered \u00b7 ' +
      c.missed + ' incorrect \u00b7 ' + c.correct + ' correct';
  }
  function updateCount() {
    var el = document.getElementById('count');
    if (el && section) el.textContent = countText(counts(section.questions, state.questions));
  }

  /* Bullets (BULLET-SPEC box + Submit). Every add/remove/Submit stamps a
     fresh ts so the Tier 1 epoch/reset filter sees only new bullets. */
  function readComments() {
    try {
      var p = JSON.parse(localStorage.getItem(COMMENT_KEY) || '{}');
      return (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
    } catch (e) { return {}; }
  }
  function saveComment(num, text) {
    var all = readComments();
    var k = commentEntryKey(section.slug, view, num);
    if (text && text.trim()) all[k] = makeCommentEntry(section.slug, view, num, text, Date.now());
    else all[k] = makeCommentEntry(section.slug, view, num, '', Date.now()); /* tombstone */
    try { localStorage.setItem(COMMENT_KEY, JSON.stringify(all)); } catch (e) {}
  }
  function beaconComment(num, text, card, action) {
    try {
      var s = card ? card.querySelector('.stem') : null;
      var p = new URLSearchParams();
      p.set('entry.219176494', BEACON_SUBJECT);
      p.set('entry.1287257947', commentPage(section.slug, view));
      p.set('entry.1912735562', String(num));
      p.set('entry.2063218730', s ? s.textContent.replace(/^Q\d+\.\s*/, '') : '');
      p.set('entry.1152892490', text);
      p.set('entry.1649403813', action || (text && text.trim() ? 'save' : 'delete'));
      fetch(BEACON_URL, { method: 'POST', mode: 'no-cors',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: p.toString() }).catch(function () {});
    } catch (e) {}
  }
  function buildCommentBox(num) {
    var box = document.createElement('div'); box.className = 'comment-box';
    var lab = document.createElement('label'); lab.className = 'comment-label';
    lab.textContent = 'Words / items to review:';
    var list = document.createElement('ul'); list.className = 'comment-bullets';
    var row = document.createElement('div'); row.className = 'comment-row';
    var input = document.createElement('input');
    input.type = 'text'; input.className = 'comment-input';
    input.placeholder = "Type a word or item you don't know";
    input.setAttribute('aria-label', 'Word or item to review for Q' + num);
    var addBtn = document.createElement('button');
    addBtn.type = 'button'; addBtn.className = 'comment-add-btn'; addBtn.textContent = 'Add';
    var submitBtn = document.createElement('button');
    submitBtn.type = 'button'; submitBtn.className = 'comment-submit-btn';
    submitBtn.textContent = 'Submit';
    var status = document.createElement('div');
    status.className = 'comment-status'; status.setAttribute('aria-live', 'polite');
    var timer = null;
    function showStatus(m) {
      status.textContent = m;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { status.textContent = ''; }, 4000);
    }
    function items() {
      return bulletItems(readComments()[commentEntryKey(section.slug, view, num)]);
    }
    function render() {
      list.textContent = '';
      items().forEach(function (item) {
        var li = document.createElement('li');
        var span = document.createElement('span'); span.textContent = item;
        var rem = document.createElement('button');
        rem.type = 'button'; rem.className = 'bullet-remove'; rem.textContent = '\u2715';
        rem.setAttribute('aria-label', 'Remove ' + item);
        rem.addEventListener('click', function () {
          var arr = items(), i = arr.indexOf(item);
          if (i !== -1) arr.splice(i, 1);
          saveComment(num, arr.join('\n'));
          beaconComment(num, arr.join('\n'), box.parentNode);
          render();
        });
        li.appendChild(span); li.appendChild(rem); list.appendChild(li);
      });
    }
    function add() {
      var v = input.value.trim();
      if (!v) return;
      var arr = items(); arr.push(v);
      saveComment(num, arr.join('\n'));
      beaconComment(num, arr.join('\n'), box.parentNode);
      input.value = ''; render();
    }
    addBtn.addEventListener('click', add);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') add(); });
    submitBtn.addEventListener('click', function () {
      var arr = items();
      if (!arr.length) { showStatus('Add a bullet first.'); return; }
      saveComment(num, arr.join('\n')); /* fresh ts on Submit too */
      beaconComment(num, arr.join('\n'), box.parentNode, 'submit');
      showStatus('Submitted \u2713');
    });
    row.appendChild(input); row.appendChild(addBtn); row.appendChild(submitBtn);
    box.appendChild(lab); box.appendChild(list); box.appendChild(row);
    box.appendChild(status); render();
    return box;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text) { var b = el('button', cls, text); b.type = 'button'; return b; }

  /* One card. Modes: index = answer (partial picks saved), missed = redo
     from blank and STAY in place when judged (sorting applies next load),
     correct = locked with the teaching Point shown. No hint field exists
     in the source; the Point is the teaching text, as on the live pages. */
  function buildCard(q) {
    var saved = state.questions[stateKey(q.num)] || null;
    var locked = view === 'correct';
    var judged = locked;
    var picked = (view === 'missed' || !saved || !saved.picked) ? [] : saved.picked.slice();
    var d = el('article', 'question'); d.id = 'q' + q.num;
    d.appendChild(el('p', 'stem', 'Q' + q.num + '. ' + q.stem));
    if (q.kind !== 'regular') {
      d.appendChild(el('p', 'format-kind',
        { 'options-table': 'Options table', 'build-list': 'Build list',
          'drag-drop-label': 'Drag and drop - label',
          'drag-drop': 'Drag and drop' }[q.kind]));
    }
    var wrap = el('div'); d.appendChild(wrap);
    var feedback = el('p', 'feedback'); feedback.hidden = true; d.appendChild(feedback);
    var point = null;
    if (q.point) {
      point = el('p', 'point');
      point.appendChild(el('span', 'label', 'Point: '));
      point.appendChild(document.createTextNode(q.point));
      point.hidden = !locked; d.appendChild(point);
    }
    function finish() {
      if (judged || !pickedComplete(q, picked)) return;
      judged = true;
      var ok = judgePicked(q, picked);
      record(q.num, picked, true, ok);
      feedback.textContent = ok ? 'Correct' : 'Incorrect';
      feedback.classList.add(ok ? 'correct' : 'wrong');
      feedback.hidden = false;
      if (point) point.hidden = false;
      renderAnswers(); /* stays in place, judged styling, never removed */
    }
    function partial() { if (view === 'index') record(q.num, picked, false, false); }
    var checkBtn = null;
    function addCheck() {
      if (locked) return;
      checkBtn = button('check-btn', 'Check answer');
      checkBtn.disabled = judged;
      checkBtn.addEventListener('click', finish);
      wrap.appendChild(checkBtn);
    }
    function renderAnswers() {
      wrap.textContent = '';
      if (q.kind === 'regular') {
        var box = el('div', 'choices');
        q.choices.forEach(function (c) {
          var b = button('choice', c.letter + '. ' + c.text);
          var isKey = q.correctLetters.indexOf(c.letter) >= 0;
          var isPicked = picked.indexOf(c.letter) >= 0;
          if (judged) {
            if (isKey && isPicked) b.classList.add('correct');
            else if (isPicked) b.classList.add('wrong');
            else if (isKey) b.classList.add('missed');
            b.disabled = true;
          } else if (isPicked) b.classList.add('selected');
          b.addEventListener('click', function () {
            if (judged) return;
            if (q.isMulti) {
              var i = picked.indexOf(c.letter);
              if (i >= 0) picked.splice(i, 1); else picked.push(c.letter);
              partial(); renderAnswers();
            } else { picked = [c.letter]; finish(); }
          });
          box.appendChild(b);
        });
        wrap.appendChild(box);
        if (q.isMulti) addCheck();
      } else if (q.kind === 'options-table' || q.kind === 'drag-drop-label') {
        q.rows.forEach(function (row, i) {
          var rowEl = el('div', 'format-row');
          rowEl.appendChild(el('p', null, row.text));
          var opts = el('div', 'format-opts');
          q.columns.forEach(function (col) {
            var b = button('choice format-opt', col);
            var shown = locked ? row.answer : picked[i];
            if (judged) {
              if (col === row.answer) b.classList.add('correct');
              if (col === shown && shown !== row.answer) b.classList.add('wrong');
              b.disabled = true;
            } else if (picked[i] === col) b.classList.add('selected');
            b.addEventListener('click', function () {
              if (judged) return;
              picked[i] = col; partial(); renderAnswers();
            });
            opts.appendChild(b);
          });
          rowEl.appendChild(opts); wrap.appendChild(rowEl);
        });
        addCheck();
      } else if (q.kind === 'build-list') {
        var shownList = locked ? q.answerOrder : picked;
        if (!judged) {
          wrap.appendChild(el('p', 'format-label', 'Options:'));
          var pool = el('div', 'format-pool');
          q.options.forEach(function (o) {
            if (picked.indexOf(o) >= 0) return;
            var b = button('format-chip', o);
            b.addEventListener('click', function () {
              picked.push(o); partial(); renderAnswers();
            });
            pool.appendChild(b);
          });
          wrap.appendChild(pool);
        }
        wrap.appendChild(el('p', 'format-label', locked ? 'Correct order:' : 'Your list:'));
        var list = el('ol', 'your-list');
        shownList.forEach(function (o, idx) {
          var li = el('li');
          var b = button('format-chip', (idx + 1) + '. ' + o);
          if (judged) {
            b.classList.add(o === q.answerOrder[idx] ? 'correct' : 'wrong');
            b.disabled = true;
          }
          b.addEventListener('click', function () {
            if (judged) return;
            picked.splice(idx, 1); partial(); renderAnswers();
          });
          li.appendChild(b); list.appendChild(li);
        });
        wrap.appendChild(list);
        if (judged && !locked && !sameArray(picked, q.answerOrder)) {
          wrap.appendChild(el('p', 'correct-answer',
            'Correct order: ' + q.answerOrder.join(' \u2192 ')));
        }
        addCheck();
      } else { /* drag-drop: tap an item, then tap its target */
        if (picked.length !== q.rows.length) {
          picked = q.rows.map(function (r, i) { return picked[i] || null; });
        }
        var selected = buildCard._sel === q.num ? buildCard._selIdx : -1;
        if (!judged) {
          wrap.appendChild(el('p', 'format-label', 'Items:'));
          var pool2 = el('div', 'format-pool');
          q.rows.forEach(function (item, i) {
            if (picked[i]) return;
            var b = button('format-chip', item.text);
            if (selected === i) b.classList.add('selected');
            b.addEventListener('click', function () {
              buildCard._sel = q.num;
              buildCard._selIdx = selected === i ? -1 : i;
              renderAnswers();
            });
            pool2.appendChild(b);
          });
          wrap.appendChild(pool2);
        }
        wrap.appendChild(el('p', 'format-label', 'Targets:'));
        var targets = el('div', 'format-targets');
        q.columns.forEach(function (target) {
          var boxEl = el('div', 'format-box');
          boxEl.appendChild(el('h3', null, target));
          q.rows.forEach(function (item, i) {
            var place = locked ? item.answer : picked[i];
            if (place !== target) return;
            var b = button('format-chip', item.text);
            if (judged) {
              b.classList.add(place === item.answer ? 'correct' : 'wrong');
              b.disabled = true;
            }
            b.addEventListener('click', function () {
              if (judged) return;
              picked[i] = null; partial(); renderAnswers();
            });
            boxEl.appendChild(b);
          });
          boxEl.addEventListener('click', function (e) {
            if (judged || selected < 0) return;
            if (e.target !== boxEl && e.target.tagName !== 'H3') return;
            picked[selected] = target;
            buildCard._selIdx = -1; partial(); renderAnswers();
          });
          targets.appendChild(boxEl);
        });
        wrap.appendChild(targets);
        if (judged && !locked && !judgePicked(q, picked)) {
          wrap.appendChild(el('p', 'correct-answer', 'Correct placements: ' +
            q.rows.map(function (r) { return r.text + ' - ' + r.answer; }).join('; ')));
        }
        addCheck();
      }
    }
    renderAnswers();
    d.appendChild(buildCommentBox(q.num)); /* usable in every view */
    return d;
  }

  function boot() {
    if (config.page === 'index') { /* Medical Emergencies index */
      var host = document.getElementById('sections');
      var totalEl = document.getElementById('count');
      if (totalEl) {
        var allNums = [];
        SECTIONS.forEach(function (s) { allNums = allNums.concat(s.questions); });
        totalEl.textContent = countText(counts(allNums, state.questions));
      }
      SECTIONS.forEach(function (s) {
        var row = el('section', 'section-row');
        row.appendChild(el('h2', null, s.name));
        if (s.scope) row.appendChild(el('p', 'scope', s.scope));
        row.appendChild(el('p', null, countText(counts(s.questions, state.questions))));
        var nav = el('nav');
        [[sectionUrl(s.slug, 'test'), 'Test'],
         [sectionUrl(s.slug, 'missed'), 'Incorrect'],
         [sectionUrl(s.slug, 'correct'), 'Correct']].forEach(function (pair) {
          var a = el('a', null, pair[1]); a.href = pair[0]; nav.appendChild(a);
        });
        row.appendChild(nav); host.appendChild(row);
      });
      return;
    }
    var wrap = document.getElementById('questions');
    if (!section) { /* unknown section (or view): say so, link back */
      var badTitle = document.getElementById('title');
      if (badTitle) badTitle.textContent = 'Subtest not found';
      document.title = 'Subtest not found \u2014 Medical Emergencies';
      wrap.appendChild(el('p', null, route && route.error === 'unknown-view'
        ? 'That subtest view does not exist. Use Test, Incorrect, or Correct.'
        : 'That subtest does not exist. Pick one from the Medical Emergencies subtests list.'));
      var backP = el('p');
      var backA = el('a', null, '\u2190 Medical Emergencies subtests');
      backA.href = 'index.html'; backP.appendChild(backA); wrap.appendChild(backP);
      return;
    }
    var viewLabel = { index: 'Test', missed: 'Incorrect', correct: 'Correct' }[view];
    document.title = section.name + ' \u2014 ' + viewLabel + ' \u2014 Medical Emergencies';
    var titleEl = document.getElementById('title');
    if (titleEl) titleEl.textContent = section.name + ' \u2014 ' + viewLabel;
    var navEl = document.getElementById('section-nav');
    if (navEl) {
      [['index.html', '\u2190 Medical Emergencies subtests'],
       [sectionUrl(section.slug, 'test'), 'Test'],
       [sectionUrl(section.slug, 'missed'), 'Incorrect'],
       [sectionUrl(section.slug, 'correct'), 'Correct']].forEach(function (pair) {
        var a = el('a', null, pair[1]); a.href = pair[0]; navEl.appendChild(a);
      });
    }
    var shown = 0;
    section.questions.forEach(function (n) {
      var q = (window.SUBTEST_QUESTIONS || {})[String(n)];
      if (q && viewShows(view, state.questions[stateKey(n)])) {
        wrap.appendChild(buildCard(q)); shown++;
      }
    });
    if (!shown) {
      wrap.appendChild(el('p', null, view === 'index' ? 'Nothing unanswered here.'
        : view === 'missed' ? 'No incorrect questions yet.' : 'No correct answers yet.'));
    }
    updateCount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  return api;
})();
