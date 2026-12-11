// Existing strategy as a contender: read it word for word from the client's document, confirm it,
// record public in-market evidence, reveal after the blind selection, record the verdict decision
// (which sets the proposition for Stage 13), download the report, and continue to creative (Admin).
// Every figure shown here is recomputed on the server from saved records; this screen decides nothing itself.
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { continueIncumbentToCreative, extractIncumbentDocument, getIncumbentState, queueIncumbentAssessmentFn, rateIncumbentExecution } from "@/lib/incumbent.functions";
import { extractFileText, ACCEPT_ATTR } from "@/lib/intelligence/file-extract";
import { parsePackItems, parsePackSearchRecord, withChannels, gapsToSearchLog, ITEM_LABELS, PACK_ITEM_COLUMNS, type PackRow, type PackGap } from "@/lib/incumbent/pack-import";
import { ELEMENT_LABEL, EXTRACTION_ELEMENTS, isWordForWord, referenceFor, type Extraction, type ExtractionElement } from "@/lib/incumbent/extraction";
import { BRAND_FIT_REVIEW_RESULTS, ENACTMENT_VALUES, HELD_VERDICT, INCUMBENT_LEVELS, REQUIRED_CHANNELS, SEARCH_PERIOD_MONTHS, VERDICTS, governingVerdict, handover, type Verdict } from "@/lib/incumbent/rules";
import type { IncumbentState } from "@/lib/incumbent/assemble";

type Run = { eligible: boolean; current_proposition: string | null; scoring_started: boolean; selection_confirmed: boolean; locked: boolean; stage13_done: boolean; selected_smp: string | null; validate: boolean };
type Loaded = { run: Run; state: (IncumbentState & { version: number }) | null; is_admin: boolean };
type Act = (label: string, fn: () => Promise<void>) => Promise<void>;
const POSITIONS = ["Viable everywhere", "Viable with market exceptions", "Not viable", "Not determined"] as const;
const BRAND_FIT_RESULTS = Object.keys(BRAND_FIT_REVIEW_RESULTS);
const field = "h-9 rounded-md border border-border bg-transparent px-2 text-body-sm";
const today = () => new Date().toISOString().slice(0, 10);
const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "Something went wrong.");

export type IncumbentGate = { present: boolean; decided: boolean };
export function IncumbentPanel({ sessionId, onCard, onContinued, onGate, onDecided, refreshKey }: { sessionId: string; onCard?: (card: IncumbentState["card"] | null, pending: boolean) => void; onContinued?: () => void; onGate?: (gate: IncumbentGate) => void; onDecided?: () => void; refreshKey?: string }) {
  const load = useServerFn(getIncumbentState), rate = useServerFn(rateIncumbentExecution);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const d = JSON.parse((await load({ data: { sessionId } })).json) as Loaded; setData(d); setError(null);
      // The card joins the Stage 12 options only once it carries its own saved scores, so nothing marks it out.
      const ready = d.state?.assessment?.status === "complete";
      onCard?.(d.state && ready ? d.state.card : null, !!d.state && !ready);
      if (d.state?.creative_continuation) onContinued?.();
      // Stage 13 waits for a recorded verdict decision that names the proposition going forward.
      const going = (d.state?.decision as { proceeding?: { blocked?: boolean } } | null)?.proceeding;
      onGate?.({ present: !!d.state, decided: !!going && !going.blocked });
    } catch (e) { setError(message(e)); onCard?.(null, false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  useEffect(() => { void refresh(); }, [refresh, refreshKey]);
  // While the assessment is running, look again every 20 seconds.
  const assessing = !!data?.state && ["queued", "running"].includes(data.state.assessment?.status ?? "");
  useEffect(() => { if (!assessing) return; const t = setInterval(() => void refresh(), 20000); return () => clearInterval(t); }, [assessing, refresh]);
  const act: Act = async (label, fn) => { setBusy(label); try { await fn(); await refresh(); } catch (e) { toast.error(message(e)); } finally { setBusy(null); } };

  if (error) return <div className="border-b border-border px-6 py-3 sm:px-12"><p className="text-body-sm text-text-secondary">The existing-strategy records could not be loaded. {error}</p><Button variant="outline" size="sm" className="mt-2" onClick={() => void refresh()}>Try again</Button></div>;
  if (!data?.run.eligible) return null;
  const { run, state, is_admin } = data;
  const status = !state ? "not yet confirmed" : state.creative_continuation ? "continued to creative" : state.decision ? "verdict decided" : state.reveal ? "revealed, awaiting verdict decision" : state.assessment?.status === "complete" ? "confirmed and assessed" : "confirmed, assessment not complete";
  return (
    <div className="border-b border-border px-6 py-3 sm:px-12">
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen((o) => !o)}>
        <span className="text-body-sm font-semibold">Existing strategy under test: {status}</span>
        <span className="text-body-sm text-text-secondary">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (state
        ? <Confirmed sessionId={sessionId} run={run} state={state} isAdmin={is_admin} busy={busy} act={act} onDecided={onDecided} rate={(market) => rate({ data: { sessionId, market } }).then(() => undefined)} />
        : <Confirm sessionId={sessionId} run={run} busy={busy} act={act} />)}
    </div>
  );
}

