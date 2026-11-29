import './room.css';
import { navPill } from '../nav';
import sampleRun from './runs/bad-peeking.json';
import { confirmPhrase, GROUPS, parseRun, rolloutCommand, tally, type Call, type CheckView, type UmpireRun } from './run';
import { pastedScenario, SCENARIOS, type MetricCard, type Scenario, type ScenarioId, type Tone } from './scenarios';

const REPO = 'https://github.com/UddhavB17/Brick-or-Swish';
const REVEAL_MS = 850;

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const TONE: Record<Call, string> = { SHIP: 'ship', "DON'T SHIP": 'dont', 'KEEP RUNNING': 'keep' };

const svg = (body: string, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICON = {
  lock: svg('<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>', 'ic'),
  unlock: svg('<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.8"/><path d="M12 14.5v2.5"/>', 'ic'),
  copy: svg('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>', 'ic'),
  paste: svg('<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5V3.5h6v1"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>', 'ic'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 'ic'),
  arrow: svg('<path d="M12 4v15M6 13l6 6 6-6"/>', 'ic'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 'ic'),
};

// ------------------------------------------------------------------ mount

export function mount(root: HTMLElement): void {
  document.documentElement.classList.add('room-page');
  document.title = 'Third Umpire · Review Room · Brick or Swish';
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');

  const scenarios = [...SCENARIOS];
  const initial = scenarios.find((s) => `#${s.id}` === window.location.hash)?.id ?? scenarios[0].id;
  root.innerHTML = shell();

  const tabs = root.querySelector<HTMLElement>('.room-tabs')!;
  const stage = root.querySelector<HTMLElement>('.room-stage')!;
  const toastEl = root.querySelector<HTMLElement>('.room-toast')!;
  let active: ScenarioId = initial;
  let toastTimer = 0;
  let revealTimer = 0;

  const toast = (message: string) => {
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('visible'), 2000);
  };

  const select = (id: ScenarioId, opts: { focus?: boolean; scroll?: boolean } = {}) => {
    const scenario = scenarios.find((s) => s.id === id) ?? scenarios[0];
    active = scenario.id;
    tabs.innerHTML = tabsMarkup(scenarios, active);
    stage.innerHTML = scenarioMarkup(scenario);
    stage.setAttribute('aria-labelledby', `tab-${active}`);
    history.replaceState(null, '', `#${active}`);
    clearTimeout(revealTimer);
    const verdict = stage.querySelector<HTMLElement>('.verdict');
    if (verdict) {
      if (reducedMotion()) verdict.classList.add('revealed');
      else revealTimer = window.setTimeout(() => verdict.classList.add('revealed'), REVEAL_MS);
    }
    wireScenario(stage, scenario, toast);
    if (opts.focus) tabs.querySelector<HTMLElement>(`#tab-${active}`)?.focus();
    if (opts.scroll) tabs.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };

  tabs.addEventListener('click', (e) => {
    const tab = (e.target as Element).closest<HTMLElement>('[role="tab"]');
    if (tab?.dataset.id && tab.dataset.id !== active) select(tab.dataset.id as ScenarioId);
  });
  tabs.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const ids = scenarios.map((s) => s.id);
    const i = ids.indexOf(active);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length;
    select(ids[next], { focus: true });
  });
  window.addEventListener('hashchange', () => {
    const id = window.location.hash.slice(1) as ScenarioId;
    if (id !== active && scenarios.some((s) => s.id === id)) select(id);
  });

  wireDrawer(root, (run) => {
    const pasted = pastedScenario(run);
    const i = scenarios.findIndex((s) => s.id === 'pasted');
    if (i >= 0) scenarios[i] = pasted;
    else scenarios.push(pasted);
    select('pasted', { scroll: true });
    toast('Run loaded');
  });

  select(initial);
}

// ------------------------------------------------------------------ page shell

