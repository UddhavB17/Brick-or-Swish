# Brick or Swish

A free-throw game I built for the Flagsmith Toggle Wars hackathon. Five shots in a round. You hold anywhere (or hold Space) to charge a timing ring, and you let go in the green. The A/B test is the miss screen.

Play it at [brick-or-swish.vercel.app](https://brick-or-swish.vercel.app). The Review Room is [brick-or-swish.vercel.app/umpire](https://brick-or-swish.vercel.app/umpire).

<p align="center">
  <img src="docs/screenshots/gameplay.gif" alt="Gameplay: hold, release in the green, swish, then a near-miss screen with timing error and ghost ball" width="270">
</p>

## The pitch

`control` and `near_miss` play the same game. After a miss they diverge.

| `control` | `near_miss` |
| --- | --- |
| <img src="docs/screenshots/mobile-control-miss-rimout.jpg" alt="Control miss screen: plain MISS" width="260"> | <img src="docs/screenshots/mobile-near-miss-rimout.jpg" alt="Near-miss screen: SO CLOSE! 0.09s late, timing strip and ghost ball replay" width="260"> |
| Rim-out stamps MISS. A brick or an airball stamps BRICK. | Rim-out says SO CLOSE!. A brick within 0.20 s says ALMOST!, and anything wider says NEARLY THERE. Under that is the timing error (`0.09s late`), a strip from early to late, and a ghost ball on the perfect release. |

Makes use the same stamps in both arms (SWISH!, SPLASH! from a streak of 3, or BUCKET!).

The hypothesis was written in [HYPOTHESIS.md](HYPOTHESIS.md) on 2026-11-26, before the experiment existed in Flagsmith:

> Showing near-miss feedback after a missed shot increases the share of players who start a second round.

`play.ts` keeps the miss on screen for 2.1 s in both arms. The ghost ball is the only extra: `ghost` is true when the assigned variant is `near_miss`. Meter, physics, sound, slow-mo and the results screen are shared code.

## How Flagsmith is used

Bucketing, `$flag_exposure` and the Bayesian result all happen in Flagsmith. The game reads a variant and sends events. Every SDK import sits in [`src/flagsmith/`](src/flagsmith/).

### Flags

| Flag | Type | Variations (key) | Why |
| --- | --- | --- | --- |
| `miss_feedback` | Multivariate, string | `control`, `near_miss` | The experiment. The miss screen renders from this flag's variant. |
| `aa_sanity_check` | Multivariate, string | `control`, `aa_b` | A/A test with the same exposure point and the same metrics. Both arms render the same miss screen, so a "winner" means the tracking is wrong. Run this one first. |

### Identity, exposure and events

`src/flagsmith/identity.ts` stores `anon_<uuid>` in `localStorage` under `bos_visitor_id`. If `crypto.randomUUID` is missing it uses a timestamp and a few random characters.

`ExperimentClient.start()` inits the SDK with `preventFetch: true`, then calls `identify(visitorId, { platform })` before any flag is read. `platform` is `mobile` or `desktop`, from `(pointer: coarse)`. Fetching the environment flags first would have bucketed an anonymous nobody, so the first request waits for identify.

The miss screen calls `resolveMissFeedback()`. That calls `getExperimentFlag('miss_feedback')`, which records `$flag_exposure` for identities Flagsmith has enrolled. The return value is saved on the client, and later misses in the same page session reuse it. A late flag response cannot flip someone mid-game, and a second miss does not send another exposure. A player who never misses never calls this function, so they stay out of the experiment.

The same function also calls `getExperimentFlag('aa_sanity_check')`. The A/A flag is exposed at that moment. The miss screen only branches on `miss_feedback`.

Conversions use the same identity. Names are constants in [`src/flagsmith/flags.ts`](src/flagsmith/flags.ts). They have to match the Flagsmith metrics, including case.

| Event | Sent when | Metric | Role |
| --- | --- | --- | --- |
| `second_round_started` | A player starts round 2 or later (`metadata.round`) | Occurrence, higher is better | Primary |
| `quit_within_10s` | The tab is hidden or closed within 10 s of the first miss, and the player has not shot, started a round, or opened share since | Occurrence, lower is better | Guardrail |
| `shots_taken` | On tab hide/close, `value` = shots this session | Mean | Informational |
| `round_completed` | End of every round, `value` = score (0-15) | Mean | Informational (optional) |
| `score_shared` | The player opens the share flow | Occurrence | Informational (optional) |

`Telemetry` wires those to the game. Flushes happen when a round ends, on `visibilitychange` while the document is hidden, and on `pagehide`. Event requests go through `fetch(..., { keepalive: true })`, so the last batch can finish after the tab closes.

Empty key, a failed init, or flags that are still not from the server when the first miss paints: the screen is `control` and no exposure is recorded. Init waits 4 seconds (`flagsTimeoutMs` in `src/config.ts`) and then logs that Flagsmith has not answered. The line in the console is `[BrickOrSwish/flagsmith] ...`, and the same text is appended to the X-ray log.

`npm run test:e2e` runs this in Chrome with the real `@flagsmith/flagsmith` SDK and with Flagsmith's endpoints intercepted. It checks identify-before-flags, exposure on the first miss, conversions after that on the same identity, the flush on hide, the quit guardrail, and the offline fallback. It then loads `/umpire` (`scripts/e2e/review-room.mjs`) and checks that the Review Room comes up without the game or the SDK, that the three scenarios render, that the approval gate wants the environment name, and that pasted JSON becomes a fourth tab. Set `CHROME_PATH` if Chrome is not in a usual location.

### Experiment design

100% of identities, 50/50, exposure at the first miss screen. [HYPOTHESIS.md](HYPOTHESIS.md) sizes the test at 375 exposed identities per arm: baseline replay 35%, +10 percentage points, alpha 0.05, power 0.8. The formula there comes out to about 373, rounded up to 375. The stopping rule, the guardrail rule, the SRM cutoff (chi-square p < 0.001) and the ban on editing the flag, split, rollout or metrics mid-test are in that file. Hard stop is 2026-11-29 12:00 IST, which is 06:30 UTC. Dashboard and CLI setup is [docs/flagsmith-setup.md](docs/flagsmith-setup.md).

`?debug` opens the X-ray panel on load. The X key toggles it. You get the visitor id, connection status (`disabled`, `connecting`, `ready`, `offline`), the `miss_feedback` variant plus where it came from (`flagsmith`, `flag-value`, `forced`, `fallback`), the A/A assignment, and the last log lines. Flush events and New identity are buttons. New identity deletes `bos_visitor_id` and reloads.

## Quick start

```bash
npm install && npm run dev        # http://localhost:5173
```

Vite is configured with `host: true` and port 5173. With no key in the env the game still loads, on `control`, and the console says Flagsmith is disabled.

Copy `.env.example` to `.env`, set the client-side environment key, then follow [docs/flagsmith-setup.md](docs/flagsmith-setup.md) to create the flags, the metrics and the experiments.

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_FLAGSMITH_ENVIRONMENT_KEY` | For the experiment | Client-side environment key. Safe to ship in the browser. |
| `VITE_FLAGSMITH_API` | No | Self-hosted API URL. |
| `VITE_FLAGSMITH_EVENTS_API` | No | Self-hosted events URL. |
| `VITE_FORCE_MISS_FEEDBACK` | No | `control` or `near_miss`, for checking the UI. Same as `?force=`. No exposure is recorded. |
| `FLAGSMITH_ENVIRONMENT_KEY` | Simulator only | Client-side key of a separate Demo environment. The script refuses to reuse the game's key unless you pass `--allow-game-env`. |

`scripts/simulate-traffic.mjs` also reads `SIM_SESSIONS` (default 400), `SIM_NEAR_MISS_LIFT` (default 0.10), `FLAGSMITH_API` (default `https://edge.api.flagsmith.com/api/v1/`) and `FLAGSMITH_EVENTS_API`. Those lines are commented in `.env.example`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload, port 5173. |
| `npm run build` | `tsc && vite build`. Writes the static site to `dist/`. |
| `npm run preview` | Serves the production build. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run test:e2e` | `scripts/e2e/check-wiring.mjs`, then `scripts/e2e/review-room.mjs`. Needs Chrome. |
| `npm run simulate` | Synthetic players via the Node SDK. See below. |
| `npm run screenshots` | `scripts/e2e/screenshots.mjs`. Writes PNGs into `docs/screenshots/` (game frames and the Review Room). |

The jpgs and `gameplay.gif` below were exported from those captures. `umpire-refused.png` and `umpire-approved.png` come from `umpire/tools/terminal_screenshots.py`, which needs the Flagsmith CLI and Chrome.

## Simulated traffic

`scripts/simulate-traffic.mjs` builds synthetic players with `@flagsmith/nodejs`. Each one shoots until the first miss, calls the experiment flag for its own identity (that is the exposure), then sends the same events the game sends. Ids are `sim_<uuid>`. The trait `simulated=true` is set on the identity, and every event carries `metadata.simulated=true`. If `FLAGSMITH_ENVIRONMENT_KEY` equals `VITE_FLAGSMITH_ENVIRONMENT_KEY`, the script exits unless you pass `--allow-game-env`. Point it at a separate Demo environment. For `aa_sanity_check` the lift is forced to 0, so both arms use the control model.

```bash
npm run simulate -- --dry-run                                     # local only, nothing sent
FLAGSMITH_ENVIRONMENT_KEY=<demo key> npm run simulate -- --flag aa_sanity_check --sessions 400
FLAGSMITH_ENVIRONMENT_KEY=<demo key> npm run simulate -- --flag miss_feedback --sessions 800 --lift 0.10
```

Other flags: `--concurrency` (default 8), `--seed`, `--allow-game-env`. `--dry-run` is also what you get when the demo key is unset.

## Deploy (Vercel)

`vercel.json` sets the framework to Vite, the build to `npm run build`, the output to `dist`, and rewrites `/umpire` (and everything else) to `index.html` so the client router in `src/main.ts` can take the path.

1. Import the repo in Vercel.
2. Add `VITE_FLAGSMITH_ENVIRONMENT_KEY` under Settings, Environment Variables, for Production. Use that environment's client-side key.
3. Deploy. `VITE_` variables are baked in at build time, so a changed key means a new deploy.

From the CLI: `npx vercel` to link, `npx vercel env add VITE_FLAGSMITH_ENVIRONMENT_KEY production`, then `npx vercel --prod`.

## Screenshots

| Mobile | | | |
| --- | --- | --- | --- |
| <img src="docs/screenshots/mobile-near-title.jpg" alt="Title screen" width="190"> | <img src="docs/screenshots/mobile-near-charging.jpg" alt="Charging the timing meter" width="190"> | <img src="docs/screenshots/mobile-near-swish.jpg" alt="Swish" width="190"> | <img src="docs/screenshots/mobile-near-results.jpg" alt="Results card" width="190"> |
| Title | Timing meter | Swish | Results |
| <img src="docs/screenshots/mobile-control-miss-brick.jpg" alt="Control brick screen" width="190"> | <img src="docs/screenshots/mobile-near-miss-brick.jpg" alt="Near-miss brick screen: ALMOST! 0.16s early" width="190"> | <img src="docs/screenshots/mobile-near-share.jpg" alt="Shareable score card" width="190"> | |
| Brick, `control` | Brick, `near_miss` | Share card | |

| Desktop `control` miss | Desktop `near_miss` miss |
| --- | --- |
| <img src="docs/screenshots/desktop-control-miss-rimout.jpg" alt="Desktop control miss" width="420"> | <img src="docs/screenshots/desktop-near-miss-rimout.jpg" alt="Desktop near-miss screen" width="420"> |

## How the game works

Input is a pointer on the court, or Space, or Enter. UI controls (the nav pill, mute, the buttons) are ignored so you can tap them. A press shorter than 110 ms does not release the shot. It flips into tap mode and the hint changes to tap again. The next press releases.

`src/game/shot.ts` classifies the release error in seconds. Absolute error:

| Error | Outcome | Points |
| --- | --- | --- |
| ≤ 0.03 s | swish | +3 |
| ≤ 0.06 s | make | +2 |
| ≤ 0.11 s | rim-out | 0 |
| more than 0.24 s early | airball | 0 |
| anything else past 0.11 s | brick | 0 |

Five shots, so the ceiling is 15. The perfect point on the meter is random between 62% and 84% of the fill. Fill time shrinks each shot in the round: 1.00 s, 0.92, 0.85, 0.78, 0.72 (`FILL_TIMES` in `src/game/game.ts`).

The ball is a ballistic arc with a trail. The net is a spring mesh (`src/game/net.ts`). Rim and backboard contacts are in the shot plan. Rim rattles play at 0.36x (`SLOW_SCALE`). A make stays up for 1.15 s. Sound, the crowd and the little buzz on mobile are WebAudio in `src/audio/sfx.ts`. The static files in `public/` are `favicon.svg` and `og.jpg`.

Drawing is Canvas 2D plus DOM for the HUD. No game framework. The page loads Bebas Neue and Space Grotesk from Google Fonts (Impact is the fallback in the score card). `public/favicon.svg` is the tab icon and `public/og.jpg` is the link preview (`https://brick-or-swish.vercel.app/og.jpg`).

`npm run build` on this tree, vite 7.3.8, printed:

```
play-*.js      108.94 kB   gzip 34.74 kB    game (dynamic import from main)
index-*.js       2.91 kB   gzip  1.55 kB    router
index-*.css     16.50 kB   gzip  4.51 kB    game UI
room-*.js       48.28 kB   gzip 14.40 kB    Review Room, loaded only on /umpire
room-*.css      35.37 kB   gzip  8.19 kB
index.html       1.49 kB   gzip  0.67 kB
```

Hashes change every build. `styles.css` is imported from `main.ts`, so `index-*.css` comes down on both pages. The game page then adds `play-*.js`. `/umpire` adds `room-*.js` and `room-*.css` and leaves `play-*.js` alone.

```
src/main.ts                  /umpire -> Review Room, any other path -> the game
src/play.ts                  game, HUD, telemetry, experiment client
src/nav.ts                   Play | Third Umpire. plain links
src/config.ts                VITE_ vars, ?force=, ?debug
src/styles.css
src/audio/sfx.ts             WebAudio, crowd, haptics
src/flagsmith/identity.ts    anon_<uuid> in localStorage
src/flagsmith/client.ts      init, identify, exposure, track, flush
src/flagsmith/flags.ts       flag keys and event constants
src/flagsmith/telemetry.ts   which game moment sends which event
src/game/game.ts             loop, input, meter
src/game/shot.ts             windows, points, arcs
src/game/world.ts            court size and the projection
src/game/net.ts              spring net
src/game/particles.ts
src/game/renderer.ts
src/ui/ui.ts                 HUD, both miss screens, results, X-ray
src/ui/share.ts              png score card
src/ui/rank.ts
src/umpire/room.ts           Review Room
src/umpire/room.css
src/umpire/scenarios.ts      live #3024, bad-peeking, healthy
src/umpire/run.ts            pasted JSON
src/umpire/runs/             recorded umpire output those scenarios render
scripts/simulate-traffic.mjs
scripts/e2e/harness.mjs
scripts/e2e/check-wiring.mjs
scripts/e2e/review-room.mjs
scripts/e2e/screenshots.mjs
umpire/                      third-umpire CLI, fixtures, tests
skills/third-umpire/         the same workflow as an Agent Skill
docs/flagsmith-setup.md
docs/screenshots/
HYPOTHESIS.md
.env.example
vercel.json
```

## Flagsmith Experiment Results (400 simulated demo players)

Experiment **#3024** (`Near-miss feedback vs plain miss`) in the Development environment, fed by `scripts/simulate-traffic.mjs`. All 400 identities are `sim_<uuid>` with trait `simulated=true`, which is the marker `scripts/simulate-traffic.mjs` puts on demo traffic. Exposed: **control 201 / near_miss 199** (0 excluded, about 50/50, SRM p = 0.920).

| Role | Event | control | near_miss | Relative | Chance to win |
| --- | --- | --- | --- | --- | --- |
| Primary | `second_round_started` | 29.9% (60/201) | 45.7% (91/199) | **+53.2%** · 95% CI [+13.2%, +93.2%] | 99.5% |
| Guardrail | `quit_within_10s` | 23.9% (48/201) | 13.1% (26/199) | **-45.3%** · 95% CI [-69.2%, -21.4%] | 99.99% |
| Informational | `shots_taken` | 7.3 / player | 9.6 / player | **+32.0%** | 99.96% |

Flagsmith's Bayesian engine would call the primary a win at 99.5%. Third Umpire returned **DON'T SHIP** under rule 5. The live read is written up in [Verified live on Flagsmith Cloud](#verified-live-on-flagsmith-cloud).

## Third Umpire

Third Umpire reads one Flagsmith experiment through the official CLI, runs the checks in `umpire/third_umpire/checks.py` against [HYPOTHESIS.md](HYPOTHESIS.md), and returns SHIP, DON'T SHIP or KEEP RUNNING. The call is made in `verdict.py`. An LLM, if you turn one on, only rewrites the paragraph under the verdict.

The CLI is [`umpire/`](umpire/) (track 02). [`skills/third-umpire/`](skills/third-umpire/SKILL.md) is the same flow as an [Agent Skill](https://agentskills.io/specification) (track 04). Other repos can start from [`HYPOTHESIS.template.md`](skills/third-umpire/references/HYPOTHESIS.template.md).

The write it knows how to send is `POST api/v1/environments/<key>/experiments/<id>/complete/`. After SHIP the body rolls the winning variation out to 100%. `--close-control` is the same endpoint with `{"rollout_decision":"control"}`, and it is only offered when the verdict is DON'T SHIP. Both wait for a person to approve the exact change. `--dry-run` prints the `flagsmith api` command and does not send it.

The Review Room at [`/umpire`](https://brick-or-swish.vercel.app/umpire) is a separate chunk. `src/main.ts` loads `src/umpire/room.ts` for that path. The game, the audio and the Flagsmith SDK stay on the `play` import. Three scenarios are baked in, and a paste box takes `third-umpire review --json -v` output (that `-v` is what fills in every check's findings).

The live scenario is experiment #3024, refused under rule 5. The planted one is the `bad-peeking` fixture: 99.8% chance to win, and still DON'T SHIP. Observed split 208 vs 342 (SRM p = 1.1e-08), 37 identities in both variants (6.3% of 587), four audit edits after launch, 9.2 hours against the 24 hour minimum, smallest arm 208 of 375, early lift +120.6% and late lift 0. The healthy fixture clears the checks: +34.2% on `second_round_started` (95% interval +11.9% to +56.5%), 99.9% chance to beat control, guardrail -27.3%, 471 and 432 identities, 30 hours, 0 crossovers, 0 post-launch edits. SHIP, then the panel with the exact CLI command, then Applied once you approve. On a fixture the write is simulated.

| Review Room · live #3024 | Planted bad result | Healthy result + gate |
| --- | --- | --- |
| <img src="docs/screenshots/umpire-room-desktop.png" alt="Review Room: live experiment #3024 refused under Rule 5 despite 99.5% chance to win" width="420"> | <img src="docs/screenshots/umpire-refused.png" alt="Third Umpire refusing a 99.8% result: SRM, users in both variants, four post-launch edits, peeking and a novelty effect" width="420"> | <img src="docs/screenshots/umpire-approved.png" alt="Third Umpire approving the healthy result: every check passes, the human approval panel shows the exact Flagsmith CLI command, then Applied" width="420"> |

### Verified live on Flagsmith Cloud

This was run against Flagsmith Cloud experiment **#3024** (`Near-miss feedback vs plain miss`, Development) with the `flagsmith` CLI **v2.0.0** and an organisation Master API Key from Organisation Settings, API Keys. A legacy personal user authtoken gets 401 on `flagsmith api`.

```bash
third-umpire review --dry-run -e <Development key>
```

Every live endpoint answered on the first try, including the project audit log the edits check reads.

Validity was 6/6 PASS: pre-registration, SRM p = 0.920, exposures in every arm, 0 identities in both variants, conversion tracking still moving, no post-launch edits. Readiness failed rule 5. The smallest arm had 199 of 375 identities, the runtime was 0.0 of 24 hours, and the hard stop (2026-11-29 06:30 UTC) had already passed.

On the decision side the credible interval passed (+53.2%, 95% CI +13.2% to +93.2%) and the guardrail passed (-45.3%, 95% CI -69.2% to -21.4%). Novelty was a WARN, because a half-by-half split needs 30 identities per arm and this run did not have them. The stopping rule failed. Verdict **DON'T SHIP**. The headline it printed was "Refused. The test ran out of time before it had enough data."

That JSON is the first scenario in the [Review Room](https://brick-or-swish.vercel.app/umpire#live).

```mermaid
flowchart LR
  H[HYPOTHESIS.md] --> C
  F[(Flagsmith)] -- "flagsmith api --jq" --> C[Deterministic checks]
  C --> V{SHIP / DON'T SHIP / KEEP RUNNING}
  V --> R[Terminal + markdown report]
  V -. facts only .-> L[Optional LLM explainer] -. plain English .-> R
  V -- SHIP --> G[Human approval]
  G -- approved --> W["flagsmith api .../complete/ -X POST"] --> F
  A[Coding agent] -- skills/third-umpire --> C
```

Each check returns PASS, WARN or FAIL and attaches the numbers. `verdict.py` walks them in order: experiment already completed, experiment not launched, any validity FAIL, guardrail FAIL, sample size (KEEP RUNNING while the hard stop is still in the future, DON'T SHIP once it has passed), stopping rule, novelty, interval, otherwise SHIP. Thresholds and the WARN cases are in [CHECKS.md](skills/third-umpire/references/CHECKS.md).

| id | kind | What it reads |
| --- | --- | --- |
| `preregistration` | validity | HYPOTHESIS.md exists, the registered date is on or before launch, and the primary metric and split match the experiment |
| `srm` | validity | Chi-square of exposed identities against the split configured on the experiment. Flagsmith's own SRM test uses the environment default, which is why it stays quiet on this setup |
| `one_sided` | validity | Every arm got exposures, including in the last third of the run |
| `dual_exposure` | validity | Identities Flagsmith excluded because they saw more than one variant |
| `conversion_wiring` | validity | Primary and guardrail conversions still arriving while exposures grow |
| `audit` | validity | Audit-log edits after launch (2 minute grace) that touch the flag, the experiment, the rollout or its metrics |
| `sample_size` | readiness | Smallest arm against 375 exposed identities, runtime against 24 hours |
| `interval` | decision | 95% credible interval for the primary lift, recomputed from Flagsmith's raw per-variant sums |
| `guardrail` | decision | `quit_within_10s` interval on the variant that would ship |
| `novelty` | decision | Lift in the first half of the exposure series versus the second half |
| `stopping_rule` | decision | Rules 1 to 5 from HYPOTHESIS.md, applied to the chance to beat control |

The POST waits for a person, including after SHIP. In a terminal you type `y`, and if the environment name looks like production you also type that name. An agent passes `--approve` with the phrase a person typed, for example `--approve "ship near_miss to 100% in Production"`. `--close-control` asks for `keep control for <flag> in <Env>`. Right before the write the experiment is read again. If anything moved, the outcome is stale, the exit code is 4, and nothing is sent. `--dry-run` prints the command and stops there. Fixture mode records the body locally.

The optional explainer uses `UMPIRE_LLM_PROVIDER` (`openai`, `anthropic`, `xai`, or `none`) and `UMPIRE_LLM_API_KEY`. If the provider is unset, the first of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `XAI_API_KEY` that is set wins. `UMPIRE_LLM_MODEL` overrides the default (`gpt-4.1-mini`, `claude-3-5-haiku-latest`, `grok-3-mini`). `UMPIRE_LLM_BASE_URL` overrides the OpenAI-compatible base URL. `explain.py` drops the model text if it names a different verdict, contradicts the call, or quotes a percentage that is not in the facts, and the template goes out instead.

### Run it

Needs [uv](https://docs.astral.sh/uv/). The package wants Python 3.10 or newer (`rich`, `tiktoken`). For a live environment you also need the [Flagsmith CLI](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-cli) v2.

```bash
cd umpire
uv run third-umpire review --fixture bad-peeking      # planted bad result: DON'T SHIP (exit 2)
uv run third-umpire review --fixture healthy          # SHIP; approve at the prompt (fixture writes are simulated)
uv run third-umpire review --fixture keep-running     # clean but too early: KEEP RUNNING (exit 3)
```

Against the live experiment:

```bash
flagsmith login                                    # or: export FLAGSMITH_API_KEY=<Master API key>
export FLAGSMITH_ENVIRONMENT=<Production client-side key>
uv run third-umpire list                           # experiments in the environment
uv run third-umpire review --dry-run               # the one running experiment; show the rollout, send nothing
uv run third-umpire review                         # same, then ask before rolling out
uv run third-umpire review --close-control         # DON'T SHIP: end on control behind the same gate
uv run third-umpire review --json -v               # compact JSON + every check's findings (for /umpire paste)
```

Through the real Flagsmith CLI against a local mock of the API (what the recording shows):

```bash
uv run third-umpire serve-fixture healthy --port 8765 &
export FLAGSMITH_API_URL=http://127.0.0.1:8765 FLAGSMITH_API_KEY_127_0_0_1_8765=mock.third-umpire-demo
uv run third-umpire review -e bos7fYq2LkPz9mWcR4tXvH
```

Each review also writes a markdown report to `umpire-reports/` (skip it with `--no-report`). Exit codes: 0 when the verdict is ship and the change was applied, dry-run, or simulated on a fixture (closing on control and applying that is also 0), 2 don't ship, 3 keep running, 4 awaiting approval, declined, or stale, 1 error.

`uv run --extra test pytest` from `umpire/` collects 128 tests. Six of them live in `tests/test_flagsmith_cli.py` and skip unless the `flagsmith` binary is on PATH (or `FLAGSMITH_BIN` points at it), because they drive that binary at the mock API (`mock.third-umpire-demo`). Running it here, with no CLI installed, was 122 passed and 6 skipped. The other tests cover each check passing and failing, the verdict order, the approval gate including `--close-control`, the explainer, the CLI itself, the Review Room JSON under `src/umpire/runs/`, and the skill's size limits.

### As an Agent Skill

Copy or symlink `skills/third-umpire` into the agent's skills folder (`.claude/skills/` or `.cursor/skills/` are the usual spots). `skills/third-umpire/scripts/umpire` runs `umpire/` when the skill is sitting inside this repo. From anywhere else it installs the package with `uvx` from `git+https://github.com/UddhavB17/Brick-or-Swish#subdirectory=umpire`. The skill text tells the agent to run `skills/third-umpire/scripts/preflight`, then `skills/third-umpire/scripts/umpire review --json` (the skill itself refers to those as `scripts/preflight` and `scripts/umpire`, relative to the skill directory), to relay the verdict by exit code, and to pass `--approve` only with a phrase the human typed in that conversation. To check the skill folder:

```bash
uvx --from skills-ref agentskills validate skills/third-umpire
```

`skills/third-umpire/scripts/measure-tokens` counted a full demo on 2026-11-26 with tiktoken o200k_base. Activation plus preflight, refusing `bad-peeking`, reviewing `healthy`, and approving it puts **3,210 tokens** in the agent's context. The raw API responses stored on the healthy fixture are 7,975 tokens. The JSON line the agent reads for that review is 488. `--token-log FILE` records the same kind of count for any run, including a live one. The breakdown is in [TOKENS.md](skills/third-umpire/references/TOKENS.md).

## AI tools used

Cursor (Claude Opus 5.5) and Grok Bot used for coding, testing, and iteration. Experiment design, hypothesis,
verification, and submission owned by the author.
