// Server heartbeat for long, silent model calls.
//
// A stage that collects a whole answer before saving (Stage 9) writes nothing
// to the session row while the model is thinking. The stall reclaimer reads
// that silence as a lost worker and stops a run that is still working. While a
// model call for a session is open, this stamps `stream_last_delta_at` on a
// timer, so "no output yet" and "worker lost" stay distinguishable: the timer
// stops with the worker. Prompts, outputs and stage markers are untouched.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const LIVENESS_BEAT_MS = 30_000;
/** A single call never beats for longer than this, even if it is abandoned. */
export const LIVENESS_MAX_MS = 45 * 60_000;

const lastBeatAt = new Map<string, number>();

/** One beat per session per interval, however many calls run in parallel. */
export function claimBeat(sessionId: string, now: number, intervalMs = LIVENESS_BEAT_MS): boolean {
  const last = lastBeatAt.get(sessionId) ?? 0;
  if (now - last < intervalMs * 0.9) return false;
  lastBeatAt.set(sessionId, now);
  return true;
}

export type BeatWriter = (sessionId: string, at: string) => PromiseLike<unknown>;

const writeBeat: BeatWriter = (sessionId, at) =>
  supabaseAdmin
    .from("sessions")
    .update({ stream_last_delta_at: at } as never)
    .eq("id", sessionId)
    // Only a stage that is marked in flight needs proof of life.
    .like("stage_status", "running:%");

/** Starts the heartbeat for one model call; call the returned function when it ends. */
export function startLivenessBeat(
  sessionId: string | undefined,
  opts: { intervalMs?: number; maxMs?: number; write?: BeatWriter } = {},
): () => void {
  if (!sessionId) return () => {};
  const intervalMs = opts.intervalMs ?? LIVENESS_BEAT_MS;
  const maxMs = opts.maxMs ?? LIVENESS_MAX_MS;
  const write = opts.write ?? writeBeat;
  const startedAt = Date.now();
  let stopped = false;
  const beat = () => {
    if (stopped) return;
    if (Date.now() - startedAt > maxMs) return stop();
    if (!claimBeat(sessionId, Date.now(), intervalMs)) return;
    void Promise.resolve()
      .then(() => write(sessionId, new Date().toISOString()))
      .catch(() => undefined);
  };
  const timer = setInterval(beat, intervalMs);
  function stop() {
    stopped = true;
    clearInterval(timer);
  }
  beat();
  return stop;
}
