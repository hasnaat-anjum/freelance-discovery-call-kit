# 📞 Freelance Discovery Call Kit

Run a first call with a new client like a pro — from prep to follow-up — free, offline, and with no account.

> **Try it:** double-click `index.html` in any browser. No build step, no dependencies, no backend, no sign-up. Your calls are stored only in your own browser (localStorage) — nothing is uploaded anywhere.

## The problem it solves

Freelancers take discovery calls every week, but the only free help is a static template to copy — or paid AI call apps (Pluely, Otter, Cluely, Backdrop) that need accounts, microphone access and API keys. **No free, local, no-signup tool actually runs the call**: a timed agenda, live notes, qualification scoring, red flags, and the follow-up email. This is that tool.

## What it does

- **Prep (before the call)** — new-call form (client, company, service, date, time, 30/45/60 min, budget hint, source), a 5-section timed agenda whose minutes must add up to the call duration, a question bank with 8–10 questions per service type (pick 5–8), and a 5-point pre-call checklist.
- **Live call mode** — per-section countdown timer with total elapsed time, "next section" button, overrun warning when a section runs long, live notes in the client's own words (problem, impact, budget, timeline, decision-maker, alternatives), and a 9-item red-flag checklist with severities.
- **Qualification score (BANT, 0–100)** — Budget 25, Authority 25, Need 25, Timeline 25, each with evidence text and a score suggested from your notes. Verdicts: Strong fit (75+), Qualified (55–74), Weak (35–54), Walk away (under 35). A **severe red flag caps the total at 54** — the call can never score Strong or Qualified.
- **Post-call** — a 5-line recap (problem in their words, success metric, budget/timeline/decision-maker, flags, next step + date) and follow-up email drafts in 3 paths — **send proposal**, **polite decline**, **smaller paid first step** — each quoting the client's own words back, with subject line and copy button. Next step + follow-up date tracked, and outcome tracking per call (scheduled → held / no-show / rescheduled → proposal sent → won / lost / no reply).
- **Dashboard & history** — calls held, show rate, qualified rate, win rate, open pipeline value, average deal value, no-show list, follow-up queue (due today / overdue), and search/filter by client or outcome.
- **Data** — auto-save to localStorage, JSON export/import (full backup), CSV export of calls, Markdown recap export per call, Print / Save as PDF (print stylesheet shows just the recap + score), Load demo call, and Reset (with confirm).

## Who it benefits

- **Freelancers** (designers, developers, writers, marketers, virtual assistants) — stop winging first calls. Walk in with a plan, stay on time, and know in numbers whether the client is worth a proposal.
- **New freelancers** — learn what a good discovery call looks like: the questions to ask, the red flags to watch for, and how to follow up without sounding desperate.
- **Small business owners & sellers** — qualify leads before spending hours on proposals that go nowhere.

## How to use it

1. Open `index.html` in your browser (double-click it, or run `python3 -m http.server` in this folder and visit `http://localhost:8000`).
2. **Prep:** click **+ New call**, fill in the client, set the agenda minutes so they add up, pick 5–8 questions, tick the checklist, and save.
3. **Live call:** open the call from **Calls** and press **Start live call**. Follow the timer, take notes in the client's words, tick any red flags, and adjust the qualification scores.
4. **Post-call:** press **End call & score it**. Read the 5-line recap, pick a follow-up path, copy the email, set the next step and follow-up date, and save the outcome.
5. **Dashboard** shows your show rate, qualified rate, win rate, pipeline value and what is due for follow-up.

Tip: click **Load demo call** first (or open `examples/sample-call.json`) to see a finished call — Bluepeak Fitness Studio, scored 90/100 Strong fit — then run it end to end.

## Demo

The demo call (also in `examples/sample-call.json`, recap in `examples/sample-recap.md`) scores **90/100 — Strong fit**:

| Dimension | Score | Why |
|---|---|---|
| Budget | 22/25 | A budget figure or range was mentioned (Rs. 60,000–80,000, 50% upfront) |
| Authority | 23/25 | The decision-maker was on the call (Sara Malik, owner and founder) |
| Need | 23/25 | Clear problem with a stated cost (losing ~10 trial bookings a week) |
| Timeline | 22/25 | A specific timeline was given (live in 3 weeks) |

Follow-up subjects it generates:

- Proposal: `Your proposal — Bluepeak Fitness Studio (Web Design & Development)`
- Polite decline: `Thanks for your time — Bluepeak Fitness Studio`
- Smaller paid step: `A smaller first step for Bluepeak Fitness Studio — Web Design & Development`

## Technologies

- HTML, CSS and vanilla JavaScript — no build step, no framework, no dependencies.
- No external requests: no fonts, no CDN, no tracking. Works from `file://`.
- All money in integer minor units (cents/paisa) — no floating-point drift — formatted with `Intl.NumberFormat` for PKR, USD, GBP, EUR, INR and AED.
- Pure-logic core (`js/callkit.js`) with zero DOM dependency, tested in Node; UI (`js/app.js`) only renders and wires events.

## Project structure

```
freelance-discovery-call-kit/
├── index.html                  # App shell (Dashboard / New call / Calls)
├── css/
│   └── styles.css              # All styling, incl. print stylesheet
├── js/
│   ├── callkit.js              # Pure core: agenda, timers, scoring, red flags,
│   │                           # follow-ups, recap, money, exports, stats
│   └── app.js                  # UI only: rendering, events, localStorage
├── tests/
│   └── test-callkit.js         # Node test suite (node:test + node:assert)
└── examples/
    ├── sample-call.json        # Complete fictional demo call
    └── sample-recap.md         # The Markdown recap that demo call produces
```

## Tests

```bash
node --test tests/test-callkit.js
```

65 tests, 228 assertions, all passing — covering agenda sums and validation, timer/section math, qualification scoring including the severe-red-flag score cap, red-flag detection from notes, all three follow-up drafts, money in integer minor units across 6 currencies, validation (bad dates, empty client name, negative budget), and the JSON/CSV/Markdown exporters.

## Data privacy

Everything you type stays in your browser's localStorage. There is no server, no account, no analytics and no network request. Exporting downloads a file from your own browser; importing reads only the file you choose. Clearing the app's data (Reset) removes it from localStorage.

## License

MIT — see [LICENSE](LICENSE).
