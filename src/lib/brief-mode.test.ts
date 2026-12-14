import { describe, it, expect } from "vitest";
import { autoBaselineId, draftFromMeta, briefModeIsSet, emptyModeDraft, metaFromModeDraft, modeOfMeta, savedBriefRunPlan, type ModeDraft } from "./brief-mode";
import { modeFraming } from "./exploration/modes";
import type { BriefFields } from "./brief-schema";

// Marlowe Motor Company practice data only.
const briefingRoomBrief: BriefFields = {
  briefTitle: "Marlowe Motor Company — practice brief", brandName: "Marlowe Motor Company", category: "Automotive retail (practice data)",
  date: "2026-12-14", submittedBy: "Briefing Room", sections: { f1_brand: "Marlowe Motor Company sells and services cars." }, supportingMaterials: [],
};
const BASELINE = "11111111-1111-4111-8111-111111111111";
const turnaround = (): ModeDraft => ({
  ...emptyModeDraft(), mode: "turnaround", runMode: "diagnostic",
  exploration: {
    baselineJobId: BASELINE, market: "Australia",
    performanceSymptoms: "Marlowe showroom visits down 18% while enquiries hold",
    marketsAndChannels: "Australia; dealer network and website",
    knownCommercialFactors: "Marlowe finance rates rose in March",
    partnerHypotheses: "Marlowe buyers trust the cars but not the trade-in price",
  },
});

