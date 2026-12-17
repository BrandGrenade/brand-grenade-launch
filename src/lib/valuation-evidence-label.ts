// Valuation Input Brief wording. The current-position blocks are BG's own
// scoring, so they are labelled "BG analysis (not fact)" with the run and
// stage. "Client-supplied" is kept only where the run records that the client
// supplied the proposition. Applied when a brief is built and again when a
// saved brief is read, so a locked run's saved text is never rewritten.
import { effectiveDerivation } from "./validate-mode";

export const BG_ANALYSIS_LABEL = "BG analysis (not fact)";
export const SUPPLIER_NOT_RECORDED = "Entered on the brief (supplier not recorded)";

type LabelRun = { id?: string | null; validate_brief?: unknown };

const STAGE_NAMES: Record<string, string> = { "10": "Proposition Scoring", "11": "Integrity Testing", "13": "Brand Fit Validation" };
const CREDIBILITY = /^- \*\*(Product Truth Alignment|Audience Permission|Tonal Compatibility|Behavioural Capacity|Cultural Authority|Historical Consistency)/;

/** Who the run records as having supplied the proposition; never assumes the client. */
export function propositionOrigin(storedLabel: string, run: LabelRun): string {
  if (storedLabel.trim() !== "Client-supplied") return storedLabel.trim();
  const v = run.validate_brief && typeof run.validate_brief === "object" ? (run.validate_brief as Record<string, unknown>) : null;
  if (!v) return SUPPLIER_NOT_RECORDED;
  const d = effectiveDerivation(v["derivationLabel"], { source: v["source"], date: v["sourceDate"], quote: v["sourceQuote"] });
  return d === "unverified" ? SUPPLIER_NOT_RECORDED : d;
}

function stageAfter(rest: string): string {
  const next = rest.split("\n").find((l) => l.trim() !== "") ?? "";
  if (/^- \*\*T\d/.test(next)) return "11";
  if (CREDIBILITY.test(next)) return "13";
  return "10";
}

/** Idempotent: a brief already carrying the new wording is returned unchanged. */
export function relabelValuationEvidence(doc: string, run: LabelRun): string {
  if (!doc.includes("**Evidence:** ")) return doc;
  const runRef = run.id ? `run ${run.id}` : "run not recorded";
  return doc.replace(/\*\*Evidence:\*\* ([^;\n]+); (source: [^\n]*)/g, (_m, stored: string, tail: string, offset: number, whole: string) => {
    const stage = stageAfter(whole.slice(offset + _m.length));
    return `**Proposition source:** ${propositionOrigin(stored, run)}; ${tail}\n\n**Scores and assessment that follow:** ${BG_ANALYSIS_LABEL} · ${runRef} · Stage ${stage}, ${STAGE_NAMES[stage]}.`;
  });
}
