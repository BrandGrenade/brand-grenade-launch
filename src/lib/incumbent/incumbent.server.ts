// Server-side reads and the one model call for the existing-strategy ("Incumbent") flow.
// Reads go through the caller's own access (RLS); nothing here touches the uploaded document.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { baselineAtVersion } from '../current-position-addon';
import { brandId } from '../access/foundations';
import { assembleIncumbent, type IncumbentSource } from './assemble';
import { buildAdapterMessage, buildAdapterSystem, parseAdapterResult } from './stage15-adapter';
import { executionRating, declaredEnactment, type Enactment, type MarketItem } from './rules';

type Sb = SupabaseClient<Database>;
type Row = Record<string, unknown>;

/** Saved records for a run's existing strategy, or null when the run has none. Never selects the document. */
export async function loadIncumbentSource(sb: Sb, sessionId: string): Promise<IncumbentSource | null> {
  const { data: record, error } = await sb.from('incumbent_records').select('id,statement,structured,level,scope,citation,enactment,confirmed_by,confirmed_at,corrected_from_source,document_deleted_at').eq('session_id', sessionId).maybeSingle();
  if (error) throw new Error(`INCUMBENT_RECORD_READ_FAILED: ${error.message}`);
  if (!record) return null;
  const [items, log, ratings, decisions] = await Promise.all([
    sb.from('incumbent_market_items').select('ref,market,channel,published_on,url,retrieved_on,element,stance,claim,label,evidence_type,origin').eq('record_id', record.id).order('published_on'),
    sb.from('incumbent_search_log').select('market,channel,searched_on,query,items_found,completed,period_months,origin').eq('record_id', record.id).order('searched_on'),
    sb.from('incumbent_execution_ratings').select('market,rating,checks,created_at').eq('record_id', record.id).order('created_at', { ascending: false }),
    sb.from('incumbent_decisions').select('kind,payload,actor,created_at').eq('session_id', sessionId).order('created_at'),
  ]);
  for (const r of [items, log, ratings, decisions]) if (r.error) throw new Error(`INCUMBENT_EVIDENCE_READ_FAILED: ${r.error.message}`);
  const ids = new Set<string>([String(record.confirmed_by)]);
  for (const d of decisions.data ?? []) { const p = d.payload as Row; for (const k of ['selected_by', 'revealed_by', 'decided_by', 'continued_by']) if (typeof p?.[k] === 'string') ids.add(p[k] as string); }
  const names: Record<string, string> = {};
  await Promise.all([...ids].map(async (uid) => { try { const { data } = await sb.rpc('hub_actor', { _uid: uid }); if (typeof data === 'string' && data) names[uid] = data; } catch { /* name stays unrecorded */ } }));
  return { record: record as Row, items: (items.data ?? []) as Row[], log: (log.data ?? []) as Row[], ratings: (ratings.data ?? []) as Row[], decisions: (decisions.data ?? []) as Row[], names };
}

async function currentVersion(sb: Sb, sessionId: string) {
  const { data, error } = await sb.from('run_output_versions').select('created_at').eq('run_table', 'sessions').eq('run_id', sessionId);
  if (error) throw new Error(`INCUMBENT_VERSION_READ_FAILED: ${error.message}`);
  return new Set((data ?? []).map((r) => r.created_at)).size + 1;
}

export async function loadIncumbentState(sb: Sb, sessionId: string) {
  const { data: session, error } = await sb.from('sessions').select('id,user_id,brand_name,validate_brief,exploration_brief,current_proposition,selected_smp,checkpoint_c_confirmed,checkpoint_c_confirmed_at,locked_at,stage_10_output,stage_10_structured,stage_11_output,stage_11_structured,stage_13_structured').eq('id', sessionId).single();
  if (error || !session) throw new Error('INCUMBENT_RUN_ACCESS_DENIED');
  const eligible = !!session.validate_brief || !!session.exploration_brief;
  const source = eligible ? await loadIncumbentSource(sb, sessionId) : null;
  const run = { eligible, current_proposition: session.current_proposition, scoring_started: !!(session.stage_10_output ?? '').trim(), selection_confirmed: session.checkpoint_c_confirmed === true, locked: !!session.locked_at };
  if (!source) return { run, state: null };
  const version = await currentVersion(sb, sessionId);
  const { data: jobs, error: je } = await sb.from('current_position_addon_jobs').select('id,status,published_version,results,source_manifest,proposition').eq('session_id', sessionId).eq('status', 'complete');
  if (je) throw new Error(`INCUMBENT_BASELINE_READ_FAILED: ${je.message}`);
  // Only an assessment of the confirmed statement itself counts as the Incumbent's baseline.
  const own = ((jobs ?? []) as Row[]).filter((j) => String(j['proposition'] ?? '').trim() === String(source.record['statement']).trim());
  const baseline = (baselineAtVersion(own, version)?.['results'] as Row | undefined) ?? null;
  const state = assembleIncumbent({ source, session: session as Row, baseline, version, brandId: brandId(String(session.brand_name ?? '')) ?? '', producedAt: new Date().toISOString() });
  return { run, state: { ...state, version } };
}

/** Applies the three assessable consistency checks to one market's public items and appends the rating. */
export async function rateExecution(sb: Sb, sessionId: string, market: string, userId: string) {
  const source = await loadIncumbentSource(sb, sessionId);
  if (!source) throw new Error('INCUMBENT_NOT_FOUND: this run has no existing strategy under test');
  const all: (MarketItem & { claim: string })[] = source.items.map((i) => ({ id: String(i['ref']), market: String(i['market']), channel: String(i['channel']), published_on: String(i['published_on']), url: String(i['url']), retrieved_on: String(i['retrieved_on']), element: String(i['element']), stance: i['stance'] as 'supports' | 'contradicts', claim: String(i['claim']) }));
  const items = all.filter((i) => i.market.trim().toLowerCase() === market.trim().toLowerCase());
  const log = source.log.map((e) => ({ market: String(e['market']), channel: String(e['channel']), searched_on: String(e['searched_on']), query: String(e['query']), items_found: Number(e['items_found']), completed: e['completed'] === true, period_months: Number(e['period_months']) }));
  const declared = declaredEnactment(market, (source.record['enactment'] ?? []) as { market: string; enactment: Enactment }[]);
  let checks = null as ReturnType<typeof parseAdapterResult> | null;
  // No items means nothing to check: the rating then rests on the search log alone, with no model call.
  if (items.length) {
    const { callClaude } = await import('../claude.server');
    const raw = await callClaude({ systemPrompt: buildAdapterSystem(), userMessage: buildAdapterMessage({ statement: String(source.record['statement']), market, items }), maxTokens: 4000, skipUniversalWrapper: true, stageLabel: 'Existing strategy: in-market consistency', stageNumber: "15", stageName: 'Strategic Consistency Audit checks applied to public items', retryIncompleteResponse: true });
    // No run id is passed: this call never writes to the run or triggers its stage rules.
    checks = parseAdapterResult(raw, items);
  }
  const result = executionRating({ market, log, items, checks, declared });
  const { error } = await sb.from('incumbent_execution_ratings').insert({ record_id: String(source.record['id']), market, rating: result.rating, result: result as never, checks: checks as never, created_by: userId });
  if (error) throw new Error(`INCUMBENT_RATING_SAVE_FAILED: ${error.message}`);
  return result;
}
