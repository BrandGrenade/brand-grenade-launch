import { describe, it, expect } from 'vitest';
import * as R from './rules';
import { buildIncumbentOutputs, buildVerdictReport, internalTerms, verdictPage, INCUMBENT_OUTPUTS, type ReportInput } from './report';
import { STAGE_10_WEIGHTED_MAX } from '../stage12-filter';
import { COMPOSITE_GAP_POINTS, validateVerdict } from '../validate-mode';
import { STAGE_15_SYSTEM_PROMPT } from '../stage15-prompt';
import { PUBLIC_ITEM_CHECKS, buildAdapterMessage } from './stage15-adapter';

const dim = { score: 7, justification: 'Saved evidence' };
const base = { status: 'scored', line: 'We make the everyday feel earned.', evidence_label: 'Client-supplied', source: 'Client', source_date: '2026-10-30', is_current: true, excluded_from_selection: true };
const make = () => structuredClone({ bestAlternativeComposite: 68 as number | null, baseline: {
  '10': { ...base, smp: base.line, field_name: 'Current', fame: dim, truth_strength: dim, competitive_impossibility: { ...dim, competitor: 'Rival', competitor_claim: 'Claim' }, brand_permission: { ...dim, evidence: 'Evidence' }, clean_air: { ...dim, occupier: 'Rival', occupying_claim: 'Claim' }, commercial_precedent: { ...dim, precedents: [] }, composite: 63, code_verdict: 'PASS', code_verdict_reason: '', deltas: [] },
  '11': { ...base, smp: base.line, field_name: 'Current', iconic_tier: false, tests: { T1: { result: 'HOLDS', rationale: 'E' }, T2: { result: 'HOLDS', rationale: 'E' }, T3: { result: 'HOLDS', rationale: 'E' }, T4: { result: 'HOLDS', rationale: 'E' }, T5: { result: 'HOLDS', rationale: 'E', counter_line: 'Rival', classification: 'UNCERTAIN' }, T6: { result: 'HOLDS', rationale: 'E' }, T7: { result: 'HOLDS', rationale: 'E', misreading: 'None', guard_rail: 'Proof' }, T8: { result: 'N/A', rationale: null } }, verdict: 'VALIDATED', fatal: [] as string[], flags: [], exposure_note: null, strategic_note: null, rewrite: null, iconic_final: 'N/A' },
  '13': { ...base, credibility: { product_truth_alignment: dim, audience_permission: dim, tonal_compatibility: dim, behavioural_capacity: dim, cultural_authority: dim, historical_consistency: dim }, most_vulnerable: 'historical_consistency' },
} });
const CH = ['campaigns', 'website', 'social', 'press'];
const log = (market = 'UK', completed = true): R.SearchLogEntry[] => CH.map((channel) => ({ market, channel, searched_on: '2026-12-01', query: `brand ${channel}`, items_found: 2, completed, period_months: 24 }));
const items = (n: number, market = 'UK', contradicts = 0): R.MarketItem[] => Array.from({ length: n }, (_, i) => ({ id: `${market}-${i + 1}`, market, channel: CH[i % 3]!, published_on: new Date(Date.UTC(2025, 0 + i * 3, 1)).toISOString(), url: `https://example.com/${i}`, retrieved_on: '2026-12-01', element: 'proposition', stance: i < contradicts ? 'contradicts' : 'supports' }));
const pass: R.CheckFinding[] = [{ check: 'VOICE CONSISTENCY AUDIT', result: 'pass', finding: 'Consistent', item_ids: ['UK-1'] }];
const fail: R.CheckFinding[] = [{ check: 'VOICE CONSISTENCY AUDIT', result: 'fail', finding: 'Tone differs between social and press', item_ids: ['UK-1', 'UK-2'] }];
const exec = (o: Partial<Parameters<typeof R.executionRating>[0]> = {}) => R.executionRating({ market: 'UK', log: log(), items: items(6), checks: pass, declared: 'Unknown', ...o });

describe('level and scope', () => {
  it('refuses a campaign line or tagline', () => { for (const l of R.REFUSED_LEVELS) expect(() => R.requireIncumbentLevel(l)).toThrow('INCUMBENT_LEVEL_REFUSED'); expect(R.requireIncumbentLevel('Brand platform')).toBe('Brand platform'); });
  it('requires a scope', () => { expect(() => R.requireScope({ kind: 'markets', markets: [] })).toThrow('INCUMBENT_SCOPE_REQUIRED'); expect(R.requireScope({ kind: 'markets', markets: ['UK', 'UK ', 'US'] })).toEqual({ kind: 'markets', markets: ['UK', 'US'] }); });
  it('a global statement is not treated as local enactment', () => { expect(R.declaredEnactment('UK', [{ market: 'Global', enactment: 'Fully used' }])).toBe('Unknown'); expect(R.declaredEnactment('uk', [{ market: 'UK', enactment: 'Partly used' }])).toBe('Partly used'); });
});

