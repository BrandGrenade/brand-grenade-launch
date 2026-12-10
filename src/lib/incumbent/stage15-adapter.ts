// Adapter: applies the Strategic Consistency Audit check DEFINITIONS (quoted
// word for word from stage15-prompt.ts, which is not edited) to public
// in-market items against the client's confirmed strategy. The audit was
// built for BG creative against an approved BG strategy, so checks that need
// pipeline-only inputs are reported "not_assessable" instead of being guessed.
import { z } from 'zod';
import { STAGE_15_SYSTEM_PROMPT } from '../stage15-prompt';
import type { CheckFinding, MarketItem } from './rules';

export const PUBLIC_ITEM_CHECKS = [
  { n: 1, plain: 'Derivation', plain_note: 'each public item follows from the strategy', definition: 'DERIVATION CHAIN INTEGRITY — every output derivable from upstream stages', assessable: true, mapping: 'output = each public item; upstream = the confirmed strategy statement' },
  { n: 2, plain: 'Constraint integrity', plain_note: 'needs our own constraint set, which a client strategy does not have', definition: 'CONSTRAINT INTEGRITY — selected SMP traceable to its constraint set; creative territory honours boundary conditions', assessable: false, mapping: 'needs the BG constraint set, which a client strategy does not have' },
  { n: 3, plain: 'Overlap between propositions', plain_note: 'concerns only the set of alternatives we generate', definition: 'SMP OVERLAP CHECK — final SMP set diverges; Stage 9 divergence holds through downstream', assessable: false, mapping: 'concerns the BG proposition set only' },
  { n: 4, plain: 'Category convention contamination', plain_note: 'needs category exclusion zones defined for this strategy', definition: 'CATEGORY CONVENTION CONTAMINATION — CMM Forbidden Zones not re-entered downstream', assessable: false, mapping: 'needs BG category forbidden zones for this strategy' },
  { n: 5, plain: 'Brand fit consistency', plain_note: 'needs approved brand-fit conditions and our own creative work', definition: 'BRAND FIT CONSISTENCY — Stage 13 conditions honoured across Stages 14, 14B, 14C', assessable: false, mapping: 'needs approved brand-fit conditions and BG creative stages' },
  { n: 6, plain: 'Differentiation from reference work', plain_note: 'concerns only our own creative references', definition: 'STRL DIFFERENTIATION — Stage 14 not drifted toward STRL references', assessable: false, mapping: 'concerns BG creative references only' },
  { n: 7, plain: 'Language compliance', plain_note: "our banned-word list governs our own writing, not a client's public work", definition: 'LANGUAGE COMPLIANCE — no poison words anywhere in the pipeline output', assessable: false, mapping: "the banned list governs BG's own writing, not a client's public work" },
  { n: 8, plain: 'Voice consistency', plain_note: 'tone and register compared across channels and over time', definition: 'VOICE CONSISTENCY AUDIT — tone and register across pipeline outputs match the brand voice', assessable: true, mapping: 'pipeline outputs = public items, compared with each other across channels and over time' },
  { n: 9, plain: 'Specificity', plain_note: 'each claim is specific to this brand, category and moment', definition: 'SPECIFICITY AUDIT — every substantive claim irreplaceably specific to this brand, category, and moment', assessable: true, mapping: 'claims = what each public item says' },
] as const;
/** Client-facing statement of how execution was judged: which checks applied and which could not. */
export function checksCoverage() {
  const used = PUBLIC_ITEM_CHECKS.filter((c) => c.assessable), not = PUBLIC_ITEM_CHECKS.filter((c) => !c.assessable);
  return { total: PUBLIC_ITEM_CHECKS.length, assessed: used.map((c) => ({ name: c.plain, note: c.plain_note })), not_assessable: not.map((c) => ({ name: c.plain, reason: c.plain_note })) };
}
const DRIFT_RULE = STAGE_15_SYSTEM_PROMPT.slice(STAGE_15_SYSTEM_PROMPT.indexOf('DRIFT vs PRODUCTIVE EVOLUTION'), STAGE_15_SYSTEM_PROMPT.indexOf('PRODUCTIVE EVOLUTION —') + 160).split('\n').slice(0, 3).join('\n');

