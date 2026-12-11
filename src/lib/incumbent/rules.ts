// Existing strategy as a contender ("Incumbent"): pure rules only.
// The Incumbent's scores come from the existing current-position records
// (Stage 10/11/13) under the unchanged rubric; nothing here rescored anything.
import { COMPOSITE_GAP_POINTS, validateVerdict, type Reason } from '../validate-mode';
import { Stage10CurrentPositionSchema, Stage11CurrentPositionSchema, Stage13CurrentPositionSchema } from '../structured-output';

// ── Named constants (every threshold lives here) ───────────────────────────
export const INCUMBENT_LEVELS = ['Brand positioning', 'Brand platform'] as const;
export const REFUSED_LEVELS = ['Campaign line', 'Tagline'] as const;
export const ENACTMENT_VALUES = ['Fully used', 'Partly used', 'Not used', 'Unknown'] as const;
export const REQUIRED_CHANNELS = ['campaigns', 'website', 'social', 'press'] as const;
export const SEARCH_PERIOD_MONTHS = 24;
export const MIN_ITEMS_PER_MARKET = 6;
export const MIN_CHANNELS_PER_MARKET = 3;
export const MIN_SPREAD_MONTHS = 12;
/** Below this share of items supporting the Incumbent, failed checks read as Weak rather than Inconsistent. */
export const WEAK_SUPPORT_SHARE = 0.5;
/** Validate's existing material margin on the Stage 10 /90 scale: the one named threshold for both. */
export const MATERIAL_MARGIN_POINTS = COMPOSITE_GAP_POINTS;
export const STRONGER_ALTERNATIVE_FLAG = 'Stronger alternative available';
export const CARD_DISPLAY_RULE = 'expandable full text on every card';
export const INCUMBENT_LABEL = 'client_supplied';

export type IncumbentLevel = (typeof INCUMBENT_LEVELS)[number];
export type Enactment = (typeof ENACTMENT_VALUES)[number];
export type Channel = (typeof REQUIRED_CHANNELS)[number];
export type Scope = { kind: 'global' } | { kind: 'markets'; markets: string[] };

// ── Level and scope ────────────────────────────────────────────────────────
export function requireIncumbentLevel(level: unknown): IncumbentLevel {
  if ((INCUMBENT_LEVELS as readonly unknown[]).includes(level)) return level as IncumbentLevel;
  if ((REFUSED_LEVELS as readonly unknown[]).includes(level)) throw new Error('INCUMBENT_LEVEL_REFUSED: a campaign line or tagline cannot be tested as the existing strategy');
  throw new Error('INCUMBENT_LEVEL_REQUIRED: choose Brand positioning or Brand platform');
}
export function requireScope(scope: unknown): Scope {
  const s = scope as { kind?: unknown; markets?: unknown } | null;
  if (s?.kind === 'global') return { kind: 'global' };
  if (s?.kind === 'markets' && Array.isArray(s.markets)) {
    const markets = [...new Set(s.markets.map((m) => String(m).trim()).filter(Boolean))];
    if (markets.length) return { kind: 'markets', markets };
  }
  throw new Error('INCUMBENT_SCOPE_REQUIRED: choose Global, or list the markets');
}
/** A global statement is not evidence of local enactment: only a declaration made for that market counts. */
export function declaredEnactment(market: string, declarations: { market: string; enactment: Enactment }[]): Enactment {
  return declarations.find((d) => d.market.trim().toLowerCase() === market.trim().toLowerCase())?.enactment ?? 'Unknown';
}

