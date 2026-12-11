// Follow-up of 10 Dec: handover, extraction, continue to creative, mode sections, report fixes, Validate alignment.
import { describe, it, expect } from 'vitest';
import * as R from './rules';
import { buildVerdictReport, quoted, strongerAlternativeLine, verdictPage, DIMENSION_DEFINITIONS, type ReportInput } from './report';
import { validateVerdict } from '../validate-mode';
import { EXTRACTION_SYSTEM, isWordForWord, parseExtraction, referenceFor } from './extraction';
import { buildGuardrails, creativeWarning, guardrailCheckInstruction, guardrailCheckResult, guardrailsBlock, headroomSection, turnaroundSection, GUARDRAIL_CHECK_NAME } from './mode-sections';
import { parseAdapterReadings } from './stage15-adapter';
import { modeEndsAt13 } from '../pipeline-navigation';
import { STAGE_15_SYSTEM_PROMPT } from '../stage15-prompt';

const dim = { score: 7, justification: 'Saved evidence' };
const line = 'We make the everyday feel earned.';
const base = { status: 'scored', line, evidence_label: 'Client-supplied', source: 'Client', source_date: '2026-10-30', is_current: true, excluded_from_selection: true };
const t = { result: 'HOLDS', rationale: 'E' };
const make = () => structuredClone({ sourceKind: 'client' as const, bestAlternativeComposite: 68 as number | null, baseline: {
  '10': { ...base, smp: line, field_name: 'Current', fame: dim, truth_strength: dim, competitive_impossibility: { ...dim, competitor: 'Rival', competitor_claim: 'Claim' }, brand_permission: { ...dim, evidence: 'Evidence' }, clean_air: { ...dim, occupier: 'Rival', occupying_claim: 'Claim' }, commercial_precedent: { ...dim, precedents: [] }, composite: 63, code_verdict: 'PASS', code_verdict_reason: 'ok', deltas: [], comparison_note: 'n' },
  '11': { ...base, smp: line, field_name: 'Current', iconic_tier: false, tests: { T1: t, T2: t, T3: t, T4: t, T5: { ...t, counter_line: 'Rival', classification: 'UNCERTAIN' }, T6: t, T7: { ...t, misreading: 'None', guard_rail: 'Proof' }, T8: { result: 'N/A', rationale: null } }, verdict: 'VALIDATED', fatal: [], flags: [], exposure_note: null, strategic_note: null, rewrite: null, iconic_final: 'N/A' },
  '13': { ...base, credibility: { product_truth_alignment: dim, audience_permission: dim, tonal_compatibility: dim, behavioural_capacity: dim, cultural_authority: dim, historical_consistency: dim }, most_vulnerable: 'historical_consistency' },
} });

