/**
 * freelance-discovery-call-kit — js/callkit.js
 *
 * Pure discovery-call logic with NO DOM dependencies, so the same code can
 * be unit-tested in Node (see tests/test-callkit.js) and run in the browser.
 *
 * Money is handled in the smallest currency unit (cents / paisa) as
 * integers wherever possible, so pipeline values never suffer
 * floating-point drift (e.g. 0.1 + 0.2). Display formatting uses
 * Intl.NumberFormat.
 *
 * A "call" is one discovery call with a prospective client. It moves
 * through three stages:
 *   1. PREP      — client details, timed agenda, picked questions, checklist
 *   2. LIVE CALL — per-section notes, red flags, qualification scoring
 *   3. POST-CALL — 5-line recap, follow-up email draft, outcome tracking
 */

// ---------------------------------------------------------------------------
// Currencies
// ---------------------------------------------------------------------------

/** Currencies the app offers. `decimals` is the number of minor units. */
const CURRENCIES = {
  PKR: { code: 'PKR', symbol: 'Rs.', locale: 'en-PK', decimals: 0, label: 'Pakistani Rupee (PKR)' },
  USD: { code: 'USD', symbol: '$', locale: 'en-US', decimals: 2, label: 'US Dollar (USD)' },
  GBP: { code: 'GBP', symbol: '£', locale: 'en-GB', decimals: 2, label: 'British Pound (GBP)' },
  EUR: { code: 'EUR', symbol: '€', locale: 'de-DE', decimals: 2, label: 'Euro (EUR)' },
  INR: { code: 'INR', symbol: '₹', locale: 'en-IN', decimals: 2, label: 'Indian Rupee (INR)' },
  AED: { code: 'AED', symbol: 'AED', locale: 'en-AE', decimals: 2, label: 'UAE Dirham (AED)' },
};

/** Fall back to USD for any unknown currency code. */
function getCurrency(code) {
  return CURRENCIES[code] || CURRENCIES.USD;
}

/** Convert a user-entered amount (e.g. 1500.50) to minor units (150050). */
function toMinorUnits(amount, currencyCode) {
  const currency = getCurrency(currencyCode);
  const factor = Math.pow(10, currency.decimals);
  return Math.round(Number(amount || 0) * factor);
}

/** Convert minor units back to a display amount (e.g. 150050 -> 1500.50). */
function fromMinorUnits(minorUnits, currencyCode) {
  const currency = getCurrency(currencyCode);
  return minorUnits / Math.pow(10, currency.decimals);
}

/** Format a minor-unit amount as a money string, e.g. "Rs. 1,500" / "$1,234.56". */
function formatMoney(minorUnits, currencyCode) {
  const currency = getCurrency(currencyCode);
  const amount = fromMinorUnits(minorUnits, currencyCode);
  return new Intl.NumberFormat(currency.locale, {
    style: 'currency',
    currency: currency.code,
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals,
  }).format(amount);
}

// ---------------------------------------------------------------------------
// Service types and question bank
// ---------------------------------------------------------------------------

/** The six service types a freelancer can pick when preparing a call. */
const SERVICE_TYPES = [
  'Web Design & Development',
  'SEO & Digital Marketing',
  'Writing & Content',
  'Virtual Assistant',
  'Graphic Design',
  'General/Other',
];

/**
 * Discovery questions per service type. Every list has at least 8
 * questions: the freelancer picks 5–8 of them before the call so the
 * conversation stays focused instead of drifting.
 */
