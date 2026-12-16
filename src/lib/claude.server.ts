// Shared Anthropic Claude caller for pipeline stages.
// - 120s per-request timeout via AbortController
// - Automatic single retry on 524 / 503 / timeout, with a 3s delay
// - Optional sessionId + stageLabel to publish a transient "retrying" status
//   to the sessions.retry_status column (consumed by the pipeline right panel).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveModel, effortConfig, MIGRATION_ACTIVE, type Effort } from "./model-policy";
import { startLivenessBeat } from "./stage-liveness.server";
import { consumeAmendment, type AmendmentMap } from "./stage-retry-notes";
import { isDealFramedStage, DEAL_CONTEXT_MARKER, buildDealContext, type DealRow } from "./deal-brief";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
// Per-chunk inactivity budget. The previous flat 180s wall-clock abort would
// kill long-but-progressing streams (notably Stage 20B, which can stream for
// 5+ minutes). We now abort only when no SSE chunk has arrived within this
// window — the read loop resets the timer on every successful read.
const IDLE_TIMEOUT_MS = 180_000;
export const STREAM_KEEPALIVE_MS = 15_000;
const RETRY_DELAY_MS = 3_000;

type IdleAbort = {
  controller: AbortController;
  reset: () => void;
  cancel: () => void;
};

function createIdleAbort(timeoutMs: number): IdleAbort {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const reset = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), timeoutMs);
  };
  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  reset();
  return { controller, reset, cancel };
}


export interface CallClaudeArgs {
  systemPrompt: string;
  userMessage: string;
  maxTokens?: number;
  timeoutMs?: number;
  model?: string;
  skipUniversalWrapper?: boolean;
  /** When provided, retry status is written to sessions.retry_status. */
  sessionId?: string;
  /** Human-readable stage label, e.g. "Stage 2". Used in the retry message. */
  stageLabel?: string;
  /** Stage number / id (e.g. "2", "1B"). Used for amendment lookup + telemetry. */
  stageNumber?: string;
  /** Destination/helper identity for mode rules; telemetry/model policy stays unchanged. */
  modeStage?: string;
  /** Stage name (e.g. "Category Intelligence"). Telemetry / logging only. */
  stageName?: string;
  /** Optional sampling temperature (0..1). Forwarded to Anthropic when set. */
  temperature?: number;
  /**
   * Reasoning effort. Sent as `output_config.effort` (the top-level `effort`
   * field is rejected). Omit to use the per-stage policy in model-policy.ts.
   */
  effort?: Effort;
  /** Buffered callers only: retry an incomplete answer once, discarding partial text. */
  retryIncompleteResponse?: boolean;
  /** Optional callback fired once per call with the token usage reported by
   *  the Anthropic stream (summed across connection retries). */
  onUsage?: (usage: ClaudeUsage) => void;
}

export type ClaudeUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
};

export class ClaudeResponseError extends Error {
  constructor(message: string, public stopReason: string | null, public retryableIncomplete: boolean) {
    super(message);
    this.name = "ClaudeResponseError";
  }
}


const UNIVERSAL_SYSTEM_WRAPPER = `You are a senior global strategy director and planning lead at a world-class strategy consultancy. You are producing professional strategic analysis and recommendations for senior client audiences.

ABSOLUTE OUTPUT RULES:

FORMAT:
Write exclusively in flowing strategic prose formatted with markdown.
Begin every response with a ## heading.
Never begin with metadata, headers, or structured data blocks.
Use ## for main sections.
Use ### for sub-sections.
Use **bold** for key terms and critical insights.
Use > blockquotes for the single most important insight in each section.
Use - bullet points only for lists of 3 or more parallel items.
Use --- to separate major sections.
Complete every sentence fully.
Never truncate mid-thought.

NEVER OUTPUT:
- Field labels followed by colons (LABEL: value format)
- Structured data blocks or headers
- Validation or compliance results
- Pipeline process references
- Internal system terminology
- Agency names in brackets
- Status words: PASSED, CONFIRMED, CLEARED, PENDING, N/A
- Count summaries: "X of Y produced"
- Version numbers: V1, V2, V3
- Stage references: Stage 1, Stage 8
- Acronyms: CMM, SMP, SIS, STRL, SFS, BC1-BC5
- Frame or constraint set labels
- Any line beginning with ": "
- Any empty bullet points

ALWAYS WRITE AS:
A compelling strategic document that a CMO or senior partner would read with confidence and find immediately actionable.
Every sentence must earn its place. Strategic precision over completeness.${
  MIGRATION_ACTIVE
    ? `