// ── Execution rating (per market) ──────────────────────────────────────────
export type MarketItem = { id: string; market: string; channel: string; published_on: string; url: string; retrieved_on: string; element: string; stance: 'supports' | 'contradicts' | 'not_assessed' };
export type SearchLogEntry = { market: string; channel: string; searched_on: string; query: string; items_found: number; completed: boolean; period_months: number };
export type CheckFinding = { check: string; result: 'pass' | 'fail' | 'not_assessable'; finding: string; item_ids: string[] };
export type ExecutionRating = 'Strong' | 'Inconsistent' | 'Weak' | 'Not visible in market' | 'Insufficient evidence';
const sameMarket = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function searchComplete(market: string, log: SearchLogEntry[]): boolean {
  return REQUIRED_CHANNELS.every((ch) => log.some((e) => sameMarket(e.market, market) && e.channel === ch && e.completed && e.period_months >= SEARCH_PERIOD_MONTHS));
}
/** An item counts towards the rating only when it was published within the search period before it was retrieved. Older items are kept on file, never counted. */
export function inSearchWindow(i: { published_on: string; retrieved_on: string }): boolean {
  const r = new Date(i.retrieved_on), p = new Date(i.published_on);
  if (!Number.isFinite(r.getTime()) || !Number.isFinite(p.getTime())) return false;
  const start = new Date(r); start.setUTCMonth(start.getUTCMonth() - SEARCH_PERIOD_MONTHS);
  return p.getTime() >= start.getTime() && p.getTime() <= r.getTime();
}
export function itemSpread(items: MarketItem[]) {
  const times = items.map((i) => new Date(i.published_on).getTime()).filter(Number.isFinite);
  const months = times.length ? (Math.max(...times) - Math.min(...times)) / (1000 * 60 * 60 * 24 * 30.4375) : 0;
  return { items: items.length, channels: new Set(items.map((i) => i.channel)).size, months: Math.round(months * 10) / 10 };
}
const COMPATIBLE: Record<Enactment, ExecutionRating[] | null> = { 'Fully used': ['Strong'], 'Partly used': ['Inconsistent', 'Weak'], 'Not used': ['Not visible in market'], Unknown: null };

export function executionRating(a: { market: string; log: SearchLogEntry[]; items: MarketItem[]; checks: CheckFinding[] | null; declared: Enactment }) {
  const onFile = a.items.filter((i) => sameMarket(i.market, a.market));
  const items = onFile.filter(inSearchWindow), outside = onFile.length - items.length;
  const log = a.log.filter((e) => sameMarket(e.market, a.market));
  const complete = searchComplete(a.market, log);
  const spread = itemSpread(items);
  const meetsSpread = spread.items >= MIN_ITEMS_PER_MARKET && spread.channels >= MIN_CHANNELS_PER_MARKET && spread.months >= MIN_SPREAD_MONTHS;
  const assessed = (a.checks ?? []).filter((c) => c.result !== 'not_assessable');
  const failed = assessed.filter((c) => c.result === 'fail');
  let rating: ExecutionRating; let basis: string;
  if (!items.length) {
    // Never "Not visible in market" on an incomplete search.
    rating = complete ? 'Not visible in market' : 'Insufficient evidence';
    basis = complete ? 'Search completed across every required channel and the full period; no items found.' : 'No items found, but the search was not completed across every required channel and the full period.';
    if (outside) basis += ` ${outside} older item${outside === 1 ? ' is' : 's are'} on file from before the ${SEARCH_PERIOD_MONTHS}-month period and not counted.`;
  } else if (!meetsSpread) { rating = 'Insufficient evidence'; basis = `Items found are below the minimum spread (${MIN_ITEMS_PER_MARKET} items, ${MIN_CHANNELS_PER_MARKET} channels, ${MIN_SPREAD_MONTHS} months).${outside ? ` ${outside} older item${outside === 1 ? ' is' : 's are'} on file from before the ${SEARCH_PERIOD_MONTHS}-month period and not counted.` : ''}`; }
  else if (!complete) { rating = 'Insufficient evidence'; basis = 'The search was not completed across every required channel and the full period.'; }
  else if (items.some((i) => i.stance === 'not_assessed')) { rating = 'Insufficient evidence'; basis = 'Some items have not yet been read against the confirmed strategy.'; }
  else if (!assessed.length) { rating = 'Insufficient evidence'; basis = 'The consistency checks have not been applied to the items.'; }
  else if (!failed.length) { rating = 'Strong'; basis = 'Every applicable consistency check passes across the observed channels.'; }
  else {
    const share = items.filter((i) => i.stance === 'supports').length / items.length;
    rating = share >= WEAK_SUPPORT_SHARE ? 'Inconsistent' : 'Weak';
    basis = rating === 'Inconsistent' ? 'The strategy appears, but expression varies materially.' : 'Expression is limited or fragmented, with material departures.';
  }
  const ok = COMPATIBLE[a.declared];
  const disagrees = !!ok && rating !== 'Insufficient evidence' && !ok.includes(rating);
  return {
    market: a.market, rating, basis, search_complete: complete, spread, outside_window: outside, counted_item_ids: items.map((i) => i.id), declared_enactment: a.declared, declared_disagrees_with_evidence: disagrees,
    drift_findings: failed.map((c) => ({ check: c.check, finding: c.finding, item_ids: c.item_ids })),
    not_assessable_checks: (a.checks ?? []).filter((c) => c.result === 'not_assessable').map((c) => c.check),
    search_log_summary: REQUIRED_CHANNELS.map((ch) => { const e = log.filter((x) => x.channel === ch); return { channel: ch, searched: e.length > 0, completed: e.some((x) => x.completed), last_searched_on: e.map((x) => x.searched_on).sort().at(-1) ?? null, items_found: e.reduce((n, x) => n + x.items_found, 0) }; }),
  };
}
export type ExecutionResult = ReturnType<typeof executionRating>;

