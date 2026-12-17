import { resolveStructuredRecord, saveStructuredStage } from "./structured-stage-save";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { streamClaude } from "./claude.server";
import { STAGE_13_SYSTEM_PROMPT, buildStage13UserMessage } from "./stage13-prompt";
import { resolveCurrentProposition, splitStructured, structuredInstruction } from "./structured-output";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSessionAccess } from "@/lib/auth-helpers.server";
import { assertUpstreamStageOutput } from "./pipeline-integrity";
import { findBannedWordHits, generateWithBannedWordGate, type OutputGateMode } from "./output-banned-word-gate";
import { buildDiagnosticValuation } from "./diagnostic-valuation";
import { selectionRationaleText } from "./selection-rationale";

const BrandIntelInput = z.object({
  sessionId: z.string().uuid(),
  brandIntelligence: z.record(z.string(), z.string().max(20000)),
});

export const saveBrandIntelligence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => BrandIntelInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertSessionAccess(data.sessionId, context.userId);
    const { error } = await supabaseAdmin
      .from("sessions")
      .update({ brand_intelligence: data.brandIntelligence })
      .eq("id", data.sessionId);
    if (error) throw new Error(`Failed to save brand intelligence: ${error.message}`);
    return { ok: true };
  });

const Input = z.object({ sessionId: z.string().uuid() });

const STAGE_13_POISON_WORDS = [
  "transformation", "journey", "authentic", "authenticity", "empowerment", "innovation", "seamless",
  "ecosystem", "unleash", "elevate", "redefine",
] as const;

async function collectClaudeText(args: Parameters<typeof streamClaude>[0]): Promise<string> {
  let text = "";
  for await (const delta of streamClaude(args)) text += delta;
  return text;
}

function intelToText(intel: unknown): string {
  if (!intel || typeof intel !== "object") return "";
  const entries = Object.entries(intel as Record<string, unknown>);
  return entries
    .filter(([, v]) => typeof v === "string" && v.trim().length > 0)
    .map(([k, v]) => `## ${k}\n${v as string}`)
    .join("\n\n");
}

