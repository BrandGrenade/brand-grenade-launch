# Roadmap — Partner Hub structured evidence (27 Oct 2026)

## Existing strategy as a contender + continue to creative (brief v5) — 10 Dec 2026
- [x] Pure rules, outputs, report builder and Stage 15 adapter definitions with tests (src/lib/incumbent).
- [x] 10 Dec decisions applied: Validate's minimum-standard rule and 10-point margin (one logic, one constant); brand fit saved before the verdict decision (database rule); report states 3 of 9 checks and lists the 6 not assessable; research-pack import with manual entry kept; who/when recorded at confirmation; continue to creative Admin only.
- [x] Records applied (migrations 0062–0064) and rollback-only database test passed (scripts/test-incumbent-records.sql). Checkpoint C is allowed on a Validate run only when it has a confirmed existing strategy.
- [x] Stage 12 cards follow a recorded random order for ALL runs (behaviour change); the existing strategy appears as one more card.
- [x] Assembly on read, server reads, execution-rating call, access-point outputs (incumbent.* and stage16.strategy_verdict, listed as a Hub document), Executive Summary added field, run-page screen (confirm, evidence, reveal, verdict decision, report download, Admin-only continue).
- [x] Sample Strategy Verdict Report from Marlowe Motor Company test data sent (Files).
- [ ] Not exercised in the running app: no signed-in end-to-end pass on a test run (upload, confirm, import, rating call, reveal, decision, download, Hub read). Not published.
- [ ] Handover to Stage 13 of the proposition going forward when it differs from the blind pick (Validate runs refuse reselection today); the decision is recorded, Stage 13 still runs on the blind pick.
- [ ] Continue to creative records the Admin decision only: creative stages, new run version, guardrails block, added Stage 15 check and Turnaround warning are not switched on (Validate/Headroom/Turnaround runs still stop at Stage 13 and lock).
- [ ] Confirmation sits on the run page, not Briefing Room Step 6; the run's current proposition must already be the exact statement. Headroom band and Turnaround demand/fix-first sections are supported by the report builder but not yet fed from saved records.
- [ ] Research-pack column names are assumed (no pack file in the project): confirm against a real pack.
- Kept discrepancies: no Strategist role (Admin only); no stored run_version (derived); Stage 12 output text still carries its old "Randomisation Confirmed" line; Validate itself still returns an unresolved-rule error (or Refresh on another reason) when the minimum standards are met but a core pressure test cracks, where the Incumbent returns Replace as decided.

## Four deferred selection fixes — 27 Nov 2026
- [x] Version the Headroom/Turnaround summary after a changed Stage 12 selection and Stage 13 completion; mark the prior summary out of date meanwhile.
- [x] Refresh opens the run's current stage; Retry appears only when it can succeed.
- [x] Keep stage10_selected and run version aligned with the latest confirmed selection while retaining history.
- [ ] Regenerate only the derived Headroom summary for 06134f96-23c8-43cb-9b5d-5fcfc609964f at v12; no stage rerun or decision/approval change. Blocked: repeated publishes still serve the previous release on the live domain; an early queue hit that old release and its incorrect derived v12 row remains preserved, not accepted. Preview correctly marks it out of date.
- [ ] Live-check corrected summary v12 names "Everything fitted is yours" after deployment. Compilation and all 764 tests passed; preview reload landing and stale-summary checks passed. Session fingerprint c53bdbd69529e85deab53418027b4279 stayed unchanged after the early derived write.

