import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { LIVENESS_BEAT_MS, startLivenessBeat } from "./stage-liveness.server";

/** The reclaimer's own threshold, read from its source so the two cannot drift apart. */
const STREAM_STALE_MS = (() => {
  const src = readFileSync("src/lib/session-heartbeat.functions.ts", "utf8");
  const m = /export const STREAM_STALE_MS = (\d+) \* 60 \* 1000;/.exec(src);
  if (!m) throw new Error("STREAM_STALE_MS not found");
  return Number(m[1]) * 60 * 1000;
})();

describe("server heartbeat while the model is thinking", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-16T01:36:57Z") }));
  afterEach(() => vi.useRealTimers());

  it("a Stage 9 call that is silent for 9 minutes is never idle long enough to be reclaimed", async () => {
    const beats: number[] = [];
    const stop = startLivenessBeat("marlowe-silent-9min", {
      write: async (_id, at) => { beats.push(Date.parse(at)); },
    });
    const startedAt = Date.now();
    await vi.advanceTimersByTimeAsync(9 * 60_000); // 494s was the real silent call
    stop();
    const stamps = [startedAt, ...beats, Date.now()];
    const longestGap = Math.max(...stamps.slice(1).map((t, i) => t - (stamps[i] ?? t)));
    expect(beats.length).toBeGreaterThanOrEqual(17);
    expect(longestGap).toBeLessThanOrEqual(LIVENESS_BEAT_MS);
    expect(longestGap).toBeLessThan(STREAM_STALE_MS);
  });

  it("stops with the call, so a lost worker still goes quiet and is reclaimed", async () => {
    const beats: string[] = [];
    const stop = startLivenessBeat("marlowe-stops", { write: async (_id, at) => { beats.push(at); } });
    await vi.advanceTimersByTimeAsync(60_000);
    stop();
    const count = beats.length;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(beats.length).toBe(count);
  });

  it("parallel calls for one run share one heartbeat per interval", async () => {
    const beats: string[] = [];
    const write = async (_id: string, at: string) => { beats.push(at); };
    const stops = [1, 2, 3].map(() => startLivenessBeat("marlowe-parallel", { write }));
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    stops.forEach((s) => s());
    expect(beats.length).toBeGreaterThanOrEqual(8);
    expect(beats.length).toBeLessThanOrEqual(10);
  });

  it("a failed heartbeat write never breaks the call, and no session means no heartbeat", async () => {
    const stop = startLivenessBeat("marlowe-write-fails", { write: async () => { throw new Error("db down"); } });
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    stop();
    expect(() => startLivenessBeat(undefined)()).not.toThrow();
  });
});

describe("wiring", () => {
  const claude = readFileSync("src/lib/claude.server.ts", "utf8");
  const stage9 = readFileSync("src/lib/stage9.functions.ts", "utf8");
  const pipeline = readFileSync("src/routes/pipeline.tsx", "utf8");

  it("every streamed model call starts the heartbeat and stops it when the call ends", () => {
    expect(claude).toContain("const __stopLivenessBeat = startLivenessBeat(args.sessionId);");
    expect(claude).toMatch(/finally \{\s*__stopLivenessBeat\(\);/);
  });
  it("Stage 9 keeps the browser connection open through all three of its silent steps", () => {
    expect(stage9.match(/yield\* awaitWithDeltaKeepAlive\(/g)?.length).toBe(3);
    expect(stage9).not.toMatch(/=\s*await (generateWithBannedWordGate|collectClaudeText|runStage9LocBatches)\(/);
  });
  it("Stage 9 keep-alives never blank the screen", () => {
    expect(pipeline).toContain("(text) => { if (text) setStage9Output(text); }");
  });
  it("an older Stage 9 attempt checks it still owns the stage before saving", () => {
    const check = stage9.indexOf("if (await supersededByNewerAttempt()) {");
    const save = stage9.indexOf("stage_9_output: output,");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(save);
  });
});
