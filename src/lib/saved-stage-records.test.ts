import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { stripDocumentMetadata } from "./strip-document-metadata";
import { Stage13Schema, splitStructured, validateStructured } from "./structured-output";
import fixture from "./fixtures/jlr-saved-evidence.json";
import { recoverSavedStage, recoverStage12 } from "./saved-stage-records";
import { resolveStructuredRecord, saveStructuredStage } from "./structured-stage-save";
import { handleAccess, type Db, type LogEntry } from "./access/core";

describe("saved JLR evidence recovery", () => {
  it("Stage 10 recovers all six actual candidates, with unchanged saved scores", () => {
    const r = recoverSavedStage("10", fixture["10"]);
    expect(r?.smps_scored).toBe(6);
    const scores = r?.scores as { smp: string; fame: {score:number}; composite:number }[];
    expect(scores[1]).toMatchObject({ smp: "The jaguar doesn't share its name lightly.", fame:{score:8}, composite:70.5 });
  });
  it("Stage 11 preserves all eight written test outcomes for every candidate", () => {
    const r = recoverSavedStage("11", fixture["11"]);
    const blocks = r?.blocks as {tests:Record<string,{result:string}>}[];
    expect(blocks).toHaveLength(6);
    for(const b of blocks) expect(Object.keys(b.tests)).toHaveLength(8);
    expect(blocks[0].tests.T1.result).toBe("HOLDS");
    expect(blocks[0].tests.T4.result).toBe("WOBBLES");
    expect(blocks[0].tests.T7.result).toBe("CRACKS");
    expect(blocks[0].tests.T8.result).toBe("N/A");
    expect(r?.surviving_set).toHaveLength(4);
    expect(r?.exposed_count).toBe(2);
  });
  it("Stage 13 recovers the actual forcing path and saved credibility scores", () => {
    const r = recoverSavedStage("13",fixture["13"]);
    expect(r).toMatchObject({verdict:"CONFIRMED WITH ADJUSTMENTS — PROCEED",credibility:{behavioural_capacity:{score:4}},forcing_test:{verdict:"FORCING PROPOSITION"}});
    expect((r?.forcing_test as {path_or_reason:string}).path_or_reason).toContain("author and publish a range-wide ownership standard");
    expect(r?.commitments).toHaveLength(5);
  });
  it("Stage 12 preserves full paragraphs and exposes all four presentation cards", () => {
    const r = recoverStage12(fixture["12"]);
    const cards = r?.propositions as {number:number;smp:string;owns:string;scores:Record<string,number>}[];
    expect(cards).toHaveLength(4);
    expect(cards[2]).toMatchObject({number:3,smp:"The jaguar doesn't share its name lightly.",scores:{fame:8}});
    const savedParagraph = fixture["12"].split('**"The jaguar doesn\'t share its name lightly."**')[1].split("WHAT THIS PROPOSITION OWNS")[1].split("THE TRUTH IT IS BUILT ON")[0].replace(/^[─═=]{3,}\s*$/gm, "").trim();
    expect(cards[2].owns).toBe(savedParagraph);
  });
  it("unsupported or incomplete evidence never becomes invented structured data", () => {
    for(const n of ["10","11","13"] as const) expect(recoverSavedStage(n,"Incomplete document")).toBeNull();
    expect(recoverSavedStage("11",fixture["11"].replace("T7 — Interpretation Drift: CRACKS", "T7 — Interpretation Drift: UNKNOWN"))).toBeNull();
  });
  it("a malformed structured block recovers without a stage rerun; unrecoverable errors are explicit", () => {
    expect(resolveStructuredRecord("10","{}",fixture["10"],{expectedCount:4}).structured?.smps_scored).toBe(6);
    expect(resolveStructuredRecord("11",null,"missing").error).toContain("Platform structured-data error after retry");
  });
  it("atomic structured save retries once", async () => {
    let calls=0; let errors=0;
    expect(await saveStructuredStage(async()=>({error:++calls===1?{message:"transient"}:null}),async()=>{errors++;return {error:null}},"Stage 10")).toEqual({error:null});
    expect(calls).toBe(2);expect(errors).toBe(0);
  });
  it("exhausted save retries durably record the platform error", async () => {
    let calls=0;let recorded="";
    const result=await saveStructuredStage(async()=>{calls++;return {error:{message:"save failed"}}},async message=>{recorded=message;return {error:null}},"Stage 11");
    expect(calls).toBe(2);expect(recorded).toContain("Platform structured-data save error after retry");expect(result.error?.message).toBe(recorded);
  });
  for(const brief_type of ["campaign","deal"]) it(`${brief_type} full runs serve version-matched evidence through list_runs and get_output`,async()=>{
    const id="3470f1ad-b322-4230-8e3d-bf0072e95b7a";
    const row:Record<string,unknown>={id,created_at:"2026-10-20T10:49:01Z",status:"complete",run_mode:"full",brief_type,link_status:"linked",bg_client_id:"client",locked_at:"2026-10-26",stage_9_output:"saved",stage_9_structured:{propositions:[{id:"P1"}]}};
    for(const n of ["10","11","12","13"] as const) row[`stage_${n}_output`]=fixture[n];
    const db={resolveClient:async()=>"client",findRun:async()=>({id,table:"sessions",row}),versions:async()=>[],actorName:async()=>null,listLinkedRuns:async()=>[{id,table:"sessions",row}]} as unknown as Db;
    const call=(request:string,params:Record<string,unknown>)=>handleAccess(db,{id:"verified-test",scope:"hub_tools"},{request,params},{scope:null,key_id:null,client_ref:null,run_id:null,request:null,output_id:null} as LogEntry);
    const snapshot=JSON.stringify(row);
    const listed=await call("list_runs",{client_ref:"hub-client"});
    expect((listed.content as {runs:{run_id:string;version:number}[]}).runs[0]).toMatchObject({run_id:id,version:1});
    for(const output_id of ["stage09","stage10","stage11","stage13","stage12_propositions"]){
      const out=await call("get_output",{client_ref:"hub-client",run_id:id,version:1,output_id});expect(out.content_status).toBe("structured");
    }
    expect((await call("get_output",{client_ref:"hub-client",run_id:id,version:1,output_id:"stage10_current_position"})).content_status).toBe("not_produced");
    expect(JSON.stringify(row)).toBe(snapshot);
  });
  it("historical versions recover from their own text, never current records",async()=>{
    const id="3470f1ad-b322-4230-8e3d-bf0072e95b7a";
    const row={created_at:"2026-10-20",run_mode:"full",link_status:"linked",bg_client_id:"c",stage_10_output:fixture["10"].replace("Fame: 7/10","Fame: 9/10")};
    const db={resolveClient:async()=>"c",findRun:async()=>({id,table:"sessions",row}),versions:async()=>[{field:"stage_10_output",version_no:1,content:fixture["10"],reason:"retry",created_at:"2026-10-21"}],actorName:async()=>null} as unknown as Db;
    const out=await handleAccess(db,{id:"test",scope:"hub_tools"},{request:"get_output",params:{client_ref:"hub",run_id:id,version:1,output_id:"stage10"}},{scope:null,key_id:null,client_ref:null,run_id:null,request:null,output_id:null});
    expect((out.content as {record:{scores:{fame:{score:number}}[]}}).record.scores[0].fame.score).toBe(7);
  });
});