describe('1. handover: Stage 13 runs on the proposition the verdict decision sets, not the blind pick', () => {
  const blind = 'BG one (the blind pick)';
  const decide = (verdict: R.Verdict | null, extra: Partial<Parameters<typeof R.handover>[0]> = {}) => R.handover({ verdict, incumbent: line, ...extra });
  const at = '2026-12-09T11:00:00Z';
  const stage13 = (proceeding: R.Handover, selectedSmp: string) => R.stage13Proposition({ hasIncumbent: true, selectedSmp, selectionConfirmedAt: at, decision: { selection_confirmed_at: '2026-12-09T11:00:00+00:00', proceeding: proceeding as never } });
  for (const v of ['Keep', 'Re-enact', 'Reactivate', 'Refresh'] as const) it(`${v} sends the existing strategy, whatever was picked blind`, () => { const h = decide(v, { approvedBgProposition: blind }); expect(h).toMatchObject({ blocked: false, source: 'incumbent', proposition: line }); expect(stage13(h, line)).toBe(line); expect(() => stage13(h, blind)).toThrow('INCUMBENT_HANDOVER_MISMATCH'); });
  it('Replace sends the alternative the reviewer approves, never the top one by default', () => { expect(decide('Replace')).toMatchObject({ blocked: true }); const h = decide('Replace', { approvedBgProposition: 'BG two', approvedBgFieldName: 'Field B' }); expect(h).toMatchObject({ blocked: false, source: 'bg_proposition', proposition: 'BG two', field_name: 'Field B' }); expect(stage13(h, 'BG two')).toBe('BG two'); });
  for (const v of ['Insufficient evidence', R.EXECUTION_NOT_ASSESSED] as const) it(`${v} sends nothing until an explicit choice with a reason`, () => { const h = decide(v); expect(h.blocked).toBe(true); expect(() => stage13(h, blind)).toThrow('INCUMBENT_PROPOSITION_NOT_CHOSEN'); expect(stage13(decide(v, { explicitChoice: { source: 'incumbent', proposition: line, reason: 'Client accepts the gap', direction: '' } }), line)).toBe(line); });
  it('markets with different verdicts have no single governing verdict, so the reviewer chooses', () => { expect(R.governingVerdict(['Keep', 'Keep'])).toBe('Keep'); expect(R.governingVerdict(['Keep', 'Replace'])).toBeNull(); expect(decide(null)).toMatchObject({ blocked: true }); expect(decide(null, { explicitChoice: { source: 'incumbent', proposition: line, reason: 'Largest market holds', direction: '' } })).toMatchObject({ blocked: false, verdict: 'Markets differ', proposition: line }); });
  it('Stage 13 is refused with no decision, or a decision made for an earlier selection', () => { expect(() => R.stage13Proposition({ hasIncumbent: true, selectedSmp: blind, selectionConfirmedAt: at, decision: null })).toThrow('INCUMBENT_VERDICT_DECISION_REQUIRED'); expect(() => R.stage13Proposition({ hasIncumbent: true, selectedSmp: line, selectionConfirmedAt: '2026-12-09T15:00:00Z', decision: { selection_confirmed_at: at, proceeding: { blocked: false, proposition: line } } })).toThrow('INCUMBENT_VERDICT_DECISION_REQUIRED'); });
  it('runs without an existing strategy are untouched', () => expect(R.stage13Proposition({ hasIncumbent: false, selectedSmp: blind, selectionConfirmedAt: null, decision: null })).toBe(blind));
});

describe('2. extraction: word for word, with references; gaps flagged, never filled', () => {
  const pdf = 'Marlowe Brand Platform 2025\n\nOur proposition\nWe make the everyday   feel earned.\n\nTerritory: the quiet pride of things kept.';
  it('the instruction forbids rewording and filling gaps', () => { expect(EXTRACTION_SYSTEM).toContain('Never paraphrase, improve, complete, shorten, merge or summarise'); expect(EXTRACTION_SYSTEM).toContain('Never fill a gap'); });
  it('keeps only passages found word for word and gives the page', () => {
    const x = parseExtraction(JSON.stringify({ proposition: line, territory: 'the quiet pride of things kept.', positioning_statement: null, flags: ['Two candidate propositions appear; the one under "Our proposition" was taken.'] }), pdf, 'platform.pdf');
    expect(x.elements.proposition).toEqual({ text: line, reference: 'page 2' });
    expect(x.elements.territory).toEqual({ text: 'the quiet pride of things kept.', reference: 'page 3' });
    expect(x.elements.positioning_statement).toBeNull();
    expect(x.flags).toEqual(['Two candidate propositions appear; the one under "Our proposition" was taken.', 'Positioning statement: not stated in the document. Left empty.']);
  });
  it('a reworded passage is discarded and flagged, never repaired', () => { const x = parseExtraction(JSON.stringify({ proposition: 'We make everyday life feel earned.', territory: null, positioning_statement: null }), pdf, 'platform.pdf'); expect(x.elements.proposition).toBeNull(); expect(x.flags[0]).toContain('not word for word'); });
  it('other documents get a section reference with the nearest heading', () => expect(referenceFor(pdf, line, 'platform.docx')).toBe('section 2 (“Our proposition”)'));
  it('only whitespace may differ', () => { expect(isWordForWord('We make the everyday feel earned.', pdf)).toBe(true); expect(isWordForWord('We make the everyday feel earned', 'We make the everyday feel earned.')).toBe(true); expect(isWordForWord('we make the Everyday feel earned.', pdf)).toBe(false); expect(isWordForWord('', pdf)).toBe(false); });
  it('unreadable output is a named error', () => expect(() => parseExtraction('no json here', pdf, 'a.pdf')).toThrow('INCUMBENT_EXTRACTION_UNREADABLE'));
});