describe('execution rating', () => {
  it('summarises the search log per required channel', () => expect(exec().search_log_summary).toHaveLength(4));
  it('zero items with a complete search gives Not visible in market', () => expect(exec({ items: [] }).rating).toBe('Not visible in market'));
  it('an incomplete search never gives Not visible in market', () => { expect(exec({ items: [], log: log('UK', false) }).rating).toBe('Insufficient evidence'); expect(exec({ items: [], log: log().slice(0, 3) }).rating).toBe('Insufficient evidence'); expect(exec({ items: [], log: log().map((e) => ({ ...e, period_months: 12 })) }).rating).toBe('Insufficient evidence'); });
  it('items below the minimum spread give Insufficient evidence', () => { expect(exec({ items: items(5) }).rating).toBe('Insufficient evidence'); expect(exec({ items: items(6).map((i) => ({ ...i, channel: 'website' })) }).rating).toBe('Insufficient evidence'); expect(exec({ items: items(6).map((i) => ({ ...i, published_on: '2026-06-01' })) }).rating).toBe('Insufficient evidence'); });
  it('items in another market do not count', () => expect(exec({ items: items(8, 'US') }).rating).toBe('Not visible in market'));
  it('rates Strong, Inconsistent and Weak from the checks and items', () => { expect(exec().rating).toBe('Strong'); expect(exec({ checks: fail, items: items(6, 'UK', 2) }).rating).toBe('Inconsistent'); expect(exec({ checks: fail, items: items(6, 'UK', 4) }).rating).toBe('Weak'); });
  it('checks not applied give Insufficient evidence, never a guess', () => expect(exec({ checks: null }).rating).toBe('Insufficient evidence'));
  it('returns each drift finding with the items it rests on', () => expect(exec({ checks: fail }).drift_findings).toEqual([{ check: 'VOICE CONSISTENCY AUDIT', finding: 'Tone differs between social and press', item_ids: ['UK-1', 'UK-2'] }]));
  it('flags declared enactment that disagrees with the evidence, and never overrides the rating', () => { const e = exec({ checks: fail, items: items(6, 'UK', 4), declared: 'Fully used' }); expect(e).toMatchObject({ rating: 'Weak', declared_disagrees_with_evidence: true }); expect(exec({ declared: 'Fully used' }).declared_disagrees_with_evidence).toBe(false); expect(exec({ items: items(2), declared: 'Fully used' }).declared_disagrees_with_evidence).toBe(false); });
});

