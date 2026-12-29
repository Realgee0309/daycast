# Daycast

Daycast is a self-serve simulation product. A person creates an account, starts from a business template or a blank model, and sees the odds of an outcome in plain language, plus the change most worth trying.

Sample templates are labeled as sample data.

## What works

- Seeded Monte Carlo with fixed, uniform, triangular, PERT, normal, lognormal, exponential, Poisson, Bernoulli, and discrete inputs.
- Gaussian-copula correlations, Latin hypercube sampling when inputs are independent, and Spearman sensitivity.
- A declarative JSON model. Formulas are parsed and evaluated. User text is never executed.
- Discrete-event queues, opening hours, balking, inventory, and reorders. Restaurant and clinic templates combine the queue with the money model.
- An agent day: each customer has their own patience and spend, joins a line, gets served, or leaves. Results can play that day back.
- Templates: shop, restaurant, clinic, delivery, farm, startup cash runway, event, salon, pharmacy, boda delivery, tutoring.
- A visual builder for inputs, ranges, decisions, formulas, and an optional queue.
- Scenario comparison, PDF reports, share links, and a marketplace with ratings and remixing.
- Goal seeking across up to four decisions, stress tests, value of information, CSV fitting, and tracking a saved prediction against the later actual.
- Browser runs use a worker when the browser can host one, so the page stays responsive. The engine accepts up to 20,000 trials.
- Accounts with Better Auth, per-workspace isolation, invites, free and paid limits.
- Card and M-Pesa through Paystack when `PAYSTACK_SECRET_KEY` is set. Webhooks are signature-checked, payments are idempotent, and a plan renews for 30 days or ends after cancellation.
- Without a Paystack key, local development can use labeled test checkout. A published or production site keeps test checkout off unless `PAYMENTS_TEST_MODE=1`.
- Fixed plan prices in KES, USD, NGN, EUR, GBP, and other listed currencies. These are list prices, not a conversion from a sample exchange rate.
- Optional email through Resend (`RESEND_API_KEY`) for invites and password reset. Without it, invite codes stay on screen.
- Mixed-currency inputs when you enter a rate, optional FX shocks, and published-rate lookup that shows the source and timestamp.
- A phone layout, an installable web manifest, and an Android app that builds models, saves them on the device, runs the advanced analyses, shares a result, and can sync to a Daycast site address you enter.

## Setup

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:3000`. Local development stores data in `.pglite/`. Do not commit that folder.

```bash
npm run build
npm start
```

On a published host, declare Postgres (`cursor-app.json`) so `DATABASE_URL` is set. The build runs `scripts/migrate.mjs` when that URL exists.

## Accounts and plans

People create their own accounts with email and password. Each new account gets a workspace. Model reads and writes are limited to that workspace.

| Plan | Saved models | Trials per run | Seats | Advanced analysis |
| --- | ---: | ---: | ---: | --- |
| Free | 3 | 800 | 1 | No |
| Studio | 40 | 4000 | 3 | Yes |
| Team | 200 | 10000 | 12 | Yes |

List prices:

| Currency | Studio / month | Team / month |
| --- | ---: | ---: |
| KES | 1500 | 3600 |
| USD | 12 | 29 |
| NGN | 18000 | 42000 |
| EUR | 11 | 27 |
| GBP | 10 | 24 |

## Payments

Paystack is the live provider for card and M-Pesa. Set `PAYSTACK_SECRET_KEY` on the host, and point the Paystack webhook at `/api/billing/paystack`. The plan changes only after the signature matches and Paystack verifies the reference. Repeating the same webhook does not extend the plan twice.

Cancel renewal keeps the current plan until the 30-day period ends, then returns the account to Free.

If the key is unset on a published site, checkout stays closed. Test confirmation is only for local development, or when `PAYMENTS_TEST_MODE=1` is set on purpose.

## Email

Set `RESEND_API_KEY` and optionally `MAIL_FROM` to send invite and password-reset messages. Without that key, Daycast does not pretend a message was sent.

## Exchange rates

Daycast does not invent a live rate. You can:

- type a rate yourself
- fetch published reference rates from the ExchangeRate-API open endpoint, which returns the source time
- use the sample book dated 15 Jan 2026, which the rate lookup labels as sample rates

Plan prices do not use that sample book.

## Limits

- A model may have 40 inputs. CSV uploads stop at 5,000 rows.
- Restaurant and clinic runs on the server are capped at 800 trials.
- Goal seeking checks up to 81 combinations, not every possible price.
- The agent day is a teaching playback of one simulated day. The money result still comes from the full set of trials.
- Queue waits are checked against the M/M/1 formula in `npm test`. Real shops are not M/M/1.
- Model odds are shares of simulated runs, not guarantees.
- Live Paystack charges need the secret key on the host. This repository does not contain that key.
- Email needs a Resend key. Without it, reset links are not sent.
- Android sync needs the site address and a signed-in account. Models saved only on the phone stay on the phone until you upload them.
- Outlook alerts are in the app. They are not push notifications.
- The Android build allows cleartext HTTP so a local site address can be used during setup. Prefer HTTPS for a real backend.

## Android

```bash
npm run apk
```

The signed release APK is written to `/opt/cursor/artifacts/daycast-release.apk`. The signing key stays off the repository. Version code 2 upgrades the earlier Daycast install when the same key is used.

## Ideas borrowed, not copied

- Range-first inputs, so a person can enter a low, usual, and high figure without naming a distribution. See the Excel add-in discussion by lukaskoebis on [r/excel](https://www.reddit.com/r/excel/comments/he5dk7/show_and_tell_my_first_excel_addin_montecarlo/).
- Seeded runs, rank sensitivity, and fitting a distribution to history, as in open risk tools such as [OpenRiskSim](https://github.com/fernandevdaza/openrisksim).
- Separating a cash result from a profit story, labeling assumptions, and comparing a backtest with a naive baseline, as in [Scenova](https://github.com/blsreda/scenova).
- Resource schedules and seeded discrete-event runs, in the spirit of [discrete-sim](https://github.com/anesask/discrete-sim) and SimPy. Daycast’s engine is its own implementation.
- Plain warnings that probabilistic forecasts are only as good as the inputs, from practitioner discussion on [r/FPandA](https://www.reddit.com/r/FPandA/comments/1qjh774/why_isnt_a_monte_carlo_simulation_popular_and/).

## Tests

`npm test` checks seed repeatability, distribution moments, correlation recovery, formula rejection of code-like input, M/M/1 waiting time, inventory stockouts, template validity, agent-day playback, goal seeking, fixed plan prices, Paystack signatures, mocked checkout, webhook idempotency, cancellation, and PDF output.
