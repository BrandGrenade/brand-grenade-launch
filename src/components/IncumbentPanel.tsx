// Existing strategy as a contender: confirm it word for word, record public in-market evidence,
// reveal after the blind selection, record the verdict decision, download the report.
// Every figure shown here is recomputed on the server from saved records; this screen decides nothing itself.
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getIncumbentState, rateIncumbentExecution } from "@/lib/incumbent.functions";
import { extractFileText, ACCEPT_ATTR } from "@/lib/intelligence/file-extract";
import { parsePackItems, parsePackSearchRecord, ITEM_LABELS } from "@/lib/incumbent/pack-import";
import { ENACTMENT_VALUES, INCUMBENT_LEVELS, REQUIRED_CHANNELS, SEARCH_PERIOD_MONTHS, VERDICTS, handover, type Verdict } from "@/lib/incumbent/rules";
import type { IncumbentState } from "@/lib/incumbent/assemble";

type Loaded = { run: { eligible: boolean; current_proposition: string | null; scoring_started: boolean; selection_confirmed: boolean; locked: boolean }; state: (IncumbentState & { version: number }) | null; is_admin: boolean };
const POSITIONS = ["Viable everywhere", "Viable with market exceptions", "Not viable", "Not determined"] as const;
const field = "h-9 rounded-md border border-border bg-transparent px-2 text-body-sm";
const today = () => new Date().toISOString().slice(0, 10);
const normalise = (s: string) => s.replace(/\s+/g, " ").trim();
const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "Something went wrong.");

