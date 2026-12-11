// Incumbent outputs (incumbent.*) and the Strategy Verdict Report.
// Deterministic assembly from saved records: no model call, no rescoring.
// Nothing here ever receives the uploaded document — only the confirmed
// statement and its citation.
import { metadata } from '../access/foundations';
import { STAGE_10_FLOORS, STAGE_10_WEIGHTED_MAX } from '../stage12-filter';
import type { Reason } from '../validate-mode';
import { checksCoverage } from './stage15-adapter';
import { EXECUTION_NOT_ASSESSED, HELD_VERDICT, MATERIAL_MARGIN_POINTS, REQUIRED_CHANNELS, SEARCH_PERIOD_MONTHS, demandLink, executionFixFirst, type Enactment, type ExecutionResult, type Handover, type IncumbentLevel, type MarketItem, type MarketVerdict, type OverallPosition, type Scope, type StrategyResult, type Verdict } from './rules';

export const INCUMBENT_OUTPUTS = ['incumbent.verdict', 'incumbent.comparison', 'incumbent.execution', 'incumbent.decision'] as const;
export const INCUMBENT_CONTRACT_VERSION = '1.1';
export const VERDICT_REPORT_OUTPUT = 'stage16.strategy_verdict' as const;
export const VERDICT_REPORT_TITLE = 'Strategy Verdict Report';

type Row = Record<string, unknown>;
export type IncumbentRecord = {
  statement: string; structured: { proposition: string | null; territory: string | null; positioning_statement: string | null };
  level: IncumbentLevel; scope: Scope; citation: { title: string; owner: string; date: string | null; file_hash: string };
  confirmed_by: string; confirmed_at: string; enactment: { market: string; enactment: Enactment }[];
};
export type MarketDecision = { computed: MarketVerdict; execution: ExecutionResult; decided: Verdict; overridden: boolean; reason: string | null;
  /** Set when the brand-fit result recorded on a held verdict changed what the normal rule returns: the decision recorded before it. */
  earlier_decision?: Verdict };
export type Decision = {
  blind_pick: string; blind_pick_at: string; blind_pick_by: string; blind_pick_was_incumbent: boolean;
  revealed_at: string; revealed_by: string; decided_by: string; decided_at: string;
  overall: { position: OverallPosition; drafted: OverallPosition; amended: boolean; reasons: string[]; exceptions: { market: string; treatment: string }[] };
  /** Null when the markets have different decided verdicts: no single verdict is shown. */
  governing_verdict: Verdict | null; proceeding: Handover; stronger_alternative_decision: string | null;
};
export type ItemWithLabel = MarketItem & { label: string; claim: string; reading_set_by?: string | null };
export type ReportInput = {
  runId: string; version: number; brand: string; brandId: string; mode: 'validate' | 'headroom' | 'turnaround'; producedAt: string;
  record: IncumbentRecord; strategy: StrategyResult; baseline: Row;
  strongest: { smp: string; scores: Row; composite: number; pressure_test_verdict: string | null } | null;
  markets: MarketDecision[]; decision: Decision; items: ItemWithLabel[]; confidence: string; missing: string[];
  turnaround?: { demand: { market: string; state: string }[]; fix_first: { type: string; priority: string; fix: string | null; team: string | null }[] } | null;
  headroom?: { band: string; conditions: string[]; risks?: string[] } | null;
  /** True when the run's mode summary has not been produced yet, so its section says so instead of being left out. */
  modeSummaryPending?: boolean;
  creative?: { version: number; original_version?: number } | null;
};

