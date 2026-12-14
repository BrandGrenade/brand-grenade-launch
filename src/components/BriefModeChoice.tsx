import { ExplorationBriefFields } from "@/components/ExplorationBriefFields";
import { TRANSACTION_TYPES, DEAL_DEPTHS } from "@/lib/deal-brief";
import { BRIEF_MODES, metaFromModeDraft, type BriefMode, type ModeDraft } from "@/lib/brief-mode";

const BOX = "mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm";
const BORDER = { borderColor: "var(--color-border)" } as const;

/** Required Mode choice with that mode's extra fields. Saves nothing and starts nothing. */
export function BriefModeChoice({ brand, draft, onChange, idPrefix }: {
  brand: string; draft: ModeDraft; onChange: (d: ModeDraft) => void; idPrefix: string;
}) {
  const set = (patch: Partial<ModeDraft>) => onChange({ ...draft, ...patch });
  const pick = (mode: BriefMode) => onChange({ ...draft, mode, runMode: mode === "campaign" ? "full" : "diagnostic", exploration: {}, testRun: false });
  const { missing } = metaFromModeDraft(draft);
  const exploration = draft.mode === "turnaround" || draft.mode === "headroom" ? draft.mode : null;
  const needsCp = draft.mode === "deal" || draft.mode === "validate";
  return (
    <div className="space-y-4 rounded-md border p-4" style={BORDER} data-testid={`${idPrefix}-mode-choice`}>
      <fieldset>
        <legend className="text-body-sm font-semibold">Mode (required)</legend>
        <div className="mt-2 flex flex-col gap-2">
          {BRIEF_MODES.map(([key, , text]) => (
            <label key={key} className="flex items-start gap-2 text-body-sm">
              <input type="radio" name={`${idPrefix}-mode`} checked={draft.mode === key} onChange={() => pick(key)} />
              <span>{text}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>Mode is fixed once the run starts.</p>

      {exploration && (
        <>
          <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>
            {exploration === "turnaround" ? "Turnaround" : "Headroom"} starts from the current position saved for “{brand || "this brand"}” by its Validate run. It is picked up automatically below. If none is shown, run Validate on this brief first; this mode cannot be saved or run until then.
          </p>
          <ExplorationBriefFields mode={exploration} brand={brand} value={draft.exploration}
            onChange={(v) => set({ exploration: v })} />
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={draft.testRun} onChange={(e) => set({ testRun: e.target.checked })} />
            Test run — excluded from production lists and current positions
          </label>
        </>
      )}

      {draft.mode === "validate" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {([["suppliedBy", "Supplied by"], ["currentTerritory", "Current territory"], ["strategyOwner", "Strategy owner"], ["priorDecisions", "Prior decisions"], ["knownThreats", "Known threats"], ["evidenceStandard", "Evidence standard required"]] as const).map(([k, l]) => (
            <label key={k} className="text-body-sm font-semibold">{l}
              <textarea rows={2} aria-label={l} value={draft.validate[k]} onChange={(e) => set({ validate: { ...draft.validate, [k]: e.target.value } })} className={BOX} style={BORDER} />
            </label>
          ))}
          <label className="text-body-sm font-semibold">Proposition supplied as
            <select aria-label="Proposition supplied as" value={draft.validate.derivationLabel} onChange={(e) => set({ validate: { ...draft.validate, derivationLabel: e.target.value as ModeDraft["validate"]["derivationLabel"] } })} className={BOX} style={BORDER}>
              <option value="Client-supplied">Client-supplied</option><option value="Owner-stated (public)">Owner-stated (public)</option><option value="BG-derived">BG-derived</option>
            </select>
          </label>
          {draft.validate.derivationLabel === "Owner-stated (public)" && (
            <label className="text-body-sm font-semibold sm:col-span-2">Quote from the owner's published statement (required, with source and date; otherwise treated as BG-derived)
              <textarea rows={2} aria-label="Owner-stated quote" value={draft.validate.sourceQuote} onChange={(e) => set({ validate: { ...draft.validate, sourceQuote: e.target.value } })} className={BOX} style={BORDER} />
            </label>
          )}
          <label className="text-body-sm font-semibold">Strategy date
            <input type="date" aria-label="Strategy date" value={draft.validate.strategyDate} onChange={(e) => set({ validate: { ...draft.validate, strategyDate: e.target.value } })} className={BOX} style={BORDER} />
          </label>
          <label className="text-body-sm font-semibold sm:col-span-2">Decision questions (one per line)
            <textarea rows={3} aria-label="Validate decision questions" value={draft.validate.decisionQuestions} onChange={(e) => set({ validate: { ...draft.validate, decisionQuestions: e.target.value } })} className={BOX} style={BORDER} />
          </label>
        </div>
      )}

      {draft.mode === "deal" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-body-sm font-semibold">Transaction type
            <select aria-label="Transaction type" value={draft.deal.tx} onChange={(e) => set({ deal: { ...draft.deal, tx: e.target.value } })} className={BOX} style={BORDER}>
              <option value="">Select…</option>
              {TRANSACTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="text-body-sm font-semibold">Depth
            <select aria-label="Depth" value={draft.deal.depth} onChange={(e) => set({ deal: { ...draft.deal, depth: e.target.value } })} className={BOX} style={BORDER}>
              <option value="">Select…</option>
              {DEAL_DEPTHS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="text-body-sm font-semibold">Target brand or brands (one per line)
            <textarea rows={2} value={draft.deal.targets} onChange={(e) => set({ deal: { ...draft.deal, targets: e.target.value } })} className={BOX} style={BORDER} />
          </label>
          <label className="text-body-sm font-semibold">Named competitors (one per line)
            <textarea rows={2} value={draft.deal.competitors} onChange={(e) => set({ deal: { ...draft.deal, competitors: e.target.value } })} className={BOX} style={BORDER} />
          </label>
          <label className="text-body-sm font-semibold sm:col-span-2">Decision questions (one per line)
            <textarea rows={4} value={draft.deal.questions} onChange={(e) => set({ deal: { ...draft.deal, questions: e.target.value } })} className={BOX} style={BORDER} />
          </label>
          <label className="text-body-sm font-semibold">Decision date
            <input type="date" value={draft.deal.date} onChange={(e) => set({ deal: { ...draft.deal, date: e.target.value } })} className={BOX} style={BORDER} />
          </label>
        </div>
      )}

      {(draft.mode === "campaign" || draft.mode === "deal") && (
        <fieldset>
          <legend className="text-body-sm font-semibold">Run type</legend>
          <div className="mt-2 flex flex-col gap-2">
            <label className="flex items-start gap-2 text-body-sm">
              <input type="radio" name={`${idPrefix}-run-type`} checked={draft.runMode === "full"} onChange={() => set({ runMode: "full" })} />
              <span>Full run — every stage and document.</span>
            </label>
            <label className="flex items-start gap-2 text-body-sm">
              <input type="radio" name={`${idPrefix}-run-type`} checked={draft.runMode === "diagnostic"} onChange={() => set({ runMode: "diagnostic" })} />
              <span>Diagnostic — Stages 1–13 with Checkpoints A, B and C, then stops and locks.</span>
            </label>
          </div>
        </fieldset>
      )}

      {draft.mode && !exploration && (
        <div>
          <label className="text-body-sm font-semibold" htmlFor={`${idPrefix}-current-prop`}>Current proposition {needsCp ? "(required, with source and date)" : "(optional)"}</label>
          <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>The line the brand uses today. Scored as a baseline at Stage 10, never selected.</p>
          <input id={`${idPrefix}-current-prop`} value={draft.currentProp} maxLength={300} onChange={(e) => set({ currentProp: e.target.value })} className={BOX} style={BORDER} />
          {(needsCp || draft.currentProp.trim()) && (
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input aria-label="Source of current proposition" placeholder="Source (e.g. brand website, TV campaign)" value={draft.currentPropSource} maxLength={300}
                onChange={(e) => set({ currentPropSource: e.target.value })} className="flex-1 rounded-md border bg-background px-3 py-2 text-body-sm" style={BORDER} />
              <input aria-label="Date of current proposition" type="date" value={draft.currentPropDate} onChange={(e) => set({ currentPropDate: e.target.value })}
                className="rounded-md border bg-background px-3 py-2 text-body-sm" style={BORDER} />
            </div>
          )}
        </div>
      )}

      {missing && <p role="status" className="text-body-sm" style={{ color: "#E5484D" }}>{missing}</p>}
    </div>
  );
}