describe('verdict precedence (first rule that applies)', () => {
  const v = (m: ReturnType<typeof make>, e = exec(), s13?: R.StrategyInput['stage13Final']) => R.marketVerdict(R.strategyResult({ ...m, stage13Final: s13 ?? null }), e);
  it('1. insufficient strategy evidence with a low score gives Insufficient evidence, not Replace', () => { const m = make(); m.baseline['10'].truth_strength = { ...dim, score: 2 }; m.baseline['11'].tests.T1.result = 'CRACKS'; m.bestAlternativeComposite = null; expect(v(m).verdict).toBe('Insufficient evidence'); const n = make(); n.baseline['10'].truth_strength = { ...dim, score: 2 }; (n.baseline as Record<string, unknown>)['13'] = { credibility: {} }; expect(v(n).verdict).toBe('Insufficient evidence'); });
  it('2. below a minimum standard with no fatal crack is Refresh, with Validate\'s reason code', () => { const m = make(); m.baseline['10'].competitive_impossibility.score = 5; expect(v(m)).toMatchObject({ verdict: 'Refresh', reasons: [{ code: 'floor breached: Competitive Impossibility, no fatal crack' }, {}] }); });
  it('2. gives the same answer as Validate on every shared case (one logic)', () => { const cases: [(m: ReturnType<typeof make>) => void, string][] = [[() => {}, 'KEEP'], [(m) => { m.baseline['10'].truth_strength = { ...dim, score: 4 }; }, 'REFRESH'], [(m) => { m.baseline['10'].truth_strength = { ...dim, score: 4 }; m.baseline['11'].tests.T2.result = 'CRACKS'; }, 'REPLACE'], [(m) => { m.bestAlternativeComposite = 73; }, 'REFRESH'], [(m) => { m.bestAlternativeComposite = null; }, 'INSUFFICIENT EVIDENCE']]; const map: Record<string, string> = { KEEP: 'pass', REFRESH: 'refresh', REPLACE: 'fail', 'INSUFFICIENT EVIDENCE': 'insufficient' }; for (const [mut, expected] of cases) { const m = make(); mut(m); expect(validateVerdict({ sourceKind: 'client', ...m }).verdict).toBe(expected); expect(R.strategyResult(m).state).toBe(map[expected]); } });
  it('2. a fatal crack is Replace even when the minimum standards are met', () => { const m = make(); m.baseline['11'].tests.T3.result = 'CRACKS'; expect(v(m)).toMatchObject({ verdict: 'Replace', reasons: [{ code: 'FATAL_T1_T4_CRACK' }, {}] }); });
  it('2. an elimination resting only on the minimum standard is not a fatal crack', () => { const m = make(); m.baseline['10'].truth_strength = { ...dim, score: 4 }; m.baseline['11'].verdict = 'ELIMINATED'; m.baseline['11'].fatal = ['STAGE10-FLOOR']; expect(v(m).verdict).toBe('Refresh'); });
  it('brand fit must be saved on the existing strategy before the verdict decision', () => { expect(() => R.requireBrandFitBeforeDecision(make().baseline)).not.toThrow(); const m = make(); (m.baseline as Record<string, unknown>)['13'] = null; expect(() => R.requireBrandFitBeforeDecision(m.baseline)).toThrow('INCUMBENT_BRAND_FIT_REQUIRED_BEFORE_DECISION'); });
  it('2. Replace on a failed pressure test', () => { const n = make(); n.baseline['11'].verdict = 'ELIMINATED'; n.baseline['11'].fatal = ['T2']; n.baseline['11'].tests.T2.result = 'CRACKS'; expect(v(n).reasons.map((r) => r.code)).toEqual(expect.arrayContaining(['FATAL_T1_T4_CRACK', 'STAGE11_ELIMINATED'])); expect(v(n).verdict).toBe('Replace'); });
  it('2. Replace on failed brand fit', () => expect(v(make(), exec(), { verdict: 'RETURN TO STAGE 12 — RESELECT SMP' }).verdict).toBe('Replace'));
  it('3. Refresh with Weak execution gives "Refresh; execution also Weak"', () => { const m = make(); m.baseline['13'].credibility.audience_permission = { ...dim, score: 5 }; expect(v(m, exec({ checks: fail, items: items(6, 'UK', 4) })).label).toBe('Refresh; execution also Weak'); });
  it('3. Refresh on each existing reason code and each addition', () => { const a = make(); a.baseline['11'].verdict = 'VALIDATED — EXPOSED'; expect(v(a).verdict).toBe('Refresh'); const b = make(); b.bestAlternativeComposite = 73; expect(v(b).reasons[0]!.code).toBe('COMPOSITE_GAP_AT_LEAST_10_OF_90'); const c = make(); c.baseline['11'].verdict = 'REWRITTEN'; expect(v(c).reasons[0]!.code).toBe('STAGE11_REWRITE_REQUIRED'); expect(v(make(), exec(), { verdict: 'CONFIRMED WITH ADJUSTMENTS — PROCEED', section5_mode: 'OPERATIONAL_REQUIREMENTS' }).reasons[0]!.code).toBe('STAGE13_ADJUSTMENTS_BEYOND_GUARDRAILS'); expect(v(make(), exec(), { verdict: 'CONFIRMED WITH ADJUSTMENTS — PROCEED', section5_mode: 'GUARDRAILS' }).verdict).toBe('Keep'); });
  it('4. a pass follows execution: Keep, Re-enact, Reactivate', () => { expect(v(make()).verdict).toBe('Keep'); expect(v(make(), exec({ checks: fail })).verdict).toBe('Re-enact'); expect(v(make(), exec({ checks: fail, items: items(6, 'UK', 5) })).verdict).toBe('Re-enact'); expect(v(make(), exec({ items: [] })).verdict).toBe('Reactivate'); });
  it('4. an execution-insufficient pass gives "Keep or Re-enact: execution not assessed"', () => expect(v(make(), exec({ items: items(3) })).label).toBe('Keep or Re-enact: execution not assessed'));
  it('execution is always reported as a secondary note', () => { const m = make(); m.baseline['11'].tests.T1.result = 'CRACKS'; expect(v(m, exec({ items: [] })).label).toBe('Replace; execution also Not visible in market'); });
  it('every verdict carries reason codes with evidence', () => { for (const r of v(make()).reasons) { expect(r.code).toBeTruthy(); expect(r.evidence).toBeTruthy(); } });
  it('"human review required" never stops the verdict: it is held, and nothing is guessed', () => { const r = R.strategyResult({ ...make(), stage13Final: { verdict: 'HUMAN REVIEW REQUIRED' } }); expect(r).toMatchObject({ held: true, state: 'pass', brand_fit_hold: { stage13_verdict: 'HUMAN REVIEW REQUIRED', review: null } }); expect(r.reasons.map((x) => x.code)).not.toContain('STAGE13_BRAND_FIT_FAILED'); });
});