// ── Strategy result (run-level, from saved current-position records) ───────
export const ADDED_REASON_CODES = ['STAGE11_ELIMINATED', 'STAGE11_REWRITE_REQUIRED', 'STAGE13_BRAND_FIT_FAILED', 'STAGE13_ADJUSTMENTS_BEYOND_GUARDRAILS'] as const;
export type StrategyState = 'insufficient' | 'fail' | 'refresh' | 'pass';
/** Every result Stage 13 can return. Each one still produces a report. */
export const STAGE13_OUTCOMES = ['CONFIRMED — PROCEED', 'CONFIRMED WITH ADJUSTMENTS — PROCEED', 'HUMAN REVIEW REQUIRED', 'RETURN TO STAGE 12 — RESELECT SMP'] as const;
export const STAGE13_HUMAN_REVIEW = 'HUMAN REVIEW REQUIRED' as const;
/** Shown on the verdict line while Stage 13 on the existing strategy awaits the reviewer's brand-fit result. */
export const HELD_VERDICT = 'Held: human review required' as const;
/** The brand-fit results a reviewer can record on a held verdict, and the Stage 13 result each one stands for in the normal rule. */
export const BRAND_FIT_REVIEW_RESULTS = { 'Brand fit confirmed': 'CONFIRMED — PROCEED', 'Brand fit confirmed with adjustments': 'CONFIRMED WITH ADJUSTMENTS — PROCEED', 'Brand fit failed': 'RETURN TO STAGE 12 — RESELECT SMP' } as const;
export type BrandFitResult = keyof typeof BRAND_FIT_REVIEW_RESULTS;
export type BrandFitReview = { result: BrandFitResult; reason: string; reviewed_by?: string | null; reviewed_at?: string | null };
export type BrandFitHold = { stage13_verdict: typeof STAGE13_HUMAN_REVIEW; review: BrandFitReview | null };
export type StrategyInput = {
  baseline: Record<string, unknown>; bestAlternativeComposite: number | null;
  /** Saved Stage 13 verdict on the Incumbent, when it has been through Stage 13 itself. */
  stage13Final?: { verdict: string; section5_mode?: string | null } | null;
  /** The reviewer's recorded brand-fit result, read only when Stage 13 returned "human review required". */
  brandFitReview?: BrandFitReview | null;
};
export function strategyResult(input: StrategyInput): { state: StrategyState; reasons: Reason[]; composite: number | null; stronger_alternative: null | { flag: typeof STRONGER_ALTERNATIVE_FLAG; margin: number; threshold: number }; held: boolean; brand_fit_hold: BrandFitHold | null } {
  // Stage 13 "human review required" never stops the verdict: it is held until the reviewer records the brand-fit result,
  // and that result then goes through the same rule as any other Stage 13 result. Nothing is guessed in between.
  const review = input.brandFitReview && input.brandFitReview.result in BRAND_FIT_REVIEW_RESULTS && input.brandFitReview.reason?.trim() ? input.brandFitReview : null;
  const hold: BrandFitHold | null = input.stage13Final?.verdict === STAGE13_HUMAN_REVIEW ? { stage13_verdict: STAGE13_HUMAN_REVIEW, review } : null;
  const held = !!hold && !hold.review;
  const stage13 = !hold ? input.stage13Final ?? null : hold.review ? { verdict: BRAND_FIT_REVIEW_RESULTS[hold.review.result] as string, section5_mode: input.stage13Final?.section5_mode ?? null, recorded_by_reviewer: true } : null;
  // One logic: Validate's existing rule decides. Below a minimum standard with no fatal crack is Refresh;
  // a fatal crack is Replace. The only additions are the listed Stage 11/13 outcomes Validate does not read.
  let existing: ReturnType<typeof validateVerdict> | null = null;
  try { existing = validateVerdict({ sourceKind: 'client', baseline: input.baseline, bestAlternativeComposite: input.bestAlternativeComposite }); }
  catch (e) { if (!(e instanceof Error) || !e.message.startsWith('VALIDATE_VERDICT_RULE_UNRESOLVED')) throw e; }
  if (existing?.verdict === 'INSUFFICIENT EVIDENCE') return { state: 'insufficient', reasons: existing.reasons, composite: null, stronger_alternative: null, held, brand_fit_hold: hold };
  const s10 = Stage10CurrentPositionSchema.parse(input.baseline['10']);
  const s11 = Stage11CurrentPositionSchema.parse(input.baseline['11']);
  const gap = input.bestAlternativeComposite === null ? null : Math.round((input.bestAlternativeComposite - s10.composite) * 10) / 10;
  const stronger = gap !== null && gap >= MATERIAL_MARGIN_POINTS ? { flag: STRONGER_ALTERNATIVE_FLAG, margin: gap, threshold: MATERIAL_MARGIN_POINTS } as const : null;
  const done = (state: StrategyState, reasons: Reason[]) => ({ state, reasons, composite: s10.composite, stronger_alternative: stronger, held, brand_fit_hold: hold });
  // Replace: a fatal crack, or brand fit failed on the Incumbent's own saved Stage 13.
  const fail: Reason[] = existing?.verdict === 'REPLACE' ? [...existing.reasons] : [];
  const fatal = (['T1', 'T2', 'T3', 'T4'] as const).filter((k) => s11.tests[k].result === 'CRACKS');
  if (fatal.length && !fail.some((r) => r.code === 'FATAL_T1_T4_CRACK')) fail.push({ code: 'FATAL_T1_T4_CRACK', evidence: fatal.map((k) => ({ test: k, ...s11.tests[k] })) });
  // An elimination that rests only on the Stage 10 minimum standard is not a fatal crack.
  if (s11.verdict === 'ELIMINATED' && s11.fatal.some((f) => f !== 'STAGE10-FLOOR')) fail.push({ code: 'STAGE11_ELIMINATED', evidence: { verdict: s11.verdict, fatal: s11.fatal } });
  if (stage13?.verdict === 'RETURN TO STAGE 12 — RESELECT SMP') fail.push({ code: 'STAGE13_BRAND_FIT_FAILED', evidence: stage13 });
  if (fail.length) return done('fail', fail);
  // Refresh: Validate's reason codes, plus the listed additions.
  const refresh: Reason[] = existing?.verdict === 'REFRESH' ? [...existing.reasons] : [];
  if (s11.verdict === 'REWRITTEN') refresh.push({ code: 'STAGE11_REWRITE_REQUIRED', evidence: { verdict: s11.verdict, rewrite: s11.rewrite } });
  if (stage13?.verdict === 'CONFIRMED WITH ADJUSTMENTS — PROCEED' && stage13.section5_mode === 'OPERATIONAL_REQUIREMENTS') refresh.push({ code: 'STAGE13_ADJUSTMENTS_BEYOND_GUARDRAILS', evidence: stage13 });
  if (refresh.length) return done('refresh', refresh);
  if (existing?.verdict === 'KEEP') return done('pass', existing.reasons);
  // Never guess a case Validate's rule does not cover.
  throw new Error(`INCUMBENT_VERDICT_RULE_UNRESOLVED: ${JSON.stringify({ stage11: s11.verdict, gap })}`);
}
/** Brand fit (Validate's existing stage13_current_position check) must be saved on the Incumbent before the verdict decision. */
export function requireBrandFitBeforeDecision(baseline: Record<string, unknown>) {
  if (!Stage13CurrentPositionSchema.safeParse(baseline['13']).success) throw new Error('INCUMBENT_BRAND_FIT_REQUIRED_BEFORE_DECISION: the brand-fit check on the existing strategy has not been saved');
}
export type StrategyResult = ReturnType<typeof strategyResult>;

