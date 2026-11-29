import badRun from './runs/bad-peeking.json';
import healthyRun from './runs/healthy.json';
import liveRun from './runs/live-3024.json';
import { parseRun, type UmpireRun } from './run';

export type ScenarioId = 'live' | 'planted' | 'healthy' | 'pasted';
export type Tone = 'cyan' | 'magenta' | 'gold' | 'green' | 'red' | 'muted';

export interface Arm {
  label: string;
  value: string;
  detail: string;
  /** 0..1, bar length relative to the larger arm. */
  bar: number;
}

export interface MetricCard {
  role: 'Primary' | 'Guardrail' | 'Informational';
  event: string;
  direction: string;
  control: Arm;
  variant: Arm;
  lift: number;
  /** Relative lift interval, as fractions. */
  ci?: [number, number];
  chance: string;
  chanceValue: number;
  /** Whether the lift is good news for this metric. */
  good: boolean;
}

export interface Scenario {
  id: ScenarioId;
  number: string;
  tab: string;
  tabNote: string;
  title: string;
  blurb: string;
  chips: { label: string; tone: Tone }[];
  run: UmpireRun;
  live?: LiveDetail;
  planted?: PlantedDetail;
  healthy?: HealthyDetail;
}

export interface LiveDetail {
  exposed: { control: number; variant: number; excluded: number };
  srmP: string;
  metrics: MetricCard[];
  calls: string[];
  command: string;
}

export interface PlantedDetail {
  observed: { control: number; variant: number; controlShare: number };
  srmP: string;
  crossovers: { count: number; of: number; rate: string };
  runtimeHours: number;
  minHours: number;
  smallestArm: number;
  minPerArm: number;
  edits: { hours: number; what: string }[];
  novelty: { early: string; late: string; earlyValue: number; lateValue: number };
}

export interface HealthyDetail {
  stats: { value: string; label: string; tone: Tone }[];
}

const arm = (label: string, value: string, detail: string, bar: number): Arm => ({ label, value, detail, bar });

const live: Scenario = {
  id: 'live',
  number: '01',
  tab: 'Live experiment #3024',
  tabNote: 'Flagsmith Cloud · 400 simulated players',
  title: 'Live experiment #3024: refused under Rule 5',
  blurb:
    "Our own experiment, read live from Flagsmith Cloud through the Flagsmith CLI. Flagsmith's Bayesian engine gives " +
    'near_miss a 99.5% chance to win, the guardrail improved, and every validity check passed. The umpire still says ' +
    "don't ship: the pre-registered hard stop passed with 199 of 375 identities in the smallest arm.",
  chips: [
    { label: 'Live · Flagsmith Cloud', tone: 'cyan' },
    { label: 'Simulated demo traffic · sim_ identities', tone: 'gold' },
    { label: 'Dry run · nothing written', tone: 'muted' },
  ],
  run: parseRun(liveRun),
  live: {
    exposed: { control: 201, variant: 199, excluded: 0 },
    srmP: '0.920',
    metrics: [
      {
        role: 'Primary',
        event: 'second_round_started',
        direction: 'Higher is better',
        control: arm('control', '29.9%', '60 / 201', 0.299 / 0.457),
        variant: arm('near_miss', '45.7%', '91 / 199', 1),
        lift: 0.532,
        ci: [0.132, 0.932],
        chance: '99.5%',
        chanceValue: 0.995,
        good: true,
      },
      {
        role: 'Guardrail',
        event: 'quit_within_10s',
        direction: 'Lower is better',
        control: arm('control', '23.9%', '48 / 201', 1),
        variant: arm('near_miss', '13.1%', '26 / 199', 0.131 / 0.239),
        lift: -0.453,
        ci: [-0.692, -0.214],
        chance: '99.99%',
        chanceValue: 0.9999,
        good: true,
      },
      {
        role: 'Informational',
        event: 'shots_taken',
        direction: 'Mean shots per player',
        control: arm('control', '7.3', 'shots / player', 7.3 / 9.6),
        variant: arm('near_miss', '9.6', 'shots / player', 1),
        lift: 0.32,
        chance: '99.96%',
        chanceValue: 0.9996,
        good: true,
      },
    ],
    calls: [
      'environments/<key>/',
      'environments/<key>/experiments/',
      'environments/<key>/experiment-metrics/',
      'environments/<key>/experiments/3024/',
      'experiments/3024/exposures/',
      'experiments/3024/results/',
      'projects/<id>/audit/',
    ],
    command: 'third-umpire review --dry-run -e <Development key>',
  },
};

