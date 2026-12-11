import { validateStructured, type StructuredStage, type ValidationOutcome } from "./structured-output";
import { recoverSavedStage } from "./saved-stage-records";
import { confirmWrite } from "./confirm-write";

import { readStage13Forcing } from "./saved-stage-records";

type Json = Record<string, unknown>;
const parseBlock = (block: string | null): Json | null => {
  if (!block) return null;
  try { const j: unknown = JSON.parse(block.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim()); return j && typeof j === "object" && !Array.isArray(j) ? j as Json : null; }
  catch { return null; }
};
const TRIGGERS = ["behavioural_capacity", "tonal_compatibility", "product_truth_alignment", "historical_consistency"];

/**
 * Stage 13 data blocks arrive with the forcing test half-filled (a result under another key, or no path text).
 * The missing parts are taken from Section 2B of the same written answer, word for word; nothing is generated or rescored.
 */
export function completeStage13Block(block: string | null, text: string): string | null {
  const j = parseBlock(block);
  if (!j) return null;
  const written = readStage13Forcing(text);
  const ft = j["forcing_test"];
  if (ft && typeof ft === "object") {
    const f = ft as Json;
    const named = [f["verdict"], f["result"], f["outcome"]].find((v): v is string => typeof v === "string" && /FORCING PROPOSITION|GENUINE MISMATCH/i.test(v));
    const verdict = named ? (/GENUINE MISMATCH/i.test(named) ? "GENUINE MISMATCH" : "FORCING PROPOSITION") : written?.verdict;
    const reason = [f["path_or_reason"], f["path"], f["reason"], f["reasoning"], f["rationale"], f["explanation"]].find((v): v is string => typeof v === "string" && !!v.trim()) ?? written?.path_or_reason;
    if (f["triggered"] === false && !named) j["forcing_test"] = null;
    else if (verdict && reason) j["forcing_test"] = { triggered: true, verdict, path_or_reason: reason };
  } else if (ft == null && written) {
    const cred = (j["credibility"] ?? {}) as Record<string, { score?: unknown } | undefined>;
    if (TRIGGERS.some((k) => typeof cred[k]?.score === "number" && (cred[k]!.score as number) <= 5)) j["forcing_test"] = { triggered: true, ...written };
  }
  if (typeof j["verdict"] === "string") j["verdict"] = j["verdict"].replace(/\s+[–-]\s+/g, " — ").trim();
  return JSON.stringify(j);
}

/** Retry local extraction without making another model call or altering stage prose. */
export function resolveStructuredRecord(stage: StructuredStage, block: string | null, text: string,
  context: Parameters<typeof validateStructured>[2] = {}): ValidationOutcome {
  let result = validateStructured(stage, block, context);
  if (result.structured) return result;
  result = validateStructured(stage, block, context);
  if (stage === "13") {
    const completed = completeStage13Block(block, text);
    const again = completed ? validateStructured("13", completed, context) : null;
    if (again?.structured) return again;
  }
  const recovered = stage === "9" ? null : recoverSavedStage(stage, text);
  if (recovered && stage === "13" && context.current) {
    // The baseline scores exist only in the data block: keep them when the rest is read from the written answer.
    const { recovery, ...rest } = recovered;
    const withBaseline = validateStructured("13", JSON.stringify({ ...rest, current_position: parseBlock(block)?.["current_position"] ?? null }), context);
    if (withBaseline.structured) return { structured: { ...withBaseline.structured, recovery }, error: null };
  }
  return recovered ? { structured: recovered, error: null } : {
    structured: null, error: `Platform structured-data error after retry: ${result.error}`,
  };
}

/** Preserve the original atomic payload on retry, then durably record a platform error. */
export async function saveStructuredStage(
  write: () => PromiseLike<{ error: { message: string } | null }>,
  recordError: (message: string) => PromiseLike<{ error: { message: string } | null }>,
  label: string,
): Promise<{ error: { message: string } | null }> {
  const result = await confirmWrite(write, label);
  if (result.ok) return { error: null };
  const message = `Platform structured-data save error after retry: ${result.error}`;
  const recorded = await confirmWrite(() => recordError(message), `${label} error record`);
  if (!recorded.ok) console.error(`${label}: platform error could not be persisted`);
  return { error: { message } };
}