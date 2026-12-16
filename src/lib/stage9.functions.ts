import { resolveStructuredRecord, saveStructuredStage } from "./structured-stage-save";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { streamClaude } from "./claude.server";
import { STAGE_9_SYSTEM_PROMPT, buildStage9UserMessage } from "./stage9-prompt";
import {
  CONDITIONALLY_BANNED_STAGE9,
  UNIVERSAL_BANNED_STAGE9,
  conditionalStage9WordAllowedInLeftOfCentre,
  competitorOwnedConditionalStage9Words,
} from "./stage9-banned-words";

import {
  findBannedWordHits,
  generateWithBannedWordGate,
  type BannedWordHit,
  type OutputGateMode,
} from "./output-banned-word-gate";

import { countPropositions } from "./count-helpers";
import { splitStructured, structuredInstruction } from "./structured-output";
import {
  extractStage8Candidates,
  missingDispositions,
  buildCoverageRetryNote,
  buildForcedRejectionRows,
  appendDispositionCompletion,
} from "./stage9-disposition";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionAccess } from "@/lib/auth-helpers.server";
import { assertUpstreamStageOutput } from "./pipeline-integrity";
import { getObjectiveDirective } from "./strategic-objective.server";
import { awaitWithDeltaKeepAlive } from "./keep-alive";
import { appliedKey, attemptSuperseded, type AmendmentMap } from "./stage-retry-notes";

const Input = z.object({ sessionId: z.string().uuid() });

async function collectClaudeText(args: Parameters<typeof streamClaude>[0]): Promise<string> {
  let text = "";
  for await (const delta of streamClaude(args)) text += delta;
  return text;
}

async function setRetryStatus(sessionId: string, message: string | null) {
  try {
    await supabaseAdmin
      .from("sessions")
      .update({ retry_status: message })
      .eq("id", sessionId);
  } catch {
    // best-effort
  }
}

