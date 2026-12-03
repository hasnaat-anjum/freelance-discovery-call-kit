/**
 * tests/test-callkit.js — unit tests for js/callkit.js (pure logic, no DOM).
 *
 * Run:  node --test tests/test-callkit.js
 * Uses only node:test + node:assert — no npm dependencies.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const CallKit = require('../js/callkit.js');

const {
  CURRENCIES, getCurrency, toMinorUnits, fromMinorUnits, formatMoney,
  SERVICE_TYPES, QUESTION_BANK, questionBankFor,
  defaultAgenda, agendaSum, agendaRemaining, validateAgenda,
  RED_FLAGS, detectRedFlagsFromNotes, activeRedFlags, hasSevereRedFlag,
  verdictFor, clampDimension, suggestDimensionScores, scoreCall,
  sectionTimer, totalElapsedSeconds, formatSeconds,
  todayISO, isValidISODate, addDays, formatDate,
  newCall, validateCall, buildRecap, followUpDraft,
  csvCell, buildCallsCSV, buildMarkdownRecap, exportJSON, importJSON,
  computeStats, sampleCall, escapeHtml,
} = CallKit;

// --- agenda ----------------------------------------------------------------

describe('agenda', () => {
  it('defaultAgenda(30) sums to 30 with 5 sections', () => {
    const agenda = defaultAgenda(30);
    assert.equal(agenda.length, 5);
    assert.equal(agendaSum(agenda), 30);
    assert.equal(agenda[0].title, 'Welcome & plan');
    assert.equal(agenda[4].title, 'Close & next step');
  });

  it('defaultAgenda(45) and (60) both sum exactly to the duration', () => {
    assert.equal(agendaSum(defaultAgenda(45)), 45);
    assert.equal(agendaSum(defaultAgenda(60)), 60);
  });

  it('agendaRemaining reports the unassigned minutes', () => {
    assert.equal(agendaRemaining(defaultAgenda(30), 30), 0);
    assert.equal(agendaRemaining([{ minutes: 10 }, { minutes: 5 }], 30), 15);
    assert.equal(agendaRemaining([{ minutes: 20 }, { minutes: 15 }], 30), -5);
  });

  it('validateAgenda passes when sections sum to the duration', () => {
    const result = validateAgenda(defaultAgenda(45), 45);
    assert.equal(result.valid, true);
    assert.equal(result.sum, 45);
    assert.equal(result.remaining, 0);
    assert.deepEqual(result.problems, []);
  });

  it('validateAgenda flags a short agenda with the missing minutes', () => {
    const result = validateAgenda([{ title: 'Intro', minutes: 10 }], 30);
    assert.equal(result.valid, false);
    assert.equal(result.remaining, 20);
    assert.match(result.problems.join(' '), /20 minutes short/);
  });

  it('validateAgenda flags an over-long agenda', () => {
    const result = validateAgenda([{ title: 'Intro', minutes: 40 }], 30);
    assert.equal(result.valid, false);
    assert.equal(result.remaining, -10);
    assert.match(result.problems.join(' '), /10 minutes over/);
  });

  it('validateAgenda flags a section with 0 minutes and an empty agenda', () => {
    assert.match(validateAgenda([{ title: 'Intro', minutes: 0 }], 30).problems.join(' '), /more than 0 minutes/);
    assert.match(validateAgenda([], 30).problems.join(' '), /at least one agenda section/);
  });
});

// --- question bank ---------------------------------------------------------

describe('question bank', () => {
  it('all 6 service types exist', () => {
    assert.equal(SERVICE_TYPES.length, 6);
    assert.ok(SERVICE_TYPES.includes('Web Design & Development'));
    assert.ok(SERVICE_TYPES.includes('General/Other'));
  });

  it('every service type has at least 8 questions', () => {
    SERVICE_TYPES.forEach((type) => {
      assert.ok(QUESTION_BANK[type].length >= 8, `${type} has fewer than 8 questions`);
    });
  });

  it('questionBankFor falls back to General/Other for unknown types', () => {
    assert.equal(questionBankFor('Something Else')[0], QUESTION_BANK['General/Other'][0]);
    assert.equal(questionBankFor('SEO & Digital Marketing').length, 10);
  });
});

// --- timer / section math --------------------------------------------------

describe('timer math', () => {
  it('sectionTimer counts elapsed and remaining within a section', () => {
    const t = sectionTimer(1000000, 5, 1000000 + 120000);
    assert.equal(t.elapsedSeconds, 120);
    assert.equal(t.remainingSeconds, 180);
    assert.equal(t.isOverrun, false);
    assert.equal(t.overrunSeconds, 0);
    assert.equal(t.percentUsed, 40);
  });

  it('sectionTimer reports overrun once the section runs long', () => {
    const t = sectionTimer(1000000, 5, 1000000 + 330000);
    assert.equal(t.elapsedSeconds, 330);
    assert.equal(t.remainingSeconds, -30);
    assert.equal(t.isOverrun, true);
    assert.equal(t.overrunSeconds, 30);
  });

  it('sectionTimer at exactly the limit is not an overrun', () => {
    const t = sectionTimer(1000000, 5, 1000000 + 300000);
    assert.equal(t.remainingSeconds, 0);
    assert.equal(t.isOverrun, false);
  });

  it('totalElapsedSeconds measures the whole call', () => {
    assert.equal(totalElapsedSeconds(1000000, 1000000 + 754000), 754);
    assert.equal(totalElapsedSeconds(1000000, 999000), 0); // never negative
  });

  it('formatSeconds renders mm:ss and h:mm:ss', () => {
    assert.equal(formatSeconds(0), '00:00');
    assert.equal(formatSeconds(90), '01:30');
    assert.equal(formatSeconds(600), '10:00');
    assert.equal(formatSeconds(3661), '1:01:01');
    assert.equal(formatSeconds(-5), '00:00');
  });
});

// --- qualification scoring -------------------------------------------------

describe('qualification scoring', () => {
  it('a fully-evidenced call scores Strong fit', () => {
    const call = sampleCall();
    const score = scoreCall(call);
    assert.ok(score.total >= 75, `expected 75+, got ${score.total}`);
    assert.equal(score.verdict.label, 'Strong fit');
    assert.equal(score.capped, false);
    assert.equal(score.dimensions.budget.points, 22);
    assert.equal(score.dimensions.authority.points, 23);
    assert.equal(score.dimensions.need.points, 23);
    assert.equal(score.dimensions.timeline.points, 22);
  });

  it('verdict bands: 75+ Strong, 55–74 Qualified, 35–54 Weak, <35 Walk away', () => {
    assert.equal(verdictFor(100).label, 'Strong fit');
    assert.equal(verdictFor(75).label, 'Strong fit');
    assert.equal(verdictFor(74).label, 'Qualified');
    assert.equal(verdictFor(55).label, 'Qualified');
    assert.equal(verdictFor(54).label, 'Weak');
    assert.equal(verdictFor(35).label, 'Weak');
    assert.equal(verdictFor(34).label, 'Walk away');
    assert.equal(verdictFor(0).label, 'Walk away');
  });

  it('a severe red flag caps the total at 54 — never Strong or Qualified', () => {
    const call = sampleCall();
    call.redFlags = { exposure: true };
    const score = scoreCall(call);
    assert.equal(score.rawTotal, 90);
    assert.equal(score.total, 54);
    assert.equal(score.capped, true);
    assert.equal(score.verdict.label, 'Weak');
    assert.equal(score.severeFlags.length, 1);
    assert.equal(score.severeFlags[0].id, 'exposure');
  });

  it('a watch-only flag does not cap the score', () => {
    const call = sampleCall();
    call.redFlags = { 'vague-scope': true };
    const score = scoreCall(call);
    assert.equal(score.capped, false);
    assert.equal(score.total, 90);
    assert.equal(score.verdict.label, 'Strong fit');
  });

  it('an empty call scores low and gets the Walk away verdict', () => {
    const score = scoreCall(newCall({ clientName: 'Nobody Yet' }));
    assert.ok(score.total < 35, `expected <35, got ${score.total}`);
    assert.equal(score.verdict.label, 'Walk away');
  });

  it('saved dimension scores override the notes suggestion', () => {
    const call = sampleCall();
    call.scores = { budget: { points: 5, evidence: 'Would not share a figure.' } };
    const score = scoreCall(call);
    assert.equal(score.dimensions.budget.points, 5);
    assert.equal(score.dimensions.budget.reason, 'Would not share a figure.');
    assert.equal(score.dimensions.budget.fromNotes, false);
    assert.equal(score.dimensions.authority.fromNotes, true);
  });

  it('clampDimension keeps scores inside 0–25', () => {
    assert.equal(clampDimension(99), 25);
    assert.equal(clampDimension(-4), 0);
    assert.equal(clampDimension(12.6), 13);
    assert.equal(clampDimension('not a number'), 0);
  });

  it('suggestDimensionScores reads budget, authority, need and timeline from notes', () => {
    const suggested = suggestDimensionScores({
      problem: 'Our site is slow and we lose sales every day.',
      impact: 'Losing about Rs. 50,000 a month.',
      budget: 'Rs. 100,000 approved.',
      timeline: 'Need it live in 2 weeks before launch.',
      decisionMaker: 'I am the owner, I decide.',
      alternatives: '',
    });
    assert.equal(suggested.budget.points, 22);
    assert.equal(suggested.authority.points, 23);
    assert.equal(suggested.need.points, 23);
    assert.equal(suggested.timeline.points, 22);
  });

  it('suggestDimensionScores scores a no-budget, no-decision-maker call near zero', () => {
    const suggested = suggestDimensionScores({
      problem: '', impact: '',
      budget: 'They have no budget and will not share one.',
      timeline: '',
      decisionMaker: 'I need to ask my boss before deciding.',
      alternatives: '',
    });
    assert.equal(suggested.budget.points, 0);
    assert.equal(suggested.authority.points, 5);
    assert.equal(suggested.need.points, 5);
    assert.equal(suggested.timeline.points, 5);
  });
});

// --- red flags ---------------------------------------------------------------

describe('red flags', () => {
  it('all 9 flags are defined with a severity', () => {
    assert.equal(RED_FLAGS.length, 9);
    assert.equal(RED_FLAGS.filter((f) => f.severity === 'severe').length, 5);
    assert.equal(RED_FLAGS.filter((f) => f.severity === 'watch').length, 4);
  });

  it('detectRedFlagsFromNotes spots exposure and free-work language', () => {
    const found = detectRedFlagsFromNotes({
      problem: 'They want great exposure and a free sample before paying anything.',
      impact: '', budget: '', timeline: '', decisionMaker: '', alternatives: '',
    });
    const ids = found.map((f) => f.id);
    assert.ok(ids.includes('exposure'));
    assert.ok(ids.includes('free-work'));
  });

  it('detectRedFlagsFromNotes returns nothing for clean notes', () => {
    assert.deepEqual(detectRedFlagsFromNotes({ problem: 'We need a faster website.' }), []);
    assert.deepEqual(detectRedFlagsFromNotes({}), []);
  });

  it('activeRedFlags merges ticked flags with notes-detected ones, no duplicates', () => {
    const call = sampleCall();
    call.redFlags = { exposure: true };
    call.notes.problem = 'They offered great exposure instead of pay.';
    const active = activeRedFlags(call);
    assert.equal(active.length, 1);
    assert.equal(active[0].source, 'ticked');
  });

  it('hasSevereRedFlag is true for severe flags, false for watch flags', () => {
    const severe = sampleCall();
    severe.redFlags = { 'no-budget': true };
    assert.equal(hasSevereRedFlag(severe), true);
    const watch = sampleCall();
    watch.redFlags = { 'ghosted-before': true };
    assert.equal(hasSevereRedFlag(watch), false);
    assert.equal(hasSevereRedFlag(sampleCall()), false);
  });
});

// --- follow-up drafts --------------------------------------------------------

describe('follow-up drafts', () => {
  it('proposal draft quotes the client’s own words and names the company', () => {
    const draft = followUpDraft(sampleCall(), 'proposal');
    assert.equal(draft.path, 'proposal');
    assert.match(draft.subject, /Bluepeak Fitness Studio/);
    assert.match(draft.body, /Our old website is slow/);
    assert.match(draft.body, /Rs/);
    assert.match(draft.body, /75,000/);
  });

  it('decline draft is polite and does not promise a proposal', () => {
    const draft = followUpDraft(sampleCall(), 'decline');
    assert.equal(draft.path, 'decline');
    assert.match(draft.subject, /Thanks for your time/);
    assert.match(draft.body, /right fit/);
    assert.doesNotMatch(draft.body, /proposal/i);
  });

  it('small-step draft offers a small paid first step', () => {
    const draft = followUpDraft(sampleCall(), 'small-step');
    assert.equal(draft.path, 'small-step');
    assert.match(draft.subject, /smaller first step/i);
    assert.match(draft.body, /small paid first step/);
    assert.match(draft.body, /Send the proposal with homepage mock-up/);
  });

  it('all three paths produce a subject and a non-empty body', () => {
    ['proposal', 'decline', 'small-step'].forEach((path) => {
      const draft = followUpDraft(sampleCall(), path);
      assert.ok(draft.subject.length > 5, `${path} subject too short`);
      assert.ok(draft.body.length > 50, `${path} body too short`);
    });
  });

  it('unknown path falls back to the proposal draft', () => {
    assert.equal(followUpDraft(sampleCall(), 'mystery').path, 'proposal');
  });
});

// --- recap -------------------------------------------------------------------

describe('recap', () => {
  it('buildRecap returns exactly 5 lines covering the whole call', () => {
    const lines = buildRecap(sampleCall());
    assert.equal(lines.length, 5);
    assert.match(lines[0], /Our old website is slow/);
    assert.match(lines[1], /10 trial bookings a week/);
    assert.match(lines[2], /Rs\. 60,000 to Rs\. 80,000/);
    assert.match(lines[2], /3 weeks/);
    assert.match(lines[2], /owner and founder/);
    assert.match(lines[3], /none spotted/);
    assert.match(lines[4], /Send the proposal/);
    assert.match(lines[4], /90\/100 \(Strong fit\)/);
  });

  it('buildRecap names red flags on a flagged call', () => {
    const call = sampleCall();
    call.redFlags = { exposure: true };
    assert.match(buildRecap(call)[3], /exposure/i);
    assert.match(buildRecap(call)[4], /54\/100 \(Weak\)/);
  });
});

// --- money (integer minor units) ----------------------------------------------

describe('money', () => {
  it('toMinorUnits converts major to minor units without float drift', () => {
    assert.equal(toMinorUnits(49.99, 'USD'), 4999);
    assert.equal(toMinorUnits(0.1, 'USD') + toMinorUnits(0.2, 'USD'), 30);
    assert.equal(toMinorUnits(1500, 'PKR'), 1500); // PKR has 0 decimals
    assert.equal(toMinorUnits(100.555, 'USD'), 10056); // rounds to cents
  });

  it('fromMinorUnits converts back', () => {
    assert.equal(fromMinorUnits(150050, 'USD'), 1500.5);
    assert.equal(fromMinorUnits(75000, 'PKR'), 75000);
  });

  it('formatMoney formats all 6 currencies', () => {
    assert.match(formatMoney(15000, 'PKR'), /Rs/);
    assert.match(formatMoney(15000, 'PKR'), /15,000/);
    assert.equal(formatMoney(123456, 'USD'), '$1,234.56');
    assert.equal(formatMoney(123456, 'GBP'), '£1,234.56');
    assert.match(formatMoney(123456, 'EUR'), /1.234,56/);
    assert.match(formatMoney(123456, 'INR'), /1,234\.56/);
    assert.match(formatMoney(123456, 'AED'), /AED/);
  });

  it('unknown currency falls back to USD', () => {
    assert.equal(formatMoney(5000, 'XXX'), '$50.00');
    assert.equal(getCurrency('XXX').code, 'USD');
  });

  it('all 6 currencies are defined', () => {
    assert.equal(Object.keys(CURRENCIES).length, 6);
    ['PKR', 'USD', 'GBP', 'EUR', 'INR', 'AED'].forEach((code) => assert.ok(CURRENCIES[code]));
  });

  it('pipeline sums stay exact in minor units (no float drift)', () => {
    const values = [toMinorUnits(19.99, 'USD'), toMinorUnits(29.99, 'USD'), toMinorUnits(9.99, 'USD')];
    assert.equal(values.reduce((a, b) => a + b, 0), 5997);
    assert.equal(formatMoney(5997, 'USD'), '$59.97');
  });
});

// --- validation ----------------------------------------------------------------

describe('validation', () => {
  it('the demo call is valid', () => {
    assert.deepEqual(validateCall(sampleCall()), []);
  });

  it('empty client name is reported', () => {
    const call = sampleCall();
    call.clientName = '   ';
    assert.match(validateCall(call).join(' '), /client name/);
  });

  it('bad dates are reported (impossible day, wrong format, empty)', () => {
    assert.equal(isValidISODate('2026-02-30'), false);
    assert.equal(isValidISODate('2026-13-01'), false);
    assert.equal(isValidISODate('15/11/2026'), false);
    assert.equal(isValidISODate(''), false);
    assert.equal(isValidISODate('2026-11-15'), true);
    assert.equal(isValidISODate('2024-02-29'), true); // leap year
    const call = sampleCall();
    call.date = '2026-02-30';
    assert.match(validateCall(call).join(' '), /valid call date/);
  });

  it('negative money is rejected', () => {
    const call = sampleCall();
    call.proposalValueMinor = -500;
    assert.match(validateCall(call).join(' '), /cannot be negative/);
    call.proposalValueMinor = 0;
    call.budgetHintMinor = -1;
    assert.match(validateCall(call).join(' '), /cannot be negative/);
  });

  it('a broken agenda and too few questions are both reported', () => {
    const call = sampleCall();
    call.agenda = [{ id: 's1', title: 'Intro', minutes: 5 }];
    call.questions = ['Only one question'];
    const problems = validateCall(call);
    assert.ok(problems.length >= 2);
    assert.match(problems.join(' '), /short of the 30-minute call/);
    assert.match(problems.join(' '), /5–8 questions/);
  });

  it('an invalid follow-up date is reported', () => {
    const call = sampleCall();
    call.followUpDate = 'not-a-date';
    assert.match(validateCall(call).join(' '), /follow-up date/);
  });
});

// --- dates ---------------------------------------------------------------------

describe('dates', () => {
  it('addDays rolls over month and year ends', () => {
    assert.equal(addDays('2026-11-28', 5), '2026-12-03');
    assert.equal(addDays('2026-12-30', 5), '2027-01-04');
  });

  it('formatDate renders 2026-11-15 as "15 Nov 2026"', () => {
    assert.equal(formatDate('2026-11-15'), '15 Nov 2026');
    assert.equal(formatDate(''), '—');
  });

  it('todayISO returns today in YYYY-MM-DD form', () => {
    assert.match(todayISO(), /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(isValidISODate(todayISO()), true);
  });
});

// --- exports --------------------------------------------------------------------

describe('exports', () => {
  it('csvCell escapes commas, quotes and newlines', () => {
    assert.equal(csvCell('plain'), 'plain');
    assert.equal(csvCell('has, comma'), '"has, comma"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
    assert.equal(csvCell(null), '');
  });

  it('buildCallsCSV has a header and one row per call', () => {
    const csv = buildCallsCSV([sampleCall(), sampleCall()]);
    const lines = csv.split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /Client,Company,Contact,Service/);
    assert.match(lines[1], /Bluepeak Fitness Studio/);
    assert.match(lines[1], /Strong fit/);
  });

  it('buildCallsCSV of an empty list is just the header', () => {
    assert.equal(buildCallsCSV([]).split('\n').length, 1);
  });

  it('buildMarkdownRecap contains the recap, score and next step', () => {
    const md = buildMarkdownRecap(sampleCall());
    assert.match(md, /# Discovery Call Recap — Sara Malik \(Bluepeak Fitness Studio\)/);
    assert.match(md, /## 5-line recap/);
    assert.match(md, /90\/100 — Strong fit/);
    assert.match(md, /Budget: 22\/25/);
    assert.match(md, /Send the proposal with homepage mock-up/);
    assert.match(md, /Rs/);
    assert.match(md, /75,000/);
  });

  it('JSON export round-trips through importJSON', () => {
    const calls = [sampleCall(), newCall({ clientName: 'Test Client', date: '2026-12-05' })];
    const { calls: restored, problems } = importJSON(exportJSON(calls));
    assert.deepEqual(problems, []);
    assert.equal(restored.length, 2);
    assert.equal(restored[0].clientName, 'Sara Malik');
    assert.equal(restored[0].company, 'Bluepeak Fitness Studio');
    assert.equal(restored[1].clientName, 'Test Client');
  });

  it('importJSON reports bad JSON and entries without a client name', () => {
    assert.equal(importJSON('{not json').calls.length, 0);
    assert.ok(importJSON('{not json').problems.length > 0);
    const { calls, problems } = importJSON(JSON.stringify([{ clientName: '' }, { clientName: 'OK' }]));
    assert.equal(calls.length, 1);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /no client name/);
  });
});

// --- stats ----------------------------------------------------------------------

describe('stats', () => {
  function callsFixture() {
    const held = sampleCall(); // held, score 90, proposal 75,000 PKR
    const won = sampleCall();
    won.id = 'call-won'; won.clientName = 'Won Client'; won.status = 'won';
    const lost = sampleCall();
    lost.id = 'call-lost'; lost.clientName = 'Lost Client'; lost.status = 'lost'; lost.proposalValueMinor = 50000;
    const noShow = sampleCall();
    noShow.id = 'call-noshow'; noShow.clientName = 'No Show Client'; noShow.status = 'no-show'; noShow.proposalValueMinor = 0;
    const scheduled = newCall({ clientName: 'Future Client', date: '2026-12-10', followUpDate: '2026-12-03' });
    const overdue = sampleCall();
    overdue.id = 'call-overdue'; overdue.clientName = 'Overdue Client'; overdue.status = 'proposal-sent'; overdue.followUpDate = '2026-12-01';
    return [held, won, lost, noShow, scheduled, overdue];
  }

  it('computeStats counts held calls, show rate, qualified rate and win rate', () => {
    const stats = computeStats(callsFixture(), '2026-12-03');
    assert.equal(stats.total, 6);
    assert.equal(stats.held, 4); // held, won, lost, proposal-sent
    assert.equal(stats.showRate, 83); // 5 of 6 showed (1 no-show)
    assert.equal(stats.qualifiedRate, 100); // all held calls score 90
    assert.equal(stats.winRate, 50); // 1 won of 2 decided
  });

  it('computeStats sums open pipeline value and average deal value in minor units', () => {
    const stats = computeStats(callsFixture(), '2026-12-03');
    // open proposals: held (75,000) + proposal-sent (75,000) = 150,000 PKR minor units
    assert.equal(stats.pipelineValueMinor, 150000);
    assert.equal(stats.averageDealMinor, 75000); // one won deal at 75,000
  });

  it('computeStats splits follow-ups into due today and overdue', () => {
    const stats = computeStats(callsFixture(), '2026-12-03');
    assert.equal(stats.followUpDue.length, 0);
    assert.equal(stats.followUpOverdue.length, 1);
    assert.equal(stats.followUpOverdue[0].clientName, 'Overdue Client');
    assert.equal(stats.noShows.length, 1);
    assert.equal(stats.noShows[0].clientName, 'No Show Client');
  });

  it('computeStats on an empty list returns zeros, not NaN', () => {
    const stats = computeStats([], '2026-12-03');
    assert.equal(stats.total, 0);
    assert.equal(stats.showRate, 0);
    assert.equal(stats.qualifiedRate, 0);
    assert.equal(stats.winRate, 0);
    assert.equal(stats.pipelineValueMinor, 0);
    assert.equal(stats.averageDealMinor, 0);
  });
});

// --- sample call + helpers -------------------------------------------------------

describe('sample call and helpers', () => {
  it('sampleCall is a complete 30-minute Web Design call for Bluepeak Fitness Studio', () => {
    const call = sampleCall();
    assert.equal(call.company, 'Bluepeak Fitness Studio');
    assert.equal(call.contact, 'Sara Malik');
    assert.equal(call.serviceType, 'Web Design & Development');
    assert.equal(call.durationMinutes, 30);
    assert.equal(call.questions.length, 6);
    assert.equal(agendaSum(call.agenda), 30);
    assert.deepEqual(validateCall(call), []);
  });

  it('sampleCall scores 90/100 Strong fit', () => {
    const score = scoreCall(sampleCall());
    assert.equal(score.total, 90);
    assert.equal(score.rawTotal, 90);
    assert.equal(score.verdict.key, 'strong');
  });

  it('escapeHtml neutralises script injection', () => {
    assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    assert.equal(escapeHtml("it's"), 'it&#39;s');
    assert.equal(escapeHtml(null), '');
  });

  it('newCall defaults to a valid 30-minute agenda with 6 questions', () => {
    const call = newCall({ clientName: 'Fresh Client' });
    assert.equal(call.durationMinutes, 30);
    assert.equal(agendaSum(call.agenda), 30);
    assert.equal(call.questions.length, 6);
    assert.equal(call.status, 'scheduled');
  });
});