function shell(): string {
  return `
  <div class="room">
    <div class="room-sky" aria-hidden="true"><div class="room-stars"></div><div class="room-sun"></div><div class="room-grid"></div><div class="room-scan"></div></div>
    <header class="room-bar">
      <a class="room-brand" href="/" aria-label="Brick or Swish: play the game"><span class="b">BRICK</span><i>or</i><span class="s">SWISH</span></a>
      ${navPill('umpire', 'room-nav')}
      <button class="room-paste-btn" type="button" aria-haspopup="dialog" aria-controls="paste-drawer">${ICON.paste}<span>Paste JSON</span></button>
    </header>

    <main class="room-main">
      <section class="room-hero">
        <p class="room-kicker"><span class="dot"></span>Tracks 02 + 04 · Agent and Agent Skill</p>
        <h1 class="room-title"><span class="t1">THIRD UMPIRE</span><span class="t2">Review Room</span></h1>
        <p class="room-lede">A 99% chance to win is not a reason to ship. Every Flagsmith result goes upstairs first:
          <b>11 deterministic checks</b> against the pre-registration, a verdict decided by code, and a
          <b>human at the gate</b> before anything changes in Flagsmith.</p>
        <ul class="room-facts" aria-label="At a glance">
          <li><b>11</b><span>checks in code</span></li>
          <li><b>0</b><span>verdicts by an LLM</span></li>
          <li><b>1</b><span>write, human-gated</span></li>
        </ul>
      </section>

      <div class="room-tabs" role="tablist" aria-label="Review scenarios"></div>
      <section class="room-stage" role="tabpanel" tabindex="-1"></section>
    </main>

    <footer class="room-foot">
      <p>Third Umpire reads Flagsmith through the official CLI (<code>flagsmith api</code>), decides in code, and only writes
        after a person types the approval. Real rollouts run from the terminal or an agent with the
        <a href="${REPO}/tree/main/skills/third-umpire" target="_blank" rel="noopener">third-umpire skill</a>; this page never calls Flagsmith.</p>
      <p class="room-links"><a href="${REPO}#tracks-02-and-04-third-umpire" target="_blank" rel="noopener">README</a><span>·</span><a href="${REPO}/tree/main/umpire" target="_blank" rel="noopener">umpire/</a><span>·</span><a href="/">Play Brick or Swish</a></p>
    </footer>

    ${drawerMarkup()}
    <div class="room-toast" role="status" aria-live="polite"></div>
  </div>`;
}

function tabsMarkup(scenarios: Scenario[], active: ScenarioId): string {
  return scenarios
    .map((s) => {
      const selected = s.id === active;
      return `<button type="button" role="tab" id="tab-${s.id}" class="room-tab${selected ? ' active' : ''}" data-id="${s.id}"
          aria-selected="${selected}" tabindex="${selected ? 0 : -1}">
        <span class="tab-num">${s.number}</span>
        <span class="tab-text"><b>${esc(s.tab)}</b><small>${esc(s.tabNote)}</small></span>
        <span class="tab-verdict ${TONE[s.run.verdict]}">${esc(s.run.verdict)}</span>
      </button>`;
    })
    .join('');
}

// ------------------------------------------------------------------ scenario

function scenarioMarkup(s: Scenario): string {
  const run = s.run;
  return `
    <article class="scene scene-${s.id}">
      <header class="scene-head">
        <div class="chips">${s.chips.map((c) => chip(c.label, c.tone)).join('')}</div>
        <h2>${esc(s.title)}</h2>
        <p>${esc(s.blurb)}</p>
        <dl class="scene-meta">
          <div><dt>Experiment</dt><dd>#${esc(run.experiment.id)} · ${esc(run.experiment.name)}</dd></div>
          <div><dt>Flag</dt><dd><code>${esc(run.experiment.flag || '?')}</code></dd></div>
          <div><dt>Environment</dt><dd>${esc(run.experiment.environment || '?')}</dd></div>
        </dl>
      </header>
      ${claimMarkup(run)}
      ${s.live ? liveMarkup(s) : ''}
      ${s.planted ? plantedMarkup(s) : ''}
      ${s.healthy ? healthyMarkup(s) : ''}
      ${boardMarkup(run, s.id === 'planted')}
      ${verdictMarkup(run)}
      ${gateMarkup(run, s)}
    </article>`;
}

const chip = (label: string, tone: Tone) => `<span class="chip-tag ${tone}">${esc(label)}</span>`;

