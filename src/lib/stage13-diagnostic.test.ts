import { beforeEach, describe, expect, it, vi } from "vitest";
import { diagnosticFixture } from "./diagnostic-valuation.fixture";

const state = vi.hoisted(() => ({ session: {} as Record<string, unknown>, updates: [] as Record<string, unknown>[], calls: [] as Record<string, unknown>[], filters: [] as unknown[][], busy: false, response: "" }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: () => ({
    select: () => ({ eq: () => ({ single: async () => ({ data: state.session, error: null }) }) }),
    update: (payload: Record<string, unknown>) => {
      state.updates.push(payload);
      const query = {
        eq: (...args: unknown[]) => { state.filters.push(["eq", ...args]); return query; },
        filter: (...args: unknown[]) => { state.filters.push(["filter", ...args]); return query; },
        not: (...args: unknown[]) => { state.filters.push(["not", ...args]); return query; },
        is: (...args: unknown[]) => { state.filters.push(["is", ...args]); return query; },
        select: () => query,
        single: async () => ({ data: { id: "run" }, error: state.busy ? { message: "no claim" } : null }),
      };
      return query;
    },
  }),
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("./auth-helpers.server", () => ({ assertSessionAccess: vi.fn() }));
vi.mock("./pipeline-integrity", () => ({ assertUpstreamStageOutput: vi.fn() }));
vi.mock("./checkpoint-gate", () => ({ requireConfirmedSelection: vi.fn() }));
const gate = vi.hoisted(() => ({ note: null as string | null, error: null as string | null }));
vi.mock("./incumbent/stage-gate.server", () => ({ requireVerdictDecisionBeforeStage13: vi.fn(async () => { if (gate.error) throw new Error(gate.error); return gate.note; }) }));
vi.mock("./claude.server", () => ({ streamClaude: async function* (args: Record<string, unknown>) { state.calls.push(args); yield state.response; } }));
vi.mock("./output-banned-word-gate", () => ({ findBannedWordHits: () => [], generateWithBannedWordGate: async (args: { generate: (attempt: number) => Promise<string> }) => ({ output: await args.generate(1) }) }));
import { runStage13 } from "./stage13.functions";
import { jlrRationale, jlrSelection } from "./selection-rationale.fixture";

// Exercise the actual handler, replacing only external persistence/model/auth boundaries.
const invoke = async () => {
  const handler = runStage13 as unknown as (args: { data: { sessionId: string }; context: { userId: string } }) => AsyncGenerator<unknown>;
  for await (const event of handler({ data: { sessionId: "00000000-0000-4000-8000-000000000001" }, context: { userId: "signed-in-user" } })) void event;
};
beforeEach(() => {
  gate.note = null; gate.error = null;
  const fixture = diagnosticFixture();
  state.session = { ...fixture, brief_type: "deal", run_mode: "diagnostic", stage_13_output: null, brand_intelligence: { truth: "Evidence" }, current_proposition: "Existing position", current_proposition_source: "Client brief", current_proposition_date: "2026-10-17" };
  state.response = `Existing Stage 13 written answer\n<<<STRUCTURED_JSON\n${JSON.stringify(fixture.stage_13_structured)}\n>>>`;
  state.updates = []; state.calls = []; state.filters = []; state.busy = false;
});
describe("B1 Stage 13 completion", () => {
  it("refuses a concurrent Stage 13 call before making any model call", async () => {
    state.busy = true;
    await expect(invoke()).rejects.toThrow("already running");
    expect(state.calls).toHaveLength(0);
  });
  it("fences claim and completion against the confirmed selection timestamp", async () => {
    state.session['checkpoint_c_confirmed_at'] = "2026-11-26T01:00:00Z";
    await invoke();
    expect(state.filters.filter(f => f[0] === 'filter' && f[1] === 'checkpoint_c_confirmed_at')).toEqual([
      ['filter', 'checkpoint_c_confirmed_at', 'eq', '2026-11-26T01:00:00Z'],
      ['filter', 'checkpoint_c_confirmed_at', 'eq', '2026-11-26T01:00:00Z'],
    ]);
    expect(state.updates[0]).toMatchObject({ stage_status: "running:13" });
  });
  it("receives the chosen JLR proposition, every rationale answer and the human guard-rail", async () => {
    state.session.selected_smp = jlrSelection;
    state.session.selection_rationale = jlrRationale;
    await invoke();
    expect(state.calls[0].userMessage).toContain(jlrSelection);
    for (const answer of Object.values(jlrRationale)) expect(state.calls[0].userMessage).toContain(answer);
  });
  it("persists diagnostic valuation atomically with Stage 13 before the lock, without continuing", async () => {
    await invoke();
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0].stageNumber).toBe("13");
    expect(state.updates).toHaveLength(2);
    expect(state.updates[1]).toMatchObject({ stage_13_output: "Existing Stage 13 written answer", stage_status: "complete:13" });
    expect(state.updates[1].stage_16_valuation_output).toContain("Diagnostic: current brand position");
    expect(state.updates[1].stage_13_structured).toHaveProperty("current_position.status", "scored");
    expect(Object.keys(state.updates[1]).some((k) => /stage_(13b|14|15|17)/.test(k))).toBe(false);
  });
  it.each(["diagnostic", "full"])("Deal %s scores credibility baseline in the same call", async (mode) => {
    state.session.run_mode = mode;
    await invoke();
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0].userMessage).toContain('CURRENT proposition "Existing position"');
    expect(state.updates[1].stage_13_structured).toHaveProperty("current_position.excluded_from_selection", true);
    if (mode === "full") expect(state.updates[1]).not.toHaveProperty("stage_16_valuation_output");
  });
  it("Campaign does not receive a Stage 13 baseline", async () => {
    state.session.brief_type = "campaign";
    await invoke();
    expect(state.calls[0].userMessage).not.toContain("CURRENT POSITION");
    expect(state.updates[1].stage_13_structured).not.toHaveProperty("current_position");
  });
  it("a run testing an existing strategy refuses Stage 13 before the verdict decision, without a model call", async () => {
    gate.error = "INCUMBENT_VERDICT_DECISION_REQUIRED: record the verdict decision before Stage 13.";
    await expect(invoke()).rejects.toThrow("INCUMBENT_VERDICT_DECISION_REQUIRED");
    expect(state.calls).toHaveLength(0);
    expect(state.updates).toHaveLength(0);
  });
  it("Stage 13 is told the proposition came from the verdict decision, not the blind selection rationale", async () => {
    gate.note = "PROPOSITION SET BY THE RECORDED VERDICT DECISION\nAssess exactly this wording";
    await invoke();
    expect(String(state.calls[0]?.["userMessage"])).toContain("PROPOSITION SET BY THE RECORDED VERDICT DECISION");
  });
});