describe('every Stage 13 outcome on the existing strategy', () => {
  const s = (verdict: string, o: Partial<R.StrategyInput> = {}) => R.strategyResult({ ...make(), stage13Final: { verdict, section5_mode: 'GUARDRAILS' }, ...o });
  const review = (result: R.BrandFitResult): R.BrandFitReview => ({ result, reason: 'Board approved the UK service standard', reviewed_by: 'Adrian Pritchard', reviewed_at: '2026-12-11T01:00:00Z' });
  it('the four outcomes are the ones Stage 13 can return', () => expect([...R.STAGE13_OUTCOMES]).toEqual(['CONFIRMED — PROCEED', 'CONFIRMED WITH ADJUSTMENTS — PROCEED', 'HUMAN REVIEW REQUIRED', 'RETURN TO STAGE 12 — RESELECT SMP']));
  it('CONFIRMED — PROCEED: the normal rule applies, not held', () => expect(s('CONFIRMED — PROCEED')).toMatchObject({ state: 'pass', held: false, brand_fit_hold: null }));
  it('CONFIRMED WITH ADJUSTMENTS — PROCEED: pass within guardrails, Refresh when the business must change how it operates', () => { expect(s('CONFIRMED WITH ADJUSTMENTS — PROCEED')).toMatchObject({ state: 'pass', held: false }); expect(R.strategyResult({ ...make(), stage13Final: { verdict: 'CONFIRMED WITH ADJUSTMENTS — PROCEED', section5_mode: 'OPERATIONAL_REQUIREMENTS' } })).toMatchObject({ state: 'refresh', held: false, reasons: [{ code: 'STAGE13_ADJUSTMENTS_BEYOND_GUARDRAILS' }] }); });
  it('RETURN TO STAGE 12 — RESELECT SMP: Replace on failed brand fit, not held', () => expect(s('RETURN TO STAGE 12 — RESELECT SMP')).toMatchObject({ state: 'fail', held: false, reasons: [{ code: 'STAGE13_BRAND_FIT_FAILED' }] }));
  it('HUMAN REVIEW REQUIRED: held until the reviewer records the brand-fit result', () => expect(s('HUMAN REVIEW REQUIRED')).toMatchObject({ held: true, brand_fit_hold: { review: null } }));
  it('HUMAN REVIEW REQUIRED, then each recorded brand-fit result goes through the normal rule', () => {
    expect(s('HUMAN REVIEW REQUIRED', { brandFitReview: review('Brand fit confirmed') })).toMatchObject({ held: false, state: 'pass', brand_fit_hold: { review: { result: 'Brand fit confirmed' } } });
    expect(s('HUMAN REVIEW REQUIRED', { brandFitReview: review('Brand fit failed') })).toMatchObject({ held: false, state: 'fail', reasons: [{ code: 'STAGE13_BRAND_FIT_FAILED' }] });
    expect(s('HUMAN REVIEW REQUIRED', { brandFitReview: review('Brand fit confirmed with adjustments') })).toMatchObject({ held: false, state: 'pass' });
    expect(R.strategyResult({ ...make(), stage13Final: { verdict: 'HUMAN REVIEW REQUIRED', section5_mode: 'OPERATIONAL_REQUIREMENTS' }, brandFitReview: review('Brand fit confirmed with adjustments') })).toMatchObject({ held: false, state: 'refresh', reasons: [{ code: 'STAGE13_ADJUSTMENTS_BEYOND_GUARDRAILS' }] });
  });
  it('a recorded result without a reason, or on a verdict that was not held, changes nothing', () => { expect(s('HUMAN REVIEW REQUIRED', { brandFitReview: { ...review('Brand fit failed'), reason: ' ' } })).toMatchObject({ held: true }); expect(s('CONFIRMED — PROCEED', { brandFitReview: review('Brand fit failed') })).toMatchObject({ state: 'pass', held: false, brand_fit_hold: null }); });
  it('a fatal crack still returns Replace while brand fit is held (first rule wins)', () => { const m = make(); m.baseline['11'].tests.T3.result = 'CRACKS'; expect(R.strategyResult({ ...m, stage13Final: { verdict: 'HUMAN REVIEW REQUIRED' } })).toMatchObject({ state: 'fail', held: true }); });
  it('no Stage 13 result, or one outside the list, never throws', () => { for (const x of [null, { verdict: 'SOMETHING ELSE' }, ...R.STAGE13_OUTCOMES.map((verdict) => ({ verdict }))]) expect(() => R.strategyResult({ ...make(), stage13Final: x })).not.toThrow(); });
});