export function buildAdapterSystem(): string {
  return `You apply existing audit check definitions to public in-market items for one market, against the brand owner's confirmed strategy statement. Do not judge whether the strategy is good. Do not reword the strategy. Judge only whether the items express it consistently.\n\nCHECK DEFINITIONS (unchanged):\n${PUBLIC_ITEM_CHECKS.filter((c) => c.assessable).map((c) => `${c.n}. ${c.definition}\n   Applied here as: ${c.mapping}.`).join('\n')}\n\n${DRIFT_RULE}\n\nReturn ONLY JSON: {"checks":[{"n":1,"result":"pass|fail","finding":"one sentence","item_ids":["..."]}]}. One entry per check listed. A "fail" must name the items it rests on. Use only the item ids supplied.\n\nAlso add "items":[{"id":"<item id>","element":"proposition|territory|positioning statement","stance":"supports|contradicts"}] with one entry for EVERY item supplied: which element of the confirmed strategy the item relates to, and whether it supports or contradicts it. This reading is yours; the research pack never states it.`;
}
export function buildAdapterMessage(a: { statement: string; market: string; items: MarketItem[] }): string {
  return `CONFIRMED STRATEGY STATEMENT (as written):\n${a.statement}\n\nMARKET: ${a.market}\n\nPUBLIC ITEMS:\n${a.items.map((i) => `- id ${i.id} | ${i.channel} | published ${i.published_on.slice(0, 10)} | ${i.url} | ${i.stance === 'not_assessed' ? 'not yet read against the strategy' : `${i.stance} "${i.element}"`}${'claim' in i ? ` | ${(i as { claim?: string }).claim ?? ''}` : ''}`).join('\n')}`;
}
const Result = z.object({ checks: z.array(z.object({ n: z.number().int(), result: z.enum(['pass', 'fail']), finding: z.string().min(1), item_ids: z.array(z.string()) })) });
/** Every check comes back: assessed ones from the model, the rest as not_assessable. Unknown item ids are refused. */
export function parseAdapterResult(raw: string, items: MarketItem[]): CheckFinding[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('INCUMBENT_ADAPTER_UNREADABLE');
  const parsed = Result.parse(JSON.parse(m[0]));
  const ids = new Set(items.map((i) => i.id));
  return PUBLIC_ITEM_CHECKS.map((c) => {
    const name = c.definition.split(' — ')[0]!;
    if (!c.assessable) return { check: name, result: 'not_assessable' as const, finding: c.mapping, item_ids: [] };
    const r = parsed.checks.find((x) => x.n === c.n);
    if (!r) throw new Error(`INCUMBENT_ADAPTER_CHECK_MISSING: ${name}`);
    if (r.item_ids.some((id) => !ids.has(id))) throw new Error(`INCUMBENT_ADAPTER_UNKNOWN_ITEM: ${name}`);
    if (r.result === 'fail' && !r.item_ids.length) throw new Error(`INCUMBENT_ADAPTER_FINDING_WITHOUT_ITEMS: ${name}`);
    return { check: name, result: r.result, finding: r.finding, item_ids: r.item_ids };
  });
}

const Readings = z.object({ items: z.array(z.object({ id: z.string(), element: z.string().trim().min(1), stance: z.enum(['supports', 'contradicts']) })).default([]) });
/** The adapter's own reading of each item against the confirmed strategy. Every supplied item must be read; unknown ids are refused. */
export function parseAdapterReadings(raw: string, items: MarketItem[]): { id: string; element: string; stance: 'supports' | 'contradicts' }[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('INCUMBENT_ADAPTER_UNREADABLE');
  const parsed = Readings.parse(JSON.parse(m[0]));
  const ids = new Set(items.map((i) => i.id));
  if (parsed.items.some((x) => !ids.has(x.id))) throw new Error('INCUMBENT_ADAPTER_UNKNOWN_ITEM: item readings');
  const missing = items.filter((i) => !parsed.items.some((x) => x.id === i.id)).map((i) => i.id);
  if (missing.length) throw new Error(`INCUMBENT_ADAPTER_READING_MISSING: ${missing.join(', ')}`);
  return parsed.items;
}