function claimMarkup(run: UmpireRun): string {
  const m = run.claim.match(/^(.*?):\s*([+-]?[\d.]+%) lift, ([\d.]+%) chance to beat control/);
  if (!m) {
    return run.claim
      ? `<section class="panel claim"><p class="kicker">The claim</p><p class="claim-raw">${esc(run.claim)}</p></section>`
      : '';
  }
  return `
    <section class="panel claim" aria-label="The claim">
      <p class="kicker">The claim · what the dashboard says</p>
      <div class="claim-row">
        <div class="claim-stat claim-lift"><b>${esc(m[2])}</b><span>relative lift</span></div>
        <div class="claim-stat claim-chance"><b>${esc(m[3])}</b><span>chance to beat control</span></div>
      </div>
      <p class="claim-sub">${esc(m[1])}</p>
      <p class="claim-next">${ICON.arrow}<span>Now the review</span></p>
    </section>`;
}

// ------------------------------------------------------------------ live #3024

function liveMarkup(s: Scenario): string {
  const live = s.live!;
  const total = live.exposed.control + live.exposed.variant;
  const share = (live.exposed.control / total) * 100;
  return `
    <section class="panel live" aria-label="Flagsmith results">
      <header class="panel-head">
        <div><p class="kicker">Flagsmith Experimentation · Bayesian engine</p><h3>Live results, experiment #3024</h3></div>
        ${chip('Simulated demo traffic', 'gold')}
      </header>
      <p class="sim-note"><b>Simulated players, labelled as such.</b> All 400 identities are <code>sim_&lt;uuid&gt;</code>
        from <code>scripts/simulate-traffic.mjs</code> with the trait <code>simulated=true</code>, sent to the Development
        environment. These numbers show the pipeline end to end; they are not evidence about real players.</p>
      <div class="split">
        <div class="split-head"><span>Exposed identities</span><b>${total}</b></div>
        <div class="split-bar" role="img" aria-label="control ${live.exposed.control}, near_miss ${live.exposed.variant}">
          <i class="c" style="width:${share.toFixed(2)}%"><span>control ${live.exposed.control}</span></i>
          <i class="v"><span>near_miss ${live.exposed.variant}</span></i>
          <em class="mid" aria-hidden="true"></em>
        </div>
        <div class="split-notes">
          <span>${ICON.check}${live.exposed.excluded} excluded (no one saw both)</span>
          <span>${ICON.check}Clean 50/50 split · SRM p = ${esc(live.srmP)}</span>
        </div>
      </div>
      <div class="metrics">${live.metrics.map(metricMarkup).join('')}</div>
      <div class="live-calls">
        <div>
          <p class="kicker">Read live through <code>flagsmith</code> CLI v2.0.0 with a Master API Key</p>
          <p class="calls-lede">Every endpoint answered on the first try, zero errors, including the project audit log
            that the edits check reads.</p>
        </div>
        <ul>${live.calls.map((c) => `<li>${ICON.check}<code>GET ${esc(c)}</code></li>`).join('')}</ul>
        <pre class="cmd-line"><code>$ ${esc(live.command)}</code></pre>
      </div>
    </section>`;
}

function metricMarkup(m: MetricCard): string {
  const pctText = (x: number) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
  const pos = (x: number) => Math.max(0, Math.min(100, (x + 1) * 50));
  const ci = m.ci
    ? `<div class="ci" role="img" aria-label="95% interval ${pctText(m.ci[0])} to ${pctText(m.ci[1])}">
        <div class="ci-track"><em class="zero"></em>
          <i class="ci-range" style="left:${pos(m.ci[0])}%;width:${pos(m.ci[1]) - pos(m.ci[0])}%"></i>
          <b class="ci-dot" style="left:${pos(m.lift)}%"></b>
        </div>
        <div class="ci-scale"><span>-100%</span><span>0</span><span>+100%</span></div>
        <p class="ci-label">95% interval <b>${pctText(m.ci[0])}</b> to <b>${pctText(m.ci[1])}</b></p>
      </div>`
    : `<div class="ci ci-none"><p class="ci-label">Informational: reported, never decides</p></div>`;
  return `
    <article class="metric ${m.role.toLowerCase()}">
      <header><span class="role">${m.role}</span><code>${esc(m.event)}</code><small>${esc(m.direction)}</small></header>
      <div class="arms">
        ${[m.control, m.variant]
          .map(
            (a, i) => `<div class="arm${i ? ' v' : ''}"><span class="arm-name">${esc(a.label)}</span>
              <span class="arm-bar"><i style="width:${(a.bar * 100).toFixed(1)}%"></i></span>
              <b>${esc(a.value)}</b><small>${esc(a.detail)}</small></div>`,
          )
          .join('')}
      </div>
      <div class="metric-foot">
        <div class="lift ${m.good ? 'good' : 'bad'}"><b>${pctText(m.lift)}</b><span>${m.role === 'Guardrail' ? 'drop in quits' : 'relative lift'}</span></div>
        <div class="ring" style="--p:${(m.chanceValue * 100).toFixed(2)}"><b>${esc(m.chance)}</b><span>chance to win</span></div>
      </div>
      ${ci}
    </article>`;
}