describe('material margin', () => {
  it("is Validate's existing 10-point threshold, as one named constant", () => { expect(R.MATERIAL_MARGIN_POINTS).toBe(COMPOSITE_GAP_POINTS); expect(COMPOSITE_GAP_POINTS).toBe(10); });
  it('flags but never sets Replace on its own', () => { const m = make(); m.bestAlternativeComposite = 73; const s = R.strategyResult(m); expect(s.stronger_alternative).toMatchObject({ flag: 'Stronger alternative available', margin: 10, threshold: 10 }); expect(s.state).toBe('refresh'); expect(R.marketVerdict(s, exec()).verdict).toBe('Refresh'); const n = make(); n.bestAlternativeComposite = 72.9; expect(R.marketVerdict(R.strategyResult(n), exec()).verdict).toBe('Keep'); expect(R.strategyResult(n).stronger_alternative).toBeNull(); });
  it('the reviewer may then choose Replace, only with a reason', () => { const m = make(); m.bestAlternativeComposite = 72; const mv = R.marketVerdict(R.strategyResult(m), exec()); expect(() => R.decideMarket(mv, { override: 'Replace', reason: ' ' })).toThrow('INCUMBENT_OVERRIDE_REASON_REQUIRED'); expect(R.decideMarket(mv, { override: 'Replace', reason: 'Alternative is materially stronger' })).toMatchObject({ computed: 'Keep', decided: 'Replace', overridden: true }); expect(R.decideMarket(mv, { confirm: true })).toMatchObject({ decided: 'Keep', overridden: false }); });
});

describe('multi-market and demand', () => {
  it('keeps each market verdict and drafts the overall position without averaging', () => { const o = R.draftOverall([{ market: 'UK', verdict: 'Keep' }, { market: 'US', verdict: 'Replace' }]); expect(o).toMatchObject({ position: 'Viable with market exceptions', approved: false, status: 'draft — needs reviewer approval', exceptions: [{ market: 'US', treatment: 'Replace' }] }); expect(o.markets).toEqual([{ market: 'UK', verdict: 'Keep' }, { market: 'US', verdict: 'Replace' }]); });
  it('drafts the other positions', () => { expect(R.draftOverall([{ market: 'UK', verdict: 'Re-enact' }, { market: 'US', verdict: 'Refresh' }]).position).toBe('Viable everywhere'); expect(R.draftOverall([{ market: 'UK', verdict: 'Replace' }, { market: 'US', verdict: 'Replace' }]).position).toBe('Not viable'); expect(R.draftOverall([{ market: 'UK', verdict: 'Insufficient evidence' }]).position).toBe('Not determined'); });
  it('Keep combined with "liked, not bought" points to non-brand causes', () => { expect(R.demandLink('Keep', 'liked, not bought')).toMatchObject({ points_to: 'non-brand causes first', causes: ['price', 'product', 'distribution'] }); expect(R.demandLink('Re-enact', 'liked, not bought').points_to).toBe('non-brand causes first'); expect(R.demandLink('Replace', 'liked, not bought').points_to).toBeNull(); expect(R.demandLink('Keep', 'neither').points_to).toBeNull(); });
  it('adds fix_first type "execution"', () => { expect(R.FIX_FIRST_TYPES).toContain('execution'); expect(R.executionFixFirst([{ market: 'UK', verdict: 'Re-enact' }, { market: 'US', verdict: 'Keep' }])).toEqual([expect.objectContaining({ type: 'execution', market: 'UK' })]); });
});

describe('handover to brand fit', () => {
  const inc = base.line;
  it('each verdict sends the right proposition', () => { for (const verdict of ['Keep', 'Re-enact', 'Reactivate', 'Refresh'] as const) expect(R.handover({ verdict, incumbent: inc, approvedBgProposition: 'Top BG line' })).toMatchObject({ blocked: false, source: 'incumbent', proposition: inc, creative_direction: R.CREATIVE_DIRECTION[verdict] }); expect(R.handover({ verdict: 'Replace', incumbent: inc, approvedBgProposition: 'Approved BG line' })).toMatchObject({ source: 'bg_proposition', proposition: 'Approved BG line', creative_direction: 'Express the replacement' }); });
  it('the top BG proposition never proceeds by default', () => expect(R.handover({ verdict: 'Replace', incumbent: inc })).toMatchObject({ blocked: true }));
  it('Insufficient evidence blocks until an explicit choice with a reason', () => { for (const verdict of ['Insufficient evidence', R.EXECUTION_NOT_ASSESSED] as const) { expect(R.handover({ verdict, incumbent: inc, approvedBgProposition: 'Top BG line' }).blocked).toBe(true); expect(R.handover({ verdict, incumbent: inc, explicitChoice: { source: 'incumbent', proposition: inc, reason: '', direction: '' } }).blocked).toBe(true); expect(R.handover({ verdict, incumbent: inc, explicitChoice: { source: 'incumbent', proposition: inc, reason: 'Client accepts the gap', direction: '' } })).toMatchObject({ blocked: false, proposition: inc, creative_direction: 'As chosen', choice_reason: 'Client accepts the gap' }); } });
});