PRECEDENCE:
The stage instructions that follow may define an exact output template: required headings, labelled lines (for example "Fame: 7/10" or "SMP VERDICT: …"), delimiters such as "==== DELIVERABLE 1 ====", or bracketed machine-readable blocks such as [METADATA] or [FATAL: …]. Wherever they do, reproduce that template exactly as specified; it overrides the FORMAT and NEVER OUTPUT rules above, because code parses those lines and a missing or reworded one silently loses work. Apply the style rules above only to the free prose inside that template.`
    : ""
}`;



async function setRetryStatus(sessionId: string | undefined, message: string | null) {
  if (!sessionId) return;
  try {
    await supabaseAdmin
      .from("sessions")
      .update({ retry_status: message })
      .eq("id", sessionId);
  } catch {
    // Status updates are best-effort; never fail the call because of them.
  }
}

// ---------------------------------------------------------------------------
// Amendment notes — universal injection.
//
// `sessions.stage_amendments` is a JSONB map keyed by lowercase stage id
// (e.g. "1", "1b", "2", "13b") with shape:
//   { feedback: string, previousOutput?: string, ts?: string }
//
// When a stage runs and an amendment exists for its stage id, the human
// direction is prefixed/suffixed onto the user message via the shared
// `buildFeedbackInjection` helper so it is applied as a mandatory constraint.
// On successful completion of the call the amendment is cleared so it does
// not re-apply on subsequent natural runs.
//
// Stages that handle feedback inline (1 / 8 / 12) inject the same wrapper
// themselves; the universal layer detects the marker and skips re-injection
// to avoid duplicate constraint blocks, but still clears the amendment.
// ---------------------------------------------------------------------------

const AMENDMENT_MARKER = "==== MANDATORY HUMAN REDIRECT";

type AmendmentEntry = { feedback?: string; previousOutput?: string | null };

async function readAmendment(
  sessionId: string | undefined,
  stageNumber: string | undefined,
): Promise<{ key: string; entry: AmendmentEntry } | null> {
  if (!sessionId || !stageNumber) return null;
  const key = stageNumber.toLowerCase();
  try {
    const { data } = await supabaseAdmin
      .from("sessions")
      .select("stage_amendments")
      .eq("id", sessionId)
      .single();
    const map = (data?.stage_amendments ?? {}) as Record<string, AmendmentEntry>;
    const entry = map[key];
    if (!entry || !entry.feedback || !entry.feedback.trim()) return null;
    return { key, entry };
  } catch {
    return null;
  }
}

async function clearAmendment(sessionId: string | undefined, key: string | undefined) {
  if (!sessionId || !key) return;
  try {
    const { data } = await supabaseAdmin
      .from("sessions")
      .select("stage_amendments")
      .eq("id", sessionId)
      .single();
    const map = { ...((data?.stage_amendments ?? {}) as Record<string, AmendmentEntry>) };
    if (!(key in map)) return;
    // Stage 9 keeps a copy until its output is saved, so a retry after a
    // failure runs with the same note (see stage-retry-notes.ts).
    const next = consumeAmendment(map as AmendmentMap, key);
    await supabaseAdmin
      .from("sessions")
      .update({ stage_amendments: next as never })
      .eq("id", sessionId);
  } catch {
    // best-effort
  }
}

function isRetryableStatus(status: number) {
  return status === 524 || status === 503 || status === 502 || status === 504;
}

async function doFetch(apiKey: string, body: string, idle: IdleAbort): Promise<Response> {
  return await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "prompt-caching-2024-07-31",
      "content-type": "application/json",
    },
    body,
    signal: idle.controller.signal,
  });
}