const DIMS: [string, string][] = [['fame', 'Fame'], ['truth_strength', 'Truth'], ['competitive_impossibility', 'Hard to copy'], ['brand_permission', 'Permission'], ['clean_air', 'Clean air'], ['commercial_precedent', 'Commercial precedent']];
/** One line each, in plain client wording, for the six strength measures. */
export const DIMENSION_DEFINITIONS: Record<string, string> = {
  Fame: 'how far it could make the brand famous', Truth: 'how well it rests on something true about the product or company', 'Hard to copy': 'how hard it would be for a competitor to say the same',
  Permission: 'whether people would accept it from this brand', 'Clean air': 'how free the space is of competitors already saying it', 'Commercial precedent': 'whether similar strategies have worked commercially',
};
/** A quoted proposition never gains a second full stop. */
export const quoted = (text: string, end = true) => { const t = text.trim(); return `“${t}”${end && !/[.!?…]$/.test(t) ? '.' : ''}`; };
const MODE_LABEL = { validate: 'Validate', headroom: 'Headroom', turnaround: 'Turnaround' } as const;
/** Always stated, flagged or not. */
export function strongerAlternativeLine(a: Pick<ReportInput, 'baseline' | 'strongest' | 'strategy' | 'decision'>): string {
  const diff = comparison(a.baseline, a.strongest).overall.difference;
  if (diff === null) return `Stronger alternative: not assessed (no alternative score to compare); threshold ${MATERIAL_MARGIN_POINTS}.`;
  if (!a.strategy.stronger_alternative) return `Stronger alternative: not flagged: ${diff} points; threshold ${MATERIAL_MARGIN_POINTS}.`;
  return `Stronger alternative: flagged: ${diff} points; threshold ${MATERIAL_MARGIN_POINTS}. Reviewer decision and reason: ${(a.decision.stronger_alternative_decision?.trim() || 'not recorded').replace(/[.\s]+$/, '')}.`;
}
const CRED: [string, string][] = [['product_truth_alignment', 'Product truth'], ['audience_permission', 'Audience permission'], ['tonal_compatibility', 'Tone'], ['behavioural_capacity', 'Ability to behave this way'], ['cultural_authority', 'Cultural authority'], ['historical_consistency', 'Consistency with history']];
const score = (r: unknown, k: string) => { const v = (r as Row | null)?.[k] as { score?: unknown } | undefined; return typeof v?.score === 'number' ? v.score : null; };

/** Dimension by dimension, with the difference on each and overall. */
export function comparison(baseline: Row, strongest: ReportInput['strongest']) {
  const inc = baseline['10'] as Row | null;
  const rows = DIMS.map(([k, label]) => { const a = score(inc, k), b = score(strongest?.scores ?? null, k); return { dimension: label, key: k, incumbent: a, strongest_bg: b, difference: a !== null && b !== null ? b - a : null }; });
  const ic = typeof inc?.composite === 'number' ? inc.composite : null, bc = strongest?.composite ?? null;
  return { rows, overall: { incumbent: ic, strongest_bg: bc, difference: ic !== null && bc !== null ? Math.round((bc - ic) * 10) / 10 : null, scale: STAGE_10_WEIGHTED_MAX }, difference_basis: 'Alternative minus existing' as const, hard_floors: { truth_strength: { floor: STAGE_10_FLOORS.truthStrength, incumbent: score(inc, 'truth_strength') }, competitive_impossibility: { floor: STAGE_10_FLOORS.competitiveImpossibility, incumbent: score(inc, 'competitive_impossibility') } }, strongest_bg_proposition: strongest?.smp ?? null };
}

