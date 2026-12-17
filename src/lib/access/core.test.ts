import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AccessError, handleAccess, mapLabel, type Db, type Key, type LogEntry, type RunRec, type VersionRow } from "./core";
import { diagnosticFixture } from "../diagnostic-valuation.fixture";
import { buildDiagnosticValuation } from "../diagnostic-valuation";

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const E1 = "33333333-3333-4333-8333-333333333333";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const RUN = id(1), LEGACY = id(2), UNLINKED = id(3), OTHER = id(4), DIAG = id(5), SYNTH = id(6), SYNTH_NONE = id(7), STIM = id(8), LOCKED = id(9);
const linked = { bg_client_id: C1, engagement_id: E1, link_status: "linked" };

function makeDb(versions: Record<string, VersionRow[]> = {}): Db {
  const runs: RunRec[] = [
    { table: "sessions", id: RUN, row: { ...linked, id: RUN, brand_name: "Marlowe", status: "complete", run_mode: "full", earlier_versions_kept: true,
      stage_2_output: "Stage 2 text", stage_9_output: "Stage 9 text", stage_9_structured: { candidates: [] }, stage_10_output: "Stage 10 text", stage_10_structured: null,
      stage_10_structured_error: "bad", stage_16_agency_output: "# Agency doc", stage_16_valuation_output: "# Valuation", stage_22_brand_architecture: ARCH, stage_22_distinctive_assets: "free prose only",
            checkpoint_a_confirmed: true, checkpoint_a_confirmed_by: "u1", checkpoint_a_confirmed_at: "2026-10-01", checkpoint_b_confirmed: true, checkpoint_b_confirmed_by: null } },
    { table: "sessions", id: LEGACY, row: { ...linked, link_status: "legacy", id: LEGACY, stage_2_output: "x" } },
    { table: "sessions", id: UNLINKED, row: { ...linked, link_status: "unlinked", id: UNLINKED, stage_2_output: "x" } },
    { table: "sessions", id: OTHER, row: { ...linked, bg_client_id: C2, id: OTHER, stage_2_output: "x" } },
    { table: "sessions", id: DIAG, row: { ...linked, id: DIAG, status: "complete", run_mode: "diagnostic", diagnostic_status: "partial", brief_type: "deal", deal_transaction_type: "exit", deal_target_brands: ["Marlowe"], deal_decision_questions: ["Hold or sell?"], deal_competitors: ["Rival"], deal_decision_date: "2026-12-01", deal_depth: "outside-in", current_proposition: "Built to last", current_proposition_source: "Brief", current_proposition_date: "2026-10-01", locked_at: "2026-10-01", earlier_versions_kept: true,
      stage_2_output: "d2", stage_10_output: "t10", stage_10_structured: { current_position: { status: "scored", line: "Built to last", evidence_label: "Client-supplied", source: "Brief", source_date: "2026-10-01", is_current: true, excluded_from_selection: true, composite: 50, code_verdict: "PASS", code_verdict_reason: "", deltas: [], smp: "Built to last", field_name: "", fame: { score: 7, justification: "j" }, truth_strength: { score: 7, justification: "j" }, competitive_impossibility: { score: 7, justification: "j", competitor: null, competitor_claim: null }, brand_permission: { score: 7, justification: "j", evidence: null }, clean_air: { score: 7, justification: "j", occupier: null, occupying_claim: null }, commercial_precedent: { score: 7, justification: "j", precedents: [] } } }, stage_16_agency_output: "should not show" } },
    { table: "sessions", id: LOCKED, row: { ...linked, id: LOCKED, status: "complete", locked_at: "2026-10-01", earlier_versions_kept: true, stage_2_output: "v2 text" } },
    { table: "synthesiser_runs", id: SYNTH, row: { ...linked, id: SYNTH, claims_stored: true } },
    { table: "synthesiser_runs", id: SYNTH_NONE, row: { ...linked, id: SYNTH_NONE, claims_stored: false } },
    { table: "stimulus_runs", id: STIM, row: { ...linked, id: STIM, gate_one_confirmed: true, gate_one_confirmed_by: "u1" } },
  ];
  return {
    listClients: async () => [],
    ensureClient: async (hub_client_id, name) => ({ bg_client_id: C1, hub_client_id, name, created_at: "2026-10-19" }),
    attachClient: async (bg_client_id, hub_client_id) => ({ bg_client_id, hub_client_id, name: "C1", created_at: "2026-10-19" }),
    resolveClient: async (r) => (r === "hub-c1" ? C1 : r === "hub-c2" ? C2 : null),
    resolveEngagement: async (c, r) => (c === C1 && r === "job-1" ? E1 : null),
    listLinkedRuns: async (c) => runs.filter((r) => r.row.bg_client_id === c && r.row.link_status === "linked"),
    findRun: async (i) => runs.find((r) => r.id === i) ?? null,
    versions: async (_t, i) => versions[i] ?? [],
    claims: async () => [
      { id: "c-1", position: 1, heading: "H", claim_text: "Sales up", label: "verified", source: "FCAI", source_date: null, source_date_text: "2022-05" },
      { position: 2, heading: "H", claim_text: "Loved", label: "client_supplied" },
      { position: 3, heading: "H", claim_text: "Unknown", label: null },
    ],
    stimulus: async () => ({
      directions: [{ lens_id: "l1", lens_name: "Lens", direction: "D", sort_order: 1, gate_one_approved: true }],
      prompts: [
        { channel_name: "OOH", final_prompt: "FINAL", initial_prompt: "INITIAL-SECRET", working_prompt: "WORKING-SECRET", sort_order: 1 },
        { channel_name: "TV", final_prompt: null, initial_prompt: "INITIAL-2" },
      ],
      orchestrations: [{ gate_two_confirmed: false }],
    }),
    actorName: async (u) => (u === "u1" ? "Adrian Pritchard" : null),
  };
}

