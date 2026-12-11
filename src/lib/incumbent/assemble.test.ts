import { describe, it, expect } from 'vitest';
import { assembleIncumbent, type IncumbentSource } from './assemble';
import { internalTerms } from './report';
import { documentLeaks } from './rules';

const line = 'We make the everyday feel earned.';
const dim = { score: 7, justification: 'Saved evidence' };
const base = { status: 'scored', line, evidence_label: 'Client-supplied', source: 'Client', source_date: '2026-10-30', is_current: true, excluded_from_selection: true };
const t = { result: 'HOLDS', rationale: 'E' };
const baseline = () => structuredClone({
  '10': { ...base, smp: line, field_name: 'Current', fame: dim, truth_strength: dim, competitive_impossibility: { ...dim, competitor: 'Rival', competitor_claim: 'Claim' }, brand_permission: { ...dim, evidence: 'Evidence' }, clean_air: { ...dim, occupier: 'Rival', occupying_claim: 'Claim' }, commercial_precedent: { ...dim, precedents: [] }, composite: 63, code_verdict: 'PASS', code_verdict_reason: '', deltas: [] },
  '11': { ...base, smp: line, field_name: 'Current', iconic_tier: false, tests: { T1: t, T2: t, T3: t, T4: t, T5: { ...t, counter_line: 'Rival', classification: 'UNCERTAIN' }, T6: t, T7: { ...t, misreading: 'None', guard_rail: 'Proof' }, T8: { result: 'N/A', rationale: null } }, verdict: 'VALIDATED', fatal: [] as string[], flags: [], exposure_note: null, strategic_note: null, rewrite: null, iconic_final: 'N/A' },
  '13': { ...base, credibility: { product_truth_alignment: dim, audience_permission: dim, tonal_compatibility: dim, behavioural_capacity: dim, cultural_authority: dim, historical_consistency: dim }, most_vulnerable: 'historical_consistency' },
});
const CH = ['campaigns', 'website', 'social', 'press'];
const session = { id: '00000000-0000-4000-8000-000000000001', brand_name: 'Marlowe Motor Company', validate_brief: { currentProposition: line }, selected_smp: 'BG one', checkpoint_c_confirmed_at: '2026-12-09T11:00:00+00:00',
  stage_10_structured: { scores: [{ smp: 'BG one', field_name: 'A', composite: 68, fame: { score: 8 }, truth_strength: { score: 7 } }, { smp: 'BG two', field_name: 'B', composite: 60 }, { smp: line, is_current: true, composite: 63 }] },
  stage_11_structured: { blocks: [{ smp: 'BG one', verdict: 'VALIDATED' }] } };