// ── Verdict (per market) ───────────────────────────────────────────────────
export const EXECUTION_NOT_ASSESSED = 'Keep or Re-enact: execution not assessed' as const;
export type Verdict = 'Insufficient evidence' | 'Replace' | 'Refresh' | 'Keep' | 'Re-enact' | 'Reactivate' | typeof EXECUTION_NOT_ASSESSED;
export const VERDICTS: Verdict[] = ['Insufficient evidence', 'Replace', 'Refresh', 'Keep', 'Re-enact', 'Reactivate', EXECUTION_NOT_ASSESSED];
const EXEC_TO_VERDICT: Record<ExecutionRating, Verdict> = { Strong: 'Keep', Inconsistent: 'Re-enact', Weak: 'Re-enact', 'Not visible in market': 'Reactivate', 'Insufficient evidence': EXECUTION_NOT_ASSESSED };

export function marketVerdict(strategy: StrategyResult, execution: ExecutionResult) {
  const primary: Verdict = strategy.state === 'insufficient' ? 'Insufficient evidence' : strategy.state === 'fail' ? 'Replace' : strategy.state === 'refresh' ? 'Refresh' : EXEC_TO_VERDICT[execution.rating];
  const r = execution.rating;
  const secondary = r === 'Insufficient evidence' ? 'execution not assessed' : `execution ${strategy.state === 'pass' || r === 'Strong' ? '' : 'also '}${r}`;
  const reasons: Reason[] = [...strategy.reasons, { code: `EXECUTION_${r.toUpperCase().replace(/[^A-Z]+/g, '_')}`, evidence: { basis: execution.basis, spread: execution.spread, search_complete: execution.search_complete, drift_findings: execution.drift_findings } }];
  return { market: execution.market, verdict: primary, secondary_note: secondary, label: primary === EXECUTION_NOT_ASSESSED ? primary : `${primary}; ${secondary}`, reasons, execution_rating: r, stronger_alternative: strategy.stronger_alternative, declared_disagrees_with_evidence: execution.declared_disagrees_with_evidence };
}
export type MarketVerdict = ReturnType<typeof marketVerdict>;