const HUB: Key = { id: "k1", scope: "hub_tools" };
const SB: Key = { id: "k2", scope: "second_brain" };
const ADM: Key = { id: "k3", scope: "admin" };
const log = (): LogEntry => ({ scope: null, key_id: null, client_ref: null, run_id: null, request: null, output_id: null });
const call = (db: Db, key: Key, request: string, params: Record<string, unknown>) => handleAccess(db, key, { request, params }, log(), () => "2026-10-15T00:00:00.000Z");
const err = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e as AccessError;
  }
  throw new Error("expected error");
};
const STD_KEYS = ["scope", "client_ref", "bg_client_id", "engagement_id", "run_id", "room", "run_mode", "run_status", "version", "locked", "output_id", "schema_version",
  "content_status", "content", "evidence", "checkpoints", "documents", "provenance", "legacy", "earlier_versions_kept", "generated_at"];

const ARCH = "DOMAIN: Luxury EV\nHERITAGE: Coventry / Racing\nVALUES: Craft / Daring\nASSETS: Leaper / Growl\nPERSONALITY: Bold sharp warm — E-Type\nREFLECTION: I choose the unexpected";
describe("BG access point", () => {
  const db = makeDb();
  const g = (run_id: string, output_id: string, key: Key = HUB, version = 1) => call(db, key, "get_output", { client_ref: "hub-c1", run_id, version, output_id });

  it('keeps the JLR test copy out of default/current lists but labels explicit reads test', async () => {
    const production = '3470f1ad-b322-4230-8e3d-bf0072e95b7a';
    const copy = 'cb7ac9d6-f70b-4902-beb6-7bd0ff5da85f';
    const rows: RunRec[] = [
      { table: 'sessions', id: copy, row: { ...linked, test_copy_of: production, brand_name: 'Creative Engine Test (copy of JLR)', created_at: '2026-11-02', stage_2_output: 'Copy evidence' } },
      { table: 'sessions', id: production, row: { ...linked, brand_name: 'JLR', created_at: '2026-10-20' } },
    ];
    const history = Array.from({ length: 96 }, (_, i) => ({ field: '__boundary', content: null, version_no: i + 1, reason: 'saved', created_at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }));
    const db: Db = { ...makeDb(), listLinkedRuns: async () => rows, findRun: async id => rows.find(r => r.id === id) ?? null, versions: async (_, id) => id === production ? history : [] };
    const list = await call(db, HUB, 'list_runs', { client_ref: 'hub-c1' });
    expect((list.content as any).runs).toEqual([expect.objectContaining({ run_id: production, version: 97, is_test: false, eligible_for_default: true })]);
    expect((list.content as any).test_runs).toEqual([expect.objectContaining({ run_id: copy, run_classification: 'test', eligible_for_default: false })]);
    const explicit = await call(db, HUB, 'get_output', { client_ref: 'hub-c1', run_id: copy, version: 1, output_id: 'stage02' });
    expect(explicit).toMatchObject({ run_classification: 'test', is_test: true, eligible_for_default: false, content: { text: 'Copy evidence' } });
  });

  it("every named request returns the standard response", async () => {
    const docs = await call(db, HUB, "list_documents", { client_ref: "hub-c1", run_id: RUN, version: 1 });
    const responses = [
      await call(db, HUB, "list_runs", { client_ref: "hub-c1" }),
      await call(db, HUB, "run_manifest", { client_ref: "hub-c1", run_id: RUN }),
      await g(RUN, "stage09"),
      docs,
      await call(db, HUB, "document_metadata", { client_ref: "hub-c1", document_id: (docs.documents as any[])[0].document_id }),
      await call(db, HUB, "provenance", { client_ref: "hub-c1", run_id: RUN, version: 1, output_id: "stage09" }),
    ];
    for (const r of responses) for (const k of STD_KEYS) expect(r).toHaveProperty(k);
    expect((responses[0].content as any).runs.map((r: any) => r.run_id).sort()).toEqual([RUN, DIAG, LOCKED, SYNTH, SYNTH_NONE, STIM].sort());
  });

  it("content_status: structured, text_only and not_produced", async () => {
    expect((await g(RUN, "stage09")).content_status).toBe("structured");
    expect((await g(RUN, "stage10")).content_status).toBe("text_only"); // invalid F1d record
    expect((await g(RUN, "stage02")).content).toEqual({ text: "Stage 2 text" });
    expect((await g(RUN, "stage11")).content_status).toBe("not_produced");
    expect((await g(SYNTH_NONE, "room00.claims")).content_status).toBe("not_produced");
    const a = await g(RUN, "stage22_architecture");
    expect(a.content_status).toBe("structured");
    expect((a.content as any).record).toEqual({ domain: "Luxury EV", heritage: ["Coventry", "Racing"], values: ["Craft", "Daring"], assets: ["Leaper", "Growl"], personality: { words: "Bold sharp warm", exemplar: "E-Type" }, reflection: "I choose the unexpected" });
    const b = await g(RUN, "stage22_assets");
    expect(b.content_status).toBe("text_only");
    expect((b.content as any).reason).toMatch(/format/);
  });

  it("labels map without upgrading and missing labels show Missing", async () => {
    const r = await g(SYNTH, "room00.claims");
    expect(r.evidence).toEqual([
      { claim: "Sales up", bg_label: "verified", label: "Verified" },
      { claim: "Loved", bg_label: "client_supplied", label: "Client-supplied" },
      { claim: "Unknown", bg_label: null, label: "Missing" },
    ]);
    // One record per claim: its ID, source document and stored label; URL and retrieval date are null when not held.
    const claims = (r.content as any).claims;
    expect(claims[0]).toMatchObject({ claim_id: "c-1", claim: "Sales up", source: "FCAI", source_url: null, source_date: "2022-05", retrieved_on: null, bg_label: "verified", label: "Verified" });
    expect(claims.map((x: any) => x.bg_label)).toEqual(["verified", "client_supplied", null]);
    expect(mapLabel("not_checked").label).toBe("Not checked");
    expect(mapLabel("contradicted").label).toBe("Contradicted");
    expect(mapLabel("something_else")).toEqual({ bg_label: "something_else", label: "Missing" });
  });

  it('serves repeated Room 00 claims once while preserving all category evidence', async () => {
    const db = makeDb();
    db.claims = async () => [{ position: 1, heading: 'H1', claim_text: 'Same', label: 'verified', source: 'one' }, { position: 2, heading: 'H2', claim_text: 'Same', label: 'unverified', source: 'two' }];
    const result = await call(db, HUB, 'get_output', { client_ref: 'hub-c1', run_id: SYNTH, version: 1, output_id: 'room00.claims' });
    expect((result.content as any).claims).toHaveLength(1);
    expect((result.content as any).claims[0].headings).toEqual(['H1', 'H2']);
    expect((result.content as any).claims[0].occurrences).toHaveLength(2);
    expect(result.evidence).toHaveLength(1);
  });

  it("checkpoints record approver names and 'not recorded' for legacy approvals", async () => {
    const r = await g(RUN, "stage02");
    const cps = r.checkpoints as any[];
    expect(cps[0]).toMatchObject({ checkpoint: "checkpoint_a", passed: true, approved_by: "Adrian Pritchard" });
    expect(cps[1]).toMatchObject({ checkpoint: "checkpoint_b", passed: true, approved_by: "not recorded" });
    expect(cps[2]).toMatchObject({ passed: false, approved_by: null });
  });

  it("another client's, legacy, unlinked and non-listed outputs are identical not_found", async () => {
    const errs = [
      await err(g(OTHER, "stage02")),
      await err(g(LEGACY, "stage02")),
      await err(g(UNLINKED, "stage02")),
      await err(g(id(999), "stage02")),
      await err(g(RUN, "layer_1_output")),
      await err(g(RUN, "room04.initial_prompts")),
      await err(g(SYNTH, "stage02")), // listed output on the wrong Room
      await err(call(db, HUB, "list_runs", { client_ref: "hub-unknown" })),
    ];
    for (const e of errs) {
      expect(e.code).toBe("not_found");
      expect(e.message).toBe("Not found.");
    }
    // Other client's run via its own ref still cannot be read through client 1.
    expect((await call(db, HUB, "get_output", { client_ref: "hub-c2", run_id: OTHER, version: 1, output_id: "stage02" })).content).toEqual({ text: "x" });
  });

  it("scopes: Second Brain and Admin limits hold", async () => {
    expect((await g(RUN, "stage16.agency", SB)).content_status).toBe("text_only");
    expect((await g(RUN, "stage22_architecture", SB)).content_status).toBe("structured");
    expect((await g(STIM, "room04.final_prompts", SB)).content_status).toBe("structured");
    expect((await err(g(RUN, "stage09", SB))).code).toBe("forbidden_scope");
    expect((await err(g(RUN, "stage22_assets", SB))).code).toBe("forbidden_scope");
    expect((await err(g(RUN, "stage02", ADM))).code).toBe("forbidden_scope");
    expect((await err(call(db, ADM, "list_documents", { client_ref: "hub-c1", run_id: RUN, version: 1 }))).code).toBe("forbidden_scope");
    const man = await call(db, ADM, "run_manifest", { client_ref: "hub-c1", run_id: RUN });
    expect(JSON.stringify(man)).not.toContain("Stage 2 text");
    const sbMan = await call(db, SB, "run_manifest", { client_ref: "hub-c1", run_id: RUN });
    expect((sbMan.content as any).outputs.every((o: any) => o.output_id.startsWith("stage16.") || o.output_id === "stage22_architecture")).toBe(true);
  });

  it("names the analysis mode on every Strategy Pipeline run; run_mode still says full or diagnostic", async () => {
    const mdb = makeDb();
    const base = (await mdb.findRun(DIAG))!;
    const extra: RunRec[] = [
      { table: "sessions", id: id(21), row: { ...base.row, id: id(21), brief_type: "campaign", validate_brief: { currentProposition: "Marlowe keeps its word" }, locked_at: "2026-12-01" } },
      { table: "sessions", id: id(22), row: { ...base.row, id: id(22), brief_type: "campaign", exploration_brief: { mode: "turnaround" }, locked_at: "2026-12-01" } },
      { table: "sessions", id: id(23), row: { ...base.row, id: id(23), brief_type: "campaign", exploration_brief: { mode: "headroom" }, locked_at: "2026-12-01" } },
    ];
    const find = mdb.findRun, list = mdb.listLinkedRuns;
    mdb.findRun = async (i) => extra.find((r) => r.id === i) ?? find(i);
    mdb.listLinkedRuns = async (c, e) => [...(await list(c, e)), ...extra];
    const runs = ((await call(mdb, HUB, "list_runs", { client_ref: "hub-c1" })).content as any).runs;
    const mode = (run: string) => runs.find((r: any) => r.run_id === run).analysis_mode;
    expect([id(21), id(22), id(23), DIAG, RUN].map(mode)).toEqual(["validate", "turnaround", "headroom", "deal", "campaign"]);
    expect(mode(SYNTH)).toBeNull();
    expect(runs.find((r: any) => r.run_id === id(22)).run_mode).toBe("diagnostic");
    for (const [run, want] of [[id(21), "validate"], [id(22), "turnaround"], [id(23), "headroom"]] as const) {
      const man = await call(mdb, HUB, "run_manifest", { client_ref: "hub-c1", run_id: run });
      expect(man.analysis_mode).toBe(want);
      expect((man.content as any).analysis_mode).toBe(want);
      expect((await call(mdb, HUB, "get_output", { client_ref: "hub-c1", run_id: run, version: 1, output_id: "stage02" })).analysis_mode).toBe(want);
    }
    // Reading the mode never writes to a locked run.
    expect(extra.map((r) => r.row.locked_at)).toEqual(["2026-12-01", "2026-12-01", "2026-12-01"]);
  });

  it("serves a saved Valuation Input Brief with BG analysis labelled, leaving the saved text as stored", async () => {
    const vdb = makeDb();
    const run = (await vdb.findRun(DIAG))!;
    const saved = "# VALUATION INPUT BRIEF\n\n**Current brand position:** Built to last\n\n**Evidence:** Client-supplied; source: Brief; date: 2026-10-01.\n\n- **Fame: 6/10.** Known.";
    run.row.stage_16_valuation_output = saved;
    const out = await call(vdb, HUB, "get_output", { client_ref: "hub-c1", run_id: DIAG, version: 1, output_id: "stage16.valuation" });
    const text = (out.content as { text: string }).text;
    expect(text).not.toContain("**Evidence:** Client-supplied");
    expect(text).toContain(`BG analysis (not fact) · run ${DIAG} · Stage 10, Proposition Scoring.`);
    expect(run.row.stage_16_valuation_output).toBe(saved);
  });

  it("T1: brief type and deal fields on run_manifest and list_runs", async () => {
    const man = await call(db, HUB, "run_manifest", { client_ref: "hub-c1", run_id: DIAG });
    expect((man.content as any).brief_type).toBe("deal");
    expect((man.content as any).deal).toMatchObject({ transaction_type: "exit", decision_questions: ["Hold or sell?"], competitors: ["Rival"], depth: "outside-in", current_proposition_source: "Brief" });
    const camp = await call(db, HUB, "run_manifest", { client_ref: "hub-c1", run_id: RUN });
    expect((camp.content as any).brief_type).toBe("campaign");
    expect((camp.content as any).deal).toBeNull();
    const list = await call(db, HUB, "list_runs", { client_ref: "hub-c1" });
    const runs = (list.content as any).runs;
    expect(runs.find((r: any) => r.run_id === DIAG).deal.target_brands).toEqual(["Marlowe"]);
    expect(runs.find((r: any) => r.run_id === RUN).brief_type).toBe("campaign");
    expect(runs.find((r: any) => r.run_id === SYNTH).brief_type).toBeNull();
  });

  it("final prompts only — never initial or working prompts", async () => {
    const r = await g(STIM, "room04.final_prompts");
    expect(JSON.stringify(r)).not.toMatch(/INITIAL|WORKING/);
    expect((r.content as any).prompts).toHaveLength(1);
  });

  it("documents fetch through the access point, never a storage link", async () => {
    const r = await call(db, HUB, "list_documents", { client_ref: "hub-c1", run_id: RUN, version: 1 });
    const d = (r.documents as any[]).map((x) => x.format);
    expect(d).toEqual(["agency", "valuation"]);
    const s = JSON.stringify(r);
    expect(s).toContain("/api/public/bg-access");
    expect(s).not.toMatch(/https?:|storage|signedUrl/i);
  });

  it("locked version returns identical content on repeat calls", async () => {
    const a = await g(LOCKED, "stage02");
    const b = await g(LOCKED, "stage02");
    expect(a.locked).toBe(true);
    expect({ ...a, generated_at: 0 }).toEqual({ ...b, generated_at: 0 });
  });

  it("a rerun appears as a new version and the earlier version still reads back", async () => {
    const vdb = makeDb({ [LOCKED]: [{ field: "stage_2_output", version_no: 1, content: "v1 text", reason: "retry", created_at: "2026-10-02T00:00:00Z" }] });
    const man = await call(vdb, HUB, "run_manifest", { client_ref: "hub-c1", run_id: LOCKED });
    expect((man.content as any).current_version).toBe(2);
    const v1 = await call(vdb, HUB, "get_output", { client_ref: "hub-c1", run_id: LOCKED, version: 1, output_id: "stage02" });
    const v2 = await call(vdb, HUB, "get_output", { client_ref: "hub-c1", run_id: LOCKED, version: 2, output_id: "stage02" });
    expect(v1.content).toEqual({ text: "v1 text" });
    expect(v2.content).toEqual({ text: "v2 text" });
    expect((await err(call(vdb, HUB, "get_output", { client_ref: "hub-c1", run_id: LOCKED, version: 3, output_id: "stage02" }))).code).toBe("not_found");
  });

  it("partial diagnostic run reports partial and marks creative stages not included", async () => {
    const man = await call(db, HUB, "run_manifest", { client_ref: "hub-c1", run_id: DIAG });
    expect(man.run_status).toBe("partial");
    expect(man.run_mode).toBe("diagnostic");
    const outs = (man.content as any).outputs;
    expect(outs.find((o: any) => o.output_id === "stage16.agency").included).toBe("not included");
    expect(outs.find((o: any) => o.output_id === "room04.*").included).toBe("not included");
    expect(JSON.stringify(man)).not.toContain("should not show");
    const cp = await g(DIAG, "stage10_current_position");
    expect(cp.content_status).toBe("structured");
    expect(cp.evidence).toEqual([{ claim: "Built to last", bg_label: "BG analysis (not fact)", label: "BG analysis (not fact)" }]);
  });

  it("stage22 assets parse and current position failing F1d schema is partial", async () => {
    const { parseStage22Assets } = await import("./stage22-parse");
    expect(parseStage22Assets("RECOMMENDED ASSETS\n- Leaper mark (Visual)\nDEPLOYMENT PRINCIPLES\n1. Lead with the mark.\nTHE RECOGNITION TEST\nKnown without logo. Fails if generic.")).toEqual({
      recommended_assets: [{ asset: "Leaper mark", type: "Visual" }], deployment_principles: ["Lead with the mark."], recognition_test: "Known without logo. Fails if generic." });
    const { checkCurrentPosition } = await import("@/lib/structured-output");
    const bad = checkCurrentPosition({ status: "scored", line: "x", evidence_label: "Client-supplied", composite: 50 });
    expect(bad.ok).toBe(false);
  });

  it("T1: stage11/13 current position are not_produced when not scored", async () => {
    for (const id of ["stage11_current_position", "stage13_current_position"]) {
      const r = await g(DIAG, id);
      expect(r.content_status).toBe("not_produced");
    }
  });

  it("B1: diagnostic valuation is text_only, listed and retrievable, other formats stay excluded", async () => {
    const db = makeDb();
    const run = await db.findRun(DIAG);
    if (!run) throw new Error("Missing diagnostic fixture");
    const document = buildDiagnosticValuation(diagnosticFixture());
    run.row.stage_16_valuation_output = document;
    const params = { client_ref: "hub-c1", run_id: DIAG, version: 1 };
    const out = await call(db, HUB, "get_output", { ...params, output_id: "stage16.valuation" });
    expect(out.content_status).toBe("text_only");
    expect(out.content).toEqual({ text: document });
    const docs = await call(db, HUB, "list_documents", params);
    expect((docs.documents as { format: string }[]).map((d) => d.format)).toEqual(["valuation"]);
    expect((await call(db, SB, "get_output", { ...params, output_id: "stage16.valuation" })).content_status).toBe("text_only");
    expect((await call(db, HUB, "get_output", { ...params, output_id: "stage16.agency" })).content_status).toBe("not_produced");
  });

  it.each(["diagnostic", "full"])("B1: Deal %s serves both produced baselines structured", async (mode) => {
    const db = makeDb();
    const run = await db.findRun(DIAG);
    if (!run) throw new Error("Missing diagnostic fixture");
    Object.assign(run.row, diagnosticFixture(), { run_mode: mode });
    for (const stage of ["11", "13"]) {
      const out = await call(db, HUB, "get_output", { client_ref: "hub-c1", run_id: DIAG, version: 1, output_id: `stage${stage}_current_position` });
      expect(out.content_status).toBe("structured");
      expect(out.content).toMatchObject({ is_current: true, excluded_from_selection: true, evidence_label: "Client-supplied", line: "Existing position" });
    }
  });

  it.each(["Client-supplied", "Owner-stated (public)", "BG analysis (not fact)"])("serves %s provenance on a copy of each locked baseline", async (label) => {
    const db = makeDb();
    const run = (await db.findRun(DIAG))!;
    Object.assign(run.row, diagnosticFixture());
    run.row.validate_brief = { derivationLabel: label === "BG analysis (not fact)" ? "BG-derived" : label, source: "Marlowe public statement", sourceDate: "2026-03-01", sourceQuote: "We keep our word." };
    const before = JSON.stringify(run.row);
    for (const stage of ["10", "11", "13"]) {
      const output = await call(db, HUB, "get_output", { client_ref: "hub-c1", run_id: DIAG, version: 1, output_id: `stage${stage}_current_position` });
      expect(output.content_status).toBe("structured");
      const saved = (run.row[`stage_${stage}_structured`] as Record<string, unknown>).current_position as Record<string, unknown>;
      expect(output.content).toEqual({ ...saved, evidence_label: label, proposition_source_label: label });
      expect((output.evidence as { label: string }[])[0]?.label).toBe(label);
    }
    expect(JSON.stringify(run.row)).toBe(before);
  });

  it("recovered stage records use the same baseline label without changing saved prose or scores", async () => {
    const db = makeDb();
    const run = (await db.findRun(DIAG))!;
    Object.assign(run.row, diagnosticFixture());
    run.row.validate_brief = { derivationLabel: "Owner-stated (public)", source: "Marlowe site", sourceDate: "2026-03-01", sourceQuote: "We keep our word." };
    run.row.created_at = "2026-11-01";
    const saved = (run.row.stage_10_structured as Record<string, unknown>).current_position as Record<string, unknown>;
    const fixture = JSON.parse(readFileSync(join(process.cwd(), "src/lib/fixtures/jlr-saved-evidence.json"), "utf8")) as Record<string, string>;
    const prose = fixture["10"]!;
    run.row.stage_10_output = prose;
    run.row.stage_10_structured = null;
    db.baselineJobs = async () => [{ status: "complete", published_version: 1, results: { "10": saved } }];
    const before = JSON.stringify(run.row);
    const output = await call(db, HUB, "get_output", { client_ref: "hub-c1", run_id: DIAG, version: 1, output_id: "stage10" });
    expect(output.content_status).toBe("structured");
    expect(output.content).toMatchObject({ text: prose, record: { smps_scored: 6, current_position: { ...saved, evidence_label: "Owner-stated (public)", proposition_source_label: "Owner-stated (public)" } } });
    expect(JSON.stringify(run.row)).toBe(before);
  });

  it("invalid requests", async () => {
    expect((await err(call(db, HUB, "delete_run", { client_ref: "hub-c1" }))).code).toBe("invalid_request");
    expect((await err(call(db, HUB, "get_output", { client_ref: "hub-c1", run_id: RUN }))).code).toBe("invalid_request");
    expect((await err(handleAccess(db, HUB, "nope", log()))).code).toBe("invalid_request");
  });

  it("access point code never selects retired layer fields, initial/working prompts or writes BG data", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/access/access.server.ts"), "utf8");
    expect(src).not.toMatch(/layer_\d+_output/);
    expect(src).not.toMatch(/initial_prompt|working_prompt/);
    const writes = [...src.matchAll(/\.(insert|update|upsert|delete)\(/g)];
    // The request log insert, plus Hub batch bookkeeping in its own tables (never run data).
    expect(writes.filter((w) => !/bg_hub_batch/.test(src.slice(Math.max(0, (w.index ?? 0) - 80), w.index)))).toHaveLength(1);
    expect(src).not.toMatch(/from\("(sessions|synthesiser_runs|intelligence_sessions|briefing_room_workspaces|saved_briefs|stimulus_runs|current_position_addon_jobs|validate_assessments)"\)\.(insert|update|upsert|delete)/);
    expect(src).toContain('from("bg_access_log").insert');
  });
});