## Fix pack: selection, navigation, held items — 25 Nov 2026
- [x] Reselection UI and append-only reset history added; non-Validate diagnostic sign-off lock implemented; Headroom 06134f96 auto-lock lifted. Its saved scores, outputs and confirmed choice are retained.
- [x] Single selection wording, LOC label, new-run-only Stage 18 code verdict, Hub /80 description, atomic/idempotent Checkpoint C and stale-selection guards implemented. Transaction-only database checks passed and rolled back.
- [x] 756 tests passed; compilation clean. Preview opened saved Stage 12 without making a new choice. Document-generation function has no app callers; documents use Stage 16 and Deliverables assembly.
- [x] Final preview Stage 12 check showed 5 CORE cards with saved Stage 11 verdicts and 7 LOC cards with the required label; no new selection, approval, earlier-stage retry or model call was made.
- [ ] Refresh/current-stage versus saved-view intent still fails acceptance: refreshing the explicit Stage 12 link stays at Stage 12 rather than resuming Stage 13.
- [ ] System-wide acceptance: close audit gaps in stale-tab confirmation, selection/version fencing, LOC/Phase 2 retry notes and locked controls; verify full proposition set without changing the current choice.
- [ ] Publish only after all acceptance checks pass, then verify 06134f96 live. No publication has occurred for this fix pack.

## LOC mode stop rule — 25 Nov 2026
- [x] Audited generation, abstraction, anchoring, validation, Pipeline/LOC retry surfaces, numeric upstream guard, navigation and database Stage 13 guard. LOC feeds Stage 9 in both modes and precedes Checkpoint B; excluded steps show plain rules without Retry.
- [x] 714 tests / 87 files passed; compilation clean; published. Live selective retry on Headroom 06134f96 saved 13/13 successful engines, zero failures; refreshed screen showed Complete and all 13 outputs. Protected fingerprints unchanged for Headroom and untouched Turnaround; no checkpoint approvals or later stages ran.

## Mode-aware run links — 25 Nov 2026
- [x] Correct all-mode landings and exclude unavailable stages; add opt-in test-run listing without changing reports. Checked Pipeline, legacy Detonation, canonical/access links, register links, Creative steps and existing worker/database mode guards; no record or permission changes.
- [x] 708 tests / 86 files passed, compilation clean; published and authenticated live checks confirmed both legacy links open Stage 1 “Awaiting review”. Test switch off by default, both test records visible when on; no approvals or stage executions.

## Headroom / Turnaround / modelled change — 25 Nov 2026
- [x] Durable supervisor recovery, atomic publication and child-job reuse; two real append-only Infiniti projections read back, Jaguar named missing-baseline response; baseline unchanged.
- [x] General mode worker safeguards, saved-evidence reference validation, permanent-error stop and spaced retries implemented; full mode execution awaits human checkpoints.
- [x] Twelve published/preview Hub reads match excluding metadata/request timestamps; 687 tests / 86 files and four rollback-only database tests passed; compilation clean. Five protected fingerprints unchanged; temporary key revoked, live HTTP 401. Not published.
- [x] Headroom 06134f96 and Turnaround e2d7fb33 saved Stage 1, marked tests, stopped before Checkpoint A; refreshed both, no approvals or Stage 2 output.
- [ ] Full end-to-end mode and Hub review — blocked on Adrian's checkpoint decisions; modes stay Built, not Live.

## Hub foundations v3 — 24 Nov 2026
- [x] Metadata 1.0 on get_output and new requests; brand × market reads; portfolio batch with resume/explicit retry; change.*; stage10_selected; stage18 max (null, not set in code).
- [x] 592 tests / 82 files; local before/after Hub reads identical apart from metadata; JLR fingerprints unchanged.
- [x] Published; live Hub reads identical apart from metadata (one of six live run_manifest calls hit the 20s deadline, then 5/5 identical at 10–18s); new requests verified live; temporary key revoked.

## Canonical run links — 16 Nov 2026
- [x] Creative ID is an offline stimulus run linked to 3470f1ad, not a session. Briefing ID is a saved brief, not a workspace; unhandled load rejection caused spinner. JLR fingerprint unchanged.
- [x] Canonical /runs/$runId read-only Room views, absolute access open_url and saved-stage URLs; legacy brief, creative, briefing and synthesiser redirects.
- [x] Admin-only per-client browser link check: iframe confirms rendered run identity, not just HTTP 200; route and authorization tests.
- [x] 577 tests / 81 files passed, build OK; authenticated preview check passed 36/36 JLR records, legacy redirects, latest Stage 22, direct Stage 18, missing workspace error and signed-out refusal. Not published; live deployment unverified.

