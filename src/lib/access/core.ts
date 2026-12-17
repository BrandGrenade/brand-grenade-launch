import { checkCurrentPosition, checkStageCurrentPosition } from "@/lib/structured-output";
import { recoverSavedStage, recoverStage12 } from "../saved-stage-records";
import { stage17Scores, stage18Scores, stage20Scores, PHASE2_FIELD_SCHEMA } from "./phase2-scores";
import { parseStage22Architecture, parseStage22Assets } from "./stage22-parse";
import { baselineAtVersion } from '../current-position-addon';
import { labelledCurrentPosition } from '../current-position-label';
import { assembleIncumbent } from '../incumbent/assemble';
import { INCUMBENT_OUTPUTS, VERDICT_REPORT_OUTPUT } from '../incumbent/report';
import { uniqueClaims } from '../synthesiser/unique-claims';
import { analysisMode } from '../analysis-mode';
import { relabelValuationEvidence } from '../valuation-evidence-label';
import { VALIDATE_OUTPUTS, ValidateOutputSchema } from '../validate-mode';
import { EXEC_SUMMARY_OUTPUT, EXEC_SUMMARY_SCHEMA, buildExecutiveSummary, isValidateVariant } from '../executive-summary';
import { COMPARATOR_NOTE, COMPARATOR_ROLE } from '../validate-run';
import { runLinks } from '../run-links';
import { resolveBaseline } from '../exploration/projection';
import {EXPLORATION_OUTPUTS} from '../exploration/modes';
import { BATCH_MAX, CHANGE_TYPES, META_STATUS, STAGE18_MAX, batchView, brandCatalogue, brandId, changeAssessment, confirmationEvent, isoUtc, metadata, profileFor, stage10Selected, validateVerdictFor, type Attempt, type BrandSources } from './foundations';
// Run access remains read-only. Only the separately scoped ensure_client
// request may create a client and its Hub mapping; it cannot touch runs.
import { z } from "zod";

export type Scope = "hub_tools" | "second_brain" | "admin";
export type ErrorCode = "invalid_request" | "unauthorised" | "forbidden_scope" | "not_found" | "unavailable";
export type ContentStatus = "structured" | "text_only" | "partial" | "unavailable" | "not_produced";
import { dealSummary } from "../deal-brief";
/** T1: brief type + deal fields (Strategy Engine runs only; other Rooms have no brief type). */
/** analysis_mode names the analysis (validate, turnaround, headroom, campaign, deal); run_mode stays full or diagnostic. */
const modeOf = (r: RunRec) => (r.table === "sessions" ? analysisMode(r.row) : null);
const briefInfo = (r: RunRec) => (r.table === "sessions" ? { analysis_mode: modeOf(r), ...dealSummary(r.row) } : { analysis_mode: null, brief_type: null, deal: null });

export const REQUESTS = ["list_clients", "ensure_client", "attach_client", "list_runs", "run_manifest", "get_output", "list_documents", "document_metadata", "provenance", "brand_analysis", "portfolio_batch", "change_assessment", "stage10_selected", "change_projection"] as const;
/** Hub foundations (contract 1.0) requests: Hub tools keys only. */
const HUB_ONLY = new Set(["brand_analysis", "portfolio_batch", "change_assessment", "stage10_selected", "change_projection"]);
export type RequestName = (typeof REQUESTS)[number];

export const ACCESS_ROUTE = "/api/public/bg-access";
export const KEY_HEADER = "x-bg-access-key";
export const SCHEMA = "bg-access.v1";

export type RunTable =
  | "synthesiser_runs"
  | "intelligence_sessions"
  | "briefing_room_workspaces"
  | "saved_briefs"
  | "sessions"
  | "stimulus_runs";

export const ROOM_OF: Record<RunTable, string> = {
  synthesiser_runs: "room00",
  intelligence_sessions: "room01",
  briefing_room_workspaces: "room02",
  saved_briefs: "room02",
  sessions: "room03",
  stimulus_runs: "room04",
};
const VERSIONED: RunTable[] = ["sessions", "briefing_room_workspaces"];

export type Row = Record<string, unknown>;
export type RunRec = { table: RunTable; id: string; row: Row };
export type VersionRow = { field: string; version_no: number; content: unknown; reason: string; created_at: string };

export interface Db {
  listClients(): Promise<SharedClient[]>;
  ensureClient(hubClientId: string, name: string): Promise<SharedClient>;
  attachClient(bgClientId: string, hubClientId: string): Promise<SharedClient>;
  resolveClient(clientRef: string): Promise<string | null>;
  resolveEngagement(bgClientId: string, ref: string): Promise<string | null>;
  listLinkedRuns(bgClientId: string, engagementId: string | null): Promise<RunRec[]>;
  findRun(runId: string): Promise<RunRec | null>;
  versions(table: RunTable, runId: string): Promise<VersionRow[]>;
  /** Current version per run from version timestamps only (list_runs). */
  /** Version rows without content (field, reason, created_at). */
  versionMeta?(table: RunTable, runId: string): Promise<VersionRow[]>;
  versionCounts?(table: RunTable, runIds: string[]): Promise<Map<string, number>>;
  claims(synthRunId: string): Promise<Row[]>;
  stimulus(runId: string): Promise<{ directions: Row[]; prompts: Row[]; orchestrations: Row[] }>;
  actorName(uid: string): Promise<string | null>;
  baselineJobs?(runId: string): Promise<Row[]>;
  validateOutputs?(runId: string, version: number): Promise<Row | null>;
  /** Latest append-only Checkpoint C record (person + time), if any. */
  checkpointC?(sessionId: string): Promise<{ confirmed_by: string; confirmed_at: string } | null>;
  /** Earlier confirmed selections replaced by reselection (append-only). */
  selectionHistory?(sessionId: string): Promise<Record<string, unknown>[]>;
  /** Hub foundations: brand sources for one client (linked production records only). */
  brandSources?(bgClientId: string): Promise<BrandSources>;
  batchCreate?(b: { bg_client_id: string; key_id: string; brands: string[]; analyses: string[]; market: string | null }): Promise<string>;
  batchGet?(id: string): Promise<{ id: string; bg_client_id: string; brands: string[]; analyses: string[]; market: string | null } | null>;
  batchAttempts?(id: string): Promise<Attempt[]>;
  /** Inserts one attempt; false when that (brand, attempt_no) already exists. */
  batchInsertAttempt?(batchId: string, a: Omit<Attempt, "created_at">): Promise<boolean>;
  projectChange?(clientId: string, baseline: import('../exploration/projection').Baseline, change: { type: string; description: string }): Promise<string>;
  readProjection?(id: string, clientId: string): Promise<{ job: { status: string; error: string | null }; result: { output: unknown } | null }>;
  explorationOutputs?(runId:string,version:number):Promise<Row|null>;
  /** Saved records for a run's existing strategy under test (never the uploaded document), or null. */
  incumbentSource?(runId: string): Promise<import('../incumbent/assemble').IncumbentSource | null>;
}

export type Key = { id: string; scope: Scope };
export type SharedClient = { bg_client_id: string; hub_client_id: string | null; name: string; created_at: string };

// ── Allowed outputs ────────────────────────────────────────────────────────
export const STAGE16_FORMATS = ["agency", "consulting", "workshop", "vision", "valuation"] as const;
export const OUTPUTS_BY_TABLE: Record<RunTable, string[]> = {
  synthesiser_runs: ["room00.claims"],
  intelligence_sessions: ["room01.report", "room01.territories", "room01.white_space", "room01.layer04"],
  briefing_room_workspaces: ["room02.steps"],
  saved_briefs: ["room02.saved_brief"],
  sessions: [
    "stage02", "stage04b", "stage09", "stage09_loc", "stage10", "stage10_current_position", "stage11", "stage11_current_position",
    "stage12_propositions", "stage13", "stage13_current_position", ...STAGE16_FORMATS.map((f) => `stage16.${f}`), EXEC_SUMMARY_OUTPUT,
    "stage17", "stage18", "stage20", "stage21_channels", "stage22_architecture", "stage22_assets",
    ...VALIDATE_OUTPUTS,
    ...EXPLORATION_OUTPUTS,
    ...INCUMBENT_OUTPUTS, VERDICT_REPORT_OUTPUT,
  ],
  stimulus_runs: ["room04.lenses", "room04.gates", "room04.final_prompts"],
};
const ALL_OUTPUTS = new Set(Object.values(OUTPUTS_BY_TABLE).flat());
/** Creative and activation outputs — never part of a diagnostic run. */
const NOT_IN_DIAGNOSTIC = (id: string) => (id.startsWith("stage16.") && id !== "stage16.valuation" && id !== EXEC_SUMMARY_OUTPUT) || /^stage(17|18|20)$/.test(id) || id.startsWith("stage21") || id.startsWith("stage22");

