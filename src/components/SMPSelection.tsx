import { LOC_SCORE_LABEL, pickSingle } from "@/lib/reselection";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { applyCardOrder, cardKeys } from "@/lib/stage12-card-order";
import { parseStage11Verdicts, parseStage10Scores, type Stage11Verdict } from "@/lib/stage12-filter";
import type { LocEnginePackage } from "@/lib/loc/decision-package";
import {
  applyLocDispositions,
  type LocPackageWithDisposition,
  type LocRejection,
} from "@/lib/loc/stage9-disposition-apply";



export type SMPCardSource = "CORE" | `LOC — ${string}`;

export interface SMPCard {
  cardNumber: number;
  smpLine: string;
  whatItOwns: string;
  truth: string;
  whatItChallenges: string;
  whatItMakesPossible: string;
  whatItRequires: string;
  scores: {
    fame?: number;
    truthStrength?: number;
    competitiveImpossibility?: number;
    brandPermission?: number;
    cleanAir?: number;
    commercialPrecedent?: number;
    weightedComposite?: number;
    flags?: string[];
  };
  fieldName: string;
  iconicTierStatus: string;
  pressureTestNote: string;
  source?: SMPCardSource;
  /** Machine engine key for LOC cards (e.g. "the_moment"). CORE = undefined. */
  engineKey?: string;
  /** LOC cards rebuilt at the Stage 9 Distinctiveness Check: the original
   *  pre-rebuild engine line, kept visible under the offered line. */
  rebuiltFromLine?: string;
  /** One-line note on what Stage 9 changed and why. */
  rebuiltNote?: string;

  /** Stage 11 verdict + binding conditions for CORE cards. */
  stage11Verdict?: string;
  stage11Conditions?: string;
  /** Stage 11 V2: survived every fatal test but carries competitive / decay /
   *  interpretation exposure. Shown at Checkpoint D on equal footing. */
  exposed?: boolean;
  /** Plain-language statement of where the proposition is exposed. */
  exposureNote?: string;
  /** Machine-readable flag ids (T5-COMPETITIVE, T6-DECAY, T7-DRIFT). */
  exposureFlags?: string[];
  loc10?: {
    genuine_surprise?: number;
    credible_path?: number;
    territory_richness?: number;
    competitive_permanence?: number;
    category_escape?: number;
  };
}

/** Payload returned to the caller when the human confirms a selection.
 *  - Option A (single): { core } or { loc }
 *  Combining was removed (25 Nov 2026): it never travelled downstream. Legacy COMBINED records remain readable. */
export interface SMPSelectionPayload {
  core?: SMPCard;
  loc?: SMPCard;
  source: "CORE" | "LOC" | "COMBINED";
  engineKey?: string;
}


// ----------------------------- PARSER -----------------------------

function extractScore(text: string, label: string): number | undefined {
  // Allow markdown bold/italic markers and stray punctuation between the
  // label and the number, e.g. "**Differentiation:**  9/10" or "Differentiation — 9/10".
  const pattern = new RegExp(
    label.replace(/\s+/g, "\\s+") + "[\\s*_:\\-—–]+(\\d+(?:\\.\\d+)?)\\s*\\/\\s*(?:10|60|70)",
    "i",
  );
  const m = text.match(pattern);
  return m ? parseFloat(m[1]) : undefined;
}

interface RawProp {
  line: string;
  owns: string;
  truth: string;
  challenge: string;
  makesPossible: string;
  requires: string;
  scores: SMPCard["scores"];
  fieldName: string;
  iconicTierStatus: string;
  pressureTestNote: string;
  exposed?: boolean;
  exposureNote?: string;
  exposureFlags?: string[];
}