describe("mode on a saved brief", () => {
  it("a Briefing Room brief with no mode never starts a run", () => {
    expect(briefModeIsSet(briefingRoomBrief)).toBe(false);
    expect(briefModeIsSet(null)).toBe(false);
    expect(savedBriefRunPlan(briefingRoomBrief)).toEqual({ start: false, reason: "no-mode" });
    expect(savedBriefRunPlan(null)).toEqual({ start: false, reason: "no-mode" });
  });

  it("Step 6 cannot save without a chosen mode or with a mode field missing", () => {
    expect(metaFromModeDraft(emptyModeDraft()).meta).toBeNull();
    const t = turnaround();
    for (const k of Object.keys(t.exploration)) {
      const d = { ...t, exploration: { ...t.exploration, [k]: "" } };
      expect(metaFromModeDraft(d).meta, k).toBeNull();
    }
    expect(metaFromModeDraft({ ...emptyModeDraft(), mode: "deal", runMode: "diagnostic" }).meta).toBeNull();
    expect(metaFromModeDraft({ ...emptyModeDraft(), mode: "validate", runMode: "diagnostic" }).meta).toBeNull();
    expect(metaFromModeDraft({ ...emptyModeDraft(), mode: "headroom", runMode: "diagnostic" }).meta).toBeNull();
  });

  it("a Briefing Room brief saved as Turnaround reaches Stage 1 as Turnaround with its Turnaround fields", () => {
    const chosen = metaFromModeDraft(turnaround());
    expect(chosen.meta).not.toBeNull();
    const saved: BriefFields = { ...briefingRoomBrief, briefMeta: chosen.meta! };
    // Saved Briefs stores JSON; the mode must survive the round trip.
    const loaded = JSON.parse(JSON.stringify(saved)) as BriefFields;
    expect(modeOfMeta(loaded.briefMeta)).toBe("turnaround");
    const plan = savedBriefRunPlan(loaded);
    if (!plan.start) throw new Error("expected the saved Turnaround brief to be runnable");
    expect(plan.mode).toBe("turnaround");
    expect(plan.fields.briefType).toBe("campaign");
    expect(plan.fields.runMode).toBe("diagnostic");
    expect(plan.fields.exploration).toEqual({ mode: "turnaround", ...turnaround().exploration });
    // The block Stage 1 receives for this run.
    const framing = modeFraming(plan.fields.exploration, "1");
    expect(framing).toContain("[TURNAROUND CONTEXT]");
    for (const v of Object.values(turnaround().exploration)) expect(framing).toContain(v);
  });

  it("keeps the other four modes as chosen", () => {
    const campaign = metaFromModeDraft({ ...emptyModeDraft(), mode: "campaign" }).meta!;
    expect(modeOfMeta(campaign)).toBe("campaign");
    expect(savedBriefRunPlan({ ...briefingRoomBrief, briefMeta: campaign })).toMatchObject({ start: true, mode: "campaign", fields: { briefType: "campaign", runMode: "full" } });

    const deal = metaFromModeDraft({
      ...emptyModeDraft(), mode: "deal", runMode: "diagnostic", currentProp: "Marlowe: the fair deal", currentPropSource: "Marlowe website", currentPropDate: "2026-06-01",
      deal: { tx: "buy-side", depth: "outside-in", targets: "Marlowe Motor Company", competitors: "Practice Rival Motors", questions: "Is the Marlowe premium defensible?", date: "2027-02-01" },
    });
    expect(deal.missing).toBeNull();
    expect(savedBriefRunPlan({ ...briefingRoomBrief, briefMeta: deal.meta! })).toMatchObject({ start: true, mode: "deal", fields: { briefType: "deal", runMode: "diagnostic", currentProposition: "Marlowe: the fair deal" } });

    const validate = metaFromModeDraft({
      ...emptyModeDraft(), mode: "validate", runMode: "diagnostic", currentProp: "Marlowe: the fair deal", currentPropSource: "Marlowe website", currentPropDate: "2026-06-01",
      validate: { ...emptyModeDraft().validate, suppliedBy: "Marlowe marketing", currentTerritory: "Fairness", strategyOwner: "Marlowe CMO", evidenceStandard: "Published sources", decisionQuestions: "Keep, refresh or replace?" },
    });
    expect(validate.missing).toBeNull();
    const vp = savedBriefRunPlan({ ...briefingRoomBrief, briefMeta: validate.meta! });
    expect(vp).toMatchObject({ start: true, mode: "validate", fields: { runMode: "diagnostic" } });

    const headroom = metaFromModeDraft({
      ...emptyModeDraft(), mode: "headroom", runMode: "diagnostic", testRun: true,
      exploration: { baselineJobId: BASELINE, market: "Australia", growthAmbition: "Double Marlowe service revenue", timeHorizon: "3 years", constraints: "No new sites", categoriesAndMarkets: "Used cars, Australia" },
    });
    expect(headroom.missing).toBeNull();
    expect(savedBriefRunPlan({ ...briefingRoomBrief, briefMeta: headroom.meta! })).toMatchObject({ start: true, mode: "headroom", fields: { explorationTest: true, exploration: { mode: "headroom" } } });
  });

  it("a Deal brief with missing deal fields does not start", () => {
    expect(savedBriefRunPlan({ ...briefingRoomBrief, briefMeta: { briefType: "deal", deal: null } })).toEqual({ start: false, reason: "incomplete" });
  });
});