const headroomOutputs = { 'headroom.potential': { data: { band: 'moderate' } }, 'headroom.conditions': { data: { conditions: ['Dealer network adopts the promise'] } }, 'headroom.risks': { data: { risks: ['Price rises break the promise'] } } };
const turnaroundOutputs = { 'turnaround.classification': { data: { markets: [{ market: 'UK', state: 'liked, not bought' }] } },
  'turnaround.fix_first': { data: { findings: [{ type: 'brand problem', priority: 'First', brand_fix: 'Sharpen the promise', team: null }, { type: 'commercial problem', priority: 'Second', brand_fix: null, team: 'Pricing' }, { type: 'commercial problem', priority: 'Third', brand_fix: null, team: 'Distribution' }] } },
  'turnaround.non_brand_factors': { data: { findings: [{ type: 'commercial problem', supported_conclusion: 'Price sits 12% above the nearest rival', team: 'Pricing' }, { type: 'commercial problem', supported_conclusion: null, team: 'Distribution' }] } } };

describe('4. Headroom and Turnaround sections come from the saved records', () => {
  it('reads the potential band, conditions and risks', () => expect(headroomSection(headroomOutputs)).toEqual({ band: 'moderate', conditions: ['Dealer network adopts the promise'], risks: ['Price rises break the promise'] }));
  it('reads demand states and fix-first, with non-brand causes', () => expect(turnaroundSection(turnaroundOutputs)).toMatchObject({ demand: [{ market: 'UK', state: 'liked, not bought' }], fix_first: [{ type: 'brand problem', fix: 'Sharpen the promise' }, { type: 'commercial problem', team: 'Pricing' }, { type: 'commercial problem', team: 'Distribution' }], non_brand_causes: ['Price sits 12% above the nearest rival', 'Distribution'] }));
  it('nothing saved gives nothing, never a filled-in section', () => { expect(headroomSection(null)).toBeNull(); expect(turnaroundSection({})).toBeNull(); expect(headroomSection(turnaroundOutputs)).toBeNull(); });
});

describe('3. continue to creative', () => {
  const g = buildGuardrails({ mode: 'headroom', headroom: headroomSection(headroomOutputs), turnaround: null, executionFixFirst: [{ market: 'UK', fix: 'Bring how the existing strategy is expressed back in line with what it says.' }], creativeDirection: 'Improve how the existing strategy is expressed', proposition: line, verdict: 'Re-enact' });
  it('Headroom conditions and risks, and execution fix-first, become mandatory constraints with the creative direction', () => { expect(g.constraints.map((c) => c.kind)).toEqual(['condition', 'risk', 'fix_first_execution']); const b = guardrailsBlock(g); for (const s of ['MANDATORY CONSTRAINTS', line, 'Improve how the existing strategy is expressed', 'Dealer network adopts the promise', 'Price rises break the promise', 'A breach fails clearance']) expect(b).toContain(s); });
  it('Turnaround carries brand and execution fix-first, not the commercial items', () => { const x = buildGuardrails({ mode: 'turnaround', headroom: null, turnaround: turnaroundSection(turnaroundOutputs), executionFixFirst: [], creativeDirection: 'Express the existing strategy', proposition: line, verdict: 'Keep' }); expect(x.constraints).toEqual([{ kind: 'fix_first_brand', text: 'First: Sharpen the promise' }]); });
  it('the added Stage 15 check is appended to the call, the nine checks are unchanged, and a fail fails clearance', () => { const i = guardrailCheckInstruction(g); expect(i).toContain(`CHECK 10 — ${GUARDRAIL_CHECK_NAME}`); expect(i).toContain('fails the clearance'); expect(STAGE_15_SYSTEM_PROMPT).not.toContain('CHECK 10'); });
  it('reads the added check from saved text; missing or contradictory is never a pass', () => {
    expect(guardrailCheckResult(`…\nCHECK 10 — ${GUARDRAIL_CHECK_NAME}: PASS\n…`)).toEqual({ result: 'pass', detail: null });
    expect(guardrailCheckResult(`CHECK 10 — ${GUARDRAIL_CHECK_NAME}: FAIL — the film promises a price cut, breaching condition 2`)).toEqual({ result: 'fail', detail: 'the film promises a price cut, breaching condition 2' });
    expect(guardrailCheckResult('CLEARED')).toEqual({ result: 'not_reported', detail: null });
    expect(guardrailCheckResult(`CHECK 10 — ${GUARDRAIL_CHECK_NAME}: PASS\nCHECK 10 — ${GUARDRAIL_CHECK_NAME}: FAIL — x`).result).toBe('not_reported');
  });
  it('Turnaround warns, without blocking, when non-brand causes dominate', () => { expect(creativeWarning(turnaroundSection(turnaroundOutputs))).toBe('Creative will not fix: Price sits 12% above the nearest rival; Distribution'); const brandLed = structuredClone(turnaroundOutputs); brandLed['turnaround.fix_first'].data.findings = brandLed['turnaround.fix_first'].data.findings.slice(0, 2); expect(creativeWarning(turnaroundSection(brandLed))).toBeNull(); expect(creativeWarning(null)).toBeNull(); });
  it('only a continued run goes past Stage 13; the others still end there', () => { for (const row of [{ run_mode: 'diagnostic', validate_brief: {} }, { run_mode: 'diagnostic', exploration_brief: { mode: 'headroom' } }, { run_mode: 'diagnostic', exploration_brief: { mode: 'turnaround' } }]) { expect(modeEndsAt13(row)).toBe(true); expect(modeEndsAt13({ ...row, creative_continued: true })).toBe(false); } });
});