function parsePropositions(rawOutput: string): RawProp[] {
  const propositions: RawProp[] = [];
  if (!rawOutput) return propositions;

  // Only parse content within DELIVERABLE 1 — everything after (selection
  // framework, rationale stub, presentation order log, self-audit) contains
  // bold text that can be mis-detected as additional propositions.
  let scope = rawOutput;
  const endMarker = scope.search(
    /={2,}\s*DELIVERABLE\s+2|={2,}\s*DELIVERABLE\s+3|={2,}\s*PRESENTATION\s+ORDER|={2,}\s*SELF[-\s]AUDIT|\n\s*(?:\*{0,2})?SECTION\s+3\b|STRATEGIC\s+LANDSCAPE\s+SUMMARY/i,
  );
  if (endMarker > 0) scope = scope.slice(0, endMarker);

  const propBlockPattern =
    /(?:^|\n)(?:[═=]{3,}\s*\n)?\s*\*{0,2}PROPOSITION\s+\d+\*{0,2}[\s\S]*?(?=\n(?:[═=]{3,}\s*\n)?\s*\*{0,2}PROPOSITION\s+\d+\*{0,2}|$)/gi;
  const propBlocks = Array.from(scope.matchAll(propBlockPattern), (m) => m[0]).filter(
    (b) => b.trim().length > 50,
  );

  // Prefer PROPOSITION blocks. Stage 12 cards contain many internal divider
  // lines, so divider-first splitting fragments a single card into unusable
  // sections and causes the UI to fall through to manual entry.
  const contentBlocks = propBlocks.length
    ? propBlocks
    : scope.split(/[═=]{3,}/g).filter((b) => b.trim().length > 50);


  for (const block of contentBlocks) {
    if (
      !block.includes("**") &&
      !block.includes("Composite") &&
      !block.includes("Fame") &&
      !block.includes("Truth Strength")
    ) {
      continue;
    }
    // Note: [METADATA]…[/METADATA] is a per-card footer inside each PROPOSITION
    // block — do NOT treat it as a skip signal or every card is discarded.
    if (
      block.includes("SELF-AUDIT") ||
      block.includes("PRESENTATION ORDER") ||
      block.includes("SELECTION FRAMEWORK") ||
      block.includes("DELIVERABLE 2") ||
      block.includes("DELIVERABLE 3")
    ) {
      continue;
    }

    const grabSection = (label: string, stops: string[]): string => {
      const stopPattern = stops.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
      const pattern = new RegExp(
        `${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\n+([\\s\\S]*?)(?=\\n\\s*(?:[─═=\\-]{3,}\\s*\\n\\s*)?(?:${stopPattern})|\\n\\[METADATA\\]|$)`,
        "i",
      );
      const m = block.match(pattern);
      return m
        ? m[1]
            .replace(/^[─═=\-]{3,}$/gm, "")
            .replace(/\[\/?METADATA\]/gi, "")
            .trim()
            .substring(0, 300)
        : "";
    };

    let propositionLine = "";
    const blockquoteBold = block.match(/>\s*\*\*([^*\n]+)\*\*/);
    if (blockquoteBold) propositionLine = blockquoteBold[1].trim();
    if (!propositionLine) {
      const boldMatches = block.match(/\*\*([^*\n]{10,80})\*\*/g);
      if (boldMatches && boldMatches.length > 0) {
        propositionLine = boldMatches[0].replace(/\*\*/g, "").trim();
      }
    }
    if (!propositionLine) {
      const beforeOwns = block.split(/WHAT THIS PROPOSITION OWNS/i)[0] ?? "";
      const candidates = beforeOwns
        .replace(/\*{0,2}PROPOSITION\s+\d+\*{0,2}/gi, "")
        .replace(/^[\s═=─\-]+$/gm, "")
        .split("\n")
        .map((line) => line.replace(/^>\s*/, "").replace(/^\*\*|\*\*$/g, "").trim())
        .filter(
          (line) =>
            line.length >= 2 &&
            line.length <= 120 &&
            !/^(DELIVERABLE|SECTION|CARD METADATA|STRATEGIC QUALITY|Note:)/i.test(line),
        );
      propositionLine = candidates[0] ?? "";
    }
    if (!propositionLine) continue;
    if (
      propositionLine.includes("PROPOSITION") ||
      propositionLine.includes("WHAT THIS") ||
      propositionLine.includes("THE TRUTH") ||
      propositionLine.length > 100
    ) {
      continue;
    }

    const owns = grabSection("WHAT THIS PROPOSITION OWNS", [
      "THE TRUTH IT IS BUILT ON",
      "WHAT IT CHALLENGES",
      "WHAT IT MAKES POSSIBLE",
    ]);
    const truth = grabSection("THE TRUTH IT IS BUILT ON", [
      "WHAT IT CHALLENGES",
      "WHAT IT MAKES POSSIBLE",
      "WHAT IT REQUIRES OF THE BRAND",
    ]);
    const challenge = grabSection("WHAT IT CHALLENGES", [
      "WHAT IT MAKES POSSIBLE",
      "WHAT IT REQUIRES OF THE BRAND",
      "STRATEGIC QUALITY SCORES",
    ]);
    const makesPossible = grabSection("WHAT IT MAKES POSSIBLE", [
      "WHAT IT REQUIRES OF THE BRAND",
      "STRATEGIC QUALITY SCORES",
    ]);
    const requires = grabSection("WHAT IT REQUIRES OF THE BRAND", [
      "STRATEGIC QUALITY SCORES",
      "WHERE IT IS EXPOSED",
      "\\[METADATA\\]",
    ]);
    const exposureSection = grabSection("WHERE IT IS EXPOSED", ["\\[METADATA\\]"]);

    // The six V6 weights total 90, so the authoritative scale is /90. Older
    // transcripts label the same 90-point figure "/100" — carry those values
    // through unchanged. Legacy /70 composites are a genuinely different
    // scale and are rescaled onto /90.
    const compositeRe =
      /(?:Weighted\s+)?Composite(?:\s+Score)?[\s*_:\-—–]+(\d+(?:\.\d+)?)\s*\/\s*(90|100|70)/i;
    const compMatch = block.match(compositeRe);

    const flagRe = /⚠\s+[A-Z][A-Z\s]+:[^\n]+/g;
    const flags = Array.from(block.matchAll(flagRe), (m) => m[0].trim());
    const scores: SMPCard["scores"] = {
      fame: extractScore(block, "Fame"),
      truthStrength: extractScore(block, "Truth Strength"),
      competitiveImpossibility: extractScore(block, "Competitive Impossibility"),
      brandPermission: extractScore(block, "Brand Permission"),
      cleanAir: extractScore(block, "Clean Air"),
      commercialPrecedent: extractScore(block, "Commercial Precedent"),
      weightedComposite: compMatch
        ? compMatch[2] === "70"
          ? Math.round((parseFloat(compMatch[1]) / 70) * 900) / 10
          : parseFloat(compMatch[1])
        : undefined,

      flags: flags.length ? flags : undefined,
    };

    const grabMeta = (label: string): string => {
      const m = block.match(new RegExp(`${label}\\s*:\\s*([^\\n]+)`, "i"));
      return m ? m[1].trim() : "";
    };
    const fieldName = grabMeta("FIELD_NAME");
    const iconicTierStatus = grabMeta("ICONIC_TIER_STATUS");
    const pressureTestNote = grabMeta("PRESSURE_TEST_NOTE");
    const exposureStatus = grabMeta("EXPOSURE_STATUS");
    const exposureFlagsRaw = grabMeta("EXPOSURE_FLAGS");
    const exposureFlags = /^(none|n\/a|-)?$/i.test(exposureFlagsRaw)
      ? []
      : exposureFlagsRaw
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean);
    const noExposure = /no\s+open\s+exposure/i.test(exposureSection);
    const exposed =
      /EXPOSED/i.test(exposureStatus) ||
      exposureFlags.length > 0 ||
      (!!exposureSection && !noExposure);

    propositions.push({
      line: propositionLine,
      owns,
      truth,
      challenge,
      makesPossible,
      requires,
      scores,
      fieldName,
      iconicTierStatus,
      pressureTestNote,
      exposed,
      exposureNote: exposed && !noExposure ? exposureSection : undefined,
      exposureFlags: exposureFlags.length ? exposureFlags : undefined,
    });
  }

  return propositions;
}

function parseStage10PassingAsVerdicts(stage10Output: string): Stage11Verdict[] {
  const scores = parseStage10Scores(stage10Output);
  return scores.map((score) => ({
    smpLine: score.smpLine,
    fieldName: score.fieldName,
    verdict: "VALIDATED",
    iconicStatus: "N/A",
    block: `SMP: "${score.smpLine}" — FIELD: ${score.fieldName}\nSMP VERDICT: VALIDATED`,
  }));
}