const SECOND_BRAIN = (id: string) =>
  id === "room02.saved_brief" || id.startsWith("stage16.") || id === "room04.final_prompts" || id === "stage22_architecture";

export function scopeAllowsRequest(scope: Scope, req: RequestName): boolean {
  if (req === "list_clients" || req === "ensure_client" || req === "attach_client" || HUB_ONLY.has(req)) return scope === "hub_tools";
  if (scope === "admin") return req === "list_runs" || req === "run_manifest";
  return true;
}
export function scopeAllowsOutput(scope: Scope, outputId: string): boolean {
  if (scope === "hub_tools") return true;
  if (scope === "second_brain") return SECOND_BRAIN(outputId);
  return false;
}

// ── Labels ─────────────────────────────────────────────────────────────────
const LABELS: Record<string, string> = {
  verified: "Verified",
  client_supplied: "Client-supplied",
  unverified: "Unverified",
  contradicted: "Contradicted",
  not_checked: "Not checked",
};
/** Never upgrades: unknown or missing BG labels become "Missing". */
export function mapLabel(bgLabel: unknown): { bg_label: string | null; label: string } {
  if (typeof bgLabel !== "string" || !bgLabel) return { bg_label: null, label: "Missing" };
  return { bg_label: bgLabel, label: LABELS[bgLabel] ?? "Missing" };
}
const DISPLAY_TO_BG: Record<string, string> = Object.fromEntries(Object.entries(LABELS).map(([k, v]) => [v, k]));

// ── Errors ─────────────────────────────────────────────────────────────────
export class AccessError extends Error {
  constructor(public code: ErrorCode, message: string) {
    super(message);
  }
}
const NOT_FOUND = () => new AccessError("not_found", "Not found.");
export const HTTP_STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  unauthorised: 401,
  forbidden_scope: 403,
  not_found: 404,
  unavailable: 503,
};

// ── Params ─────────────────────────────────────────────────────────────────
const ref = z.string().trim().min(1).max(200);
const uuid = z.string().uuid();
const ver = z.number().int().min(1).max(100000);
const out = z.string().min(1).max(100);
const PARAMS = {
  list_clients: z.object({}).strict(),
  ensure_client: z.object({ hub_client_id: ref, name: ref }).strict(),
  attach_client: z.object({ bg_client_id: uuid, hub_client_id: ref }).strict(),
  list_runs: z.object({ client_ref: ref, engagement: ref.optional() }).strict(),
  run_manifest: z.object({ client_ref: ref, run_id: uuid, version: ver.optional() }).strict(),
  get_output: z.object({ client_ref: ref, run_id: uuid, version: ver, output_id: out }).strict(),
  list_documents: z.object({ client_ref: ref, run_id: uuid, version: ver }).strict(),
  document_metadata: z.object({ client_ref: ref, document_id: z.string().min(1).max(200) }).strict(),
  provenance: z.object({ client_ref: ref, run_id: uuid, version: ver, output_id: out }).strict(),
  brand_analysis: z.object({ client_ref: ref, brand_id: ref, market: ref.optional(), analysis: z.enum(["profile", "validate_verdict"]) }).strict(),
  portfolio_batch: z.object({
    client_ref: ref, brands: z.array(ref).min(1).max(BATCH_MAX).optional(), analyses: z.array(z.enum(["profile", "validate_verdict"])).min(1).max(2).optional(),
    market: ref.optional(), batch_id: uuid.optional(), retry_brand: ref.optional(), limit: z.number().int().min(1).max(BATCH_MAX).optional(),
  }).strict().refine((p) => !!p.brands !== !!p.batch_id, "Provide brands to start or batch_id to resume").refine((p) => !p.retry_brand || !!p.batch_id, "retry_brand needs batch_id"),
  change_assessment: z.object({ client_ref: ref, brand_id: ref, market: ref.optional(), change_type: z.enum(CHANGE_TYPES), change_description: z.string().trim().min(1).max(1000) }).strict(),
  change_projection: z.object({ client_ref: ref, projection_job_id: uuid }).strict(),
  stage10_selected: z.object({ client_ref: ref, run_id: uuid, version: ver.optional() }).strict(),
} as const;

export const BodySchema = z.object({ request: z.string(), params: z.record(z.string(), z.unknown()).default({}) }).strict();

// ── Versions ───────────────────────────────────────────────────────────────
type VersionCtx = { current: number; batches: string[]; rows: VersionRow[] };
function versionCtx(rows: VersionRow[]): VersionCtx {
  const batches = [...new Set(rows.map((r) => r.created_at))].sort();
  return { current: batches.length + 1, batches, rows };
}
/** Field value at version v: the snapshot taken by the first change at or after v, else the current value. */
function fieldAt(run: RunRec, vc: VersionCtx, v: number, field: string): unknown {
  if (v >= vc.current) return run.row[field] ?? null;
  const snap = vc.rows
    .filter((r) => r.field === field && vc.batches.indexOf(r.created_at) + 1 >= v)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  return snap ? snap.content : (run.row[field] ?? null);
}

// ── Run context ────────────────────────────────────────────────────────────
type Ctx = {
  run: RunRec;
  vc: VersionCtx;
  v: number;
  get: (field: string) => unknown;
  db: Db;
  baseline: Row | null;
  /** True when the run has a decided existing strategy, so its Strategy Verdict Report is listed as a document. */
  strategyVerdict?: boolean;
};
const isDiagnostic = (run: RunRec) => run.table === "sessions" && run.row.run_mode === "diagnostic";
const runStatus = (run: RunRec) => (isDiagnostic(run) ? (run.row.diagnostic_status as string | null) : (run.row.status as string | null) ?? null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const present = (v: unknown) => v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "");

type Built = { content_status: ContentStatus; schema_version: string; content: unknown; evidence: Evidence[]; fields: string[] };
type Evidence = { claim: string; bg_label: string | null; label: string };

function textOutput(field: string, schema: string, c: Ctx): Built {
  const t = text(c.get(field));
  return t
    ? { content_status: "text_only", schema_version: schema, content: { text: t }, evidence: [], fields: [field] }
    : { content_status: "not_produced", schema_version: schema, content: null, evidence: [], fields: [field] };
}
function stage22Output(field: string, id: string, parse: (t: string) => unknown, c: Ctx): Built {
  const t = text(c.get(field));
  if (!t) return { content_status: "not_produced", schema_version: `${id}.v1`, content: null, evidence: [], fields: [field] };
  const rec = parse(t);
  return rec
    ? { content_status: "structured", schema_version: `${id}.v1`, content: { record: rec, text: t }, evidence: [], fields: [field] }
    : { content_status: "text_only", schema_version: `${id}.text.v1`, content: { text: t, reason: "Stored text does not follow the Stage 22 format" }, evidence: [], fields: [field] };
}
function jsonOutput(field: string, schema: string, c: Ctx): Built {
  const v = c.get(field);
  return present(v)
    ? { content_status: "structured", schema_version: schema, content: v, evidence: [], fields: [field] }
    : { content_status: "not_produced", schema_version: schema, content: null, evidence: [], fields: [field] };
}
function parseReport(c: Ctx): Record<string, unknown> | null | "bad" {
  const raw = c.get("final_report");
  if (!present(raw)) return null;
  if (typeof raw === "object") return raw as Record<string, unknown>;
  try {
    const p = JSON.parse(String(raw));
    return p && typeof p === "object" ? p : "bad";
  } catch {
    return "bad";
  }
}

