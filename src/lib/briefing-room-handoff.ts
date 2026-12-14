// Briefing Room → Stage 1 handoff builder (Steps 5–6).
// Pure, client-safe. No server imports. Composes the eleven-field BriefFields
// object plus the load-bearing brief_text that ships to Stage 1.
//
// Tension-preservation contract: the human-selected tension from Step 4
// rides into Stage 1 as an explicit "BRIEFING ROOM STRATEGIC ANCHOR"
// fenced block at the top of brief_text AND as the opening paragraph of
// f4_barrier prose. Stage 1's prompt has been amended to recognise this
// block and forbid tension substitution in its Section 2 output.
//
// Honesty contract: gaps flagged in Steps 1–2 (missing truth-types,
// missing generative qualitative fact) travel verbatim into the anchor
// block's OPEN GAPS list, so the pipeline sees them and cannot silently
// paper over what the Briefing Room correctly flagged.

import {
  composeBriefText,
  emptyBriefFields,
  type BriefFields,
} from "./brief-schema";
import type {
  Step1Output,
  Step2Output,
  Step3Output,
  Step4Output,
  Truth,
} from "./briefing-room-prompts";
import type { PrebriefForBriefingRoom } from "./intelligence/prebrief-text";
import { HUMAN_SOURCE_LINE, isHumanTension, selectedTension } from "./briefing-room-tension";
import {
  extractRecommendedTerritoryFromPrebrief,
  territoryAnchorLines,
  territoryAnchorBlock,
} from "./territory-anchor";

export type WorkspaceForHandoff = {
  brand_name: string;
  category: string;
  diagnosis: Step1Output | null;
  truths: Step2Output | null;
  relevance: Step3Output | null;
  tensions: Step4Output | null;
  selected_frame: string | null;
  selected_tension_index: number | null;
  /** Structured prebrief signals from the Intelligence Engine handoff, when
   *  the workspace was seeded from the Intelligence Lab. Used to map
   *  must_include/must_avoid/competitive_context/cultural_context into the
   *  correct Step-5 fields instead of leaving them stranded in raw_brief. */
  prebrief?: PrebriefForBriefingRoom | null;
  /** The workspace raw brief. Only used to carry the Intelligence Engine
   *  provenance marker "[FROM_INTELLIGENCE_ENGINE session=<uuid>]" through to
   *  brief_text, so downstream deliverables can resolve the exact source run. */
  raw_brief?: string | null;
  /** LLM-generated content for ALL eleven brief fields, produced from the
   *  unified context (raw brief + research documents + Intelligence Engine
   *  prebrief + Steps 1–4 outputs + selected frame + selected tension).
   *  When a field is non-empty here it OVERRIDES any derived content — the
   *  LLM is the authority on every field. When absent or empty, the
   *  derivation logic in this file is used as a fallback so the field is
   *  never blank. */
  llm_fields?: {
    f1_brand?: string;
    f2_objective?: string;
    f3_outcome?: string;
    f4_barrier?: string;
    f5_tried?: string;
    f5_tried_reason?: string;
    f6_audience?: string;
    f7_current_belief?: string;
    f8_desired_belief?: string;
    f9_rtb?: string;
    f10_competitive?: string;
    f10_competitive_reason?: string;
    f11_mandatories?: string;
    f11_mandatories_reason?: string;
  } | null;
};

export type HandoffPayload = {
  briefFields: BriefFields;
  briefText: string;
  warnings: string[]; // blocking-or-notable issues the user should acknowledge
  gaps: string[]; // surfaced honestly into the brief itself
  ready: boolean; // true when a live handoff would be safe
  blockers: string[]; // reasons ready=false
};

const TAG = (source: string, tagType?: string): string =>
  tagType ? `[source: ${source} | type: ${tagType}]` : `[source: ${source}]`;

function truthLine(t: Truth): string {
  // A human correction is provenance, not decoration: it must travel with the
  // truth into the brief so downstream stages (and the reader) can see that a
  // person overrode the system here, and on what authority.
  const human =
    t.human_corrected || t.human_added
      ? ` [${t.human_added ? "human-added" : "human-corrected"}${
          t.correction_source ? `; source: ${t.correction_source}` : ""
        }${t.correction_note ? `; note: ${t.correction_note}` : ""}]`
      : "";
  return `- ${t.text} ${TAG(t.source, t.tag_type)} (role: ${t.role}${t.thorpe_candidate ? "; thorpe-candidate" : ""})${human}`;
}