// Stage 9 core generator ONLY. The Left-of-Centre engines have moved to
// their own parallel track (src/lib/loc.functions.ts) triggered at Briefing
// Room handoff time. Stage 9 no longer generates LOC inline; it only reads
// stage_9_leftofcentre_output from the DB if the LOC track has finished.
export const runStage9 = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => Input.parse(i))
  .handler(async function* ({ data, context }) {
    await assertSessionAccess(data.sessionId, context.userId);
    const { requireConfirmedSelection } = await import("./checkpoint-gate");
    await requireConfirmedSelection(data.sessionId, "B");
    await assertUpstreamStageOutput(data.sessionId, 9);
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select(
        "brand_name, category, brief_text, stage_2_output, stage_7_output, stage_8_output, stage_9_output, stage_9_leftofcentre_output, loc_decision_packages, checkpoint_b_confirmed, is_preflight_test",
      )
      .eq("id", data.sessionId)
      .single();

    if (error || !session) throw new Error(`Session not found: ${error?.message ?? "no row"}`);
    if (!session.stage_8_output) throw new Error("Stage 8 output missing — cannot run Stage 9");
    if (session.stage_9_output) {
      const cached = `${session.stage_9_output}${session.stage_9_leftofcentre_output ?? ""}`;
      yield { delta: cached };
      yield {
        done: true as const,
        output: cached,
        coreOutput: session.stage_9_output,
        leftOfCentreOutput: session.stage_9_leftofcentre_output ?? "",
      };
      return;
    }

    // This attempt's start stamp. A retry clears it and the next attempt writes
    // its own, so an older attempt that is still running can tell it has been
    // replaced and must not save over the newer one.
    const attemptStartedAt = new Date().toISOString();
    const { error: stampErr } = await supabaseAdmin
      .from("sessions")
      .update({
        current_stage: 9,
        status: "running",
        stage_9_error: null,
        stage_started_at: attemptStartedAt,
        stream_last_delta_at: attemptStartedAt,
      } as never)
      .eq("id", data.sessionId);
    const supersededByNewerAttempt = async (): Promise<boolean> => {
      if (stampErr) return false; // no stamp of our own to compare against
      const { data: now, error: readErr } = await supabaseAdmin
        .from("sessions")
        .select("stage_started_at")
        .eq("id", data.sessionId)
        .maybeSingle();
      if (readErr || !now) return false;
      return attemptSuperseded(attemptStartedAt, (now as { stage_started_at?: string | null }).stage_started_at);
    };

    const propositionCount = countPropositions(session.stage_8_output);

    const coreCompetitorOwnedConditional = competitorOwnedConditionalStage9Words({
      brandName: session.brand_name,
      briefText: session.brief_text ?? "",
      stage2Output: session.stage_2_output ?? "",
    });

    const stage8Candidates = extractStage8Candidates(session.stage_8_output);

    const userMessage = buildStage9UserMessage({
      brandName: session.brand_name,
      category: session.category,
      stage8Output: session.stage_8_output,
      cmm: session.stage_2_output ?? "",
      stage7DominantSignal: session.stage_7_output ?? undefined,
      propositionCount,
      competitorOwnedConditionalWords: coreCompetitorOwnedConditional,
      candidates: stage8Candidates,
    });

    const mode: OutputGateMode = session.is_preflight_test === true ? "test" : "live";
    const validateCore = (text: string): BannedWordHit[] => [
      ...findBannedWordHits({
        text,
        terms: UNIVERSAL_BANNED_STAGE9,
        rule: "stage9-universal",
        stageLabel: "Stage 9",
        columnLabel: "stage_9_output",
      }),
      ...findBannedWordHits({
        text,
        terms: CONDITIONALLY_BANNED_STAGE9,
        rule: "stage9-core-competitor-owned-conditional",
        stageLabel: "Stage 9",
        columnLabel: "stage_9_output",
      }).filter(
        (hit) =>
          !conditionalStage9WordAllowedInLeftOfCentre({
            word: hit.word,
            brandName: session.brand_name,
            briefText: session.brief_text ?? "",
            stage2Output: session.stage_2_output ?? "",
          }),
      ),
    ];

    const stage9Directive = await getObjectiveDirective(data.sessionId, "stage9");

    let output = "";
    let structuredBlock: string | null = null;
    try {
      // The whole answer is collected before anything is shown, so the browser
      // hears nothing for minutes: send keep-alives while the model works.
      const gatedBox: { value?: Awaited<ReturnType<typeof generateWithBannedWordGate>> } = {};
      yield* awaitWithDeltaKeepAlive(generateWithBannedWordGate({
        stageLabel: "Stage 9",
        columnLabel: "stage_9_output",
        mode,
        maxAttempts: 3,
        validate: (text: string) => validateCore(splitStructured(text).text),
        generate: (attempt, retryNote) =>
          collectClaudeText({
            systemPrompt: STAGE_9_SYSTEM_PROMPT + stage9Directive,
            userMessage: `${userMessage}${structuredInstruction("9")}${retryNote ?? ""}`,
            maxTokens: 64000,
            sessionId: data.sessionId,
            stageLabel: attempt === 1 ? "Stage 9" : `Stage 9 (sanitiser retry ${attempt})`,
            stageNumber: "9",
            stageName: "Distinctiveness Check",
          }),
      }), gatedBox);
      const gated = gatedBox.value!;
      const split = splitStructured(gated.output);
      output = split.text;
      structuredBlock = split.block;
      yield { delta: output };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Stage 9 failed";
      if (!(await supersededByNewerAttempt()))
        await supabaseAdmin.from("sessions").update({ stage_9_error: msg }).eq("id", data.sessionId);
      throw e instanceof Error ? e : new Error(msg);
    }

    // ── DISPOSITION COVERAGE CHECK ──
    // Every enumerated Stage 8 candidate must carry an explicit verdict.
    // Missing rows trigger a targeted retry; anything the model still refuses
    // to account for is written into the ledger as an explicit rejection with
    // a stated reason, so nothing is ever filtered silently.
    if (stage8Candidates.length > 0) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const missing = missingDispositions(stage8Candidates, output);
        if (missing.length === 0) break;
        await setRetryStatus(
          data.sessionId,
          `Stage 9 disposition ledger incomplete — requesting reasons for ${missing.length} unaccounted candidate(s)...`,
        );
        let rows = "";
        try {
          const rowsBox: { value?: string } = {};
          yield* awaitWithDeltaKeepAlive(collectClaudeText({
            systemPrompt: STAGE_9_SYSTEM_PROMPT + stage9Directive,
            userMessage: `${userMessage}\n\n==== YOUR PREVIOUS OUTPUT ====\n${output}${buildCoverageRetryNote(missing)}`,
            maxTokens: 8000,
            sessionId: data.sessionId,
            stageLabel: `Stage 9 (disposition coverage retry ${attempt})`,
            stageNumber: "9",
            stageName: "Distinctiveness Check",
          }), rowsBox);
          rows = rowsBox.value ?? "";
        } catch (e) {
          console.error(
            `[stage9] session=${data.sessionId} disposition retry ${attempt} failed: ${
              e instanceof Error ? e.message : String(e)
            }`,
          );
        }
        const accepted = rows
          .split("\n")
          .filter((l) => missing.some((m) => new RegExp(`\\b${m.id}\\b`, "i").test(l)))
          .join("\n");
        if (accepted.trim()) {
          const addition = appendDispositionCompletion({
            output,
            candidates: stage8Candidates,
            extraRows: accepted,
          });
          const delta = addition.slice(output.length);
          output = addition;
          yield { delta };
        }
      }
      const stillMissing = missingDispositions(stage8Candidates, output);
      if (stillMissing.length > 0) {
        const forced = appendDispositionCompletion({
          output,
          candidates: stage8Candidates,
          extraRows: buildForcedRejectionRows(
            stillMissing,
            "REJECTED — not carried into the Stage 9 set. The reviewer returned no reason for this candidate after two coverage retries; recorded here so the ledger accounts for every input rather than dropping it silently.",
          ),
        });
        const delta = forced.slice(output.length);
        output = forced;
        yield { delta };
      }
    }

    await setRetryStatus(data.sessionId, null);


    // Read pre-generated LOC output from DB (parallel track). Do NOT
    // regenerate here — LOC is authoritative from its own runner. If it
    // hasn't finished yet the Stage 9 UI shows a "LOC still generating"
    // affordance separately.
    const { data: locRow } = await supabaseAdmin
      .from("sessions")
      .select("stage_9_leftofcentre_output, loc_decision_packages")
      .eq("id", data.sessionId)
      .single<{
        stage_9_leftofcentre_output: string | null;
        loc_decision_packages: unknown;
      }>();
    const leftOfCentre = locRow?.stage_9_leftofcentre_output ?? "";
    if (leftOfCentre) yield { delta: leftOfCentre };

    // ── ITEM 6 — LOC candidates routed through the SAME Stage 9 logic ──
    // Batched (chunks of 5, fired in parallel) rather than one enlarged call,
    // so token budget and wall clock stay safe. Merged into stage_9_output so
    // Stage 10 scores Funnel and LOC propositions on equal footing.
    let locDistinctiveness = "";
    try {
      const { runStage9LocBatches, extractLocCandidates } = await import(
        "./stage9-loc-batch.server"
      );
      const candidates = extractLocCandidates(locRow?.loc_decision_packages);
      if (candidates.length > 0) {
        await setRetryStatus(
          data.sessionId,
          `Running Stage 9 distinctiveness pass over ${candidates.length} Left-of-Centre candidates...`,
        );
        const locBox: { value?: string } = {};
        yield* awaitWithDeltaKeepAlive(runStage9LocBatches({
          sessionId: data.sessionId,
          brandName: session.brand_name,
          category: session.category,
          cmm: session.stage_2_output ?? "",
          stage7DominantSignal: session.stage_7_output ?? undefined,
          candidates,
          competitorOwnedConditionalWords: coreCompetitorOwnedConditional,
        }), locBox);
        locDistinctiveness = locBox.value ?? "";
        if (locDistinctiveness) {
          output = `${output}${locDistinctiveness}`;
          yield { delta: locDistinctiveness };
        }
      }
    } catch (e) {
      console.error(
        `[stage9] session=${data.sessionId} LOC distinctiveness batch failed: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
    await setRetryStatus(data.sessionId, null);

    const combined = output + leftOfCentre;

    // A retry started while this attempt was still working: the newer attempt
    // owns the stage, so this older answer is discarded, not saved over it.
    if (await supersededByNewerAttempt()) {
      throw new Error("Stage 9 was restarted while this attempt was still running. This older answer was discarded.");
    }

    const { error: updateErr } = await saveStructuredStage(
      () => supabaseAdmin
      .from("sessions")
      .update({
        stage_9_output: output,
        stage_9_error: null,
        ...(() => {
          const v = resolveStructuredRecord("9", structuredBlock, output);
          return { stage_9_structured: v.structured, stage_9_structured_error: v.error };
        })(),
        stage_status: "complete:9",
      } as never)
      .eq("id", data.sessionId),
      (message) => supabaseAdmin.from("sessions").update({ stage_9_error: message }).eq("id", data.sessionId),
      "Stage 9 structured output save",
    );
    if (updateErr) throw new Error(`Failed to save Stage 9 output: ${updateErr.message}`);

    // Stage 9 is saved: the note it ran with no longer needs keeping for a retry.
    try {
      const { data: noteRow } = await supabaseAdmin
        .from("sessions")
        .select("stage_amendments")
        .eq("id", data.sessionId)
        .maybeSingle();
      const notes = { ...((noteRow?.stage_amendments ?? {}) as AmendmentMap) };
      if (appliedKey("9") in notes) {
        delete notes[appliedKey("9")];
        await supabaseAdmin.from("sessions").update({ stage_amendments: notes as never }).eq("id", data.sessionId);
      }
    } catch {
      /* best-effort */
    }


    yield {
      done: true as const,
      output: combined,
      coreOutput: output,
      leftOfCentreOutput: leftOfCentre,
    };
  });
