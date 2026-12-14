// One place decides what "the mode is set" means for a saved brief and what a
// saved brief may start. Step 6, the dashboard's Load and Run and the brief
// page all use it, so no path can start a run without a chosen mode.
import type { BriefFields, BriefMeta } from "./brief-schema";
import { DealFieldsSchema, linesToList, sessionFieldsFromMeta } from "./deal-brief";
import { ValidateBriefSchema } from "./validate-mode";
import { ExplorationBriefSchema } from "./exploration/modes";

export const BRIEF_MODES = [
  ["campaign", "Campaign", "Campaign — framed by the strategic objective."],
  ["deal", "Deal", "Deal — diligence or exit, framed by the decision questions. Defaults to a diagnostic run."],
  ["validate", "Validate", "Validate — keep, refresh or replace the current strategy. Diagnostic path; generated propositions are comparators only."],
  ["turnaround", "Turnaround", "Turnaround — Why is it underperforming, and is it brand?"],
  ["headroom", "Headroom", "Headroom — How big could this brand get?"],
] as const;
export type BriefMode = (typeof BRIEF_MODES)[number][0];

export type ModeDraft = {
  mode: BriefMode | null;
  runMode: "full" | "diagnostic";
  currentProp: string;
  currentPropSource: string;
  currentPropDate: string;
  deal: { tx: string; depth: string; targets: string; competitors: string; questions: string; date: string };
  validate: {
    suppliedBy: string; derivationLabel: "Client-supplied" | "Owner-stated (public)" | "BG-derived"; sourceQuote: string;
    currentTerritory: string; strategyOwner: string; strategyDate: string; priorDecisions: string; knownThreats: string;
    decisionQuestions: string; evidenceStandard: string;
  };
  exploration: Record<string, string>;
  testRun: boolean;
};

export function emptyModeDraft(): ModeDraft {
  return {
    mode: null, runMode: "full", currentProp: "", currentPropSource: "", currentPropDate: "",
    deal: { tx: "", depth: "", targets: "", competitors: "", questions: "", date: "" },
    validate: { suppliedBy: "", derivationLabel: "Client-supplied", sourceQuote: "", currentTerritory: "", strategyOwner: "", strategyDate: "", priorDecisions: "", knownThreats: "", decisionQuestions: "", evidenceStandard: "" },
    exploration: {}, testRun: false,
  };
}

/** The mode a saved brief carries, or null when none was ever chosen. */
export function modeOfMeta(meta: BriefMeta | null | undefined): BriefMode | null {
  if (!meta) return null;
  if (meta.exploration?.mode === "headroom" || meta.exploration?.mode === "turnaround") return meta.exploration.mode;
  if (meta.validate) return "validate";
  if (meta.briefType === "deal") return "deal";
  if (meta.briefType === "campaign") return "campaign";
  return null;
}

export function modeLabel(mode: BriefMode | null): string {
  return BRIEF_MODES.find(([k]) => k === mode)?.[1] ?? "not set";
}

export function briefModeIsSet(fields: BriefFields | null | undefined): boolean {
  return modeOfMeta(fields?.briefMeta) !== null;
}

/** Builds the saved mode from the chooser; `missing` says what still blocks it. */
export function metaFromModeDraft(d: ModeDraft): { meta: BriefMeta; missing: null } | { meta: null; missing: string } {
  const cpLine = d.currentProp.trim();
  const cp = cpLine ? { line: cpLine, source: d.currentPropSource.trim(), date: d.currentPropDate } : null;
  if (!d.mode) return { meta: null, missing: "Choose a mode." };
  if (d.mode === "campaign") return { meta: { briefType: "campaign", runMode: d.runMode, currentProposition: cp }, missing: null };
  if (d.mode === "deal") {
    const deal = {
      transactionType: d.deal.tx, depth: d.deal.depth, targetBrands: linesToList(d.deal.targets),
      competitors: linesToList(d.deal.competitors), decisionQuestions: linesToList(d.deal.questions), decisionDate: d.deal.date,
    };
    if (!DealFieldsSchema.safeParse(deal).success) return { meta: null, missing: "Complete every Deal field." };
    if (!cp || !cp.source || !cp.date) return { meta: null, missing: "Deal needs the current proposition with its source and date." };
    return { meta: { briefType: "deal", runMode: d.runMode, deal, currentProposition: cp }, missing: null };
  }
  if (d.mode === "validate") {
    const v = ValidateBriefSchema.safeParse({
      currentProposition: cpLine, source: d.currentPropSource.trim(), sourceDate: d.currentPropDate || null,
      suppliedBy: d.validate.suppliedBy, derivationLabel: d.validate.derivationLabel, sourceQuote: d.validate.sourceQuote.trim() || undefined,
      currentTerritory: d.validate.currentTerritory, strategyOwner: d.validate.strategyOwner, strategyDate: d.validate.strategyDate || null,
      priorDecisions: d.validate.priorDecisions, knownThreats: d.validate.knownThreats,
      decisionQuestions: linesToList(d.validate.decisionQuestions), evidenceStandard: d.validate.evidenceStandard,
    });
    if (!v.success) return { meta: null, missing: "Complete every Validate field, including the current proposition and its source." };
    return { meta: { briefType: "campaign", runMode: "diagnostic", currentProposition: cp, validate: v.data }, missing: null };
  }
  const e = ExplorationBriefSchema.safeParse({ ...d.exploration, mode: d.mode });
  if (!e.success) return { meta: null, missing: `Complete every ${modeLabel(d.mode)} field, including the saved current-position baseline.` };
  return { meta: { briefType: "campaign", runMode: "diagnostic", exploration: e.data, ...(d.testRun ? { explorationTest: true } : {}) }, missing: null };
}

type StartFields = ReturnType<typeof sessionFieldsFromMeta>["fields"] & { explorationTest?: boolean };

/**
 * What a saved brief may do when asked to run. A brief with no mode never
 * starts; a brief whose mode fields are incomplete never starts either.
 */
export function savedBriefRunPlan(fields: BriefFields | null | undefined):
  | { start: false; reason: "no-mode" | "incomplete" }
  | { start: true; mode: BriefMode; fields: StartFields } {
  const mode = modeOfMeta(fields?.briefMeta);
  if (!mode) return { start: false, reason: "no-mode" };
  const s = sessionFieldsFromMeta(fields?.briefMeta);
  if (!s.ok) return { start: false, reason: "incomplete" };
  return { start: true, mode, fields: { ...s.fields, ...(s.fields.exploration && fields?.briefMeta?.explorationTest ? { explorationTest: true } : {}) } };
}
