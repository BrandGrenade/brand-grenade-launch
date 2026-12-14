// Human-written and human-edited tensions for the Briefing Room (Steps 4–5).
// Pure, client-safe. A human tension is stored as one extra candidate beside
// the generated ones (which are never altered), marked source "human input",
// and selected. The same text must appear in three places: the anchor block,
// field 4's load-bearing block, and the brief_text that ships to Stage 1.

import { composeBriefText, type BriefFields } from "./brief-schema";
import type { CandidateTension, Step4Output } from "./briefing-room-prompts";

export const HUMAN_TENSION_SOURCE = "human input" as const;
export const ANCHOR_TENSION_HEADER = "ANCHORED TENSION (load-bearing";
export const FIELD4_TENSION_HEADER = "LOAD-BEARING TENSION — PRESERVE VERBATIM";
export const HUMAN_SOURCE_LINE = `  Source: ${HUMAN_TENSION_SOURCE}`;
const ANCHOR_END_MARKER = "=== END BRIEFING ROOM STRATEGIC ANCHOR ===";

/** The brief formats are line-based, so a tension is always one line. */
export function cleanTensionText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function isHumanTension(t: CandidateTension | null | undefined): boolean {
  return t?.source === HUMAN_TENSION_SOURCE;
}

/** The tension that drives the brief. A human-written tension stands even
 *  when the generated search raised its no-tension flag. */
export function selectedTension(
  tensions: Step4Output | null | undefined,
  index: number | null | undefined,
): CandidateTension | null {
  if (!tensions || typeof index !== "number") return null;
  const t = tensions.candidate_tensions[index];
  if (!t) return null;
  if (tensions.no_tension_flag && !isHumanTension(t)) return null;
  return t;
}

/** Add or replace the single human-written candidate. Generated candidates
 *  keep their text and their positions. */
export function withHumanTension(
  tensions: Step4Output,
  input: {
    statement: string;
    whyItMatters: string;
    frame: CandidateTension["frame"];
    editedFrom?: string;
    collidedTruthIndices?: number[];
    writtenAt?: string;
  },
): { tensions: Step4Output; index: number } {
  const statement = cleanTensionText(input.statement);
  if (statement.length < 3) throw new Error("Write the tension before saving.");
  const human: CandidateTension = {
    statement,
    collided_truth_indices: input.collidedTruthIndices ?? [],
    frame: input.frame,
    why_it_matters: cleanTensionText(input.whyItMatters),
    source: HUMAN_TENSION_SOURCE,
    ...(input.editedFrom ? { edited_from: input.editedFrom } : {}),
    ...(input.writtenAt ? { written_at: input.writtenAt } : {}),
  };
  const list = [...tensions.candidate_tensions];
  const existing = list.findIndex((c) => isHumanTension(c));
  const index = existing === -1 ? list.length : existing;
  list[index] = human;
  return { tensions: { ...tensions, candidate_tensions: list }, index };
}

/** A Step 5 edit of the selected tension. Editing a generated candidate keeps
 *  it intact and records the edit as the human candidate, with its origin. */
export function withEditedSelectedTension(
  tensions: Step4Output,
  selectedIndex: number | null,
  statement: string,
  fallbackFrame: CandidateTension["frame"],
  writtenAt?: string,
): { tensions: Step4Output; index: number } {
  const current = selectedTension(tensions, selectedIndex);
  const origin = current
    ? isHumanTension(current)
      ? current.edited_from
      : current.statement
    : undefined;
  return withHumanTension(tensions, {
    statement,
    whyItMatters: current?.why_it_matters ?? "",
    frame: current?.frame ?? fallbackFrame,
    collidedTruthIndices: current?.collided_truth_indices ?? [],
    ...(origin ? { editedFrom: origin } : {}),
    ...(writtenAt ? { writtenAt } : {}),
  });
}

function rewriteBlock(text: string, header: string, statementLine: string): string {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.trimStart().startsWith(header));
  if (i === -1) return text;
  if (i + 1 >= lines.length) lines.push(statementLine);
  else lines[i + 1] = statementLine;
  let j = i + 2;
  if (/^\s*(Frame:|Why it matters:)/.test(lines[j] ?? "")) j += 1;
  if (!/^\s*Source: human input\s*$/.test(lines[j] ?? "")) lines.splice(j, 0, HUMAN_SOURCE_LINE);
  return lines.join("\n");
}

/** Rewrite the tension in any text holding the anchor block, field 4's
 *  load-bearing block, or both, and mark it as human input. */
export function applyTensionToText(text: string, statement: string): string {
  const s = cleanTensionText(statement);
  return rewriteBlock(
    rewriteBlock(text, ANCHOR_TENSION_HEADER, `  ${s}`),
    FIELD4_TENSION_HEADER,
    `  "${s}"`,
  );
}

function lineAfter(text: string, header: string): string | null {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => l.trimStart().startsWith(header));
  const next = i === -1 ? undefined : lines[i + 1];
  return next === undefined ? null : next.trim();
}

export function anchoredTensionIn(text: string): string | null {
  return lineAfter(text, ANCHOR_TENSION_HEADER);
}

export function field4TensionIn(text: string): string | null {
  const l = lineAfter(text, FIELD4_TENSION_HEADER);
  if (l === null) return null;
  return l.replace(/^"/, "").replace(/"$/, "");
}

export function extractAnchorBlock(briefText: string): string {
  const idx = briefText.indexOf(ANCHOR_END_MARKER);
  if (idx < 0) return "";
  return briefText.slice(0, idx + ANCHOR_END_MARKER.length);
}

/** Step 5 edit: update the anchor block and field 4 together. */
export function syncTensionEdit(
  previewBriefText: string,
  fields: BriefFields,
  statement: string,
): { briefText: string; fields: BriefFields } {
  const f4 = fields.sections["f4_barrier"] ?? "";
  return {
    briefText: applyTensionToText(previewBriefText, statement),
    fields: {
      ...fields,
      sections: { ...fields.sections, f4_barrier: applyTensionToText(f4, statement) },
    },
  };
}

/** The exact brief that ships to Stage 1: the anchor block, then the edited
 *  fields. Field 4's load-bearing tension is brought back in line with the
 *  anchored tension if it was changed by hand, so the two cannot differ. */
export function shippedBrief(
  previewBriefText: string,
  fields: BriefFields,
): { briefText: string; briefFields: BriefFields } {
  const anchor = extractAnchorBlock(previewBriefText);
  const anchored = anchoredTensionIn(anchor);
  const f4 = fields.sections["f4_barrier"] ?? "";
  const inField = field4TensionIn(f4);
  let briefFields = fields;
  if (anchored !== null && inField !== null && inField !== anchored) {
    const lines = f4.split("\n");
    const i = lines.findIndex((l) => l.trimStart().startsWith(FIELD4_TENSION_HEADER));
    lines[i + 1] = `  "${anchored}"`;
    briefFields = { ...fields, sections: { ...fields.sections, f4_barrier: lines.join("\n") } };
  }
  const composed = composeBriefText(briefFields);
  return { briefText: anchor ? `${anchor}\n\n${composed}` : composed, briefFields };
}

/** The tension as it stands in each of the three places. */
export function tensionPlaces(previewBriefText: string, fields: BriefFields) {
  const shipped = shippedBrief(previewBriefText, fields);
  return {
    anchored: anchoredTensionIn(extractAnchorBlock(previewBriefText)),
    field4: field4TensionIn(shipped.briefFields.sections["f4_barrier"] ?? ""),
    briefTextAnchor: anchoredTensionIn(shipped.briefText),
    briefTextField4: field4TensionIn(shipped.briefText),
  };
}
