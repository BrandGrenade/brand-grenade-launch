// Headroom and Turnaround sections of the Strategy Verdict Report, and the guardrails carried into
// creative, read from the run's saved mode summary (bg_exploration_assessments.outputs). Pure: nothing
// is generated or reworded here; a part that was not saved is reported as missing, never filled in.
type Row = Record<string, unknown>;
const data = (outputs: unknown, id: string) => ((outputs as Row | null)?.[id] as { data?: Row } | undefined)?.data ?? null;
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

export type HeadroomSection = { band: string; conditions: string[]; risks: string[] };
export type TurnaroundSection = { demand: { market: string; state: string }[]; fix_first: { type: string; priority: string; fix: string | null; team: string | null }[]; non_brand_causes: string[] };

export function headroomSection(outputs: unknown): HeadroomSection | null {
  const band = data(outputs, 'headroom.potential')?.['band'];
  if (typeof band !== 'string' || !band) return null;
  return { band, conditions: strings(data(outputs, 'headroom.conditions')?.['conditions']), risks: strings(data(outputs, 'headroom.risks')?.['risks']) };
}
export function turnaroundSection(outputs: unknown): TurnaroundSection | null {
  const markets = data(outputs, 'turnaround.classification')?.['markets'];
  const findings = data(outputs, 'turnaround.fix_first')?.['findings'];
  if (!Array.isArray(markets) || !Array.isArray(findings)) return null;
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  const nonBrand = (data(outputs, 'turnaround.non_brand_factors')?.['findings'] as Row[] | undefined) ?? [];
  return {
    demand: (markets as Row[]).map((m) => ({ market: String(m['market'] ?? ''), state: String(m['state'] ?? 'Insufficient evidence') })),
    fix_first: (findings as Row[]).map((f) => ({ type: String(f['type'] ?? ''), priority: String(f['priority'] ?? ''), fix: s(f['brand_fix']), team: s(f['team']) })),
    non_brand_causes: nonBrand.filter((f) => f['type'] === 'commercial problem').map((f) => s(f['supported_conclusion']) ?? s(f['team']) ?? 'a commercial factor').filter((x, i, a) => a.indexOf(x) === i),
  };
}

// ── Guardrails carried into creative (brief steps 16 and 17) ────────────────
export const GUARDRAIL_CHECK_NAME = 'Honours the Headroom conditions / Turnaround fix-first' as const;
export type Guardrails = { mode: 'headroom' | 'turnaround' | 'validate'; constraints: { kind: 'condition' | 'risk' | 'fix_first_brand' | 'fix_first_execution'; text: string }[]; creative_direction: string; proposition: string; verdict: string };

export function buildGuardrails(a: { mode: Guardrails['mode']; headroom: HeadroomSection | null; turnaround: TurnaroundSection | null; executionFixFirst: { market: string; fix: string }[]; creativeDirection: string; proposition: string; verdict: string }): Guardrails {
  const constraints: Guardrails['constraints'] = [];
  if (a.mode === 'headroom' && a.headroom) { for (const c of a.headroom.conditions) constraints.push({ kind: 'condition', text: c }); for (const r of a.headroom.risks) constraints.push({ kind: 'risk', text: r }); }
  if (a.mode === 'turnaround' && a.turnaround) for (const f of a.turnaround.fix_first) if (f.type === 'brand problem' && f.fix) constraints.push({ kind: 'fix_first_brand', text: `${f.priority}: ${f.fix}` });
  for (const f of a.executionFixFirst) constraints.push({ kind: 'fix_first_execution', text: `${f.market}: ${f.fix}` });
  return { mode: a.mode, constraints, creative_direction: a.creativeDirection, proposition: a.proposition, verdict: a.verdict };
}
/** Appended to every creative-stage call (Stage 13B onwards) on a continued run: mandatory, never optional context. */
export function guardrailsBlock(g: Guardrails): string {
  const lines = g.constraints.map((c, i) => `${i + 1}. [${c.kind === 'condition' ? 'Headroom condition' : c.kind === 'risk' ? 'Headroom risk' : c.kind === 'fix_first_brand' ? 'Turnaround fix-first: brand' : 'Fix-first: execution'}] ${c.text}`);
  return `\n[CREATIVE CONTINUATION — MANDATORY CONSTRAINTS]\nApproved proposition (unchanged): ${g.proposition}\nVerdict: ${g.verdict}. Creative direction: ${g.creative_direction}.\n${lines.length ? `The work MUST honour every constraint below. A breach fails clearance.\n${lines.join('\n')}` : 'No conditions, risks or fix-first items were recorded for this run.'}\n`;
}
/** The added consistency check (it can fail the clearance). Appended to the Stage 15 call on a continued run; the nine existing checks are untouched. */
export function guardrailCheckInstruction(g: Guardrails): string {
  return `\nADDITIONAL CHECK 10 — ${GUARDRAIL_CHECK_NAME.toUpperCase()}: test every creative output against each mandatory constraint listed above. Report it on its own line, exactly in this form: "CHECK 10 — ${GUARDRAIL_CHECK_NAME}: PASS" or "CHECK 10 — ${GUARDRAIL_CHECK_NAME}: FAIL — <constraint breached and where>". A FAIL on this check fails the clearance, whatever the other checks return: the PIPELINE CLEARANCE DECLARATION must then be PENDING RESOLUTION.\n`;
}
/** Reads the added check from saved Stage 15 text. Missing or ambiguous is never read as a pass. */
export function guardrailCheckResult(stage15Output: string): { result: 'pass' | 'fail' | 'not_reported'; detail: string | null } {
  const hits = [...stage15Output.matchAll(/CHECK 10\s*[—–-]\s*Honours the Headroom conditions \/ Turnaround fix-first\s*:\s*\**\s*(PASS|FAIL)\b\**([^\n]*)/gi)];
  const results = new Set(hits.map((h) => h[1]!.toUpperCase()));
  if (results.size !== 1) return { result: 'not_reported', detail: null };
  return results.has('FAIL') ? { result: 'fail', detail: hits[0]![2]!.replace(/^[\s—–-]+/, '').trim() || null } : { result: 'pass', detail: null };
}
/** Non-blocking warning before continuing a Turnaround run where non-brand causes dominate. */
export function creativeWarning(t: TurnaroundSection | null): string | null {
  if (!t) return null;
  const nonBrand = t.fix_first.filter((f) => f.type === 'commercial problem').length, brand = t.fix_first.filter((f) => f.type === 'brand problem').length;
  if (!nonBrand || nonBrand <= brand) return null;
  return `Creative will not fix: ${t.non_brand_causes.length ? t.non_brand_causes.join('; ') : 'the commercial causes recorded for this run'}`;
}