describe("list_runs performance guard", () => {
  it("uses batched version counts and never reads version content when available", async () => {
    const db = makeDb();
    let contentReads = 0;
    const counted: string[] = [];
    db.versions = async () => { contentReads++; return []; };
    db.versionCounts = async (_t, ids) => { counted.push(...ids); return new Map(ids.map((i) => [i, i === RUN ? 97 : 1])); };
    const r = await call(db, HUB, "list_runs", { client_ref: "hub-c1" });
    expect(contentReads).toBe(0);
    expect((r.content as any).runs.find((x: any) => x.run_id === RUN).version).toBe(97);
    expect(counted).toContain(RUN);
  });
  it("list query never selects full stage outputs", async () => {
    const { LIST_COLS } = await import("./access.server");
    for (const cols of Object.values(LIST_COLS)) expect(cols).not.toMatch(/\*|_output|final_report/);
  });
});

describe("single-run reads skip version content", () => {
  const hist = [{ field: "stage_2_output", version_no: 1, content: "v1 text", reason: "rerun", created_at: "2026-10-02T00:00:00Z" }];
  it("current version reads metadata only; earlier version still reads content", async () => {
    const db = makeDb({ [RUN]: hist });
    let full = 0;
    const orig = db.versions;
    db.versions = async (t, i) => { full++; return orig(t, i); };
    db.versionMeta = async (t, i) => (await orig(t, i)).map((r) => ({ ...r, content: null }));
    const cur = await call(db, HUB, "run_manifest", { client_ref: "hub-c1", run_id: RUN });
    expect(full).toBe(0);
    expect((cur.content as any).current_version).toBe(2);
    const old = await call(db, HUB, "get_output", { client_ref: "hub-c1", run_id: RUN, version: 1, output_id: "stage02" });
    expect(full).toBe(1);
    expect((old.content as any).text).toBe("v1 text");
  });
});