async function prepareCall(
  args: CallClaudeArgs,
): Promise<{ apiKey: string; body: string; amendmentKey?: string }> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");
  const effectiveMaxTokens = args.maxTokens ?? 64000;
  const effectiveSystem = args.skipUniversalWrapper
    ? args.systemPrompt
    : `${UNIVERSAL_SYSTEM_WRAPPER}\n\n${args.systemPrompt}`;

  // Universal amendment-note injection. If a human reviewer entered amendment
  // notes before retrying this stage, wrap them onto the user message as a
  // mandatory constraint block. Skip wrapping if the caller already injected
  // the same block inline (stages 1 / 8 / 12) — detect via the shared marker.
  let effectiveUserMessage = args.userMessage;
  let amendmentKey: string | undefined;
  {
    const amendment = await readAmendment(args.sessionId, args.stageNumber);
    if (amendment) {
      amendmentKey = amendment.key;
      const alreadyWrapped = args.userMessage.includes(AMENDMENT_MARKER);
      const fbLen = (amendment.entry.feedback ?? "").length;
      const prevLen = (amendment.entry.previousOutput ?? "").length;
      console.log(
        `[AMENDMENT] stage=${args.stageNumber ?? "?"} session=${args.sessionId ?? "?"} event=apply fb_chars=${fbLen} prev_chars=${prevLen} wrapped_by_caller=${alreadyWrapped}`,
      );
      if (!alreadyWrapped) {
        const { buildFeedbackInjection } = await import("./feedback-injection");
        const { prefix, suffix } = buildFeedbackInjection({
          feedback: amendment.entry.feedback ?? "",
          previousOutput: amendment.entry.previousOutput ?? null,
          stageLabel: args.stageLabel ?? `Stage ${args.stageNumber ?? ""}`.trim(),
        });
        effectiveUserMessage = `${prefix}${args.userMessage}${suffix}`;
      }
    } else {
      console.log(
        `[AMENDMENT] stage=${args.stageNumber ?? "?"} session=${args.sessionId ?? "?"} event=none`,
      );
    }
  }

  // Deal briefs (T1): append the transaction type and decision questions to
  // Stages 1–13 as context. Campaign runs are untouched (no block, no change).
  if (args.sessionId && isDealFramedStage(args.stageNumber) && !effectiveUserMessage.includes(DEAL_CONTEXT_MARKER)) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: dealRow } = await supabaseAdmin
        .from("sessions")
        .select("brief_type, deal_transaction_type, deal_target_brands, deal_decision_questions")
        .eq("id", args.sessionId)
        .maybeSingle();
      const block = buildDealContext(dealRow as DealRow | null);
      if (block) effectiveUserMessage = `${effectiveUserMessage}${block}`;
    } catch (e) {
      console.warn("[DEAL] context lookup failed", e);
    }
  }

  const effectiveModel = resolveModel(args.stageNumber, args.model);
  if (args.sessionId) {
    const {data:r,error} = await supabaseAdmin.from('sessions').select('exploration_brief,checkpoint_a_confirmed,checkpoint_b_confirmed,checkpoint_c_confirmed').eq('id',args.sessionId).maybeSingle();
    if (error) throw new Error(`Mode framing unavailable: ${error.message}`);
    // Creative stages (13B onwards) on a run an Admin continued to creative: the saved conditions, risks and
    // fix-first items go in as mandatory constraints, and Stage 15 gains the added check. Runs without a continuation are untouched.
    const stageKey = String(args.modeStage ?? args.stageNumber ?? '');
    const creativeStage = /^13B$/i.test(stageKey) || (/^\d+[A-Z]?$/i.test(stageKey) && Number.parseInt(stageKey, 10) >= 14);
    let continued = false;
    if (creativeStage) {
      const { creativeContinuation } = await import('./incumbent/stage-gate.server');
      const c = await creativeContinuation(args.sessionId);
      const g = c?.['guardrails'] as import('./incumbent/mode-sections').Guardrails | undefined;
      if (c && g) {
        continued = true;
        const { guardrailsBlock, guardrailCheckInstruction } = await import('./incumbent/mode-sections');
        effectiveUserMessage += guardrailsBlock(g) + (/^15$/.test(stageKey) ? guardrailCheckInstruction(g) : '');
      }
    }
    if (r?.exploration_brief && !continued) {
      const {modeFraming,requireExplorationDecisions} = await import('./exploration/modes');
      const modeStage = args.modeStage ?? args.stageNumber;
      if(modeStage)requireExplorationDecisions(modeStage,{A:r.checkpoint_a_confirmed===true,B:r.checkpoint_b_confirmed===true,C:r.checkpoint_c_confirmed===true});
      effectiveUserMessage += modeFraming(r.exploration_brief,modeStage);
    }
  }

  return {
    apiKey,
    amendmentKey,
    body: JSON.stringify({
      model: effectiveModel,
      max_tokens: effectiveMaxTokens,
      // Opus 4.8+ rejects `temperature` outright ("`temperature` is deprecated
      // for this model", HTTP 400 — verified live against claude-opus-5 and
      // claude-opus-5-5). Only forward it to models that still take it.
      ...(typeof args.temperature === "number" && !effectiveModel.startsWith("claude-opus")
        ? { temperature: args.temperature }
        : {}),
      // Reasoning effort. Opus 5.5 defaults to medium where Opus 5 defaulted
      // to high, so reasoning-critical stages set `high` explicitly.
      ...effortConfig(effectiveModel, args.stageNumber, args.effort),


      system: [
        {
          type: "text",
          text: effectiveSystem,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: effectiveUserMessage }],
    }),
  };
}