describe('5. the reading of an item is BG\'s, set by the adapter or a reviewer', () => {
  const items = [{ id: 'A' }, { id: 'B' }] as R.MarketItem[];
  it('reads one entry per item and refuses unknown or missing ones', () => { expect(parseAdapterReadings('{"checks":[],"items":[{"id":"A","element":"proposition","stance":"supports"},{"id":"B","element":"territory","stance":"contradicts"}]}', items)).toHaveLength(2); expect(() => parseAdapterReadings('{"items":[{"id":"A","element":"proposition","stance":"supports"}]}', items)).toThrow('INCUMBENT_ADAPTER_READING_MISSING: B'); expect(() => parseAdapterReadings('{"items":[{"id":"Z","element":"p","stance":"supports"}]}', items)).toThrow('INCUMBENT_ADAPTER_UNKNOWN_ITEM'); });
});

function input(o: { markets?: string[]; second?: R.Verdict; best?: number; mode?: ReportInput['mode']; strongerDecision?: string; smp?: string } = {}): ReportInput {
  const m = make(); m.bestAlternativeComposite = o.best ?? 68.5;
  const strategy = R.strategyResult(m);
  const CH = ['campaigns', 'website', 'social', 'press'];
  const names = o.markets ?? ['UK'];
  const markets = names.map((market, i) => { const e = R.executionRating({ market, log: CH.map((channel) => ({ market, channel, searched_on: '2026-12-01', query: 'q', items_found: 2, completed: true, period_months: 24 })), items: Array.from({ length: 6 }, (_, k) => ({ id: `${market}-${k}`, market, channel: CH[k % 3]!, published_on: new Date(Date.UTC(2025, k * 3, 1)).toISOString(), url: 'https://example.com', retrieved_on: '2026-12-01', element: 'proposition', stance: 'supports' as const })), checks: [{ check: 'VOICE', result: 'pass', finding: 'ok', item_ids: [] }], declared: 'Unknown' }); const computed = R.marketVerdict(strategy, e); const decided = i === 1 && o.second ? o.second : computed.verdict; return { computed, execution: e, decided, overridden: decided !== computed.verdict, reason: decided !== computed.verdict ? 'Local evidence' : null }; });
  const overall = R.draftOverall(markets.map((x) => ({ market: x.computed.market, verdict: x.decided })));
  const governing = R.governingVerdict(markets.map((x) => x.decided));
  return { runId: '06134f96-23c8-43cb-9b5d-5fcfc609964f', version: 4, brand: 'Marlowe Motor Company', brandId: 'marlowe-motor-company', mode: o.mode ?? 'validate', producedAt: '2026-12-10T00:00:00.000Z',
    record: { statement: line, structured: { proposition: line, territory: null, positioning_statement: null }, level: 'Brand positioning', scope: { kind: 'markets', markets: names }, citation: { title: 'Brand strategy 2025', owner: 'Marlowe Motor Company', date: '2025-03-01', file_hash: 'sha256:abc' }, confirmed_by: 'Adrian Pritchard', confirmed_at: '2026-12-09T10:00:00.000Z', enactment: [] },
    strategy, baseline: m.baseline, strongest: { smp: o.smp ?? 'The car you stop shopping for.', scores: { ...m.baseline['10'], fame: { score: 8, justification: 'x' } }, composite: m.bestAlternativeComposite!, pressure_test_verdict: 'VALIDATED' },
    markets, items: [], confidence: 'Moderate.', missing: [],
    decision: { blind_pick: 'The car you stop shopping for.', blind_pick_at: '2026-12-09T11:00:00.000Z', blind_pick_by: 'Adrian Pritchard', blind_pick_was_incumbent: false, revealed_at: '2026-12-09T11:01:00.000Z', revealed_by: 'Adrian Pritchard', decided_by: 'Adrian Pritchard', decided_at: '2026-12-09T11:05:00.000Z', overall: { position: overall.position, drafted: overall.position, amended: false, reasons: overall.reasons, exceptions: overall.exceptions }, governing_verdict: governing, proceeding: R.handover({ verdict: governing, incumbent: line, explicitChoice: governing === null ? { source: 'incumbent', proposition: line, reason: 'Largest market holds', direction: '' } : null }), stronger_alternative_decision: o.strongerDecision ?? null } };
}