describe("selection and run-version consistency", () => {
  it("stage10_selected follows the confirmed selection at each run version and keeps the earlier one", async () => {
    const score = (smp: string) => ({ smp, field_name: "Ownership", composite: 60, code_verdict: "PASS", code_verdict_reason: "Saved",
      ...Object.fromEntries(["fame", "truth_strength", "competitive_impossibility", "brand_permission", "clean_air", "commercial_precedent"].map(k => [k, { score: 6, justification: "saved" }])) });
    const oldAt = "2026-11-25T10:16:47Z", newAt = "2026-11-26T01:36:55Z";
    const versions: VersionRow[] = [
      { field: "selected_smp", version_no: 1, content: "Earlier confirmed", reason: "Reselection", created_at: oldAt },
      { field: "selection_rationale", version_no: 1, content: { f1: "Earlier rationale" }, reason: "Reselection", created_at: oldAt },
      { field: "checkpoint_c_confirmed", version_no: 1, content: true, reason: "Reselection", created_at: oldAt },
      { field: "checkpoint_c_confirmed_at", version_no: 1, content: oldAt, reason: "Reselection", created_at: oldAt },
      { field: "stage_10_structured", version_no: 1, content: { scores: [score("Earlier confirmed")] }, reason: "Reselection", created_at: oldAt },
    ];
    const db = makeDb({ [RUN]: versions });
    const run = await db.findRun(RUN);
    if (!run) throw new Error("Missing run fixture");
    Object.assign(run.row, { selected_smp: "Latest confirmed", selection_rationale: { f1: "Latest rationale" }, checkpoint_c_confirmed: true, checkpoint_c_confirmed_at: newAt,
      stage_10_output: "Saved scores", stage_10_structured: { scores: [score("Latest confirmed")] } });
    const earlier: any = await call(db, HUB, "stage10_selected", { client_ref: "hub-c1", run_id: RUN, version: 1 });
    const latest: any = await call(db, HUB, "stage10_selected", { client_ref: "hub-c1", run_id: RUN, version: 2 });
    expect(earlier.version).toBe(1);
    expect(earlier.content.stage10_selected).toMatchObject({ proposition_text: "Earlier confirmed", selection_timestamp: oldAt });
    expect(latest.version).toBe(2);
    expect(latest.content.stage10_selected).toMatchObject({ proposition_text: "Latest confirmed", selection_timestamp: newAt });
    expect(latest.content.confirmation).toMatchObject({ confirmed: true, discrepancy: null });
  });
});