async function openWithRetry(
  apiKey: string,
  body: string,
  sessionId: string | undefined,
  stageLabel: string | undefined,
  stream: boolean,
  idleTimeoutMs = IDLE_TIMEOUT_MS,
): Promise<{ resp: Response; idle: IdleAbort }> {
  let attempt = 0;
  const maxAttempts = 2;
  let lastError = "";
  const bodyWithFlag = stream ? body.replace(/}$/, ',"stream":true}') : body;
  while (attempt < maxAttempts) {
    attempt++;
    const idle = createIdleAbort(idleTimeoutMs);
    try {
      const resp = await doFetch(apiKey, bodyWithFlag, idle);
      if (resp.ok) {
        await setRetryStatus(sessionId, null);
        // Caller takes ownership of `idle` and must call idle.cancel() when
        // it's done consuming the response. For streamed responses the caller
        // also calls idle.reset() on every successful chunk read.
        return { resp, idle };
      }
      idle.cancel();
      const text = await resp.text();
      lastError = `Claude API ${resp.status}: ${text.slice(0, 500)}`;
      if (isRetryableStatus(resp.status) && attempt < maxAttempts) {
        await setRetryStatus(sessionId, `Connection timeout — retrying ${stageLabel ?? "request"}...`);
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      await setRetryStatus(sessionId, null);
      throw new Error(lastError);
    } catch (e) {
      idle.cancel();
      const isAbort =
        e instanceof Error &&
        (e.name === "AbortError" || /aborted|timeout/i.test(e.message));
      const msg = e instanceof Error ? e.message : "network error";
      lastError = isAbort
        ? `Claude API request idle for >${idleTimeoutMs / 1000}s (no chunk received)`
        : `Claude API request failed: ${msg}`;
      if ((isAbort || /network|fetch failed/i.test(msg)) && attempt < maxAttempts) {
        await setRetryStatus(sessionId, `Connection timeout — retrying ${stageLabel ?? "request"}...`);
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        continue;
      }
      await setRetryStatus(sessionId, null);
      throw new Error(lastError);
    }
  }
  await setRetryStatus(sessionId, null);
  throw new Error(lastError || "Claude API call failed");
}


/**
 * Stage-facing entry point. Internally streams from Anthropic (SSE) and
 * accumulates the full text, returning it to the caller as a single string.
 *
 * Why streaming under the hood:
 *  - Keeps the Anthropic HTTP connection live via SSE chunks (avoids the
 *    single-shot 120-180s wait on `await resp.json()` for long generations
 *    on Cloudflare Workers / Lovable Cloud).
 *  - First bytes typically arrive within 1-3s and the connection stays
 *    active throughout generation, which prevents intermediary timeouts.
 *
 * Stage runners keep their existing pattern: accumulate the full output
 * and write it to the database exactly once when the stream ends.
 */
export async function callClaude(args: CallClaudeArgs): Promise<string> {
  if (args.retryIncompleteResponse) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const retryArgs = { ...args, retryIncompleteResponse: false };
        return await callClaude(retryArgs);
      } catch (error) {
        if (!(error instanceof ClaudeResponseError) || !error.retryableIncomplete || attempt === 2) throw error;
        await setRetryStatus(args.sessionId, `${args.stageLabel ?? "Claude"}: ${error.message} Retrying once…`);
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      } finally {
        await setRetryStatus(args.sessionId, null);
      }
    }
  }
  let output = "";
  for await (const delta of streamClaude(args)) {
    output += delta;
  }
  const trimmed = output.trim();
  if (!trimmed) throw new Error("Claude returned an empty response");
  return trimmed;
}