const source = (o: Partial<IncumbentSource> = {}): IncumbentSource => ({
  record: { statement: line, structured: { proposition: line }, level: 'Brand positioning', scope: { kind: 'markets', markets: ['UK'] }, citation: { title: 'Brand strategy 2025', owner: 'Marlowe', date: '2025-03-01', file_hash: 'sha256:abc' }, enactment: [{ market: 'UK', enactment: 'Fully used' }], confirmed_by: 'u1', confirmed_at: '2026-12-09T10:00:00Z' },
  items: Array.from({ length: 6 }, (_, i) => ({ ref: `UK-${i + 1}`, market: 'UK', channel: CH[i % 3], published_on: `202${5 + Math.floor(i / 4)}-0${(i % 4) * 3 + 1}-01`, url: `https://example.com/${i}`, retrieved_on: '2026-12-01', element: 'proposition', stance: 'supports', label: 'verified', claim: 'Public line' })),
  log: CH.map((channel) => ({ market: 'UK', channel, searched_on: '2026-12-01', query: `q ${channel}`, items_found: 2, completed: true, period_months: 24 })),
  ratings: [{ market: 'UK', created_at: '2026-12-09T10:30:00Z', checks: [{ check: 'VOICE CONSISTENCY AUDIT', result: 'pass', finding: 'Consistent', item_ids: ['UK-1'] }] }],
  decisions: [], names: { u1: 'Adrian Pritchard' }, ...o,
});
const decided = [
  { kind: 'reveal', created_at: '2026-12-09T11:01:00Z', payload: { proposition: 'BG one', selection_confirmed_at: '2026-12-09T11:00:00Z', selected_by: 'u1', was_incumbent: false, revealed_by: 'u1', revealed_at: '2026-12-09T11:01:00Z' } },
  { kind: 'verdict_decision', created_at: '2026-12-09T11:05:00Z', payload: { markets: [{ market: 'UK', computed: 'Keep', decided: 'Keep' }], overall: { position: 'Viable everywhere', drafted: 'Viable everywhere' }, selection_confirmed_at: '2026-12-09T11:00:00Z', governing_verdict: 'Keep', proceeding: { blocked: false, source: 'incumbent', proposition: line, verdict: 'Keep', creative_direction: 'Express the existing strategy', choice_reason: null }, decided_by: 'u1', decided_at: '2026-12-09T11:05:00Z' } },
];
const run = (s: IncumbentSource, b: ReturnType<typeof baseline> | null = baseline()) => assembleIncumbent({ source: s, session, baseline: b, version: 3, brandId: 'marlowe-motor-company', producedAt: '2026-12-10T00:00:00Z' });