export function IncumbentPanel({ sessionId, onCard }: { sessionId: string; onCard?: (card: IncumbentState['card'] | null) => void }) {
  const load = useServerFn(getIncumbentState), rate = useServerFn(rateIncumbentExecution);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const refresh = useCallback(async () => {
    try { const d = JSON.parse((await load({ data: { sessionId } })).json) as Loaded; setData(d); setError(null); onCard?.(d.state?.card ?? null); }
    catch (e) { setError(message(e)); onCard?.(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const act = async (label: string, fn: () => Promise<void>) => { setBusy(label); try { await fn(); await refresh(); } catch (e) { toast.error(message(e)); } finally { setBusy(null); } };

  if (error) return <div className="border-b border-border px-6 py-3 sm:px-12"><p className="text-body-sm text-text-secondary">The existing-strategy records could not be loaded. {error}</p><Button variant="outline" size="sm" className="mt-2" onClick={() => void refresh()}>Try again</Button></div>;
  if (!data?.run.eligible) return null;
  const { run, state, is_admin } = data;
  return (
    <div className="border-b border-border px-6 py-3 sm:px-12">
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen((o) => !o)}>
        <span className="text-body-sm font-semibold">Existing strategy under test{state ? `: ${state.decision ? "verdict decided" : state.reveal ? "revealed, awaiting verdict decision" : "confirmed"}` : ": not yet confirmed"}</span>
        <span className="text-body-sm text-text-secondary">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (state
        ? <Confirmed sessionId={sessionId} run={run} state={state} isAdmin={is_admin} busy={busy} act={act} rate={(market) => rate({ data: { sessionId, market } }).then(() => undefined)} />
        : <Confirm sessionId={sessionId} run={run} busy={busy} act={act} />)}
    </div>
  );
}

function Confirm({ sessionId, run, busy, act }: { sessionId: string; run: Loaded["run"]; busy: string | null; act: (l: string, f: () => Promise<void>) => Promise<void> }) {
  const [title, setTitle] = useState(""), [owner, setOwner] = useState(""), [date, setDate] = useState("");
  const [file, setFile] = useState<{ name: string; hash: string; text: string } | null>(null);
  const [level, setLevel] = useState(""), [scope, setScope] = useState<"global" | "markets">("global"), [markets, setMarkets] = useState("");
  const [enactment, setEnactment] = useState<Record<string, string>>({});
  const statement = (run.current_proposition ?? "").trim();
  if (run.scoring_started || run.locked) return <p className="mt-3 text-body-sm text-text-secondary">An existing strategy must be confirmed before scoring starts. Scoring has already started on this run, so it cannot be added here.</p>;
  if (!statement) return <p className="mt-3 text-body-sm text-text-secondary">This run has no current proposition recorded, so there is no statement to confirm.</p>;
  const marketList = scope === "global" ? ["Global"] : [...new Set(markets.split(",").map((m) => m.trim()).filter(Boolean))];
  const found = !!file && normalise(file.text).includes(normalise(statement));
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const text = await extractFileText(f);
      const digest = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
      setFile({ name: f.name, text, hash: `sha256:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")}` });
    } catch (e) { toast.error(`The file could not be read. ${message(e)}`); }
  };
  const ready = !!file && found && title.trim() && owner.trim() && level && marketList.length > 0;
  const confirm = () => act("confirm", async () => {
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id; if (!uid || !file) throw new Error("Sign in to confirm.");
    const doc = await supabase.from("incumbent_documents").insert({ user_id: uid, title: title.trim(), owner: owner.trim(), document_date: date || null, file_name: file.name, file_hash: file.hash, extracted_text: file.text }).select("id").single();
    if (doc.error) throw doc.error;
    const rec = await supabase.rpc("bg_incumbent_confirm", { p_document_id: doc.data.id, p_statement: statement, p_structured: { proposition: statement }, p_level: level, p_scope: scope === "global" ? { kind: "global" } : { kind: "markets", markets: marketList }, p_enactment: marketList.map((m) => ({ market: m, enactment: enactment[m] ?? "Unknown" })), p_references: [], p_corrected: false });
    if (rec.error) throw rec.error;
    const bound = await supabase.rpc("bg_incumbent_bind", { p_record_id: rec.data as string, p_session_id: sessionId });
    if (bound.error) throw bound.error;
    toast.success("Confirmed as written. Your name and the time are recorded.");
  });
  return (
    <div className="mt-3 space-y-3 text-body-sm">
      <p className="text-text-secondary">Upload the client's strategy document. The statement below is this run's current proposition; it must appear in the document word for word. The document itself is deleted when the run locks.</p>
      <blockquote className="border-l-2 border-border pl-3">{statement}</blockquote>
      <div className="grid gap-2 sm:grid-cols-3">
        <Input placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input placeholder="Document owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
        <Input type="date" aria-label="Document date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <input type="file" accept={ACCEPT_ATTR} onChange={(e) => void onFile(e.target.files?.[0])} />
      {file && <p className={found ? "" : "text-destructive"}>{found ? "The statement appears in the document word for word." : "The statement does not appear in this document word for word. Check the document, or correct the run's current proposition from the source before starting."}</p>}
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

function Confirmed({ sessionId, run, state, isAdmin, busy, act, rate }: { sessionId: string; run: Loaded["run"]; state: NonNullable<Loaded["state"]>; isAdmin: boolean; busy: string | null; act: (l: string, f: () => Promise<void>) => Promise<void>; rate: (market: string) => Promise<void> }) {
  const r = state.record;
  const recordId = async () => { const { data, error } = await supabase.from("incumbent_records").select("id").eq("session_id", sessionId).single(); if (error) throw error; return data.id; };
  const [packItems, setPackItems] = useState(""), [packSearch, setPackSearch] = useState(""), [packErrors, setPackErrors] = useState<string[]>([]);
  const blankItem = { ref: "", market: state.markets[0] ?? "", channel: "website", published_on: "", url: "", retrieved_on: today(), element: "", stance: "supports", claim: "", label: "not_checked" };
  const [item, setItem] = useState(blankItem);
  const blankSearch = { market: state.markets[0] ?? "", channel: "website", searched_on: today(), query: "", items_found: "0", completed: "yes" };
  const [search, setSearch] = useState(blankSearch);
  const importPack = () => act("import", async () => {
    const items = packItems.trim() ? parsePackItems(packItems) : null, log = packSearch.trim() ? parsePackSearchRecord(packSearch) : null;
    const errors = [...(items && !items.ok ? items.errors : []), ...(log && !log.ok ? log.errors : [])];
    setPackErrors(errors);
    if (errors.length) throw new Error("Nothing was imported. Fix the rows listed and import again.");
    const id = await recordId();
    if (items?.ok) { const { error } = await supabase.from("incumbent_market_items").insert(items.rows.map((x) => ({ ...x, record_id: id }))); if (error) throw error; }
    if (log?.ok) { const { error } = await supabase.from("incumbent_search_log").insert(log.rows.map((x) => ({ ...x, record_id: id }))); if (error) throw error; }
    setPackItems(""); setPackSearch(""); toast.success("Research pack imported.");
  });
  const addItem = () => act("item", async () => { const { error } = await supabase.from("incumbent_market_items").insert({ ...item, record_id: await recordId() }); if (error) throw error; setItem(blankItem); });
  const addSearch = () => act("search", async () => { const { error } = await supabase.from("incumbent_search_log").insert({ market: search.market, channel: search.channel, searched_on: search.searched_on, query: search.query, items_found: Number(search.items_found), completed: search.completed === "yes", period_months: SEARCH_PERIOD_MONTHS, record_id: await recordId() }); if (error) throw error; setSearch(blankSearch); });

  return (
    <div className="mt-3 space-y-5 text-body-sm">
      <section>
        <blockquote className="border-l-2 border-border pl-3">{r.statement}</blockquote>
        <p className="mt-2 text-text-secondary">{r.level}. Scope: {state.markets.join(", ")}. Source: {r.citation.title}, {r.citation.owner}{r.citation.date ? `, ${r.citation.date}` : ""}. Confirmed as written by {r.confirmed_by} on {r.confirmed_at.slice(0, 10)}.</p>
      </section>

      <section className="space-y-3">
        <p className="font-semibold">Public in-market evidence</p>
        {state.executions.map((e) => (
          <div key={e.market} className="rounded-md border border-border p-3">
            <p><strong>{e.market}</strong>: {e.spread.items} items across {e.spread.channels} channels. Search {e.search_complete ? "complete" : "not complete"} ({e.search_log_summary.filter((s) => s.completed).length} of {REQUIRED_CHANNELS.length} channels).{run.selection_confirmed && state.reveal ? ` Rating: ${e.rating}. ${e.basis}` : ""}</p>
            <Button variant="outline" size="sm" className="mt-2" disabled={busy !== null} onClick={() => void act(`rate:${e.market}`, () => rate(e.market))}>{busy === `rate:${e.market}` ? "Assessing…" : "Assess consistency of these items"}</Button>
          </div>
        ))}
        <details>
          <summary className="cursor-pointer">Import from a research pack</summary>
          <p className="mt-2 text-text-secondary">Paste the pack rows with their header row. Items: ID, claim, label, evidence type, source URL, published date, retrieved date, market, channel, element (for example “supports: proposition”). Search record: market, channel, searched date, query, items found, completed, period months.</p>
          <Textarea className="mt-2" rows={4} placeholder="Item rows" value={packItems} onChange={(e) => setPackItems(e.target.value)} />
          <Textarea className="mt-2" rows={3} placeholder="Search record rows" value={packSearch} onChange={(e) => setPackSearch(e.target.value)} />
          {packErrors.length > 0 && <ul className="mt-2 list-disc pl-5 text-destructive">{packErrors.map((x) => <li key={x}>{x}</li>)}</ul>}
          <Button size="sm" className="mt-2" disabled={busy !== null || (!packItems.trim() && !packSearch.trim())} onClick={() => void importPack()}>{busy === "import" ? "Importing…" : "Import"}</Button>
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

      <Decision sessionId={sessionId} run={run} state={state} isAdmin={isAdmin} busy={busy} act={act} />
    </div>
  );
}

function Decision({ sessionId, run, state, isAdmin, busy, act }: { sessionId: string; run: Loaded["run"]; state: NonNullable<Loaded["state"]>; isAdmin: boolean; busy: string | null; act: (l: string, f: () => Promise<void>) => Promise<void> }) {
  const [decided, setDecided] = useState<Record<string, { verdict: string; reason: string }>>({});
  const [position, setPosition] = useState(""), [positionReason, setPositionReason] = useState("");
  const [replacement, setReplacement] = useState(""), [choice, setChoice] = useState({ source: "", reason: "" }), [stronger, setStronger] = useState("");
  if (!run.selection_confirmed) return <section><p className="font-semibold">Verdict</p><p className="text-text-secondary">The verdict is shown only after the selection at Stage 12 has been saved, so the choice is made without knowing which option is the existing strategy.</p></section>;
  if (!state.reveal) return <section><p className="font-semibold">Verdict</p><Button disabled={busy !== null} onClick={() => void act("reveal", async () => { const { error } = await supabase.rpc("bg_incumbent_reveal", { p_session_id: sessionId }); if (error) throw error; })}>Reveal which option was the existing strategy</Button></section>;
  const picked = state.reveal as { proposition?: string; was_incumbent?: boolean };
  const revealLine = <p>The option chosen at Stage 12 was “{picked.proposition}”. {picked.was_incumbent ? "That is the existing strategy." : "That is not the existing strategy."}</p>;
  if (state.decision) {
    const download = () => { if (!state.report) return; const url = URL.createObjectURL(new Blob([state.report.markdown], { type: "text/markdown" })); const a = document.createElement("a"); a.href = url; a.download = `Strategy-Verdict-Report-v${state.version}.md`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    const d = state.decision as { governing_verdict?: string; proceeding?: { blocked?: boolean; proposition?: string } };
    return (
      <section className="space-y-2">
        <p className="font-semibold">Verdict decided: {d.governing_verdict}</p>
        {revealLine}
        <p>{d.proceeding?.blocked ? "No proposition has been chosen to go forward yet." : `Going forward: “${d.proceeding?.proposition}”.`}</p>
        <Button variant="outline" size="sm" disabled={!state.report} onClick={download}>Download the Strategy Verdict Report</Button>
        {state.creative_continuation
          ? <p className="text-text-secondary">Continue to creative was recorded by an Admin. The creative stages are not yet switched on for this kind of run.</p>
          : isAdmin
            ? <div><Button size="sm" disabled={busy !== null || !!d.proceeding?.blocked} onClick={() => void act("creative", async () => { const { error } = await supabase.rpc("bg_incumbent_continue_to_creative", { p_session_id: sessionId, p_note: "" }); if (error) throw error; })}>Continue to creative</Button></div>
            : <p className="text-text-secondary">Only an Admin can continue this run to creative.</p>}
      </section>
    );
  }
  if (state.unresolved) return <section><p className="font-semibold">Verdict</p>{revealLine}<p className="text-destructive">The saved results fall outside the verdict rules, so no verdict is computed. Nothing is guessed; the saved evidence is unchanged.</p></section>;
  if (!state.brand_fit_saved) return <section><p className="font-semibold">Verdict</p>{revealLine}<p className="text-text-secondary">The brand-fit check on the existing strategy has not been saved yet. The verdict decision waits for it, so that Replace on brand fit can be decided in time.</p></section>;

  const rows = state.computed.map((c) => ({ c, d: decided[c.market] ?? { verdict: c.verdict, reason: "" } }));
  const drafted = state.overallDraft?.position ?? "Not determined";
  const finalPosition = position || drafted;
  const governing = (rows[0]?.d.verdict ?? "Insufficient evidence") as Verdict;
  const needsChoice = governing === "Insufficient evidence" || governing.startsWith("Keep or Re-enact");
  const proceeding = handover({ verdict: governing, incumbent: state.record.statement, approvedBgProposition: replacement || null, explicitChoice: needsChoice && choice.source ? { source: choice.source as "incumbent" | "bg_proposition", proposition: choice.source === "incumbent" ? state.record.statement : replacement, reason: choice.reason, direction: "" } : null });
  const invalid = rows.some((x) => x.d.verdict !== x.c.verdict && !x.d.reason.trim()) || (finalPosition !== drafted && !positionReason.trim());
  const record = () => act("decide", async () => {
    const { error } = await supabase.rpc("bg_incumbent_decide", { p_session_id: sessionId, p_decision: {
      markets: rows.map((x) => ({ market: x.c.market, computed: x.c.verdict, decided: x.d.verdict, reason: x.d.reason.trim() || null })),
      overall: { position: finalPosition, drafted, reason: positionReason.trim() || null }, governing_verdict: governing, proceeding,
      stronger_alternative_decision: stronger.trim() || null,
    } });
    if (error) throw error;
    toast.success("Verdict decision recorded.");
  });
  return (
    <section className="space-y-3">
      <p className="font-semibold">Verdict decision</p>
      {revealLine}
      <p className="text-text-secondary">Record this decision before Stage 13 completes: the run locks at that point and the decision can no longer be recorded.</p>
      {rows.map(({ c, d }) => (
        <div key={c.market} className="rounded-md border border-border p-3">
          <p><strong>{c.market}</strong>: computed verdict <strong>{c.label}</strong>.</p>
          {c.declared_disagrees_with_evidence && <p className="text-text-secondary">The client's own account of how far it is used is not supported by the public evidence.</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">Decision
              <select className={field} value={d.verdict} onChange={(e) => setDecided((p) => ({ ...p, [c.market]: { ...d, verdict: e.target.value } }))}>{VERDICTS.map((v) => <option key={v}>{v}</option>)}</select>
            </label>
            {d.verdict !== c.verdict && <Input className="max-w-md" placeholder="Reason for changing the computed verdict (required)" value={d.reason} onChange={(e) => setDecided((p) => ({ ...p, [c.market]: { ...d, reason: e.target.value } }))} />}
          </div>
        </div>
      ))}
      {state.strategy?.stronger_alternative && (
        <div className="rounded-md border border-border p-3">
          <p><strong>Stronger alternative available.</strong> “{state.strongest?.smp}” scores {state.strategy.stronger_alternative.margin} points higher (threshold {state.strategy.stronger_alternative.threshold}). This flag never sets Replace on its own.</p>
          <Input className="mt-2" placeholder="Your decision on the stronger alternative" value={stronger} onChange={(e) => setStronger(e.target.value)} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">Overall position (drafted: {drafted})
          <select className={field} value={finalPosition} onChange={(e) => setPosition(e.target.value)}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        {finalPosition !== drafted && <Input className="max-w-md" placeholder="Reason for amending the overall position (required)" value={positionReason} onChange={(e) => setPositionReason(e.target.value)} />}
      </div>
      {(governing === "Replace" || needsChoice) && (
        <div className="rounded-md border border-border p-3">
          <p>{governing === "Replace" ? "Approve which alternative replaces the existing strategy. The highest-scoring alternative is never chosen for you." : "The verdict does not settle which proposition goes forward. Choose one, with a reason, or leave it open."}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {needsChoice && <select className={field} value={choice.source} onChange={(e) => setChoice({ ...choice, source: e.target.value })}><option value="">Not chosen yet</option><option value="incumbent">The existing strategy</option><option value="bg_proposition">An alternative</option></select>}
            {(governing === "Replace" || choice.source === "bg_proposition") && <Input className="max-w-md" placeholder="Alternative proposition, exactly as written" value={replacement} onChange={(e) => setReplacement(e.target.value)} />}
            {needsChoice && choice.source && <Input className="max-w-md" placeholder="Reason (required)" value={choice.reason} onChange={(e) => setChoice({ ...choice, reason: e.target.value })} />}
          </div>
          {proceeding.blocked && <p className="mt-2 text-text-secondary">{proceeding.reason}</p>}
        </div>
      )}
      <Button disabled={busy !== null || invalid} onClick={() => void record()}>{busy === "decide" ? "Recording…" : "Record verdict decision"}</Button>
    </section>
  );
}