const COMPARATOR_OUTPUT = /^stage(08b?|09|10|11|12|13)(?!\d)(?!_current_position)/;
/** Validate runs: generated propositions are comparators only, never recommendations. */
async function buildOutput(outputId: string, c: Ctx): Promise<Built> {
  const built = await buildOutputInner(outputId, c);
  if(c.run.row.exploration_brief&&COMPARATOR_OUTPUT.test(outputId)&&built.content&&typeof built.content==='object')return {...built,content:{...(built.content as Row),exploration_role:'exploratory alternative',is_recommendation:false,is_approved_position:false}};
  if (c.run.table !== "sessions" || !c.run.row.validate_brief || !COMPARATOR_OUTPUT.test(outputId) || !built.content || typeof built.content !== "object") return built;
  return { ...built, content: { ...(built.content as Record<string, unknown>), validate_role: COMPARATOR_ROLE, is_recommendation: false, validate_note: COMPARATOR_NOTE } };
}
// One build per output per request: the run summary and the executive summary read the same outputs.
const builtCache = new WeakMap<Ctx, Map<string, Promise<Built>>>();
function buildOutputInner(outputId: string, c: Ctx): Promise<Built> {
  let m = builtCache.get(c);
  if (!m) builtCache.set(c, (m = new Map()));
  let p = m.get(outputId);
  if (!p) m.set(outputId, (p = buildOutputUncached(outputId, c)));
  return p;
}
async function buildOutputUncached(outputId: string, c: Ctx): Promise<Built> {
  const { run } = c;
  if (!OUTPUTS_BY_TABLE[run.table].includes(outputId)) throw NOT_FOUND();
  if((EXPLORATION_OUTPUTS as readonly string[]).includes(outputId)) {
    const outputs=run.row.exploration_brief&&c.db.explorationOutputs?await c.db.explorationOutputs(run.id,c.v):null;
    const value=outputs?.[outputId];
    return {content_status:value?'structured':'not_produced',schema_version:`${outputId}.v1`,content:value??null,evidence:[],fields:value?['bg_exploration_assessments.outputs']:[]};
  }
  if ((INCUMBENT_OUTPUTS as readonly string[]).includes(outputId) || outputId === VERDICT_REPORT_OUTPUT) {
    const built = await incumbentFor(c);
    const none = { content_status: 'not_produced' as const, schema_version: `${outputId}.v1`, content: null, evidence: [], fields: [] };
    if (!built?.outputs || !built.report) return none;
    if (outputId === VERDICT_REPORT_OUTPUT) return { content_status: 'text_only', schema_version: 'stage16.strategy_verdict.v1', content: { text: built.report.markdown, title: built.report.title, run_version: c.v }, evidence: [], fields: ['incumbent_records', 'incumbent_decisions', 'incumbent_market_items', 'incumbent_search_log', 'incumbent_execution_ratings'] };
    return { content_status: 'structured', schema_version: `${outputId}.v1`, content: built.outputs[outputId as (typeof INCUMBENT_OUTPUTS)[number]], evidence: [], fields: ['incumbent_records', 'incumbent_decisions'] };
  }
  if ((VALIDATE_OUTPUTS as readonly string[]).includes(outputId)) {
    const saved = c.db.validateOutputs ? await c.db.validateOutputs(run.id,c.v) : null;
    const value = saved?.[outputId];
    if (!value) return {content_status:'not_produced',schema_version:`${outputId}.v1`,content:null,evidence:[],fields:[]};
    const parsed = ValidateOutputSchema.safeParse(value);
    if(!parsed.success || parsed.data.run_id !== run.id || parsed.data.run_version !== c.v) throw new AccessError('unavailable',`VALIDATE_OUTPUT_CONTRACT_FAILED: ${outputId}`);
    return {content_status:'structured',schema_version:`${outputId}.v1`,content:parsed.data,evidence:[],fields:['validate_assessments.outputs']};
  }
  if (isDiagnostic(run) && NOT_IN_DIAGNOSTIC(outputId)) {
    return { content_status: "not_produced", schema_version: `${outputId}.v1`, content: { note: "not included in a diagnostic run" }, evidence: [], fields: [] };
  }
  const m = /^stage(09|10|11|13)$/.exec(outputId);
  if (m) {
    const n = String(Number(m[1]));
    const tf = `stage_${n}_output`, sf = `stage_${n}_structured`;
    const t = text(c.get(tf));
    const original = c.get(sf);
    const baseline = (c.baseline?.results as Row | undefined)?.[n];
    const s0 = baseline && original && typeof original === 'object' ? { ...original, current_position: baseline } : original;
    const s = s0 && typeof s0 === 'object' && (s0 as Row).current_position && typeof (s0 as Row).current_position === 'object'
      ? { ...s0, current_position: labelledCurrentPosition((s0 as Row).current_position as Row, c.run.row) } : s0;
    if (t && present(s)) return { content_status: "structured", schema_version: `stage${m[1]}.structured.v1`, content: { record: s, text: t }, evidence: [], fields: [tf, sf] };
    if (t && n !== "9" && typeof run.row.created_at === "string" && run.row.created_at >= "2026-10-15") {
      const recovered = recoverSavedStage(n as "10" | "11" | "13", t);
      if (recovered) return { content_status: "structured", schema_version: `stage${m[1]}.structured.v1`, content: { record: baseline ? {...recovered,current_position:labelledCurrentPosition(baseline as Row, c.run.row)}:recovered, text: t }, evidence: [], fields: [tf] };
    }
    if (t) return { content_status: "text_only", schema_version: `stage${m[1]}.text.v1`, content: { text: t, ...(c.get(`stage_${n}_structured_error`) ? { platform_error: c.get(`stage_${n}_structured_error`) } : {}) }, evidence: [], fields: [tf] };
    return { content_status: "not_produced", schema_version: `stage${m[1]}.text.v1`, content: null, evidence: [], fields: [tf] };
  }
  if (outputId === EXEC_SUMMARY_OUTPUT) return executiveSummaryOutput(c);
  if (outputId.startsWith("stage16.")) {
    const f = outputId.slice(8);
    if (f === 'valuation' && c.baseline?.valuation_document) {
      return { content_status: 'text_only', schema_version: 'stage16.document.v1', content: { text: c.baseline.valuation_document, baseline_version: c.baseline.published_version }, evidence: [], fields: ['current_position_addon_jobs.valuation_document'] };
    }
    if (f === 'valuation' && c.baseline?.valuation_document_error) {
      throw new AccessError('unavailable', String(c.baseline.valuation_document_error));
    }
    const built = textOutput(`stage_16_${f}_output`, "stage16.document.v1", c);
    // Saved text is left as stored; the evidence wording is corrected as it is served.
    if (f === 'valuation' && built.content) built.content = { text: relabelValuationEvidence((built.content as { text: string }).text, { id: c.run.id, validate_brief: c.run.row.validate_brief }) };
    return built;
  }
  switch (outputId) {
    case "stage02": return textOutput("stage_2_output", "stage02.text.v1", c);
    case "stage04b": return textOutput("stage_4b_output", "stage04b.text.v1", c);
    case "stage22_architecture": return stage22Output("stage_22_brand_architecture", "stage22_architecture", parseStage22Architecture, c);
    case "stage22_assets": return stage22Output("stage_22_distinctive_assets", "stage22_assets", parseStage22Assets, c);
    case "stage12_propositions": {
      const stored = c.get("stage_12_smps");
      if (present(stored)) return jsonOutput("stage_12_smps", "stage12_propositions.v1", c);
      const document = text(c.get("stage_12_output"));
      const recovered = document ? recoverStage12(document) : null;
      return recovered
        ? { content_status: "structured", schema_version: "stage12_propositions.v1", content: recovered, evidence: [], fields: ["stage_12_output"] }
        : { content_status: document ? "partial" : "not_produced", schema_version: "stage12_propositions.v1", content: document ? { platform_error: "Saved Stage 12 document could not be reconstructed safely" } : null, evidence: [], fields: ["stage_12_output"] };
    }
    case "stage17": case "stage18": case "stage20": {
      const fields = outputId === "stage17" ? ["stage_17_output", "stage_17_selected_territory"] : outputId === "stage18" ? ["stage_18_output", "stage_18_selected_detonation", "stage_18_detonation_line"] : ["stage_20_output", "stage_20_approved"];
      const rec = outputId === "stage17" ? stage17Scores(c.get(fields[0]), c.get(fields[1])) : outputId === "stage18" ? stage18Scores(c.get(fields[0]), c.get(fields[1]), c.get(fields[2])) : stage20Scores(c.get(fields[0]), c.get(fields[1]));
      const sv = `${outputId}.scores.v1`;
      if (!rec) return { content_status: "not_produced", schema_version: sv, content: { reason: `${fields[0]} is empty: Stage ${outputId.slice(5)} not produced for this version` }, evidence: [], fields };
      return { content_status: "structured", schema_version: sv, content: { stage: outputId.slice(5), record: rec, field_schema: PHASE2_FIELD_SCHEMA[outputId as "stage17"] }, evidence: [], fields };
    }
    case "stage21_channels": return jsonOutput("stage_21_outputs", "stage21_channels.v1", c);
    case "stage09_loc": {
      const fields = ["loc_engine_outputs", "loc_validation", "loc_decision_packages"];
      const eng = c.get("loc_engine_outputs");
      if (!present(eng)) return { content_status: "not_produced", schema_version: "stage09_loc.v1", content: null, evidence: [], fields };
      return {
        content_status: "structured",
        schema_version: "stage09_loc.v1",
        content: {
          task_type: run.row.loc_task_type ?? null,
          engine_outputs: eng,
          validation: c.get("loc_validation"),
          decision_packages: c.get("loc_decision_packages"),
          selected_expression: run.row.selected_loc_expression ?? null,
        },
        evidence: [],
        fields,
      };
    }
    case "stage10_current_position": {
      const s = c.get("stage_10_structured") as Record<string, unknown> | null;
      const saved = ((c.baseline?.results as Row | undefined)?.['10'] ?? s?.current_position) as Record<string, unknown> | undefined;
      const cp = saved ? labelledCurrentPosition(saved, c.run.row) : undefined;
      const fields = ["stage_10_structured"];
      if (!cp) return { content_status: "not_produced", schema_version: "stage10_current_position.v1", content: null, evidence: [], fields };
      if (cp.status !== "scored") {
        return { content_status: "not_produced", schema_version: "stage10_current_position.v1", content: { status: cp.status ?? null, reason: cp.reason ?? null }, evidence: [], fields };
      }
      const chk = checkCurrentPosition(cp);
      if (!chk.ok) {
        return { content_status: "partial", schema_version: "stage10_current_position.v1", content: { reason: `Failed F1d current-position schema: ${chk.reason}`, record: cp }, evidence: [], fields };
      }
      const disp = typeof cp.evidence_label === "string" ? cp.evidence_label : null;
      const lab = disp && DISPLAY_TO_BG[disp] ? mapLabel(DISPLAY_TO_BG[disp]) : { bg_label: disp, label: disp ?? "Missing" };
      return {
        content_status: "structured",
        schema_version: "stage10_current_position.v1",
        content: cp,
        evidence: [{ claim: String(cp.line ?? ""), ...lab }],
        fields,
      };
    }
    case "stage11_current_position":
    case "stage13_current_position": {
      const n = outputId === "stage11_current_position" ? "11" : "13";
      const sv = `${outputId}.v1`;
      const fields = [`stage_${n}_structured`];
      const s = c.get(`stage_${n}_structured`) as Record<string, unknown> | null;
      const saved = ((c.baseline?.results as Row | undefined)?.[n] ?? s?.current_position) as Record<string, unknown> | undefined;
      const cp = saved ? labelledCurrentPosition(saved, c.run.row) : undefined;
      if (!cp) return { content_status: "not_produced", schema_version: sv, content: null, evidence: [], fields };
      if (cp.status !== "scored") {
        return { content_status: "not_produced", schema_version: sv, content: { status: cp.status ?? null, reason: cp.reason ?? null }, evidence: [], fields };
      }
      const chk = checkStageCurrentPosition(n, cp);
      if (!chk.ok) {
        return { content_status: "partial", schema_version: sv, content: { reason: `Failed T1 current-position schema: ${chk.reason}`, record: cp }, evidence: [], fields };
      }
      const disp = typeof cp.evidence_label === "string" ? cp.evidence_label : null;
      const lab = disp && DISPLAY_TO_BG[disp] ? mapLabel(DISPLAY_TO_BG[disp]) : { bg_label: disp, label: disp ?? "Missing" };
      return { content_status: "structured", schema_version: sv, content: cp, evidence: [{ claim: String(cp.line ?? ""), ...lab }], fields };
    }
    case "room00.claims": {
      const fields = ["synthesiser_claims"];
      if (!run.row.claims_stored) return { content_status: "not_produced", schema_version: "room00.claims.v1", content: null, evidence: [], fields };
      const rows = await c.db.claims(run.id);
      const claims = uniqueClaims(rows.map(r => ({ ...r, id: r.id, source_url: r.source_url, retrieved_on: r.retrieved_on, claim_text: r.claim_text, heading: r.heading, source: r.source, source_date: r.source_date_text ?? r.source_date, label: r.label }))).map((r) => ({ position: r.position, claim_id: r.id ?? null, heading: r.heading, headings: r.headings, occurrences: r.occurrences, claim: r.claim_text, source: r.source ?? null, source_url: r.source_url ?? null, source_date: r.source_date ?? null, retrieved_on: r.retrieved_on ?? null, ...mapLabel(r.label) }));
      return {
        content_status: "structured",
        schema_version: "room00.claims.v1",
        content: { claims },
        evidence: claims.map((x) => ({ claim: String(x.claim), bg_label: x.bg_label, label: x.label })),
        fields,
      };
    }
    case "room01.report":
    case "room01.territories":
    case "room01.white_space": {
      const rep = parseReport(c);
      const schema = `${outputId}.v1`;
      const fields = ["final_report"];
      if (rep === null) return { content_status: "not_produced", schema_version: schema, content: null, evidence: [], fields };
      if (rep === "bad") {
        return outputId === "room01.report"
          ? { content_status: "text_only", schema_version: "room01.report.text.v1", content: { text: String(c.get("final_report")) }, evidence: [], fields }
          : { content_status: "unavailable", schema_version: schema, content: null, evidence: [], fields };
      }
      if (outputId === "room01.report") return { content_status: "structured", schema_version: schema, content: rep, evidence: [], fields };
      const terr = Array.isArray(rep.territories) ? (rep.territories as Row[]) : [];
      if (outputId === "room01.territories") return { content_status: terr.length ? "structured" : "not_produced", schema_version: schema, content: terr.length ? { territories: terr } : null, evidence: [], fields };
      const ws = terr.filter((t) => present(t.white_space)).map((t) => ({ territory_id: t.id ?? null, territory_name: t.name ?? null, white_space: t.white_space }));
      if (!ws.length) return { content_status: "not_produced", schema_version: schema, content: null, evidence: [], fields };
      return { content_status: ws.length === terr.length ? "structured" : "partial", schema_version: schema, content: { white_space: ws }, evidence: [], fields };
    }
    case "room01.layer04":
      // Layer 04 text is held only in the retired layer fields, which are never served.
      return { content_status: "unavailable", schema_version: "room01.layer04.text.v1", content: null, evidence: [], fields: [] };
    case "room02.saved_brief": {
      const t = text(run.row.brief_text);
      const f = run.row.brief_fields;
      if (!t && !present(f)) return { content_status: "not_produced", schema_version: "room02.saved_brief.v1", content: null, evidence: [], fields: ["brief_text", "brief_fields"] };
      return { content_status: "structured", schema_version: "room02.saved_brief.v1", content: { brand_name: run.row.brand_name ?? null, category: run.row.category ?? null, fields: f ?? null, text: t }, evidence: [], fields: ["brief_text", "brief_fields"] };
    }
    case "room02.steps": {
      const keys = ["diagnosis", "truths", "relevance", "tensions"];
      const steps = Object.fromEntries(keys.map((k) => [k, c.get(k) ?? null]));
      const n = keys.filter((k) => present(steps[k])).length;
      if (!n) return { content_status: "not_produced", schema_version: "room02.steps.v1", content: null, evidence: [], fields: keys };
      return {
        content_status: n === keys.length ? "structured" : "partial",
        schema_version: "room02.steps.v1",
        content: { ...steps, selected_frame: run.row.selected_frame ?? null, selected_tension_index: run.row.selected_tension_index ?? null },
        evidence: [],
        fields: keys,
      };
    }
    case "room04.lenses":
    case "room04.gates":
    case "room04.final_prompts": {
      const st = await c.db.stimulus(run.id);
      const schema = `${outputId}.v1`;
      if (outputId === "room04.lenses") {
        const lenses = st.directions
          .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
          .map((d) => ({ lens_id: d.lens_id, lens_name: d.lens_name, direction: d.direction ?? null, campaign_line: d.campaign_line ?? null, rationale: d.rationale ?? null, status: d.status ?? null, ratings: d.ratings ?? null }));
        return { content_status: lenses.length ? "structured" : "not_produced", schema_version: schema, content: lenses.length ? { lenses } : null, evidence: [], fields: ["stimulus_directions"] };
      }
      if (outputId === "room04.final_prompts") {
        // Final prompts only — initial and working prompts are never read out.
        const prompts = st.prompts
          .filter((p) => text(p.final_prompt))
          .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
          .map((p) => ({ channel_name: p.channel_name ?? null, lens_name: p.lens_name ?? null, tool_target: p.tool_target ?? null, final_prompt: p.final_prompt, status: p.status ?? null }));
        return { content_status: prompts.length ? "structured" : "not_produced", schema_version: schema, content: prompts.length ? { prompts } : null, evidence: [], fields: ["stimulus_prompts.final_prompt"] };
      }
      const gates = {
        gate_one: { passed: !!run.row.gate_one_confirmed, at: run.row.gate_one_confirmed_at ?? null },
        gate_one_directions: st.directions.map((d) => ({ lens_id: d.lens_id, approved: !!d.gate_one_approved, at: d.gate_one_approved_at ?? null })),
        gate_two: st.orchestrations.map((o) => ({ passed: !!o.gate_two_confirmed, at: o.gate_two_confirmed_at ?? null })),
      };
      return { content_status: "structured", schema_version: schema, content: gates, evidence: [], fields: ["gate_one_confirmed", "gate_two_confirmed"] };
    }
  }
  throw NOT_FOUND();
}