describe('blind selection and decision order', () => {
  const long = `${base.line} ${'It runs to a long positioning statement. '.repeat(20)}`.trim();
  const b = R.buildBlindCards(['BG one', 'BG two', 'BG three'], long, 'run-1');
  it('format only: full wording kept, same display rule on every card', () => { expect(b.cards).toHaveLength(4); expect(b.cards.every((c) => c.display_rule === R.CARD_DISPLAY_RULE)).toBe(true); expect(b.cards.some((c) => c.text === long)).toBe(true); expect(Object.keys(b.cards[0]!).sort()).toEqual(['card_id', 'display_rule', 'text']); });
  it('stores extraction and card side by side', () => expect(b.side_by_side).toEqual({ extraction: long, card: long, identical: true }));
  it('order is stable per run and the key is held apart from the cards', () => { expect(R.buildBlindCards(['BG one', 'BG two', 'BG three'], long, 'run-1')).toEqual(b); expect(JSON.stringify(b.cards)).not.toContain('incumbent'); const positions = new Set(Array.from({ length: 40 }, (_, i) => R.buildBlindCards(['a', 'b', 'c'], 'x', `seed-${i}`).key.incumbent_card_id)); expect(positions.size).toBeGreaterThan(1); });
  it('the reveal happens only after the selection is saved', () => { expect(() => R.requireReveal({ blind_pick_saved_at: null, revealed_at: null, decided_at: null })).toThrow('INCUMBENT_REVEAL_BEFORE_SELECTION'); expect(() => R.requireReveal({ blind_pick_saved_at: '2026-12-10', revealed_at: null, decided_at: null })).not.toThrow(); });
  it('the verdict decision cannot happen before the reveal', () => { expect(() => R.requireVerdictDecision({ blind_pick_saved_at: '2026-12-10', revealed_at: null, decided_at: null })).toThrow('INCUMBENT_DECISION_BEFORE_REVEAL'); expect(() => R.requireVerdictDecision({ blind_pick_saved_at: null, revealed_at: '2026-12-10', decided_at: null })).toThrow('INCUMBENT_REVEAL_BEFORE_SELECTION'); });
  it('records a blind pick that differs from the proceeding proposition', () => { expect(R.pickDiffers('BG one', base.line)).toBe(true); expect(R.pickDiffers(` ${base.line}`, base.line)).toBe(false); });
});

