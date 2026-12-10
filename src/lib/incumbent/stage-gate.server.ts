// Server-side gate for runs that test an existing strategy: Stage 13 runs only on the proposition
// the recorded verdict decision set (the database enforces the same rule with a trigger).
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { stage13Proposition } from './rules';

type Row = Record<string, unknown>;
export async function incumbentOf(sessionId: string): Promise<{ id: string; statement: string } | null> {
  const { data, error } = await supabaseAdmin.from('incumbent_records').select('id,statement').eq('session_id', sessionId).maybeSingle();
  if (error) throw new Error(`INCUMBENT_RECORD_READ_FAILED: ${error.message}`);
  return data ?? null;
}
/** Returns a note for the Stage 13 call when the verdict decision (not the blind pick) set the proposition; null on runs without an existing strategy. */
export async function requireVerdictDecisionBeforeStage13(sessionId: string, selectedSmp: string, selectionConfirmedAt: string | null): Promise<string | null> {
  const record = await incumbentOf(sessionId);
  if (!record) return null;
  const { data, error } = await supabaseAdmin.from('incumbent_decisions').select('payload').eq('session_id', sessionId).eq('kind', 'verdict_decision').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`INCUMBENT_DECISION_READ_FAILED: ${error.message}`);
  const decision = (data?.payload ?? null) as Row | null;
  const proposition = stage13Proposition({ hasIncumbent: true, selectedSmp, selectionConfirmedAt, decision: decision as never });
  const p = (decision?.['proceeding'] ?? {}) as { source?: string; verdict?: string; choice_reason?: string | null };
  return `PROPOSITION SET BY THE RECORDED VERDICT DECISION\nThis is ${p.source === 'incumbent' ? "the brand owner's existing strategy, confirmed word for word from their own document" : 'the alternative the reviewer approved to replace the existing strategy'}. Verdict: ${p.verdict ?? 'recorded'}.${p.choice_reason ? ` Reviewer's reason: ${p.choice_reason}` : ''}\nAssess exactly this wording: ${proposition}`;
}
/** The existing strategy is scored only through its own saved assessment, so the selected-proposition re-score never applies to it. */
export async function isIncumbentSelected(sessionId: string): Promise<boolean> {
  const record = await incumbentOf(sessionId);
  if (!record) return false;
  const { data } = await supabaseAdmin.from('sessions').select('selected_smp').eq('id', sessionId).maybeSingle();
  return (data?.selected_smp ?? '').trim() === record.statement.trim();
}
/** The recorded Admin decision to continue this run to creative, or null. Creative stages run only when it exists. */
export async function creativeContinuation(sessionId: string): Promise<Row | null> {
  const { data, error } = await supabaseAdmin.from('incumbent_decisions').select('payload').eq('session_id', sessionId).eq('kind', 'creative_continuation').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`INCUMBENT_DECISION_READ_FAILED: ${error.message}`);
  return (data?.payload ?? null) as Row | null;
}