// ── Checkpoints, documents, provenance ─────────────────────────────────────
type Checkpoint = { checkpoint: string; passed: boolean; approved_by: string | null; approved_at: string | null };
async function checkpoints(c: Ctx): Promise<Checkpoint[]> {
  const { run, db } = c;
  const who = async (passed: boolean, uid: unknown) =>
    !passed ? null : typeof uid === "string" && uid ? ((await db.actorName(uid)) ?? "recorded") : "not recorded";
  if (run.table === "sessions") {
    return Promise.all(
      ["a", "b", "c", "d", "e", "f"].map(async (k) => {
        const passed = !!run.row[`checkpoint_${k}_confirmed`];
        return { checkpoint: `checkpoint_${k}`, passed, approved_by: await who(passed, run.row[`checkpoint_${k}_confirmed_by`]), approved_at: passed ? ((run.row[`checkpoint_${k}_confirmed_at`] as string) ?? null) : null };
      }),
    );
  }
  if (run.table === "stimulus_runs") {
    const st = await db.stimulus(run.id);
    const passed = !!run.row.gate_one_confirmed;
    const out: Checkpoint[] = [{ checkpoint: "gate_one", passed, approved_by: await who(passed, run.row.gate_one_confirmed_by), approved_at: passed ? ((run.row.gate_one_confirmed_at as string) ?? null) : null }];
    for (const o of st.orchestrations) {
      const p = !!o.gate_two_confirmed;
      out.push({ checkpoint: "gate_two", passed: p, approved_by: await who(p, o.gate_two_confirmed_by), approved_at: p ? ((o.gate_two_confirmed_at as string) ?? null) : null });
    }
    return out;
  }
  return [];
}