const QUESTION_BANK = {
  'Web Design & Development': [
    'What does your current website (or lack of one) cost you right now?',
    'What should a visitor do first when they land on your site?',
    'Who is your ideal customer, and what do they need to believe before they buy?',
    'Which websites do you admire, and what do you like about them?',
    'What pages or features are must-haves, and what is just nice to have?',
    'Do you already have a logo, brand colours, photos and written content?',
    'How will you measure whether the new website worked (calls, sales, sign-ups)?',
    'Who will approve the design, and how many rounds of changes do you expect?',
    'What is your deadline, and what happens if we miss it?',
    'Have you worked with a developer before — what went well, and what did not?',
  ],
  'SEO & Digital Marketing': [
    'Where do most of your customers find you today?',
    'What does one new customer earn you, on average?',
    'Which keywords or searches should bring people to you?',
    'Who are your main competitors online, and what are they doing better?',
    'What have you already tried (ads, social media, SEO) and what happened?',
    'What does success look like in 3 months — traffic, leads, or sales?',
    'Do you have Google Business Profile, Search Console or Analytics set up?',
    'Who writes your content now, and who approves it?',
    'What is your monthly marketing budget, and how is it split today?',
    'What would make you say this engagement was worth every rupee?',
  ],
  'Writing & Content': [
    'Who reads your content, and what do you want them to do after reading it?',
    'What topics or questions do your customers keep asking you?',
    'What tone should the writing have — formal, friendly, expert, playful?',
    'Do you have existing content to update, or are we starting from scratch?',
    'How long should each piece be, and how often do you need it?',
    'Who approves the drafts, and how fast do they usually reply?',
    'What has not worked with writers you used before?',
    'How will you judge a good article — traffic, leads, shares, or sales?',
    'Do you need research, interviews, or SEO keywords included?',
    'What is your deadline for the first batch, and what comes after it?',
  ],
  'Virtual Assistant': [
    'Which tasks eat most of your time each week?',
    'What does a perfect week look like if those tasks are off your plate?',
    'Which tools do you already use (email, calendar, CRM, spreadsheets)?',
    'What decisions can I make alone, and what needs your approval first?',
    'How do you prefer to communicate — email, WhatsApp, calls — and how often?',
    'What has gone wrong with assistants or staff in the past?',
    'How many hours a week do you need, and are they fixed or flexible?',
    'What is the first task you would hand over on day one?',
    'How will you know the help is working — hours saved, faster replies, fewer mistakes?',
    'Are there any systems, passwords or sensitive data I would need access to?',
  ],
  'Graphic Design': [
    'Where will people see this design — social media, print, your website, packaging?',
    'What feeling should it give people in the first three seconds?',
    'Do you have brand guidelines, a logo, fonts or colours I must use?',
    'Which designs do you like, and which ones do you dislike — and why?',
    'What is the one message this design must communicate?',
    'Who approves the final design, and how many revision rounds do you expect?',
    'Do you need the source files, and in which formats?',
    'What is the deadline, and is it tied to a launch, event or campaign?',
    'Have you worked with a designer before — what went well, and what did not?',
    'What does success look like — more sales, more sign-ups, a stronger brand?',
  ],
  'General/Other': [
    'What problem made you look for help right now?',
    'What have you already tried to fix it, and what happened?',
    'What does success look like in 3 months if this works?',
    'What happens if this problem stays unsolved for another 6 months?',
    'Who else is involved in deciding this, and what do they care about?',
    'What is your budget range for solving this properly?',
    'What is your deadline, and what is driving it?',
    'What would make you say this was money well spent?',
    'Is there anything you definitely do NOT want in how we work together?',
    'What is the smallest first step that would prove this is working?',
  ],
};

/** Return the question bank for a service type (falls back to General/Other). */
function questionBankFor(serviceType) {
  return QUESTION_BANK[serviceType] || QUESTION_BANK['General/Other'];
}

// ---------------------------------------------------------------------------
// Agenda
// ---------------------------------------------------------------------------

/** The five sections every discovery call runs through, in order. */
const AGENDA_TITLES = [
  'Welcome & plan',
  'Their business',
  'Problem & impact',
  'Decision & timing',
  'Close & next step',
];

/**
 * Build the default agenda for a call of `durationMinutes` minutes.
 * The split scales with the duration (roughly 10% / 20% / 30% / 20% / 20%)
 * and always sums exactly to the duration.
 */
function defaultAgenda(durationMinutes) {
  const duration = Math.max(5, Math.round(Number(durationMinutes) || 30));
  const shares = [0.1, 0.2, 0.3, 0.2, 0.2];
  const minutes = shares.map((share) => Math.max(1, Math.round(duration * share)));
  // Fix any rounding drift on the longest section (Problem & impact).
  const drift = duration - minutes.reduce((sum, m) => sum + m, 0);
  minutes[2] += drift;
  return AGENDA_TITLES.map((title, i) => ({ id: `section-${i + 1}`, title, minutes: minutes[i] }));
}

/** Total minutes of an agenda. */
function agendaSum(sections) {
  return (sections || []).reduce((sum, s) => sum + (Math.max(0, Number(s.minutes) || 0)), 0);
}

/** Minutes still unassigned: call duration minus the agenda sum. */
function agendaRemaining(sections, durationMinutes) {
  return Number(durationMinutes || 0) - agendaSum(sections);
}

/**
 * Validate an agenda against the call duration.
 * Returns { sum, remaining, valid, problems }.
 */
function validateAgenda(sections, durationMinutes) {
  const problems = [];
  const sum = agendaSum(sections);
  const remaining = Number(durationMinutes || 0) - sum;
  if (!Array.isArray(sections) || sections.length === 0) {
    problems.push('Add at least one agenda section.');
  }
  (sections || []).forEach((section, i) => {
    if (!section.title || !String(section.title).trim()) {
      problems.push(`Agenda section ${i + 1} needs a title.`);
    }
    if (!(Number(section.minutes) > 0)) {
      problems.push(`Agenda section ${i + 1} needs more than 0 minutes.`);
    }
  });
  if (remaining !== 0) {
    problems.push(
      remaining > 0
        ? `Agenda is ${remaining} minute${remaining === 1 ? '' : 's'} short of the ${durationMinutes}-minute call — add the missing minutes.`
        : `Agenda is ${-remaining} minute${remaining === -1 ? '' : 's'} over the ${durationMinutes}-minute call — trim some minutes.`,
    );
  }
  return { sum, remaining, valid: problems.length === 0, problems };
}

// ---------------------------------------------------------------------------
// Pre-call checklist
// ---------------------------------------------------------------------------