function pickRelevantTruths(ws: WorkspaceForHandoff): Truth[] {
  if (!ws.truths) return [];
  if (!ws.relevance) return ws.truths.truths;
  const keep = new Set(
    ws.relevance.relevance
      .filter((r) => r.verdict === "relevant")
      .map((r) => r.truth_index),
  );
  return ws.truths.truths.filter((_, i) => keep.has(i));
}

/**
 * Derive the Strategic Objective (f2) from the human-selected frame in
 * Step 1 plus, when available, problem-shape hints from the diagnosis.
 * The value MUST match one of STRATEGIC_OBJECTIVE_OPTIONS so the select
 * in the Step 5 editor renders it as a pre-selected option (not empty).
 *
 * Mapping:
 *  - opportunity → Category Creation (default) | Repositioning (when the
 *    diagnosis reads as an established brand moving territory)
 *  - problem     → Defence (default) | Crisis Recovery (when the
 *    diagnosis reads as post-event / trust rebuild)
 *  - both        → Repositioning
 */
function deriveStrategicObjective(ws: WorkspaceForHandoff): string {
  const frame = (ws.selected_frame ?? "").toLowerCase();
  const shapes = (ws.diagnosis?.problem_shapes ?? []).join(" ").toLowerCase();
  const problemText = (ws.diagnosis?.real_problem.statement ?? "").toLowerCase();
  const oppText = (ws.diagnosis?.real_opportunity.statement ?? "").toLowerCase();
  const blob = `${shapes} ${problemText} ${oppText}`;

  const looksLikeRecovery = /crisis|scandal|trust|reputation|recover|backlash|fail(ed|ure)/.test(
    blob,
  );
  const looksLikeRepositioning = /reposition|shift|move|relevance|dated|established|legacy|lost/.test(
    blob,
  );

  if (frame === "both") return "Repositioning";
  if (frame === "opportunity") {
    return looksLikeRepositioning ? "Repositioning" : "Category Creation";
  }
  if (frame === "problem") {
    return looksLikeRecovery ? "Crisis Recovery" : "Defence";
  }
  return "";
}

function truthsByCategory(
  truths: Truth[],
  cat: Truth["category"],
): Truth[] {
  return truths.filter((t) => t.category === cat);
}

function joinTruths(ts: Truth[], fallback: string): string {
  if (ts.length === 0) return fallback;
  return ts.map(truthLine).join("\n");
}