describe("Stage 13 structured record from the answer as Stage 13 writes it today (the three saved test runs)", () => {
  const read = (n: string) => readFileSync(new URL(`./fixtures/stage13-saved-${n}.txt`, import.meta.url), "utf8");
  const expected = { validate: { verdict: "CONFIRMED WITH ADJUSTMENTS — PROCEED", most: "historical_consistency", scores: [4,3,8,3,4,2], items: 10 }, headroom: { verdict: "HUMAN REVIEW REQUIRED", most: "historical_consistency", scores: [4,3,8,3,3,2], items: 9 }, turnaround: { verdict: "HUMAN REVIEW REQUIRED", most: "behavioural_capacity", scores: [4,3,8,2,3,4], items: 9 } } as const;
  const keys = ["product_truth_alignment","audience_permission","tonal_compatibility","behavioural_capacity","cultural_authority","historical_consistency"] as const;
  for (const [n, e] of Object.entries(expected)) {
    it(`${n}: every saved score, the verdict, the forcing result and all six sections are captured, raw and cleaned`, () => {
      for (const text of [read(n), stripDocumentMetadata(read(n))]) {
        const r = recoverSavedStage("13", text) as Record<string, any>;
        expect(Stage13Schema.safeParse(r).success).toBe(true);
        expect(r).toMatchObject({ verdict: e.verdict, most_vulnerable: e.most, forcing_test: { triggered: true, verdict: "FORCING PROPOSITION" }, section5: { mode: "OPERATIONAL_REQUIREMENTS" } });
        expect(keys.map(k => r.credibility[k].score)).toEqual([...e.scores]);
        expect(r.section5.items).toHaveLength(e.items);
        expect(r.adjustments).toHaveLength(5);
        expect(r.commitments).toHaveLength(5);
        for (const k of keys) expect(text).toContain(r.credibility[k].justification);
      }
    });
  }
  const block = (forcing: unknown) => JSON.stringify({ ...(recoverSavedStage("13", read("turnaround")) as object), recovery: undefined, forcing_test: forcing });
  it("the failures seen on the three runs now save: a forcing test with missing parts is completed from Section 2B of the same answer", () => {
    for (const forcing of [{ triggered: true }, { verdict: "FORCING PROPOSITION" }, { result: "FORCING PROPOSITION — conditional on a capital gate", path: "Verify the route first." }, { verdict: "FORCING PROPOSITION", reasoning: "Triggered by Behavioural Capacity 2." }, null]) {
      const v = resolveStructuredRecord("13", block(forcing), read("turnaround"));
      expect(v.error).toBeNull();
      expect(v.structured).toMatchObject({ verdict: "HUMAN REVIEW REQUIRED", forcing_test: { triggered: true, verdict: "FORCING PROPOSITION" } });
      expect(String((v.structured!["forcing_test"] as { path_or_reason: string }).path_or_reason).length).toBeGreaterThan(10);
      expect(v.structured!["recovery"]).toBeUndefined();
    }
  });
  it("a block that is missing or unusable falls back to the written answer; an unreadable answer stays an explicit error", () => {
    expect(resolveStructuredRecord("13", null, read("validate")).structured).toMatchObject({ verdict: "CONFIRMED WITH ADJUSTMENTS — PROCEED", recovery: "saved_text" });
    expect(resolveStructuredRecord("13", "not json", read("headroom")).structured).toMatchObject({ verdict: "HUMAN REVIEW REQUIRED" });
    expect(resolveStructuredRecord("13", "{}", "Incomplete document")).toMatchObject({ structured: null });
  });
  it("a baseline scored in the block is kept when the rest is read from the written answer", () => {
    const dim = { score: 6, justification: "Saved" };
    const cp = { credibility: Object.fromEntries(keys.map(k => [k, dim])), most_vulnerable: "cultural_authority" };
    const v = resolveStructuredRecord("13", JSON.stringify({ verdict: "broken", current_position: cp }), read("validate"), { current: { kind: "client", line: "Existing line", source: null, date: null } });
    expect(v.structured).toMatchObject({ recovery: "saved_text", current_position: { status: "scored", line: "Existing line", most_vulnerable: "cultural_authority" } });
  });
  it("nothing is invented: a changed score line or a missing verdict returns no record", () => {
    expect(recoverSavedStage("13", read("validate").replace("**Tonal Compatibility: 8/10**", "**Tonal Compatibility: high**"))).toBeNull();
    expect(recoverSavedStage("13", read("turnaround").replace("**HUMAN REVIEW REQUIRED**", "**TO BE DECIDED**"))).toBeNull();
  });
});

