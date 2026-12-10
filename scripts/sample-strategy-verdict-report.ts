// Builds a sample Strategy Verdict Report from TEST DATA (Marlowe Motor Company, the practice client).
// Usage: bun scripts/sample-strategy-verdict-report.ts > sample.md
import * as R from '../src/lib/incumbent/rules';
import { buildVerdictReport, type ReportInput } from '../src/lib/incumbent/report';

const line = 'Marlowe builds cars for people who would rather keep one than replace it.';
const d = (score: number, justification: string) => ({ score, justification });
const base = { status: 'scored', line, evidence_label: 'Client-supplied', source: 'Marlowe Brand Platform 2025', source_date: '2025-03-01', is_current: true, excluded_from_selection: true };
const t = (result: string) => ({ result, rationale: 'Test data' });
const baseline = {
  '10': { ...base, smp: line, field_name: 'Current', fame: d(6, 'Test data'), truth_strength: d(8, 'Test data'), competitive_impossibility: { ...d(7, 'Test data'), competitor: 'Test rival', competitor_claim: 'Test claim' }, brand_permission: { ...d(8, 'Test data'), evidence: 'Test data' }, clean_air: { ...d(6, 'Test data'), occupier: 'Test rival', occupying_claim: 'Test claim' }, commercial_precedent: { ...d(6, 'Test data'), precedents: [] }, composite: 64.5, code_verdict: 'PASS', code_verdict_reason: '', deltas: [] },
  '11': { ...base, smp: line, field_name: 'Current', iconic_tier: false, tests: { T1: t('HOLDS'), T2: t('HOLDS'), T3: t('HOLDS'), T4: t('HOLDS'), T5: { ...t('HOLDS'), counter_line: 'Test', classification: 'UNCERTAIN' }, T6: t('HOLDS'), T7: { ...t('HOLDS'), misreading: 'None', guard_rail: 'Proof' }, T8: { result: 'N/A', rationale: null } }, verdict: 'VALIDATED', fatal: [], flags: [], exposure_note: null, strategic_note: null, rewrite: null, iconic_final: 'N/A' },
  '13': { ...base, credibility: { product_truth_alignment: d(8, 'Test data'), audience_permission: d(7, 'Test data'), tonal_compatibility: d(7, 'Test data'), behavioural_capacity: d(6, 'Test data'), cultural_authority: d(6, 'Test data'), historical_consistency: d(8, 'Test data') }, most_vulnerable: 'behavioural_capacity' },
};
const strongestComposite = 70;
R.requireBrandFitBeforeDecision(baseline);
const strategy = R.strategyResult({ baseline, bestAlternativeComposite: strongestComposite });
const CH = ['campaigns', 'website', 'social', 'press'];
const log = (market: string, found: number[]): R.SearchLogEntry[] => CH.map((channel, i) => ({ market, channel, searched_on: '2026-12-08', query: `Marlowe Motor Company ${channel} ${market}`, items_found: found[i]!, completed: true, period_months: 24 }));
const uk = [
  ['MMC-UK-01', 'campaigns', '2025-02-10', 'supports', 'proposition', 'TV film "Third owner" shows one car passed down a family.'],
  ['MMC-UK-02', 'website', '2025-05-02', 'supports', 'proposition', 'Homepage headline: "Built to be kept."'],
  ['MMC-UK-03', 'social', '2025-08-19', 'contradicts', 'proposition', 'Paid social pushes a 24-month upgrade plan.'],
  ['MMC-UK-04', 'press', '2025-11-04', 'supports', 'territory', 'Trade interview: ten-year parts guarantee announced.'],
  ['MMC-UK-05', 'campaigns', '2026-03-15', 'contradicts', 'proposition', 'Spring sale film: "New plate, new Marlowe."'],
  ['MMC-UK-06', 'website', '2026-06-21', 'supports', 'proposition', 'Owner stories page features cars over 200,000 miles.'],
  ['MMC-UK-07', 'social', '2026-09-30', 'supports', 'territory', 'Organic series on servicing and repair.'],
] as const;
const items = uk.map(([id, channel, published_on, stance, element, claim], i) => ({ id, market: 'United Kingdom', channel, published_on, url: `https://example.com/test-data/marlowe/uk/${i + 1}`, retrieved_on: '2026-12-08', element, stance, label: 'verified', claim }));
const checks: R.CheckFinding[] = [
  { check: 'DERIVATION CHAIN INTEGRITY', result: 'fail', finding: 'Two paid items promote replacing the car on a short cycle, which does not follow from a strategy about keeping it.', item_ids: ['MMC-UK-03', 'MMC-UK-05'] },
  { check: 'VOICE CONSISTENCY AUDIT', result: 'pass', finding: 'Tone is consistent across channels.', item_ids: ['MMC-UK-01', 'MMC-UK-02'] },
  { check: 'SPECIFICITY AUDIT', result: 'pass', finding: 'Claims are specific to the brand.', item_ids: ['MMC-UK-04'] },
  ...['CONSTRAINT INTEGRITY', 'SMP OVERLAP CHECK', 'CATEGORY CONVENTION CONTAMINATION', 'BRAND FIT CONSISTENCY', 'STRL DIFFERENTIATION', 'LANGUAGE COMPLIANCE'].map((check) => ({ check, result: 'not_assessable' as const, finding: '', item_ids: [] })),
];
const enactment: { market: string; enactment: R.Enactment }[] = [{ market: 'United Kingdom', enactment: 'Fully used' }, { market: 'Australia', enactment: 'Partly used' }];
const execs = [
  R.executionRating({ market: 'United Kingdom', log: log('United Kingdom', [2, 2, 2, 1]), items, checks, declared: R.declaredEnactment('United Kingdom', enactment) }),
  R.executionRating({ market: 'Australia', log: log('Australia', [0, 0, 0, 0]), items: [], checks: null, declared: R.declaredEnactment('Australia', enactment) }),
];
const markets = execs.map((execution) => { const computed = R.marketVerdict(strategy, execution); const dec = R.decideMarket(computed, { confirm: true }); return { computed, execution, decided: dec.decided, overridden: dec.overridden, reason: dec.reason }; });
const overall = R.draftOverall(markets.map((m) => ({ market: m.computed.market, verdict: m.decided })));
const governing = markets[0]!.decided;
const input: ReportInput = {
  runId: '00000000-0000-4000-8000-000000000001', version: 1, brand: 'Marlowe Motor Company (test data)', brandId: 'marlowe-motor-company', mode: 'validate', producedAt: '2026-12-10T00:00:00.000Z',
  record: { statement: line, structured: { proposition: line, territory: 'Ownership that lasts', positioning_statement: null }, level: 'Brand platform', scope: { kind: 'markets', markets: ['United Kingdom', 'Australia'] }, citation: { title: 'Marlowe Brand Platform 2025', owner: 'Marlowe Motor Company', date: '2025-03-01', file_hash: 'sha256:test-data-not-a-real-file' }, confirmed_by: 'Adrian Pritchard', confirmed_at: '2026-12-08T09:30:00.000Z', enactment },
  strategy, baseline,
  strongest: { smp: 'The car you stop shopping for.', scores: { fame: d(8, ''), truth_strength: d(7, ''), competitive_impossibility: d(7, ''), brand_permission: d(8, ''), clean_air: d(7, ''), commercial_precedent: d(7, '') }, composite: strongestComposite, pressure_test_verdict: 'VALIDATED' },
  markets, items, confidence: 'Moderate. Strategy assessment is complete; in-market evidence is public sources only.', missing: ['Sales and retention data by market', 'Internal brand guidelines for Australia'],
  decision: { blind_pick: 'The car you stop shopping for.', blind_pick_at: '2026-12-09T11:00:00.000Z', blind_pick_by: 'Adrian Pritchard', blind_pick_was_incumbent: false, revealed_at: '2026-12-09T11:02:00.000Z', revealed_by: 'Adrian Pritchard', decided_by: 'Adrian Pritchard', decided_at: '2026-12-09T11:20:00.000Z',
    overall: { position: overall.position, drafted: overall.position, amended: false, reasons: overall.reasons, exceptions: overall.exceptions }, governing_verdict: governing, proceeding: R.handover({ verdict: governing, incumbent: line }), stronger_alternative_decision: null },
};
console.log(buildVerdictReport(input).markdown);