// ── Report and outputs ─────────────────────────────────────────────────────
const DOC = `Brand strategy 2025. Our customers are tired of being sold to at every turn and want something real. ${base.line} We will invest forty million pounds in retail theatre across the northern region by next spring.`;
function input(o: { m?: ReturnType<typeof make>; e?: R.ExecutionResult; mode?: ReportInput['mode']; override?: { override: R.Verdict; reason: string }; markets?: string[] } = {}): ReportInput {
  const m = o.m ?? make(), strategy = R.strategyResult(m);
  const markets = (o.markets ?? ['UK']).map((market) => { const e = o.e ?? R.executionRating({ market, log: log(market), items: items(6, market), checks: pass, declared: 'Fully used' }); const computed = R.marketVerdict(strategy, e); const d = R.decideMarket(computed, o.override ?? { confirm: true }); return { computed, execution: e, decided: d.decided, overridden: d.overridden, reason: d.reason }; });
  const governing = markets[0]!.decided, overall = R.draftOverall(markets.map((x) => ({ market: x.computed.market, verdict: x.decided })));
  return { runId: '06134f96-23c8-43cb-9b5d-5fcfc609964f', version: 4, brand: 'Marlowe Motor Company', brandId: 'marlowe-motor-company', mode: o.mode ?? 'validate', producedAt: '2026-12-10T00:00:00.000Z',
    record: { statement: base.line, structured: { proposition: base.line, territory: null, positioning_statement: null }, level: 'Brand positioning', scope: { kind: 'markets', markets: o.markets ?? ['UK'] }, citation: { title: 'Brand strategy 2025', owner: 'Marlowe Motor Company', date: '2025-03-01', file_hash: 'sha256:abc123' }, confirmed_by: 'Adrian Pritchard', confirmed_at: '2026-12-09T10:00:00.000Z', enactment: [{ market: 'UK', enactment: 'Fully used' }] },
    strategy, baseline: m.baseline, strongest: { smp: 'BG one', scores: { ...m.baseline['10'], fame: { score: 8, justification: 'x' } }, composite: m.bestAlternativeComposite ?? 0, pressure_test_verdict: 'VALIDATED' },
    markets, items: items(6).map((i) => ({ ...i, label: 'verified', claim: 'Public homepage line' })), confidence: 'Moderate: public evidence only.', missing: ['Sales data by market'],
    decision: { blind_pick: 'BG one', blind_pick_at: '2026-12-09T11:00:00.000Z', blind_pick_by: 'Adrian Pritchard', blind_pick_was_incumbent: false, revealed_at: '2026-12-09T11:01:00.000Z', revealed_by: 'Adrian Pritchard', decided_by: 'Adrian Pritchard', decided_at: '2026-12-09T11:05:00.000Z', overall: { position: overall.position, drafted: overall.position, amended: false, reasons: overall.reasons, exceptions: overall.exceptions }, governing_verdict: governing, proceeding: R.handover({ verdict: governing, incumbent: base.line, approvedBgProposition: governing === 'Replace' ? 'BG one' : null }), stronger_alternative_decision: null },
    ...(o.mode === 'turnaround' ? { turnaround: { demand: [{ market: 'UK', state: 'liked, not bought' }], fix_first: [{ type: 'brand problem', priority: 'First', fix: 'Sharpen the promise', team: null }, { type: 'commercial problem', priority: 'Second', fix: null, team: 'Pricing' }] } } : {}),
    ...(o.mode === 'headroom' ? { headroom: { band: 'moderate', conditions: ['Dealer network adopts the promise'] } } : {}) };
}
const variants: [string, () => ReportInput][] = [
  ['Keep', () => input()],
  ['Re-enact', () => input({ e: exec({ checks: fail }) })],
  ['Reactivate', () => input({ e: exec({ items: [] }) })],
  ['Refresh', () => { const m = make(); m.baseline['11'].verdict = 'VALIDATED — EXPOSED'; return input({ m }); }],
  ['Replace', () => { const m = make(); m.baseline['11'].tests.T2.result = 'CRACKS'; return input({ m }); }],
  ['Insufficient evidence', () => { const m = make(); m.bestAlternativeComposite = null; return input({ m }); }],
  [R.EXECUTION_NOT_ASSESSED, () => input({ e: exec({ items: items(2) }) })],
];
describe('Strategy Verdict Report', () => {
  for (const [verdict, build] of variants) it(`is generated for ${verdict} with no internal names and no document content`, () => {
    const a = build(), r = buildVerdictReport(a);
    expect(r).toMatchObject({ title: 'Strategy Verdict Report', run_id: a.runId, run_version: 4 });
    expect(r.markdown).toContain(`**${verdict}`);
    expect(internalTerms(r.markdown)).toEqual([]);
    expect(R.documentLeaks(r.markdown, DOC, base.line)).toEqual([]);
    expect(r.markdown).toContain(base.line);
    expect(r.markdown).toContain('Execution was judged on 3 of 9 consistency checks: derivation, voice consistency, specificity.');
    for (const c of ['Constraint integrity', 'Overlap between propositions', 'Category convention contamination', 'Brand fit consistency', 'Differentiation from reference work', 'Language compliance']) expect(r.markdown).toContain(`| ${c} |`);
  });
  it('separates the three evidence parts, in order, then lists what was missing', () => { const md = buildVerdictReport(input()).markdown; const at = ["### 1. From the client's document", '### 2. Our independent public research', '### 3. Our assessment', '### What was missing'].map((h) => md.indexOf(h)); expect(at.every((n) => n > 0)).toBe(true); expect([...at].sort((x, y) => x - y)).toEqual(at); const part1 = md.slice(at[0], at[1]); expect(part1).toContain('sha256:abc123'); expect(part1).not.toContain('example.com'); });
  it('sections run in the required order and the verdict page stands alone', () => { const a = input(), md = buildVerdictReport(a).markdown; const order = ['## Verdict', '## What was tested', '## Head to head', '## How it shows up in market', '## What to do', '## Evidence and gaps'].map((h) => md.indexOf(h)); expect([...order].sort((x, y) => x - y)).toEqual(order); const page = verdictPage(a); for (const s of ['Overall position', 'Confidence', 'Decided by Adrian Pritchard on 2026-12-09', '| UK | Keep | execution Strong |']) expect(page).toContain(s); });
  it('records an override and a blind pick that differs', () => { const a = input({ override: { override: 'Replace', reason: 'Alternative is stronger' } }); const md = buildVerdictReport(a).markdown; expect(md).toContain('Reviewer changed this from Keep: Alternative is stronger'); expect(md).toContain('“BG one” (an approved alternative)'); const k = buildVerdictReport(input()).markdown; expect(k).toContain('is not the one going forward'); });
  it('Turnaround adds the demand link and fix-first by brand, execution and non-brand', () => { const md = buildVerdictReport(input({ mode: 'turnaround', e: exec({ checks: fail }) })).markdown; expect(md).toContain('look first at non-brand causes (price, product, distribution)'); for (const g of ['Brand', 'Execution', 'Non-brand']) expect(md).toContain(`### Fix first: ${g}`); expect(md).toContain('Bring how the existing strategy is expressed back in line'); });
  it('Headroom adds the potential band and its conditions', () => expect(buildVerdictReport(input({ mode: 'headroom' })).markdown).toContain('Band: moderate.'));
  it('two markets with different verdicts stay separate', () => { const a = input({ markets: ['UK', 'US'] }); a.markets[1] = { ...a.markets[1]!, decided: 'Replace', overridden: true, reason: 'Local evidence' }; const o = R.draftOverall(a.markets.map((m) => ({ market: m.computed.market, verdict: m.decided }))); expect(o.position).toBe('Viable with market exceptions'); const out = buildIncumbentOutputs(a)['incumbent.verdict'].data as { markets: { market: string; verdict: string }[] }; expect(out.markets.map((m) => `${m.market}:${m.verdict}`)).toEqual(['UK:Keep', 'US:Replace']); });
});

