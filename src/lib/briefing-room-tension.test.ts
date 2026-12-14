import { describe, expect, it } from "vitest";
import { buildHandoffPayload, type WorkspaceForHandoff } from "./briefing-room-handoff";
import {
  HUMAN_TENSION_SOURCE,
  anchoredTensionIn,
  field4TensionIn,
  selectedTension,
  shippedBrief,
  syncTensionEdit,
  tensionPlaces,
  withEditedSelectedTension,
  withHumanTension,
} from "./briefing-room-tension";
import { buildStage1UserMessage, STAGE_1_SYSTEM_PROMPT } from "./stage1-prompt";
import type { Step4Output } from "./briefing-room-prompts";

// Marlowe Motor Company practice data only.
const GENERATED: Step4Output = {
  candidate_tensions: [
    {
      statement: "Marlowe sells certainty about resale value, but its buyers only trust what they can verify themselves.",
      collided_truth_indices: [0, 1],
      frame: "problem",
      why_it_matters: "The guarantee is the product, and nobody believes a guarantee they cannot check.",
    },
    {
      statement: "Marlowe promises a lifetime relationship while its dealers are paid per transaction.",
      collided_truth_indices: [1, 2],
      frame: "both",
      why_it_matters: "The incentive contradicts the promise.",
    },
  ],
  no_tension_flag: false,
  no_tension_reason: "",
};
const HUMAN = "Marlowe asks drivers to trust a signed number; the trade teaches them that every number is a negotiation.";
const WHY = "Until the number is seen as fixed, the signature reads as an opening bid.";

function ws(tensions: Step4Output, index: number | null): WorkspaceForHandoff {
  return {
    brand_name: "Marlowe Motor Company",
    category: "Automotive retail",
    diagnosis: {
      real_problem: { statement: "Buyers discount the guarantee.", sources: ["brief"] },
      real_opportunity: { statement: "Own the fixed number.", sources: ["brief"] },
      why_are_we_here: { statement: "Resale anxiety.", sources: ["brief"] },
      problem_shapes: [],
      gaps: [],
    } as never,
    truths: { truths: [], missing_types: [], missing_generative_qualitative_fact: false } as never,
    relevance: { relevance: [], summary: "" } as never,
    tensions,
    selected_frame: "problem",
    selected_tension_index: index,
    llm_fields: { f4_barrier: "Buyers treat every dealer figure as provisional." },
  };
}

function section2Input(briefText: string): string {
  return buildStage1UserMessage({ brandName: "Marlowe Motor Company", category: "Automotive retail", briefText });
}

describe("human-written tension (Step 4)", () => {
  const written = withHumanTension(GENERATED, { statement: HUMAN, whyItMatters: WHY, frame: "problem" });

  it("is saved beside the generated candidates, selected and marked human input", () => {
    expect(written.tensions.candidate_tensions.slice(0, 2)).toEqual(GENERATED.candidate_tensions);
    expect(written.index).toBe(2);
    const t = selectedTension(written.tensions, written.index);
    expect(t?.statement).toBe(HUMAN);
    expect(t?.why_it_matters).toBe(WHY);
    expect(t?.source).toBe(HUMAN_TENSION_SOURCE);
  });

  it("writing again replaces the human tension, never a generated one", () => {
    const again = withHumanTension(written.tensions, { statement: "A second wording of it.", whyItMatters: WHY, frame: "problem" });
    expect(again.index).toBe(2);
    expect(again.tensions.candidate_tensions).toHaveLength(3);
    expect(again.tensions.candidate_tensions.slice(0, 2)).toEqual(GENERATED.candidate_tensions);
  });

  it("reaches the Stage 1 input unchanged, in the same anchor a generated tension uses", () => {
    const human = buildHandoffPayload(ws(written.tensions, written.index));
    const generated = buildHandoffPayload(ws(GENERATED, 0));
    expect(human.ready).toBe(true);
    const shipped = shippedBrief(human.briefText, human.briefFields).briefText;
    const message = section2Input(shipped);
    expect(anchoredTensionIn(message)).toBe(HUMAN);
    expect(field4TensionIn(message)).toBe(HUMAN);
    expect(message).toContain(`  ${HUMAN}\n  Frame: problem | Why it matters: ${WHY}\n  Source: human input`);
    // Same header, same position, same Stage 1 rule as a generated tension.
    const header = (t: string) => t.split("\n").find((l) => l.startsWith("ANCHORED TENSION"));
    expect(header(human.briefText)).toBe(header(generated.briefText));
    expect(STAGE_1_SYSTEM_PROMPT).toContain("Section 2 (Underlying Strategic Problem) MUST preserve this tension");
    expect(generated.briefText).not.toContain("Source: human input");
  });

  it("stands when the generated search raised its no-tension flag", () => {
    const flagged: Step4Output = { candidate_tensions: [], no_tension_flag: true, no_tension_reason: "Nothing collided." };
    const w = withHumanTension(flagged, { statement: HUMAN, whyItMatters: WHY, frame: "both" });
    const p = buildHandoffPayload(ws(w.tensions, w.index));
    expect(anchoredTensionIn(p.briefText)).toBe(HUMAN);
    expect(p.briefText).not.toContain("ANCHORED TENSION: NONE");
    expect(p.ready).toBe(true);
    // Without a human tension the flag behaves as before.
    const none = buildHandoffPayload(ws(flagged, null));
    expect(none.briefText).toContain("ANCHORED TENSION: NONE");
  });

  it("collapses line breaks so the tension stays on one line", () => {
    const w = withHumanTension(GENERATED, { statement: "Line one\n\nline two", whyItMatters: WHY, frame: "problem" });
    expect(selectedTension(w.tensions, w.index)?.statement).toBe("Line one line two");
  });
});