describe("Phase 2 score outputs", () => {
  const db = makeDb();
  const g = (output_id: string, key: Key = HUB) => call(db, key, "get_output", { client_ref: "hub-c1", run_id: id(1), version: 1, output_id });
  it("not produced with a named reason when the stage text is missing", async () => {
    const r: any = await g("stage18");
    expect(r.content_status).toBe("not_produced");
    expect(r.content.reason).toContain("stage_18_output is empty");
  });
  it("second_brain and unauthorised keys are refused", async () => {
    await expect(g("stage20", SB)).rejects.toMatchObject({ code: "forbidden_scope" });
    await expect(g("stage17", ADM)).rejects.toBeInstanceOf(AccessError);
  });
  it("manifest lists them with status and field schema", async () => {
    const m: any = await call(db, HUB, "run_manifest", { client_ref: "hub-c1", run_id: id(1) });
    const o = m.content.outputs.filter((x: any) => /^stage(17|18|20)$/.test(x.output_id));
    expect(o.map((x: any) => [x.output_id, x.status])).toEqual([["stage17", "not_produced"], ["stage18", "not_produced"], ["stage20", "not_produced"]]);
    expect(o[0].field_schema).toBeDefined();
  });
});

describe('canonical links in access responses', () => {
  it('adds absolute links without removing existing metadata', async () => {
    const list: any = await call(makeDb(), HUB, 'list_runs', { client_ref: 'hub-c1' });
    expect(list.content.runs.every((r: any) => r.open_url.startsWith('https://brandgrenade.app/runs/'))).toBe(true);
    const manifest: any = await call(makeDb(), HUB, 'run_manifest', { client_ref: 'hub-c1', run_id: RUN });
    expect(manifest.open_url).toBe(manifest.content.open_url);
    expect(manifest.content.stage_urls['10']).toBe(`https://brandgrenade.app/runs/${RUN}?stage=10`);
    expect(manifest.content.outputs).toBeDefined();
  });
  it('does not expose another client run link', async () => {
    await expect(call(makeDb(), HUB, 'run_manifest', { client_ref: 'hub-c1', run_id: OTHER })).rejects.toMatchObject({ code: 'not_found' });
  });
});