export function parseSMPCards(
  primary: string,
  stage11Fallback?: string,
  stage10ForScores?: string,
  fullSet = false,
): SMPCard[] {
  const raw = parsePropositions(primary);
  console.log("Propositions found (stage 12): " + raw.length);
  if (raw.length > 0) {
    // Stage 10 is the authoritative source of scores. Stage 12 cards are a
    // presentation layer and the model sometimes omits or relabels the score
    // block — backfill from Stage 10 so badges are never blank.
    const s10 = stage10ForScores ? parseStage10Scores(stage10ForScores) : [];
    const byField = new Map(s10.map((s) => [s.fieldName.trim().toLowerCase(), s]));
    const byLine = new Map(s10.map((s) => [s.smpLine.trim().toLowerCase(), s]));
    const norm = (v: string) =>
      v
        .replace(/^["""]|["""]$/g, "")
        .trim()
        .toLowerCase();

    const s11ExposureByKey = new Map<string, Stage11Verdict>();
    if (stage11Fallback) {
      for (const v of parseStage11Verdicts(stage11Fallback)) {
        if (v.smpLine) s11ExposureByKey.set(norm(v.smpLine), v);
        if (v.fieldName) s11ExposureByKey.set(norm(v.fieldName), v);
      }
    }

    const cards = raw.map((p, idx) => {
      const line = p.line.replace(/^["""]|["""]$/g, "").trim();
      const match = byLine.get(norm(line)) ?? byField.get(norm(p.fieldName ?? ""));
      const hasAny =
        p.scores &&
        Object.entries(p.scores).some(
          ([k, v]) => k !== "flags" && typeof v === "number" && Number.isFinite(v),
        );
      const scores = hasAny
        ? p.scores
        : match
          ? {
              fame: Number.isFinite(match.fame) ? match.fame : undefined,
              truthStrength: Number.isFinite(match.truthStrength) ? match.truthStrength : undefined,
              competitiveImpossibility: Number.isFinite(match.competitiveImpossibility)
                ? match.competitiveImpossibility
                : undefined,
              brandPermission: Number.isFinite(match.brandPermission) ? match.brandPermission : undefined,
              cleanAir: Number.isFinite(match.cleanAir) ? match.cleanAir : undefined,
              commercialPrecedent: Number.isFinite(match.commercialPrecedent)
                ? match.commercialPrecedent
                : undefined,
              weightedComposite: Number.isFinite(match.weightedComposite)
                ? match.weightedComposite
                : undefined,
              flags: match.flags,
            }
          : p.scores;

      // Stage 11 is authoritative on exposure: a Stage 12 card that omitted
      // the metadata must still show the flag the pressure test raised.
      const s11 = s11ExposureByKey.get(norm(line)) ?? s11ExposureByKey.get(norm(p.fieldName ?? ""));
      const exposed = p.exposed || !!s11?.exposed;

      return {
        cardNumber: idx + 1,
        smpLine: line,
        whatItOwns: p.owns,
        truth: p.truth,
        whatItChallenges: p.challenge,
        whatItMakesPossible: p.makesPossible,
        whatItRequires: p.requires,
        scores,
        fieldName: p.fieldName,
        iconicTierStatus: p.iconicTierStatus,
        pressureTestNote: p.pressureTestNote,
        exposed,
        exposureNote: p.exposureNote ?? s11?.exposureNote,
        exposureFlags: p.exposureFlags ?? s11?.flags,
      };
    });
    if (!fullSet) return cards;
    const present = new Set(cards.map(c => c.smpLine.trim().toLowerCase()));
    const earlier = parseSMPCards("", stage11Fallback, stage10ForScores, true);
    return [...cards, ...earlier.filter(c => !present.has(c.smpLine.trim().toLowerCase())).map((c, index) => ({ ...c, cardNumber: cards.length + index + 1 }))];
  }


  // Fallback: render the surviving propositions from Stage 11 directly so the
  // human always sees the propositions, even when Stage 12 parsing fails or
  // Stage 12 output has not yet been produced. Stage 11 V2 removes only
  // fatal-tier failures, so EXPOSED survivors appear here too.
  const stage11Verdicts = stage11Fallback
    ? parseStage11Verdicts(stage11Fallback).filter((v) => fullSet || v.verdict !== "ELIMINATED")
    : [];
  const verdicts = stage11Verdicts.length
    ? stage11Verdicts
    : stage10ForScores
      ? parseStage10PassingAsVerdicts(stage10ForScores)
      : [];
  if (verdicts.length === 0) return [];
  console.log("Propositions found (stage 11 fallback): " + verdicts.length);
  const scores = stage10ForScores ? parseStage10Scores(stage10ForScores) : [];
  const scoreByField = new Map(scores.map((s) => [s.fieldName.trim().toLowerCase(), s]));
  const scoreByLine = new Map(scores.map((s) => [s.smpLine.trim().toLowerCase(), s]));

  return verdicts.map((v, idx) => {
    const s =
      scoreByField.get(v.fieldName.trim().toLowerCase()) ??
      scoreByLine.get(v.smpLine.trim().toLowerCase());
    // Pull as much strategic detail from the Stage 11 verdict block as we can,
    // so the fallback card is genuinely readable — not just a one-line stub.
    const block = v.block;
    const grab = (label: RegExp): string => {
      const m = block.match(label);
      return m ? m[1].trim().slice(0, 400) : "";
    };
    const strategicNote = grab(
      /(?:STRATEGIC\s+NOTE|VERDICT\s+RATIONALE|RATIONALE)\s*:?\s*([^\n]+(?:\n(?!\s*[A-Z][A-Z ]{3,}:)[^\n]+)*)/i,
    );
    const whatItOwns = grab(/WHAT\s+IT\s+OWNS\s*:?\s*([^\n]+(?:\n(?!\s*[A-Z][A-Z ]{3,}:)[^\n]+)*)/i);
    const truth = grab(
      /(?:THE\s+TRUTH(?:\s+IT(?:\s+IS)?\s+BUILT\s+ON)?|TRUTH)\s*:?\s*([^\n]+(?:\n(?!\s*[A-Z][A-Z ]{3,}:)[^\n]+)*)/i,
    );
    const challenges = grab(
      /(?:WHAT\s+IT\s+CHALLENGES|CHALLENGES)\s*:?\s*([^\n]+(?:\n(?!\s*[A-Z][A-Z ]{3,}:)[^\n]+)*)/i,
    );
    const ownsLine =
      whatItOwns ||
      [v.verdict, v.iconicStatus && v.iconicStatus !== "N/A" ? `Iconic: ${v.iconicStatus}` : ""]
        .filter(Boolean)
        .join(" · ");

    return {
      cardNumber: idx + 1,
      smpLine: v.smpLine,
      whatItOwns: ownsLine,
      truth,
      whatItChallenges: challenges,
      whatItMakesPossible: "",
      whatItRequires: strategicNote,
      scores: s
        ? {
            fame: s.fame,
            truthStrength: s.truthStrength,
            competitiveImpossibility: s.competitiveImpossibility,
            brandPermission: s.brandPermission,
            cleanAir: s.cleanAir,
            commercialPrecedent: s.commercialPrecedent,
            weightedComposite: s.weightedComposite,
            flags: s.flags,
          }
        : {},
      fieldName: v.fieldName,
      iconicTierStatus: v.iconicStatus,
      pressureTestNote: v.verdict,
      exposed: v.exposed,
      exposureNote: v.exposureNote,
      exposureFlags: v.flags,
    };
  });
}