describe('incumbent.* outputs', () => {
  const a = input(), out = buildIncumbentOutputs(a);
  it('adds four outputs with the shared contract metadata, minor version bumped', () => { expect(Object.keys(out)).toEqual([...INCUMBENT_OUTPUTS]); for (const id of INCUMBENT_OUTPUTS) expect(out[id].metadata).toMatchObject({ brand_id: 'marlowe-motor-company', market: 'UK', analysis_type: 'validate', run_id: a.runId, run_version: 4, produced_at: a.producedAt, contract_version: '1.1' }); });
  it('analysis_type stays the original mode and creative_continued is a flag', () => { expect(out['incumbent.verdict'].creative_continued).toBe(false); const c = buildIncumbentOutputs({ ...a, mode: 'headroom', creative: { version: 5 } }); expect(c['incumbent.decision']).toMatchObject({ creative_continued: true, metadata: { analysis_type: 'headroom', run_version: 4 } }); });
  it('carries the comparison, the execution log summary and the decision trail', () => { expect(out['incumbent.comparison'].data).toMatchObject({ overall: { incumbent: 63, strongest_bg: 68, difference: 5, scale: 90 }, rows: expect.arrayContaining([{ dimension: 'Fame', key: 'fame', incumbent: 7, strongest_bg: 8, difference: 1 }]) }); expect(out['incumbent.execution'].data).toMatchObject({ period_months: 24, markets: [{ market: 'UK', rating: 'Strong' }] }); expect(out['incumbent.decision'].data).toMatchObject({ blind_pick: { proposition: 'BG one', was_incumbent: false }, blind_pick_differs_from_proceeding: true, proposition_proceeding: { source: 'incumbent' } }); });
  it('never carries document content beyond the confirmed statement and citation', () => expect(R.documentLeaks(out, DOC, base.line)).toEqual([]));
  it('the leak check itself catches a copied passage', () => expect(R.documentLeaks({ note: 'We will invest forty million pounds in retail theatre across the northern region' }, DOC, base.line).length).toBeGreaterThan(0));
});

describe('Stage 15 adapter', () => {
  it('reuses the check definitions word for word and leaves the checks unchanged', () => { for (const c of PUBLIC_ITEM_CHECKS) expect(STAGE_15_SYSTEM_PROMPT).toContain(c.definition); expect(STAGE_15_SYSTEM_PROMPT).toContain('STAGE 15: STRATEGIC CONSISTENCY AUDIT (V2)'); });
  it('marks pipeline-only checks not assessable rather than guessing', () => { expect(PUBLIC_ITEM_CHECKS.filter((c) => !c.assessable).length).toBeGreaterThan(0); expect(PUBLIC_ITEM_CHECKS.filter((c) => c.assessable).length).toBeGreaterThan(0); });
  it('gives the adapter only the confirmed statement and public items', () => { const msg = buildAdapterMessage({ statement: base.line, market: 'UK', items: items(6) }); expect(msg).toContain(base.line); expect(msg).toContain('UK-1'); expect(R.documentLeaks(msg, DOC, base.line)).toEqual([]); });
});