describe('6. Strategy Verdict Report fixes', () => {
  it('a) where market verdicts differ: the overall position plus each market, in one line, and no single verdict', () => { const page = verdictPage(input({ markets: ['UK', 'France'], second: 'Replace' })); expect(page).toContain('**Overall position: Viable with market exceptions.** UK: **Keep**; France: **Replace**.'); expect(page).not.toContain('Verdict: **'); expect(verdictPage(input())).toContain('**Overall position: Viable everywhere.** Verdict: **Keep**.'); });
  it('b) the stronger-alternative flag is always stated', () => { expect(strongerAlternativeLine(input())).toBe('Stronger alternative: not flagged: 5.5 points; threshold 10.'); expect(buildVerdictReport(input()).markdown).toContain('Stronger alternative: not flagged: 5.5 points; threshold 10.'); expect(strongerAlternativeLine(input({ best: 75, strongerDecision: 'Keep the existing strategy; the margin rests on one measure' }))).toBe('Stronger alternative: flagged: 12 points; threshold 10. Reviewer decision and reason: Keep the existing strategy; the margin rests on one measure.'); });
  it('b) a reviewer reason that already ends with a full stop does not gain a second one', () => expect(strongerAlternativeLine(input({ best: 75, strongerDecision: 'Keep the existing strategy.' }))).toBe('Stronger alternative: flagged: 12 points; threshold 10. Reviewer decision and reason: Keep the existing strategy.'));
  it('c) the difference column says which way it runs', () => { const md = buildVerdictReport(input()).markdown; expect(md).toContain('| Measure | Existing strategy | Strongest alternative | Alternative minus existing |'); expect(md).not.toContain('| Difference |'); });
  it('d) the verdict page carries run mode, reference and version', () => { expect(verdictPage(input({ mode: 'turnaround' }))).toContain('Run mode: Turnaround. Run reference: 06134f96-23c8-43cb-9b5d-5fcfc609964f. Run version: 4.'); });
  it('e) "Our assessment" holds the decision record per market', () => { const md = buildVerdictReport(input({ markets: ['UK', 'France'], second: 'Replace' })).markdown; const part = md.slice(md.indexOf('### 3. Our assessment'), md.indexOf('### What was missing')); expect(part).toContain('| Market | Computed verdict | Decision | Stronger alternative |'); expect(part).toContain('| UK | Keep | Confirmed (Keep) | Not flagged |'); expect(part).toContain('| France | Keep | Overridden to Replace. Reason: Local evidence | Not flagged |'); expect(part).toContain('Picked without knowing its origin: “The car you stop shopping for.” (not the existing strategy)'); expect(part).toContain(`Going forward: “${line}” (the existing strategy)`); });
  it('f) a quoted proposition never gains a second full stop', () => { expect(quoted('Ends with a stop.')).toBe('“Ends with a stop.”'); expect(quoted('No stop')).toBe('“No stop”.'); const md = buildVerdictReport(input()).markdown; expect(md).not.toMatch(/[.!?]”\.(?!\w)/); expect(md).toContain('strongest alternative: “The car you stop shopping for.”\n'); });
  it('f) strength measures use plain client wording, each with a one-line definition', () => { const md = buildVerdictReport(input()).markdown; for (const name of ['Fame', 'Truth', 'Hard to copy', 'Permission', 'Clean air', 'Commercial precedent']) { expect(md).toContain(`| ${name} |`); expect(md).toContain(`${name}: ${DIMENSION_DEFINITIONS[name]}`); } expect(md).not.toMatch(/Competitive impossibility|Truth strength/i); });
  it('4. Headroom shows the band, conditions and risks; a missing summary says so', () => { const h = buildVerdictReport({ ...input({ mode: 'headroom' }), headroom: headroomSection(headroomOutputs) }).markdown; for (const s of ['### Potential', 'Band: moderate.', '- Dealer network adopts the promise', '- Price rises break the promise']) expect(h).toContain(s); expect(buildVerdictReport({ ...input({ mode: 'headroom' }), modeSummaryPending: true }).markdown).toContain('Not yet produced for this version of the run.'); });
  it('4. Turnaround links the verdict to demand and groups fix-first', () => { const tr = turnaroundSection(turnaroundOutputs)!; const md = buildVerdictReport({ ...input({ mode: 'turnaround' }), turnaround: tr }).markdown; expect(md).toContain('UK: liked, not bought. The strategy holds (Keep) and the brand is liked but not bought: look first at non-brand causes (price, product, distribution).'); for (const g of ['Brand', 'Execution', 'Non-brand']) expect(md).toContain(`### Fix first: ${g}`); expect(md).toContain('- First: Sharpen the promise'); expect(md).toContain('- Second: for Pricing'); });
});