// Strip internal blocks from any text being shown to the user.
function cleanForDisplay(text: string): string {
  if (!text) return text;
  return text
    .replace(/\[METADATA\][\s\S]*?\[\/METADATA\]/gi, "")
    .replace(/\[SELECTION_RATIONALE_STUB\][\s\S]*?\[\/SELECTION_RATIONALE_STUB\]/gi, "")
    .replace(/={2,}\s*PRESENTATION\s+ORDER\s+LOG[\s\S]*?(?=\n={2,}\s*\S|$)/gi, "")
    .replace(/={2,}\s*SELF[-\s]AUDIT[\s\S]*?(?=\n={2,}\s*\S|$)/gi, "")
    .split("\n")
    .filter(
      (l) =>
        !/FIELD_NAME\s*:|ICONIC_TIER_STATUS\s*:|PRESSURE_TEST_NOTE\s*:|Randomisation\s+(Status|Confirmed)|Plain\s+Language\s+Compliance|Structural\s+Neutrality|Selection\s+Framework\s+Quality|internal,?\s*not\s+client[-\s]facing|Stage\s+12\s+awaiting\s+review/i.test(
          l,
        ),
    )
    .join("\n");
}

// ----------------------------- LOC CARDS -----------------------------

const LOC_ENGINE_DISPLAY: Record<string, string> = {
  inversion: "INVERSION",
  constraint: "CONSTRAINT",
  wrong_room: "WRONG ROOM",
  delete_customer: "DELETE THE CUSTOMER",
  worst_case: "WORST CASE",
  random_connection: "RANDOM CONNECTION",
  time_displacement: "TIME DISPLACEMENT",
  enemy_first: "ENEMY FIRST",
  subtract: "SUBTRACT",
  the_unsayable: "THE UNSAYABLE",
  the_moment: "THE MOMENT",
  one_word_ownership: "ONE WORD OWNERSHIP",
  invented_authority: "INVENTED AUTHORITY",
  // Legacy — pre-nine-engine rebuild. Rendered for backward-compat if
  // a historic session still has them persisted.
  breach: "BREACH",
  synect: "SYNECT",
  displace: "DISPLACE",
  naive: "NAIVE",
};

function buildLocCards(packages: LocPackageWithDisposition[] | null, offset: number): { cards: SMPCard[]; validationWarning: string | null } {
  if (!packages || packages.length === 0) return { cards: [], validationWarning: null };

  const cards: SMPCard[] = [];
  let i = 0;
  let pendingCount = 0;
  let failedFloorCount = 0;
  let hadValidationError = false;
  for (const pkg of packages) {
    const eo = pkg.engineOutput as { proposition?: string; descriptor?: string } | null;
    if (!eo) continue;
    const smpLine = (eo.proposition ?? "").trim();
    if (!smpLine) continue;
    const engineKey = String(pkg.engine ?? "");
    const display = LOC_ENGINE_DISPLAY[engineKey] ?? engineKey.toUpperCase();
    const label: SMPCardSource = `LOC — ${display}`;
    const descriptor = (eo.descriptor ?? "").toString().trim();
    const v = pkg.validation ?? null;
    const validationError = pkg.validationError ?? null;
    if (validationError) hadValidationError = true;

    // Fix 02: LOC propositions must NEVER silently vanish. If validation is
    // missing (pending) or below the floors, still surface the card with a
    // clear status label — the user must see that the engines ran.
    let statusNote = "";
    let flags: string[] = [];
    let scores: SMPCard["scores"] = {};
    if (!v) {
      if (validationError) {
        statusNote = `Validation failed — scores unavailable (${validationError})`;
      } else {
        statusNote = "Validation pending — scores unavailable";
      }
      pendingCount += 1;
    } else {
      const failsTruth = (v.truth_strength ?? 0) < 5;
      const failsComp = (v.competitive_impossibility ?? 0) < 6;
      if (failsTruth || failsComp) {
        const parts: string[] = [];
        if (failsTruth) parts.push(`Truth Strength ${v.truth_strength ?? 0}/10 below floor of 5`);
        if (failsComp) parts.push(`Competitive Impossibility ${v.competitive_impossibility ?? 0}/10 below floor of 6`);
        statusNote = `Below six-dimension floor — ${parts.join(" · ")}`;
        failedFloorCount += 1;
      }
      if ((v.fame ?? 0) < 6) flags.push("⚠ FAME: below 6 — low unpaid-conversation potential");
      if ((v.brand_permission ?? 0) < 5) flags.push("⚠ BRAND PERMISSION: below 5 — credibility gap");
      if ((v.clean_air ?? 0) < 5) flags.push("⚠ CLEAN AIR: below 5 — territory partly claimed");
      if ((v.commercial_precedent ?? 0) < 4) flags.push("⚠ COMMERCIAL PRECEDENT: below 4 — no clear precedent");
      if (v.rationale) flags.push(`Rationale: ${v.rationale}`);
      scores = {
        fame: v.fame,
        truthStrength: v.truth_strength,
        competitiveImpossibility: v.competitive_impossibility,
        brandPermission: v.brand_permission,
        cleanAir: v.clean_air,
        commercialPrecedent: v.commercial_precedent,
        weightedComposite: v.weightedScore,
        flags: flags.length ? flags : undefined,
      };
    }

    // Challenger objective: Engine 08 is flagged for serious consideration at
    // Checkpoint C and hoisted to the top of the LOC pool.
    const isPriority = Boolean((pkg as { priority?: boolean }).priority);
    const priorityReason =
      (pkg as { priorityReason?: string | null }).priorityReason ??
      "Strategic Objective: Challenger — Enemy First is the primary lens for this brief";

    cards.push({
      cardNumber: offset + i + 1,
      smpLine,
      whatItOwns: descriptor.slice(0, 400),
      truth: "",
      whatItChallenges: "",
      whatItMakesPossible: "",
      whatItRequires: "",
      scores,
      fieldName: label,
      iconicTierStatus: "",
      pressureTestNote: isPriority
        ? `★ PRIORITY — ${priorityReason}${statusNote ? ` · ${statusNote}` : ""}`
        : statusNote || (validationError ?? ""),
      source: label,
      engineKey,
      ...(pkg.rebuiltFromLine ? { rebuiltFromLine: pkg.rebuiltFromLine } : {}),
      ...(pkg.rebuiltNote ? { rebuiltNote: pkg.rebuiltNote } : {}),
    });

    i += 1;
  }
  // Hoist any priority-flagged card to the front and renumber.
  if (cards.some((c) => c.pressureTestNote?.startsWith("★ PRIORITY"))) {
    cards.sort((a, b) => {
      const ap = a.pressureTestNote?.startsWith("★ PRIORITY") ? 0 : 1;
      const bp = b.pressureTestNote?.startsWith("★ PRIORITY") ? 0 : 1;
      return ap - bp;
    });
    cards.forEach((c, idx) => { c.cardNumber = offset + idx + 1; });
  }
  let validationWarning: string | null = null;
  if (hadValidationError) {
    // Issue 5: an explicit, unmissable statement of the failure and its scale.
    validationWarning = `LOC validation failed — ${pendingCount} of ${cards.length} Left-of-Centre ${pendingCount === 1 ? "idea" : "ideas"} could not be validated. They are shown below unscored and flagged rather than hidden; do not treat their absence of scores as a pass.`;
  } else if (pendingCount > 0 || failedFloorCount > 0) {
    const parts: string[] = [];
    if (pendingCount > 0) parts.push(`${pendingCount} awaiting validation`);
    if (failedFloorCount > 0) parts.push(`${failedFloorCount} below six-dimension floors`);
    validationWarning = `LOC six-dimension validation did not complete cleanly — ${parts.join(", ")}. Propositions are shown unscored or with partial scores so nothing is silently hidden.`;
  }
  return { cards, validationWarning };
}




