// Server-side reads and the one model call for the existing-strategy ("Incumbent") flow.
// Reads go through the caller's own access (RLS); nothing here touches the uploaded document.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { baselineAtVersion } from '../current-position-addon';
import { brandId } from '../access/foundations';
import { assembleIncumbent, type IncumbentSource } from './assemble';
import { buildAdapterMessage, buildAdapterSystem, parseAdapterReadings, parseAdapterResult } from './stage15-adapter';
import { EXTRACTION_SYSTEM, buildExtractionMessage, parseExtraction } from './extraction';
import { executionRating, declaredEnactment, type Enactment, type MarketItem } from './rules';

type Sb = SupabaseClient<Database>;
type Row = Record<string, unknown>;

/** Saved records for a run's existing strategy, or null when the run has none. Never selects the document. */
export async function loadIncumbentSource(sb: Sb, sessionId: string): Promise<IncumbentSource | null> {
  const { data: record, error } = await sb.from('incumbent_records').select('id,statement,structured,level,scope,citation,enactment,source_references,confirmed_by,confirmed_at,corrected_from_source,document_deleted_at').eq('session_id', sessionId).maybeSingle();
  if (error) throw new Error(`INCUMBENT_RECORD_READ_FAILED: ${error.message}`);
  if (!record) return null;
  const [items, log, ratings, decisions, stances, modeRows] = await Promise.all([
    sb.from('incumbent_market_items').select('ref,market,channel,published_on,url,retrieved_on,element,stance,claim,label,evidence_type,origin,heading,source,period_covered,limitations,feeds').eq('record_id', record.id).order('published_on'),
    sb.from('incumbent_search_log').select('market,channel,searched_on,query,items_found,completed,period_months,origin').eq('record_id', record.id).order('searched_on'),
    sb.from('incumbent_execution_ratings').select('market,rating,checks,created_at').eq('record_id', record.id).order('created_at', { ascending: false }),
    sb.from('incumbent_decisions').select('kind,payload,actor,created_at').eq('session_id', sessionId).order('created_at'),
    sb.from('incumbent_item_stances').select('item_ref,element,stance,set_by,created_at').eq('record_id', record.id).order('created_at'),
    sb.from('bg_exploration_assessments').select('outputs,run_version,created_at').eq('session_id', sessionId).order('created_at', { ascending: false }).limit(5),
  ]);
  for (const r of [items, log, ratings, decisions, stances, modeRows]) if (r.error) throw new Error(`INCUMBENT_EVIDENCE_READ_FAILED: ${r.error.message}`);
  const ids = new Set<string>([String(record.confirmed_by)]);
  for (const d of decisions.data ?? []) { const p = d.payload as Row; for (const k of ['selected_by', 'revealed_by', 'decided_by', 'continued_by', 'reviewed_by']) if (typeof p?.[k] === 'string') ids.add(p[k] as string); }
  const names: Record<string, string> = {};
  // The caller has already passed the run's own access rules above; the names of the people who acted on it are then read server-side.
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  await Promise.all([...ids].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).map(async (uid) => { try { const { data } = await supabaseAdmin.rpc('hub_actor', { _uid: uid }); if (typeof data === 'string' && data) names[uid] = data; } catch { /* name stays unrecorded */ } }));
  return { record: record as Row, items: (items.data ?? []) as Row[], log: (log.data ?? []) as Row[], ratings: (ratings.data ?? []) as Row[], decisions: (decisions.data ?? []) as Row[], names, stances: (stances.data ?? []) as Row[], modeRows: (modeRows.data ?? []) as Row[] };
}

async function currentVersion(sb: Sb, sessionId: string) {
  const { data, error } = await sb.from('run_output_versions').select('created_at').eq('run_table', 'sessions').eq('run_id', sessionId);
  if (error) throw new Error(`INCUMBENT_VERSION_READ_FAILED: ${error.message}`);
  return new Set((data ?? []).map((r) => r.created_at)).size + 1;
}