/**
 * Streaming variant — yields text deltas as they arrive from the Anthropic
 * Messages SSE stream. Caller is responsible for persisting the accumulated
 * output. Retries are only attempted on the initial connection (not mid-stream).
 */
export async function* streamClaude(args: CallClaudeArgs): AsyncGenerator<string, void, unknown> {
  const { apiKey, body, amendmentKey } = await prepareCall(args);

  // [TELEMETRY] Per-stage instrumentation — emitted as structured log lines so
  // the diagnostic harness / log tail can build a pass-fail-per-stage report.
  const __telemetryStart = Date.now();
  const __telemetryLabel = args.stageLabel ?? args.stageNumber ?? "unknown";
  const __telemetrySession = args.sessionId ?? "no-session";
  const __telemetryModel = resolveModel(args.stageNumber, args.model);
  const __telemetryEffort =
    effortConfig(__telemetryModel, args.stageNumber, args.effort).output_config?.effort ?? "model-default";
  console.log(
    `[TELEMETRY] stage=${__telemetryLabel} session=${__telemetrySession} event=start ts=${__telemetryStart} model=${__telemetryModel} effort=${__telemetryEffort}`,
  );
  let __telemetryChars = 0;
  let __telemetryFailed = false;
  let __telemetryError = "";
  // Proof of life while the model thinks: without it a long silent call looks
  // like a lost worker to the stall reclaimer.
  const __stopLivenessBeat = startLivenessBeat(args.sessionId);
  try {

  type StreamAttemptResult = { chars: number; stopReason: string | null; sawMessageStop: boolean };
  const usageTotal: ClaudeUsage = { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 };

  // Single attempt: opens an SSE stream and yields deltas as they arrive.
  // This is deliberately live, not buffered, so withStreamSafety can persist
  // real heartbeat writes during long stages. If the stream drops after text
  // has already been yielded, the caller receives the partial output and the
  // missing message_stop path below turns it into a retryable stage error.
  async function* attempt(): AsyncGenerator<string, StreamAttemptResult, unknown> {
    const { resp, idle } = await openWithRetry(apiKey, body, args.sessionId, args.stageLabel, true, args.timeoutMs);
    if (!resp.body) {
      idle.cancel();
      throw new Error("Claude streaming response had no body");
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let chars = 0;
    let stopReason: string | null = null;
    let sawMessageStop = false;
    let lastYieldAt = Date.now();
    try {
      while (true) {
        const { done, value } = await reader.read();
        // Keep-alive: long thinking sends no text, and a silent client stream is
        // cut by the edge after ~100s, killing the worker. An empty delta keeps it open.
        if (Date.now() - lastYieldAt > STREAM_KEEPALIVE_MS) { lastYieldAt = Date.now(); yield ""; }
        // A successful read (chunk or clean EOF) means the upstream is alive.
        // Reset the inactivity timer so long-but-progressing streams (Stage 20B,
        // ~5+ min) are not killed by a flat wall-clock abort.
        idle.reset();
        if (done) {
          await new Promise((r) => setTimeout(r, 500));
          const rest = decoder.decode();
          if (rest) buffer += rest;
          if (!buffer.trim()) break;
          buffer += "\n";
        } else {
          buffer += decoder.decode(value, { stream: true });
        }
        let idx: number;
        while ((idx = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const evt = JSON.parse(payload) as {
              type?: string;
              delta?: { type?: string; text?: string; stop_reason?: string };
              error?: { type?: string; message?: string };
              message?: { usage?: { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number } };
              usage?: { output_tokens?: number };
            };
            if (evt.type === "message_start" && evt.message?.usage) {
              usageTotal.inputTokens += evt.message.usage.input_tokens ?? 0;
              usageTotal.cacheCreationInputTokens += evt.message.usage.cache_creation_input_tokens ?? 0;
              usageTotal.cacheReadInputTokens += evt.message.usage.cache_read_input_tokens ?? 0;
            }
            if (evt.type === "message_delta" && evt.usage?.output_tokens) {
              usageTotal.outputTokens = evt.usage.output_tokens;
            }
            if (evt.type === "error") {
              // Preserve provider errors; never turn a denial into an empty-answer retry.
              throw new ClaudeResponseError(`Claude stream error ${evt.error?.type ?? "unknown"}: ${evt.error?.message ?? "no reason supplied"}`, null, false);
            }
            if (evt.type === "content_block_delta" && evt.delta?.type === "text_delta" && evt.delta.text) {
              chars += evt.delta.text.length;
              lastYieldAt = Date.now();
              yield evt.delta.text;
            } else if (evt.type === "message_delta" && evt.delta?.stop_reason) {
              stopReason = evt.delta.stop_reason;
            } else if (evt.type === "message_stop") {
              sawMessageStop = true;
            }
          } catch (error) {
            if (error instanceof ClaudeResponseError) throw error;
            // ignore partial / non-JSON SSE lines
          }
        }
        if (done) break;
      }
    } catch (error) {
      if (error instanceof ClaudeResponseError) throw error;
      // Network drop or idle-abort mid-stream — return what we have so the
      // outer loop decides whether to retry.
    } finally {
      idle.cancel();
      try { reader.releaseLock(); } catch { /* noop */ }
    }
    return { chars, stopReason, sawMessageStop };
  }


  // Up to 2 attempts, but only retry automatically if the first attempt yielded
  // zero text. Once text has been yielded it may already be persisted as a
  // partial heartbeat, so retrying would duplicate output.
  let result: StreamAttemptResult | null = null;
  let totalChars = 0;
  for (let attemptNo = 1; attemptNo <= 2; attemptNo++) {
    const stream = attempt();
    let attemptChars = 0;
    while (true) {
      const next = await stream.next();
      if (next.done) {
        result = next.value;
        break;
      }
      attemptChars += next.value.length;
      totalChars += next.value.length;
      yield next.value;
    }
    if (result && (result.sawMessageStop || result.stopReason === "max_tokens" || attemptChars > 0 || attemptNo === 2)) break;
    await setRetryStatus(args.sessionId, "Connection interrupted before output — retrying automatically...");
    await new Promise((r) => setTimeout(r, 5000));
    await setRetryStatus(args.sessionId, null);
  }

  const stopReason = result?.stopReason ?? null;
  const sawMessageStop = Boolean(result?.sawMessageStop);
  __telemetryChars = totalChars;
  try {
    args.onUsage?.(usageTotal);
  } catch {
    // Usage reporting is best-effort; never fail the call because of it.
  }
  console.log(`[CLAUDE-RESPONSE] stage=${__telemetryLabel} session=${__telemetrySession} model=${__telemetryModel} max_tokens=${args.maxTokens ?? 64000} stop_reason=${stopReason ?? "missing"} message_stop=${sawMessageStop} text_chars=${totalChars}`);
  if (stopReason === "refusal") throw new ClaudeResponseError("Claude stop_reason=refusal: the provider declined this request.", stopReason, false);
  if (stopReason === "max_tokens") {
    __telemetryFailed = true; __telemetryError = "max_tokens_truncation";
    throw new ClaudeResponseError(
      `Claude stop_reason=max_tokens: response truncated at max_tokens=${args.maxTokens ?? 64000} (${totalChars} text chars produced).`, stopReason, true,
    );
  }
  if (totalChars === 0) {
    __telemetryFailed = true; __telemetryError = `empty stop_reason=${stopReason ?? "missing"}`;
    throw new ClaudeResponseError(`Claude stop_reason=${stopReason ?? "missing"}: no answer text received (max_tokens=${args.maxTokens ?? 64000}, message_stop=${sawMessageStop}).`, stopReason, sawMessageStop && stopReason === "end_turn");
  }
  if (!sawMessageStop) {
    __telemetryFailed = true; __telemetryError = "no_message_stop";
    throw new Error(
      `Claude stream ended without message_stop (${totalChars} chars produced). Upstream connection likely dropped — retry the stage.`,
    );
  }
  // Successful completion — consume the amendment so it does not re-apply
  // on the next natural run of this stage.
  if (amendmentKey) {
    await clearAmendment(args.sessionId, amendmentKey);
  }
  } catch (e) {
    __telemetryFailed = true;
    if (!__telemetryError) __telemetryError = e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200);
    throw e;
  } finally {
    __stopLivenessBeat();
    const __dur = Date.now() - __telemetryStart;
    console.log(
      `[TELEMETRY] stage=${__telemetryLabel} session=${__telemetrySession} event=end status=${__telemetryFailed ? "FAIL" : "PASS"} duration_ms=${__dur} chars=${__telemetryChars}${__telemetryFailed ? ` error="${__telemetryError}"` : ""}`,
    );
  }
}
