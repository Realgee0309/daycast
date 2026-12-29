# Daycast

Daycast is a self-serve simulation product. A person creates an account, starts from a business template or a blank model, and sees the odds of an outcome in plain language, plus the change most worth trying.

It is a separate project. Sample templates are labeled as sample data.

## What works

- Seeded Monte Carlo with fixed, uniform, triangular, PERT, normal, lognormal, exponential, Poisson, Bernoulli, and discrete inputs.
- Gaussian-copula correlations, Latin hypercube sampling when inputs are independent, and Spearman sensitivity.
- A declarative JSON model. Formulas are parsed and evaluated. User text is never executed.
- Discrete-event queues, opening hours, balking, inventory, and reorders. Restaurant and clinic templates combine the queue with the money model.
- Templates: shop, restaurant, clinic, delivery, farm, startup cash runway, event.
- No-code editing of inputs and formulas, scenario comparison, text reports, share links that others can rerun, and a gallery.
- Goal seeking, stress tests, value of information, CSV fitting, and a walk-forward backtest on paid plans.
- Accounts with Better Auth, per-workspace isolation, invites, free and paid limits.
- Card and M-Pesa checkout through a provider layer. With no keys, checkout is labeled TEST MODE and does not move money.
- Currency choice, mixed-currency inputs when you enter a rate, optional FX shocks, and published-rate lookup that shows the source and timestamp.
- A phone layout, an installable web manifest, and an Android APK that runs templates on the device.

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
| Free | 3 | 400 | 1 | No |
| Studio | 12 USD / month | 40 | 2500 | 3 | Yes |
| Team | 29 USD / month | 200 | 6000 | 12 | Yes |

Displayed plan prices in other currencies use the labeled sample rate book unless you treat them as estimates. They are not live dealing rates.

## Payments

If `STRIPE_SECRET_KEY` is unset, card checkout stays in test mode. If the M-Pesa variables `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_PASSKEY`, and `MPESA_SHORTCODE` are unset, M-Pesa stays in test mode. Test confirmation unlocks the plan on that account and records `test_paid`. It does not charge a card or send an M-Pesa prompt.

Live adapters are present but unfinished for production callbacks: a live card session does not yet upgrade the plan by webhook, and the M-Pesa adapter calls the Safaricom sandbox host.

## Exchange rates

Daycast does not invent a live rate. You can:

- type a rate yourself, stored as “Entered by you”
- fetch published reference rates from the ExchangeRate-API open endpoint, which returns the source time
- use the sample book dated 15 Jan 2026, which the screens label as sample rates

## Limits

- A model may have 40 inputs. CSV uploads stop at 5,000 rows.
- Restaurant and clinic runs are capped at 180 trials so a phone-sized server stays responsive.
- Queue waits are checked against the M/M/1 formula in `npm test`. Real shops are not M/M/1.
- Model odds are shares of simulated runs, not guarantees.
- Invite codes are shown on screen. Daycast does not send email yet.
- The Android app runs the simulator on the phone. Saving to an account still needs the web server.
- Outlook alerts are in the app. They are not push notifications.

## Android

The signed release APK is a build artifact, not a committed file. The signing key stays off the repository.

## Ideas borrowed, not copied

- Range-first inputs, so a person can enter a low, usual, and high figure without naming a distribution. See the Excel add-in discussion by lukaskoebis on [r/excel](https://www.reddit.com/r/excel/comments/he5dk7/show_and_tell_my_first_excel_addin_montecarlo/).
- Seeded runs, rank sensitivity, and fitting a distribution to history, as in open risk tools such as [OpenRiskSim](https://github.com/fernandevdaza/openrisksim).
- Separating a cash result from a profit story, labeling assumptions, and comparing a backtest with a naive baseline, as in [Scenova](https://github.com/blsreda/scenova).
- Resource schedules and seeded discrete-event runs, in the spirit of [discrete-sim](https://github.com/anesask/discrete-sim) and SimPy. Daycast’s engine is its own implementation.
- Plain warnings that probabilistic forecasts are only as good as the inputs, from practitioner discussion on [r/FPandA](https://www.reddit.com/r/FPandA/comments/1qjh774/why_isnt_a_monte_carlo_simulation_popular_and/).

## Tests

`npm test` checks seed repeatability, distribution moments, a known normal quantile, correlation recovery, formula rejection of code-like input, M/M/1 waiting time, inventory stockouts, template validity, CSV parsing, backtesting, value of information, and goal seeking.
