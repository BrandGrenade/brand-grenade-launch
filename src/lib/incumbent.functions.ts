import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const Run = z.object({ sessionId: z.string().uuid() });
/** Recomputed from saved records on every read; returns JSON text so the client never receives non-plain values. */
export const getIncumbentState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i) => Run.parse(i)).handler(async ({ data, context }) => {
  const { loadIncumbentState } = await import('./incumbent/incumbent.server');
  const { data: admin } = await context.supabase.rpc('bg_is_admin', { _uid: context.userId });
  return { json: JSON.stringify({ ...(await loadIncumbentState(context.supabase, data.sessionId)), is_admin: admin === true }) };
});
export const rateIncumbentExecution = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i) => Run.extend({ market: z.string().trim().min(1).max(120) }).parse(i)).handler(async ({ data, context }) => {
  const { rateExecution } = await import('./incumbent/incumbent.server');
  const result = await rateExecution(context.supabase, data.sessionId, data.market, context.userId);
  return { rating: result.rating, basis: result.basis };
});
