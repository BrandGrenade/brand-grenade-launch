import { describe, expect, it } from "vitest";
import { analysisMode, analysisModeLabel } from "./analysis-mode";

describe("analysis mode read from what a run stored", () => {
  it("names each of the five modes", () => {
    expect(analysisMode({ brief_type: "campaign", run_mode: "full" } as never)).toBe("campaign");
    expect(analysisMode({ brief_type: "deal" })).toBe("deal");
    expect(analysisMode({ brief_type: "campaign", validate_brief: { currentProposition: "Marlowe keeps its word" } })).toBe("validate");
    expect(analysisMode({ brief_type: "campaign", exploration_brief: { mode: "turnaround" } })).toBe("turnaround");
    expect(analysisMode({ brief_type: "campaign", exploration_brief: { mode: "headroom" } })).toBe("headroom");
  });
  it("a diagnostic Campaign run is Campaign, never 'diagnostic'", () => {
    expect(analysisMode({ brief_type: "campaign", exploration_brief: null, validate_brief: null })).toBe("campaign");
  });
  it("uses the mode the database worked out when it is given, and ignores anything else", () => {
    expect(analysisMode({ analysis_mode: "headroom", brief_type: "campaign" })).toBe("headroom");
    expect(analysisMode({ analysis_mode: "diagnostic", brief_type: "deal" })).toBe("deal");
  });
  it("labels read as the user names them", () => {
    expect(["campaign", "deal", "validate", "turnaround", "headroom"].map((m) => analysisModeLabel(m as never))).toEqual(["Campaign", "Deal", "Validate", "Turnaround", "Headroom"]);
  });
});
