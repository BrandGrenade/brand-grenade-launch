import { readHubContext } from "@/lib/hub/context";
import {ExplorationBriefFields} from '@/components/ExplorationBriefFields';
import {type ExplorationBrief} from '@/lib/exploration/modes';
import { readSavedRun } from '@/lib/run-links.functions';
import { runPath } from '@/lib/run-links';
import { useHubBrand } from "@/hooks/use-hub-brand";
import { ValidateBriefSchema, type ValidateBrief } from "@/lib/validate-mode";
import { DealFieldsSchema, linesToList, TRANSACTION_TYPES, DEAL_DEPTHS } from "@/lib/deal-brief";
import { savedBriefRunPlan } from "@/lib/brief-mode";
import { supabase } from "@/integrations/supabase/client";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { TopNav } from "@/components/TopNav";
import { createSession } from "@/lib/stage1.functions";
import { resubmitBriefStructured } from "@/lib/stage1b.functions";
import { Spinner } from "@/components/ui/busy";
import {
  SavedBriefsPicker,
  saveBrief,
  PENDING_BRIEF_STORAGE_KEY,
  type SavedBrief,
} from "@/components/SavedBriefsLibrary";
import { ClientPicker, type ClientLink } from "@/components/ClientPicker";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  BRIEF_SECTIONS as SECTIONS,
  composeBriefText as composeStructuredBriefText,
  briefFieldsFromLegacyText,
  type BriefFields,
  type BriefMeta,
  type BriefSection as Section,
} from "@/lib/brief-schema";


export const PENDING_BRIEF_EDIT_STORAGE_KEY = "brand-grenade:pending-brief-edit";

const BriefSearchSchema = z.object({
  edit: z.string().uuid().optional(),
  session: z.string().optional(),
}).partial();

export const Route = createFileRoute("/brief/")({
  component: BriefIntake,
  validateSearch: (search) => BriefSearchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Strategy Brief — Brand Grenade" },
      { property: "og:title", content: "Strategy Brief — Brand Grenade" },
      { property: "og:description", content: "Submit a strategy brief. Nine sections covering challenge, audience, brand truths, category and constraints." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Submit a strategy brief. Nine sections covering challenge, audience, brand truths, category and constraints.",
      },
    ],
  }),
});


const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ACCEPTED_TYPES = [".pdf", ".docx", ".pptx", ".txt"];

// SECTIONS / Section types come from @/lib/brief-schema so the form,
// the saved-brief load path, the pipeline View Brief, and the server-side
// composeBriefText() all share one canonical field definition.



const INSTRUCTION_STYLE: React.CSSProperties = {
  color: "#8B8680",
  fontStyle: "italic",
  fontSize: 13,
  lineHeight: 1.5,
};

