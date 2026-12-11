// Deterministic assembly of the existing-strategy ("Incumbent") state from saved records.
// Pure: no model call, no database access, no rescoring. The uploaded document never reaches
// this file: only the confirmed record, public research rows, decisions and saved scores do.
import { comparatorsFromRun } from '../validate-run';
import { recoverSavedStage } from '../saved-stage-records';
import { buildIncumbentOutputs, buildVerdictReport, verdictPage, type Decision, type IncumbentRecord, type ItemWithLabel, type MarketDecision, type ReportInput } from './report';
import { buildGuardrails, creativeWarning, guardrailCheckResult, headroomSection, turnaroundSection } from './mode-sections';
import { BRAND_FIT_REVIEW_RESULTS, executionFixFirst, declaredEnactment, draftOverall, executionRating, handover, marketVerdict, strategyResult, EXECUTION_NOT_ASSESSED, type CheckFinding, type Enactment, type SearchLogEntry, type BrandFitReview, type StrategyResult, type Verdict } from './rules';

type Row = Record<string, unknown>;
export type IncumbentSource = { record: Row; items: Row[]; log: Row[]; ratings: Row[]; decisions: Row[]; names: Record<string, string>; stances?: Row[]; modeRows?: Row[] };
export const GLOBAL_MARKET = 'Global';
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const name = (s: IncumbentSource, id: unknown) => s.names[str(id)] ?? 'Name not recorded';
const sameTime = (a: unknown, b: unknown) => !!a && !!b && new Date(str(a)).getTime() === new Date(str(b)).getTime();
const latest = (rows: Row[], kind: string, confirmedAt?: unknown) => rows.filter((d) => d['kind'] === kind && (confirmedAt === undefined || sameTime((d['payload'] as Row | null)?.['selection_confirmed_at'], confirmedAt))).sort((a, b) => str(b['created_at']).localeCompare(str(a['created_at'])))[0] ?? null;

export function marketsOf(record: Row): string[] {
  const scope = record['scope'] as { kind?: string; markets?: string[] } | null;
  return scope?.kind === 'markets' && Array.isArray(scope.markets) && scope.markets.length ? scope.markets : [GLOBAL_MARKET];
}
function strongestOf(session: Row) {
  const comparators = comparatorsFromRun(session);
  if (!comparators.length) return { best: null as number | null, strongest: null as ReportInput['strongest'] };
  const top = [...comparators].sort((a, b) => b.composite - a.composite)[0]!;
  let s10 = session['stage_10_structured'] as Row | null;
  if ((!s10 || !Array.isArray(s10['scores'])) && typeof session['stage_10_output'] === 'string') s10 = recoverSavedStage('10', session['stage_10_output']) as Row | null;
  const scores = ((s10?.['scores'] as Row[] | undefined) ?? []).find((r) => r['smp'] === top.smp) ?? {};
  let s11 = session['stage_11_structured'] as Row | null;
  if ((!s11 || !Array.isArray(s11['blocks'])) && typeof session['stage_11_output'] === 'string') s11 = recoverSavedStage('11', session['stage_11_output']) as Row | null;
  const block = ((s11?.['blocks'] as Row[] | undefined) ?? []).find((b) => b['smp'] === top.smp);
  return { best: top.composite, strongest: { smp: top.smp, scores, composite: top.composite, pressure_test_verdict: block ? str(block['verdict']) : null } };
}