describe("Stage 13 answers returned live on 11 Dec, data block included (rerun of the three saved test runs, not saved to them)", () => {
  const keys = ["product_truth_alignment","audience_permission","tonal_compatibility","behavioural_capacity","cultural_authority","historical_consistency"] as const;
  for (const n of ["validate", "headroom", "turnaround"]) {
    it(`${n}: the block as returned fails the old check; it now saves from the data block and agrees with the written answer`, () => {
      const { text, block } = splitStructured(readFileSync(new URL(`./fixtures/stage13-rerun-${n}.txt`, import.meta.url), "utf8"));
      expect(validateStructured("13", block).error).toContain("forcing_test");
      const v = resolveStructuredRecord("13", block, text);
      expect(v.error).toBeNull();
      const r = v.structured as Record<string, any>, w = recoverSavedStage("13", text) as Record<string, any>;
      expect(r["recovery"]).toBeUndefined();
      expect(Stage13Schema.safeParse(r).success).toBe(true);
      expect(w).not.toBeNull();
      expect(keys.map(k => r.credibility[k].score)).toEqual(keys.map(k => w.credibility[k].score));
      expect([r.verdict, r.most_vulnerable, r.forcing_test.verdict, r.section5.mode]).toEqual([w.verdict, w.most_vulnerable, w.forcing_test.verdict, w.section5.mode]);
      expect(text).not.toContain("STRUCTURED_JSON");
    });
  }
});