// ------------------------------------------------------------------ planted bad result

function plantedMarkup(s: Scenario): string {
  const p = s.planted!;
  const runtimePct = (p.runtimeHours / p.minHours) * 100;
  const samplePct = (p.smallestArm / p.minPerArm) * 100;
  const span = p.runtimeHours;
  return `
    <section class="panel planted" aria-label="What the dashboard hides">
      <header class="panel-head"><div><p class="kicker">Why 99.8% isn't enough</p><h3>Five problems behind one confident number</h3></div></header>
      <div class="guns">
        <article class="gun srm">
          <p class="gun-k">Sample ratio mismatch</p>
          <p class="gun-big">p = ${esc(p.srmP)}</p>
          <div class="split-bar small" role="img" aria-label="Observed control ${p.observed.control}, near_miss ${p.observed.variant} against 50/50">
            <i class="c" style="width:${(p.observed.controlShare * 100).toFixed(1)}%"><span>${p.observed.control}</span></i>
            <i class="v"><span>${p.observed.variant}</span></i><em class="mid" aria-hidden="true"></em>
          </div>
          <div class="versus">
            <span class="silent">Flagsmith SRM warning: <b>silent</b></span>
            <span class="loud">Umpire: <b>FAIL</b></span>
          </div>
          <p class="gun-note">Configured 50/50, observed 37.8 / 62.2. Flagsmith tests the environment default split, which is
            0% per variation when the experiment sets its own, so its dashboard never warned.</p>
        </article>
        <article class="gun cross">
          <p class="gun-k">Crossover identities</p>
          <p class="gun-big">${p.crossovers.count}</p>
          <div class="venn" aria-hidden="true"><i></i><i></i></div>
          <p class="gun-note">${p.crossovers.rate} of ${p.crossovers.of} identities saw both variants. Assignment changed under
            people mid-test; Flagsmith quarantines them from results without saying why.</p>
        </article>
        <article class="gun edits">
          <p class="gun-k">Edits after launch</p>
          <p class="gun-big">${p.edits.length}</p>
          <div class="timeline" role="img" aria-label="${p.edits.length} edits between launch and ${span} hours">
            <span class="tl-start">launch</span><span class="tl-end">${span} h</span>
            ${p.edits.map((e) => `<i style="left:${((e.hours / span) * 100).toFixed(1)}%" title="${esc(e.what)}"></i>`).join('')}
          </div>
          <ul class="edit-list">${p.edits.map((e) => `<li><b>${e.hours.toFixed(1)} h</b>${esc(e.what)}</li>`).join('')}</ul>
        </article>
        <article class="gun peek">
          <p class="gun-k">Peeking</p>
          <p class="gun-big">${p.runtimeHours} h <small>of ${p.minHours}</small></p>
          <div class="meter"><span>Runtime</span><i style="--w:${runtimePct.toFixed(1)}%"></i><b>${runtimePct.toFixed(0)}%</b></div>
          <div class="meter"><span>Smallest arm</span><i style="--w:${samplePct.toFixed(1)}%"></i><b>${p.smallestArm}/${p.minPerArm}</b></div>
          <p class="gun-note">Read at 9 hours, long before the pre-registered 375 per arm and 24 hours. Rule 1: no decision yet.</p>
        </article>
        <article class="gun novelty">
          <p class="gun-k">Novelty decay</p>
          <p class="gun-big">${esc(p.novelty.early)} <small>→ ${esc(p.novelty.late)}</small></p>
          <div class="decay" role="img" aria-label="Lift ${esc(p.novelty.early)} in the first half, ${esc(p.novelty.late)} in the second">
            <div><i style="--h:100%"></i><span>first half</span></div>
            <div><i style="--h:${Math.max(3, (p.novelty.lateValue / p.novelty.earlyValue) * 100).toFixed(0)}%"></i><span>second half</span></div>
          </div>
          <p class="gun-note">The whole lift came from the first half of the run. In the second half the arms convert the same.</p>
        </article>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ healthy

function healthyMarkup(s: Scenario): string {
  return `
    <section class="panel healthy" aria-label="Result summary">
      <header class="panel-head"><div><p class="kicker">Ran its full course</p><h3>A result the rule can act on</h3></div></header>
      <div class="stat-strip">${s.healthy!.stats
        .map((st) => `<div class="stat-tile ${st.tone}"><b>${esc(st.value)}</b><span>${esc(st.label)}</span></div>`)
        .join('')}</div>
    </section>`;
}

// ------------------------------------------------------------------ checks board

function boardMarkup(run: UmpireRun, highlightFails: boolean): string {
  const t = tally(run.checks);
  let index = 0;
  const groups = GROUPS.map((g) => {
    const checks = run.checks.filter((c) => c.kind === g.kind);
    if (!checks.length) return '';
    return `<div class="group"><h4>${g.label}<span>${g.question}</span></h4><ul>${checks
      .map((c) => checkMarkup(c, index++, highlightFails))
      .join('')}</ul></div>`;
  }).join('');
  return `
    <section class="panel board" aria-label="Checks">
      <header class="panel-head">
        <div><p class="kicker">On review</p><h3>${run.checks.length} deterministic checks</h3></div>
        <div class="tally"><span class="pass">${t.pass} PASS</span><span class="warn">${t.warn} WARN</span><span class="fail">${t.fail} FAIL</span></div>
      </header>
      ${run.hasDetails ? '' : '<p class="board-note">This run has statuses only. <code>third-umpire review --json -v</code> adds every finding.</p>'}
      <div class="groups">${groups}</div>
    </section>`;
}

function checkMarkup(c: CheckView, i: number, highlight: boolean): string {
  const evidence = c.evidence.length
    ? `<details><summary>Evidence (${c.evidence.length})</summary><ul>${c.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></details>`
    : '';
  return `<li class="check ${c.status.toLowerCase()}${highlight && c.status === 'FAIL' ? ' hot' : ''}" style="--i:${i}">
      <span class="badge ${c.status.toLowerCase()}">${c.status}</span>
      <div class="check-body"><h5>${esc(c.title)}</h5>${c.summary ? `<p>${esc(c.summary)}</p>` : ''}${evidence}</div>
    </li>`;
}

// ------------------------------------------------------------------ verdict

function verdictMarkup(run: UmpireRun): string {
  const tone = TONE[run.verdict];
  const warnings = run.warnings.length
    ? `<div class="warnings"><p>Warnings</p><ul>${run.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>`
    : '';
  const explanation = run.explanation
    ? `<div class="explain"><p class="kicker">In plain English <span>(${esc(run.explanation.source.split(';')[0])})</span></p><p>${esc(run.explanation.text)}</p></div>`
    : '';
  return `
    <section class="panel verdict ${tone}" aria-label="Verdict" aria-live="polite">
      <p class="kicker">Verdict</p>
      <div class="screen-box">
        <p class="pending" aria-hidden="true">Decision pending</p>
        <p class="stamp-out ${tone}"><span>${esc(run.verdict)}</span></p>
      </div>
      <p class="headline">${esc(run.headline)}</p>
      ${run.reasons.length ? `<ol class="reasons">${run.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>` : ''}
      ${warnings}
      ${explanation}
    </section>`;
}

// ------------------------------------------------------------------ rollout gate

function gateMarkup(run: UmpireRun, s: Scenario): string {
  if (!run.plan) return lockedGateMarkup(run, s);
  const plan = run.plan;
  const command = rolloutCommand(plan);
  const phrase = confirmPhrase(plan);
  const change =
    plan.decision === 'control'
      ? `End experiment ${run.experiment.id} and keep serving control`
      : `End experiment ${run.experiment.id} and serve ${plan.variant} to 100%`;
  const recorded = run.approval
    ? `<p class="gate-recorded">CLI outcome when recorded: <b>${esc(run.approval.outcome)}</b>${
        run.approval.outcome === 'awaiting-approval' ? ', waiting for a person to type the phrase.' : '.'
      }</p>`
    : '';
  return `
    <section class="panel gate open" aria-label="Human approval gate">
      <header class="panel-head">
        <div><p class="kicker">Human approval required</p><h3>The one write, waiting for a person</h3></div>
        ${chip(plan.decision === 'control' ? 'Close on control' : 'Rollout', plan.decision === 'control' ? 'magenta' : 'gold')}
      </header>
      <dl class="plan">
        <div><dt>Change</dt><dd><b>${esc(change)}</b></dd></div>
        <div><dt>Flag</dt><dd><code>${esc(plan.flag)}</code></dd></div>
        <div><dt>Environment</dt><dd>${esc(plan.environment)}${plan.production ? ' <span class="prod">PRODUCTION</span>' : ''}</dd></div>
        <div><dt>Before</dt><dd>${esc(plan.before)}</dd></div>
        <div><dt>After</dt><dd>${esc(plan.after)}</dd></div>
      </dl>
      <div class="cmd">
        <div class="cmd-head"><span>POST api/v1/environments/&lt;ENV&gt;/experiments/&lt;ID&gt;/complete/</span>
          <button type="button" class="copy-btn" data-copy="${esc(command)}">${ICON.copy}<span>Copy</span></button></div>
        <pre><code>${esc(command)}</code></pre>
      </div>
      ${recorded}
      <div class="approval" data-env="${esc(plan.environment)}">
        <label for="gate-input">Type the environment name to unlock: <b>${esc(plan.environment)}</b></label>
        <div class="approval-row">
          <span class="lock-icon">${ICON.lock}</span>
          <input id="gate-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(plan.environment)}" />
          <button type="button" class="approve-btn" disabled>Approve</button>
        </div>
        <p class="approval-hint" aria-live="polite">Locked. The name must match exactly, as in the CLI's prompt.</p>
      </div>
      <div class="confirmation" hidden>
        <p class="confirm-stamp">${ICON.check}<span>Approved · simulated preview</span></p>
        <p>Nothing was sent from this page. On approval, the umpire:</p>
        <ol>
          <li>re-reads experiment ${esc(run.experiment.id)} and refuses if its status, split, rollout or variations moved since the review;</li>
          <li>sends <code>${esc(plan.request)}</code> with <code>${esc(JSON.stringify(plan.body))}</code>;</li>
          <li>leaves ${esc(plan.after.replace(/^experiment completed; /, ''))}.</li>
        </ol>
        <p>Real rollouts execute through the CLI, with the phrase a human typed:</p>
        <pre class="cmd-line"><code>$ third-umpire review -e &lt;ENV&gt;${plan.decision === 'control' ? ' --close-control' : ''} --approve "${esc(phrase)}"</code></pre>
        <button type="button" class="reset-btn">Lock the gate again</button>
      </div>
    </section>`;
}

function lockedGateMarkup(run: UmpireRun, s: Scenario): string {
  const keep = run.verdict === 'KEEP RUNNING';
  const detail = run.approval?.detail ?? 'Nothing to approve. No change was made in Flagsmith.';
  const note = keep
    ? 'The pre-registered rule wants more data. Review again later; nothing ends early.'
    : `The umpire never offers the rollout for this verdict. To end the experiment without shipping, a human can run
       <code>third-umpire review --close-control</code>: it plans <code>{"rollout_decision":"control"}</code> behind the
       same approval gate (phrase <code>keep control for ${esc(run.experiment.flag || '<flag>')} in ${esc(run.experiment.environment || '<Env>')}</code>).`;
  return `
    <section class="panel gate locked" aria-label="Rollout gate">
      <div class="gate-lock">${ICON.lock}</div>
      <div class="gate-copy">
        <p class="kicker">Rollout gate</p>
        <h3>Locked${s.id === 'live' ? ' · refused under Rule 5' : ''}</h3>
        <p>${esc(detail)}</p>
        <p class="gate-note">${note}</p>
      </div>
    </section>`;
}

// ------------------------------------------------------------------ behaviour

function wireScenario(stage: HTMLElement, s: Scenario, toast: (m: string) => void): void {
  stage.querySelectorAll<HTMLButtonElement>('.copy-btn').forEach((btn) =>
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy ?? '');
        toast('Command copied');
      } catch {
        toast('Copy failed: select the command instead');
      }
    }),
  );

  const approval = stage.querySelector<HTMLElement>('.approval');
  if (!approval || !s.run.plan) return;
  const env = s.run.plan.environment;
  const input = approval.querySelector<HTMLInputElement>('input')!;
  const button = approval.querySelector<HTMLButtonElement>('.approve-btn')!;
  const hint = approval.querySelector<HTMLElement>('.approval-hint')!;
  const lockIcon = approval.querySelector<HTMLElement>('.lock-icon')!;
  const confirmation = stage.querySelector<HTMLElement>('.confirmation')!;
  const gate = stage.querySelector<HTMLElement>('.gate')!;

  const update = () => {
    const typed = input.value.trim();
    const ok = typed === env;
    button.disabled = !ok;
    approval.classList.toggle('unlocked', ok);
    approval.classList.toggle('mismatch', !ok && typed.length > 0 && !env.startsWith(typed));
    lockIcon.innerHTML = ok ? ICON.unlock : ICON.lock;
    hint.textContent = ok
      ? `Unlocked. ${env} matches. Approve to preview the rollout.`
      : typed && !env.startsWith(typed)
        ? `"${typed}" doesn't match. Nothing was sent to Flagsmith.`
        : 'Locked. The name must match exactly, as in the CLI\'s prompt.';
  };
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !button.disabled) button.click();
  });
  button.addEventListener('click', () => {
    if (input.value.trim() !== env) return;
    gate.classList.add('approved');
    approval.hidden = true;
    confirmation.hidden = false;
    confirmation.querySelector<HTMLElement>('.reset-btn')?.focus({ preventScroll: true });
  });
  confirmation.querySelector('.reset-btn')?.addEventListener('click', () => {
    gate.classList.remove('approved');
    confirmation.hidden = true;
    approval.hidden = false;
    input.value = '';
    update();
    input.focus();
  });
}