## Executive Summary follow-up — 2 Nov 2026
- [x] Audit: v1 has no Copy Nothing baseline; v2 saved 68/90, v3 saved 68.5/90; both assessments contain six comparators, prior summary capped at five.
- [x] Correct Validate challenge/reasons/comparators/proposition-specific Brand World, full-run ordering, sentence integrity and proposed creative labels; eight new tests.
- [x] Existing test_copy_of marker drives test metadata and separate test_runs; live production JLR list contains only 3470f1ad v97; explicit copy reads remain test.
- [x] 546 tests / 78 files passed, build OK, published and both live summaries retrieved (590/525 words), zero banned-word hits/no truncation. Both session fingerprints unchanged; temporary keys revoked; full report supplied.

## Executive Summary (register #41) — 2 Nov 2026
- [x] Deterministic nine-section assembly, gates, Diagnostic/Validate variants, access contract, Deliverables export, tests.
- [x] Published; live access-point reads for JLR v97 (full, 574 words) and test copy v3 (validate, 479 words); Deliverables download checked live; JLR fingerprint unchanged.

## Validate mode v1 — 30 Oct 2026
- [x] 2 Nov rule change: three proposition sources (Client-supplied / Owner-stated (public) with source+date+quote / BG-derived); only BG-derived or missing → INSUFFICIENT EVIDENCE; owner-stated carries client-confirmation gap and note on all four outputs. 529 tests; published; live test copy v3 → REFRESH.
- [x] Prep: checkpoint name, claim source dates, Deal null checks, Stage 10 comments/architecture rule; automated regression suite passes.
- [x] Mode field (Campaign/Deal/Validate) fixed at start; Validate runs follow the Diagnostic path with comparator labels, auto-queued baseline on lock, and completion only once the four outputs save. Not yet exercised end to end on a real new run.
- [x] General add-on for any client/run/brand (2 Nov): live JLR on test copy → v2, INSUFFICIENT EVIDENCE (BG-derived proposition), best comparator 70.5 vs 68.
- [x] Shared deterministic verdict and four versioned access contracts/builders; saved-baseline add-on verified in preview, exact-version source checks and append-only revisions.
- [x] 517 tests incl. real-route parity and comparator tests; JLR fingerprint unchanged (excluding the new empty Validate field).
- [x] Infiniti v97 add-on live verification (1 Nov): published after 511 tests passed; live verdict INSUFFICIENT EVIDENCE; all four validate.* outputs structured via live access point; temp key revoked; JLR session fingerprint unchanged.
- [x] Apply clarified verdicts: missing saved alternative comparison → INSUFFICIENT EVIDENCE with named missing comparison; floor breach without fatal T1–T4 crack → REFRESH with floor scores and Stage 11 results; retain named errors/evidence for every other uncovered combination. 511 tests pass; publication remains withheld pending the incomplete new-run and generalized-job paths.

## Creative Engine test resumption — 29 Oct 2026
- [x] Current repair: copy-only output supersession, literal sentence retries, preserved-field snapshots/comparison and leased claims implemented; stress adapters exercised on copy, amendment/Gate Two rerun completed; 477 tests passed, no publication.
- [x] Retrieve saved Anthropic credit error; one small call each to the existing Sonnet and Opus models succeeded.
- [x] Resume only Creative Engine Test (copy of JLR) through its UI; refresh mid-job verified saved channel progress.
- [x] Completed fidelity checks, recorded two noted-issue decisions with user/time/reason, ran a nine-channel amendment and rebuilt registry v2 (24 active, 20 retired retained); refreshed both jobs.
- [x] Ran full suite: 471 tests passed, build OK. Withheld publication: end-to-end requirements did not all pass.
- [x] Stale approvals repaired: historical Podcast/Outdoor notes superseded; Podcast forced 4/10 with two retries blocked Gate Two until a fresh note at 04:15:59 UTC; confirmed 04:16:11 UTC.
- [x] All nine final prompts contain the exact required sentence; all nine unmentioned saved-field comparisons show no loss. Owner CRM placement restored from saved prior text and remains unchanged.
- [x] Explicit copy-only stress adapter: unreadable output attempted three times then named Retail error; two simultaneous database claims yielded one worker and one fenced deterministic output save, unchanged output. No extra paid model call in stress adapter.
- [x] Original JLR session fingerprint unchanged; JLR orchestration last updated 26 Oct. Test driver idle with no work remaining. Usage recorded: 25 completed Opus fidelity calls plus two probes (29 input / 9 output probe tokens); standard orchestration caller discards usage, so exact account credits/cost unavailable.
- [x] Publish nothing as instructed for repair task; final copy complete/idle, JLR fingerprint unchanged. Stopped.