/** The five things to do before dialling in. */
const CHECKLIST_ITEMS = [
  { id: 'confirm-time', label: 'Confirm the time by email or message' },
  { id: 'open-website', label: 'Open their website / social profiles and skim them' },
  { id: 'price-range', label: 'Have a rough price range in mind' },
  { id: 'test-tech', label: 'Test microphone and screen share' },
  { id: 'notes-open', label: 'Notes doc open and ready' },
];

// ---------------------------------------------------------------------------
// Red flags
// ---------------------------------------------------------------------------

/**
 * Red flags a freelancer can tick during (or after) the call.
 * severity "severe" flags are deal-breakers: any one of them caps the
 * qualification score at 54, so the call can never score "Strong fit" or
 * "Qualified". "watch" flags are warnings worth noting, not blockers.
 */
const RED_FLAGS = [
  { id: 'no-budget', label: 'No budget / won’t share budget', severity: 'severe', keywords: ['no budget', 'will not share budget', 'wont share budget', 'refuses to share budget', 'no money'] },
  { id: 'no-decision-maker', label: 'No decision-maker present', severity: 'severe', keywords: ['not the decision maker', 'not the decision-maker', 'need to ask my boss', 'need to ask my partner', 'someone else decides'] },
  { id: 'exposure', label: 'Offers “exposure” instead of pay', severity: 'severe', keywords: ['exposure', 'great exposure', 'pay you in exposure', 'for exposure'] },
  { id: 'free-work', label: 'Wants free work / free sample', severity: 'severe', keywords: ['free sample', 'free trial work', 'do a free test', 'work for free', 'free work'] },
  { id: 'unrealistic-deadline', label: 'Unrealistic deadline', severity: 'watch', keywords: ['by tomorrow', 'need it tomorrow', 'urgent', 'asap', 'impossible deadline'] },
  { id: 'vague-scope', label: 'Vague scope', severity: 'watch', keywords: ['not sure what i want', 'vague', 'just make something', 'you decide everything'] },
  { id: 'badmouths-last', label: 'Badmouths last freelancer', severity: 'watch', keywords: ['last freelancer was terrible', 'last freelancer was awful', 'fired the last freelancer', 'previous freelancer was useless'] },
  { id: 'start-before-price', label: 'Asks to start before agreeing price', severity: 'severe', keywords: ['start before we agree', 'start now and we will sort the price', 'begin before price', 'start first, pay later'] },
  { id: 'ghosted-before', label: 'Ghosted before', severity: 'watch', keywords: ['ghosted', 'disappeared last time', 'went silent before'] },
];

/** Look up a red flag definition by id. */
function redFlagById(id) {
  return RED_FLAGS.find((flag) => flag.id === id) || null;
}

/**
 * Detect red flags from the live notes text alone (keyword matching).
 * Returns the matching flag definitions. The freelancer can also tick
 * flags manually — detection is a safety net, not a replacement.
 */
function detectRedFlagsFromNotes(notes) {
  const text = Object.values(notes || {})
    .filter((value) => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  if (!text.trim()) return [];
  return RED_FLAGS.filter((flag) =>
    flag.keywords.some((keyword) => text.includes(keyword)),
  );
}

/** All active red flags for a call: manually ticked + detected from notes. */
function activeRedFlags(call) {
  const found = new Map();
  const checked = call && call.redFlags ? call.redFlags : {};
  Object.keys(checked).forEach((id) => {
    if (checked[id]) {
      const flag = redFlagById(id);
      if (flag) found.set(id, { ...flag, source: 'ticked' });
    }
  });
  detectRedFlagsFromNotes(call ? call.notes : {}).forEach((flag) => {
    if (!found.has(flag.id)) found.set(flag.id, { ...flag, source: 'detected in notes' });
  });
  return Array.from(found.values());
}

/** True when at least one severe red flag is active on the call. */
function hasSevereRedFlag(call) {
  return activeRedFlags(call).some((flag) => flag.severity === 'severe');
}

// ---------------------------------------------------------------------------
// Qualification scoring (BANT-style, 0–100)
// ---------------------------------------------------------------------------

/** Verdict bands for a (possibly capped) total score. */
function verdictFor(total) {
  if (total >= 75) return { key: 'strong', label: 'Strong fit', advice: 'Send the proposal fast — this client is ready.' };
  if (total >= 55) return { key: 'qualified', label: 'Qualified', advice: 'Worth a proposal — confirm the open points first.' };
  if (total >= 35) return { key: 'weak', label: 'Weak', advice: 'Only proceed with a small paid first step, or walk away.' };
  return { key: 'walk-away', label: 'Walk away', advice: 'Politely decline — this call is not worth chasing.' };
}

/** Clamp a dimension score to its 0–25 range. */
function clampDimension(points) {
  const value = Number(points);
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(25, Math.round(value)));
}

/**
 * Suggest dimension scores from the notes text, so the freelancer gets a
 * starting point instead of a blank form. Each dimension is 0–25.
 * The freelancer can still adjust every score and add evidence text.
 */
