// The analysis a Strategy Pipeline run performs, read from what the run stored
// when it started. Never written back: locked runs are described, not changed.
export const ANALYSIS_MODES = ["campaign", "deal", "validate", "turnaround", "headroom"] as const;
export type AnalysisMode = (typeof ANALYSIS_MODES)[number];

type ModeRow = { analysis_mode?: unknown; exploration_brief?: unknown; validate_brief?: unknown; brief_type?: unknown };

export function analysisMode(row: ModeRow): AnalysisMode {
  const given = typeof row.analysis_mode === "string" ? row.analysis_mode : null;
  if (given && (ANALYSIS_MODES as readonly string[]).includes(given)) return given as AnalysisMode;
  const e = row.exploration_brief;
  const explore = e && typeof e === "object" ? (e as Record<string, unknown>)["mode"] : null;
  if (explore === "turnaround" || explore === "headroom") return explore;
  if (row.validate_brief) return "validate";
  return row.brief_type === "deal" ? "deal" : "campaign";
}

export function analysisModeLabel(mode: AnalysisMode): string {
  return mode.charAt(0).toUpperCase() + mode.slice(1);
}
