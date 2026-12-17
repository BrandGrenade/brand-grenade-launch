import { describe, expect, it } from "vitest";
import { BG_ANALYSIS_LABEL, SUPPLIER_NOT_RECORDED, relabelValuationEvidence } from "./valuation-evidence-label";

const RUN = "11111111-2222-4333-8444-555555555555";
const line = "**Current brand position:** Marlowe keeps its word\n\n**Evidence:** Client-supplied; source: Marlowe Motor Company brand book; date: 2026-03-01.";
const doc = [
  `# SECTION ONE\n\n${line}\n\n- **Fame: 6/10.** Known regionally.`,
  `# SECTION THREE\n\n${line}\n\n- **T1 — Factual Falsity: PASS.** Holds.`,
  `# SECTION FOUR\n\n${line}\n\n- **Product Truth Alignment: 7/10.** Fits.`,
].join("\n\n");
const validate = (derivationLabel: string) => ({ derivationLabel, source: "Marlowe site", sourceDate: "2026-03-01", sourceQuote: "We keep our word." });

describe("Valuation Input Brief evidence wording", () => {
  it("labels BG's own scoring as BG analysis (not fact), with the run and the stage", () => {
    const out = relabelValuationEvidence(doc, { id: RUN, validate_brief: validate("Owner-stated (public)") });
    expect(out).not.toContain("**Evidence:**");
    expect(out).toContain(`${BG_ANALYSIS_LABEL} · run ${RUN} · Stage 10, Proposition Scoring.`);
    expect(out).toContain(`${BG_ANALYSIS_LABEL} · run ${RUN} · Stage 11, Integrity Testing.`);
    expect(out).toContain(`${BG_ANALYSIS_LABEL} · run ${RUN} · Stage 13, Brand Fit Validation.`);
  });
  it("does not call an owner-stated or BG-derived proposition client-supplied", () => {
    expect(relabelValuationEvidence(doc, { id: RUN, validate_brief: validate("Owner-stated (public)") })).not.toContain("Client-supplied");
    expect(relabelValuationEvidence(doc, { id: RUN, validate_brief: validate("BG-derived") })).toContain("**Proposition source:** BG-derived; source: Marlowe Motor Company brand book");
  });
  it("keeps Client-supplied only where the run records that the client supplied it", () => {
    expect(relabelValuationEvidence(doc, { id: RUN, validate_brief: validate("Client-supplied") })).toContain("**Proposition source:** Client-supplied; source:");
    const unknown = relabelValuationEvidence(doc, { id: RUN });
    expect(unknown).not.toContain("Client-supplied");
    expect(unknown).toContain(`**Proposition source:** ${SUPPLIER_NOT_RECORDED};`);
  });
  it("keeps a stored label other than Client-supplied as stored", () => {
    expect(relabelValuationEvidence(doc.replaceAll("Client-supplied", "Unverified"), { id: RUN })).toContain("**Proposition source:** Unverified; source:");
  });
  it("changes nothing else and is safe to apply twice", () => {
    const once = relabelValuationEvidence(doc, { id: RUN, validate_brief: validate("Owner-stated (public)") });
    expect(relabelValuationEvidence(once, { id: RUN, validate_brief: validate("Owner-stated (public)") })).toBe(once);
    expect(once).toContain("- **Fame: 6/10.** Known regionally.");
    expect(once).toContain("**Current brand position:** Marlowe keeps its word");
    expect(relabelValuationEvidence("No current position block here.", { id: RUN })).toBe("No current position block here.");
  });
});