function suggestDimensionScores(notes) {
  const n = notes || {};
  const lower = (value) => String(value || '').toLowerCase();
  const has = (value, words) => words.some((word) => lower(value).includes(word));

  // --- Budget (25): a real number or range in the budget note is strong.
  let budget = 5;
  let budgetReason = 'No budget information captured yet.';
  if (has(n.budget, ['no budget', 'will not share', 'wont share', 'refuses to share', 'no money', 'free'])) {
    budget = 0;
    budgetReason = 'Client has no budget or will not share one.';
  } else if (/\d/.test(String(n.budget || ''))) {
    budget = 22;
    budgetReason = 'A budget figure or range was mentioned.';
  } else if (has(n.budget, ['flexible', 'depends', 'reasonable', 'open to'])) {
    budget = 15;
    budgetReason = 'Budget sounds flexible but no figure was given.';
  }

  // --- Authority (25): is the decision-maker in the room?
  let authority = 5;
  let authorityReason = 'Decision-maker unclear from the notes.';
  if (has(n.decisionMaker, ['i decide', 'i am the decision', 'i’m the decision', 'im the decision', 'owner', 'founder', 'ceo', 'i approve'])) {
    authority = 23;
    authorityReason = 'The decision-maker was on the call.';
  } else if (has(n.decisionMaker, ['need to ask', 'my boss', 'my partner', 'someone else', 'committee', 'board'])) {
    authority = 5;
    authorityReason = 'The decision-maker was not on the call.';
  } else if (String(n.decisionMaker || '').trim()) {
    authority = 15;
    authorityReason = 'A decision-maker was named but presence is unclear.';
  }

  // --- Need (25): a concrete problem with a real cost is a strong need.
  let need = 5;
  let needReason = 'Problem and impact are not clear yet.';
  const problemFilled = String(n.problem || '').trim().length > 10;
  const impactFilled = String(n.impact || '').trim().length > 10;
  if (problemFilled && impactFilled) {
    need = 23;
    needReason = 'Clear problem with a stated cost or impact.';
  } else if (problemFilled) {
    need = 15;
    needReason = 'Problem captured, but its cost or impact is unclear.';
  }

  // --- Timeline (25): a specific date or week beats "sometime".
  let timeline = 5;
  let timelineReason = 'No clear timeline captured yet.';
  if (/\d/.test(String(n.timeline || '')) && has(n.timeline, ['week', 'month', 'day', 'date', 'by ', 'before', 'launch', 'deadline'])) {
    timeline = 22;
    timelineReason = 'A specific timeline or deadline was given.';
  } else if (has(n.timeline, ['asap', 'urgent', 'soon', 'this week', 'next week'])) {
    timeline = 18;
    timelineReason = 'Timeline is urgent but not pinned to a date.';
  } else if (String(n.timeline || '').trim()) {
    timeline = 12;
    timelineReason = 'A timeline was mentioned but it is vague.';
  }

  return {
    budget: { points: budget, reason: budgetReason },
    authority: { points: authority, reason: authorityReason },
    need: { points: need, reason: needReason },
    timeline: { points: timeline, reason: timelineReason },
  };
}

/**
 * Score a call. Uses the freelancer's own dimension scores when they have
 * been set, otherwise the suggestion from the notes. A severe red flag
 * caps the total at 54 — the call can never be "Strong fit" or "Qualified".
 *
 * Returns { dimensions, rawTotal, total, capped, verdict, severeFlags }.
 */
function scoreCall(call) {
  const suggested = suggestDimensionScores(call ? call.notes : {});
  const saved = (call && call.scores) || {};
  const dimensions = {};
  ['budget', 'authority', 'need', 'timeline'].forEach((key) => {
    const savedScore = saved[key] || {};
    const hasSavedPoints = savedScore.points !== undefined && savedScore.points !== null && savedScore.points !== '';
    dimensions[key] = {
      points: hasSavedPoints ? clampDimension(savedScore.points) : suggested[key].points,
      reason: (savedScore.evidence || '').trim() || suggested[key].reason,
      fromNotes: !hasSavedPoints,
    };
  });
  const rawTotal = dimensions.budget.points + dimensions.authority.points
    + dimensions.need.points + dimensions.timeline.points;
  const severeFlags = activeRedFlags(call).filter((flag) => flag.severity === 'severe');
  const capped = severeFlags.length > 0 && rawTotal > 54;
  const total = capped ? 54 : rawTotal;
  const verdict = verdictFor(total);
  return { dimensions, rawTotal, total, capped, verdict, severeFlags };
}

// ---------------------------------------------------------------------------
// Timer math (live call mode)
// ---------------------------------------------------------------------------

/**
 * Timer state for one agenda section.
 * @param {number} startedAtMs  epoch ms when the section started
 * @param {number} minutes       planned minutes for the section
 * @param {number} nowMs         epoch ms "now" (defaults to Date.now())
 * @returns {{ elapsedSeconds, remainingSeconds, overrunSeconds, isOverrun, percentUsed }}
 */
