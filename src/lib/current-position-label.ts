export const BG_POSITION_LABEL = "BG analysis (not fact)";
type Row = Record<string, unknown>;
const object = (v: unknown): Row => v && typeof v === "object" && !Array.isArray(v) ? v as Row : {};
const has = (v: unknown) => typeof v === "string" && !!v.trim();

/** Provenance, not a score or a verdict. Legacy inferred Client-supplied is not proof of supply. */
export function currentPositionLabel(record: Row, run: { validate_brief?: unknown } = {}): string {
  const brief = object(run.validate_brief);
  const manifest = object(record["source_manifest"]);
  const label = brief["derivationLabel"] ?? manifest["derivation_label"] ?? record["derivation_label"] ?? record["proposition_source_label"];
  if (label === "Client-supplied") return "Client-supplied";
  if (label === "Owner-stated (public)" &&
    has(brief["source"] ?? manifest["proposition_source"] ?? record["source"]) &&
    has(brief["sourceDate"] ?? manifest["proposition_source_date"] ?? record["source_date"]) &&
    has(brief["sourceQuote"] ?? manifest["proposition_source_quote"] ?? record["source_quote"])) return "Owner-stated (public)";
  return BG_POSITION_LABEL;
}

/** A new object for reads: never changes stored output, scores or selection. */
export function labelledCurrentPosition(record: Row, run: { validate_brief?: unknown } = {}): Row {
  const label = currentPositionLabel(record, run);
  return { ...record, evidence_label: label, proposition_source_label: label };
}