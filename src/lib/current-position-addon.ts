import { effectiveDerivation } from './validate-mode';
import { currentPositionLabel } from './current-position-label';
import { Stage10Schema, Stage10CurrentPositionSchema, Stage11CurrentPositionSchema, Stage13CurrentPositionSchema } from './structured-output';
import { computeWeightedComposite, evaluateStage10Verdict } from './stage12-filter';

export const BASELINE_STAGES = ['10', '11', '13'] as const;
export type BaselineStage = typeof BASELINE_STAGES[number];
export const BASELINE_ERRORS = {
  evidence: 'BASELINE_PROPOSITION_EVIDENCE_INSUFFICIENT', validation: 'BASELINE_RESULT_CONTRACT_FAILED',
  save: 'BASELINE_STRUCTURED_SAVE_FAILED', source: 'BASELINE_SOURCE_VERSION_CHANGED', generation: 'BASELINE_GENERATION_FAILED',
} as const;

export function parseBaseline(stage: BaselineStage, raw: string, line: string, manifest: Record<string, unknown>) {
  const block = raw.includes('<<<STRUCTURED_JSON') ? raw.split('<<<STRUCTURED_JSON')[1]?.split('>>>')[0] : raw;
  const parsed = parseJsonClosingBraces((block ?? '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim());
  const derivation = effectiveDerivation(manifest.derivation_label, { source: manifest.proposition_source, date: manifest.proposition_source_date, quote: manifest.proposition_source_quote });
  const evidenceLabel = currentPositionLabel({ source_manifest: manifest });
  const envelope = { status: 'scored', line, evidence_label: evidenceLabel, proposition_source_label: evidenceLabel,
    source: typeof manifest.proposition_source === 'string' ? manifest.proposition_source : 'Specified saved research; see source_manifest',
    source_date: typeof manifest.proposition_source_date === 'string' ? manifest.proposition_source_date : null,
    is_current: true, excluded_from_selection: true, derivation_label: derivation === 'unverified' ? 'BG-derived' : derivation,
    subject_brand: String(manifest.subject_brand ?? ''), source_manifest: manifest };
  if (stage === '10') {
    const row = Stage10Schema.shape.scores.element.parse(parsed);
    if (row.smp !== line) throw new Error('Baseline proposition was changed');
    if (row.competitive_impossibility.score < 10 && !row.competitive_impossibility.competitor) throw new Error('Named competitor required');
    if (row.clean_air.score < 8 && !row.clean_air.occupier) throw new Error('Named occupier required');
    const dims = { fame: row.fame.score, truthStrength: row.truth_strength.score, competitiveImpossibility: row.competitive_impossibility.score,
      brandPermission: row.brand_permission.score, cleanAir: row.clean_air.score, commercialPrecedent: row.commercial_precedent.score };
    const verdict = evaluateStage10Verdict(dims);
    const result = { ...row, ...envelope, composite: computeWeightedComposite(dims), code_verdict: verdict.verdict, code_verdict_reason: verdict.reason,
      deltas: [], comparison_note: 'No cross-brand delta: alternative comparisons require version-matched evidence for the same subject brand.' };
    Stage10CurrentPositionSchema.parse(result); return result;
  }
  // Known Stage 13 slip: a missing brace nests most_vulnerable inside credibility. Hoist only that named key.
  const p13 = parsed as { credibility?: Record<string, unknown>; most_vulnerable?: unknown };
  if (stage === '13' && p13?.credibility && p13.most_vulnerable === undefined && typeof p13.credibility.most_vulnerable === 'string') {
    const { most_vulnerable, ...credibility } = p13.credibility; p13.credibility = credibility; p13.most_vulnerable = most_vulnerable;
  }
  const result: Record<string, unknown> = { ...(parsed as object), ...envelope };
  if (stage === '11') {
    if (result.smp !== line) throw new Error('Baseline proposition was changed');
    Stage11CurrentPositionSchema.parse(result);
  } else Stage13CurrentPositionSchema.parse(result);
  return result;
}

export function terminalBaselineError(message: string) {
  return /\b40[123]\b|credit|payment|required consent|denied|refusal|refused/i.test(message);
}

/** Each time a person restarts a stopped assessment it gets three fresh tries, numbered on from the saved history; earlier attempts (out of credit, unreadable answers) are kept but never block the restart. */
export function baselineAttemptPlan(previous: { attempt: number }[], budget = 3) {
  const next = previous.reduce((m, a) => Math.max(m, Number(a.attempt) || 0), 0) + 1;
  return { next, last: next + budget - 1 };
}

export function baselineAtVersion(jobs: Record<string, unknown>[], version: number) {
  return jobs.filter(j => j.status === 'complete' && typeof j.published_version === 'number' && j.published_version <= version)
    .sort((a,b) => Number(b.published_version)-Number(a.published_version))[0] ?? null;
}
/** Parses JSON; if the only defect is missing closing braces/brackets at the very end, appends them. Never alters content. */
export function parseJsonClosingBraces(text: string): unknown {
  try { return JSON.parse(text); } catch (first) {
    const stack: string[] = []; let inStr = false, esc = false;
    for (const ch of text) {
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true; else if (ch === '{') stack.push('}'); else if (ch === '[') stack.push(']');
      else if (ch === '}' || ch === ']') { if (stack.pop() !== ch) throw first; }
    }
    if (inStr || !stack.length) throw first;
    return JSON.parse(text + stack.reverse().join(''));
  }
}