function sectionTimer(startedAtMs, minutes, nowMs) {
  const now = Number(nowMs === undefined ? Date.now() : nowMs);
  const elapsedSeconds = Math.max(0, Math.floor((now - Number(startedAtMs || now)) / 1000));
  const plannedSeconds = Math.max(0, Math.round(Number(minutes || 0) * 60));
  const remainingSeconds = plannedSeconds - elapsedSeconds;
  return {
    elapsedSeconds,
    remainingSeconds,
    overrunSeconds: Math.max(0, -remainingSeconds),
    isOverrun: remainingSeconds < 0,
    percentUsed: plannedSeconds === 0 ? 0 : Math.round((elapsedSeconds / plannedSeconds) * 100),
  };
}

/** Total elapsed seconds since the call started. */
function totalElapsedSeconds(startedAtMs, nowMs) {
  const now = Number(nowMs === undefined ? Date.now() : nowMs);
  return Math.max(0, Math.floor((now - Number(startedAtMs || now)) / 1000));
}

/** Format seconds as "mm:ss" (or "h:mm:ss" past an hour). */
function formatSeconds(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(rest).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** Today's date as YYYY-MM-DD (the format <input type="date"> expects). */
function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True only for a real calendar date in YYYY-MM-DD form (rejects 2026-02-30). */
function isValidISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** Add `days` to a YYYY-MM-DD date and return the new YYYY-MM-DD date. */
function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00`);
  date.setDate(date.getDate() + Number(days || 0));
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Format a YYYY-MM-DD date for display, e.g. "15 Nov 2026". */
function formatDate(isoDate) {
  if (!isoDate) return '—';
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ---------------------------------------------------------------------------
// Call object: creation and validation
// ---------------------------------------------------------------------------

/** Outcome stages a call moves through after it is scheduled. */
const OUTCOMES = ['scheduled', 'held', 'no-show', 'rescheduled', 'proposal-sent', 'won', 'lost', 'no-reply'];

/** Human labels for outcome stages. */
const OUTCOME_LABELS = {
  scheduled: 'Scheduled',
  held: 'Held',
  'no-show': 'No-show',
  rescheduled: 'Rescheduled',
  'proposal-sent': 'Proposal sent',
  won: 'Won',
  lost: 'Lost',
  'no-reply': 'No reply',
};

/** Follow-up paths offered after a call. */
const FOLLOW_UP_PATHS = ['proposal', 'decline', 'small-step'];

/** Create a new call with sensible defaults; `overrides` fills in fields. */
function newCall(overrides) {
  const o = overrides || {};
  const duration = Number(o.durationMinutes || 30);
  return {
    id: o.id || `call-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    clientName: o.clientName || '',
    company: o.company || '',
    contact: o.contact || '',
    contactEmail: o.contactEmail || '',
    serviceType: o.serviceType || 'Web Design & Development',
    date: o.date || todayISO(),
    time: o.time || '11:00',
    durationMinutes: duration,
    needs: o.needs || '',
    budgetHint: o.budgetHint || '',
    budgetHintMinor: Number.isInteger(o.budgetHintMinor) ? o.budgetHintMinor : 0,
    currency: o.currency || 'PKR',
    source: o.source || '',
    status: o.status || 'scheduled',
    agenda: o.agenda || defaultAgenda(duration),
    questions: o.questions || questionBankFor(o.serviceType || 'Web Design & Development').slice(0, 6),
    checklist: o.checklist || {},
    notes: o.notes || { problem: '', impact: '', budget: '', timeline: '', decisionMaker: '', alternatives: '' },
    redFlags: o.redFlags || {},
    scores: o.scores || {},
    nextStep: o.nextStep || '',
    followUpDate: o.followUpDate || '',
    proposalValueMinor: Number.isInteger(o.proposalValueMinor) ? o.proposalValueMinor : 0,
    createdAt: o.createdAt || todayISO(),
  };
}

/**
 * Validate a call. Returns an array of human-readable problems;
 * an empty array means the call is ready to save / run.
 */