export function SMPSelection({
  stage12Output,
  stage11Output,
  stage10Output,
  stage9Output,
  locPackages,
  locStatus,
  locError,
  onSelect,
  onResubmit,
  resubmitting = false,
  enhancing = false,
  fullSet = false,
  sessionId,
  extraCards,
  extraCardsPending = false,
}: {
  stage12Output: string;
  stage11Output?: string;
  stage10Output?: string;
  /** Stage 9 output — read for the CANDIDATE DISPOSITION ledger so the LOC
   *  pool reflects the Distinctiveness Check (rejected engines dropped,
   *  rebuilt engines offered as their rebuilt line). */
  stage9Output?: string;
  /** Optional LOC engine decision packages (from session.loc_decision_packages).
   *  When provided, validated LOC propositions are appended to the unified
   *  selection pool alongside CORE propositions. Only LOC propositions that
   *  pass the six-dimension floors (Truth Strength >= 5, Competitive
   *  Impossibility >= 6) are shown. */
  locPackages?: LocEnginePackage[] | null;
  /** session.loc_status — used to explain an empty LOC pool instead of
   *  silently showing CORE only. */
  locStatus?: string | null;
  locError?: string | null;

  onSelect: (payload: SMPSelectionPayload) => void;
  onResubmit?: (feedback: string) => void | Promise<void>;
  resubmitting?: boolean;
  /** True while Stage 12 Claude card formatting is still streaming in the background. */
  enhancing?: boolean;
  /** Reselection shows saved eliminated candidates too, with their unchanged verdicts. */
  fullSet?: boolean;
  /** Run id: when given, the cards are shown in the run's recorded random order. */
  sessionId?: string;
  /** Further cards shown on equal footing (the client's existing strategy under test). */
  extraCards?: SMPCard[];
  /** True until it is known whether there are further cards, so an order is never drawn for an incomplete set. */
  extraCardsPending?: boolean;

}) {
  const stage11ByLine = useMemo(() => {
    if (!stage11Output) return new Map<string, Stage11Verdict>();
    const map = new Map<string, Stage11Verdict>();
    for (const v of parseStage11Verdicts(stage11Output)) {
      map.set(v.smpLine.trim().toLowerCase(), v);
    }
    return map;
  }, [stage11Output]);

  const coreCards = useMemo(() => {
    const parsed = parseSMPCards(stage12Output ?? "", stage11Output, stage10Output, fullSet);
    return parsed.map((c) => {
      const v = stage11ByLine.get(c.smpLine.trim().toLowerCase());
      let stage11Verdict: string | undefined;
      let stage11Conditions: string | undefined;
      if (v) {
        stage11Verdict = v.verdict;
        const cond = v.block.match(
          /(?:BINDING\s+CONDITIONS?|CONDITIONS?)\s*:?\s*([\s\S]*?)(?=\n\s*(?:[A-Z][A-Z ]{3,}:|SMP\s+VERDICT|ICONIC|$))/i,
        );
        if (cond) stage11Conditions = cond[1].trim().slice(0, 500);
      }
      return {
        ...c,
        source: "CORE" as SMPCardSource,
        stage11Verdict,
        stage11Conditions,
      };
    });
  }, [stage12Output, stage11Output, stage10Output, stage11ByLine, fullSet]);
  // Apply the Stage 9 CANDIDATE DISPOSITION ledger before building cards:
  // REJECTED engines leave the pool, REBUILT engines carry their rebuilt line.
  const locDisposed = useMemo(
    () => applyLocDispositions(locPackages ?? null, stage9Output ?? null),
    [locPackages, stage9Output],
  );
  const locResult = useMemo(() => buildLocCards(locDisposed.packages, coreCards.length), [locDisposed, coreCards.length]);
  const locCards = locResult.cards;
  const locDispositionNote = useMemo(() => {
    if (!locDisposed.ledgerFound) return null;
    const parts: string[] = [];
    if (locDisposed.rebuiltCount > 0) parts.push(`${locDisposed.rebuiltCount} rebuilt into a stronger line`);
    if (locDisposed.rejected.length > 0) parts.push(`${locDisposed.rejected.length} rejected with a stated reason`);
    if (parts.length === 0) return "Stage 9 Distinctiveness Check: every Left-of-Centre candidate survived unchanged.";
    return `Stage 9 Distinctiveness Check applied to the Left-of-Centre pool — ${parts.join(", ")}.`;
  }, [locDisposed]);

  const locValidationWarning =
    locResult.validationWarning ??
    (locResult.cards.length === 0 && locStatus
      ? locStatus === "failed"
        ? `Left-of-Centre propositions are missing — LOC generation/validation failed${locError ? `: ${locError}` : "."} Only CORE propositions are shown. Recover LOC at Stage 09 before selecting if you need the LOC pool.`
        : locStatus === "running"
          ? "Left-of-Centre propositions are still generating — only CORE propositions are shown right now."
          : locStatus === "complete"
            ? "LOC validation failed — no Left-of-Centre propositions reached this screen. Only CORE options are shown. This is not the same as LOC producing nothing: re-run Stage 09 before selecting."
            : null
      : null);


  const [selectedCoreIdx, setSelectedCoreIdx] = useState<number | null>(null);
  const [selectedLocIdx, setSelectedLocIdx] = useState<number | null>(null);
  const unorderedCards = useMemo(
    () => [...coreCards, ...locCards, ...(extraCards ?? [])].map((c, i) => ({ ...c, cardNumber: i + 1 })),
    [coreCards, locCards, extraCards],
  );
  // The order is drawn at random once per run by the database and recorded; it is never chosen here.
  const [cardOrder, setCardOrder] = useState<string[] | null>(null);
  const [cardOrderError, setCardOrderError] = useState<string | null>(null);
  const cardKeyList = useMemo(() => cardKeys(unorderedCards), [unorderedCards]);
  const cardKeySignature = cardKeyList.join("\u001f");
  useEffect(() => {
    if (!sessionId || enhancing || extraCardsPending || cardKeyList.length === 0) return;
    let cancelled = false;
    setCardOrderError(null);
    void supabase.rpc("bg_stage12_card_order", { p_session_id: sessionId, p_cards: cardKeyList }).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !Array.isArray(data)) { setCardOrder(null); setCardOrderError("The card order could not be recorded. Reload the page to try again."); return; }
      setCardOrder(data as string[]);
      setSelectedCoreIdx(null);
      setSelectedLocIdx(null);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, enhancing, extraCardsPending, cardKeySignature]);
  const orderedCards = useMemo(() => applyCardOrder(unorderedCards, cardOrder), [unorderedCards, cardOrder]);
  const awaitingOrder = !!sessionId && !enhancing && unorderedCards.length > 0 && (extraCardsPending || !orderedCards);
  const cards = useMemo(() => (awaitingOrder ? [] : orderedCards ?? unorderedCards), [awaitingOrder, orderedCards, unorderedCards]);
  const usingStage11Fallback = useMemo(
    () => (stage12Output ? parsePropositions(stage12Output).length === 0 : true) && coreCards.length > 0,
    [stage12Output, coreCards.length],
  );


  const [showRaw, setShowRaw] = useState(false);
  const [manualLine, setManualLine] = useState("");
  const [manualField, setManualField] = useState("");
  const [revisionFeedback, setRevisionFeedback] = useState("");

  const cleanedOutput = useMemo(() => cleanForDisplay(stage12Output), [stage12Output]);

  const context = useMemo(() => {
    const src = cleanedOutput;
    const d1 = src.search(/={2,}\s*DELIVERABLE\s+1[^=]*={2,}/i);
    const p1 = src.search(/PROPOSITION\s+1\b/i);
    if (p1 < 0) return "";
    return src
      .slice(d1 >= 0 ? d1 : 0, p1)
      .replace(/={2,}\s*DELIVERABLE\s+1[^=]*={2,}/i, "")
      .replace(/═+/g, "")
      .replace(/SECTION\s+1[^\n]*\n/i, "")
      .replace(/SECTION\s+2[^\n]*\n/i, "")
      .trim();
  }, [cleanedOutput]);

  const toggleSelect = (idx: number) => {
    const card = cards[idx];
    if (!card) return;
    const isLoc = card.source && card.source !== "CORE";
    // One proposition only: picking a card replaces any earlier pick.
    if (isLoc) {
      setSelectedLocIdx((prev) => pickSingle(prev, idx));
      setSelectedCoreIdx(null);
    } else {
      setSelectedCoreIdx((prev) => pickSingle(prev, idx));
      setSelectedLocIdx(null);
    }
  };

  const selectedCore = selectedCoreIdx !== null ? cards[selectedCoreIdx] : undefined;
  const selectedLoc = selectedLocIdx !== null ? cards[selectedLocIdx] : undefined;
  const hasCore = !!selectedCore;
  const hasLoc = !!selectedLoc;

  const handleConfirm = () => {
    if (!hasCore && !hasLoc) return;
    onSelect({
      core: hasLoc ? undefined : selectedCore,
      loc: selectedLoc,
      source: hasLoc ? "LOC" : "CORE",
      engineKey: selectedLoc?.engineKey,
    });
  };

  const handleManualConfirm = () => {
    const line = manualLine.trim();
    if (!line) return;
    onSelect({
      core: {
        cardNumber: 1,
        smpLine: line,
        whatItOwns: "",
        truth: "",
        whatItChallenges: "",
        whatItMakesPossible: "",
        whatItRequires: "",
        scores: {},
        fieldName: manualField.trim() || line.slice(0, 60),
        iconicTierStatus: "",
        pressureTestNote: "",
        source: "CORE",
      },
      source: "CORE",
    });
  };

  const RawPanel = (
    <div style={{ marginTop: 24 }}>
      <button
        type="button"
        onClick={() => setShowRaw((v) => !v)}
        className="inline-flex items-center gap-2 text-body-sm"
        style={{ color: "#8B8680", background: "transparent", border: 0, cursor: "pointer", padding: 0 }}
      >
        <span
          style={{
            display: "inline-block",
            transform: showRaw ? "rotate(90deg)" : "rotate(0deg)",
            transition: "transform 150ms",
          }}
        >
          ›
        </span>
        View raw strategy output
      </button>
      {showRaw && (
        <pre
          style={{
            marginTop: 12,
            maxHeight: 400,
            overflow: "auto",
            background: "#1C1A18",
            color: "#8B8680",
            padding: 20,
            borderRadius: 8,
            fontFamily: "'JetBrains Mono', ui-monospace, monospace",
            fontSize: 13,
            lineHeight: 1.5,
            whiteSpace: "pre-wrap",
          }}
        >
          {stage12Output}
        </pre>
      )}
    </div>
  );

  const ManualFallback = (
    <div
      className="rounded-md p-5"
      style={{
        border: "1px solid var(--color-border)",
        backgroundColor: "var(--color-surface-2)",
      }}
    >
      <p className="text-label" style={{ color: "var(--color-text-secondary)", marginBottom: 8 }}>
        MANUAL SELECTION — FALLBACK
      </p>

      <p className="text-body-sm" style={{ color: "var(--color-text-secondary)", marginBottom: 12 }}>
        Type or paste any proposition line you want to confirm as the selected SMP. This overrides card selection.
      </p>
      <textarea
        value={manualLine}
        onChange={(e) => setManualLine(e.target.value)}
        placeholder="Paste proposition line here…"
        rows={2}
        style={{
          width: "100%",
          padding: 10,
          borderRadius: 8,
          border: "1px solid var(--color-border)",
          background: "var(--color-surface)",
          color: "var(--color-text-primary)",
          fontFamily: "inherit",
          fontSize: 14,
          lineHeight: 1.5,
        }}
      />
      <input
        type="text"
        value={manualField}
        onChange={(e) => setManualField(e.target.value)}
        placeholder="Optional: field name / short label"
        style={{
          marginTop: 8,
          width: "100%",
          padding: 10,
          borderRadius: 8,
          border: "1px solid var(--color-border)",
          background: "var(--color-surface)",
          color: "var(--color-text-primary)",
          fontSize: 14,
        }}
      />
      <button
        type="button"
        disabled={!manualLine.trim()}
        onClick={handleManualConfirm}
        className="mt-3 inline-flex h-10 items-center justify-center rounded-md px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        style={{ backgroundColor: "var(--color-primary)", color: "var(--color-primary-foreground)" }}
      >
        Confirm manual selection
      </button>
    </div>
  );

  if (cards.length === 0) {
    return (
      <div style={{ paddingBottom: 80 }}>
        <header>
          <span className="text-label" style={{ color: "var(--color-warning)" }}>
            STRATEGY REVIEW — SELECTION
          </span>
          <h1 className="text-h2 mt-3 text-text-primary">Manual proposition entry</h1>
          <p className="text-body mt-3 text-text-secondary">
            Automatic parsing could not detect distinct proposition cards. You can still select a
            proposition by pasting it below, or expand the raw output to read the full strategy.
          </p>
          <hr className="my-6 h-px border-0 bg-border" />
        </header>
        {ManualFallback}
        {onResubmit && (
          <RevisionPanel
            feedback={revisionFeedback}
            onChange={setRevisionFeedback}
            onSubmit={() => {
              const fb = revisionFeedback.trim();
              if (fb.length >= 8 && !resubmitting) void onResubmit(fb);
            }}
            resubmitting={resubmitting}
          />
        )}
        {RawPanel}
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 80 }}>
      <header>
        <span className="text-label" style={{ color: "var(--color-warning)" }}>
          STRATEGY REVIEW — SELECTION
        </span>
        <h1 className="text-h2 mt-3 text-text-primary">Select a proposition.</h1>
        <p className="text-body mt-3 text-text-secondary">
          Every proposition is presented with equal authority and in deliberately randomised order.
          Read each one before choosing. Your selection sets the direction for every remaining stage.
        </p>
        <hr className="my-6 h-px border-0 bg-border" />
      </header>

      {usingStage11Fallback && (
        <div
          className="mb-6 rounded-md p-4"
          style={{
            border: `1px solid var(${enhancing ? "--color-primary" : "--color-warning"})`,
            backgroundColor: `color-mix(in oklab, var(${enhancing ? "--color-primary" : "--color-warning"}) 10%, transparent)`,
            color: "var(--color-text-primary)",
          }}
        >
          <p
            className="text-label"
            style={{
              color: `var(${enhancing ? "--color-primary" : "--color-warning"})`,
              marginBottom: 6,
            }}
          >
            {enhancing
              ? "VALIDATED PROPOSITIONS — RICH CARDS LOADING IN BACKGROUND"
              : "FALLBACK DISPLAY — STAGE 11 VALIDATED PROPOSITIONS"}
          </p>
          <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>
            {enhancing
              ? "These are the validated propositions from Stage 11. You can select right now — the formatted Stage 12 cards will replace this view automatically when they finish generating."
              : "Stage 12 card formatting was not produced, so the validated propositions from Stage 11 are shown so you can still select. You can retry Stage 12 from the controls above to regenerate the full proposition cards."}
          </p>
        </div>
      )}

      {locValidationWarning && (
        <div
          className="mb-6 rounded-md p-4"
          style={{
            border: "1px solid var(--color-warning)",
            backgroundColor: "color-mix(in oklab, var(--color-warning) 10%, transparent)",
            color: "var(--color-text-primary)",
          }}
        >
          <p className="text-label" style={{ color: "var(--color-warning)", marginBottom: 6 }}>
            LOC VALIDATION INCOMPLETE
          </p>
          <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>
            {locValidationWarning}
          </p>
        </div>
      )}

      {locDispositionNote && (
        <div
          className="mb-6 rounded-md p-4"
          style={{
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-2)",
          }}
        >
          <p className="text-label" style={{ color: "var(--color-text-tertiary)", marginBottom: 6 }}>
            LEFT-OF-CENTRE — STAGE 9 DISPOSITION
          </p>
          <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>
            {locDispositionNote}
          </p>
          {locDisposed.rejected.length > 0 && (
            <ul className="mt-3 space-y-2">
              {locDisposed.rejected.map((r: LocRejection) => (
                <li key={r.index} className="text-body-sm" style={{ color: "var(--color-text-tertiary)" }}>
                  <span style={{ textDecoration: "line-through" }}>{r.line}</span> — {r.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}








      {context && (
        <div
          className="mb-8 rounded-md p-5"
          style={{
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-2)",
            color: "var(--color-text-secondary)",
            whiteSpace: "pre-wrap",
            lineHeight: 1.7,
          }}
        >
          {context}
        </div>
      )}

      {awaitingOrder && (
        <p className="text-body-sm mb-4 text-text-secondary" role="status">
          {cardOrderError ?? "Putting the propositions in this run's recorded random order…"}
        </p>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {cards.map((card, idx) => {
          const isLoc = !!(card.source && card.source !== "CORE");
          const isSelected = isLoc ? selectedLocIdx === idx : selectedCoreIdx === idx;
          return (
            <button
              key={`${card.source ?? "CORE"}|${card.smpLine}|${card.cardNumber}`}
              type="button"
              onClick={() => toggleSelect(idx)}
              className="text-left transition-all animate-fade-in"
              style={{
                borderRadius: 12,
                border: `2px solid ${isSelected ? "var(--color-primary)" : "var(--color-border)"}`,
                backgroundColor: isSelected
                  ? "var(--color-primary-subtle)"
                  : "var(--color-surface-2)",
                padding: 24,
                cursor: "pointer",
                animationDelay: `${idx * 80}ms`,
                animationFillMode: "both",
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-label text-text-secondary">PROPOSITION {card.cardNumber}</span>
                <span
                  className="text-label"
                  style={{
                    color: isLoc ? "var(--color-warning)" : "var(--color-text-tertiary)",
                    letterSpacing: "0.06em",
                  }}
                >
                  {card.source ?? "CORE"}
                </span>
              </div>
              <p className="text-h3 mt-3 text-text-primary" style={{ lineHeight: 1.35 }}>
                {card.smpLine || "(line missing)"}
              </p>
              {card.rebuiltFromLine && (
                <div className="mt-2">
                  <span
                    className="text-label"
                    style={{
                      display: "inline-block",
                      padding: "2px 8px",
                      borderRadius: 999,
                      border: "1px solid var(--color-warning)",
                      color: "var(--color-warning)",
                      letterSpacing: "0.06em",
                    }}
                  >
                    REBUILT AT STAGE 9
                  </span>
                  <p className="text-body-sm mt-2" style={{ color: "var(--color-text-tertiary)" }}>
                    Original engine line: <span style={{ fontStyle: "italic" }}>{card.rebuiltFromLine}</span>
                  </p>
                  {card.rebuiltNote && (
                    <p className="text-body-sm mt-1" style={{ color: "var(--color-text-tertiary)" }}>
                      {card.rebuiltNote}
                    </p>
                  )}
                </div>
              )}


              {card.whatItOwns && <Section title={isLoc ? "Territory" : "What it owns"} body={card.whatItOwns} />}
              {card.truth && <Section title="The truth it is built on" body={card.truth} />}
              {card.whatItChallenges && (
                <Section title="What it challenges" body={card.whatItChallenges} />
              )}
              {card.whatItMakesPossible && (
                <Section title={isLoc ? "Courage assessment" : "What it makes possible"} body={card.whatItMakesPossible} />
              )}
              {card.whatItRequires && (
                <Section title="What it requires of the brand" body={card.whatItRequires} />
              )}
              {card.exposed && (
                <div
                  className="mt-4 rounded-md p-3"
                  style={{
                    border: "1px solid var(--color-warning)",
                    background: "color-mix(in srgb, var(--color-warning) 8%, transparent)",
                  }}
                >
                  <span
                    className="text-label"
                    style={{ color: "var(--color-warning)", letterSpacing: "0.06em" }}
                  >
                    EXPOSED — PASSED EVERY FATAL TEST
                  </span>
                  <p className="text-body-sm mt-2" style={{ color: "var(--color-text-secondary)" }}>
                    {card.exposureNote ||
                      "A competitor could contest this territory. That is a competitive condition, not a truth failure."}
                  </p>
                  {card.exposureFlags?.length ? (
                    <p className="text-body-sm mt-1" style={{ color: "var(--color-text-tertiary)" }}>
                      {card.exposureFlags.join(" · ")}
                    </p>
                  ) : null}
                </div>
              )}


              <hr
                className="my-4 h-px border-0"
                style={{ backgroundColor: "var(--color-border)" }}
              />
              <div className="grid grid-cols-3 gap-2">
                <ScorePill label="Fame" value={card.scores.fame} />
                <ScorePill label="Truth" value={card.scores.truthStrength} />
                <ScorePill label="CompImp" value={card.scores.competitiveImpossibility} />
                <ScorePill label="Perm" value={card.scores.brandPermission} />
                <ScorePill label="Clean" value={card.scores.cleanAir} />
                <ScorePill label="Prec" value={card.scores.commercialPrecedent} />
              </div>
              {card.scores.weightedComposite !== undefined && (
                <p
                  className="text-body-sm mt-3"
                  style={{ color: "var(--color-text-tertiary)" }}
                >
                  Weighted {card.scores.weightedComposite}/90
                  {!isLoc && card.fieldName ? ` · ${card.fieldName}` : ""}
                </p>
              )}
              {isLoc && (
                <p className="text-body-sm mt-2" style={{ color: "var(--color-text-tertiary)", fontStyle: "italic" }}>
                  {LOC_SCORE_LABEL}
                </p>
              )}
              {!isLoc && card.stage11Verdict && (
                <p className="text-body-sm mt-2" style={{ color: "var(--color-text-secondary)" }}>
                  <strong>Stage 11 verdict:</strong> {card.stage11Verdict}
                </p>
              )}
              {!isLoc && card.stage11Conditions && (
                <p className="text-body-sm mt-1" style={{ color: "var(--color-text-tertiary)", whiteSpace: "pre-wrap" }}>
                  <strong>Binding conditions:</strong> {card.stage11Conditions}
                </p>
              )}
              {card.scores.flags && card.scores.flags.length > 0 && (
                <ul className="mt-3 space-y-1" style={{ color: "var(--color-warning)", fontSize: 13, lineHeight: 1.5 }}>
                  {card.scores.flags.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              )}
            </button>
          );
        })}
      </div>

      <div
        className="mt-8 rounded-md p-5"
        style={{
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--color-surface)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-body-sm" style={{ color: "var(--color-text-tertiary)" }}>
            {!hasCore && !hasLoc && "Select one proposition."}
            {hasCore && !hasLoc && `Selected: CORE Proposition ${selectedCore!.cardNumber}`}
            {!hasCore && hasLoc && `Selected: ${selectedLoc!.source} · Proposition ${selectedLoc!.cardNumber}`}
          </div>
          <button
            type="button"
            disabled={!hasCore && !hasLoc}
            onClick={handleConfirm}
            className="inline-flex h-11 items-center justify-center rounded-md px-6 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              backgroundColor: "var(--color-primary)",
              color: "var(--color-primary-foreground)",
            }}
          >
            Confirm selection → Capture rationale
          </button>
        </div>
      </div>

      <div className="mt-8">{ManualFallback}</div>

      {onResubmit && (

        <RevisionPanel
          feedback={revisionFeedback}
          onChange={setRevisionFeedback}
          onSubmit={() => {
            const fb = revisionFeedback.trim();
            if (fb.length >= 8 && !resubmitting) void onResubmit(fb);
          }}
          resubmitting={resubmitting}
        />
      )}
      {RawPanel}
    </div>
  );
}

function RevisionPanel({
  feedback,
  onChange,
  onSubmit,
  resubmitting,
}: {
  feedback: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  resubmitting: boolean;
}) {
  const canSubmit = feedback.trim().length >= 8 && !resubmitting;

  return (
    <div
      className="mt-8 rounded-md p-5"
      style={{
        border: "1px solid var(--color-border)",
        backgroundColor: "var(--color-surface-2)",
      }}
    >
      <label className="text-body-sm mb-2 block text-text-secondary" htmlFor="smp-revision-feedback">
        What needs to change?
      </label>
      <textarea
        id="smp-revision-feedback"
        value={feedback}
        onChange={(e) => onChange(e.target.value.slice(0, 5000))}
        className="input-base w-full resize-y"
        style={{ height: 120 }}
        placeholder="Be specific — these notes will be injected as mandatory constraints for the regenerated proposition set."
      />
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          disabled={!canSubmit}
          onClick={onSubmit}
          className="inline-flex h-10 items-center justify-center rounded-md px-5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed"
          style={
            canSubmit
              ? {
                  backgroundColor: "var(--color-primary)",
                  color: "var(--color-primary-foreground)",
                }
              : {
                  backgroundColor: "var(--color-border)",
                  color: "var(--color-text-tertiary)",
                }
          }
        >
          {resubmitting ? "Resubmitting…" : "Resubmit with direction"}
        </button>
      </div>
    </div>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <div style={{ marginTop: 14 }}>
      <p
        className="text-label"
        style={{ color: "var(--color-text-tertiary)", marginBottom: 4 }}
      >
        {title}
      </p>
      <p
        className="text-body-sm"
        style={{ color: "var(--color-text-primary)", lineHeight: 1.55 }}
      >
        {body}
      </p>
    </div>
  );
}

function ScorePill({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div
      className="text-mono"
      style={{
        borderRadius: 6,
        padding: "6px 8px",
        backgroundColor: "var(--color-surface-3)",
        color: "var(--color-text-secondary)",
        textAlign: "center",
        fontSize: 11,
      }}
    >
      <span style={{ color: "var(--color-text-tertiary)" }}>{label}</span>{" "}
      <strong style={{ color: "var(--color-text-primary)" }}>{value ?? "—"}</strong>
    </div>
  );
}