/** The reviewer confirms the computed verdict or overrides it with a reason. Nothing sets Replace automatically. */
export function decideMarket(computed: MarketVerdict, decision: { confirm: true } | { override: Verdict; reason: string }) {
  if ('confirm' in decision) return { market: computed.market, computed: computed.verdict, decided: computed.verdict, overridden: false, reason: null as string | null };
  if (!VERDICTS.includes(decision.override)) throw new Error('INCUMBENT_VERDICT_UNKNOWN');
  if (!decision.reason?.trim()) throw new Error('INCUMBENT_OVERRIDE_REASON_REQUIRED');
  return { market: computed.market, computed: computed.verdict, decided: decision.override, overridden: decision.override !== computed.verdict, reason: decision.reason.trim() };
}

// ── Overall position (multi-market): never averaged, never voted ───────────
export type OverallPosition = 'Viable everywhere' | 'Viable with market exceptions' | 'Not viable' | 'Not determined';
export function draftOverall(markets: { market: string; verdict: Verdict }[]) {
  if (!markets.length) throw new Error('INCUMBENT_NO_MARKETS');
  const off = markets.filter((m) => m.verdict === 'Replace' || m.verdict === 'Insufficient evidence');
  const replace = markets.filter((m) => m.verdict === 'Replace');
  const position: OverallPosition = !off.length ? 'Viable everywhere' : replace.length === markets.length ? 'Not viable' : off.length === markets.length ? 'Not determined' : 'Viable with market exceptions';
  const reasons = position === 'Viable everywhere' ? ['No market returned Replace or Insufficient evidence.'] : position === 'Not viable' ? ['Every market returned Replace.'] : position === 'Not determined' ? ['No market has a verdict the evidence can defend.'] : [`${markets.length - off.length} of ${markets.length} markets hold; the exceptions are listed with their treatment.`];
  return { position, status: 'draft — needs reviewer approval' as const, approved: false, markets: markets.map((m) => ({ ...m })), exceptions: position === 'Viable with market exceptions' ? off.map((m) => ({ market: m.market, treatment: m.verdict })) : [], reasons };
}

