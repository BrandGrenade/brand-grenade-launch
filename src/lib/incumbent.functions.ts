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
export const extractIncumbentDocument = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i) => z.object({ documentId: z.string().uuid() }).parse(i)).handler(async ({ data, context }) => {
  const { extractFromDocument } = await import('./incumbent/incumbent.server');
  return { json: JSON.stringify(await extractFromDocument(context.supabase, data.documentId)) };
});
export const queueIncumbentAssessmentFn = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i) => Run.parse(i)).handler(async ({ data, context }) => {
  const { queueIncumbentAssessment } = await import('./incumbent/incumbent.server');
  return { jobId: await queueIncumbentAssessment(context.supabase, data.sessionId, context.userId) };
});
export const continueIncumbentToCreative = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((i) => Run.extend({ acknowledged: z.boolean(), note: z.string().max(2000) }).parse(i)).handler(async ({ data, context }) => {
  const { continueToCreative } = await import('./incumbent/incumbent.server');
  return { id: await continueToCreative(context.supabase, data.sessionId, context.userId, data.acknowledged, data.note) };
});
