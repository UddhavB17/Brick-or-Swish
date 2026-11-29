<!--
third-umpire pre-registration template.

1. Copy this file to HYPOTHESIS.md at the root of your repo (the umpire looks in the working directory and its
   parents), or pass --hypothesis PATH.
2. Replace every placeholder in backticks (flag, variant key, events) and both dates. The umpire refuses to read
   a file that still has them.
3. Recompute the sample size for your baseline and minimum effect, and change the numbers to match.
4. Commit it before you create or launch the experiment in Flagsmith. Don't edit anything above Amendments after
   launch; the commit history is the record.

Lines the umpire reads (keep their wording, change only the values):
- "Registered:" followed by a date (optional; checked against the launch date).
- "split" followed by two numbers like 50 / 50, anywhere in the file (control first).
- Under "Metrics": the table row starting "| Primary |" and any "| Guardrail |" rows; the event name is the first
  value in backticks. The primary event must be the first metric attached to the experiment in Flagsmith.
- Under "Stopping rule": the minimum exposed identities per arm (the number before "exposed identities"), the minimum
  runtime ("run" then the number of hours), the ship threshold (the line starting "Ship", the percentage after
  "chance to beat control"), the keep-control threshold (the line starting "Keep", the percentage after the less-than
  sign), the SRM threshold (the number after "p <"), and an optional "Hard stop:" date and time with a time zone
  (UTC, GMT or IST).
- "## Amendments": empty (None yet) or one line per amendment.
Rule numbers 1 to 7 are quoted in the umpire's findings, so keep the order.
-->
# Pre-registered hypothesis: `<flag_name>`

> **Registered:** YYYY-MM-DD, before the experiment was created or launched in Flagsmith.
> The git history of this file is the pre-registration record. Any change after launch goes in
> [Amendments](#amendments) with a UTC timestamp and a reason; the original text above it stays untouched.

## Hypothesis

**[One sentence: the change, who sees it, and which metric it moves in which direction.]**

- **Change:** [what differs between the arms]. Everything else is identical in both arms.
- **Expected direction:** increase.
- **Minimum effect we care about:** +10 percentage points absolute on the primary metric.

## Variants (multivariate flag `<flag_name>`)

| Key | Who | What they see |
| --- | --- | --- |
| `control` | 50% of enrolled identities | [The current experience.] |
| `<variant_key>` | 50% of enrolled identities | [The new experience.] |

## Exposure

An identity is exposed when `getExperimentFlag('<flag_name>')` is called, at the moment the variant is first shown.
Conversions only count after the first exposure. Identities are identified before any flag is read.

## Metrics

| Role | Event | Aggregation | Direction | Definition |
| --- | --- | --- | --- | --- |
| **Primary** | `<primary_event>` | Occurrence | Higher is better | [What counts as a conversion.] |
| **Guardrail** | `<guardrail_event>` | Occurrence | Lower is better | [The harm the change must not cause.] |
| Informational | `<informational_event>` | Mean | Informational | [Optional context; delete the row if unused.] |

## Sample size

- Baseline rate on the primary metric: **35%**.
- Minimum detectable effect: **+10 pp** (35% to 45%).
- α = 0.05 (two-sided), power = 0.80.

n per arm = (1.96 + 0.84)² × (0.35·0.65 + 0.45·0.55) / 0.10² ≈ 373, rounded up to **375 exposed identities per arm**.

Rollout 100% of identities, split 50/50.

## Stopping rule (decided now, not later)

1. **No decision before** both arms have **≥ 375 exposed identities** *and* the experiment has run **≥ 24 hours**.
2. **Ship `<variant_key>`** if chance to beat control on `<primary_event>` is **≥ 95%** *and* the guardrail is not
   credibly worse (the 95% credible interval for `<guardrail_event>` lift does not sit entirely above zero).
3. **Keep `control`** if chance to beat control is **≤ 5%**, or if the guardrail is credibly worse, whatever the
   primary says.
4. Anything else is **inconclusive**: keep `control` and report it as inconclusive.
5. **Hard stop:** YYYY-MM-DD 12:00 UTC. If the sample size isn't reached by then, the result is reported as
   underpowered and nothing ships on the strength of it.
6. **Invalid** if Flagsmith shows a sample ratio mismatch warning, or a chi-square test on exposures vs the configured
   split gives p < 0.001. Fix the cause and re-run as a new experiment.
7. **No mid-test edits** to the flag, its variations, the metrics, the rollout or the split. If something has to
   change, end the experiment, record it under Amendments and start a new one.

## Amendments

_None yet._