const planted: Scenario = {
  id: 'planted',
  number: '02',
  tab: 'Planted bad result',
  tabNote: '99.8% chance to win',
  title: "99.8% chance to win, and still DON'T SHIP",
  blurb:
    "A recorded experiment with five classic mistakes planted in it. The dashboard would show a confident winner and " +
    "no sample ratio warning. The umpire's deterministic checks find a broken split, people in both arms, four " +
    'post-launch edits, a peek at 9 hours and a fading effect, and lock the rollout.',
  chips: [
    { label: 'Fixture · bad-peeking', tone: 'magenta' },
    { label: 'Exact umpire output', tone: 'muted' },
  ],
  run: parseRun(badRun),
  planted: {
    observed: { control: 208, variant: 342, controlShare: 208 / 550 },
    srmP: '1.1e-08',
    crossovers: { count: 37, of: 587, rate: '6.3%' },
    runtimeHours: 9.2,
    minHours: 24,
    smallestArm: 208,
    minPerArm: 375,
    edits: [
      { hours: 2.1, what: 'Experiment updated' },
      { hours: 2.2, what: 'Rollout set to 100% of identities' },
      { hours: 5.6, what: 'Rollout set again' },
      { hours: 6.8, what: "Metric 'Second round started' updated" },
    ],
    novelty: { early: '+120.6%', late: '+0.0%', earlyValue: 1.206, lateValue: 0 },
  },
};

const healthy: Scenario = {
  id: 'healthy',
  number: '03',
  tab: 'Healthy result',
  tabNote: 'Every check green',
  title: 'Healthy result: SHIP, after a human approves',
  blurb:
    'A clean experiment that met its pre-registered sample and runtime. Every check passes, so the umpire plans the ' +
    "one write it can make, prints the exact Flagsmith CLI command, and waits for a person to approve it.",
  chips: [
    { label: 'Fixture · healthy', tone: 'green' },
    { label: 'Exact umpire output', tone: 'muted' },
  ],
  run: parseRun(healthyRun),
  healthy: {
    stats: [
      { value: '+34.2%', label: 'second_round_started lift (95% interval +11.9% to +56.5%)', tone: 'cyan' },
      { value: '99.9%', label: 'chance to beat control', tone: 'gold' },
      { value: '-27.3%', label: 'quit_within_10s, the guardrail improved', tone: 'green' },
      { value: '471 / 432', label: 'identities per arm, pre-registered 375', tone: 'magenta' },
      { value: '30 h', label: 'runtime, pre-registered 24 h', tone: 'magenta' },
      { value: '0', label: 'crossovers and post-launch edits', tone: 'green' },
    ],
  },
};

export const SCENARIOS: Scenario[] = [live, planted, healthy];

export function pastedScenario(run: UmpireRun): Scenario {
  return {
    id: 'pasted',
    number: '04',
    tab: 'Pasted run',
    tabNote: `${run.experiment.name}`,
    title: `Your run: experiment ${run.experiment.id}`,
    blurb: run.hasDetails
      ? 'Rendered from the JSON you pasted, in your browser only.'
      : 'Rendered from the JSON you pasted, in your browser only. Re-run with --json -v to see every finding.',
    chips: [
      { label: 'Pasted · stays in this tab', tone: 'cyan' },
      ...(run.experiment.environment ? [{ label: run.experiment.environment, tone: 'muted' as Tone }] : []),
    ],
    run,
  };
}