export async function loadIncumbentState(sb: Sb, sessionId: string) {
  const { data: session, error } = await sb.from('sessions').select('id,user_id,brand_name,validate_brief,exploration_brief,current_proposition,selected_smp,selection_source,checkpoint_c_confirmed,checkpoint_c_confirmed_at,locked_at,stage_13_output,stage_15_output,stage_10_output,stage_10_structured,stage_11_output,stage_11_structured,stage_13_structured').eq('id', sessionId).single();
  if (error || !session) throw new Error('INCUMBENT_RUN_ACCESS_DENIED');
  const eligible = !!session.validate_brief || !!session.exploration_brief;
  const source = eligible ? await loadIncumbentSource(sb, sessionId) : null;
  const run = { eligible, current_proposition: session.current_proposition, scoring_started: !!(session.stage_10_output ?? '').trim(), selection_confirmed: session.checkpoint_c_confirmed === true, locked: !!session.locked_at, stage13_done: !!(session.stage_13_output ?? '').trim(), selected_smp: session.selected_smp, validate: !!session.validate_brief };
  if (!source) return { run, state: null };
  const version = await currentVersion(sb, sessionId);
  const { data: jobs, error: je } = await sb.from('current_position_addon_jobs').select('id,status,published_version,results,source_manifest,proposition,error_message').eq('session_id', sessionId);
  if (je) throw new Error(`INCUMBENT_BASELINE_READ_FAILED: ${je.message}`);
  // Only an assessment of the confirmed statement itself counts as the Incumbent's baseline.
  const mine = ((jobs ?? []) as Row[]).filter((j) => String(j['proposition'] ?? '').trim() === String(source.record['statement']).trim());
  const live = mine.find((j) => j['status'] !== 'complete') ?? mine[0] ?? null;
  const own = ((jobs ?? []) as Row[]).filter((j) => j['status'] === 'complete').filter((j) => String(j['proposition'] ?? '').trim() === String(source.record['statement']).trim());
  const baseline = (baselineAtVersion(own, version)?.['results'] as Row | undefined) ?? null;
  const state = assembleIncumbent({ source, session: session as Row, baseline, version, brandId: brandId(String(session.brand_name ?? '')) ?? '', producedAt: new Date().toISOString(),
    assessment: baseline ? { status: 'complete', error: null } : live ? { status: String(live['status']), error: (live['error_message'] as string | null) ?? null } : null });
  return { run, state: { ...state, version } };
}

/** Applies the three assessable consistency checks to one market's public items and appends the rating. */
export async function rateExecution(sb: Sb, sessionId: string, market: string, userId: string) {
  const source = await loadIncumbentSource(sb, sessionId);
  if (!source) throw new Error('INCUMBENT_NOT_FOUND: this run has no existing strategy under test');
  const reading = (ref: string) => (source.stances ?? []).filter((x) => String(x['item_ref']) === ref).sort((x, y) => String(y['created_at']).localeCompare(String(x['created_at'])))[0];
  const all: (MarketItem & { claim: string })[] = source.items.map((i) => { const rd = reading(String(i['ref'])); return { id: String(i['ref']), market: String(i['market']), channel: String(i['channel']), published_on: String(i['published_on']), url: String(i['url']), retrieved_on: String(i['retrieved_on']), element: String(rd?.['element'] ?? i['element']), stance: (rd?.['stance'] ?? i['stance']) as MarketItem['stance'], claim: String(i['claim']) }; });
  let items = all.filter((i) => i.market.trim().toLowerCase() === market.trim().toLowerCase());
  const log = source.log.map((e) => ({ market: String(e['market']), channel: String(e['channel']), searched_on: String(e['searched_on']), query: String(e['query']), items_found: Number(e['items_found']), completed: e['completed'] === true, period_months: Number(e['period_months']) }));
  const declared = declaredEnactment(market, (source.record['enactment'] ?? []) as { market: string; enactment: Enactment }[]);
  let checks = null as ReturnType<typeof parseAdapterResult> | null;
  // No items means nothing to check: the rating then rests on the search log alone, with no model call.
  if (items.length) {
    const { callClaude } = await import('../claude.server');
    const raw = await callClaude({ systemPrompt: buildAdapterSystem(), userMessage: buildAdapterMessage({ statement: String(source.record['statement']), market, items }), maxTokens: 6000, skipUniversalWrapper: true, stageLabel: 'Existing strategy: in-market consistency', stageNumber: "15", stageName: 'Strategic Consistency Audit checks applied to public items', retryIncompleteResponse: true });
    // No run id is passed: this call never writes to the run or triggers its stage rules.
    checks = parseAdapterResult(raw, items);
    // Items that came from a research pack carry no reading: the adapter's reading is recorded as BG's, and a reviewer's reading is never replaced.
    const unread = items.filter((i) => i.stance === 'not_assessed');
    if (unread.length) {
      const readings = parseAdapterReadings(raw, items).filter((x) => unread.some((u) => u.id === x.id));
      const { error: se } = await sb.from('incumbent_item_stances').insert(readings.map((x) => ({ record_id: String(source.record['id']), item_ref: x.id, element: x.element, stance: x.stance, set_by: 'adapter', created_by: userId })));
      if (se) throw new Error(`INCUMBENT_READING_SAVE_FAILED: ${se.message}`);
      items = items.map((i) => { const x = readings.find((y) => y.id === i.id); return x ? { ...i, element: x.element, stance: x.stance } : i; });
    }
  }
  const result = executionRating({ market, log, items, checks, declared });
  const { error } = await sb.from('incumbent_execution_ratings').insert({ record_id: String(source.record['id']), market, rating: result.rating, result: result as never, checks: checks as never, created_by: userId });
  if (error) throw new Error(`INCUMBENT_RATING_SAVE_FAILED: ${error.message}`);
  return result;
}