export function buildIncumbentOutputs(a: ReportInput) {
  const cmp = comparison(a.baseline, a.strongest);
  const s11 = a.baseline['11'] as Row | null, s13 = a.baseline['13'] as Row | null;
  const data: Record<(typeof INCUMBENT_OUTPUTS)[number], Row> = {
    'incumbent.verdict': {
      overall: { ...a.decision.overall, approved_by: a.decision.decided_by, approved_at: a.decision.decided_at },
      held: a.strategy.held, verdict_line: a.strategy.held ? HELD_VERDICT : null, brand_fit_hold: a.strategy.brand_fit_hold,
      markets: a.markets.map((m) => ({ market: m.computed.market, computed_verdict: m.computed.verdict, verdict: m.decided, held: a.strategy.held, earlier_decision: m.earlier_decision ?? null, overridden: m.overridden, override_reason: m.reason, secondary_note: m.computed.secondary_note, reasons: m.computed.reasons, stronger_alternative: m.computed.stronger_alternative })),
      incumbent: { statement: a.record.statement, level: a.record.level, scope: a.record.scope, citation: a.record.citation, label: 'client_supplied' },
    },
    'incumbent.comparison': { ...cmp, pressure_tests: { incumbent: s11 ? { verdict: s11['verdict'], tests: s11['tests'] } : null, strongest_bg_verdict: a.strongest?.pressure_test_verdict ?? null }, brand_fit: s13 ? { credibility: s13['credibility'], most_vulnerable: s13['most_vulnerable'] } : null, stronger_alternative: a.strategy.stronger_alternative, blind_pick_was_incumbent: a.decision.blind_pick_was_incumbent },
    'incumbent.execution': { markets: a.markets.map((m) => ({ market: m.execution.market, rating: m.execution.rating, basis: m.execution.basis, declared_enactment: m.execution.declared_enactment, declared_disagrees_with_evidence: m.execution.declared_disagrees_with_evidence, drift_findings: m.execution.drift_findings, not_assessable_checks: m.execution.not_assessable_checks, spread: m.execution.spread, search_complete: m.execution.search_complete, search_log_summary: m.execution.search_log_summary })), required_channels: [...REQUIRED_CHANNELS], period_months: SEARCH_PERIOD_MONTHS, checks_coverage: checksCoverage() },
    'incumbent.decision': { blind_pick: { proposition: a.decision.blind_pick, by: a.decision.blind_pick_by, at: a.decision.blind_pick_at, was_incumbent: a.decision.blind_pick_was_incumbent }, reveal: { by: a.decision.revealed_by, at: a.decision.revealed_at }, verdict_decision: { by: a.decision.decided_by, at: a.decision.decided_at, governing_verdict: a.decision.governing_verdict, overrides: a.markets.filter((m) => m.overridden).map((m) => ({ market: m.computed.market, from: m.computed.verdict, to: m.decided, reason: m.reason })), stronger_alternative_decision: a.decision.stronger_alternative_decision }, proposition_proceeding: a.decision.proceeding, blind_pick_differs_from_proceeding: !a.decision.proceeding.blocked && a.decision.proceeding.proposition.trim() !== a.decision.blind_pick.trim() },
  };
  const market = a.markets.length === 1 ? a.markets[0]!.computed.market : 'multiple';
  type Out = { data: Row; creative_continued: boolean; metadata: Row };
  const out = {} as Record<(typeof INCUMBENT_OUTPUTS)[number], Out>;
  for (const id of INCUMBENT_OUTPUTS) out[id] = { data: data[id], creative_continued: !!a.creative, metadata: { ...metadata({ analysis_type: a.mode, brand_id: a.brandId, market, requested_market: market, run_id: a.runId, run_version: a.version, strategy_version: a.version, method_version: 'incumbent.v1', produced_at: a.producedAt, confidence: a.confidence, evidence_refs: a.items.map((i) => i.id), missing_inputs: a.missing, status: a.missing.length ? 'partial' : 'complete' }), contract_version: INCUMBENT_CONTRACT_VERSION, output_id: id } };
  return out;
}