// ── Turnaround: link to demand ─────────────────────────────────────────────
export const NON_BRAND_CAUSES = ['price', 'product', 'distribution'] as const;
export function demandLink(verdict: Verdict, demandState: string) {
  const strategyHolds = verdict === 'Keep' || verdict === 'Re-enact' || verdict === EXECUTION_NOT_ASSESSED;
  if (strategyHolds && demandState === 'liked, not bought') return { points_to: 'non-brand causes first' as const, causes: [...NON_BRAND_CAUSES], statement: `The strategy holds (${verdict}) and the brand is liked but not bought: look first at non-brand causes (price, product, distribution).` };
  return { points_to: null, causes: [] as string[], statement: `Verdict ${verdict}; demand state ${demandState}.` };
}
export const FIX_FIRST_TYPES = ['brand problem', 'execution', 'commercial problem', 'evidence problem', 'mixed'] as const;
/** fix_first type "execution": the strategy is right; enactment is wrong. */
export function executionFixFirst(markets: { market: string; verdict: Verdict }[]) {
  return markets.filter((m) => m.verdict === 'Re-enact' || m.verdict === 'Reactivate').map((m) => ({ type: 'execution' as const, market: m.market, priority: 'fix first', fix: m.verdict === 'Reactivate' ? 'Put the existing strategy to use in market.' : 'Bring how the existing strategy is expressed back in line with what it says.' }));
}

// ── Which proposition goes to brand fit ────────────────────────────────────
export const CREATIVE_DIRECTION: Partial<Record<Verdict, string>> = { Keep: 'Express the existing strategy', 'Re-enact': 'Improve how the existing strategy is expressed', Reactivate: 'Activate the existing strategy', Refresh: 'Express the refreshed strategy', Replace: 'Express the replacement' };
export type Handover = { blocked: true; reason: string } | { blocked: false; source: 'incumbent' | 'bg_proposition'; proposition: string; field_name?: string | null; verdict: Verdict | 'Markets differ'; creative_direction: string; choice_reason: string | null };
/** One verdict governs the handover only when every market has the same decided verdict; otherwise the reviewer chooses. */
export function governingVerdict(decided: Verdict[]): Verdict | null { const u = [...new Set(decided)]; return u.length === 1 ? u[0]! : null; }
/** Which proposition goes to brand fit (Stage 13). The blind pick plays no part: it is kept only as a recorded finding. */
export function handover(a: { verdict: Verdict | null; incumbent: string; approvedBgProposition?: string | null; approvedBgFieldName?: string | null; explicitChoice?: { source: 'incumbent' | 'bg_proposition'; proposition: string; reason: string; direction: string } | null }): Handover {
  if (a.verdict === null || a.verdict === 'Insufficient evidence' || a.verdict === EXECUTION_NOT_ASSESSED) {
    const c = a.explicitChoice;
    if (!c || !c.reason.trim() || !c.proposition.trim()) return { blocked: true, reason: a.verdict === null ? 'The markets have different verdicts, so the reviewer must choose which proposition proceeds, with a reason.' : 'The reviewer must choose which proposition proceeds, with a reason.' };
    return { blocked: false, source: c.source, proposition: c.source === 'incumbent' ? a.incumbent : c.proposition, field_name: c.source === 'incumbent' ? null : a.approvedBgFieldName ?? null, verdict: a.verdict ?? 'Markets differ', creative_direction: c.direction.trim() || 'As chosen', choice_reason: c.reason.trim() };
  }
  if (a.verdict === 'Replace') {
    // The highest-scoring BG proposition never proceeds by default.
    if (!a.approvedBgProposition?.trim()) return { blocked: true, reason: 'The reviewer must approve which BG proposition replaces the existing strategy.' };
    return { blocked: false, source: 'bg_proposition', proposition: a.approvedBgProposition, field_name: a.approvedBgFieldName ?? null, verdict: a.verdict, creative_direction: CREATIVE_DIRECTION.Replace!, choice_reason: null };
  }
  return { blocked: false, source: 'incumbent', proposition: a.incumbent, verdict: a.verdict, creative_direction: CREATIVE_DIRECTION[a.verdict]!, choice_reason: null };
}
/** Stage 13 runs on the proposition the recorded verdict decision set, never on the blind pick. */
export function stage13Proposition(a: { hasIncumbent: boolean; selectedSmp: string; selectionConfirmedAt: string | null; decision: { selection_confirmed_at?: string | null; proceeding?: { blocked?: boolean; proposition?: string } } | null }): string {
  if (!a.hasIncumbent) return a.selectedSmp;
  const d = a.decision;
  const same = !!d?.selection_confirmed_at && !!a.selectionConfirmedAt && new Date(d.selection_confirmed_at).getTime() === new Date(a.selectionConfirmedAt).getTime();
  if (!d || !same) throw new Error('INCUMBENT_VERDICT_DECISION_REQUIRED: record the verdict decision before Stage 13.');
  if (d.proceeding?.blocked || !d.proceeding?.proposition?.trim()) throw new Error('INCUMBENT_PROPOSITION_NOT_CHOSEN: choose which proposition goes forward, with a reason, before Stage 13.');
  if (d.proceeding.proposition.trim() !== a.selectedSmp.trim()) throw new Error('INCUMBENT_HANDOVER_MISMATCH: Stage 13 must run on the proposition the verdict decision set.');
  return d.proceeding.proposition.trim();
}