function todayISO() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function BriefIntake() {
  const navigate = useNavigate();
  const createSessionFn = useServerFn(createSession);
  const resubmitStructuredFn = useServerFn(resubmitBriefStructured);
  const { edit: editSessionId, session: legacySession } = Route.useSearch();
  const readRun = useServerFn(readSavedRun);
  const [legacyError, setLegacyError] = useState('');
  useEffect(() => {
    if (!legacySession) return;
    void readRun({ data: { id: legacySession } }).then(() => window.location.replace(runPath(legacySession))).catch(e => setLegacyError(e instanceof Error ? e.message : 'Saved run could not be loaded.'));
  }, [legacySession, readRun]);
  const isEditMode = !!editSessionId;

  // Header fields
  const [briefTitle, setBriefTitle] = useState("");
  const [brand, setBrand, hubBrand] = useHubBrand();
  const [category, setCategory] = useState("");
  const [link, setLink] = useState<ClientLink>(null);
  const [date, setDate] = useState(todayISO());
  const [submittedBy, setSubmittedBy] = useState("");

  // Section field values
  const [values, setValues] = useState<Record<string, string>>({});
  const setValue = (k: string, v: string) =>
    setValues((prev) => ({ ...prev, [k]: v }));

  // Section open state
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(
    Object.fromEntries(SECTIONS.map((s) => [s.num, true])),
  );

  // Section-9 supporting files
  const [files, setFiles] = useState<File[]>([]);
  const [existingFileNames, setExistingFileNames] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Large alt upload zone
  const [altFile, setAltFile] = useState<File | null>(null);
  const [altStatus, setAltStatus] = useState<"idle" | "reading" | "ready">("idle");
  const [altDragging, setAltDragging] = useState(false);
  const altInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [runMode, setRunMode] = useState<"full" | "diagnostic">("full");
  const [briefType, setBriefType] = useState<"campaign" | "deal">("campaign");
  const [validateMode, setValidateMode] = useState(false);
  const [explorationMode,setExplorationMode]=useState<'headroom'|'turnaround'|null>(null);
  const [exploration,setExploration]=useState<ExplorationBrief|null>(null);
  const [explorationTest,setExplorationTest]=useState(false);
  const [explorationValues,setExplorationValues]=useState<Record<string,string>>({});
  const [vf, setVf] = useState({ suppliedBy: "", derivationLabel: "Client-supplied" as "Client-supplied" | "Owner-stated (public)" | "BG-derived", sourceQuote: "", currentTerritory: "", strategyOwner: "", strategyDate: "", priorDecisions: "", knownThreats: "", decisionQuestions: "", evidenceStandard: "" });
  const [dealTx, setDealTx] = useState("");
  const [dealTargets, setDealTargets] = useState("");
  const [dealQuestions, setDealQuestions] = useState("");
  const [dealCompetitors, setDealCompetitors] = useState("");
  const [dealDate, setDealDate] = useState("");
  const [dealDepth, setDealDepth] = useState("");
  const [currentProp, setCurrentProp] = useState("");
  const [currentPropSource, setCurrentPropSource] = useState("");
  const [currentPropDate, setCurrentPropDate] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Edit mode: deal fields as stored on the run (fixed once Stage 1 has run; kept on resubmit).
  const [editRun, setEditRun] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (!editSessionId) return;
    void supabase
      .from("sessions")
      .select("brief_type, run_mode, deal_transaction_type, deal_target_brands, deal_decision_questions, deal_competitors, deal_decision_date, deal_depth, current_proposition, current_proposition_source, current_proposition_date")
      .eq("id", editSessionId)
      .maybeSingle()
      .then(({ data }) => setEditRun((data as Record<string, unknown> | null) ?? null));
  }, [editSessionId]);

  /** Populate every field from a structured BriefFields object. */
  function applyBriefFields(b: BriefFields) {
    setBriefTitle(b.briefTitle ?? "");
    setBrand(b.brandName ?? "");
    setCategory(b.category ?? "");
    if (b.date) setDate(b.date);
    setSubmittedBy(b.submittedBy ?? "");
    setValues(() => ({ ...b.sections }));
    setExistingFileNames(b.supportingMaterials ?? []);
    setOpenMap(Object.fromEntries(SECTIONS.map((s) => [s.num, true])));
    const m = b.briefMeta;
    if (m) {
      setBriefType(m.briefType === "deal" ? "deal" : "campaign");
      setValidateMode(!!m.validate);
      setExplorationMode(m.exploration?.mode??null);
      setExploration(m.exploration??null);
      setExplorationValues(m.exploration?Object.fromEntries(Object.entries(m.exploration)):{});
      setExplorationTest(!!m.exploration&&!!m.explorationTest);
      if (m.validate) setVf({ suppliedBy: m.validate.suppliedBy, derivationLabel: m.validate.derivationLabel ?? "Client-supplied", sourceQuote: m.validate.sourceQuote ?? "", currentTerritory: m.validate.currentTerritory, strategyOwner: m.validate.strategyOwner, strategyDate: m.validate.strategyDate ?? "", priorDecisions: m.validate.priorDecisions, knownThreats: m.validate.knownThreats, decisionQuestions: m.validate.decisionQuestions.join("\n"), evidenceStandard: m.validate.evidenceStandard });
      setRunMode(m.runMode ?? (m.briefType === "deal" ? "diagnostic" : "full"));
      setDealTx(m.deal?.transactionType ?? "");
      setDealDepth(m.deal?.depth ?? "");
      setDealTargets((m.deal?.targetBrands ?? []).join("\n"));
      setDealQuestions((m.deal?.decisionQuestions ?? []).join("\n"));
      setDealCompetitors((m.deal?.competitors ?? []).join("\n"));
      setDealDate(m.deal?.decisionDate ?? "");
      setCurrentProp(m.currentProposition?.line ?? "");
      setCurrentPropSource(m.currentProposition?.source ?? "");
      setCurrentPropDate(m.currentProposition?.date ?? "");
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function loadSavedBrief(b: SavedBrief) {
    if (b.brief_fields) {
      applyBriefFields(b.brief_fields);
      toast.success(`Loaded "${b.brand_name}" — every field pre-populated. Review and click Submit.`);
      return;
    }
    // Legacy text-only brief — drop into the Core Challenge field so the
    // user can review/clean it up rather than losing the content entirely.
    const fallback = briefFieldsFromLegacyText({
      brandName: b.brand_name,
      category: b.category,
      briefText: b.brief_text,
    });
    applyBriefFields(fallback);
    toast.message(`Loaded legacy brief "${b.brand_name}" — content placed in Section 1 for review.`);
  }

  async function runFromBriefingRoom(b: SavedBrief) {
    if (!b.brief_fields) {
      loadSavedBrief(b);
      return;
    }
    // A saved brief never starts a run without a chosen mode and its fields.
    const meta = savedBriefRunPlan(b.brief_fields);
    if (!meta.start) {
      applyBriefFields(b.brief_fields);
      toast.message(meta.reason === "no-mode"
        ? "No mode is set on this brief. Nothing has started — choose the Mode below the brief sections, then click Submit."
        : "This brief's mode fields are incomplete. Nothing has started — complete them under Mode, then click Submit.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const { sessionId } = await createSessionFn({
        data: {
          hub: readHubContext(),
          brandName: b.brief_fields.brandName || b.brand_name,
          category: b.brief_fields.category || b.category,
          briefText: b.brief_text,
          briefFields: b.brief_fields,
          sourceBriefId: b.brief_id,
          ...meta.fields,
        },
      });
      navigate({ to: "/pipeline", search: { session: sessionId } });
    } catch (err) {
      setSubmitting(false);
      setSubmitError(err instanceof Error ? err.message : "Failed to start");
      applyBriefFields(b.brief_fields);
      toast.error("Briefing Room handoff failed — the brief is pre-loaded for manual review.");
    }
  }

  function currentBriefMeta(): BriefMeta {
    const cp = currentProp.trim()
      ? { line: currentProp.trim(), source: currentPropSource.trim(), date: currentPropDate }
      : null;
    return {
      briefType,
      runMode,
      deal: briefType === "deal"
        ? {
            transactionType: dealTx,
            targetBrands: linesToList(dealTargets),
            decisionQuestions: linesToList(dealQuestions),
            competitors: linesToList(dealCompetitors),
            decisionDate: dealDate,
            depth: dealDepth,
          }
        : null,
      currentProposition: cp,
      validate: validateMode ? validateBriefOrNull() : null,
      exploration:explorationMode?exploration:null,
      ...(explorationMode&&explorationTest?{explorationTest:true}:{}),
    };
  }

  function validateBriefOrNull(): ValidateBrief | null {
    const r = ValidateBriefSchema.safeParse({
      currentProposition: currentProp.trim(), source: currentPropSource.trim(), sourceDate: currentPropDate || null,
      suppliedBy: vf.suppliedBy, derivationLabel: vf.derivationLabel, sourceQuote: vf.sourceQuote.trim() || undefined, currentTerritory: vf.currentTerritory, strategyOwner: vf.strategyOwner,
      strategyDate: vf.strategyDate || null, priorDecisions: vf.priorDecisions, knownThreats: vf.knownThreats,
      decisionQuestions: linesToList(vf.decisionQuestions), evidenceStandard: vf.evidenceStandard,
    });
    return r.success ? r.data : null;
  }

  function currentBriefFields(): BriefFields {
    return {
      briefTitle: briefTitle.trim(),
      brandName: brand.trim(),
      category: category.trim() || "Unspecified",
      date,
      submittedBy: submittedBy.trim(),
      sections: { ...values },
      supportingMaterials: [
        ...existingFileNames,
        ...files.map((f) => f.name),
      ],
      ...(isEditMode ? {} : { briefMeta: currentBriefMeta() }),
    };
  }

  async function handleSaveBrief() {
    if (saving) return;
    if (brand.trim().length < 2) {
      toast.error("Add a brand name before saving");
      return;
    }
    setSaving(true);
    const briefFields = currentBriefFields();
    const briefText = composeStructuredBriefText(briefFields);
    const saved = await saveBrief({
      brandName: brand.trim(),
      category: category.trim() || "Unspecified",
      briefText,
      briefFields,
      link: !isEditMode && link?.clientId && link?.engagementId ? { clientId: link.clientId, engagementId: link.engagementId } : null,
    });
    setSaving(false);
    if (saved) {
      toast.success(`Saved "${saved.brand_name}" to your brief library`);
    }
  }

  // Consume any brief queued from the dashboard's Saved Briefs library OR
  // any brief queued by the pipeline Edit Brief button.
  useEffect(() => {
    if (typeof window === "undefined") return;
    // 1) Edit-mode prefill — wins over saved-brief queue.
    const editRaw = sessionStorage.getItem(PENDING_BRIEF_EDIT_STORAGE_KEY);
    if (editRaw) {
      sessionStorage.removeItem(PENDING_BRIEF_EDIT_STORAGE_KEY);
      try {
        const f = JSON.parse(editRaw) as BriefFields;
        if (f && typeof f === "object") {
          applyBriefFields(f);
          toast.message("Editing the submitted brief. Resubmit to rerun Stage 1 with the amended brief.");
          return;
        }
      } catch {/* ignore */}
    }
    // 2) Saved-brief / Briefing Room handoff queue — auto-fire Stage 1 when a
    //    structured Briefing Room brief is present.
    const raw = sessionStorage.getItem(PENDING_BRIEF_STORAGE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(PENDING_BRIEF_STORAGE_KEY);
    try {
      const b = JSON.parse(raw) as SavedBrief;
      if (!b || !b.brand_name) return;
      if (b.brief_fields) {
        void runFromBriefingRoom(b);
      } else {
        loadSavedBrief(b);
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);



  // Section completion (any field has 10+ chars, or for select fields, has a value)
  const completion = useMemo(() => {
    const done: Record<string, boolean> = {};
    for (const s of SECTIONS) {
      done[s.num] = s.fields.some((f) => {
        const v = (values[f.key] ?? "").trim();
        if (f.kind === "select") return v.length > 0;
        return v.length >= 10;
      });
    }
    done["files"] = files.length > 0 || existingFileNames.length > 0;
    const count = Object.values(done).filter(Boolean).length;
    return { done, count, total: SECTIONS.length };
  }, [values, files, existingFileNames]);

  const objectiveSelected = (values["f2_objective"] ?? "").trim().length > 0;
  const dealParsed = DealFieldsSchema.safeParse({
    transactionType: dealTx || undefined,
    targetBrands: linesToList(dealTargets),
    decisionQuestions: linesToList(dealQuestions),
    competitors: linesToList(dealCompetitors),
    decisionDate: dealDate || undefined,
    depth: dealDepth || undefined,
  });
  const dealValid = briefType !== "deal" || (dealParsed.success && !!currentProp.trim() && !!currentPropSource.trim() && !!currentPropDate);
  const validateValid = !validateMode || !!validateBriefOrNull();
  const canSubmitSections = brand.trim().length >= 2 && validateValid && (explorationMode ? !!exploration : briefType === "deal" ? dealValid : objectiveSelected);

  const canSubmitAlt = !!altFile && brand.trim().length >= 2 && dealValid && validateValid && (!explorationMode||!!exploration);

  function addFiles(incoming: FileList | File[], target: "support" | "alt") {
    const list = Array.from(incoming).filter((f) => {
      const ext = "." + f.name.split(".").pop()?.toLowerCase();
      if (!ACCEPTED_TYPES.includes(ext)) return false;
      if (f.size > MAX_FILE_BYTES) return false;
      return true;
    });
    if (target === "support") {
      setFiles((prev) => [...prev, ...list]);
    } else if (list[0]) {
      setAltFile(list[0]);
      setAltStatus("reading");
      setTimeout(() => setAltStatus("ready"), 1200);
    }
  }


  async function handleSubmitSections(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmitSections || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const briefFields = currentBriefFields();
      const briefText = composeStructuredBriefText(briefFields);
      if (isEditMode && editSessionId) {
        // Resubmit amended brief — server appends Version N, rewrites brief_text,
        // hard-resets every downstream stage so the pipeline reruns from Stage 1.
        await resubmitStructuredFn({
          data: { sessionId: editSessionId, briefFields, briefText },
        });
        toast.success("Brief resubmitted. Rerunning Stage 1 with the amended brief.");
        navigate({ to: "/pipeline", search: { session: editSessionId } });
        return;
      }
      const { sessionId } = await createSessionFn({
        data: {
          hub: readHubContext(),
          brandName: brand.trim(),
          category: category.trim() || "Unspecified",
          briefText,
          briefFields,
          runMode,
          briefType,
          deal: briefType === "deal" && dealParsed.success ? dealParsed.data : undefined,
          currentProposition: currentProp.trim() || undefined,
          currentPropositionSource: currentPropSource.trim() || undefined,
          currentPropositionDate: currentPropDate || undefined,
          validate: validateMode ? validateBriefOrNull() ?? undefined : undefined,
          exploration:explorationMode?exploration??undefined:undefined,
          explorationTest:!!explorationMode&&explorationTest,
        },
      });
      navigate({ to: "/pipeline", search: { session: sessionId } });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to start");
      setSubmitting(false);
    }
  }

  async function handleSubmitAlt() {
    if (!canSubmitAlt || submitting || !altFile) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const briefText = `# ${briefTitle.trim() || altFile.name}\nDate: ${date}\n${submittedBy.trim() ? `Submitted by: ${submittedBy.trim()}\n` : ""}\nUploaded document: ${altFile.name} (${(altFile.size / 1024).toFixed(0)} KB)\n\n[The Strategy Engine will extract strategic inputs from the uploaded document.]`;
      const briefFields: BriefFields = {
        briefTitle: briefTitle.trim() || altFile.name,
        brandName: brand.trim(),
        category: category.trim() || "Unspecified",
        date,
        submittedBy: submittedBy.trim(),
        sections: { f1_brand: `Uploaded document: ${altFile.name}` },
        supportingMaterials: [altFile.name],
      };
      const { sessionId } = await createSessionFn({
        data: {
          hub: readHubContext(),
          brandName: brand.trim(),
          category: category.trim() || "Unspecified",
          briefText,
          briefFields,
          runMode,
          briefType,
          deal: briefType === "deal" && dealParsed.success ? dealParsed.data : undefined,
          currentProposition: currentProp.trim() || undefined,
          currentPropositionSource: currentPropSource.trim() || undefined,
          currentPropositionDate: currentPropDate || undefined,
          validate: validateMode ? validateBriefOrNull() ?? undefined : undefined,
          exploration:explorationMode?exploration??undefined:undefined,
          explorationTest:!!explorationMode&&explorationTest,
        },
      });
      navigate({ to: "/pipeline", search: { session: sessionId } });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to start");
      setSubmitting(false);
    }
  }

  if (legacySession) return <><TopNav /><main className="p-6"><p role={legacyError ? 'alert' : undefined}>{legacyError || 'Opening saved run…'}</p>{legacyError && <Link to="/dashboard" className="underline">Back to runs</Link>}</main></>;
  return (
    <div className="min-h-screen bg-background">
      <TopNav />

      <main className="mx-auto w-full max-w-[840px] px-5 pb-16 pt-12 sm:px-6">
        <header>
          <span className="text-label text-text-secondary">
            {isEditMode ? "Edit Submitted Brief" : "Strategy Brief"}
          </span>
          <h1 className="text-h1 mt-3 text-text-primary">
            {isEditMode ? "Edit your brief" : "Submit your brief"}
          </h1>
          <p className="text-body-lg mt-3 text-text-secondary">
            {isEditMode
              ? "Every field is pre-populated from the original submission. Edit any field and click Resubmit — Stage 1 will rerun with the amended brief and every downstream stage will reset. The original version is preserved as Version 1."
              : "Complete the structured brief below, or upload an existing document and the Strategy Engine will extract the strategic inputs."}
          </p>
          <hr className="my-8 h-px border-0 bg-border" />
        </header>


        {/* HEADER FIELDS — 2x2 grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <HeaderField label="Brief Title">
            <input
              value={briefTitle}
              onChange={(e) => setBriefTitle(e.target.value)}
              className="input-base h-11 w-full"
              maxLength={200}
            />
          </HeaderField>
          <HeaderField label="Brand / Company Name">
            <input
              value={brand}
              readOnly={hubBrand}
              onChange={(e) => setBrand(e.target.value)}
              className="input-base h-11 w-full"
              maxLength={120}
            />
          </HeaderField>
          <HeaderField label="Category">
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input-base h-11 w-full"
              maxLength={120}
            />
          </HeaderField>
          <HeaderField label="Date">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input-base h-11 w-full"
            />
          </HeaderField>
          <HeaderField label="Submitted By">
            <input
              value={submittedBy}
              onChange={(e) => setSubmittedBy(e.target.value)}
              className="input-base h-11 w-full"
              maxLength={120}
            />
          </HeaderField>
        </div>

        {/* LOAD SAVED BRIEF */}
        <div className="mt-8">
          <SavedBriefsPicker onSelect={loadSavedBrief} />
        </div>

        {/* SECTION CARDS */}
        <form onSubmit={handleSubmitSections} className="mt-8" noValidate>

          <div className="flex flex-col gap-4">
            {SECTIONS.map((s) => (
              <SectionCard
                key={s.num}
                section={s}
                open={openMap[s.num]}
                onOpenChange={(o) => setOpenMap((m) => ({ ...m, [s.num]: o }))}
                values={values}
                onChange={setValue}
                completed={completion.done[s.num]}
              />
            ))}

            {/* SECTION 9 — uploads */}
            <div
              className="rounded-lg p-6"
              style={{
                backgroundColor: "var(--color-card-surface, var(--color-surface-2))",
                border: "1px solid var(--color-border)",
              }}
            >
              <div className="flex items-center gap-3">
                <h3 className="text-h3 text-text-primary">
                  Supporting Materials
                </h3>
                {completion.done["files"] && <CompletedDot />}
              </div>
              <p className="mt-2" style={INSTRUCTION_STYLE}>
                Upload any existing materials. The Strategy Engine reads and
                integrates all uploaded documents. You do not need to summarise
                them.
              </p>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (e.dataTransfer.files) addFiles(e.dataTransfer.files, "support");
                }}
                className="mt-4 flex w-full flex-col items-center justify-center rounded-md px-6 py-8 transition-colors"
                style={{
                  border: "1px dashed var(--color-border)",
                  backgroundColor: dragging
                    ? "var(--color-primary-subtle)"
                    : "transparent",
                }}
              >
                <UploadIcon />
                <p className="text-body mt-3 text-text-secondary">
                  Drop files here or click to upload
                </p>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_TYPES.join(",")}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files, "support");
                  e.target.value = "";
                }}
              />
              <p className="mt-3" style={INSTRUCTION_STYLE}>
                Research decks, brand guidelines, campaign work, competitor
                analysis, sales data, customer interviews, previous briefs,
                marketing plans.
              </p>
              {files.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {files.map((f, i) => (
                    <li
                      key={`${f.name}-${i}`}
                      className="text-body-sm inline-flex items-center gap-2 rounded-md px-3 py-1.5"
                      style={{
                        backgroundColor: "var(--color-surface-2)",
                        border: "1px solid var(--color-border)",
                      }}
                    >
                      <span className="text-text-primary">{f.name}</span>
                      <span style={{ color: "var(--color-text-tertiary)" }}>
                        {(f.size / 1024).toFixed(0)} KB
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFiles((prev) => prev.filter((_, j) => j !== i))
                        }
                        aria-label={`Remove ${f.name}`}
                        className="-mr-1 ml-1 inline-flex h-5 w-5 items-center justify-center rounded text-text-secondary transition-colors hover:bg-border hover:text-text-primary"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* COMPLETION INDICATOR */}
          <div className="mt-6">
            <div className="flex items-center justify-between">
              <span
                className="text-body-sm"
                style={{ color: "var(--color-text-secondary)" }}
              >
                {completion.count} of {completion.total} sections completed
              </span>
              <Legend />
            </div>
            <div
              className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--color-border)" }}
            >
              <div
                className="h-full transition-all"
                style={{
                  width: `${(completion.count / completion.total) * 100}%`,
                  backgroundColor: "#C81E1E",
                }}
              />
            </div>
          </div>

          {/* BRIEF TYPE (T1) — chosen by hand */}
          {!isEditMode && (
            <div className="mt-6 space-y-4 rounded-md border p-4" style={{ borderColor: "var(--color-border)" }}>
              <fieldset>
                <legend className="text-body-sm font-semibold">Mode</legend>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:gap-6">
                  <label className="flex items-start gap-2 text-body-sm">
                    <input type="radio" name="brief_type" checked={briefType === "campaign" && !validateMode&&!explorationMode} onChange={() => { setExplorationMode(null); setValidateMode(false); setBriefType("campaign"); setRunMode("full"); }} />
                    <span>Campaign — framed by the strategic objective.</span>
                  </label>
                  <label className="flex items-start gap-2 text-body-sm">
                    <input type="radio" name="brief_type" checked={briefType === "deal"} onChange={() => { setExplorationMode(null); setValidateMode(false); setBriefType("deal"); setRunMode("diagnostic"); }} />
                    <span>Deal — diligence or exit, framed by the decision questions. Defaults to a diagnostic run.</span>
                  </label>
                  <label className="flex items-start gap-2 text-body-sm">
                    <input type="radio" name="brief_type" checked={validateMode} onChange={() => { setExplorationMode(null); setValidateMode(true); setBriefType("campaign"); setRunMode("diagnostic"); }} />
                    <span>Validate — keep, refresh or replace the current strategy. Diagnostic path; generated propositions are comparators only.</span>
                  </label>
                  {(['headroom','turnaround'] as const).map(mode=><label key={mode} className="flex items-start gap-2 text-body-sm"><input type="radio" name="brief_type" checked={explorationMode===mode} onChange={()=>{setExplorationMode(mode);setExploration(null);setExplorationValues({});setValidateMode(false);setBriefType('campaign');setRunMode('diagnostic');}}/><span>{mode==='headroom'?'Headroom — How big could this brand get?':'Turnaround — Why is it underperforming, and is it brand?'}</span></label>)}
                </div>
              </fieldset>
              <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>Mode is fixed once the run starts.</p>
              {explorationMode&&<><ExplorationBriefFields mode={explorationMode} brand={brand} value={explorationValues} onChange={(v,b)=>{setExplorationValues(v);setExploration(b);}}/><label className="mt-3 flex gap-2 text-sm"><input type="checkbox" checked={explorationTest} onChange={e=>setExplorationTest(e.target.checked)}/>Test run — excluded from production lists and current positions</label></>}
              {validateMode && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {([["suppliedBy","Supplied by"],["currentTerritory","Current territory"],["strategyOwner","Strategy owner"],["priorDecisions","Prior decisions"],["knownThreats","Known threats"],["evidenceStandard","Evidence standard required"]] as const).map(([k, l]) => (
                    <label key={k} className="text-body-sm font-semibold">{l}
                      <textarea rows={2} aria-label={l} value={vf[k]} onChange={(e) => setVf({ ...vf, [k]: e.target.value })} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                    </label>
                  ))}
                  <label className="text-body-sm font-semibold">Proposition supplied as
                    <select aria-label="Proposition supplied as" value={vf.derivationLabel} onChange={(e) => setVf({ ...vf, derivationLabel: e.target.value as typeof vf.derivationLabel })} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }}>
                      <option value="Client-supplied">Client-supplied</option><option value="Owner-stated (public)">Owner-stated (public)</option><option value="BG-derived">BG-derived</option>
                    </select>
                  </label>
                  {vf.derivationLabel === "Owner-stated (public)" && (
                    <label className="text-body-sm font-semibold sm:col-span-2">Quote from the owner's published statement (required, with source and date above; otherwise treated as BG-derived)
                      <textarea rows={2} aria-label="Owner-stated quote" value={vf.sourceQuote} onChange={(e) => setVf({ ...vf, sourceQuote: e.target.value })} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                    </label>
                  )}
                  <label className="text-body-sm font-semibold">Strategy date
                    <input type="date" aria-label="Strategy date" value={vf.strategyDate} onChange={(e) => setVf({ ...vf, strategyDate: e.target.value })} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </label>
                  <label className="text-body-sm font-semibold sm:col-span-2">Decision questions (one per line)
                    <textarea rows={3} aria-label="Validate decision questions" value={vf.decisionQuestions} onChange={(e) => setVf({ ...vf, decisionQuestions: e.target.value })} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </label>
                  <p className="text-body-sm sm:col-span-2" style={{ color: "var(--color-text-secondary)" }}>
                    All Validate fields are required, including the current proposition and its source below. Stages 8, 8B, 9 and 12 produce comparators for the best-alternative test only; the verdict concerns the current strategy.
                  </p>
                </div>
              )}
              {briefType === "deal" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-body-sm font-semibold">Transaction type
                    <select value={dealTx} onChange={(e) => setDealTx(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }}>
                      <option value="">Select…</option>
                      {TRANSACTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="text-body-sm font-semibold">Depth
                    <select value={dealDepth} onChange={(e) => setDealDepth(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }}>
                      <option value="">Select…</option>
                      {DEAL_DEPTHS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="text-body-sm font-semibold">Target brand or brands (one per line)
                    <textarea rows={2} value={dealTargets} onChange={(e) => setDealTargets(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </label>
                  <label className="text-body-sm font-semibold">Named competitors (one per line)
                    <textarea rows={2} value={dealCompetitors} onChange={(e) => setDealCompetitors(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </label>
                  <label className="text-body-sm font-semibold sm:col-span-2">Decision questions (one per line)
                    <textarea rows={4} value={dealQuestions} onChange={(e) => setDealQuestions(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </label>
                  <label className="text-body-sm font-semibold">Decision date
                    <input type="date" value={dealDate} onChange={(e) => setDealDate(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </label>
                  <p className="text-body-sm sm:col-span-2" style={{ color: "var(--color-text-secondary)" }}>
                    All deal fields are required, including the current proposition below with its source and date.
                  </p>
                </div>
              )}
            </div>
          )}

          {isEditMode && editRun && <EditRunDealPanel row={editRun} />}

          {/* RUN TYPE + CURRENT PROPOSITION */}
          {!isEditMode && (
            <div className="mt-6 space-y-4 rounded-md border p-4" style={{ borderColor: "var(--color-border)" }}>
              <fieldset>
                <legend className="text-body-sm font-semibold">Run type</legend>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:gap-6">
                  <label className="flex items-start gap-2 text-body-sm">
                    <input type="radio" name="run_mode" disabled={validateMode||!!explorationMode} checked={runMode === "full"} onChange={() => setRunMode("full")} />
                    <span>Full run — every stage and document.</span>
                  </label>
                  <label className="flex items-start gap-2 text-body-sm">
                    <input type="radio" name="run_mode" checked={runMode === "diagnostic"} onChange={() => setRunMode("diagnostic")} />
                    <span>Diagnostic — Stages 1–13 with Checkpoints A, B and C, then stops and locks.</span>
                  </label>
                </div>
              </fieldset>
              <div>
                <label className="text-body-sm font-semibold" htmlFor="current_prop">Current proposition {briefType === "deal" || validateMode ? "(required)" : "(optional)"}</label>
                <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>
                  The line the brand uses today. Scored as a baseline at Stage 10, never selected.
                </p>
                <input id="current_prop" value={currentProp} maxLength={300} onChange={(e) => setCurrentProp(e.target.value)}
                  className="mt-2 w-full rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                {currentProp.trim() && (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input aria-label="Source of current proposition" placeholder="Source (e.g. brand website, TV campaign)" value={currentPropSource} maxLength={300}
                      onChange={(e) => setCurrentPropSource(e.target.value)}
                      className="flex-1 rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                    <input aria-label="Date of current proposition" type="date" value={currentPropDate} onChange={(e) => setCurrentPropDate(e.target.value)}
                      className="rounded-md border bg-background px-3 py-2 text-body-sm" style={{ borderColor: "var(--color-border)" }} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBMIT + SAVE */}
          {!isEditMode && (
            <div className="mt-6">
              <ClientPicker value={link} onChange={setLink} />
            </div>
          )}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="submit"
              disabled={!canSubmitSections || submitting}
              className="inline-flex h-[52px] flex-1 items-center justify-center rounded-md text-[16px] transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              style={{
                backgroundColor: canSubmitSections ? "#C81E1E" : "var(--color-border)",
                color: canSubmitSections ? "#0A0908" : "var(--color-text-tertiary)",
                fontWeight: 600,
                cursor: canSubmitSections && !submitting ? "pointer" : "not-allowed",
                opacity: submitting ? 0.7 : 1,
              }}
            >
              {submitting
                ? (isEditMode ? "Resubmitting…" : "Submitting…")
                : (isEditMode ? "Resubmit Amended Brief →" : "Submit Brief to Strategy Engine →")}
            </button>
            <button
              type="button"
              onClick={handleSaveBrief}
              disabled={!canSubmitSections || saving}
              className="inline-flex h-[52px] items-center justify-center rounded-md px-6 text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:w-auto"
              style={{
                border: "1px solid #C81E1E",
                color: canSubmitSections ? "#E5484D" : "var(--color-text-tertiary)",
                backgroundColor: "transparent",
                fontWeight: 600,
                cursor: canSubmitSections && !saving ? "pointer" : "not-allowed",
                opacity: saving ? 0.7 : 1,
              }}
              title="Save this brief to your library without starting a pipeline run"
            >
              {saving ? <><Spinner /> Saving…</> : "Save Brief"}
            </button>
          </div>

          <p
            className="text-body-sm mt-3 text-center"
            style={{ color: "#8B8680" }}
          >
            The Strategy Engine will assess your brief and begin processing. You
            will review the output before each major stage advances.
          </p>
          {submitError && (
            <p
              className="text-body-sm mt-3 text-center"
              style={{ color: "var(--color-destructive)" }}
            >
              {submitError}
            </p>
          )}
        </form>

        {/* OR DIVIDER */}
        <div className="my-10 flex items-center gap-4">
          <hr className="h-px flex-1 border-0 bg-border" />
          <span className="text-body-sm" style={{ color: "#8B8680" }}>
            OR
          </span>
          <hr className="h-px flex-1 border-0 bg-border" />
        </div>

        {/* LARGE UPLOAD ZONE */}
        <div
          onClick={() => altInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setAltDragging(true);
          }}
          onDragLeave={() => setAltDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setAltDragging(false);
            if (e.dataTransfer.files) addFiles(e.dataTransfer.files, "alt");
          }}
          className="flex cursor-pointer flex-col items-center text-center"
          style={{
            border: "2px dashed #1C1A18",
            borderRadius: 12,
            padding: 48,
            backgroundColor: altDragging ? "#0A0908" : "#1C1A18",
          }}
        >
          <BigUploadIcon />
          <h3
            className="text-h3 mt-4"
            style={{ color: "#EDE8E0" }}
          >
            Upload an existing brief, research document, or marketing plan
          </h3>
          <p
            className="mt-2 max-w-[520px]"
            style={{ color: "#8B8680", fontSize: 15, lineHeight: 1.55 }}
          >
            Upload any document and the Strategy Engine will extract the
            strategic inputs it needs. PDF, DOCX, PPTX, or TXT. Up to 50MB.
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              altInputRef.current?.click();
            }}
            style={{
              marginTop: 16,
              border: "1px solid #1C1A18",
              background: "transparent",
              color: "#EDE8E0",
              borderRadius: 8,
              padding: "10px 20px",
              fontWeight: 500,
              fontSize: 14,
            }}
          >
            Choose File
          </button>

          {altFile && (
            <div className="mt-5 text-center">
              <p
                className="text-body-sm"
                style={{ color: "#EDE8E0", fontWeight: 500 }}
              >
                {altFile.name} · {(altFile.size / 1024).toFixed(0)} KB
              </p>
              {altStatus === "reading" && (
                <p
                  className="text-body-sm mt-1 inline-flex items-center gap-2"
                  style={{ color: "#8B8680" }}
                >
                  <span
                    className="inline-block h-2 w-2 animate-pulse rounded-full"
                    style={{ backgroundColor: "#C81E1E" }}
                  />
                  Reading document…
                </p>
              )}
              {altStatus === "ready" && (
                <p className="text-body-sm mt-1" style={{ color: "#E5484D" }}>
                  Document received. The Strategy Engine will extract the
                  relevant strategic inputs.
                </p>
              )}
            </div>
          )}
        </div>
        <input
          ref={altInputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files, "alt");
            e.target.value = "";
          }}
        />

        <button
          type="button"
          onClick={handleSubmitAlt}
          disabled={!canSubmitAlt || submitting}
          className="mt-6 inline-flex h-[52px] w-full items-center justify-center rounded-md text-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          style={{
            backgroundColor: canSubmitAlt ? "#C81E1E" : "var(--color-border)",
            color: canSubmitAlt ? "#0A0908" : "var(--color-text-tertiary)",
            fontWeight: 600,
            cursor: canSubmitAlt && !submitting ? "pointer" : "not-allowed",
            opacity: submitting ? 0.7 : 1,
          }}
        >
          Submit Document to Strategy Engine →
        </button>

        <div className="mt-8 text-center">
          <Link
            to="/dashboard"
            className="text-body-sm text-text-secondary transition-colors hover:text-text-primary"
          >
            ← Back to dashboard
          </Link>
        </div>
      </main>
    </div>
  );
}