describe('assembling the existing-strategy state from saved records', () => {
  it('computes the verdict before any decision, and produces no report or outputs yet', () => {
    const a = run(source());
    expect(a.computed).toMatchObject([{ market: 'UK', verdict: 'Keep' }]);
    expect(a).toMatchObject({ best_alternative_composite: 68, strongest: { smp: 'BG one', pressure_test_verdict: 'VALIDATED' }, brand_fit_saved: true, report: null, outputs: null, overallDraft: { position: 'Viable everywhere' } });
  });
  it('the existing strategy is never its own comparator', () => expect(run(source()).strongest!.smp).not.toBe(line));
  it('without the saved assessment it is Insufficient evidence, never a guess', () => { const a = run(source(), null); expect(a.computed[0]!.verdict).toBe('Insufficient evidence'); expect(a.brand_fit_saved).toBe(false); expect(a.missing[0]).toContain('Assessment of the existing strategy'); });
  it('a rating whose items no longer exist is not trusted', () => { const a = run(source({ ratings: [{ market: 'UK', created_at: 'x', checks: [{ check: 'V', result: 'pass', finding: 'f', item_ids: ['GONE'] }] }] })); expect(a.executions[0]!.rating).toBe('Insufficient evidence'); });
  it('a global scope is assessed as one market', () => { const s = source(); (s.record as Record<string, unknown>)['scope'] = { kind: 'global' }; expect(run(s).markets).toEqual(['Global']); });
  it('after reveal and decision, builds the report and four outputs with names, version and no internal terms or document content', () => {
    const a = run(source({ decisions: decided }));
    expect(a.report).toMatchObject({ output_id: 'stage16.strategy_verdict', run_id: session.id, run_version: 3 });
    expect(a.report!.markdown).toContain('Decided by Adrian Pritchard on 2026-12-09.');
    expect(a.report!.markdown).toContain('Execution was judged on 3 of 9 consistency checks');
    expect(internalTerms(a.report!.markdown)).toEqual([]);
    expect(Object.keys(a.outputs!)).toEqual(['incumbent.verdict', 'incumbent.comparison', 'incumbent.execution', 'incumbent.decision']);
    expect(a.outputs!['incumbent.verdict'].metadata).toMatchObject({ run_version: 3, analysis_type: 'validate', contract_version: '1.1' });
    expect(documentLeaks(a.outputs, `Strategy deck. ${line} We will invest forty million pounds in retail theatre across the northern region.`, line)).toEqual([]);
  });
  it('exposes the verdict page on its own, for the Executive Summary added field', () => { const a = run(source({ decisions: decided })); expect(a.verdict_page).toContain('## Verdict'); expect(a.report!.markdown).toContain(a.verdict_page!); expect(run(source()).verdict_page).toBeNull(); });
  it('same saved records give the same report', () => expect(run(source({ decisions: decided })).report!.markdown).toBe(run(source({ decisions: decided })).report!.markdown));
  it('a decision without the reveal produces nothing', () => expect(run(source({ decisions: decided.slice(1) })).report).toBeNull());
  const continued = [...decided, { kind: 'creative_continuation', created_at: '2026-12-09T12:00:00Z', payload: { proposition: line, original_version: 3, new_version: 4 } }];
  const at = (version: number) => assembleIncumbent({ source: source({ decisions: continued }), session, baseline: baseline(), version, brandId: 'marlowe-motor-company', producedAt: '2026-12-10T00:00:00Z' });
  it('continue to creative: the creative version carries the flag; the original version and its report are unchanged', () => {
    const before = run(source({ decisions: decided })), original = at(3), creative = at(4);
    expect(original.report!.markdown).toBe(before.report!.markdown);
    expect(original.outputs!['incumbent.decision'].creative_continued).toBe(false);
    expect(creative.outputs!['incumbent.decision'].creative_continued).toBe(true);
    // The verdict report stays at the original version even when read from the creative version.
    expect(creative.report).toMatchObject({ run_version: 3 });
    expect(creative.report!.markdown).toBe(before.report!.markdown);
  });
  it('decisions made for an earlier selection are history, not the current state', () => { const a = assembleIncumbent({ source: source({ decisions: decided }), session: { ...session, checkpoint_c_confirmed_at: '2026-12-09T15:00:00Z' }, baseline: baseline(), version: 3, brandId: 'm', producedAt: 'x' }); expect(a.reveal).toBeNull(); expect(a.decision).toBeNull(); expect(a.report).toBeNull(); });
  it('a pack item takes its reading from BG (latest wins), never from the pack', () => {
    const s = source(); (s.items[0] as Record<string, unknown>)['stance'] = 'not_assessed'; (s.items[0] as Record<string, unknown>)['element'] = '';
    expect(run(s).items[0]).toMatchObject({ stance: 'not_assessed', reading_set_by: null });
    expect(run(s).executions[0]!.rating).toBe('Insufficient evidence');
    const read = run({ ...s, stances: [{ item_ref: 'UK-1', element: 'territory', stance: 'supports', set_by: 'adapter', created_at: '2026-12-09T09:00:00Z' }, { item_ref: 'UK-1', element: 'proposition', stance: 'contradicts', set_by: 'reviewer', created_at: '2026-12-09T09:30:00Z' }] });
    expect(read.items[0]).toMatchObject({ stance: 'contradicts', element: 'proposition', reading_set_by: 'reviewer' });
  });
});