/** Reads the uploaded document for the three elements, word for word. The passage list is saved on the document row, which is deleted when the run locks. */
export async function extractFromDocument(sb: Sb, documentId: string) {
  const { data: doc, error } = await sb.from('incumbent_documents').select('id,file_name,extracted_text,session_id').eq('id', documentId).single();
  if (error || !doc) throw new Error('INCUMBENT_DOCUMENT_NOT_FOUND');
  if (!doc.extracted_text.trim()) throw new Error('INCUMBENT_DOCUMENT_EMPTY: no text could be read from this document');
  const { callClaude } = await import('../claude.server');
  // No run id: the call cannot write to a run, and nothing from the document is stored outside the document row.
  const raw = await callClaude({ systemPrompt: EXTRACTION_SYSTEM, userMessage: buildExtractionMessage(doc.extracted_text.slice(0, 400000)), maxTokens: 4000, skipUniversalWrapper: true, stageLabel: 'Existing strategy: word-for-word extraction', stageNumber: "15", stageName: 'Word-for-word extraction of the existing strategy', retryIncompleteResponse: true });
  const extraction = parseExtraction(raw, doc.extracted_text, doc.file_name);
  const { error: ue } = await sb.from('incumbent_documents').update({ extraction: { ...extraction, extracted_at: new Date().toISOString() } as never }).eq('id', documentId);
  if (ue) throw new Error(`INCUMBENT_EXTRACTION_SAVE_FAILED: ${ue.message}`);
  return extraction;
}

/** Queues the assessment of the confirmed statement (strength, pressure tests, brand fit) under the unchanged rubric, before the run locks. */
export async function queueIncumbentAssessment(sb: Sb, sessionId: string, userId: string) {
  const { data: record, error } = await sb.from('incumbent_records').select('id,statement').eq('session_id', sessionId).maybeSingle();
  if (error || !record) throw new Error('INCUMBENT_NOT_FOUND: this run has no existing strategy under test');
  const { data: session, error: se } = await sb.from('sessions').select('brand_name').eq('id', sessionId).single();
  if (se || !session) throw new Error('INCUMBENT_RUN_ACCESS_DENIED');
  const { gatherBaselineEvidence } = await import('../current-position-addon.server');
  const evidence = await gatherBaselineEvidence(sessionId, String(session.brand_name ?? ''));
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: jobId, error: qe } = await supabaseAdmin.rpc('bg_incumbent_queue_assessment', { _session: sessionId, _actor: userId, _manifest: evidence as never });
  if (qe) throw new Error(`INCUMBENT_ASSESSMENT_QUEUE_FAILED: ${qe.message}`);
  return jobId as string;
}

/** Admin only (checked again in the database). Carries the saved conditions, risks and fix-first items forward and records a new version. */
export async function continueToCreative(sb: Sb, sessionId: string, userId: string, acknowledged: boolean, note: string) {
  const { state } = await loadIncumbentState(sb, sessionId);
  if (!state) throw new Error('INCUMBENT_NOT_FOUND: this run has no existing strategy under test');
  if (!state.guardrails) throw new Error('INCUMBENT_PROPOSITION_NOT_CHOSEN: choose which proposition goes forward first');
  if (!state.mode_summary_saved) throw new Error("INCUMBENT_MODE_SUMMARY_MISSING: this run's summary (conditions, risks or fix-first) has not been saved yet, so there is nothing to carry into creative");
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('bg_incumbent_continue_to_creative_v2', { _session: sessionId, _actor: userId, _note: note, _guardrails: state.guardrails as never, _warning: state.creative_warning ?? '', _acknowledged: acknowledged });
  if (error) throw new Error(error.message);
  return data as string;
}