function HeaderField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="text-body-sm mb-2 block font-medium text-text-secondary">
        {label}
      </label>
      {children}
    </div>
  );
}

function SectionCard({
  section,
  open,
  onOpenChange,
  values,
  onChange,
  completed,
}: {
  section: Section;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  values: Record<string, string>;
  onChange: (k: string, v: string) => void;
  completed: boolean;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="rounded-lg"
      style={
        {
          backgroundColor: "var(--color-card-surface, var(--color-surface-2))",
          border: "1px solid var(--color-border)",
        } as React.CSSProperties
      }
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 p-6 text-left"
        >
          <div className="flex items-center gap-3">
            {section.tag === "essential" && <EssentialDot />}
            <h3 className="text-h3 text-text-primary">
              {section.num}. {section.title}
            </h3>
            {section.tag === "optional" && (
              <span
                className="rounded px-2 py-0.5 text-[11px] uppercase tracking-wide"
                style={{
                  backgroundColor: "var(--color-border)",
                  color: "var(--color-text-secondary)",
                }}
              >
                Optional
              </span>
            )}
            {completed && <CompletedDot />}
          </div>
          <ChevronDown
            size={18}
            className="shrink-0 text-text-secondary transition-transform"
            style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-6 pb-6">
          {section.fields.map((f, idx) => (
            <div key={f.key} className={idx === 0 ? "" : "mt-5"}>
              {f.label && (
                <label className="text-body-sm mb-1 block font-medium text-text-primary">
                  {f.label}
                </label>
              )}
              {(f.instruction || section.instruction) && (
                <p
                  className="mb-2"
                  style={INSTRUCTION_STYLE}
                >
                  {f.instruction || section.instruction}
                </p>
              )}
              {f.kind === "select" && f.options ? (
                <div
                  className="flex flex-col gap-2"
                  role="radiogroup"
                  aria-label={section.title}
                >
                  {f.options.map((opt) => {
                    const checked = values[f.key] === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => onChange(f.key, opt.value)}
                        className="flex w-full cursor-pointer items-start gap-3 rounded-md p-3 text-left transition-colors"
                        style={{
                          border: checked
                            ? "1px solid var(--color-primary)"
                            : "1px solid var(--color-border)",
                          backgroundColor: checked
                            ? "var(--color-primary-subtle)"
                            : "transparent",
                          boxShadow: checked
                            ? "0 0 0 1px var(--color-primary)"
                            : "none",
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                          style={{
                            border: checked
                              ? "2px solid var(--color-primary)"
                              : "2px solid var(--color-border-strong)",
                            backgroundColor: "transparent",
                          }}
                        >
                          {checked && (
                            <span
                              className="block h-2 w-2 rounded-full"
                              style={{ backgroundColor: "var(--color-primary)" }}
                            />
                          )}
                        </span>
                        <span className="flex-1">
                          <span className="text-body-sm block font-medium text-text-primary">
                            {opt.label}
                          </span>
                          <span
                            className="text-body-sm block"
                            style={{ color: "var(--color-text-secondary)" }}
                          >
                            {opt.description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  value={values[f.key] ?? ""}
                  onChange={(e) => onChange(f.key, e.target.value)}
                  className="input-base w-full resize-y"
                  style={{ minHeight: f.minHeight }}
                />
              )}
            </div>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function EssentialDot() {
  return (
    <span
      aria-label="Essential"
      title="Essential"
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ backgroundColor: "#C81E1E" }}
    />
  );
}

function CompletedDot() {
  return (
    <span
      aria-label="Completed"
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ backgroundColor: "#C81E1E" }}
    />
  );
}

function Legend() {
  return (
    <div className="flex items-center gap-4">
      <span
        className="text-body-sm inline-flex items-center gap-1.5"
        style={{ color: "var(--color-text-tertiary)" }}
      >
        <EssentialDot /> Essential
      </span>
      <span
        className="text-body-sm inline-flex items-center gap-1.5"
        style={{ color: "var(--color-text-tertiary)" }}
      >
        <CompletedDot /> Completed
      </span>
    </div>
  );
}

function UploadIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      style={{ color: "var(--color-text-tertiary)" }}
    >
      <path
        d="M10 13V3M10 3L6 7M10 3L14 7M3 14V16C3 16.5523 3.44772 17 4 17H16C16.5523 17 17 16.5523 17 16V14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BigUploadIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
      <path
        d="M16 21V5M16 5L9 12M16 5L23 12M5 23V26C5 26.8 5.7 27.5 6.5 27.5H25.5C26.3 27.5 27 26.8 27 26V23"
        stroke="#C81E1E"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EditRunDealPanel({ row }: { row: Record<string, unknown> }) {
  const isDeal = row.brief_type === "deal";
  const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
  const rows: [string, string][] = [
    ["Brief type", isDeal ? "Deal" : "Campaign"],
    ["Run type", row.run_mode === "diagnostic" ? "Diagnostic" : "Full"],
    ...(isDeal
      ? ([
          ["Transaction type", String(row.deal_transaction_type ?? "—")],
          ["Depth", String(row.deal_depth ?? "—")],
          ["Target brand(s)", list(row.deal_target_brands).join("; ") || "—"],
          ["Named competitors", list(row.deal_competitors).join("; ") || "—"],
          ["Decision questions", list(row.deal_decision_questions).map((q, i) => `${i + 1}. ${q}`).join("\n") || "—"],
          ["Decision date", String(row.deal_decision_date ?? "—")],
        ] as [string, string][])
      : []),
    ...(row.current_proposition
      ? ([[
          "Current proposition",
          `${row.current_proposition}${row.current_proposition_source ? ` — ${row.current_proposition_source}` : ""}${row.current_proposition_date ? `, ${row.current_proposition_date}` : ""}`,
        ]] as [string, string][])
      : []),
  ];
  return (
    <div className="mt-6 rounded-md border p-4" style={{ borderColor: "var(--color-border)" }} data-testid="edit-run-deal-panel">
      <p className="text-body-sm font-semibold">Brief type and deal fields</p>
      <p className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>
        Fixed for this run and kept unchanged when you resubmit.
      </p>
      <dl className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-body-sm" style={{ color: "var(--color-text-secondary)" }}>{k}</dt>
            <dd className="text-body-sm whitespace-pre-line">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