// ── Plain client language ──────────────────────────────────────────────────
const REASON_TEXT: Record<string, (e: any) => string> = {
  STAGE10_FLOOR_BREACHED: () => 'It falls below a minimum standard for truth or for being hard to copy.',
  'floor breached: Truth, no fatal crack': (e) => `It falls below the minimum standard for truth (${e?.score} against a minimum of ${e?.floor}), without breaking under a core pressure test.`,
  'floor breached: Competitive Impossibility, no fatal crack': (e) => `It falls below the minimum standard for being hard to copy (${e?.score} against a minimum of ${e?.floor}), without breaking under a core pressure test.`,
  FATAL_T1_T4_CRACK: () => 'It breaks under one of the four core pressure tests.',
  STAGE11_ELIMINATED: () => 'It did not survive the pressure tests.',
  STAGE13_BRAND_FIT_FAILED: () => 'It does not fit the brand as it stands.',
  COMPOSITE_GAP_AT_LEAST_10_OF_90: (e) => `An alternative scores ${e?.gap} points higher on the ${STAGE_10_WEIGHTED_MAX}-point strength scale.`,
  STAGE11_STRATEGIC_NOTE_OR_EXPOSED: () => 'It holds under pressure, but with a noted exposure.',
  STAGE11_REWRITE_REQUIRED: () => 'As written, it needed rewording to hold under pressure.',
  CREDIBILITY_AT_OR_BELOW_5: (e) => `Brand fit is weak on ${CRED.find(([k]) => k === e?.dimension)?.[1] ?? 'one measure'} (${e?.score}/10).`,
  STAGE13_ADJUSTMENTS_BEYOND_GUARDRAILS: () => 'Brand fit requires changes to how the business operates, not only to what it says.',
  FLOORS_AND_PRESSURE_TESTS_PASS: () => 'It meets the minimum standards and holds under every pressure test.',
  'no alternative comparison': () => 'There is no saved alternative to compare it with.',
  TWO_OR_MORE_CREDIBILITY_DIMENSIONS_UNSCORED: () => 'Two or more brand-fit measures could not be scored.',
};
export function reasonText(r: Reason): string {
  if (r.code.startsWith('EXECUTION_')) return `In market: ${(r.evidence as { basis?: string })?.basis ?? ''}`.trim();
  if (/^BASELINE_\d+_MISSING_OR_INVALID$/.test(r.code)) return 'Part of the assessment of the existing strategy is missing.';
  return REASON_TEXT[r.code]?.(r.evidence) ?? 'A further reason is recorded in the evidence.';
}
const ACTIONS: Record<Verdict, string> = {
  Keep: 'Keep the strategy and keep expressing it as you do now.', 'Re-enact': 'Keep the strategy. Fix how it is expressed, not what it says.', Reactivate: 'Keep the strategy and start using it in market.',
  Refresh: 'Keep the core of the strategy and make the approved adjustments.', Replace: 'Replace the strategy with the approved alternative.',
  'Insufficient evidence': 'Do not act on a verdict yet. Close the evidence gaps listed below first.', [EXECUTION_NOT_ASSESSED]: 'The strategy holds. Whether to keep or fix its expression cannot be said until its use in market is assessed.',
};
/** Internal names that must never reach a client document. */
export function internalTerms(text: string): string[] { return [...new Set(text.match(/\bStage\s*\d+[A-C]?\b|\bSMPs?\b|\bCheckpoint\s+[A-C]\b|\bLOC\b|\bT[1-8]\b|\bIncumbent\b|[A-Z]{3,}_[A-Z_0-9]+/g) ?? [])]; }
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : 'date not recorded');
const table = (head: string[], rows: (string | number | null)[][]) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map((c) => (c === null ? 'Not available' : String(c).replace(/\|/g, '/'))).join(' | ')} |`)].join('\n');
const signed = (n: number | null) => (n === null ? 'Not available' : n > 0 ? `+${n}` : String(n));

/** One sentence on the brand-fit hold: awaiting the reviewer, or the result they recorded. Empty when brand fit was not held. */
export function brandFitHoldLine(a: Pick<ReportInput, 'strategy'>): string {
  const h = a.strategy.brand_fit_hold;
  if (!h) return '';
  if (!h.review) return 'The brand-fit check on the existing strategy came back as needing human review. The verdict is held until the reviewer records the brand-fit result in the decision record; it is then worked out by the normal rule.';
  return `The brand-fit check on the existing strategy came back as needing human review. Brand-fit result recorded by ${h.review.reviewed_by || 'Name not recorded'} on ${day(h.review.reviewed_at ?? null)}: ${h.review.result}. Reason: ${h.review.reason.trim().replace(/[.\s]+$/, '')}. The verdict below is worked out by the normal rule with that result.`;
}
/** The verdict page: stands on its own, and is reused as the Executive Summary's added section. */
export function verdictPage(a: ReportInput): string {
  const o = a.decision.overall, first = a.strategy.reasons[0];
  if (a.strategy.held) {
    // Held: no verdict is stated. What was decided before the brand-fit result is shown as recorded, not as the verdict.
    return [`## Verdict`, `**Verdict: ${HELD_VERDICT}.**`, brandFitHoldLine(a), `Recorded before the brand-fit result, by ${a.decision.decided_by} on ${day(a.decision.decided_at)}: ${a.markets.map((m) => `${m.computed.market}: ${m.decided}`).join('; ')}.`, `Confidence: ${a.confidence}`,
      `Run mode: ${MODE_LABEL[a.mode]}. Run reference: ${a.runId}. Run version: ${a.version}.`,
      table(['Market', 'Verdict', 'Recorded before the brand-fit result', 'In-market note'], a.markets.map((m) => [m.computed.market, HELD_VERDICT, m.decided, m.computed.secondary_note]))].join('\n\n');
  }
  const differ = new Set(a.markets.map((m) => m.decided)).size > 1 || a.decision.governing_verdict === null;
  // Where the markets differ there is no single verdict: the overall position and each market's verdict share one line.
  const headline = differ
    ? `**Overall position: ${o.position}.** ${a.markets.map((m) => `${m.computed.market}: **${m.decided}**`).join('; ')}.`
    : `**Overall position: ${o.position}.** Verdict: **${a.decision.governing_verdict}**.`;
  return [`## Verdict`, headline, `${first ? reasonText(first) : o.reasons[0] ?? ''}`, ...(a.strategy.brand_fit_hold ? [brandFitHoldLine(a)] : []), `Confidence: ${a.confidence}`, `Decided by ${a.decision.decided_by} on ${day(a.decision.decided_at)}.`,
    `Run mode: ${MODE_LABEL[a.mode]}. Run reference: ${a.runId}. Run version: ${a.version}.`,
    table(['Market', 'Verdict', 'In-market note'], a.markets.map((m) => [m.computed.market, m.decided, m.computed.secondary_note])),
    ...(o.exceptions.length ? [`Market exceptions: ${o.exceptions.map((e) => `${e.market} (${e.treatment})`).join('; ')}.`] : [])].join('\n\n');
}