// ------------------------------------------------------------------ paste drawer

function drawerMarkup(): string {
  return `
    <div class="drawer" id="paste-drawer" hidden>
      <div class="drawer-backdrop" data-close></div>
      <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <header>
          <div><p class="kicker">Paste JSON</p><h2 id="drawer-title">Inspect any run</h2></div>
          <button type="button" class="drawer-x" data-close aria-label="Close">${ICON.close}</button>
        </header>
        <p>Paste the line <code>third-umpire review --json</code> prints. Add <code>-v</code> to include every check's
          findings. It's parsed in this tab; nothing is uploaded.</p>
        <pre class="cmd-line"><code>$ third-umpire review -e &lt;ENV&gt; --dry-run --json -v</code></pre>
        <label class="sr-only" for="paste-input">Umpire JSON</label>
        <textarea id="paste-input" spellcheck="false" autocomplete="off" placeholder='{"verdict":"SHIP","headline":"…","checks":{…}}'></textarea>
        <p class="drawer-error" role="alert" hidden></p>
        <div class="drawer-actions">
          <button type="button" class="ghost-btn" data-sample>Load a sample</button>
          <button type="button" class="primary-btn" data-render>Inspect run</button>
        </div>
      </div>
    </div>`;
}

function wireDrawer(root: HTMLElement, onRun: (run: UmpireRun) => void): void {
  const drawer = root.querySelector<HTMLElement>('.drawer')!;
  const opener = root.querySelector<HTMLButtonElement>('.room-paste-btn')!;
  const textarea = drawer.querySelector<HTMLTextAreaElement>('textarea')!;
  const error = drawer.querySelector<HTMLElement>('.drawer-error')!;

  const open = () => {
    drawer.hidden = false;
    document.documentElement.classList.add('drawer-open');
    requestAnimationFrame(() => drawer.classList.add('visible'));
    textarea.focus();
  };
  const close = () => {
    drawer.classList.remove('visible');
    document.documentElement.classList.remove('drawer-open');
    drawer.hidden = true;
    error.hidden = true;
    opener.focus();
  };
  const render = () => {
    try {
      const run = parseRun(textarea.value);
      close();
      onRun(run);
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : String(err);
      error.hidden = false;
    }
  };

  opener.addEventListener('click', open);
  drawer.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', close));
  drawer.querySelector('[data-render]')!.addEventListener('click', render);
  drawer.querySelector('[data-sample]')!.addEventListener('click', () => {
    const { details: _details, ...compact } = sampleRun;
    textarea.value = JSON.stringify(compact);
    error.hidden = true;
    textarea.focus();
  });
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) render();
  });
  drawer.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key !== 'Tab') return;
    const focusables = [...drawer.querySelectorAll<HTMLElement>('button, textarea')].filter((el) => !el.closest('[hidden]'));
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}