function validateCall(call) {
  const problems = [];
  if (!call) return ['No call to validate.'];
  if (!call.clientName || !String(call.clientName).trim()) {
    problems.push('Add the client name.');
  }
  if (!call.date || !isValidISODate(call.date)) {
    problems.push('Add a valid call date (YYYY-MM-DD).');
  }
  if (!SERVICE_TYPES.includes(call.serviceType)) {
    problems.push('Pick a service type from the list.');
  }
  if (![30, 45, 60].includes(Number(call.durationMinutes))) {
    problems.push('Pick a call duration of 30, 45 or 60 minutes.');
  }
  if (Number(call.budgetHintMinor) < 0 || Number(call.proposalValueMinor) < 0) {
    problems.push('Money amounts cannot be negative.');
  }
  if (!Number.isInteger(Number(call.budgetHintMinor)) || !Number.isInteger(Number(call.proposalValueMinor))) {
    problems.push('Money amounts must be whole minor units (no fractions of a cent/paisa).');
  }
  const agenda = validateAgenda(call.agenda, call.durationMinutes);
  if (!agenda.valid) problems.push(...agenda.problems);
  if (!Array.isArray(call.questions) || call.questions.length < 5 || call.questions.length > 8) {
    problems.push('Pick 5–8 questions to ask on the call.');
  }
  if (call.followUpDate && !isValidISODate(call.followUpDate)) {
    problems.push('The follow-up date is not a valid date.');
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Post-call: recap and follow-up drafts
// ---------------------------------------------------------------------------

/**
 * Build the 5-line recap: problem in their words, success metric,
 * budget/timeline/decision-maker, flags, and the next step + date.
 * Returns an array of exactly 5 strings.
 */
function buildRecap(call) {
  const notes = (call && call.notes) || {};
  const score = scoreCall(call);
  const flags = activeRedFlags(call);
  const orDash = (value) => (String(value || '').trim() ? String(value).trim() : '—');
  return [
    `Problem (in their words): ${orDash(notes.problem)}`,
    `Success looks like: ${orDash(notes.impact)}`,
    `Budget: ${orDash(notes.budget)} · Timeline: ${orDash(notes.timeline)} · Decision-maker: ${orDash(notes.decisionMaker)}`,
    flags.length === 0
      ? 'Red flags: none spotted.'
      : `Red flags: ${flags.map((f) => `${f.label} (${f.severity})`).join('; ')}.`,
    `Next step: ${orDash(call.nextStep)}${call.followUpDate ? ` (follow-up ${formatDate(call.followUpDate)})` : ''} · Score: ${score.total}/100 (${score.verdict.label})`,
  ];
}

/**
 * Generate a follow-up email draft for one of the three paths, quoting the
 * client's own words back to them.
 *
 * @param {object} call
 * @param {string} path  'proposal' | 'decline' | 'small-step'
 * @returns {{ path, subject, body }}
 */
function followUpDraft(call, path) {
  const client = String((call && call.clientName) || 'there').trim() || 'there';
  const company = String((call && call.company) || '').trim();
  const who = company ? `${client} (${company})` : client;
  const problem = String((call && call.notes && call.notes.problem) || '').trim();
  const problemQuote = problem ? `\n\nYou put it well on the call: "${problem}"` : '';
  const nextStep = String((call && call.nextStep) || '').trim();
  const service = (call && call.serviceType) || 'your project';
  const proposalValue = call && call.proposalValueMinor > 0
    ? ` The proposal covers ${formatMoney(call.proposalValueMinor, call.currency || 'PKR')}.`
    : '';

  if (path === 'decline') {
    return {
      path,
      subject: `Thanks for your time — ${company || client}`,
      body: `Hi ${client},\n\nThanks for taking the time to speak with me about ${service.toLowerCase()}.${problemQuote}\n\nAfter thinking it over, I don't think I'm the right fit for this one, and I'd rather say so honestly than take on work I can't do brilliantly. I hope you find the right person quickly.\n\nWishing you and ${company || 'your team'} all the best,\nHasnaat Anjum`,
    };
  }

  if (path === 'small-step') {
    return {
      path,
      subject: `A smaller first step for ${company || client} — ${service}`,
      body: `Hi ${client},\n\nThanks for the call — it was great to hear more about ${company || 'your business'}.${problemQuote}\n\nBefore we commit to the full project, I'd suggest a small paid first step: a focused piece of work (for example, a homepage mock-up or a one-page audit) with a fixed price and a fixed delivery date. That way you can see how I work, with no big commitment.${nextStep ? `\n\nNext step: ${nextStep}.` : ''}\n\nShall I send over the details and price for that first step?\n\nBest,\nHasnaat Anjum`,
    };
  }

  // Default path: send proposal.
  return {
    path: 'proposal',
    subject: `Your proposal — ${company || client} (${service})`,
    body: `Hi ${client},\n\nThanks for the call — it was great to learn about ${company || 'your business'} and what you're trying to achieve.${problemQuote}\n\nAs promised, I'm sending your proposal for ${service.toLowerCase()}.${proposalValue}${nextStep ? `\n\nNext step: ${nextStep}.` : ''}\n\nIf anything in the proposal needs adjusting, just tell me — I'd rather get it right than rush it.\n\nBest,\nHasnaat Anjum`,
  };
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/** Escape one CSV cell (quotes, commas and newlines). */
function csvCell(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Build a CSV export of calls: one row per call, with score and outcome. */
function buildCallsCSV(calls) {
  const header = ['Client', 'Company', 'Contact', 'Service', 'Date', 'Time', 'Duration (min)', 'Status', 'Score', 'Verdict', 'Red flags', 'Proposal value', 'Next step', 'Follow-up date'];
  const rows = (calls || []).map((call) => {
    const score = scoreCall(call);
    return [
      call.clientName, call.company, call.contact, call.serviceType,
      call.date, call.time, call.durationMinutes, OUTCOME_LABELS[call.status] || call.status,
      score.total, score.verdict.label,
      activeRedFlags(call).map((f) => f.label).join('; '),
      call.proposalValueMinor > 0 ? formatMoney(call.proposalValueMinor, call.currency || 'PKR') : '',
      call.nextStep, call.followUpDate,
    ].map(csvCell).join(',');
  });
  return [header.map(csvCell).join(','), ...rows].join('\n');
}

/** Build the Markdown recap for one call (the printable / shareable record). */
function buildMarkdownRecap(call) {
  const score = scoreCall(call);
  const recap = buildRecap(call);
  const notes = (call && call.notes) || {};
  const flags = activeRedFlags(call);
  const lines = [
    `# Discovery Call Recap — ${call.clientName}${call.company ? ` (${call.company})` : ''}`,
    '',
    `**Service:** ${call.serviceType} · **Date:** ${formatDate(call.date)}${call.time ? ` at ${call.time}` : ''} · **Duration:** ${call.durationMinutes} min · **Status:** ${OUTCOME_LABELS[call.status] || call.status}`,
    '',
    '## 5-line recap',
    '',
    ...recap.map((line, i) => `${i + 1}. ${line}`),
    '',
    '## Qualification score',
    '',
    `**${score.total}/100 — ${score.verdict.label}**${score.capped ? ' (capped at 54 by a severe red flag)' : ''}`,
    '',
    `- Budget: ${score.dimensions.budget.points}/25 — ${score.dimensions.budget.reason}`,
    `- Authority: ${score.dimensions.authority.points}/25 — ${score.dimensions.authority.reason}`,
    `- Need: ${score.dimensions.need.points}/25 — ${score.dimensions.need.reason}`,
    `- Timeline: ${score.dimensions.timeline.points}/25 — ${score.dimensions.timeline.reason}`,
    '',
  ];
  if (flags.length > 0) {
    lines.push('## Red flags', '');
    flags.forEach((flag) => lines.push(`- **${flag.label}** (${flag.severity}) — ${flag.source}`));
    lines.push('');
  }
  lines.push(
    '## Live notes',
    '',
    `- Problem (their words): ${notes.problem || '—'}`,
    `- Impact / cost: ${notes.impact || '—'}`,
    `- Budget: ${notes.budget || '—'}`,
    `- Timeline: ${notes.timeline || '—'}`,
    `- Decision-maker: ${notes.decisionMaker || '—'}`,
    `- Alternatives mentioned: ${notes.alternatives || '—'}`,
    '',
    `## Next step`,
    '',
    `${call.nextStep || '—'}${call.followUpDate ? ` (follow-up ${formatDate(call.followUpDate)})` : ''}`,
    '',
  );
  if (call.proposalValueMinor > 0) {
    lines.push(`**Proposal value:** ${formatMoney(call.proposalValueMinor, call.currency || 'PKR')}`, '');
  }
  return lines.join('\n');
}

/** Serialise calls to a JSON backup string. */
function exportJSON(calls) {
  return JSON.stringify({ app: 'freelance-discovery-call-kit', version: 1, exportedAt: new Date().toISOString(), calls: calls || [] }, null, 2);
}

/**
 * Parse a JSON backup produced by exportJSON (or hand-written in the same
 * shape). Returns { calls, problems }: invalid entries are reported, not
 * silently dropped or trusted.
 */
function importJSON(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { calls: [], problems: [`Could not read the file as JSON: ${err.message}`] };
  }
  const rawCalls = Array.isArray(parsed) ? parsed : parsed.calls;
  if (!Array.isArray(rawCalls)) {
    return { calls: [], problems: ['The file does not contain a list of calls.'] };
  }
  const calls = [];
  const problems = [];
  rawCalls.forEach((raw, i) => {
    if (!raw || typeof raw !== 'object' || !String(raw.clientName || '').trim()) {
      problems.push(`Call ${i + 1} was skipped: it has no client name.`);
      return;
    }
    calls.push(newCall(raw));
  });
  return { calls, problems };
}

// ---------------------------------------------------------------------------
// Dashboard stats
// ---------------------------------------------------------------------------

/**
 * Compute dashboard stats for a list of calls.
 * @param {Array} calls
 * @param {string} today  YYYY-MM-DD used to split due / overdue follow-ups
 * @returns {{ total, held, showRate, qualifiedRate, winRate, pipelineValueMinor,
 *   averageDealMinor, noShows, followUpDue, followUpOverdue, openProposals }}
 */
function computeStats(calls, today) {
  const list = calls || [];
  const todayISOValue = today || todayISO();
  const held = list.filter((c) => ['held', 'proposal-sent', 'won', 'lost', 'no-reply'].includes(c.status));
  const scheduledTotal = list.filter((c) => ['scheduled', 'held', 'no-show', 'rescheduled', 'proposal-sent', 'won', 'lost', 'no-reply'].includes(c.status)).length;
  const noShows = list.filter((c) => c.status === 'no-show');
  const showRate = scheduledTotal === 0 ? 0 : Math.round(((scheduledTotal - noShows.length) / scheduledTotal) * 100);
  const scored = held.filter((c) => scoreCall(c).total >= 55);
  const qualifiedRate = held.length === 0 ? 0 : Math.round((scored.length / held.length) * 100);
  const decided = list.filter((c) => ['won', 'lost'].includes(c.status));
  const winRate = decided.length === 0 ? 0 : Math.round((decided.filter((c) => c.status === 'won').length / decided.length) * 100);
  const openProposals = list.filter((c) => c.status === 'proposal-sent' || c.status === 'held');
  const pipelineValueMinor = openProposals.reduce((sum, c) => sum + (Number(c.proposalValueMinor) || 0), 0);
  const wonDeals = list.filter((c) => c.status === 'won');
  const averageDealMinor = wonDeals.length === 0
    ? 0
    : Math.round(wonDeals.reduce((sum, c) => sum + (Number(c.proposalValueMinor) || 0), 0) / wonDeals.length);
  const needsFollowUp = list.filter((c) => c.followUpDate && ['held', 'proposal-sent', 'no-reply'].includes(c.status));
  return {
    total: list.length,
    held: held.length,
    showRate,
    qualifiedRate,
    winRate,
    pipelineValueMinor,
    averageDealMinor,
    noShows,
    followUpDue: needsFollowUp.filter((c) => c.followUpDate === todayISOValue),
    followUpOverdue: needsFollowUp.filter((c) => c.followUpDate < todayISOValue),
    openProposals,
  };
}

// ---------------------------------------------------------------------------
// Sample data (also used by the "Load demo call" button)
// ---------------------------------------------------------------------------

/** One complete fictional demo call, ready to run end to end. */
function sampleCall() {
  return newCall({
    id: 'call-demo-bluepeak',
    clientName: 'Sara Malik',
    company: 'Bluepeak Fitness Studio',
    contact: 'Sara Malik',
    contactEmail: 'sara@bluepeakfitness.example',
    serviceType: 'Web Design & Development',
    date: '2026-12-04',
    time: '11:00',
    durationMinutes: 30,
    needs: 'A new website that turns visitors into trial-class bookings.',
    budgetHint: 'Rs. 60,000–80,000',
    budgetHintMinor: 70000,
    currency: 'PKR',
    source: 'Instagram DM',
    status: 'held',
    agenda: defaultAgenda(30),
    questions: [
      'What does your current website (or lack of one) cost you right now?',
      'What should a visitor do first when they land on your site?',
      'Who is your ideal customer, and what do they need to believe before they buy?',
      'How will you measure whether the new website worked (calls, sales, sign-ups)?',
      'What is your deadline, and what happens if we miss it?',
      'Do you already have a logo, brand colours, photos and written content?',
    ],
    checklist: { 'confirm-time': true, 'open-website': true, 'price-range': true, 'test-tech': true, 'notes-open': true },
    notes: {
      problem: 'Our old website is slow and nobody can find the class timetable, so people message us on Instagram instead of booking.',
      impact: 'We lose about 10 trial bookings a week, roughly Rs. 25,000 a month in lost trials.',
      budget: 'Rs. 60,000 to Rs. 80,000 for the website, ready to pay 50% upfront.',
      timeline: 'We want it live in 3 weeks, before the January fitness rush.',
      decisionMaker: 'I decide — I am the owner and founder of the studio.',
      alternatives: 'Talked to one agency last month, but they quoted Rs. 200,000 and a 2-month wait.',
    },
    redFlags: {},
    scores: {},
    nextStep: 'Send the proposal with homepage mock-up by Friday.',
    followUpDate: '2026-12-05',
    proposalValueMinor: 75000,
    createdAt: '2026-12-03',
  });
}

// ---------------------------------------------------------------------------
// Small helpers shared by the UI
// ---------------------------------------------------------------------------

/** Escape text for safe HTML rendering (the UI never injects raw user text). */
function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------------------
// Exports — works in Node (tests) and in the browser (window.CallKit)
// ---------------------------------------------------------------------------

const CallKit = {
  CURRENCIES,
  getCurrency,
  toMinorUnits,
  fromMinorUnits,
  formatMoney,
  SERVICE_TYPES,
  QUESTION_BANK,
  questionBankFor,
  AGENDA_TITLES,
  defaultAgenda,
  agendaSum,
  agendaRemaining,
  validateAgenda,
  CHECKLIST_ITEMS,
  RED_FLAGS,
  redFlagById,
  detectRedFlagsFromNotes,
  activeRedFlags,
  hasSevereRedFlag,
  verdictFor,
  clampDimension,
  suggestDimensionScores,
  scoreCall,
  sectionTimer,
  totalElapsedSeconds,
  formatSeconds,
  todayISO,
  isValidISODate,
  addDays,
  formatDate,
  OUTCOMES,
  OUTCOME_LABELS,
  FOLLOW_UP_PATHS,
  newCall,
  validateCall,
  buildRecap,
  followUpDraft,
  csvCell,
  buildCallsCSV,
  buildMarkdownRecap,
  exportJSON,
  importJSON,
  computeStats,
  sampleCall,
  escapeHtml,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CallKit;
}
if (typeof window !== 'undefined') {
  window.CallKit = CallKit;
}
