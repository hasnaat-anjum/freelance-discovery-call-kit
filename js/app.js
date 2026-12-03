/**
 * freelance-discovery-call-kit — js/app.js
 *
 * UI ONLY. All logic lives in js/callkit.js (window.CallKit).
 * Renders from state, wires events, persists to localStorage.
 *
 * Safety: user text is never injected raw — every user value goes through
 * CallKit.escapeHtml (esc) before it reaches innerHTML.
 */

(function () {
  'use strict';

  var K = window.CallKit;
  var STORAGE_KEY = 'fdck-state-v1';

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  /** Load saved state, or start empty. */
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { calls: [] };
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.calls)) return { calls: [] };
      return { calls: parsed.calls };
    } catch (err) {
      return { calls: [] };
    }
  }

  /** Save state (auto-save after every change). */
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      toast('Could not save — browser storage is full or blocked.');
    }
  }

  var state = loadState();

  /** Transient UI state (not persisted): current view, selection, live timer. */
  var ui = {
    view: 'dashboard',
    selectedId: null,
    search: '',
    filter: 'all',
    draftPath: 'proposal',
    // Live-call session: created when a call starts, cleared when it ends.
    live: null, // { callId, sectionIndex, sectionStartedAt, callStartedAt }
    prepAgenda: null, // agenda being edited in the prep form
    prepQuestions: null, // questions picked in the prep form
  };

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  function $(selector) {
    return document.querySelector(selector);
  }

  function esc(value) {
    return K.escapeHtml(value);
  }

  function findCall(id) {
    return state.calls.find(function (c) { return c.id === id; }) || null;
  }

  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    setTimeout(function () { el.hidden = true; }, 3500);
  }

  /** Download a text file (used for JSON / CSV / Markdown exports). */
  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /** Copy text to the clipboard, with a fallback for older browsers. */
  function copyText(text, label) {
    function done() { toast((label || 'Copied') + ' to clipboard.'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); } catch (err) { /* clipboard unavailable */ }
    document.body.removeChild(area);
  }

  /** Slug for filenames, e.g. "Bluepeak Fitness Studio" -> "bluepeak-fitness-studio". */
  function slug(text) {
    return String(text || 'call').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'call';
  }

  // ---------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------

  function setView(view, selectedId) {
    ui.view = view;
    if (selectedId !== undefined) ui.selectedId = selectedId;
    stopLiveTimer();
    render();
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------------------
  // Dashboard
  // ---------------------------------------------------------------------------

  function renderDashboard() {
    var stats = K.computeStats(state.calls, K.todayISO());
    var currency = 'PKR';
    var html = '<section class="card"><h2>Dashboard</h2>'
      + '<p class="muted">Your discovery calls at a glance. Everything is stored only in this browser.</p>'
      + '<div class="stat-grid">'
      + statCard('Calls held', String(stats.held))
      + statCard('Show rate', stats.showRate + '%')
      + statCard('Qualified rate', stats.qualifiedRate + '%')
      + statCard('Win rate', stats.winRate + '%')
      + statCard('Open pipeline', K.formatMoney(stats.pipelineValueMinor, currency))
      + statCard('Avg. deal value', K.formatMoney(stats.averageDealMinor, currency))
      + '</div></section>';

    html += '<section class="card"><h2>Follow-up queue</h2>';
    if (stats.followUpOverdue.length === 0 && stats.followUpDue.length === 0) {
      html += '<p class="muted">Nothing due. Follow-ups appear here when a call has a follow-up date.</p>';
    } else {
      if (stats.followUpOverdue.length) {
        html += '<h3 class="warn">Overdue</h3>' + followUpList(stats.followUpOverdue);
      }
      if (stats.followUpDue.length) {
        html += '<h3>Due today</h3>' + followUpList(stats.followUpDue);
      }
    }
    html += '</section>';

    html += '<section class="card"><h2>No-shows</h2>';
    if (stats.noShows.length === 0) {
      html += '<p class="muted">No no-shows yet — nice.</p>';
    } else {
      html += '<ul>' + stats.noShows.map(function (c) {
        return '<li>' + esc(c.clientName) + (c.company ? ' (' + esc(c.company) + ')' : '')
          + ' — ' + esc(K.formatDate(c.date)) + '</li>';
      }).join('') + '</ul>';
    }
    html += '</section>';

    html += '<section class="card"><h2>Data</h2><div class="actions">'
      + '<button class="btn" data-action="load-demo">Load demo call</button>'
      + '<button class="btn" data-action="export-json">Export JSON backup</button>'
      + '<button class="btn" data-action="export-csv">Export calls (CSV)</button>'
      + '<button class="btn" data-action="import-json">Import JSON backup</button>'
      + '<button class="btn btn-danger" data-action="reset">Reset all data</button>'
      + '</div><p class="muted">Exports download as files. Import replaces nothing — it adds calls that are not already saved.</p></section>';

    return html;
  }

  function statCard(label, value) {
    return '<div class="stat"><span class="stat-value">' + esc(value) + '</span><span class="stat-label">' + esc(label) + '</span></div>';
  }

  function followUpList(calls) {
    return '<ul>' + calls.map(function (c) {
      return '<li><button class="link-btn" data-action="open-post" data-id="' + esc(c.id) + '">'
        + esc(c.clientName) + (c.company ? ' — ' + esc(c.company) : '') + '</button>'
        + ' · ' + esc(c.nextStep || 'No next step written')
        + ' · follow-up ' + esc(K.formatDate(c.followUpDate)) + '</li>';
    }).join('') + '</ul>';
  }

  // ---------------------------------------------------------------------------
  // Prep — new call form
  // ---------------------------------------------------------------------------

  function renderPrep() {
    if (!ui.prepAgenda) ui.prepAgenda = K.defaultAgenda(30);
    if (!ui.prepQuestions) ui.prepQuestions = K.questionBankFor('Web Design & Development').slice(0, 6);

    var html = '<section class="card"><h2>Prepare a discovery call</h2>'
      + '<p class="muted">Fill in what you know, set the agenda so the minutes add up, and pick 5–8 questions. Then save the call and run it from Live Call mode.</p>'
      + '<p id="prep-problems" class="problems" hidden></p>'
      + '<form id="prep-form" novalidate>'
      + '<fieldset><legend>Client</legend>'
      + '<div class="grid-2">'
      + field('Client name *', '<input type="text" id="f-client" placeholder="e.g. Sara Malik" required>')
      + field('Company', '<input type="text" id="f-company" placeholder="e.g. Bluepeak Fitness Studio">')
      + field('Contact person', '<input type="text" id="f-contact" placeholder="Who you will talk to">')
      + field('Contact email', '<input type="email" id="f-email" placeholder="client@example.com">')
      + '</div></fieldset>'
      + '<fieldset><legend>Call</legend><div class="grid-2">'
      + field('Service type', serviceSelect())
      + field('Date *', '<input type="date" id="f-date" value="' + K.todayISO() + '">')
      + field('Time', '<input type="time" id="f-time" value="11:00">')
      + field('Duration', '<select id="f-duration"><option value="30" selected>30 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select>')
      + field('Currency', currencySelect())
      + field('Budget hint', '<input type="text" id="f-budget-hint" placeholder="e.g. Rs. 60,000–80,000">')
      + field('Source', '<input type="text" id="f-source" placeholder="e.g. Instagram DM, referral">')
      + '</div>'
      + field('What do they need?', '<textarea id="f-needs" rows="2" placeholder="One or two sentences in their words, if you know it yet."></textarea>')
      + '</fieldset>'
      + '<fieldset><legend>Agenda — minutes must add up to the call duration</legend>'
      + '<div id="agenda-editor"></div>'
      + '<p id="agenda-status" class="agenda-status" aria-live="polite"></p>'
      + '</fieldset>'
      + '<fieldset><legend>Questions to ask (pick 5–8)</legend>'
      + '<div id="question-picker"></div>'
      + '<p id="question-status" class="muted" aria-live="polite"></p>'
      + '</fieldset>'
      + '<fieldset><legend>Pre-call checklist</legend><div id="prep-checklist"></div></fieldset>'
      + '<div class="actions"><button type="submit" class="btn btn-primary">Save call</button>'
      + '<button type="button" class="btn" data-action="prep-reset">Clear form</button></div>'
      + '</form></section>';
    return html;
  }

  function field(label, inputHtml) {
    return '<label><span>' + esc(label) + '</span>' + inputHtml + '</label>';
  }

  function serviceSelect() {
    return '<select id="f-service">' + K.SERVICE_TYPES.map(function (t) {
      return '<option value="' + esc(t) + '">' + esc(t) + '</option>';
    }).join('') + '</select>';
  }

  function currencySelect() {
    return '<select id="f-currency">' + Object.keys(K.CURRENCIES).map(function (code) {
      return '<option value="' + esc(code) + '"' + (code === 'PKR' ? ' selected' : '') + '>' + esc(K.CURRENCIES[code].label) + '</option>';
    }).join('') + '</select>';
  }

  /** Render the agenda editor + remaining-minutes status inside the prep form. */
  function renderAgendaEditor() {
    var host = $('#agenda-editor');
    if (!host) return;
    var duration = Number($('#f-duration').value || 30);
    host.innerHTML = ui.prepAgenda.map(function (section, i) {
      return '<label class="agenda-row"><span>' + esc(section.title) + '</span>'
        + '<input type="number" min="1" max="60" value="' + section.minutes + '" data-agenda-index="' + i + '" aria-label="Minutes for ' + esc(section.title) + '">'
        + '<span class="muted">min</span></label>';
    }).join('');
    var check = K.validateAgenda(ui.prepAgenda, duration);
    var status = $('#agenda-status');
    status.textContent = check.remaining === 0
      ? 'Agenda adds up: ' + check.sum + ' of ' + duration + ' minutes. Good to go.'
      : 'Agenda is ' + Math.abs(check.remaining) + ' minute' + (Math.abs(check.remaining) === 1 ? '' : 's')
        + (check.remaining > 0 ? ' short' : ' over') + ' — ' + check.sum + ' of ' + duration + ' minutes.';
    status.classList.toggle('warn', check.remaining !== 0);
    host.querySelectorAll('[data-agenda-index]').forEach(function (input) {
      input.addEventListener('input', function () {
        var index = Number(input.getAttribute('data-agenda-index'));
        ui.prepAgenda[index].minutes = Math.max(0, Math.round(Number(input.value) || 0));
        var statusEl = $('#agenda-status');
        var durationNow = Number($('#f-duration').value || 30);
        var result = K.validateAgenda(ui.prepAgenda, durationNow);
        statusEl.textContent = result.remaining === 0
          ? 'Agenda adds up: ' + result.sum + ' of ' + durationNow + ' minutes. Good to go.'
          : 'Agenda is ' + Math.abs(result.remaining) + ' minute' + (Math.abs(result.remaining) === 1 ? '' : 's')
            + (result.remaining > 0 ? ' short' : ' over') + ' — ' + result.sum + ' of ' + durationNow + ' minutes.';
        statusEl.classList.toggle('warn', result.remaining !== 0);
      });
    });
  }

  /** Render the question picker for the chosen service type. */
  function renderQuestionPicker() {
    var host = $('#question-picker');
    if (!host) return;
    var service = $('#f-service').value;
    var bank = K.questionBankFor(service);
    host.innerHTML = bank.map(function (q, i) {
      var picked = ui.prepQuestions.indexOf(q) !== -1;
      return '<label class="check-row"><input type="checkbox" data-question-index="' + i + '"' + (picked ? ' checked' : '') + '> <span>' + esc(q) + '</span></label>';
    }).join('');
    updateQuestionStatus();
    host.querySelectorAll('[data-question-index]').forEach(function (box) {
      box.addEventListener('change', function () {
        var q = bank[Number(box.getAttribute('data-question-index'))];
        if (box.checked && ui.prepQuestions.indexOf(q) === -1) ui.prepQuestions.push(q);
        if (!box.checked) ui.prepQuestions = ui.prepQuestions.filter(function (x) { return x !== q; });
        updateQuestionStatus();
      });
    });
  }

  function updateQuestionStatus() {
    var el = $('#question-status');
    if (!el) return;
    var n = ui.prepQuestions.length;
    el.textContent = n + ' question' + (n === 1 ? '' : 's') + ' picked — pick 5–8.';
    el.classList.toggle('warn', n < 5 || n > 8);
  }

  function renderPrepChecklist() {
    var host = $('#prep-checklist');
    if (!host) return;
    host.innerHTML = K.CHECKLIST_ITEMS.map(function (item) {
      return '<label class="check-row"><input type="checkbox" data-checklist-id="' + esc(item.id) + '"> <span>' + esc(item.label) + '</span></label>';
    }).join('');
  }

  /** Wire the prep form after it is rendered. */
  function bindPrep() {
    renderAgendaEditor();
    renderQuestionPicker();
    renderPrepChecklist();
    $('#f-duration').addEventListener('change', function () {
      ui.prepAgenda = K.defaultAgenda(Number($('#f-duration').value || 30));
      renderAgendaEditor();
    });
    $('#f-service').addEventListener('change', function () {
      ui.prepQuestions = K.questionBankFor($('#f-service').value).slice(0, 6);
      renderQuestionPicker();
    });
    $('#prep-form').addEventListener('submit', function (event) {
      event.preventDefault();
      var checklist = {};
      document.querySelectorAll('[data-checklist-id]').forEach(function (box) {
        checklist[box.getAttribute('data-checklist-id')] = box.checked;
      });
      var call = K.newCall({
        clientName: $('#f-client').value.trim(),
        company: $('#f-company').value.trim(),
        contact: $('#f-contact').value.trim() || $('#f-client').value.trim(),
        contactEmail: $('#f-email').value.trim(),
        serviceType: $('#f-service').value,
        date: $('#f-date').value,
        time: $('#f-time').value,
        durationMinutes: Number($('#f-duration').value),
        needs: $('#f-needs').value.trim(),
        budgetHint: $('#f-budget-hint').value.trim(),
        currency: $('#f-currency').value,
        source: $('#f-source').value.trim(),
        agenda: ui.prepAgenda.map(function (s) { return { id: s.id, title: s.title, minutes: s.minutes }; }),
        questions: ui.prepQuestions.slice(),
        checklist: checklist,
      });
      var problems = K.validateCall(call);
      var box = $('#prep-problems');
      if (problems.length) {
        box.hidden = false;
        box.innerHTML = '<strong>Fix these before saving:</strong><ul>'
          + problems.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
        return;
      }
      state.calls.push(call);
      saveState();
      ui.prepAgenda = null;
      ui.prepQuestions = null;
      toast('Call saved for ' + call.clientName + '.');
      setView('calls');
    });
  }

  // ---------------------------------------------------------------------------
  // Calls list (history)
  // ---------------------------------------------------------------------------

  function renderCalls() {
    var query = ui.search.trim().toLowerCase();
    var list = state.calls.slice().sort(function (a, b) {
      return (a.date + ' ' + (a.time || '')).localeCompare(b.date + ' ' + (b.time || ''));
    }).filter(function (c) {
      if (ui.filter !== 'all' && c.status !== ui.filter) return false;
      if (!query) return true;
      return (c.clientName + ' ' + (c.company || '') + ' ' + (c.contact || '')).toLowerCase().includes(query);
    });

    var html = '<section class="card"><h2>Calls</h2>'
      + '<div class="filters"><input type="search" id="call-search" placeholder="Search by client or company…" value="' + esc(ui.search) + '" aria-label="Search calls">'
      + '<select id="call-filter" aria-label="Filter by outcome">' + filterOptions() + '</select></div>'
      + '<p class="muted">' + list.length + ' call' + (list.length === 1 ? '' : 's') + ' shown.</p>';

    if (list.length === 0) {
      html += '<p class="muted">No calls yet. <button class="link-btn" data-action="goto-prep">Prepare your first call</button> or <button class="link-btn" data-action="load-demo">load the demo call</button>.</p>';
    } else {
      html += '<div class="call-list">' + list.map(callCard).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  function filterOptions() {
    var options = [['all', 'All outcomes']].concat(K.OUTCOMES.map(function (o) { return [o, K.OUTCOME_LABELS[o]]; }));
    return options.map(function (pair) {
      return '<option value="' + pair[0] + '"' + (ui.filter === pair[0] ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
    }).join('');
  }

  function callCard(call) {
    var score = K.scoreCall(call);
    var flags = K.activeRedFlags(call);
    return '<article class="call-card">'
      + '<div class="call-head"><div><strong>' + esc(call.clientName) + '</strong>'
      + (call.company ? ' <span class="muted">(' + esc(call.company) + ')</span>' : '') + '<br>'
      + '<span class="muted">' + esc(call.serviceType) + ' · ' + esc(K.formatDate(call.date))
      + (call.time ? ' at ' + esc(call.time) : '') + ' · ' + call.durationMinutes + ' min</span></div>'
      + '<span class="badge badge-' + esc(call.status) + '">' + esc(K.OUTCOME_LABELS[call.status] || call.status) + '</span></div>'
      + '<p class="muted">Score: <strong>' + score.total + '/100 — ' + esc(score.verdict.label) + '</strong>'
      + (score.capped ? ' (capped by a severe red flag)' : '')
      + (flags.length ? ' · ' + flags.length + ' red flag' + (flags.length === 1 ? '' : 's') : '')
      + (call.proposalValueMinor > 0 ? ' · Proposal ' + esc(K.formatMoney(call.proposalValueMinor, call.currency)) : '')
      + '</p>'
      + '<div class="actions">'
      + '<button class="btn btn-primary" data-action="start-live" data-id="' + esc(call.id) + '">Start live call</button>'
      + '<button class="btn" data-action="open-post" data-id="' + esc(call.id) + '">Post-call</button>'
      + '<button class="btn" data-action="show-recap" data-id="' + esc(call.id) + '">Recap</button>'
      + '<button class="btn" data-action="delete-call" data-id="' + esc(call.id) + '">Delete</button>'
      + '</div></article>';
  }

  function bindCalls() {
    var search = $('#call-search');
    if (search) search.addEventListener('input', function () { ui.search = search.value; render(); var el = $('#call-search'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
    var filter = $('#call-filter');
    if (filter) filter.addEventListener('change', function () { ui.filter = filter.value; render(); });
  }

  // ---------------------------------------------------------------------------
  // Live call mode
  // ---------------------------------------------------------------------------

  var liveInterval = null;

  function stopLiveTimer() {
    if (liveInterval) { clearInterval(liveInterval); liveInterval = null; }
  }

  function startLive(callId) {
    var call = findCall(callId);
    if (!call) return;
    ui.live = { callId: callId, sectionIndex: 0, sectionStartedAt: Date.now(), callStartedAt: Date.now() };
    setView('live', callId);
    liveInterval = setInterval(tickLiveTimer, 1000);
  }

  function tickLiveTimer() {
    if (!ui.live) return;
    var call = findCall(ui.live.callId);
    if (!call) { stopLiveTimer(); return; }
    var section = call.agenda[ui.live.sectionIndex];
    if (!section) return;
    var timer = K.sectionTimer(ui.live.sectionStartedAt, section.minutes);
    var total = K.totalElapsedSeconds(ui.live.callStartedAt);
    var remainingEl = $('#live-section-remaining');
    if (remainingEl) {
      remainingEl.textContent = K.formatSeconds(timer.remainingSeconds) + (timer.isOverrun ? ' — overrun by ' + K.formatSeconds(timer.overrunSeconds) : ' left');
      remainingEl.classList.toggle('warn', timer.isOverrun);
    }
    var elapsedEl = $('#live-section-elapsed');
    if (elapsedEl) elapsedEl.textContent = 'Section elapsed ' + K.formatSeconds(timer.elapsedSeconds);
    var totalEl = $('#live-total-elapsed');
    if (totalEl) totalEl.textContent = 'Total elapsed ' + K.formatSeconds(total);
  }

  function renderLive() {
    var call = findCall(ui.selectedId);
    if (!call || !ui.live) {
      return '<section class="card"><h2>Live call</h2><p class="muted">Pick a call from the Calls list and press “Start live call”.</p></section>';
    }
    var section = call.agenda[ui.live.sectionIndex];
    var timer = K.sectionTimer(ui.live.sectionStartedAt, section.minutes);
    var total = K.totalElapsedSeconds(ui.live.callStartedAt);
    var score = K.scoreCall(call);
    var notes = call.notes || {};

    var html = '<section class="card live-card"><h2>Live call — ' + esc(call.clientName)
      + (call.company ? ' (' + esc(call.company) + ')' : '') + '</h2>'
      + '<p class="muted">' + esc(call.serviceType) + ' · ' + call.durationMinutes + ' min · ' + esc(K.formatDate(call.date)) + '</p>'
      + '<div class="timer-box"><div><span class="timer-label">Current section</span><strong>' + esc(section.title) + '</strong> (' + section.minutes + ' min planned)</div>'
      + '<div class="timer-big" id="live-section-remaining">' + K.formatSeconds(timer.remainingSeconds) + ' left</div>'
      + '<div class="muted"><span id="live-section-elapsed">Section elapsed ' + K.formatSeconds(timer.elapsedSeconds) + '</span> · <span id="live-total-elapsed">Total elapsed ' + K.formatSeconds(total) + '</span></div>'
      + '<div class="progress"><div class="progress-fill' + (timer.isOverrun ? ' overrun' : '') + '" style="width:' + Math.min(100, timer.percentUsed) + '%"></div></div>'
      + (timer.isOverrun ? '<p class="warn"><strong>Overrun:</strong> this section is ' + K.formatSeconds(timer.overrunSeconds) + ' over its planned time. Wrap up or move on.</p>' : '')
      + '</div>'
      + '<div class="section-steps">' + call.agenda.map(function (s, i) {
        return '<button class="step' + (i === ui.live.sectionIndex ? ' active' : '') + '" data-action="live-section" data-index="' + i + '">' + (i + 1) + '. ' + esc(s.title) + ' (' + s.minutes + 'm)</button>';
      }).join('') + '</div>'
      + '<div class="actions"><button class="btn btn-primary" data-action="live-next">Next section →</button>'
      + '<button class="btn" data-action="live-end">End call &amp; score it</button></div>'
      + '<h3>Questions to ask</h3><ul>' + call.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>'
      + '<h3>Live notes — write it in their words</h3>'
      + '<div class="grid-2">'
      + noteField('Problem (their words)', 'problem', notes.problem)
      + noteField('Impact / cost of the problem', 'impact', notes.impact)
      + noteField('Budget', 'budget', notes.budget)
      + noteField('Timeline', 'timeline', notes.timeline)
      + noteField('Decision-maker', 'decisionMaker', notes.decisionMaker)
      + noteField('Alternatives mentioned', 'alternatives', notes.alternatives)
      + '</div>'
      + '<h3>Red flags</h3><div id="live-flags">'
      + K.RED_FLAGS.map(function (flag) {
        var active = K.activeRedFlags(call).some(function (f) { return f.id === flag.id; });
        return '<label class="check-row flag-' + flag.severity + '"><input type="checkbox" data-flag-id="' + esc(flag.id) + '"' + (call.redFlags && call.redFlags[flag.id] ? ' checked' : '') + '> <span>' + esc(flag.label) + ' <em>(' + flag.severity + (active && !(call.redFlags && call.redFlags[flag.id]) ? ' — detected in notes' : '') + ')</em></span></label>';
      }).join('') + '</div>'
      + '<h3>Qualification score (BANT) — <span id="live-score">' + score.total + '/100 · ' + esc(score.verdict.label) + '</span></h3>'
      + '<p class="muted">' + esc(score.verdict.advice) + (score.capped ? ' A severe red flag caps this call at 54.' : '') + '</p>'
      + '<div class="score-grid">' + ['budget', 'authority', 'need', 'timeline'].map(function (key) {
        var dim = score.dimensions[key];
        var saved = (call.scores && call.scores[key]) || {};
        return '<label><span>' + esc(key.charAt(0).toUpperCase() + key.slice(1)) + ' — <strong data-score-value="' + key + '">' + dim.points + '</strong>/25</span>'
          + '<input type="range" min="0" max="25" step="1" value="' + dim.points + '" data-score-key="' + key + '" aria-label="' + esc(key) + ' score">'
          + '<input type="text" placeholder="Evidence (what did they say?)" value="' + esc(saved.evidence || '') + '" data-evidence-key="' + key + '" aria-label="' + esc(key) + ' evidence"></label>';
      }).join('') + '</div>'
      + '<div class="actions"><button class="btn" data-action="live-suggest">Suggest scores from notes</button></div>'
      + '</section>';
    return html;
  }

  function noteField(label, key, value) {
    return '<label><span>' + esc(label) + '</span><textarea rows="2" data-note-key="' + esc(key) + '">' + esc(value || '') + '</textarea></label>';
  }

  function bindLive() {
    var call = findCall(ui.selectedId);
    if (!call || !ui.live) return;
    document.querySelectorAll('[data-note-key]').forEach(function (input) {
      input.addEventListener('input', function () {
        call.notes[input.getAttribute('data-note-key')] = input.value;
        saveState();
      });
    });
    document.querySelectorAll('[data-flag-id]').forEach(function (box) {
      box.addEventListener('change', function () {
        call.redFlags[box.getAttribute('data-flag-id')] = box.checked;
        saveState();
        render(); // refresh detected flags + score
      });
    });
    document.querySelectorAll('[data-score-key]').forEach(function (slider) {
      slider.addEventListener('input', function () {
        var key = slider.getAttribute('data-score-key');
        call.scores[key] = call.scores[key] || {};
        call.scores[key].points = Number(slider.value);
        saveState();
        var label = document.querySelector('[data-score-value="' + key + '"]');
        if (label) label.textContent = slider.value;
        var score = K.scoreCall(call);
        var el = $('#live-score');
        if (el) el.textContent = score.total + '/100 · ' + score.verdict.label;
      });
    });
    document.querySelectorAll('[data-evidence-key]').forEach(function (input) {
      input.addEventListener('input', function () {
        var key = input.getAttribute('data-evidence-key');
        call.scores[key] = call.scores[key] || {};
        call.scores[key].evidence = input.value;
        saveState();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Post-call
  // ---------------------------------------------------------------------------

  function renderPost() {
    var call = findCall(ui.selectedId);
    if (!call) {
      return '<section class="card"><h2>Post-call</h2><p class="muted">Pick a call from the Calls list first.</p></section>';
    }
    var score = K.scoreCall(call);
    var recap = K.buildRecap(call);
    var draft = K.followUpDraft(call, ui.draftPath);
    var flags = K.activeRedFlags(call);

    var html = '<section class="card"><h2>Post-call — ' + esc(call.clientName)
      + (call.company ? ' (' + esc(call.company) + ')' : '') + '</h2>'
      + '<p><strong>Score: ' + score.total + '/100 — ' + esc(score.verdict.label) + '</strong> · ' + esc(score.verdict.advice)
      + (score.capped ? ' (Capped at 54 by a severe red flag.)' : '') + '</p>'
      + '<div class="score-grid">' + ['budget', 'authority', 'need', 'timeline'].map(function (key) {
        var dim = score.dimensions[key];
        return '<p><strong>' + esc(key.charAt(0).toUpperCase() + key.slice(1)) + ':</strong> ' + dim.points + '/25 — ' + esc(dim.reason) + '</p>';
      }).join('') + '</div>'
      + (flags.length ? '<p class="warn"><strong>Red flags:</strong> ' + flags.map(function (f) { return esc(f.label) + ' (' + f.severity + ')'; }).join('; ') + '</p>' : '<p>No red flags spotted.</p>')
      + '<h3>5-line recap</h3><ol>' + recap.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ol>'
      + '<h3>Follow-up email</h3>'
      + '<div class="tabs" role="tablist">'
      + [['proposal', 'Send proposal'], ['small-step', 'Smaller paid step'], ['decline', 'Polite decline']].map(function (pair) {
        return '<button class="tab' + (ui.draftPath === pair[0] ? ' active' : '') + '" data-action="draft-path" data-path="' + pair[0] + '">' + pair[1] + '</button>';
      }).join('') + '</div>'
      + '<p><strong>Subject:</strong> ' + esc(draft.subject) + '</p>'
      + '<pre class="draft">' + esc(draft.body) + '</pre>'
      + '<div class="actions"><button class="btn" data-action="copy-draft">Copy email</button>'
      + '<button class="btn" data-action="copy-recap" data-id="' + esc(call.id) + '">Copy recap</button></div>'
      + '<h3>Next step &amp; outcome</h3>'
      + '<div class="grid-2">'
      + field('Next step', '<input type="text" id="post-next" value="' + esc(call.nextStep || '') + '" placeholder="e.g. Send the proposal by Friday">')
      + field('Follow-up date', '<input type="date" id="post-followup" value="' + esc(call.followUpDate || '') + '">')
      + field('Proposal value (' + esc(call.currency) + ', major units)', '<input type="number" id="post-value" min="0" step="any" value="' + (call.proposalValueMinor > 0 ? K.fromMinorUnits(call.proposalValueMinor, call.currency) : '') + '" placeholder="e.g. 75000">')
      + field('Outcome', '<select id="post-status">' + K.OUTCOMES.map(function (o) {
        return '<option value="' + o + '"' + (call.status === o ? ' selected' : '') + '>' + esc(K.OUTCOME_LABELS[o]) + '</option>';
      }).join('') + '</select>')
      + '</div>'
      + '<div class="actions"><button class="btn btn-primary" data-action="save-post">Save post-call</button>'
      + '<button class="btn" data-action="export-recap" data-id="' + esc(call.id) + '">Download recap (.md)</button>'
      + '<button class="btn" data-action="print-recap" data-id="' + esc(call.id) + '">Print / Save as PDF</button></div>'
      + '</section>';
    return html;
  }

  function bindPost() {
    var call = findCall(ui.selectedId);
    if (!call) return;
    $('#post-next').addEventListener('input', function (e) { call.nextStep = e.target.value; saveState(); });
    $('#post-followup').addEventListener('change', function (e) { call.followUpDate = e.target.value; saveState(); });
    $('#post-value').addEventListener('input', function (e) {
      var amount = Number(e.target.value);
      call.proposalValueMinor = Number.isFinite(amount) && amount >= 0 ? K.toMinorUnits(amount, call.currency) : 0;
      saveState();
    });
    $('#post-status').addEventListener('change', function (e) { call.status = e.target.value; saveState(); });
  }

  // ---------------------------------------------------------------------------
  // Recap view (printable)
  // ---------------------------------------------------------------------------

  function renderRecap() {
    var call = findCall(ui.selectedId);
    if (!call) return '<section class="card"><p class="muted">No call selected.</p></section>';
    var md = K.buildMarkdownRecap(call);
    return '<section class="card"><h2>Recap — ' + esc(call.clientName) + '</h2>'
      + '<pre class="draft">' + esc(md) + '</pre>'
      + '<div class="actions"><button class="btn" data-action="copy-recap" data-id="' + esc(call.id) + '">Copy recap</button>'
      + '<button class="btn" data-action="export-recap" data-id="' + esc(call.id) + '">Download recap (.md)</button>'
      + '<button class="btn" data-action="print-recap" data-id="' + esc(call.id) + '">Print / Save as PDF</button>'
      + '<button class="btn" data-action="open-post" data-id="' + esc(call.id) + '">Back to post-call</button></div></section>';
  }

  /** Fill the print-only area with the recap and open the print dialog. */
  function printRecap(callId) {
    var call = findCall(callId);
    if (!call) return;
    var area = $('#print-area');
    var score = K.scoreCall(call);
    area.innerHTML = '<h1>Discovery Call Recap — ' + esc(call.clientName) + (call.company ? ' (' + esc(call.company) + ')' : '') + '</h1>'
      + '<p>' + esc(call.serviceType) + ' · ' + esc(K.formatDate(call.date)) + ' · ' + call.durationMinutes + ' min · Score ' + score.total + '/100 (' + esc(score.verdict.label) + ')</p>'
      + '<ol>' + K.buildRecap(call).map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ol>'
      + '<h2>Follow-up</h2><p>' + esc(K.followUpDraft(call, 'proposal').subject) + '</p>'
      + '<pre>' + esc(K.followUpDraft(call, 'proposal').body) + '</pre>';
    window.print();
  }

  // ---------------------------------------------------------------------------
  // Render + global actions
  // ---------------------------------------------------------------------------

  function render() {
    var view = $('#view');
    var html = '';
    if (ui.view === 'dashboard') html = renderDashboard();
    else if (ui.view === 'prep') html = renderPrep();
    else if (ui.view === 'calls') html = renderCalls();
    else if (ui.view === 'live') html = renderLive();
    else if (ui.view === 'post') html = renderPost();
    else if (ui.view === 'recap') html = renderRecap();
    view.innerHTML = html;
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === ui.view
        || (ui.view === 'live' && btn.getAttribute('data-view') === 'calls')
        || (ui.view === 'post' && btn.getAttribute('data-view') === 'calls')
        || (ui.view === 'recap' && btn.getAttribute('data-view') === 'calls'));
    });
    if (ui.view === 'prep') bindPrep();
    if (ui.view === 'calls') bindCalls();
    if (ui.view === 'live') bindLive();
    if (ui.view === 'post') bindPost();
    if (ui.view === 'live' && ui.live && !liveInterval) liveInterval = setInterval(tickLiveTimer, 1000);
  }

  /** One delegated click handler for every button in the app. */
  document.addEventListener('click', function (event) {
    var target = event.target.closest('[data-action], .nav-btn');
    if (!target) return;
    var action = target.getAttribute('data-action');
    var view = target.getAttribute('data-view');
    if (view) { setView(view); return; }
    var id = target.getAttribute('data-id');
    var call = id ? findCall(id) : null;

    if (action === 'goto-prep') { setView('prep'); }
    else if (action === 'load-demo') {
      if (state.calls.some(function (c) { return c.id === 'call-demo-bluepeak'; })) {
        toast('The demo call is already in your list.');
      } else {
        state.calls.push(K.sampleCall());
        saveState();
        toast('Demo call loaded: Bluepeak Fitness Studio.');
      }
      render();
    }
    else if (action === 'export-json') {
      download('discovery-calls-backup.json', K.exportJSON(state.calls), 'application/json');
      toast('JSON backup downloaded.');
    }
    else if (action === 'export-csv') {
      download('discovery-calls.csv', K.buildCallsCSV(state.calls), 'text/csv');
      toast('CSV downloaded.');
    }
    else if (action === 'import-json') { $('#import-file').click(); }
    else if (action === 'reset') {
      if (window.confirm('Delete ALL calls and start over? This cannot be undone.')) {
        state.calls = [];
        saveState();
        toast('All data cleared.');
        render();
      }
    }
    else if (action === 'prep-reset') {
      ui.prepAgenda = null;
      ui.prepQuestions = null;
      render();
    }
    else if (action === 'start-live') { startLive(id); }
    else if (action === 'open-post') { setView('post', id); }
    else if (action === 'show-recap') { setView('recap', id); }
    else if (action === 'delete-call') {
      if (call && window.confirm('Delete the call with ' + call.clientName + '?')) {
        state.calls = state.calls.filter(function (c) { return c.id !== id; });
        saveState();
        toast('Call deleted.');
        render();
      }
    }
    else if (action === 'live-section') {
      if (ui.live) {
        ui.live.sectionIndex = Number(target.getAttribute('data-index'));
        ui.live.sectionStartedAt = Date.now();
        render();
      }
    }
    else if (action === 'live-next') {
      if (ui.live && call) {
        if (ui.live.sectionIndex < call.agenda.length - 1) {
          ui.live.sectionIndex += 1;
          ui.live.sectionStartedAt = Date.now();
          render();
        } else {
          endLiveCall();
        }
      }
    }
    else if (action === 'live-end') { endLiveCall(); }
    else if (action === 'live-suggest') {
      if (call) {
        var suggested = K.suggestDimensionScores(call.notes);
        ['budget', 'authority', 'need', 'timeline'].forEach(function (key) {
          call.scores[key] = { points: suggested[key].points, evidence: call.scores[key] && call.scores[key].evidence ? call.scores[key].evidence : suggested[key].reason };
        });
        saveState();
        render();
        toast('Scores suggested from your notes — adjust them if needed.');
      }
    }
    else if (action === 'draft-path') {
      ui.draftPath = target.getAttribute('data-path');
      render();
    }
    else if (action === 'copy-draft') {
      if (call) {
        var draft = K.followUpDraft(call, ui.draftPath);
        copyText('Subject: ' + draft.subject + '\n\n' + draft.body, 'Email draft');
      }
    }
    else if (action === 'copy-recap') {
      if (call) copyText(K.buildMarkdownRecap(call), 'Recap');
    }
    else if (action === 'export-recap') {
      if (call) {
        download('recap-' + slug(call.clientName) + '.md', K.buildMarkdownRecap(call), 'text/markdown');
        toast('Recap downloaded.');
      }
    }
    else if (action === 'print-recap') { printRecap(id); }
    else if (action === 'save-post') {
      if (call) {
        var problems = K.validateCall(call);
        if (problems.length) {
          toast('Saved with warnings: ' + problems.join(' '));
        } else {
          toast('Post-call saved for ' + call.clientName + '.');
        }
        saveState();
        setView('calls');
      }
    }
  });

  /** End the live call: mark it held and move to post-call. */
  function endLiveCall() {
    if (!ui.live) return;
    var call = findCall(ui.live.callId);
    stopLiveTimer();
    ui.live = null;
    if (call) {
      if (call.status === 'scheduled') call.status = 'held';
      saveState();
      toast('Call ended — now write the recap and follow-up.');
      setView('post', call.id);
    } else {
      setView('calls');
    }
  }

  /** Import a JSON backup file. */
  document.addEventListener('change', function (event) {
    if (event.target && event.target.id === 'import-file') {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var result = K.importJSON(String(reader.result || ''));
        var existing = new Set(state.calls.map(function (c) { return c.id; }));
        var added = 0;
        result.calls.forEach(function (c) {
          if (!existing.has(c.id)) { state.calls.push(c); added += 1; }
        });
        saveState();
        var message = added + ' call' + (added === 1 ? '' : 's') + ' imported.';
        if (result.problems.length) message += ' ' + result.problems.join(' ');
        toast(message);
        render();
      };
      reader.readAsText(file);
      event.target.value = '';
    }
  });

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  render();
})();
