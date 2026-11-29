/** The shape of `third-umpire review --json` (add `-v` for `details`), normalised for display. */

export type Status = 'PASS' | 'WARN' | 'FAIL';
export type Kind = 'validity' | 'readiness' | 'decision';
export type Call = 'SHIP' | "DON'T SHIP" | 'KEEP RUNNING';

export interface CheckView {
  id: string;
  status: Status;
  kind: Kind;
  title: string;
  summary: string;
  evidence: string[];
}

export interface PlanView {
  decision: 'variant' | 'control';
  environment: string;
  production: boolean;
  flag: string;
  variant: string;
  request: string;
  body: Record<string, unknown>;
  before: string;
  after: string;
}

export interface UmpireRun {
  verdict: Call;
  headline: string;
  experiment: { id: number | string; name: string; flag: string; environment: string };
  claim: string;
  reasons: string[];
  warnings: string[];
  checks: CheckView[];
  hasDetails: boolean;
  plan: PlanView | null;
  approval: { outcome: string; detail?: string; confirm_phrase?: string; status_after?: string } | null;
  explanation: { source: string; text: string } | null;
}

export const CALLS: readonly Call[] = ['SHIP', "DON'T SHIP", 'KEEP RUNNING'];

export const GROUPS: { kind: Kind; label: string; question: string }[] = [
  { kind: 'validity', label: 'Validity', question: 'Can the data be trusted?' },
  { kind: 'readiness', label: 'Readiness', question: 'Is it time to decide?' },
  { kind: 'decision', label: 'Decision', question: 'What does the pre-registered rule say?' },
];

/** Order and labels of the umpire's 11 checks (umpire/third_umpire/checks.py), used when a run has no `details`. */
export const CHECK_META: Record<string, { title: string; kind: Kind }> = {
  preregistration: { title: 'Pre-registration', kind: 'validity' },
  srm: { title: 'Traffic split (SRM)', kind: 'validity' },
  one_sided: { title: 'Exposures in every arm', kind: 'validity' },
  dual_exposure: { title: 'Users in both variants', kind: 'validity' },
  conversion_wiring: { title: 'Conversion tracking', kind: 'validity' },
  audit: { title: 'Edits after launch', kind: 'validity' },
  sample_size: { title: 'Sample size and runtime', kind: 'readiness' },
  interval: { title: 'Credible interval vs zero', kind: 'decision' },
  guardrail: { title: 'Guardrail', kind: 'decision' },
  novelty: { title: 'Early vs late (novelty)', kind: 'decision' },
  stopping_rule: { title: 'Stopping rule', kind: 'decision' },
};

const ORDER = Object.keys(CHECK_META);
const STATUSES: readonly string[] = ['PASS', 'WARN', 'FAIL'];
const KINDS: readonly string[] = ['validity', 'readiness', 'decision'];

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean) : []);

function normaliseCheck(id: string, raw: Json | string): CheckView {
  const meta = CHECK_META[id] ?? { title: id.replace(/_/g, ' '), kind: 'validity' as Kind };
  const status = str(isObject(raw) ? raw.status : raw).toUpperCase();
  if (!STATUSES.includes(status)) throw new Error(`Check "${id}" has status "${status}"; expected PASS, WARN or FAIL.`);
  if (!isObject(raw)) return { id, status: status as Status, kind: meta.kind, title: meta.title, summary: '', evidence: [] };
  const kind = str(raw.kind);
  return {
    id,
    status: status as Status,
    kind: KINDS.includes(kind) ? (kind as Kind) : meta.kind,
    title: str(raw.title, meta.title) || meta.title,
    summary: str(raw.summary),
    evidence: strings(raw.evidence),
  };
}

function normalisePlan(raw: unknown): PlanView | null {
  if (!isObject(raw)) return null;
  const body = isObject(raw.body) ? raw.body : {};
  return {
    decision: str(raw.decision, str(body.rollout_decision, 'variant')) === 'control' ? 'control' : 'variant',
    environment: str(raw.environment),
    production: raw.production === true,
    flag: str(raw.flag),
    variant: str(raw.variant),
    request: str(raw.request),
    body,
    before: str(raw.before),
    after: str(raw.after),
  };
}

/** Accepts the JSON line as printed (stray text around it is ignored) or an already-parsed object. */
export function parseRun(input: string | unknown): UmpireRun {
  let data: unknown = input;
  if (typeof input === 'string') {
    const start = input.indexOf('{');
    const end = input.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('No JSON object found. Paste the line `third-umpire review --json` prints.');
    try {
      data = JSON.parse(input.slice(start, end + 1));
    } catch (err) {
      throw new Error(`That isn't valid JSON (${err instanceof Error ? err.message : String(err)}).`);
    }
  }
  if (!isObject(data)) throw new Error('Expected a JSON object.');
  const verdict = str(data.verdict) as Call;
  if (!CALLS.includes(verdict)) throw new Error('Missing "verdict": this doesn\'t look like `third-umpire review --json` output.');

  let checks: CheckView[];
  const details = Array.isArray(data.details) ? data.details.filter(isObject) : [];
  if (details.length) {
    checks = details.map((d) => normaliseCheck(str(d.id), d));
  } else if (isObject(data.checks)) {
    checks = Object.entries(data.checks).map(([id, status]) => normaliseCheck(id, str(status)));
  } else {
    throw new Error('Missing "checks".');
  }
  const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
  checks.sort((a, b) => rank(a.id) - rank(b.id));

  const exp = isObject(data.experiment) ? data.experiment : {};
  const approval = isObject(data.approval) ? data.approval : null;
  const explanation = isObject(data.explanation) ? data.explanation : null;
  return {
    verdict,
    headline: str(data.headline),
    experiment: {
      id: typeof exp.id === 'number' ? exp.id : str(exp.id, '?'),
      name: str(exp.name, 'Experiment'),
      flag: str(exp.flag),
      environment: str(exp.environment),
    },
    claim: str(data.claim),
    reasons: strings(data.reasons),
    warnings: strings(data.warnings),
    checks,
    hasDetails: details.length > 0,
    plan: normalisePlan(data.plan),
    approval: approval
      ? {
          outcome: str(approval.outcome, 'unknown'),
          detail: approval.detail === undefined ? undefined : str(approval.detail),
          confirm_phrase: approval.confirm_phrase === undefined ? undefined : str(approval.confirm_phrase),
          status_after: approval.status_after === undefined ? undefined : str(approval.status_after),
        }
      : null,
    explanation: explanation ? { source: str(explanation.source), text: str(explanation.text) } : null,
  };
}

const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The exact command the umpire's gate prints (umpire/third_umpire/gate.py `cli_command`). */
export function rolloutCommand(plan: PlanView): string {
  const path = plan.request.replace(/^POST\s+/, '');
  return `echo ${shellQuote(JSON.stringify(plan.body))} | flagsmith api ${path} -X POST --input -`;
}

export function confirmPhrase(plan: PlanView): string {
  return plan.decision === 'control'
    ? `keep control for ${plan.flag} in ${plan.environment}`
    : `ship ${plan.variant} to 100% in ${plan.environment}`;
}

export const tally = (checks: CheckView[]) => ({
  pass: checks.filter((c) => c.status === 'PASS').length,
  warn: checks.filter((c) => c.status === 'WARN').length,
  fail: checks.filter((c) => c.status === 'FAIL').length,
});