const recordOf = async (id: string, c: Ctx): Promise<Row | null> => {
  try { const b = await buildOutputInner(id, c); const ct = b.content as Row | null; return b.content_status === 'structured' && ct ? ((ct.record as Row | undefined) ?? ct) : null; }
  catch { return null; }
};
/** Existing strategy under test: assembled on read from saved records; writes nothing. Only an assessment of the confirmed statement counts. */
async function incumbentFor(c: Ctx) {
  if (c.run.table !== 'sessions' || !c.db.incumbentSource) return null;
  const source = await c.db.incumbentSource(c.run.id);
  if (!source) return null;
  const own = c.baseline && String((c.baseline as Row)['proposition'] ?? '').trim() === String(source.record['statement']).trim() ? (c.baseline.results as Row) : null;
  const row = { ...c.run.row, stage_10_structured: c.get('stage_10_structured'), stage_10_output: c.get('stage_10_output'), stage_11_structured: c.get('stage_11_structured'), stage_11_output: c.get('stage_11_output'), stage_13_structured: c.get('stage_13_structured'), stage_13_output: c.get('stage_13_output'), selected_smp: c.get('selected_smp') };
  try {
    return assembleIncumbent({ source, session: row, baseline: own, version: c.v, brandId: typeof c.run.row.brand_name === 'string' ? brandId(c.run.row.brand_name) : '', producedAt: String(latestDecisionAt(source) ?? c.run.row.updated_at ?? '') });
  } catch (e) { throw new AccessError('unavailable', `INCUMBENT_ASSEMBLY_FAILED: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300)); }
}
const latestDecisionAt = (s: import('../incumbent/assemble').IncumbentSource) => s.decisions.map((d) => String(d['created_at'] ?? '')).sort().at(-1) || null;
/** The verdict page as an added Executive Summary field; null when the run has no decided existing strategy. */
export async function strategyVerdictForRun(db: Db, run: RunRec, v?: number) {
  const c = await ctxFor(db, run, v);
  const built = await incumbentFor(c);
  return built?.report ? { version: c.v, title: built.report.title, markdown: built.report.markdown } : null;
}
/** Deterministic assembly from stored outputs at this version; writes nothing. */
async function executiveSummaryOutput(c: Ctx): Promise<Built> {
  if (c.run.table !== 'sessions') throw NOT_FOUND();
  const row = c.run.row;
  const saved = c.db.validateOutputs ? await c.db.validateOutputs(c.run.id, c.v) : null;
  const useValidate = isValidateVariant(row, saved);
  let validate: Row | null = null;
  if (useValidate && saved) { const { __subject_brand: _b, __strategy_owner: _o, ...rest } = saved; void _b; void _o; validate = rest; }
  const s9 = c.get('stage_9_structured') as Row | null; const loc = c.get('loc_engine_outputs');
  const rationale = c.get('selection_rationale');
  try {
    const built = buildExecutiveSummary({
      runId: c.run.id, version: c.v, brand: String(row.brand_name ?? ''), runMode: isDiagnostic(c.run) ? 'diagnostic' : 'full',
      validateSubjectBrand: typeof saved?.__subject_brand === 'string' ? saved.__subject_brand : null, stage9: s9,
      stage1: text(c.get('stage_1_output')), stage9Ranking: Array.isArray(s9?.ranking) ? (s9!.ranking as unknown[]).length : null,
      locEngines: loc && typeof loc === 'object' && !Array.isArray(loc) ? Object.keys(loc as Row).length : null,
      stage10: await recordOf('stage10', c), stage11: await recordOf('stage11', c), stage12: await recordOf('stage12_propositions', c), stage13: await recordOf('stage13', c),
      selectedSmp: text(c.get('selected_smp')), selectionRationale: rationale && typeof rationale === 'object' ? rationale as Row : null,
      stage22Architecture: await recordOf('stage22_architecture', c), stage22Assets: await recordOf('stage22_assets', c), validate, validateStrategyOwner: typeof saved?.__strategy_owner === 'string' ? saved.__strategy_owner : null,
    });
    // Added field only: the verdict page of a decided existing strategy. The nine sections and their text are untouched.
    const incumbent = await incumbentFor(c);
    const content = incumbent?.verdict_page ? { ...built, strategy_verdict: { title: 'Strategy Verdict Report: verdict page', markdown: incumbent.verdict_page, output_id: VERDICT_REPORT_OUTPUT } } : built;
    return { content_status: 'structured', schema_version: EXEC_SUMMARY_SCHEMA, content, evidence: [], fields: ['stage_1_output', 'stage_10_output', 'stage_11_output', 'stage_12_output', 'stage_13_output', 'selected_smp', 'selection_rationale', 'stage_22_brand_architecture', 'stage_22_distinctive_assets', ...(validate ? ['validate_assessments.outputs'] : [])] };
  } catch (e) { throw new AccessError('unavailable', `EXEC_SUMMARY_ASSEMBLY_FAILED: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300)); }
}

/** Shared with the Deliverables export: same assembly as the access point, after the caller is authorised. */
export async function executiveSummaryForRun(db: Db, run: RunRec, v?: number) {
  const c = await ctxFor(db, run, v);
  return { version: c.v, ...(await executiveSummaryOutput(c)) };
}