type Draft = Record<ExtractionElement, { text: string; reference: string; extracted: string }>;
const emptyDraft = (): Draft => ({ proposition: { text: "", reference: "", extracted: "" }, territory: { text: "", reference: "", extracted: "" }, positioning_statement: { text: "", reference: "", extracted: "" } });

function Confirm({ sessionId, run, busy, act }: { sessionId: string; run: Run; busy: string | null; act: Act }) {
  const extract = useServerFn(extractIncumbentDocument), queue = useServerFn(queueIncumbentAssessmentFn);
  const [title, setTitle] = useState(""), [owner, setOwner] = useState(""), [date, setDate] = useState("");
  const [file, setFile] = useState<{ name: string; hash: string; text: string } | null>(null);
  const [docId, setDocId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null), [flags, setFlags] = useState<string[]>([]);
  const [level, setLevel] = useState(""), [scope, setScope] = useState<"global" | "markets">("global"), [markets, setMarkets] = useState("");
  const [enactment, setEnactment] = useState<Record<string, string>>({});
  if (run.scoring_started || run.locked) return <p className="mt-3 text-body-sm text-text-secondary">An existing strategy must be confirmed before scoring starts. Scoring has already started on this run, so it cannot be added here.</p>;
  const marketList = scope === "global" ? ["Global"] : [...new Set(markets.split(",").map((m) => m.trim()).filter(Boolean))];
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await extractFileText(f);
      const digest = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
      setFile({ name: f.name, text, hash: `sha256:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")}` });
      setDocId(null); setDraft(null); setFlags([]);
    } catch (e) { toast.error(`The file could not be read. ${message(e)}`); }
  };
  const read = () => act("read", async () => {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id; if (!uid || !file) throw new Error("Sign in to continue.");
    let id = docId;
    if (!id) {
      const doc = await supabase.from("incumbent_documents").insert({ user_id: uid, title: title.trim(), owner: owner.trim(), document_date: date || null, file_name: file.name, file_hash: file.hash, extracted_text: file.text }).select("id").single();
      if (doc.error) throw doc.error;
      id = doc.data.id; setDocId(id);
    }
    const x = JSON.parse((await extract({ data: { documentId: id } })).json) as Extraction;
    const d = emptyDraft();
    for (const k of EXTRACTION_ELEMENTS) { const e = x.elements[k]; if (e) d[k] = { text: e.text, reference: e.reference, extracted: e.text }; }
    setDraft(d); setFlags(x.flags);
  });
  const edit = (k: ExtractionElement, text: string) => setDraft((p) => (p ? { ...p, [k]: { ...p[k], text, reference: file && text.trim() && isWordForWord(text, file.text) ? referenceFor(file.text, text, file.name) : "" } } : p));
  const ok = (k: ExtractionElement) => !draft?.[k].text.trim() || (!!file && isWordForWord(draft[k].text, file.text));
  const statement = draft?.proposition.text.trim() ?? "";
  // A Validate run's statement under test is fixed when the run starts; Headroom and Turnaround take the confirmed statement as their current proposition.
  const fixedMismatch = run.validate && !!statement && (run.current_proposition ?? "").trim() !== statement;
  const ready = !!file && !!docId && !!draft && !!statement && !fixedMismatch && EXTRACTION_ELEMENTS.every(ok) && level && marketList.length > 0;
  const confirm = () => act("confirm", async () => {
    if (!docId || !draft) throw new Error("Read the document first.");
    const structured = Object.fromEntries(EXTRACTION_ELEMENTS.map((k) => [k, draft[k].text.trim() || null]));
    const references = EXTRACTION_ELEMENTS.filter((k) => draft[k].text.trim()).map((k) => ({ element: k, reference: draft[k].reference, corrected_from_source: draft[k].text.trim() !== draft[k].extracted.trim() }));
    const rec = await supabase.rpc("bg_incumbent_confirm", { p_document_id: docId, p_statement: statement, p_structured: structured, p_level: level, p_scope: scope === "global" ? { kind: "global" } : { kind: "markets", markets: marketList }, p_enactment: marketList.map((m) => ({ market: m, enactment: enactment[m] ?? "Unknown" })), p_references: references, p_corrected: references.some((r) => r.corrected_from_source) });
    if (rec.error) throw rec.error;
    const bound = await supabase.rpc("bg_incumbent_bind", { p_record_id: rec.data as string, p_session_id: sessionId });
    if (bound.error) throw bound.error;
    toast.success("Confirmed as written. Your name and the time are recorded, and the statement is this run's current proposition.");
    try { await queue({ data: { sessionId } }); } catch (e) { toast.error(`Confirmed, but its assessment could not be started. ${message(e)}`); }
  });
  return (
    <div className="mt-3 space-y-3 text-body-sm">
      <p className="text-text-secondary">Upload the client's strategy document. The proposition, territory and positioning statement are read from it word for word, with where each was found. Nothing is reworded or filled in. The document itself is deleted when the run locks.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <Input placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input placeholder="Document owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
        <Input type="date" aria-label="Document date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <input type="file" aria-label="Strategy document" accept={ACCEPT_ATTR} onChange={(e) => void onFile(e.target.files?.[0])} />
      <div><Button variant="outline" size="sm" disabled={!file || !title.trim() || !owner.trim() || busy !== null} onClick={() => void read()}>{busy === "read" ? "Reading the document…" : draft ? "Read the document again" : "Read the document"}</Button></div>
      {draft && (
        <div className="space-y-3 rounded-md border border-border p-3">
          <p className="font-semibold">As written in the document</p>
          {EXTRACTION_ELEMENTS.map((k) => (
            <div key={k}>
              <label className="block" htmlFor={`inc-${k}`}>{ELEMENT_LABEL[k]}{k === "proposition" ? " (this is the statement that will be tested)" : ""}</label>
              <Textarea id={`inc-${k}`} className="mt-1" rows={2} value={draft[k].text} placeholder="Not stated in the document. Leave empty, or copy it from the source." onChange={(e) => edit(k, e.target.value)} />
              <p className={ok(k) ? "text-text-secondary" : "text-destructive"}>{!draft[k].text.trim() ? "Gap: left empty." : ok(k) ? `Word for word from the document, ${draft[k].reference}.${draft[k].text.trim() !== draft[k].extracted.trim() ? " Corrected from the source by you." : ""}` : "This wording does not appear in the document word for word."}</p>
            </div>
          ))}
          {flags.length > 0 && <div><p className="font-semibold">Flagged, not filled in</p><ul className="list-disc pl-5 text-text-secondary">{flags.map((f) => <li key={f}>{f}</li>)}</ul></div>}
          {fixedMismatch && <p className="text-destructive">This Validate run was started to test “{run.current_proposition}”, and that statement is fixed once a run starts. The proposition above is different wording, so it cannot be confirmed here. To test it, start a new Validate run with the wording as written in the document.</p>}
          {!run.validate && run.current_proposition && statement && run.current_proposition.trim() !== statement && <p className="text-text-secondary">This run's current proposition is “{run.current_proposition}”. On confirmation the statement above replaces it.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select className={field} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Level"><option value="">Level…</option>{INCUMBENT_LEVELS.map((l) => <option key={l}>{l}</option>)}<option disabled>Campaign line (cannot be tested)</option><option disabled>Tagline (cannot be tested)</option></select>
        <select className={field} value={scope} onChange={(e) => setScope(e.target.value as "global" | "markets")} aria-label="Scope"><option value="global">Global</option><option value="markets">Named markets</option></select>
        {scope === "markets" && <Input className="max-w-xs" placeholder="Markets, separated by commas" value={markets} onChange={(e) => setMarkets(e.target.value)} />}
      </div>
      {marketList.map((m) => (
        <label key={m} className="flex items-center gap-2">How far is it used in {m}, according to the client?
          <select className={field} value={enactment[m] ?? "Unknown"} onChange={(e) => setEnactment((p) => ({ ...p, [m]: e.target.value }))}>{ENACTMENT_VALUES.map((v) => <option key={v}>{v}</option>)}</select>
        </label>
      ))}
      <Button disabled={!ready || busy !== null} onClick={() => void confirm()}>{busy === "confirm" ? "Confirming…" : "This is the strategy as written"}</Button>
    </div>
  );
}

function Confirmed({ sessionId, run, state, isAdmin, busy, act, rate, onDecided }: { onDecided?: (() => void) | undefined; sessionId: string; run: Run; state: NonNullable<Loaded["state"]>; isAdmin: boolean; busy: string | null; act: Act; rate: (market: string) => Promise<void> }) {
  const queue = useServerFn(queueIncumbentAssessmentFn);
  const r = state.record;
  const recordId = async () => { const { data, error } = await supabase.from("incumbent_records").select("id").eq("session_id", sessionId).single(); if (error) throw error; return data.id; };
  const [packText, setPackText] = useState(""), [section, setSection] = useState(""), [packRows, setPackRows] = useState<PackRow[] | null>(null), [channels, setChannels] = useState<Record<string, string>>({});
  const [packSearch, setPackSearch] = useState(""), [packErrors, setPackErrors] = useState<string[]>([]), [packGaps, setPackGaps] = useState<PackGap[]>([]);
  const blankItem = { ref: "", market: state.markets[0] ?? "", channel: "website", published_on: "", url: "", retrieved_on: today(), element: "", stance: "supports", claim: "", label: "not_checked" };
  const [item, setItem] = useState(blankItem);
  const blankSearch = { market: state.markets[0] ?? "", channel: "website", searched_on: today(), query: "", items_found: "0", completed: "yes" };
  const [search, setSearch] = useState(blankSearch);
  const [reading, setReading] = useState<Record<string, { element: string; stance: string }>>({});
  const readPack = () => { const res = parsePackItems(packText, section.trim() ? { section: section.trim() } : {}); if (res.ok) { setPackRows(res.rows); setPackGaps(res.gaps); setPackErrors([]); } else { setPackRows(null); setPackGaps([]); setPackErrors(res.errors); } };
  const importPack = () => act("import", async () => {
    const items = packRows ? withChannels(packRows, channels) : null, log = packSearch.trim() ? parsePackSearchRecord(packSearch) : null, gaps = packRows ? gapsToSearchLog(packGaps, channels) : null;
    const errors = [...(items && !items.ok ? items.errors : []), ...(gaps && !gaps.ok ? gaps.errors : []), ...(log && !log.ok ? log.errors : [])];
    setPackErrors(errors);
    if (errors.length) throw new Error("Nothing was imported. Fix the rows listed and import again.");
    const id = await recordId();
    if (items?.ok && items.rows.length) { const { error } = await supabase.from("incumbent_market_items").insert(items.rows.map((x) => ({ ...x, record_id: id }))); if (error) throw error; }
    const logRows = [...(log?.ok ? log.rows : []), ...(gaps?.ok ? gaps.rows : [])];
    if (logRows.length) { const { error } = await supabase.from("incumbent_search_log").insert(logRows.map((x) => ({ ...x, record_id: id }))); if (error) throw error; }
    setPackText(""); setPackRows(null); setPackGaps([]); setChannels({}); setPackSearch(""); toast.success("Research pack imported.");
  });
  const addItem = () => act("item", async () => { const { error } = await supabase.from("incumbent_market_items").insert({ ...item, record_id: await recordId() }); if (error) throw error; setItem(blankItem); });
  const addSearch = () => act("search", async () => { const { error } = await supabase.from("incumbent_search_log").insert({ market: search.market, channel: search.channel, searched_on: search.searched_on, query: search.query, items_found: Number(search.items_found), completed: search.completed === "yes", period_months: SEARCH_PERIOD_MONTHS, record_id: await recordId() }); if (error) throw error; setSearch(blankSearch); });
  const setReadingFor = (ref: string) => act(`reading:${ref}`, async () => { const x = reading[ref]; if (!x?.element.trim()) throw new Error("Say which element of the strategy the item relates to."); const { error } = await supabase.from("incumbent_item_stances").insert({ record_id: await recordId(), item_ref: ref, element: x.element.trim(), stance: x.stance || "supports", set_by: "reviewer" }); if (error) throw error; });
  const a = state.assessment;

  return (
    <div className="mt-3 space-y-5 text-body-sm">
      <section>
        <blockquote className="border-l-2 border-border pl-3">{r.statement}</blockquote>
        <p className="mt-2 text-text-secondary">{r.level}. Scope: {state.markets.join(", ")}. Source: {r.citation.title}, {r.citation.owner}{r.citation.date ? `, ${r.citation.date}` : ""}. Confirmed as written by {r.confirmed_by} on {r.confirmed_at.slice(0, 10)}.</p>
        {(state.references as { element: ExtractionElement; reference: string; corrected_from_source?: boolean }[]).length > 0 && <p className="text-text-secondary">Found in the document: {(state.references as { element: ExtractionElement; reference: string; corrected_from_source?: boolean }[]).map((x) => `${ELEMENT_LABEL[x.element] ?? x.element}, ${x.reference}${x.corrected_from_source ? " (corrected from the source)" : ""}`).join("; ")}.</p>}
        {r.structured.territory && <p className="mt-1">Territory, as written: “{r.structured.territory}”</p>}
        {r.structured.positioning_statement && <p className="mt-1">Positioning statement, as written: “{r.structured.positioning_statement}”</p>}
      </section>

      <section>
        <p className="font-semibold">Assessment of the existing strategy</p>
        {a?.status === "complete" ? <p className="text-text-secondary">Saved: strength, pressure tests and brand fit, on the same measures as every other option. Its scores are shown only after the reveal.</p>
          : a && ["queued", "running"].includes(a.status) ? <p className="text-text-secondary">In progress. This takes several minutes; the Stage 12 options wait for it so that every card carries scores.</p>
          : <div><p className={a ? "text-destructive" : "text-text-secondary"}>{a ? `The assessment stopped: ${a.error ?? a.status}. This is a platform error, not a judgement on the strategy.` : "Not started."}</p>{!run.locked && <Button variant="outline" size="sm" className="mt-2" disabled={busy !== null} onClick={() => void act("assess", async () => { await queue({ data: { sessionId } }); })}>{busy === "assess" ? "Starting…" : a ? "Try the assessment again" : "Assess the existing strategy"}</Button>}</div>}
      </section>

      <section className="space-y-3">
        <p className="font-semibold">Public in-market evidence</p>
        {state.executions.map((e) => (
          <div key={e.market} className="rounded-md border border-border p-3">
            <p><strong>{e.market}</strong>: {e.spread.items} items across {e.spread.channels} channels{e.outside_window ? ` (${e.outside_window} older, outside the 24-month period, kept but not counted)` : ""}. Search {e.search_complete ? "complete" : "not complete"} ({e.search_log_summary.filter((s) => s.completed).length} of {REQUIRED_CHANNELS.length} channels).{run.selection_confirmed && state.reveal ? ` Rating: ${e.rating}. ${e.basis}` : ""}</p>
            <Button variant="outline" size="sm" className="mt-2" disabled={busy !== null} onClick={() => void act(`rate:${e.market}`, () => rate(e.market))}>{busy === `rate:${e.market}` ? "Assessing…" : "Assess consistency of these items"}</Button>
          </div>
        ))}
        {state.items.length > 0 && (
          <details>
            <summary className="cursor-pointer">Items and how each relates to the strategy ({state.items.filter((i) => i.stance === "not_assessed").length} not yet read)</summary>
            <ul className="mt-2 space-y-2">
              {state.items.map((i) => (
                <li key={i.id} className="rounded-md border border-border p-2">
                  <p><strong>{i.id}</strong> · {i.market} · {i.channel} · {i.published_on.slice(0, 10)} · {i.label}</p>
                  <p className="text-text-secondary">{i.claim}</p>
                  <p>{i.stance === "not_assessed" ? "Not yet read against the strategy. The automatic check reads it when you assess consistency, or set it here." : `${i.stance} “${i.element}” (set by ${i.reading_set_by === "adapter" ? "the automatic check" : "a reviewer"})`}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Input className="max-w-xs" aria-label={`Element for ${i.id}`} placeholder="Element of the strategy" value={reading[i.id]?.element ?? ""} onChange={(e) => setReading((p) => ({ ...p, [i.id]: { element: e.target.value, stance: p[i.id]?.stance ?? "supports" } }))} />
                    <select className={field} aria-label={`Reading for ${i.id}`} value={reading[i.id]?.stance ?? "supports"} onChange={(e) => setReading((p) => ({ ...p, [i.id]: { element: p[i.id]?.element ?? "", stance: e.target.value } }))}><option>supports</option><option>contradicts</option></select>
                    <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void setReadingFor(i.id)}>Set as reviewer</Button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
        <details>
          <summary className="cursor-pointer">Import from a research pack</summary>
          <p className="mt-2 text-text-secondary">Paste the pack, or one section of it, with its header row: {PACK_ITEM_COLUMNS.join(" | ")}. Then set the channel for each row. The pack never says what an item supports or contradicts; that is read against the confirmed strategy afterwards.</p>
          <Textarea className="mt-2" rows={5} aria-label="Pack rows" placeholder="Pack rows" value={packText} onChange={(e) => { setPackText(e.target.value); setPackRows(null); }} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Input className="max-w-[12rem]" aria-label="Pack section" placeholder="Section, e.g. C4 (optional)" value={section} onChange={(e) => { setSection(e.target.value); setPackRows(null); }} />
            <Button variant="outline" size="sm" disabled={!packText.trim()} onClick={readPack}>Read rows</Button>
          </div>
          {packRows && (
            <ul className="mt-2 space-y-1">
              {packRows.map((x) => (
                <li key={x.ref} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2">
                  <span className="min-w-0 flex-1"><strong>{x.ref}</strong> · {x.market} · {x.published_text} · {x.claim}</span>
                  <select className={field} aria-label={`Channel for ${x.ref}`} value={channels[x.ref] ?? ""} onChange={(e) => setChannels((p) => ({ ...p, [x.ref]: e.target.value }))}><option value="">Channel…</option>{REQUIRED_CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
                </li>
              ))}
              {packGaps.map((x) => (
                <li key={x.ref} className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border p-2">
                  <span className="min-w-0 flex-1"><strong>{x.ref}</strong> · {x.market} · Gap, not an item: goes to the search record · {x.claim}</span>
                  <select className={field} aria-label={`Channel for ${x.ref}`} value={channels[x.ref] ?? ""} onChange={(e) => setChannels((p) => ({ ...p, [x.ref]: e.target.value }))}><option value="">Channel…</option>{REQUIRED_CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-text-secondary">Search record (market, channel, searched date, query, items found, completed, period months):</p>
          <Textarea className="mt-2" rows={3} aria-label="Search record rows" placeholder="Search record rows" value={packSearch} onChange={(e) => setPackSearch(e.target.value)} />
          {packErrors.length > 0 && <ul className="mt-2 list-disc pl-5 text-destructive">{packErrors.map((x) => <li key={x}>{x}</li>)}</ul>}
          <Button size="sm" className="mt-2" disabled={busy !== null || (!packRows && !packSearch.trim())} onClick={() => void importPack()}>{busy === "import" ? "Importing…" : "Import"}</Button>
        </details>
        <details>
          <summary className="cursor-pointer">Add an item by hand</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <Input placeholder="ID" value={item.ref} onChange={(e) => setItem({ ...item, ref: e.target.value })} />
            <select className={field} value={item.market} onChange={(e) => setItem({ ...item, market: e.target.value })}>{state.markets.map((m) => <option key={m}>{m}</option>)}</select>
            <select className={field} value={item.channel} onChange={(e) => setItem({ ...item, channel: e.target.value })}>{REQUIRED_CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
            <Input type="date" aria-label="Published date" value={item.published_on} onChange={(e) => setItem({ ...item, published_on: e.target.value })} />
            <Input placeholder="Source URL" value={item.url} onChange={(e) => setItem({ ...item, url: e.target.value })} />
            <Input type="date" aria-label="Retrieved date" value={item.retrieved_on} onChange={(e) => setItem({ ...item, retrieved_on: e.target.value })} />
            <Input placeholder="Element of the strategy" value={item.element} onChange={(e) => setItem({ ...item, element: e.target.value })} />
            <select className={field} value={item.stance} onChange={(e) => setItem({ ...item, stance: e.target.value })}><option>supports</option><option>contradicts</option></select>
            <select className={field} value={item.label} onChange={(e) => setItem({ ...item, label: e.target.value })}>{ITEM_LABELS.map((l) => <option key={l}>{l}</option>)}</select>
          </div>
          <Textarea className="mt-2" rows={2} placeholder="What the item says" value={item.claim} onChange={(e) => setItem({ ...item, claim: e.target.value })} />
          <Button size="sm" className="mt-2" disabled={busy !== null || !item.ref || !item.published_on || !item.url || !item.element || !item.claim} onClick={() => void addItem()}>Add item</Button>
        </details>
        <details>
          <summary className="cursor-pointer">Record a search by hand</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <select className={field} value={search.market} onChange={(e) => setSearch({ ...search, market: e.target.value })}>{state.markets.map((m) => <option key={m}>{m}</option>)}</select>
            <select className={field} value={search.channel} onChange={(e) => setSearch({ ...search, channel: e.target.value })}>{REQUIRED_CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
            <Input type="date" aria-label="Searched date" value={search.searched_on} onChange={(e) => setSearch({ ...search, searched_on: e.target.value })} />
            <Input placeholder="Search query" value={search.query} onChange={(e) => setSearch({ ...search, query: e.target.value })} />
            <Input type="number" min={0} aria-label="Items found" value={search.items_found} onChange={(e) => setSearch({ ...search, items_found: e.target.value })} />
            <select className={field} value={search.completed} onChange={(e) => setSearch({ ...search, completed: e.target.value })}><option value="yes">Completed, last {SEARCH_PERIOD_MONTHS} months</option><option value="no">Not completed</option></select>
          </div>
          <Button size="sm" className="mt-2" disabled={busy !== null || !search.query} onClick={() => void addSearch()}>Record search</Button>
        </details>
      </section>

      <Decision sessionId={sessionId} run={run} state={state} isAdmin={isAdmin} busy={busy} act={act} onDecided={onDecided} />
    </div>
  );
}

function Decision({ sessionId, run, state, isAdmin, busy, act, onDecided }: { onDecided?: (() => void) | undefined; sessionId: string; run: Run; state: NonNullable<Loaded["state"]>; isAdmin: boolean; busy: string | null; act: Act }) {
  const continueFn = useServerFn(continueIncumbentToCreative);
  const [decided, setDecided] = useState<Record<string, { verdict: string; reason: string }>>({});
  const [position, setPosition] = useState(""), [positionReason, setPositionReason] = useState("");
  const [replacement, setReplacement] = useState(""), [choice, setChoice] = useState({ source: "", reason: "" }), [stronger, setStronger] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [fit, setFit] = useState({ result: "", reason: "" });
  if (!run.selection_confirmed) return <section><p className="font-semibold">Verdict</p><p className="text-text-secondary">The verdict is shown only after the selection at Stage 12 has been saved, so the choice is made without knowing which option is the existing strategy.</p></section>;
  if (!state.reveal) return <section><p className="font-semibold">Verdict</p><Button disabled={busy !== null} onClick={() => void act("reveal", async () => { const { error } = await supabase.rpc("bg_incumbent_reveal", { p_session_id: sessionId }); if (error) throw error; })}>Reveal which option was the existing strategy</Button></section>;
  const picked = state.reveal as { proposition?: string; was_incumbent?: boolean };
  const revealLine = <p>The option chosen at Stage 12, without knowing its origin, was “{picked.proposition}”. {picked.was_incumbent ? "That is the existing strategy." : "That is not the existing strategy."}</p>;
  if (state.decision) {
    const download = () => { if (!state.report) return; const url = URL.createObjectURL(new Blob([state.report.markdown], { type: "text/markdown" })); const a = document.createElement("a"); a.href = url; a.download = `Strategy-Verdict-Report-v${state.report.run_version}.md`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    const d = state.decision as { markets?: { market: string; decided: string }[]; proceeding?: { blocked?: boolean; proposition?: string; source?: string } };
    const cc = state.creative_continuation as { original_version?: number; new_version?: number; warning?: string | null } | null;
    return (
      <section className="space-y-2">
        {state.held
          ? <p className="font-semibold">Verdict: {HELD_VERDICT}</p>
          : <p className="font-semibold">Verdict decided: {(d.markets ?? []).map((m) => `${m.market}: ${m.decided}`).join("; ")}</p>}
        {state.held && (
          <div className="space-y-2 rounded-md border border-border p-3">
            <p>Stage 13 on the existing strategy returned “human review required”. The report is still produced and shows this hold. Record the brand-fit result here; the verdict is then worked out by the normal rule. Recorded before the brand-fit result: {(d.markets ?? []).map((m) => `${m.market}: ${m.decided}`).join("; ")}.</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">Brand-fit result
                <select className={field} aria-label="Brand-fit result" value={fit.result} onChange={(e) => setFit({ ...fit, result: e.target.value })}><option value="">Choose…</option>{BRAND_FIT_RESULTS.map((r) => <option key={r}>{r}</option>)}</select>
              </label>
              <Input className="max-w-md" aria-label="Reason for the brand-fit result" placeholder="Reason (required)" value={fit.reason} onChange={(e) => setFit({ ...fit, reason: e.target.value })} />
            </div>
            <Button size="sm" disabled={busy !== null || !fit.result || !fit.reason.trim()} onClick={() => void act("brandfit", async () => { const { error } = await supabase.rpc("bg_incumbent_record_brand_fit", { p_session_id: sessionId, p_result: fit.result, p_reason: fit.reason.trim() }); if (error) throw error; toast.success("Brand-fit result recorded. The verdict now follows the normal rule."); })}>{busy === "brandfit" ? "Recording…" : "Record brand-fit result"}</Button>
          </div>
        )}
        {state.brand_fit_hold?.review && <p>Stage 13 on the existing strategy returned “human review required”. Brand-fit result recorded by {state.brand_fit_hold.review.reviewed_by || "Name not recorded"}: {state.brand_fit_hold.review.result}. Reason: {state.brand_fit_hold.review.reason} The verdict follows the normal rule with that result: {state.computed.map((c) => `${c.market}: ${c.verdict}`).join("; ")}.</p>}
        {revealLine}
        <p>{d.proceeding?.blocked ? "No proposition has been chosen to go forward yet, so Stage 13 cannot start. Use Choose again at Stage 12 to decide again." : `Going to Stage 13: “${d.proceeding?.proposition}” (${d.proceeding?.source === "incumbent" ? "the existing strategy" : "the approved alternative"}). The blind pick is kept as a recorded finding.`}</p>
        <Button variant="outline" size="sm" disabled={!state.report} onClick={download}>Download the Strategy Verdict Report</Button>
        {cc ? <p className="text-text-secondary">Continued to creative by an Admin. Creative stages run under version {cc.new_version}; the analysis and this report stay at version {cc.original_version}.{state.guardrail_check ? ` Added check “Honours the Headroom conditions / Turnaround fix-first”: ${state.guardrail_check.result === "pass" ? "pass" : state.guardrail_check.result === "fail" ? `fail. ${state.guardrail_check.detail ?? ""} Clearance fails.` : "not reported in the saved audit, so not treated as a pass"}.` : ""}</p>
          : !isAdmin ? <p className="text-text-secondary">Only an Admin can continue this run to creative.</p>
          : d.proceeding?.blocked ? <p className="text-text-secondary">Continue to creative stays off until a proposition is chosen to go forward.</p>
          : !run.stage13_done || !run.locked ? <p className="text-text-secondary">Continue to creative becomes available once Stage 13 is saved and the run is signed off.</p>
          : !state.mode_summary_saved ? <p className="text-text-secondary">Continue to creative becomes available once this run's summary (its conditions, risks or fix-first items) is saved, so they can be carried forward.</p>
          : (
            <div className="space-y-2 rounded-md border border-border p-3">
              <p>Continuing creates a new version of this run for the creative stages. This analysis and its report do not change.</p>
              {state.guardrails && <div><p>Carried forward as mandatory constraints ({state.guardrails.creative_direction}):</p><ul className="list-disc pl-5 text-text-secondary">{state.guardrails.constraints.length ? state.guardrails.constraints.map((c) => <li key={c.kind + c.text}>{c.text}</li>) : <li>None recorded for this run.</li>}</ul></div>}
              {state.creative_warning && <label className="flex items-start gap-2"><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} /><span><strong>{state.creative_warning}.</strong> Continue anyway (your name is recorded).</span></label>}
              <Button size="sm" disabled={busy !== null || (!!state.creative_warning && !acknowledged)} onClick={() => void act("creative", async () => { await continueFn({ data: { sessionId, acknowledged, note: "" } }); toast.success("Continued to creative under a new version."); })}>{busy === "creative" ? "Continuing…" : "Continue to creative"}</Button>
            </div>
          )}
      </section>
    );
  }
  if (run.stage13_done) return <section><p className="font-semibold">Verdict</p>{revealLine}<p className="text-text-secondary">Stage 13 has already run for this selection, so the verdict decision can no longer be recorded here. Use Choose again at Stage 12 to decide again.</p></section>;
  if (state.unresolved) return <section><p className="font-semibold">Verdict</p>{revealLine}<p className="text-destructive">The saved results fall outside the verdict rules, so no verdict is computed. Nothing is guessed; the saved evidence is unchanged.</p></section>;
  if (!state.brand_fit_saved) return <section><p className="font-semibold">Verdict</p>{revealLine}<p className="text-text-secondary">The brand-fit check on the existing strategy has not been saved yet. The verdict decision waits for it, so that Replace on brand fit can be decided in time.</p></section>;

  const rows = state.computed.map((c) => ({ c, d: decided[c.market] ?? { verdict: c.verdict, reason: "" } }));
  const drafted = state.overallDraft?.position ?? "Not determined";
  const finalPosition = position || drafted;
  const governing = governingVerdict(rows.map((x) => x.d.verdict as Verdict));
  const needsChoice = governing === null || governing === "Insufficient evidence" || governing.startsWith("Keep or Re-enact");
  const alt = state.alternatives.find((x) => x.smp === replacement) ?? null;
  const proceeding = handover({ verdict: governing, incumbent: state.record.statement, approvedBgProposition: alt?.smp ?? null, approvedBgFieldName: alt?.field_name ?? null, explicitChoice: needsChoice && choice.source ? { source: choice.source as "incumbent" | "bg_proposition", proposition: choice.source === "incumbent" ? state.record.statement : alt?.smp ?? "", reason: choice.reason, direction: "" } : null });
  const invalid = rows.some((x) => x.d.verdict !== x.c.verdict && !x.d.reason.trim()) || (finalPosition !== drafted && !positionReason.trim());
  const record = () => act("decide", async () => {
    const { error } = await supabase.rpc("bg_incumbent_decide", { p_session_id: sessionId, p_decision: {
      markets: rows.map((x) => ({ market: x.c.market, computed: x.c.verdict, decided: x.d.verdict, reason: x.d.reason.trim() || null })),
      overall: { position: finalPosition, drafted, reason: positionReason.trim() || null }, governing_verdict: governing, proceeding,
      stronger_alternative_decision: stronger.trim() || null,
    } });
    if (error) throw error;
    toast.success(proceeding.blocked ? "Verdict decision recorded. No proposition goes forward yet." : "Verdict decision recorded. Stage 13 will run on the proposition it set.");
    onDecided?.();
  });
  return (
    <section className="space-y-3">
      <p className="font-semibold">Verdict decision</p>
      {revealLine}
      <p className="text-text-secondary">This decision sets which proposition goes to Stage 13. Stage 13 cannot start until it is recorded.</p>
      {rows.map(({ c, d }) => (
        <div key={c.market} className="rounded-md border border-border p-3">
          <p><strong>{c.market}</strong>: computed verdict <strong>{c.label}</strong>.</p>
          {c.declared_disagrees_with_evidence && <p className="text-text-secondary">The client's own account of how far it is used is not supported by the public evidence.</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">Decision
              <select className={field} aria-label={`Decision for ${c.market}`} value={d.verdict} onChange={(e) => setDecided((p) => ({ ...p, [c.market]: { ...d, verdict: e.target.value } }))}>{VERDICTS.map((v) => <option key={v}>{v}</option>)}</select>
            </label>
            {d.verdict !== c.verdict && <Input className="max-w-md" placeholder="Reason for changing the computed verdict (required)" value={d.reason} onChange={(e) => setDecided((p) => ({ ...p, [c.market]: { ...d, reason: e.target.value } }))} />}
          </div>
        </div>
      ))}
      <div className="rounded-md border border-border p-3">
        {state.strategy?.stronger_alternative
          ? <><p><strong>Stronger alternative available.</strong> “{state.strongest?.smp}” scores {state.strategy.stronger_alternative.margin} points higher (threshold {state.strategy.stronger_alternative.threshold}). This flag never sets Replace on its own.</p><Input className="mt-2" placeholder="Your decision on the stronger alternative, and why" value={stronger} onChange={(e) => setStronger(e.target.value)} /></>
          : <p>Stronger alternative: not flagged{state.strongest && state.strategy?.composite != null ? `: ${Math.round((state.strongest.composite - state.strategy.composite) * 10) / 10} points; threshold 10` : ""}.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">Overall position (drafted: {drafted})
          <select className={field} value={finalPosition} onChange={(e) => setPosition(e.target.value)}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        {finalPosition !== drafted && <Input className="max-w-md" placeholder="Reason for amending the overall position (required)" value={positionReason} onChange={(e) => setPositionReason(e.target.value)} />}
      </div>
      <div className="rounded-md border border-border p-3">
        <p className="font-semibold">Proposition going to Stage 13</p>
        {!needsChoice && governing !== "Replace" && <p>“{state.record.statement}” (the existing strategy), because the verdict is {governing}.</p>}
        {(governing === "Replace" || needsChoice) && (
          <>
            <p>{governing === "Replace" ? "Approve which alternative replaces the existing strategy. The highest-scoring alternative is never chosen for you." : governing === null ? "The markets have different verdicts, so no single verdict sets it. Choose one, with a reason, or leave it open." : "The verdict does not settle which proposition goes forward. Choose one, with a reason, or leave it open."}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {needsChoice && <select className={field} aria-label="Which proposition goes forward" value={choice.source} onChange={(e) => setChoice({ ...choice, source: e.target.value })}><option value="">Not chosen yet</option><option value="incumbent">The existing strategy</option><option value="bg_proposition">An alternative</option></select>}
              {(governing === "Replace" || choice.source === "bg_proposition") && <select className={`${field} max-w-full`} aria-label="Approved alternative" value={replacement} onChange={(e) => setReplacement(e.target.value)}><option value="">Choose the alternative…</option>{state.alternatives.map((x) => <option key={x.smp} value={x.smp}>{x.smp}</option>)}</select>}
              {needsChoice && choice.source && <Input className="max-w-md" placeholder="Reason (required)" value={choice.reason} onChange={(e) => setChoice({ ...choice, reason: e.target.value })} />}
            </div>
            {proceeding.blocked && <p className="mt-2 text-text-secondary">{proceeding.reason} Until then Stage 13 stays off.</p>}
          </>
        )}
      </div>
      <Button disabled={busy !== null || invalid} onClick={() => void record()}>{busy === "decide" ? "Recording…" : "Record verdict decision"}</Button>
    </section>
  );
}