describe("one saved brief, Validate first, then Turnaround and Headroom", () => {
  const validateDraft = (): ModeDraft => ({
    ...emptyModeDraft(), mode: "validate", runMode: "diagnostic", currentProp: "Marlowe: the fair deal", currentPropSource: "Marlowe website; trade press", currentPropDate: "2019-11-01",
    validate: { ...emptyModeDraft().validate, derivationLabel: "Owner-stated (public)", sourceQuote: "Marlowe: the fair deal, every time.", suppliedBy: "Marlowe marketing", currentTerritory: "Fairness", strategyOwner: "Marlowe CMO", strategyDate: "2019-11-01", evidenceStandard: "Published sources", decisionQuestions: "Keep, refresh or replace?\nIs it still true?" },
  });

  it("Validate chosen on a Briefing Room brief is runnable and carries the existing strategy with its source", () => {
    const chosen = metaFromModeDraft(validateDraft());
    expect(chosen.missing).toBeNull();
    const plan = savedBriefRunPlan(JSON.parse(JSON.stringify({ ...briefingRoomBrief, briefMeta: chosen.meta! })) as BriefFields);
    if (!plan.start) throw new Error("expected the saved Validate brief to be runnable");
    expect(plan.mode).toBe("validate");
    expect(plan.fields.runMode).toBe("diagnostic");
    expect(plan.fields.validate).toMatchObject({ currentProposition: "Marlowe: the fair deal", source: "Marlowe website; trade press", sourceDate: "2019-11-01", derivationLabel: "Owner-stated (public)", sourceQuote: "Marlowe: the fair deal, every time." });
  });

  it("the saved mode fills the chooser back in exactly, for every mode", () => {
    const drafts: ModeDraft[] = [
      validateDraft(), turnaround(), { ...emptyModeDraft(), mode: "campaign", runMode: "diagnostic" },
      { ...emptyModeDraft(), mode: "deal", runMode: "diagnostic", currentProp: "Marlowe: the fair deal", currentPropSource: "Marlowe website", currentPropDate: "2026-06-01",
        deal: { tx: "buy-side", depth: "outside-in", targets: "Marlowe Motor Company", competitors: "Practice Rival Motors", questions: "Is the Marlowe premium defensible?", date: "2027-02-01" } },
    ];
    for (const d of drafts) {
      const first = metaFromModeDraft(d);
      expect(first.missing, d.mode ?? "").toBeNull();
      expect(metaFromModeDraft(draftFromMeta(JSON.parse(JSON.stringify(first.meta)))).meta, d.mode ?? "").toEqual(first.meta);
    }
    expect(draftFromMeta(null)).toEqual(emptyModeDraft());
  });

  it("a brief saved as Validate can be switched to Turnaround without touching the brief itself", () => {
    const saved: BriefFields = { ...briefingRoomBrief, briefMeta: metaFromModeDraft(validateDraft()).meta! };
    const next = metaFromModeDraft(turnaround());
    const plan = savedBriefRunPlan({ ...saved, briefMeta: next.meta! });
    expect(plan).toMatchObject({ start: true, mode: "turnaround" });
    expect({ ...saved, briefMeta: undefined }).toEqual({ ...briefingRoomBrief, briefMeta: undefined });
  });

  it("Turnaround and Headroom pick up the saved baseline automatically, and never invent one", () => {
    const newest = { id: BASELINE, proposition: "Marlowe: the fair deal", version: 2, market: "global" };
    const older = { id: "22222222-2222-4222-8222-222222222222", proposition: "Marlowe: the fair deal", version: 1, market: "global" };
    const nz = { id: "33333333-3333-4333-8333-333333333333", proposition: "Marlowe: the fair deal", version: 1, market: "New Zealand" };
    expect(autoBaselineId([], "", "Australia")).toBeNull();
    expect(autoBaselineId([], BASELINE, null)).toBeNull();
    expect(autoBaselineId([newest, older], "", "")).toBe(BASELINE);
    expect(autoBaselineId([newest, older], older.id, "")).toBe(older.id);
    expect(autoBaselineId([newest, older], "44444444-4444-4444-8444-444444444444", "Australia")).toBe(BASELINE);
    expect(autoBaselineId([nz, newest], "", "new zealand")).toBe(nz.id);
    expect(autoBaselineId([nz, newest], "", "Australia")).toBe(BASELINE);
    expect(autoBaselineId([nz], "", "Australia")).toBeNull();
    // With the picked-up baseline and the Turnaround fields, the brief is complete and runnable.
    const t = turnaround();
    const d = { ...t, exploration: { ...t.exploration, baselineJobId: autoBaselineId([newest], "", t.exploration["market"])! } };
    expect(metaFromModeDraft(d).missing).toBeNull();
    for (const mode of ["headroom"] as const) {
      const h = { ...emptyModeDraft(), mode, runMode: "diagnostic" as const, exploration: { baselineJobId: autoBaselineId([newest], "", "Australia")!, market: "Australia", growthAmbition: "Double Marlowe used-car share", timeHorizon: "Three years", constraints: "No new showrooms", categoriesAndMarkets: "Australia used cars" } };
      expect(savedBriefRunPlan({ ...briefingRoomBrief, briefMeta: metaFromModeDraft(h).meta! })).toMatchObject({ start: true, mode });
    }
  });
});
