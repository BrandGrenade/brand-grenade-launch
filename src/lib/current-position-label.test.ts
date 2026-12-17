import { describe, expect, it } from "vitest";
import { currentPositionLabel, labelledCurrentPosition, BG_POSITION_LABEL } from "./current-position-label";
import { resolveCurrentProposition } from "./structured-output";

const publicBrief = { derivationLabel: "Owner-stated (public)", source: "Marlowe Motor Company About Us", sourceDate: "2026-03-01", sourceQuote: "We keep our word." };
describe("current-position provenance labels", () => {
  it("keeps Client-supplied only with recorded client supply", () => {
    expect(currentPositionLabel({}, { validate_brief: { derivationLabel: "Client-supplied" } })).toBe("Client-supplied");
    expect(currentPositionLabel({ source_manifest: { derivation_label: "Client-supplied" } })).toBe("Client-supplied");
    expect(currentPositionLabel({ evidence_label: "Client-supplied" })).toBe(BG_POSITION_LABEL);
  });
  it("uses Owner-stated (public) only for a sourced, dated and quoted owner statement", () => {
    expect(currentPositionLabel({}, { validate_brief: publicBrief })).toBe("Owner-stated (public)");
    expect(currentPositionLabel({}, { validate_brief: { ...publicBrief, sourceQuote: "" } })).toBe(BG_POSITION_LABEL);
    expect(currentPositionLabel({ source_manifest: { derivation_label: "Owner-stated (public)", proposition_source: publicBrief.source, proposition_source_date: publicBrief.sourceDate, proposition_source_quote: publicBrief.sourceQuote } })).toBe("Owner-stated (public)");
  });
  it("labels BG-derived and missing provenance as analysis, never client evidence", () => {
    expect(currentPositionLabel({ derivation_label: "BG-derived" })).toBe(BG_POSITION_LABEL);
    expect(resolveCurrentProposition({ current_proposition: "We keep our word." })).toMatchObject({ evidenceLabel: BG_POSITION_LABEL });
    expect(resolveCurrentProposition({ current_proposition: "We keep our word.", validate_brief: publicBrief })).toMatchObject({ evidenceLabel: "Owner-stated (public)" });
  });
  it("changes only labels on a copy; scores, selection, verdict and the locked source stay exact", () => {
    const saved = { line: "Marlowe keeps its word.", evidence_label: "Client-supplied", composite: 67.5, code_verdict: "PASS", is_current: true, excluded_from_selection: true, fame: { score: 8, justification: "Saved reason." } };
    const before = JSON.stringify(saved);
    const result = labelledCurrentPosition(saved, { validate_brief: publicBrief });
    expect(result).toEqual({ ...saved, evidence_label: "Owner-stated (public)", proposition_source_label: "Owner-stated (public)" });
    expect(JSON.stringify(saved)).toBe(before);
    expect(labelledCurrentPosition(result, { validate_brief: publicBrief })).toEqual(result);
  });
});