// ── Blind selection: format only ───────────────────────────────────────────
export type BlindCard = { card_id: string; text: string; display_rule: typeof CARD_DISPLAY_RULE };
function seeded(seed: string) { let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6d2b79f5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Adds the Incumbent among the candidate cards with its full wording, in a stable shuffled order. The key stays server-side until the reveal. */
export function buildBlindCards(candidates: string[], incumbent: string, seed: string) {
  const all = [...candidates.map((text) => ({ text, incumbent: false })), { text: incumbent, incumbent: true }];
  const rnd = seeded(seed);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
  const cards: BlindCard[] = all.map((c, i) => ({ card_id: `card-${i + 1}`, text: c.text, display_rule: CARD_DISPLAY_RULE }));
  const incumbentCardId = cards[all.findIndex((c) => c.incumbent)]!.card_id;
  const cardText = cards.find((c) => c.card_id === incumbentCardId)!.text;
  return { cards, key: { incumbent_card_id: incumbentCardId }, side_by_side: { extraction: incumbent, card: cardText, identical: cardText === incumbent } };
}

// ── Decision order: blind pick → reveal → verdict decision ─────────────────
export type DecisionState = { blind_pick_saved_at: string | null; revealed_at: string | null; decided_at: string | null };
export function requireReveal(s: DecisionState) { if (!s.blind_pick_saved_at) throw new Error('INCUMBENT_REVEAL_BEFORE_SELECTION: the blind selection must be saved first'); }
export function requireVerdictDecision(s: DecisionState) { requireReveal(s); if (!s.revealed_at) throw new Error('INCUMBENT_DECISION_BEFORE_REVEAL: the reveal must be recorded first'); }
export function pickDiffers(blindPick: string, proceeding: string) { return blindPick.trim() !== proceeding.trim(); }

// ── Retention ──────────────────────────────────────────────────────────────
export const RETENTION = {
  deleted_at_lock: ['uploaded document', 'extracted text', 'extraction candidates and page references', 'claims derived from the document', 'caches', 'embeddings', 'temp files'],
  kept: ['confirmed statement', 'structured representation', 'citation (title, owner, date, file hash)', 'level', 'scope', 'enactment declaration', 'who confirmed it and when'],
  kept_as_bg_evidence: ['public in-market research claims', 'scores', 'decisions', 'search logs', 'source references'],
} as const;
export const KEPT_FIELDS = ['statement', 'structured', 'citation', 'level', 'scope', 'enactment', 'confirmed_by', 'confirmed_at'] as const;
/** Anything longer than this many consecutive words shared with the document, outside the confirmed statement, is a leak. */
export const LEAK_WORD_RUN = 8;
export function documentLeaks(output: unknown, documentText: string, confirmedStatement: string): string[] {
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const hay = ` ${words(JSON.stringify(output).split(confirmedStatement).join(' ')).join(' ')} `;
  const stmt = ` ${words(confirmedStatement).join(' ')} `;
  const doc = words(documentText); const hits: string[] = [];
  for (let i = 0; i + LEAK_WORD_RUN <= doc.length; i++) { const run = ` ${doc.slice(i, i + LEAK_WORD_RUN).join(' ')} `; if (!stmt.includes(run) && hay.includes(run)) hits.push(run.trim()); }
  return [...new Set(hits)];
}