describe("Step 5 edit of the anchored tension", () => {
  const EDIT = "Marlowe signs the number; the buyer still expects to haggle it.";

  for (const [label, tensions, index] of [
    ["a generated tension", GENERATED, 0],
    ["a human-written tension", withHumanTension(GENERATED, { statement: HUMAN, whyItMatters: WHY, frame: "problem" }).tensions, 2],
  ] as const) {
    it(`updates the anchor, field 4 and the shipped brief_text for ${label}`, () => {
      const preview = buildHandoffPayload(ws(tensions, index));
      const before = tensionPlaces(preview.briefText, preview.briefFields);
      expect(new Set(Object.values(before)).size).toBe(1);

      const synced = syncTensionEdit(preview.briefText, preview.briefFields, EDIT);
      const after = tensionPlaces(synced.briefText, synced.fields);
      expect(after).toEqual({ anchored: EDIT, field4: EDIT, briefTextAnchor: EDIT, briefTextField4: EDIT });
      const shipped = shippedBrief(synced.briefText, synced.fields).briefText;
      expect(shipped).not.toContain(before.anchored);
      expect(shipped.match(/Source: human input/g)).toHaveLength(2);
      expect(anchoredTensionIn(section2Input(shipped))).toBe(EDIT);

      // What is saved gives the same brief when Step 5 is previewed again.
      const saved = withEditedSelectedTension(tensions, index, EDIT, "problem");
      expect(saved.tensions.candidate_tensions.slice(0, 2)).toEqual(GENERATED.candidate_tensions);
      const rebuilt = buildHandoffPayload(ws(saved.tensions, saved.index));
      expect(tensionPlaces(rebuilt.briefText, rebuilt.briefFields)).toEqual(after);
      expect(rebuilt.briefFields.sections["f4_barrier"]).toBe(synced.fields.sections["f4_barrier"]);
    });
  }

  it("records the generated wording an edit started from", () => {
    const saved = withEditedSelectedTension(GENERATED, 0, EDIT, "problem");
    const t = selectedTension(saved.tensions, saved.index);
    expect(t?.edited_from).toBe(GENERATED.candidate_tensions[0]?.statement);
    expect(t?.why_it_matters).toBe(GENERATED.candidate_tensions[0]?.why_it_matters);
    expect(t?.source).toBe(HUMAN_TENSION_SOURCE);
  });

  it("keeps field 4 matching the anchor even if its tension line is retyped by hand", () => {
    const preview = buildHandoffPayload(ws(GENERATED, 0));
    const f4 = (preview.briefFields.sections["f4_barrier"] ?? "").replace(
      GENERATED.candidate_tensions[0]!.statement,
      "Something else entirely.",
    );
    const drifted = { ...preview.briefFields, sections: { ...preview.briefFields.sections, f4_barrier: f4 } };
    const places = tensionPlaces(preview.briefText, drifted);
    expect(new Set(Object.values(places))).toEqual(new Set([GENERATED.candidate_tensions[0]!.statement]));
  });
});
