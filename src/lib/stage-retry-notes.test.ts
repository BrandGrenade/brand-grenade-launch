import { describe, expect, it } from "vitest";
import { appliedKey, attemptSuperseded, consumeAmendment, nextAmendments, type AmendmentMap } from "./stage-retry-notes";

const note = { feedback: "Marlowe Motor Company: drop the heritage line; test the service promise.", previousOutput: "earlier Stage 9 text", ts: "2026-12-16T01:36:50Z" };

describe("a Stage 9 retry after a stall runs with the current amendment note", () => {
  it("note not yet used (worker lost before the call finished): the retry keeps it", () => {
    const next = nextAmendments({ map: { "9": note }, stageId: "9", newNote: null, unfinished: true });
    expect(next["9"]).toEqual(note);
  });
  it("note used by the call, then the stage stalled before saving: the retry runs with it again", () => {
    const afterCall = consumeAmendment({ "9": note }, "9");
    expect(afterCall["9"]).toBeUndefined();
    expect(afterCall[appliedKey("9")]).toEqual(note);
    const next = nextAmendments({ map: afterCall, stageId: "9", newNote: null, unfinished: true });
    expect(next["9"]).toEqual(note);
    expect(next[appliedKey("9")]).toBeUndefined();
  });
  it("a new note always replaces the old one", () => {
    const fresh = { feedback: "Marlowe: keep only the service promise.", previousOutput: null, ts: "2026-12-16T02:30:00Z" };
    const next = nextAmendments({ map: consumeAmendment({ "9": note }, "9"), stageId: "9", newNote: fresh, unfinished: true });
    expect(next["9"]).toEqual(fresh);
    expect(next[appliedKey("9")]).toBeUndefined();
  });
  it("a finished Stage 9 retried with no note runs clean, as before", () => {
    const next = nextAmendments({ map: { "9": note, [appliedKey("9")]: note }, stageId: "9", newNote: null, unfinished: false });
    expect(next["9"]).toBeUndefined();
    expect(next[appliedKey("9")]).toBeUndefined();
  });
  it("no note at all stays no note", () => {
    expect(nextAmendments({ map: {}, stageId: "9", newNote: null, unfinished: true })).toEqual({});
  });
});

describe("other stages are unchanged", () => {
  const map: AmendmentMap = { "8": note, "10": note };
  it("a retry with no new note clears that stage's note, even when unfinished", () => {
    const next = nextAmendments({ map, stageId: "10", newNote: null, unfinished: true });
    expect(next).toEqual({ "8": note });
  });
  it("a consumed note is deleted with no copy kept", () => {
    expect(consumeAmendment(map, "8")).toEqual({ "10": note });
  });
});

describe("an older attempt never saves over a newer one", () => {
  const mine = "2026-12-16T01:36:57.000Z";
  it("same start stamp (any timestamp format): still the owner", () => {
    expect(attemptSuperseded(mine, "2026-12-16 01:36:57+00")).toBe(false);
    expect(attemptSuperseded(mine, mine)).toBe(false);
  });
  it("retry cleared the stamp, or a newer attempt wrote its own: superseded", () => {
    expect(attemptSuperseded(mine, null)).toBe(true);
    expect(attemptSuperseded(mine, "2026-12-16T01:50:00.000Z")).toBe(true);
  });
});