/** Everything the screens and outputs need, recomputed from saved records each time. */
export function assembleIncumbent(a: { source: IncumbentSource; session: Row; baseline: Row | null; version: number; brandId: string; producedAt: string; modeOutputs?: unknown; assessment?: { status: string; error: string | null } | null }) {
  const { source: s, session } = a, r = s.record;
  const statement = str(r['statement']);
  const enactment = (Array.isArray(r['enactment']) ? r['enactment'] : []) as { market: string; enactment: Enactment }[];
  const record: IncumbentRecord = {
    statement, structured: { proposition: null, territory: null, positioning_statement: null, ...((r['structured'] as object | null) ?? {}) } as IncumbentRecord['structured'],
    level: r['level'] as IncumbentRecord['level'], scope: r['scope'] as IncumbentRecord['scope'], citation: r['citation'] as IncumbentRecord['citation'],
    confirmed_by: name(s, r['confirmed_by']), confirmed_at: str(r['confirmed_at']), enactment,
  };
  const markets = marketsOf(r);
  const { best, strongest } = strongestOf(session);
  const alternatives = comparatorsFromRun(session).filter((c) => c.smp.trim() !== statement.trim()).map((c) => ({ smp: c.smp, field_name: c.field_name, composite: c.composite }));
  const baseline = a.baseline ?? {};
  // The Incumbent's own saved Stage 13 verdict applies only when it is the proposition that went through Stage 13.
  // Where the saved record is missing, the saved Stage 13 answer itself is read (no model call, nothing rescored).
  let s13 = session['stage_13_structured'] as Row | null;
  if (typeof s13?.['verdict'] !== 'string' && typeof session['stage_13_output'] === 'string' && session['stage_13_output']) s13 = recoverSavedStage('13', session['stage_13_output']) as Row | null;
  const stage13Final = str(session['selected_smp']).trim() === statement && typeof s13?.['verdict'] === 'string' ? { verdict: str(s13['verdict']), section5_mode: ((s13['section5'] as Row | null)?.['mode'] as string | undefined) ?? (s13['section5_mode'] as string | null) ?? null } : null;
  // The reviewer's brand-fit result belongs to one confirmed selection, like every other decision.
  const reviewed = (session['checkpoint_c_confirmed_at'] ? latest(s.decisions, 'brand_fit_review', session['checkpoint_c_confirmed_at']) : null)?.['payload'] as Row | undefined;
  const brandFitReview: BrandFitReview | null = reviewed && str(reviewed['result']) in BRAND_FIT_REVIEW_RESULTS ? { result: str(reviewed['result']) as BrandFitReview['result'], reason: str(reviewed['reason']), reviewed_by: name(s, reviewed['reviewed_by']), reviewed_at: str(reviewed['reviewed_at']) } : null;
  let strategy: StrategyResult | null = null, unresolved: string | null = null;
  try { strategy = strategyResult({ baseline, bestAlternativeComposite: best, stage13Final, brandFitReview }); }
  catch (e) { if (e instanceof Error && e.message.startsWith('INCUMBENT_VERDICT_RULE_UNRESOLVED')) unresolved = e.message; else throw e; }

  // What an item supports or contradicts is set by BG (adapter or reviewer), never by the pack: the latest recorded reading applies.
  const reading = (ref: string) => (s.stances ?? []).filter((x) => str(x['item_ref']) === ref).sort((x, y) => str(y['created_at']).localeCompare(str(x['created_at'])))[0];
  const items: ItemWithLabel[] = s.items.map((i) => { const rd = reading(str(i['ref'])); return rd ? { ...i, element: rd['element'], stance: rd['stance'], reading_set_by: rd['set_by'] } : i; }).map((i) => ({ reading_set_by: (i['reading_set_by'] as string | undefined) ?? (i['stance'] === 'not_assessed' ? null : 'reviewer'), id: str(i['ref']), market: str(i['market']), channel: str(i['channel']), published_on: str(i['published_on']), url: str(i['url']), retrieved_on: str(i['retrieved_on']), element: str(i['element']), stance: i['stance'] as ItemWithLabel['stance'], label: str(i['label']), claim: str(i['claim']) }));
  const log: SearchLogEntry[] = s.log.map((e) => ({ market: str(e['market']), channel: str(e['channel']), searched_on: str(e['searched_on']), query: str(e['query']), items_found: Number(e['items_found']), completed: e['completed'] === true, period_months: Number(e['period_months']) }));
  const executions = markets.map((market) => {
    const rated = s.ratings.filter((x) => str(x['market']).trim().toLowerCase() === market.trim().toLowerCase()).sort((x, y) => str(y['created_at']).localeCompare(str(x['created_at'])))[0];
    // Checks count only while they still refer to items that exist; a stale rating is re-requested rather than trusted.
    const ids = new Set(items.map((i) => i.id));
    const checks = Array.isArray(rated?.['checks']) && (rated!['checks'] as CheckFinding[]).every((c) => c.item_ids.every((id) => ids.has(id))) ? (rated!['checks'] as CheckFinding[]) : null;
    return executionRating({ market, log, items, checks, declared: declaredEnactment(market, enactment) });
  });
  const computed = strategy ? executions.map((e) => marketVerdict(strategy!, e)) : [];
  const overallDraft = computed.length ? draftOverall(computed.map((m) => ({ market: m.market, verdict: m.verdict }))) : null;

  // Decisions belong to one confirmed selection: after "Choose again" the earlier ones are history, not the current state.
  const confirmedAt = session['checkpoint_c_confirmed_at'] ?? null;
  const reveal = (confirmedAt ? latest(s.decisions, 'reveal', confirmedAt) : null)?.['payload'] as Row | undefined;
  const decided = (confirmedAt ? latest(s.decisions, 'verdict_decision', confirmedAt) : null)?.['payload'] as Row | undefined;
  const mode: ReportInput['mode'] = session['validate_brief'] ? 'validate' : ((session['exploration_brief'] as { mode?: string } | null)?.mode === 'turnaround' ? 'turnaround' : 'headroom');
  // The run's saved mode summary at or before this version (the newest first).
  const modeOutputs = a.modeOutputs ?? (s.modeRows ?? []).filter((m) => Number(m['run_version']) <= a.version)[0]?.['outputs'] ?? null;
  const headroom = mode === 'headroom' ? headroomSection(modeOutputs) : null, turnaround = mode === 'turnaround' ? turnaroundSection(modeOutputs) : null;
  // A creative continuation belongs to its own, later version: at the original version the report reads exactly as before.
  const continued = latest(s.decisions, 'creative_continuation')?.['payload'] as Row | undefined;
  const creative = continued && Number(continued['new_version'] ?? 0) <= a.version ? continued : undefined;
  const missing = [
    ...(a.baseline ? [] : ['Assessment of the existing strategy (strength, pressure tests and brand fit)']),
    ...(best === null ? ['A saved alternative to compare the existing strategy with'] : []),
    ...executions.filter((e) => !e.search_complete).map((e) => `A completed public search in ${e.market}`),
    ...executions.filter((e) => e.search_complete && e.rating === 'Insufficient evidence').map((e) => `Enough public items, or applied consistency checks, in ${e.market}`),
  ];
  const assessed = executions.filter((e) => e.rating !== 'Insufficient evidence').length;
  const confidence = !strategy || strategy.state === 'insufficient' ? 'Low. The assessment of the existing strategy is incomplete.'
    : assessed === executions.length ? 'Moderate. The strategy assessment is complete; in-market evidence is from public sources only.'
    : `Limited. The strategy assessment is complete; in-market evidence is incomplete in ${executions.length - assessed} of ${executions.length} markets.`;

  let verdict_page: string | null = null, report: ReturnType<typeof buildVerdictReport> | null = null, outputs: ReturnType<typeof buildIncumbentOutputs> | null = null;
  if (strategy && reveal && decided) {
    const dm = (Array.isArray(decided['markets']) ? decided['markets'] : []) as { market: string; computed: Verdict; decided: Verdict; reason?: string | null }[];
    // Once the reviewer has recorded the brand-fit result, the normal rule works the verdict out: where it now differs from
    // what was computed when the decision was recorded, the rule's verdict stands and the earlier decision is kept on the record.
    const afterReview = !!strategy.brand_fit_hold?.review;
    const marketDecisions: MarketDecision[] = computed.flatMap((c, i) => { const d = dm.find((x) => x.market === c.market); if (!d) return [];
      return afterReview && c.verdict !== d.computed ? [{ computed: c, execution: executions[i]!, decided: c.verdict, overridden: false, reason: null, earlier_decision: d.decided }] : [{ computed: c, execution: executions[i]!, decided: d.decided, overridden: d.decided !== d.computed, reason: d.reason?.trim() || null }]; });
    const changed = marketDecisions.some((m) => m.earlier_decision !== undefined);
    const redrafted = changed && marketDecisions.length ? draftOverall(marketDecisions.map((m) => ({ market: m.computed.market, verdict: m.decided }))) : null;
    const ov = (decided['overall'] ?? {}) as { position?: Decision['overall']['position']; drafted?: Decision['overall']['position']; reason?: string };
    const distinct = [...new Set(marketDecisions.map((m) => m.decided))];
    const governing: Verdict | null = distinct.length === 1 ? distinct[0]! : distinct.length ? null : EXECUTION_NOT_ASSESSED;
    const decision: Decision = {
      blind_pick: str(reveal['proposition']), blind_pick_at: str(reveal['selection_confirmed_at']), blind_pick_by: name(s, reveal['selected_by']), blind_pick_was_incumbent: reveal['was_incumbent'] === true,
      revealed_at: str(reveal['revealed_at']), revealed_by: name(s, reveal['revealed_by']), decided_by: name(s, decided['decided_by']), decided_at: str(decided['decided_at']),
      overall: redrafted ? { position: redrafted.position, drafted: redrafted.position, amended: false, reasons: redrafted.reasons, exceptions: marketDecisions.filter((m) => m.decided === 'Replace' || m.decided === 'Insufficient evidence').map((m) => ({ market: m.computed.market, treatment: m.decided })) }
      : { position: ov.position ?? overallDraft!.position, drafted: ov.drafted ?? overallDraft!.position, amended: !!ov.position && ov.position !== ov.drafted, reasons: ov.reason?.trim() ? [ov.reason.trim()] : overallDraft!.reasons, exceptions: marketDecisions.filter((m) => m.decided === 'Replace' || m.decided === 'Insufficient evidence').map((m) => ({ market: m.computed.market, treatment: m.decided })) },
      governing_verdict: governing, proceeding: (decided['proceeding'] as Decision['proceeding'] | undefined) ?? handover({ verdict: governing, incumbent: statement }),
      stronger_alternative_decision: (decided['stronger_alternative_decision'] as string | null | undefined) ?? null,
    };
    if (marketDecisions.length === computed.length) {
      // The verdict report belongs to the original analysis version and never changes when creative follows under a later one.
      const input: ReportInput = { runId: str(session['id']), version: continued ? Math.min(a.version, Number(continued['original_version'] ?? a.version)) : a.version, brand: str(session['brand_name']), brandId: a.brandId, mode, producedAt: a.producedAt, record, strategy, baseline, strongest, markets: marketDecisions, decision, items, confidence, missing, headroom, turnaround, modeSummaryPending: mode !== 'validate' && !headroom && !turnaround,
        creative: creative ? { version: Number(creative['new_version'] ?? a.version), original_version: Number(creative['original_version'] ?? a.version) } : null };
      report = buildVerdictReport(input); outputs = buildIncumbentOutputs(input); verdict_page = verdictPage(input);
    }
  }
  // The card shown among the Stage 12 options: full wording and the same saved scores as any other card, nothing that names its origin.
  const b10 = a.baseline?.['10'] as Row | undefined, sc = (k: string) => { const v = (b10?.[k] as { score?: unknown } | undefined)?.score; return typeof v === 'number' ? v : undefined; };
  const card = { smpLine: statement, scores: { fame: sc('fame'), truthStrength: sc('truth_strength'), competitiveImpossibility: sc('competitive_impossibility'), brandPermission: sc('brand_permission'), cleanAir: sc('clean_air'), commercialPrecedent: sc('commercial_precedent'), weightedComposite: typeof b10?.['composite'] === 'number' ? (b10['composite'] as number) : undefined }, stage11Verdict: typeof (a.baseline?.['11'] as Row | undefined)?.['verdict'] === 'string' ? str((a.baseline!['11'] as Row)['verdict']) : undefined };
  // Guardrails for a creative continuation: the saved conditions, risks and fix-first items, as mandatory constraints.
  const proceeding = (decided?.['proceeding'] ?? null) as { blocked?: boolean; proposition?: string; creative_direction?: string; verdict?: string } | null;
  const guardrails = proceeding && !proceeding.blocked && proceeding.proposition ? buildGuardrails({ mode, headroom, turnaround,
    executionFixFirst: executionFixFirst(((decided?.['markets'] ?? []) as { market: string; decided: Verdict }[]).map((m) => ({ market: m.market, verdict: m.decided }))),
    creativeDirection: str(proceeding.creative_direction), proposition: proceeding.proposition, verdict: str(proceeding.verdict) }) : null;
  return {
    guardrail_check: continued && typeof session['stage_15_output'] === 'string' && session['stage_15_output'] ? guardrailCheckResult(session['stage_15_output'] as string) : null,
    mode, guardrails, creative_warning: creativeWarning(turnaround), mode_summary_saved: mode === 'validate' || !!headroom || !!turnaround, assessment: a.assessment ?? null, references: (r['source_references'] ?? []) as unknown[],
    alternatives, card, record, markets, items, log, strategy, unresolved, executions, computed, overallDraft, strongest, best_alternative_composite: best, missing, confidence,
    brand_fit_saved: !!a.baseline?.['13'], held: strategy?.held === true, brand_fit_hold: strategy?.brand_fit_hold ?? null, reveal: reveal ?? null, decision: decided ?? null, creative_continuation: continued ?? null, report, outputs, verdict_page,
  };
}
export type IncumbentState = ReturnType<typeof assembleIncumbent>;