export const runStage13 = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => Input.parse(i))
  .handler(async function* ({ data, context }) {
    await assertSessionAccess(data.sessionId, context.userId);
    const { requireConfirmedSelection } = await import("./checkpoint-gate");
    await requireConfirmedSelection(data.sessionId, "C");
    await assertUpstreamStageOutput(data.sessionId, 13);
    const { data: session, error } = await supabaseAdmin
      .from("sessions")
      .select(
        "checkpoint_c_confirmed_at, exploration_brief, brand_name, category, selected_smp, selected_smp_field_name, selection_rationale, stage_2_output, stage_10_output, stage_11_output, stage_12_output, stage_13_output, brand_intelligence, is_preflight_test, brief_type, current_proposition, current_proposition_source, current_proposition_date, brand_positioning, run_mode, validate_brief, stage_9_structured, stage_10_structured, stage_11_structured"
      )
      .eq("id", data.sessionId)
      .single();
    if (error || !session) throw new Error(`Session not found: ${error?.message ?? "no row"}`);
    if (!session.selected_smp) throw new Error("Selected SMP missing — Stage 12 must be confirmed");
    const selectedSmp = session.selected_smp;
    // Runs testing an existing strategy: Stage 13 runs on the proposition the verdict decision set, never on the blind pick.
    const { requireVerdictDecisionBeforeStage13 } = await import("./incumbent/stage-gate.server");
    const handoverNote = session.stage_13_output ? null : await requireVerdictDecisionBeforeStage13(data.sessionId, selectedSmp, session.checkpoint_c_confirmed_at);
    if (!session.brand_intelligence) throw new Error("Brand Intelligence not supplied");
    if (session.stage_13_output) {
      yield { delta: session.stage_13_output };
      yield { done: true as const, output: session.stage_13_output };
      return;
    }

    const { error: claimError } = await supabaseAdmin
      .from("sessions")
      .update({ current_stage: 13, status: "running", stage_status: "running:13", stage_13_error: null })
      .eq("id", data.sessionId)
      .filter("checkpoint_c_confirmed_at", session.checkpoint_c_confirmed_at ? "eq" : "is", session.checkpoint_c_confirmed_at ?? "null")
      .not("stage_status", "like", "running%")
      .is("stage_13_output", null)
      .select("id").single();
    if (claimError) throw new Error("Stage 13 is already running, or the selection changed. Reload before continuing.");

    // T1: Deal briefs also score the current proposition's credibility (baseline only) in this same call.
    const current = session.brief_type === 'deal' || session.exploration_brief ? resolveCurrentProposition(session) : undefined;
    let output = "";
    let structuredBlock: string | null = null;
    try {
      const userMessage = buildStage13UserMessage({
          brandName: session.brand_name,
          category: session.category,
          selectedSMP: session.selected_smp,
          selectedSMPFieldName: session.selected_smp_field_name ?? "",
          stage12Output: handoverNote ?? (session.selection_rationale ? selectionRationaleText(session.selected_smp, session.selection_rationale as Record<string, string>) : ""),
          stage10Output: "",
          stage11Output: "",
          cmm: "",
          brandIntelligence: intelToText(session.brand_intelligence),
        });
      const mode: OutputGateMode = session.is_preflight_test === true ? "test" : "live";
      const gated = await generateWithBannedWordGate({
        stageLabel: "Stage 13",
        columnLabel: "stage_13_output",
        mode,
        maxAttempts: 3,
        validate: (text) =>
          findBannedWordHits({
            text: splitStructured(text).text,
            terms: STAGE_13_POISON_WORDS,
            rule: "stage13-poison-words",
            stageLabel: "Stage 13",
            columnLabel: "stage_13_output",
          }),
        generate: (attempt, retryNote) =>
          collectClaudeText({
            systemPrompt: STAGE_13_SYSTEM_PROMPT,
            userMessage: `${userMessage}${structuredInstruction("13", current)}${retryNote ?? ""}`,
            sessionId: data.sessionId,
            stageLabel: attempt === 1 ? "Stage 13" : `Stage 13 (sanitiser retry ${attempt})`,
            maxTokens: 64000,
            stageNumber: "13",
            stageName: "Brand Fit Validation",
          }),
      });
      const split = splitStructured(gated.output);
      output = split.text;
      structuredBlock = split.block;
      yield { delta: output };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Stage 13 failed";
      await supabaseAdmin.from("sessions").update({ stage_13_error: msg, stage_status: "error:13" }).eq("id", data.sessionId).filter("checkpoint_c_confirmed_at", session.checkpoint_c_confirmed_at ? "eq" : "is", session.checkpoint_c_confirmed_at ?? "null");
      throw new Error(msg);
    }

    const v = resolveStructuredRecord("13", structuredBlock, output, { current });
    // Assemble before the completion update: the database locks that same write.
    // No later-stage execution, unlocked window, backfill or second model call.
    const diagnosticDocument = session.run_mode === "diagnostic"
      ? { stage_16_valuation_output: buildDiagnosticValuation({ ...session, id: data.sessionId, stage_13_structured: v.structured }) }
      : {};
    const { error: ue } = await saveStructuredStage(
      () => supabaseAdmin
      .from("sessions")
      .update({
        stage_13_output: output,
        stage_13_error: null,
        stage_status: "complete:13",
        stage_13_structured: v.structured,
        stage_13_structured_error: v.error,
        ...diagnosticDocument,
      } as never)
      .eq("id", data.sessionId)
      .filter("checkpoint_c_confirmed_at", session.checkpoint_c_confirmed_at ? "eq" : "is", session.checkpoint_c_confirmed_at ?? "null")
      .eq("selected_smp", selectedSmp)
      .is("stage_13_output", null)
      .select("id").single(),
      (message) => supabaseAdmin.from("sessions").update({ stage_13_error: message }).eq("id", data.sessionId),
      "Stage 13 structured output save",
    );
    if (ue) throw new Error(`Failed to save Stage 13 output: ${ue.message}`);

    yield { done: true as const, output };
  });