export function buildVerdictReport(a: ReportInput): { title: string; output_id: typeof VERDICT_REPORT_OUTPUT; run_id: string; run_version: number; markdown: string } {
  const cmp = comparison(a.baseline, a.strongest), r = a.record, d = a.decision;
  const s11 = a.baseline['11'] as { verdict?: string; tests?: Record<string, { result: string }> } | null;
  const s13 = a.baseline['13'] as Row | null;
  const pressure = s11?.tests ? Object.values(s11.tests) : [];
  const what = [`## What was tested`, `> ${r.statement}`, `Level: ${r.level}. Scope: ${r.scope.kind === 'global' ? 'Global' : r.scope.markets.join(', ')}.`, `Source: ${r.citation.title}, ${r.citation.owner}, ${day(r.citation.date)}. Confirmed as written by ${r.confirmed_by} on ${day(r.confirmed_at)}.`,
    table(['Market', 'How far the client says it is used'], a.markets.map((m) => [m.execution.market, `${m.execution.declared_enactment} (client-declared)`]))];
  const head = [`## Head to head`, a.strongest ? `The existing strategy against the strongest alternative: ${quoted(a.strongest.smp)}` : 'No alternative was available to compare.',
    table(['Measure', 'Existing strategy', 'Strongest alternative', 'Alternative minus existing'], [...cmp.rows.map((x) => [x.dimension, x.incumbent, x.strongest_bg, signed(x.difference)]), [`Overall (out of ${cmp.overall.scale})`, cmp.overall.incumbent, cmp.overall.strongest_bg, signed(cmp.overall.difference)]]),
    `What the measures mean: ${DIMS.map(([, l]) => `${l}: ${DIMENSION_DEFINITIONS[l]}`).join('; ')}.`,
    `Minimum standards: Truth ${cmp.hard_floors.truth_strength.incumbent ?? 'not available'} (minimum ${cmp.hard_floors.truth_strength.floor}); Hard to copy ${cmp.hard_floors.competitive_impossibility.incumbent ?? 'not available'} (minimum ${cmp.hard_floors.competitive_impossibility.floor}).`,
    pressure.length ? `Pressure tests: ${pressure.filter((t) => t.result === 'HOLDS').length} of ${pressure.filter((t) => t.result !== 'N/A').length} hold.` : 'Pressure tests: not available.',
    s13 ? table(['Brand fit measure', 'Score (out of 10)'], CRED.map(([k, l]) => [l, score(s13['credibility'], k)])) : 'Brand fit: not available.',
    d.blind_pick_was_incumbent ? 'Chosen without knowing which option was the existing strategy, the reviewer picked the existing strategy.' : 'Chosen without knowing which option was the existing strategy, the reviewer picked a different option.',
    strongerAlternativeLine(a)];
  const cov = checksCoverage();
  const exec = [`## How it shows up in market`, `Execution was judged on ${cov.assessed.length} of ${cov.total} consistency checks: ${cov.assessed.map((c) => c.name.toLowerCase()).join(', ')}. The other ${cov.not_assessable.length} could not be assessed, because they were designed for work produced inside our own process:`,
    table(['Check not assessable', 'Why'], cov.not_assessable.map((c) => [c.name, c.reason])), ...a.markets.flatMap((m) => { const e = m.execution; return [`### ${e.market}: ${e.rating}`, e.basis, ...(e.declared_disagrees_with_evidence ? [`Note: the client says “${e.declared_enactment}”, which the public evidence does not support.`] : []),
    ...(e.drift_findings.length ? [table(['Finding', 'Rests on items'], e.drift_findings.map((f) => [f.finding, f.item_ids.join(', ')]))] : []),
    table(['Channel', 'Searched', 'Items found'], e.search_log_summary.map((s) => [s.channel, s.completed ? `Yes, ${day(s.last_searched_on)}` : s.searched ? 'Started, not completed' : 'No', s.items_found])), `Search covered the last ${SEARCH_PERIOD_MONTHS} months. ${e.spread.items} items across ${e.spread.channels} channels.${e.outside_window ? ` ${e.outside_window} older item${e.outside_window === 1 ? '' : 's'} kept on file and not counted.` : ''}`]; })];
  const todo = [`## What to do`, ...a.markets.map((m) => a.strategy.held ? `**${m.computed.market}: ${HELD_VERDICT}.** Record the brand-fit result first. No action follows from a verdict until then.`
    : `**${m.computed.market}: ${m.decided}.** ${ACTIONS[m.decided]}${m.overridden ? ` Reviewer changed this from ${m.computed.verdict}: ${m.reason}` : ''}${m.earlier_decision !== undefined ? ` This follows the brand-fit result; the decision recorded before it was ${m.earlier_decision}.` : ''}`),
    d.proceeding.blocked ? `Proposition going forward: not yet chosen. ${d.proceeding.reason}` : `Proposition going forward: ${quoted(d.proceeding.proposition, false)} (${d.proceeding.source === 'incumbent' ? 'the existing strategy' : 'an approved alternative'}). ${d.proceeding.choice_reason ? `Reason: ${d.proceeding.choice_reason}` : ''}`.trim(),
    ...(!d.proceeding.blocked && d.proceeding.proposition.trim() !== d.blind_pick.trim() ? ['Finding: the option picked without knowing its origin is not the one going forward.'] : [])];
  if (a.turnaround) {
    todo.push('### Demand', ...a.turnaround.demand.map((x) => { const v = (a.markets.find((m) => m.computed.market.toLowerCase() === x.market.toLowerCase()) ?? (a.markets.length === 1 ? a.markets[0] : undefined))?.decided; return `${x.market}: ${x.state}. ${v ? demandLink(v, x.state).statement : ''}`.trim(); }));
    const ff = [...a.turnaround.fix_first.map((f) => ({ group: f.type === 'brand problem' ? 'Brand' : f.type === 'execution' ? 'Execution' : 'Non-brand', text: `${f.priority}: ${f.fix ?? `for ${f.team ?? 'the responsible team'}`}` })), ...executionFixFirst(a.markets.map((m) => ({ market: m.computed.market, verdict: m.decided }))).map((f) => ({ group: 'Execution', text: `${f.market}: ${f.fix}` }))];
    for (const g of ['Brand', 'Execution', 'Non-brand']) todo.push(`### Fix first: ${g}`, ff.filter((f) => f.group === g).map((f) => `- ${f.text}`).join('\n') || '- None recorded.');
  }
  if (a.headroom) todo.push('### Potential', `Band: ${a.headroom.band}.`, '**Conditions**', a.headroom.conditions.map((c) => `- ${c}`).join('\n') || '- None recorded.', ...(a.headroom.risks?.length ? ['**Risks**', a.headroom.risks.map((c) => `- ${c}`).join('\n')] : []));
  if (a.modeSummaryPending && !a.headroom && !a.turnaround) todo.push(a.mode === 'headroom' ? '### Potential' : '### Demand and fix first', 'Not yet produced for this version of the run. This section fills in once the run\'s summary is saved.');
  const evid = [`## Evidence and gaps`, `### 1. From the client's document`, `> ${r.statement}`, `${r.citation.title}, ${r.citation.owner}, ${day(r.citation.date)}. File reference: ${r.citation.file_hash}.`,
    `### 2. Our independent public research`, a.items.length ? table(['Item', 'Market', 'Channel', 'Published', 'Label', 'Source', 'Relates to'], a.items.map((i) => [i.id, i.market, i.channel, day(i.published_on), i.label, i.url, i.stance === 'not_assessed' ? 'not yet read against the strategy' : `${i.stance} “${i.element}”`])) : 'No public items were found.',
    `### 3. Our assessment`, a.markets.map((m) => `- ${m.computed.market}: ${m.computed.reasons.map(reasonText).join(' ')}`).join('\n'),
    'Decision record:',
    table(['Market', 'Computed verdict', 'Decision', 'Stronger alternative'], a.markets.map((m) => [m.computed.market, a.strategy.held ? `${HELD_VERDICT} (without the brand-fit result: ${m.computed.verdict})` : m.computed.verdict, m.earlier_decision !== undefined ? `${m.decided}, by the normal rule after the brand-fit result. Recorded before it: ${m.earlier_decision}` : m.overridden ? `Overridden to ${m.decided}. Reason: ${m.reason ?? 'not recorded'}` : a.strategy.held ? `Recorded before the brand-fit result (${m.decided})` : `Confirmed (${m.decided})`, m.computed.stronger_alternative ? 'Flagged' : 'Not flagged'])),
    ...(a.strategy.brand_fit_hold ? [`Brand-fit result: ${a.strategy.brand_fit_hold.review ? `${a.strategy.brand_fit_hold.review.result}, recorded by ${a.strategy.brand_fit_hold.review.reviewed_by || 'Name not recorded'} on ${day(a.strategy.brand_fit_hold.review.reviewed_at ?? null)}. Reason: ${a.strategy.brand_fit_hold.review.reason.trim().replace(/[.\s]+$/, '')}.` : 'not yet recorded by the reviewer.'}`] : []),
    strongerAlternativeLine(a),
    `Picked without knowing its origin: ${quoted(d.blind_pick, false)} (${d.blind_pick_was_incumbent ? 'the existing strategy' : 'not the existing strategy'}), by ${d.blind_pick_by} on ${day(d.blind_pick_at)}. Going forward: ${d.proceeding.blocked ? 'not yet chosen' : `${quoted(d.proceeding.proposition, false)} (${d.proceeding.source === 'incumbent' ? 'the existing strategy' : 'an approved alternative'})`}. Decided by ${d.decided_by} on ${day(d.decided_at)}.`,
    `### What was missing`, a.missing.length ? a.missing.map((m) => `- ${m}`).join('\n') : '- Nothing recorded as missing.'];
  const markdown = [`# ${VERDICT_REPORT_TITLE}: ${a.brand}`, verdictPage(a), ...what, ...head, ...exec, ...todo, ...evid].join('\n\n');
  return { title: VERDICT_REPORT_TITLE, output_id: VERDICT_REPORT_OUTPUT, run_id: a.runId, run_version: a.version, markdown };
}
