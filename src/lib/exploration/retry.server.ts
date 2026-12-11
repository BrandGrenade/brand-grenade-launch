// Explicit "try again" for a stopped exploratory summary. Nothing saved is discarded: saved answers are
// re-read first, so a summary that only failed a platform check is published without a new model call.
import { supabaseAdmin as sb } from '@/integrations/supabase/client.server';
import { restartPlan } from './retry-policy';

export async function retryFailedExploration(sessionId: string) {
  const { data: job, error } = await sb.from('bg_exploration_jobs').select('id,status,generation,projection_jobs').eq('session_id', sessionId).maybeSingle();
  if (error) throw new Error(`EXPLORATION_JOB_READ_FAILED: ${error.message}`);
  if (!job || job.status !== 'failed') throw new Error('EXPLORATION_NOT_STOPPED: the summary is not stopped, so there is nothing to try again');
  const { data: attempts, error: ae } = await sb.from('bg_exploration_attempts').select('error').eq('job_id', job.id).eq('generation', job.generation).order('attempt');
  if (ae) throw new Error(`EXPLORATION_JOB_READ_FAILED: ${ae.message}`);
  const plan = restartPlan(job.generation, (attempts ?? []).at(-1)?.error ?? null);
  const children = Object.values((job.projection_jobs ?? {}) as Record<string, string>);
  if (children.length) {
    // Stopped child projections are handed back to the parent job, which runs them itself (no separate wake).
    const { error: ce } = await sb.from('bg_projection_jobs').update({ status: 'running', error: null, lease_token: null, lease_until: null }).in('id', children).eq('status', 'failed');
    if (ce) throw new Error(`EXPLORATION_RETRY_FAILED: ${ce.message}`);
  }
  const { data: won, error: ue } = await sb.from('bg_exploration_jobs').update({ status: 'queued', error: null, lease_token: null, lease_until: null, generation: plan.generation }).eq('id', job.id).eq('status', 'failed').select('id');
  if (ue) throw new Error(`EXPLORATION_RETRY_FAILED: ${ue.message}`);
  if (!won?.length) throw new Error('EXPLORATION_NOT_STOPPED: the summary was already restarted');
  return { jobId: job.id, freshAttempts: plan.fresh };
}