## Two repairs — 28 Oct 2026
- [x] Saved valuation Brief revision 2 at v97 with validated Infiniti Stage 10/11/13 assessments and saved Jaguar comparison; entire sessions row byte-identical, v96 retained.
- [x] New Synthesiser saves one exact claim with combined headings and idempotent retries. Existing access responses group claims and retain all source/category occurrences; stored 329 rows unchanged.
- [x] 464 tests passed; clean preview build, basic security checks clear. Published and verified actual live Deliverables download plus Hub v96 (28,460 chars, 6.081s), v97 (47,723 chars, 2.900s), Room 00 (215 unique claims/evidence, 1.733s). Temporary verification keys revoked; stopped.

Previous Stage 16/22 work completed and verified in the preceding conversation.

1. [x] Diagnose and report missing JLR structured records before changes.
2. [x] Reconstruct structured Stage 10/11/13 and Stage 12 from version-matched saved outputs in access responses, without running stages or editing locked session content.
3. [x] Add reliable structured save retry and recorded platform errors; regression tests.
4. [x] Call list_runs and actual preview HTTP access point for JLR v96; all five outputs structured, Stage 11 has all eight tests, unchanged session row. Stage 12 schema in docs/hub-structured-evidence.md.
5. [x] Published with authorization; actual live HTTP list_runs returned JLR v96 and all five get_output responses were structured (Stage 10: six candidates; Stage 11: six blocks, each with eight tests; Stage 12: four cards). All 415 tests passed; JLR row unchanged; temporary verification key revoked.

## Infiniti current-position add-on

- [x] Checked existing runners and live controls: JLR is locked, the access version is 96, Stage 11/13 baselines are Deal-only, and historical null values need explicit preservation. Existing runners cannot safely perform this add-on.
- [x] Checked the named research: saved Infiniti audience claims cite September 2021 and the experience refresh cites 2023, but source_date fields are null; neither is a verified current brand proposition. Minimum new assessment work is baseline-only 10/11/13, using Infiniti rather than Jaguar evidence.
- [x] Approval received to build, test, publish and verify without further confirmation, conditional on sufficient proposition evidence; complete the evidence gate first.
- [x] Evidence gate: Lab v1 explicitly describes Infiniti's existing positioning as Japanese precision/omotenashi hospitality; combine this with dated 2023 experience refresh and 2021 audience evidence as BG-derived, unverified, with unknown publication dates retained.
- [x] Implemented private version-aware baseline jobs and Hub responses; 454 automated tests passed, basic security check clear. All 3 assessments saved with raw attempts and schema retry errors retained.
- [x] Published and checked all 16 actual live HTTP responses at v96/v97. v96 baseline outputs remain not_produced; v97 baseline outputs structured; original Stage 9/10/11/12/13 content identical excluding the explicitly added baseline. Database fingerprint confirms every session field and lock unchanged. All temporary verification keys revoked.

## Current-position label follow-up — 17 Dec 2026
- [x] Correct new current-position record labels and read-only labels served for existing records; preserve locked rows.
- [x] Correct the run-page source label; 998 tests pass and the real panel passes Marlowe-only browser checks for client, owner-public and BG-analysis sources. Three named General Pants rows have identical before/after fingerprints.
- [x] Request publication of the two label-only changes after final checks; deployment completion is not yet confirmed.