describe('a report is produced for every Stage 13 outcome on the existing strategy', () => {
  const section5 = { mode: 'GUARDRAILS', items: [] };
  const at13 = (verdict: string | null, extra: IncumbentSource['decisions'] = [], o: Record<string, unknown> = {}) => assembleIncumbent({ source: source({ decisions: [...decided, ...extra] }), session: { ...session, selected_smp: line, stage_13_output: 'Saved', stage_13_structured: verdict ? { verdict, section5 } : null, ...o }, baseline: baseline(), version: 3, brandId: 'marlowe-motor-company', producedAt: '2026-12-10T00:00:00Z' });
  const reviewRow = (result: string, at = '2026-12-09T11:00:00Z') => ({ kind: 'brand_fit_review', created_at: '2026-12-09T12:30:00Z', payload: { result, reason: 'Service standard approved.', reviewed_by: 'u1', reviewed_at: '2026-12-09T12:30:00Z', selection_confirmed_at: at } });
  for (const verdict of ['CONFIRMED — PROCEED', 'CONFIRMED WITH ADJUSTMENTS — PROCEED', 'HUMAN REVIEW REQUIRED', 'RETURN TO STAGE 12 — RESELECT SMP']) {
    it(`${verdict}: report, verdict page and four outputs are produced`, () => { const a = at13(verdict); expect(a.unresolved).toBeNull(); expect(a.report!.markdown).toContain('# Strategy Verdict Report'); expect(a.verdict_page).toContain('## Verdict'); expect(Object.keys(a.outputs!)).toHaveLength(4); expect(internalTerms(a.report!.markdown)).toEqual([]); });
  }
  it('no saved Stage 13 result: the report is still produced', () => expect(at13(null, [], { stage_13_output: null }).report).not.toBeNull());
  it('HUMAN REVIEW REQUIRED: the verdict line reads "Held: human review required" and no verdict is stated', () => {
    const a = at13('HUMAN REVIEW REQUIRED');
    expect(a.held).toBe(true);
    expect(a.verdict_page).toContain('**Verdict: Held: human review required.**');
    expect(a.verdict_page).not.toContain('Verdict: **Keep**');
    expect(a.verdict_page).toContain('| UK | Held: human review required | Keep |');
    expect(a.report!.markdown).toContain('Brand-fit result: not yet recorded by the reviewer.');
    expect(a.outputs!['incumbent.verdict'].data).toMatchObject({ held: true, verdict_line: 'Held: human review required' });
  });
  it('the other three outcomes are never shown as held', () => { for (const v of ['CONFIRMED — PROCEED', 'CONFIRMED WITH ADJUSTMENTS — PROCEED', 'RETURN TO STAGE 12 — RESELECT SMP']) { const a = at13(v); expect(a.held).toBe(false); expect(a.report!.markdown).not.toContain('Held: human review required'); } });
  it('once the reviewer records "Brand fit confirmed", the hold lifts and the normal rule gives the verdict, with the result on the record', () => {
    const a = at13('HUMAN REVIEW REQUIRED', [reviewRow('Brand fit confirmed')]);
    expect(a.held).toBe(false);
    expect(a.verdict_page).toContain('Verdict: **Keep**');
    expect(a.verdict_page).not.toContain('**Verdict: Held');
    expect(a.report!.markdown).toContain('Brand-fit result: Brand fit confirmed, recorded by Adrian Pritchard on 2026-12-09. Reason: Service standard approved.');
  });
  it('once the reviewer records "Brand fit failed", the normal rule returns Replace and the earlier decision stays on the record', () => {
    const a = at13('HUMAN REVIEW REQUIRED', [reviewRow('Brand fit failed')]);
    expect(a.computed[0]!.verdict).toBe('Replace');
    expect(a.verdict_page).toContain('Verdict: **Replace**');
    expect(a.verdict_page).toContain('**Overall position: Not viable.**');
    expect(a.report!.markdown).toContain('the decision recorded before it was Keep');
    expect(a.outputs!['incumbent.verdict'].data['markets']).toMatchObject([{ verdict: 'Replace', earlier_decision: 'Keep', held: false }]);
  });
  it('a brand-fit result recorded for an earlier selection does not lift the hold', () => expect(at13('HUMAN REVIEW REQUIRED', [reviewRow('Brand fit confirmed', '2026-12-01T00:00:00Z')]).held).toBe(true));
  it('Stage 13 on an alternative never holds the verdict on the existing strategy', () => expect(at13('HUMAN REVIEW REQUIRED', [], { selected_smp: 'BG one' }).held).toBe(false));
  it('where the saved record is missing, the saved Stage 13 answer is read and the verdict uses it', async () => {
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(new URL('../fixtures/stage13-saved-turnaround.txt', import.meta.url), 'utf8');
    const a = at13(null, [], { stage_13_output: text });
    expect(a.brand_fit_hold).toMatchObject({ stage13_verdict: 'HUMAN REVIEW REQUIRED' });
    expect(a.verdict_page).toContain('**Verdict: Held: human review required.**');
  });
});