export function documentId(runId: string, format: string, v: number) {
  return `${runId}~stage16.${format}~v${v}`;
}
function parseDocumentId(id: string): { runId: string; format: string; v: number } | null {
  const m = /^([0-9a-f-]{36})~stage16\.([a-z_]+)~v(\d+)$/.exec(id);
  if (!m || !([...STAGE16_FORMATS, 'executive_summary', 'strategy_verdict'] as readonly string[]).includes(m[2])) return null;
  return { runId: m[1], format: m[2], v: Number(m[3]) };
}
function fetchRoute(clientRef: string, runId: string, v: number, outputId: string) {
  return { method: "POST", path: ACCESS_ROUTE, body: { request: "get_output", params: { client_ref: clientRef, run_id: runId, version: v, output_id: outputId } } };
}
function documents(c: Ctx, clientRef: string) {
  if (c.run.table !== "sessions") return [];
  const formats = isDiagnostic(c.run) ? ["valuation"] : STAGE16_FORMATS;
  return formats.filter((f) => text(c.get(`stage_16_${f}_output`))).map((f) => ({
    document_id: documentId(c.run.id, f, c.v),
    output_id: `stage16.${f}`,
    format: f,
    version: c.v,
    mime: "text/markdown",
    fetch: fetchRoute(clientRef, c.run.id, c.v, `stage16.${f}`),
  })).concat(text(c.get('stage_13_output')) ? [{
    document_id: documentId(c.run.id, 'executive_summary', c.v), output_id: EXEC_SUMMARY_OUTPUT, format: 'executive_summary' as never, version: c.v, mime: 'text/markdown',
    fetch: fetchRoute(clientRef, c.run.id, c.v, EXEC_SUMMARY_OUTPUT),
  }] : []).concat(c.strategyVerdict ? [{
    document_id: documentId(c.run.id, 'strategy_verdict', c.v), output_id: VERDICT_REPORT_OUTPUT, format: 'strategy_verdict' as never, version: c.v, mime: 'text/markdown',
    fetch: fetchRoute(clientRef, c.run.id, c.v, VERDICT_REPORT_OUTPUT),
  }] : []);
}
function provenance(c: Ctx, fields: string[]) {
  const hist = c.vc.rows
    .filter((r) => fields.includes(r.field))
    .map((r) => ({ field: r.field, version: c.vc.batches.indexOf(r.created_at) + 1, reason: r.reason, recorded_at: r.created_at }));
  return {
    room: ROOM_OF[c.run.table],
    source_fields: fields,
    version: c.v,
    current_version: c.vc.current,
    reconstructed_from_history: c.v < c.vc.current,
    history: hist,
    run_created_at: c.run.row.created_at ?? null,
    run_updated_at: c.run.row.updated_at ?? null,
    source_run_id: (c.run.row.bg_source_id ?? c.run.row.session_id ?? null) as string | null,
    hub_job_ref: (c.run.row.hub_job ?? null) as string | null,
  };
}

// ── Handler ────────────────────────────────────────────────────────────────
export type Success = Record<string, unknown>;
export type LogEntry = { scope: Scope | null; key_id: string | null; client_ref: string | null; run_id: string | null; request: string | null; output_id: string | null };