describe('7. Validate alignment', () => {
  it('minimum standards met and a core pressure test cracked returns Replace, with no error case', () => { for (const k of ['T1', 'T2', 'T3', 'T4'] as const) { const m = make(); m.baseline['11'].tests[k] = { result: 'CRACKS', rationale: 'E' } as never; const v = validateVerdict(m); expect(v.verdict).toBe('REPLACE'); expect(v.reasons.map((r) => r.code)).toEqual(['FATAL_T1_T4_CRACK']); expect(R.strategyResult(m).state).toBe('fail'); } });
  it('a crack in a non-core test does not Replace', () => { const m = make(); m.baseline['11'].tests.T6 = { result: 'CRACKS', rationale: 'E' } as never; expect(validateVerdict(m).verdict).toBe('KEEP'); });
  it('the other rules are unchanged', () => { const below = make(); below.baseline['10'].truth_strength = { ...dim, score: 4 }; expect(validateVerdict(below).verdict).toBe('REFRESH'); const both = make(); both.baseline['10'].truth_strength = { ...dim, score: 4 }; both.baseline['11'].tests.T1 = { result: 'CRACKS', rationale: 'E' } as never; expect(validateVerdict(both).reasons.map((r) => r.code)).toEqual(['STAGE10_FLOOR_BREACHED', 'FATAL_T1_T4_CRACK']); expect(validateVerdict(make()).verdict).toBe('KEEP'); const thin = make(); thin.bestAlternativeComposite = null; expect(validateVerdict(thin).verdict).toBe('INSUFFICIENT EVIDENCE'); });
});