export function buildHandoffPayload(ws: WorkspaceForHandoff): HandoffPayload {
  const warnings: string[] = [];
  const blockers: string[] = [];
  const gaps: string[] = [];

  if (!ws.diagnosis) blockers.push("Step 1 (Diagnosis) has not been run.");
  if (!ws.truths) blockers.push("Step 2 (Truths) has not been run.");
  if (!ws.relevance) blockers.push("Step 3 (Relevance) has not been run.");
  if (!ws.tensions) blockers.push("Step 4 (Tensions) has not been run.");
  if (ws.diagnosis && !ws.selected_frame)
    blockers.push("A frame (problem / opportunity / both) must be selected in Step 1.");

  // A human-written tension stands even when the generated search found none.
  const tensionSelected = selectedTension(ws.tensions, ws.selected_tension_index);
  const noTension = !!ws.tensions?.no_tension_flag && !tensionSelected;

  if (ws.tensions && !ws.tensions.no_tension_flag && !tensionSelected)
    blockers.push("A candidate tension must be selected in Step 4.");

  // Honesty gaps — surfaced, not blocking.
  if (ws.truths?.missing_generative_qualitative_fact) {
    gaps.push(
      "No generative qualitative fact of Thorpe-level reframing potential was found in the supplied material.",
    );
  }
  for (const t of ws.truths?.missing_types ?? []) {
    gaps.push(`Missing truth-type: ${t} (no entries captured).`);
  }
  for (const g of ws.diagnosis?.gaps ?? []) gaps.push(`Step 1 gap: ${g}`);
  if (noTension && ws.tensions) {
    gaps.push(
      `Step 4 no-tension flag: ${ws.tensions.no_tension_reason || "No genuine tension emerged from the supplied material."}`,
    );
    warnings.push(
      "Step 4 flagged NO GENUINE TENSION. Handing this off means Stage 1 will run without an anchored tension — the honesty flag is preserved in the brief, but the strategic yield will be weaker. Add stronger evidence and re-run before handoff for best results.",
    );
  }

  const relevantTruths = pickRelevantTruths(ws);
  const productTruths = truthsByCategory(relevantTruths, "product");
  const humanTruths = truthsByCategory(relevantTruths, "human");
  const culturalTruths = truthsByCategory(relevantTruths, "cultural");
  const brandTruths = truthsByCategory(relevantTruths, "brand");

  // ─── Anchor block (fenced, load-bearing) ─────────────────────────
  const anchorLines: string[] = [];
  anchorLines.push("=== BRIEFING ROOM STRATEGIC ANCHOR ===");
  anchorLines.push(
    "The following inputs have been diagnosed, filtered, and human-selected upstream. Stage 1 must treat these as fixed priority inputs (see system prompt).",
  );
  anchorLines.push("");
  if (ws.diagnosis) {
    anchorLines.push(`FRAME SELECTED: ${(ws.selected_frame ?? "unspecified").toUpperCase()}`);
    anchorLines.push(
      `REAL PROBLEM: ${ws.diagnosis.real_problem.statement} ${TAG(ws.diagnosis.real_problem.sources.join(", ") || "unspecified")}`,
    );
    anchorLines.push(
      `REAL OPPORTUNITY: ${ws.diagnosis.real_opportunity.statement} ${TAG(ws.diagnosis.real_opportunity.sources.join(", ") || "unspecified")}`,
    );
    anchorLines.push(
      `WHY WE ARE HERE: ${ws.diagnosis.why_are_we_here.statement} ${TAG(ws.diagnosis.why_are_we_here.sources.join(", ") || "unspecified")}`,
    );
    if (ws.diagnosis.problem_shapes.length)
      anchorLines.push(`PROBLEM SHAPE(S): ${ws.diagnosis.problem_shapes.join(", ")}`);
    anchorLines.push("");
  }
  if (tensionSelected) {
    const t = tensionSelected;
    anchorLines.push(
      "ANCHORED TENSION (load-bearing — Stage 1 Section 2 MUST preserve this in a recognisable form; no substitution, no dilution):",
    );
    anchorLines.push(`  ${t.statement}`);
    anchorLines.push(`  Frame: ${t.frame} | Why it matters: ${t.why_it_matters}`);
    if (isHumanTension(t)) anchorLines.push(HUMAN_SOURCE_LINE);
    anchorLines.push("");
  } else if (ws.tensions?.no_tension_flag) {
    anchorLines.push("ANCHORED TENSION: NONE — Step 4 no-tension flag raised.");
    anchorLines.push(`  Reason: ${ws.tensions.no_tension_reason}`);
    anchorLines.push("");
  }
  // Territory-preservation contract — same standing as the Step-4 tension.
  // Room 01's authoritative recommended territory must survive verbatim into
  // brief_text under its label, so Stages 8 and 12 can re-extract it.
  const recommendedTerritory =
    extractRecommendedTerritoryFromPrebrief(ws.raw_brief) ??
    (ws.prebrief?.creative_territory_direction?.trim()
      ? {
          name: ws.prebrief.creative_territory_direction.trim(),
          description: "",
        }
      : null);
  if (recommendedTerritory) {
    anchorLines.push(...territoryAnchorLines(recommendedTerritory));
    anchorLines.push("");
  }
  if (gaps.length) {
    anchorLines.push("OPEN GAPS (preserve verbatim in Stage 1 assumption/flag block):");
    for (const g of gaps) anchorLines.push(`  - ${g}`);
    anchorLines.push("");
  }
  anchorLines.push("=== END BRIEFING ROOM STRATEGIC ANCHOR ===");
  const anchorBlock = anchorLines.join("\n");

  // ─── Field composition ───────────────────────────────────────────
  // AUTHORITY MODEL: llm_fields is the canonical source for every one of
  // the eleven fields. Step 5 synthesises them from the unified context
  // (raw brief + all research documents + Intelligence Engine prebrief +
  // Steps 1–4 outputs + selected frame + selected tension). When a value
  // is present in llm_fields it wins outright. The derivation logic
  // below runs ONLY as a fallback so no field can go blank if the LLM
  // pass failed for any reason.
  const llm = ws.llm_fields ?? {};
  const b = emptyBriefFields();
  b.brandName = ws.brand_name;
  b.category = ws.category;
  b.briefTitle = ws.brand_name;
  b.date = new Date().toISOString().slice(0, 10);
  b.submittedBy = "Briefing Room";

  const pick = (llmVal: string | undefined, fallback: string): string => {
    const v = llmVal?.trim();
    return v ? v : fallback;
  };

  // f1 — Brand and Product/Service
  const f1Fallback = ws.brand_name
    ? `${ws.brand_name} — see anchored context below. Category: ${ws.category || "(unspecified)"}.`
    : "(unspecified — Briefing Room intake missing brand statement)";
  b.sections.f1_brand = pick(llm.f1_brand, f1Fallback);

  // f2 — Strategic Objective — LLM must return a value that matches the
  // STRATEGIC_OBJECTIVE_OPTIONS select. Fallback derives from Step 1 frame.
  b.sections.f2_objective = pick(llm.f2_objective, deriveStrategicObjective(ws));

  // f3 — Commercial Outcome
  let f3Fallback = "";
  if (ws.diagnosis) {
    const frame = ws.selected_frame ?? "unspecified";
    const framedStatement =
      frame === "opportunity"
        ? ws.diagnosis.real_opportunity.statement
        : frame === "both"
          ? `${ws.diagnosis.real_opportunity.statement} (opportunity) / ${ws.diagnosis.real_problem.statement} (problem)`
          : ws.diagnosis.real_problem.statement;
    f3Fallback = `Frame: ${frame.toUpperCase()}. ${framedStatement} ${TAG("briefing_room")}`;
  }
  // Territory contract: as with the tension in f4, the recommended territory
  // is ALWAYS appended after any LLM draft so it cannot be paraphrased away.
  {
    const base = pick(llm.f3_outcome, f3Fallback);
    b.sections.f3_outcome = recommendedTerritory
      ? `${base}\n\n${territoryAnchorBlock(recommendedTerritory)}`.trim()
      : base;
  }

  // f4 — Primary Barrier
  const barrierParts: string[] = [];
  if (ws.diagnosis) {
    barrierParts.push(
      `REAL PROBLEM (Briefing Room diagnosis): ${ws.diagnosis.real_problem.statement} ${TAG(ws.diagnosis.real_problem.sources.join(", ") || "unspecified")}`,
    );
    if (ws.diagnosis.why_are_we_here.statement) {
      barrierParts.push(
        `CAUSAL READ: ${ws.diagnosis.why_are_we_here.statement} ${TAG(ws.diagnosis.why_are_we_here.sources.join(", ") || "unspecified")}`,
      );
    }
  }
  if (tensionSelected) {
    const t = tensionSelected;
    barrierParts.push("");
    barrierParts.push(
      "LOAD-BEARING TENSION — PRESERVE VERBATIM (Stage 1 Section 2 must retain this tension; do not rewrite it into a different collision):",
    );
    barrierParts.push(`  "${t.statement}"`);
    barrierParts.push(`  Why it matters: ${t.why_it_matters}`);
    if (isHumanTension(t)) barrierParts.push(HUMAN_SOURCE_LINE);
  } else if (ws.tensions?.no_tension_flag) {
    barrierParts.push("");
    barrierParts.push(
      `NO-TENSION FLAG (from Briefing Room Step 4): ${ws.tensions.no_tension_reason}`,
    );
  }
  const f4Fallback =
    barrierParts.join("\n") ||
    "(Briefing Room did not diagnose a barrier — Steps 1 and 4 must run before handoff)";
  // For f4 we ALWAYS append the load-bearing tension block after any LLM
  // draft, because Stage 1 relies on that exact anchor being present verbatim.
  if (llm.f4_barrier?.trim()) {
    const anchorTail = barrierParts.length ? `\n\n${barrierParts.join("\n")}` : "";
    b.sections.f4_barrier = `${llm.f4_barrier.trim()}${anchorTail}`;
  } else {
    b.sections.f4_barrier = f4Fallback;
  }

  // f5 — What Has Already Been Tried
  {
    const reason = llm.f5_tried_reason?.trim();
    b.sections.f5_tried = pick(
      llm.f5_tried,
      reason || "No prior brand activity was found in the supplied research documents.",
    );
  }

  // f6 — Audience
  b.sections.f6_audience = pick(
    llm.f6_audience,
    joinTruths(humanTruths, "No human/behavioural truth captured — flag: audience section thin."),
  );

  // f7 — Current Belief
  const currentBeliefLines: string[] = [];
  if (culturalTruths.length) currentBeliefLines.push(...culturalTruths.map(truthLine));
  if (humanTruths.length && !culturalTruths.length)
    currentBeliefLines.push(...humanTruths.map(truthLine));
  const culturalContext = ws.prebrief?.cultural_context?.trim();
  if (culturalContext) {
    currentBeliefLines.push(
      `- ${culturalContext} ${TAG("intelligence_engine", "cultural_context")}`,
    );
  }
  const f7Fallback =
    currentBeliefLines.length > 0
      ? currentBeliefLines.join("\n")
      : "No cultural or human truth captured to read as current belief — flag.";
  b.sections.f7_current_belief = pick(llm.f7_current_belief, f7Fallback);

  // f8 — Desired Belief
  const f8Fallback = ws.diagnosis
    ? `Anchored by Briefing Room opportunity frame: ${ws.diagnosis.real_opportunity.statement} ${TAG(ws.diagnosis.real_opportunity.sources.join(", ") || "unspecified")}`
    : "";
  b.sections.f8_desired_belief = pick(llm.f8_desired_belief, f8Fallback);

  // f9 — Reason to Believe
  const rtb = [...productTruths, ...brandTruths];
  b.sections.f9_rtb = pick(
    llm.f9_rtb,
    joinTruths(rtb, "No product or brand truth captured — flag: RTB section thin."),
  );

  // f10 — Competitive Provocation
  {
    const reason = llm.f10_competitive_reason?.trim();
    const competitiveContext = ws.prebrief?.competitive_context?.trim();
    const contextTail = competitiveContext
      ? `\n\n${competitiveContext} ${TAG("intelligence_engine", "competitive_context")}`
      : "";
    const fallback = reason
      ? `${reason}${contextTail}`
      : competitiveContext
        ? `${competitiveContext} ${TAG("intelligence_engine", "competitive_context")}`
        : "No competitive audit or category dynamic was found in the supplied research documents.";
    b.sections.f10_competitive = llm.f10_competitive?.trim()
      ? `${llm.f10_competitive.trim()}${contextTail}`
      : fallback;
  }

  // f11 — Mandatories and Never-Says
  {
    const mustInclude = ws.prebrief?.must_include ?? [];
    const mustAvoid = ws.prebrief?.must_avoid ?? [];
    const anchorParts: string[] = [];
    if (mustInclude.length) {
      anchorParts.push(
        `MANDATORIES ${TAG("intelligence_engine", "must_include")}:\n` +
          mustInclude.map((s) => `- ${s}`).join("\n"),
      );
    }
    if (mustAvoid.length) {
      anchorParts.push(
        `NEVER-SAYS ${TAG("intelligence_engine", "must_avoid")}:\n` +
          mustAvoid.map((s) => `- ${s}`).join("\n"),
      );
    }
    const reason = llm.f11_mandatories_reason?.trim();
    if (llm.f11_mandatories?.trim()) {
      b.sections.f11_mandatories = [llm.f11_mandatories.trim(), ...anchorParts].join("\n\n");
    } else if (anchorParts.length) {
      b.sections.f11_mandatories = anchorParts.join("\n\n");
    } else {
      b.sections.f11_mandatories =
        reason ||
        "No legal, brand, channel, or regulatory mandatories were found in the supplied research documents or Intelligence Engine prebrief.";
    }
  }


  // ─── brief_text: anchor block THEN composed sections ─────────────
  const composed = composeBriefText(b);
  // Preserve Intelligence Engine provenance: when the workspace was seeded from
  // the Intelligence Lab, the marker line must survive into brief_text or
  // Document 00A cannot resolve the source run (it would falsely report
  // "Intelligence Lab not run for this brand").
  const sourceMarker = ws.raw_brief?.match(
    /\[FROM_INTELLIGENCE_ENGINE\s+session=[0-9a-fA-F-]{36}\]/,
  )?.[0];
  const briefText = [sourceMarker, anchorBlock, composed]
    .filter(Boolean)
    .join("\n\n");

  const ready = blockers.length === 0;

  return { briefFields: b, briefText, warnings, gaps, ready, blockers };
}