async function scopedRun(db: Db, bgClientId: string, runId: string): Promise<RunRec> {
  const run = await db.findRun(runId);
  // Deny by default: identical not_found for missing, other client, legacy and unlinked.
  if (!run || run.row.link_status !== "linked" || run.row.bg_client_id !== bgClientId) throw NOT_FOUND();
  return run;
}
/** Per-request memo of repeat reads (same arguments give the same promise). Responses are unchanged. */
const MEMO_READS = ["validateOutputs", "stimulus", "actorName", "claims", "baselineJobs", "incumbentSource"] as const;
const memoised = new WeakSet<Db>();
export function memoReads(db: Db): Db {
  if (memoised.has(db)) return db;
  const out: Db = { ...db };
  for (const k of MEMO_READS) {
    const fn = db[k] as ((...a: unknown[]) => Promise<unknown>) | undefined;
    if (!fn) continue;
    const cache = new Map<string, Promise<unknown>>();
    (out as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => {
      const key = JSON.stringify(a);
      let p = cache.get(key);
      if (!p) { p = fn.apply(db, a); cache.set(key, p); p.catch(() => cache.delete(key)); }
      return p;
    };
  }
  memoised.add(out);
  return out;
}
async function ctxFor(rawDb: Db, run: RunRec, v: number | undefined): Promise<Ctx> {
  const db = memoReads(rawDb);
  // Version history content is only needed to read an earlier version. For the
  // current version, read history metadata only (timestamps, field, reason).
  let vc: VersionCtx;
  if (!VERSIONED.includes(run.table)) vc = versionCtx([]);
  else if (db.versionMeta) {
    vc = versionCtx(await db.versionMeta(run.table, run.id));
    if (v !== undefined && v < vc.current) vc = versionCtx(await db.versions(run.table, run.id));
  } else vc = versionCtx(await db.versions(run.table, run.id));
  const ver = v ?? vc.current;
  if (ver < 1 || ver > vc.current) throw NOT_FOUND();
  const baseline = run.table === 'sessions' && db.baselineJobs ? baselineAtVersion(await db.baselineJobs(run.id),ver) : null;
  const c: Ctx = { run, vc, v: ver, db, baseline, get: (f) => fieldAt(run, vc, ver, f) };
  // Only Validate, Headroom and Turnaround runs can carry an existing strategy; other runs pay no extra read.
  if (run.table === 'sessions' && (run.row.validate_brief || run.row.exploration_brief) && db.incumbentSource) {
    const src = await db.incumbentSource(run.id);
    c.strategyVerdict = !!src && ['reveal', 'verdict_decision'].every((k) => src.decisions.some((d) => d['kind'] === k));
  }
  return c;
}

export async function handleAccess(
  db: Db,
  key: Key,
  body: unknown,
  log: LogEntry,
  now: () => string = () => new Date().toISOString(),
): Promise<Success> {
  const b = BodySchema.safeParse(body);
  if (!b.success) throw new AccessError("invalid_request", "Body must be {request, params}.");
  const req = b.data.request;
  log.request = req.slice(0, 50);
  if (!(REQUESTS as readonly string[]).includes(req)) throw new AccessError("invalid_request", "Unknown request.");
  const name = req as RequestName;
  const p = PARAMS[name].safeParse(b.data.params);
  if (!p.success) throw new AccessError("invalid_request", `Invalid params: ${p.error.issues.map((i) => i.path.join(".") || i.message).join(", ")}`.slice(0, 300));
  const params = p.data as Record<string, unknown>;
  const clientRef = typeof params.client_ref === "string" ? params.client_ref : null;
  log.client_ref = clientRef ?? (typeof params.hub_client_id === "string" ? params.hub_client_id : null);
  if (typeof params.run_id === "string") log.run_id = params.run_id;
  if (typeof params.output_id === "string") log.output_id = params.output_id;
  if (!scopeAllowsRequest(key.scope, name)) throw new AccessError("forbidden_scope", "This key's scope does not allow that request.");

  if (name === "list_clients" || name === "ensure_client" || name === "attach_client") {
    const content = name === "list_clients"
      ? { clients: await db.listClients() }
      : name === "ensure_client"
        ? { client: await db.ensureClient(String(params.hub_client_id), String(params.name)) }
        : { client: await db.attachClient(String(params.bg_client_id), String(params.hub_client_id)) };
    return { scope: key.scope, client_ref: log.client_ref, bg_client_id: null, engagement_id: null,
      run_id: null, room: null, run_mode: null, analysis_mode: null, run_status: null, version: null, locked: null,
      output_id: null, schema_version: `${name}.v1`, content_status: "structured", content,
      evidence: [], checkpoints: [], documents: [], provenance: null, legacy: null,
      earlier_versions_kept: null, generated_at: now() };
  }
  if (!clientRef) throw new AccessError("invalid_request", "Client reference required.");

  const bgClientId = await db.resolveClient(clientRef);
  if (!bgClientId) throw NOT_FOUND();

  const base = (c: Ctx | null, extra: Record<string, unknown>) => ({
    scope: key.scope,
    client_ref: clientRef,
    bg_client_id: bgClientId,
    engagement_id: (c?.run.row.engagement_id as string | null) ?? null,
    run_id: c?.run.id ?? null,
    room: c ? ROOM_OF[c.run.table] : null,
    run_mode: c ? (c.run.table === "sessions" ? (c.run.row.run_mode as string) ?? "full" : "full") : null,
    run_status: c ? runStatus(c.run) : null,
    run_classification: c?.run.row.test_copy_of ? 'test' : 'production',
    is_test: !!c?.run.row.test_copy_of,
    eligible_for_default: c ? !c.run.row.test_copy_of : null,
    version: c?.v ?? null,
    locked: c ? !!c.run.row.locked_at : null,
    output_id: null as string | null,
    schema_version: SCHEMA,
    content_status: "structured" as ContentStatus,
    content: null as unknown,
    evidence: [] as Evidence[],
    checkpoints: [] as Checkpoint[],
    documents: [] as unknown[],
    provenance: null as unknown,
    legacy: c ? c.run.row.earlier_versions_kept === false : null,
    earlier_versions_kept: c ? (VERSIONED.includes(c.run.table) ? c.run.row.earlier_versions_kept === true : false) : null,
    generated_at: now(),
    // Added 17 Dec 2026, after every earlier field: the analysis a Strategy Pipeline run performs.
    analysis_mode: c ? modeOf(c.run) : null,
    ...extra,
  });

  if (name === "list_runs") {
    let eng: string | null = null;
    if (params.engagement) {
      eng = await db.resolveEngagement(bgClientId, String(params.engagement));
      if (!eng) throw NOT_FOUND();
    }
    const runs = (await db.listLinkedRuns(bgClientId, eng)).filter((r) => r.row.link_status === "linked" && r.row.bg_client_id === bgClientId);
    // Version numbers: one batched timestamp-only read per Room (never version content).
    const counts = new Map<string, number>();
    for (const t of VERSIONED) {
      const ids = runs.filter((r) => r.table === t).map((r) => r.id);
      if (!ids.length) continue;
      if (db.versionCounts) for (const [id, n] of await db.versionCounts(t, ids)) counts.set(`${t}:${id}`, n);
      else for (const id of ids) counts.set(`${t}:${id}`, versionCtx(await db.versions(t, id)).current);
    }
    // Tests remain inspectable by explicit ID, but are never candidates for a
    // client's latest/default run, including consumers taking runs[0].
    const items = [];
    const testRuns = [];
    const ordered = [...runs].sort((a, b) => String(b.row.created_at ?? '').localeCompare(String(a.row.created_at ?? '')));
    for (const r of ordered) {
      const vc = { current: counts.get(`${r.table}:${r.id}`) ?? 1 };
      const item = {
        run_id: r.id,
        open_url: runLinks(r).open_url,
        room: ROOM_OF[r.table],
        engagement_id: r.row.engagement_id ?? null,
        brand_name: r.row.brand_name ?? null,
        run_mode: r.table === "sessions" ? r.row.run_mode ?? "full" : "full",
        ...briefInfo(r),
        run_status: runStatus(r),
        version: vc.current,
        locked: !!r.row.locked_at,
        created_at: r.row.created_at ?? null,
        run_classification: r.row.test_copy_of ? 'test' : 'production',
        is_test: !!r.row.test_copy_of,
        eligible_for_default: !r.row.test_copy_of,
      };
      if (r.row.test_copy_of) testRuns.push(item); else items.push(item);
    }
    return base(null, { engagement_id: eng, schema_version: "list_runs.v1", content: { runs: items, test_runs: testRuns } });
  }

  if (HUB_ONLY.has(name)) return foundations(name, params, db, key, bgClientId, base);

  if (name === "document_metadata") {
    const d = parseDocumentId(String(params.document_id));
    if (!d) throw NOT_FOUND();
    log.run_id = d.runId;
    log.output_id = `stage16.${d.format}`;
    const c = await ctxFor(db, await scopedRun(db, bgClientId, d.runId), d.v);
    const doc = documents(c, clientRef).find((x) => x.format === d.format);
    if (!doc) throw NOT_FOUND();
    return base(c, {
      output_id: doc.output_id,
      schema_version: "document_metadata.v1",
      content: doc,
      documents: [doc],
      checkpoints: await checkpoints(c),
      provenance: provenance(c, [`stage_16_${d.format}_output`]),
    });
  }

  const run = await scopedRun(db, bgClientId, String(params.run_id));
  const c = await ctxFor(db, run, params.version as number | undefined);

  if (name === "run_manifest") {
    // Outputs are built in parallel; order and content are as before.
    const ids = OUTPUTS_BY_TABLE[run.table].filter((id) => !(key.scope === "second_brain" && !scopeAllowsOutput("second_brain", id))&&(!(EXPLORATION_OUTPUTS as readonly string[]).includes(id)||!!run.row.exploration_brief));
    const [settled, cps] = await Promise.all([
      Promise.allSettled(ids.map(async (id): Promise<Record<string, unknown>> => {
        if (isDiagnostic(run) && NOT_IN_DIAGNOSTIC(id)) return { output_id: id, included: "not included", content_status: "not_produced" };
        const b2 = await buildOutput(id, c);
        return { output_id: id, included: "included", content_status: b2.content_status, schema_version: b2.schema_version, ...(/^stage(17|18|20)$/.test(id) ? { status: b2.content_status === "not_produced" ? "not_produced" : "produced", field_schema: PHASE2_FIELD_SCHEMA[id as "stage17"] } : {}) };
      })),
      checkpoints(c),
    ]);
    // Same error as the former sequential loop: the first failing output in order.
    const outputs = settled.map((r) => { if (r.status === "rejected") throw r.reason; return r.value; });
    if (isDiagnostic(run)) {
      outputs.push({ output_id: "room04.*", included: "not included", content_status: "not_produced" });
    }
    return base(c, {
      schema_version: "run_manifest.v1",
      ...runLinks(run),
      content: { ...briefInfo(run), ...runLinks(run), outputs, current_version: c.vc.current, versions: Array.from({ length: c.vc.current }, (_, i) => i + 1) },
      checkpoints: cps,
      documents: key.scope === "admin" ? [] : documents(c, clientRef),
    });
  }

  if (name === "list_documents") {
    return base(c, { schema_version: "list_documents.v1", content: { documents: documents(c, clientRef) }, documents: documents(c, clientRef) });
  }

  // get_output / provenance
  const outputId = String(params.output_id);
  if (!ALL_OUTPUTS.has(outputId)) throw NOT_FOUND();
  if (!scopeAllowsOutput(key.scope, outputId)) throw new AccessError("forbidden_scope", "This key's scope does not allow that output.");
  const built = await buildOutput(outputId, c);
  const prov = provenance(c, built.fields);
  if (name === "provenance") {
    return base(c, { output_id: outputId, schema_version: "provenance.v1", content: prov, content_status: "structured", provenance: prov });
  }
  return base(c, {
    output_id: outputId,
    schema_version: built.schema_version,
    content_status: built.content_status,
    content: built.content,
    evidence: built.evidence,
    checkpoints: await checkpoints(c),
    documents: documents(c, clientRef),
    provenance: prov,
    metadata: outputMetadata(c, outputId, built),
  });
}

/** Start of version v: run creation for v1, else the history batch that opened it. */
function versionStart(c: Ctx): string | null {
  return isoUtc(c.v <= 1 ? c.run.row.created_at : (c.vc.batches[c.v - 2] ?? c.run.row.created_at));
}
function outputMetadata(c: Ctx, outputId: string, built: Built) {
  const ct = built.content && typeof built.content === "object" ? (built.content as Row) : null;
  if((EXPLORATION_OUTPUTS as readonly string[]).includes(outputId)&&ct?.metadata)return ct.metadata;
  const reason = typeof ct?.reason === "string" ? ct.reason : typeof ct?.note === "string" ? ct.note : null;
  const status = META_STATUS[built.content_status] ?? "unavailable";
  return metadata({
    brand_id: typeof c.run.row.brand_name === "string" ? brandId(c.run.row.brand_name) : null,
    requested_market: null, market: "global", analysis_type: outputId,
    strategy_version: c.run.table === "sessions" ? c.v : null, method_version: built.schema_version,
    run_id: c.run.id, run_version: c.v, produced_at: versionStart(c),
    confidence: (ct?.confidence ?? (ct?.record as Row | undefined)?.confidence ?? null) as unknown,
    evidence_refs: built.fields.map((f) => (f.includes(".") ? f : `${c.run.table}.${f}`)),
    missing_inputs: status === "complete" ? [] : [reason ?? `${outputId} not available at version ${c.v}`],
    status,
  });
}

// ── Hub foundations requests ───────────────────────────────────────────────
async function catalogue(db: Db, bgClientId: string) {
  if (!db.brandSources) throw new AccessError("unavailable", "BRAND_SOURCES_UNAVAILABLE");
  const src = await db.brandSources(bgClientId);
  return { src, brands: brandCatalogue(src) };
}
/** Fail closed: a brand is served only when stored records tie it to this client. */
function verifiedBrand(brands: ReturnType<typeof brandCatalogue>, raw: string) {
  const b = brands.get(brandId(raw));
  if (!b) throw new AccessError("not_found", `Brand not found for this client: ${raw.slice(0, 80)}`);
  return b;
}
async function foundations(name: string, params: Record<string, unknown>, db: Db, key: Key, bgClientId: string, base: (c: Ctx | null, extra: Record<string, unknown>) => Record<string, unknown>): Promise<Success> {
  if (name === 'change_projection') {
    if (!db.readProjection) throw new AccessError('unavailable','PROJECTION_STORE_UNAVAILABLE');
    const r = await db.readProjection(String(params.projection_job_id),bgClientId);
    const output=r.result?.output as {content_status?:string;metadata?:unknown}|undefined;
    return base(null,{schema_version:'change_projection.v1',content_status:output?.content_status??'not_produced',content:{projection_job_id:params.projection_job_id,status:r.job.status,error:r.job.error,output:r.result?.output ?? null},metadata:output?.metadata??metadata({analysis_type:'change_projection',status:r.job.status==='failed'?'failed':'not_produced',missing_inputs:[r.job.error??'Modelled projection pending']})});
  }
  if (name === "stage10_selected") {
    const run = await scopedRun(db, bgClientId, String(params.run_id));
    if (run.table !== "sessions") throw NOT_FOUND();
    if(run.row.exploration_brief)return base(null,{schema_version:'stage10_selected.v1',content_status:'not_produced',content:{stage10_selected:null,reason:'Exploratory alternatives are never approved positions'},metadata:metadata({analysis_type:'stage10_selected',status:'not_produced',run_id:run.id,missing_inputs:['No approved position in an exploratory run']})});
    const c = await ctxFor(db, run, params.version as number | undefined);
    const ratRow = c.vc.rows.filter((r) => /^Checkpoint C: saved human selection rationale/.test(r.reason ?? "") && c.vc.batches.indexOf(r.created_at) + 1 < c.v).map((r) => r.created_at).sort().pop() ?? null;
    const conf = confirmationEvent({ selected_smp: c.get("selected_smp"), selection_rationale: c.get("selection_rationale"), checkpoint_c_confirmed: c.get("checkpoint_c_confirmed"), checkpoint_c_confirmed_at: c.get("checkpoint_c_confirmed_at"), rationale_version_at: ratRow, record: c.v === c.vc.current && db.checkpointC ? await db.checkpointC(run.id) : null });
    const sel = stage10Selected(run.id, c.v, await recordOf("stage10", c), conf, c.get("selected_smp"));
    const content = { stage10_selected: sel.value, reason: sel.reason, confirmation: { authority: "stored Stage 12 confirmation (selected_smp + saved selection_rationale)", confirmed: conf.confirmed, discrepancy: conf.discrepancy, ...(conf.confirmed_by ? { confirmed_by: (await db.actorName(conf.confirmed_by)) ?? "recorded", confirmed_at: conf.at } : {}) }, stage18: STAGE18_MAX, ...(c.v === c.vc.current && db.selectionHistory ? { selection_history: await db.selectionHistory(run.id) } : {}) };
    return base(c, { schema_version: "stage10_selected.v1", content_status: sel.value ? "structured" : "not_produced", content,
      metadata: metadata({ brand_id: typeof run.row.brand_name === "string" ? brandId(run.row.brand_name) : null, market: "global", analysis_type: "stage10_selected", strategy_version: c.v, method_version: "stage10_selected.v1", run_id: run.id, run_version: c.v, produced_at: isoUtc(conf.at), evidence_refs: ["sessions.stage_10_output", "sessions.selected_smp", "sessions.selection_rationale"], missing_inputs: sel.reason ? [sel.reason] : [], status: sel.value ? "complete" : "not_produced" }) });
  }
  const { src, brands } = await catalogue(db, bgClientId);
  if (name === "brand_analysis" || name === "change_assessment") {
    const b = verifiedBrand(brands, String(params.brand_id));
    const market = (params.market as string | undefined) ?? null;
    const a = name === "change_assessment"
      ? changeAssessment(src, b, market, { type: String(params.change_type), description: String(params.change_description) })
      : params.analysis === "profile" ? profileFor(src, b, market) : validateVerdictFor(src, b, market);
    if (name === 'change_assessment' && db.projectChange) {
      const baseline = resolveBaseline(src,b.brand_id,market);
      if (baseline) {
        const id = await db.projectChange(bgClientId,baseline,{type:String(params.change_type),description:String(params.change_description)});
        const old=a.content as Row;
        const dimensions=Object.fromEntries(Object.entries((old['dimensions']??{}) as Row).map(([k,d])=>[k,{...(d as Row),null_reason:'Modelled projection pending',finding_basis:{baseline:'evidence-supported',projected:'modelled'}}]));
        return base(null,{schema_version:`${name}.v1`,content_status:a.content_status,content:{...old,dimensions,projection_job_id:id,projection_status:'queued'},metadata:{...a.metadata,requested_market:baseline.requested_market,market:baseline.market,missing_inputs:[...baseline.missing_inputs,'Modelled projection pending']}});
      }
    }
    return base(null, { schema_version: `${name}.v1`, content_status: a.content_status, content: a.content, metadata: a.metadata });
  }
  // portfolio_batch
  if (!db.batchCreate || !db.batchGet || !db.batchAttempts || !db.batchInsertAttempt) throw new AccessError("unavailable", "BATCH_STORE_UNAVAILABLE");
  let batch;
  if (params.brands) {
    const ids = [...new Set((params.brands as string[]).map((x) => verifiedBrand(brands, x).brand_id))];
    const analyses = (params.analyses as string[] | undefined) ?? ["profile", "validate_verdict"];
    const id = await db.batchCreate({ bg_client_id: bgClientId, key_id: key.id, brands: ids, analyses, market: (params.market as string | undefined) ?? null });
    batch = { id, bg_client_id: bgClientId, brands: ids, analyses, market: (params.market as string | undefined) ?? null };
  } else {
    batch = await db.batchGet(String(params.batch_id));
    if (!batch || batch.bg_client_id !== bgClientId) throw NOT_FOUND();
  }
  const run = (brand: string) => {
    const b = brands.get(brand);
    if (!b) throw new Error("Brand could not be verified for this client");
    return Object.fromEntries(batch.analyses.map((a) => [a, a === "profile" ? profileFor(src, b, batch.market) : validateVerdictFor(src, b, batch.market)]));
  };
  const attempt = async (brand: string, attempt_no: number, kind: "initial" | "retry") => {
    try { await db.batchInsertAttempt!(batch.id, { brand_id: brand, attempt_no, kind, status: "done", result: run(brand), error: null }); }
    catch (e) {
      if (e instanceof AccessError) throw e;
      await db.batchInsertAttempt!(batch.id, { brand_id: brand, attempt_no, kind, status: "failed", result: null, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  };
  let view = batchView(batch.brands, await db.batchAttempts(batch.id));
  if (params.retry_brand) {
    const rb = brandId(String(params.retry_brand));
    const item = view.find((v) => v.brand_id === rb);
    if (!item) throw NOT_FOUND();
    if (item.status !== "failed") throw new AccessError("invalid_request", `Only a failed brand can be retried; ${rb} is ${item.status}.`);
    await attempt(rb, item.attempts.length + 1, "retry");
  } else {
    const todo = view.filter((v) => v.status === "not_started").slice(0, (params.limit as number | undefined) ?? BATCH_MAX);
    for (const v of todo) await attempt(v.brand_id, 1, "initial");
  }
  view = batchView(batch.brands, await db.batchAttempts(batch.id));
  const counts = { done: 0, failed: 0, not_started: 0 } as Record<string, number>;
  for (const v of view) counts[v.status] = (counts[v.status] ?? 0) + 1;
  return base(null, { schema_version: "portfolio_batch.v1", content_status: counts.done === view.length ? "structured" : "partial",
    content: { batch_id: batch.id, market: batch.market, analyses: batch.analyses, counts, brands: view } });
}
