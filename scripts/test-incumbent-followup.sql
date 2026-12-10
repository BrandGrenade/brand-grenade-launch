-- Follow-up of 10 Dec: word-for-word extraction, the confirmed statement as current proposition, assessment before lock,
-- handover of the decided proposition to Stage 13, the Stage 13 gate, and continue to creative (new version, lock exemption).
-- Self-rolling-back: no model calls, stage runs, or permanent records. Run through the migration tool;
-- it ends by raising INCUMBENT_FOLLOWUP_TEST_PASSED (or the first failed check), so nothing is applied.
DO $$
DECLARE run_id uuid := gen_random_uuid(); other_id uuid := gen_random_uuid(); owner_id uuid; admin_id uuid; doc_id uuid; rec_id uuid; did uuid; did2 uuid; job_id uuid; lease uuid := gen_random_uuid();
  stmt text := 'We make the everyday feel earned.'; rejected boolean; n integer; v integer; s public.sessions; p jsonb; mk jsonb; vd text; c_at timestamptz; rid uuid;
  answer jsonb := '{"f1":"A","f2":"B","f3":"C","f4":"D"}';
  base jsonb := '{"overall":{"position":"Viable everywhere","drafted":"Viable everywhere"}}';
  one jsonb := '[{"market":"Global","computed":"Keep","decided":"Keep"}]';
  inc jsonb; bad jsonb; scored jsonb;
  guard jsonb := '{"mode":"validate","constraints":[{"kind":"fix_first_execution","text":"Global: fix how it is expressed"}],"creative_direction":"Express the existing strategy","proposition":"We make the everyday feel earned.","verdict":"Keep"}';
BEGIN
 rid := run_id;
 SELECT user_id INTO owner_id FROM public.sessions x WHERE user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = x.user_id AND u.is_admin) LIMIT 1;
 IF owner_id IS NULL THEN SELECT user_id INTO owner_id FROM public.sessions WHERE user_id IS NOT NULL LIMIT 1; END IF;
 SELECT id INTO admin_id FROM public.users WHERE is_admin LIMIT 1;
 IF owner_id IS NULL OR admin_id IS NULL THEN RAISE EXCEPTION 'No fixture owner or admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
 inc := jsonb_build_object('blocked', false, 'source', 'incumbent', 'proposition', stmt, 'verdict', 'Keep', 'creative_direction', 'Express the existing strategy');

 -- 2. Extraction: every confirmed element is word for word; the statement under test is the proposition.
 INSERT INTO public.incumbent_documents (user_id, title, owner, document_date, file_name, file_hash, extracted_text)
 VALUES (owner_id, 'Brand platform 2025', 'Fixture client', '2025-03-01', 'platform.pdf', 'sha256:' || repeat('b', 64), 'Platform. We make the everyday   feel earned. Territory: the quiet pride of things kept. End.') RETURNING id INTO doc_id;
 rejected := false; BEGIN PERFORM public.bg_incumbent_confirm(doc_id, stmt, jsonb_build_object('proposition', stmt, 'territory', 'the proud quiet of things kept'), 'Brand platform', '{"kind":"global"}', '[]', '[]', false); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Reworded territory accepted'; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_confirm(doc_id, stmt, jsonb_build_object('proposition', 'the quiet pride of things kept.'), 'Brand platform', '{"kind":"global"}', '[]', '[]', false); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Statement differing from the confirmed proposition accepted'; END IF;
 rec_id := public.bg_incumbent_confirm(doc_id, stmt, jsonb_build_object('proposition', stmt, 'territory', 'the quiet pride of things kept.', 'positioning_statement', NULL), 'Brand platform', '{"kind":"global"}', '[{"market":"Global","enactment":"Unknown"}]', '[{"element":"proposition","reference":"page 1"}]', false);
 IF NOT EXISTS (SELECT 1 FROM public.incumbent_records WHERE id = rec_id AND structured->>'territory' = 'the quiet pride of things kept.' AND jsonb_typeof(structured->'positioning_statement') = 'null' AND source_references->0->>'reference' = 'page 1') THEN RAISE EXCEPTION 'Extraction, gap or references not stored as confirmed'; END IF;

 -- A Validate run's statement under test is fixed at the start: the confirmed statement must be that statement.
 -- (On Headroom and Turnaround it becomes the current proposition: exercised in the signed-in test runs.)
 INSERT INTO public.sessions (id, user_id, brand_name, category, brief_text, status, current_stage, run_mode, brief_type, validate_brief, current_proposition, stage_status)
 VALUES (other_id, owner_id, 'Transaction-only other-wording fixture', 'Test', 'Test', 'running', 9, 'diagnostic', 'campaign', jsonb_build_object('currentProposition', 'An older wording.'), 'An older wording.', 'complete:9'),
        (run_id, owner_id, 'Transaction-only follow-up fixture', 'Test', 'Test', 'running', 9, 'diagnostic', 'campaign', jsonb_build_object('currentProposition', stmt), stmt, 'complete:9');
 rejected := false; BEGIN PERFORM public.bg_incumbent_bind(rec_id, other_id); EXCEPTION WHEN raise_exception THEN rejected := SQLERRM LIKE 'On a Validate run%'; END;
 IF NOT rejected OR (SELECT current_proposition FROM public.sessions WHERE id = other_id) <> 'An older wording.' THEN RAISE EXCEPTION 'A Validate run accepted different wording'; END IF;
 PERFORM public.bg_incumbent_bind(rec_id, run_id);
 IF (SELECT current_proposition FROM public.sessions WHERE id = run_id) IS DISTINCT FROM stmt THEN RAISE EXCEPTION 'Run is not on the confirmed statement'; END IF;

 -- Assessment before lock: queued once, published without a version boundary or source binding.
 job_id := public.bg_incumbent_queue_assessment(run_id, owner_id, '{"evidence":[]}');
 IF public.bg_incumbent_queue_assessment(run_id, owner_id, '{}') IS DISTINCT FROM job_id THEN RAISE EXCEPTION 'Assessment queued twice'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.current_position_addon_jobs WHERE id = job_id AND entry_path = 'incumbent' AND proposition = stmt AND source_manifest->>'derivation_label' = 'Client-supplied' AND status = 'queued') THEN RAISE EXCEPTION 'Assessment job not queued for the confirmed statement'; END IF;
 scored := jsonb_build_object('status', 'scored', 'line', stmt, 'derivation_label', 'Client-supplied', 'is_current', true, 'excluded_from_selection', true);
 UPDATE public.current_position_addon_jobs SET status = 'running', lease_token = lease, lease_until = now() + interval '5 minutes', completed_stages = ARRAY['10','11','13'],
   results = jsonb_build_object('10', scored, '11', scored, '13', scored || '{"credibility":{"product_truth_alignment":{"score":7}}}') WHERE id = job_id;
 UPDATE public.sessions SET stage_10_output = 'Scored: BG one. BG two.', stage_12_output = 'Saved full set', current_stage = 12, stage_status = 'complete:12', selected_smp = 'BG one', selected_smp_field_name = 'Alpha', selection_source = 'CORE' WHERE id = run_id;
 v := public.bg_publish_current_position_addon(job_id, lease);
 IF v <> 1 OR EXISTS (SELECT 1 FROM public.run_output_versions rv WHERE rv.run_id = rid AND rv.field = '__current_position_addon_boundary') THEN RAISE EXCEPTION 'Assessment before lock changed the run version (%)', v; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_queue_assessment(run_id, gen_random_uuid(), '{}'); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Outsider queued an assessment'; END IF;

 -- Blind pick, then the Stage 13 gate: no Stage 13 before the verdict decision.
 PERFORM public.bg_confirm_checkpoint_c(run_id, answer, E'Selection Confirmed\n\nBG one\n\nRationale');
 SELECT checkpoint_c_confirmed_at INTO c_at FROM public.sessions WHERE id = run_id;
 rejected := false; BEGIN UPDATE public.sessions SET stage_13_output = 'Too early' WHERE id = run_id; EXCEPTION WHEN raise_exception THEN rejected := SQLERRM LIKE 'INCUMBENT_VERDICT_DECISION_REQUIRED%'; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Stage 13 ran before the verdict decision'; END IF;
 PERFORM public.bg_incumbent_reveal(run_id);

 -- 1. Handover: each verdict sends the right proposition; wrong ones are refused.
 bad := jsonb_build_array(
   base || jsonb_build_object('markets', one, 'proceeding', jsonb_build_object('blocked', false, 'source', 'bg_proposition', 'proposition', 'BG two')),
   base || jsonb_build_object('markets', '[{"market":"Global","computed":"Replace","decided":"Replace"}]'::jsonb, 'proceeding', inc),
   base || jsonb_build_object('markets', '[{"market":"Global","computed":"Replace","decided":"Replace"}]'::jsonb, 'proceeding', jsonb_build_object('blocked', false, 'source', 'bg_proposition', 'proposition', 'BG nine')),
   base || jsonb_build_object('markets', '[{"market":"Global","computed":"Insufficient evidence","decided":"Insufficient evidence"}]'::jsonb, 'proceeding', inc),
   base || jsonb_build_object('markets', one, 'proceeding', '{"blocked":true,"reason":"x"}'::jsonb),
   base || jsonb_build_object('markets', '[{"market":"Global","computed":"Keep","decided":"Keep"},{"market":"France","computed":"Replace","decided":"Replace"}]'::jsonb, 'proceeding', inc),
   base || jsonb_build_object('markets', one, 'proceeding', inc || '{"proposition":"We make every day feel earned."}'));
 FOR mk IN SELECT * FROM jsonb_array_elements(bad) LOOP
   rejected := false; BEGIN PERFORM public.bg_incumbent_decide(run_id, mk); EXCEPTION WHEN raise_exception THEN rejected := true; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Wrong handover accepted: % / %', mk->'markets', mk->'proceeding'; END IF;
 END LOOP;
 IF (SELECT selected_smp FROM public.sessions WHERE id = run_id) <> 'BG one' THEN RAISE EXCEPTION 'A refused decision changed the run'; END IF;
 -- Insufficient evidence: nothing goes forward until a choice is made, and Stage 13 stays off.
 did := public.bg_incumbent_decide(run_id, base || jsonb_build_object('markets', '[{"market":"Global","computed":"Insufficient evidence","decided":"Insufficient evidence"}]'::jsonb, 'proceeding', '{"blocked":true,"reason":"The reviewer must choose"}'::jsonb));
 UPDATE public.incumbent_decisions SET created_at = created_at - interval '1 second' WHERE session_id = run_id AND id <> did;
 rejected := false; BEGIN UPDATE public.sessions SET stage_13_output = 'Too early' WHERE id = run_id; EXCEPTION WHEN raise_exception THEN rejected := SQLERRM LIKE 'INCUMBENT_PROPOSITION_NOT_CHOSEN%'; END;
 IF NOT rejected OR (SELECT selected_smp FROM public.sessions WHERE id = run_id) <> 'BG one' THEN RAISE EXCEPTION 'Stage 13 ran, or the run moved, with no proposition chosen'; END IF;
 -- Replace: the approved alternative goes forward; the blind pick is kept as a finding and the checkpoint stays confirmed.
 did := public.bg_incumbent_decide(run_id, base || jsonb_build_object('markets', '[{"market":"Global","computed":"Keep","decided":"Replace","reason":"Alternative is stronger"}]'::jsonb, 'proceeding', jsonb_build_object('blocked', false, 'source', 'bg_proposition', 'proposition', 'BG two', 'field_name', 'Beta', 'verdict', 'Replace')));
 UPDATE public.incumbent_decisions SET created_at = created_at - interval '1 second' WHERE session_id = run_id AND id <> did;
 SELECT * INTO s FROM public.sessions WHERE id = run_id;
 IF s.selected_smp <> 'BG two' OR s.selected_smp_field_name <> 'Beta' OR s.selection_source <> 'verdict_decision' OR NOT s.checkpoint_c_confirmed OR s.checkpoint_c_confirmed_at IS DISTINCT FROM c_at THEN RAISE EXCEPTION 'Replace did not hand over the approved alternative (%)', s.selected_smp; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.selection_versions WHERE session_id = run_id AND selected_smp = 'BG one' AND reason LIKE 'Blind selection kept%') THEN RAISE EXCEPTION 'Blind pick not kept in the selection history'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.incumbent_decisions WHERE id = did AND payload->>'blind_pick' = 'BG one' AND (payload->>'blind_pick_differs_from_proceeding')::boolean AND (payload->>'selection_confirmed_at')::timestamptz = c_at) THEN RAISE EXCEPTION 'Decision did not record the blind pick against the proposition going forward'; END IF;
 -- Markets that differ: an explicit choice with a reason.
 did := public.bg_incumbent_decide(run_id, base || jsonb_build_object('markets', '[{"market":"Global","computed":"Keep","decided":"Keep"},{"market":"France","computed":"Replace","decided":"Replace"}]'::jsonb, 'proceeding', inc || '{"choice_reason":"Largest market holds"}'));
 UPDATE public.incumbent_decisions SET created_at = created_at - interval '1 second' WHERE session_id = run_id AND id <> did;
 IF (SELECT selected_smp FROM public.sessions WHERE id = run_id) <> stmt OR NOT (SELECT (payload->>'markets_differ')::boolean FROM public.incumbent_decisions WHERE id = did) THEN RAISE EXCEPTION 'Explicit choice across differing markets not applied'; END IF;
 -- Keep, Re-enact, Reactivate and Refresh send the existing strategy, whatever was picked blind.
 FOREACH vd IN ARRAY ARRAY['Re-enact', 'Reactivate', 'Refresh', 'Keep'] LOOP
   UPDATE public.sessions SET selected_smp = 'BG one', version_actor = owner_id WHERE id = run_id AND false;
   did := public.bg_incumbent_decide(run_id, base || jsonb_build_object('markets', jsonb_build_array(jsonb_build_object('market', 'Global', 'computed', vd, 'decided', vd)), 'proceeding', inc || jsonb_build_object('verdict', vd)));
   UPDATE public.incumbent_decisions SET created_at = created_at - interval '1 second' WHERE session_id = run_id AND id <> did;
   SELECT * INTO s FROM public.sessions WHERE id = run_id;
   IF s.selected_smp <> stmt OR s.selected_smp_field_name <> 'Existing strategy' OR NOT s.checkpoint_c_confirmed THEN RAISE EXCEPTION '% did not send the existing strategy forward', vd; END IF;
 END LOOP;

 -- Stage 13 now runs, on the decided proposition; the Validate run locks and the document goes.
 UPDATE public.sessions SET stage_13_output = 'Saved verdict', stage_status = 'complete:13' WHERE id = run_id;
 SELECT * INTO s FROM public.sessions WHERE id = run_id;
 IF s.locked_at IS NULL OR s.selected_smp <> stmt THEN RAISE EXCEPTION 'Stage 13 did not complete on the decided proposition'; END IF;
 IF EXISTS (SELECT 1 FROM public.incumbent_documents WHERE id = doc_id) OR NOT EXISTS (SELECT 1 FROM public.incumbent_records WHERE id = rec_id AND statement = stmt AND document_deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Retention at lock failed'; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_decide(run_id, base || jsonb_build_object('markets', one, 'proceeding', inc)); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Verdict decision changed after Stage 13'; END IF;

 -- 3. Continue to creative: Admin only, warning acknowledged, new version, recorded once.
 rejected := false; BEGIN PERFORM public.bg_incumbent_continue_to_creative_v2(run_id, gen_random_uuid(), NULL, guard, NULL, false); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Non-admin continued to creative'; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_continue_to_creative_v2(run_id, admin_id, NULL, guard, 'Creative will not fix: price', false); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Continued without acknowledging the warning'; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_continue_to_creative_v2(run_id, admin_id, NULL, '{}', NULL, false); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Continued without the constraints carried forward'; END IF;
 IF public.bg_creative_continued(run_id) THEN RAISE EXCEPTION 'Run marked continued before an Admin continued it'; END IF;
 rejected := false; BEGIN UPDATE public.sessions SET stage_13b_output = 'Creative text' WHERE id = run_id; EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Creative stage written on a locked run that was not continued'; END IF;
 -- A locked run without a continuation is exactly as before: no creative stage (above), and no movement.
 UPDATE public.sessions SET current_stage = 14, stage_status = 'running:14' WHERE id = run_id;
 IF (SELECT current_stage FROM public.sessions WHERE id = run_id) <> 12 OR (SELECT stage_status FROM public.sessions WHERE id = run_id) <> 'complete:13' THEN RAISE EXCEPTION 'Locked run moved past Stage 13 without a continuation'; END IF;
 did := public.bg_incumbent_continue_to_creative_v2(run_id, admin_id, 'Client asked for creative', guard, 'Creative will not fix: price', true);
 did2 := public.bg_incumbent_continue_to_creative_v2(run_id, admin_id, 'Again', guard, NULL, false);
 SELECT payload INTO p FROM public.incumbent_decisions WHERE id = did;
 IF did IS DISTINCT FROM did2 OR (p->>'new_version')::integer <> (p->>'original_version')::integer + 1 OR NOT (p->>'continued_anyway')::boolean OR p->>'warning' <> 'Creative will not fix: price' OR p->>'continued_by' <> admin_id::text
    OR jsonb_array_length(p->'guardrails'->'constraints') <> 1 OR p->>'proposition' <> stmt OR p->>'creative_direction' <> 'Express the existing strategy' THEN RAISE EXCEPTION 'Continuation not recorded once with its version, constraints and warning: %', p; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.run_output_versions rv WHERE rv.run_id = rid AND rv.field = '__creative_continuation_boundary') OR NOT public.bg_creative_continued(run_id) THEN RAISE EXCEPTION 'No new version recorded for the creative stages'; END IF;

 -- On the continued run only the creative stages open; the analysis stays locked.
 UPDATE public.sessions SET stage_13b_output = 'Creative text', stage_status = 'complete:13B', current_stage = 14 WHERE id = run_id;
 SELECT * INTO s FROM public.sessions WHERE id = run_id;
 IF s.stage_13b_output IS DISTINCT FROM 'Creative text' OR s.stage_status <> 'complete:13B' OR s.current_stage <> 14 OR s.locked_at IS NULL THEN RAISE EXCEPTION 'Creative stage did not save on the continued run (% / %)', s.stage_status, s.current_stage; END IF;
 rejected := false; BEGIN UPDATE public.sessions SET stage_11_output = 'Changed' WHERE id = run_id; EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Stage 11 changed on a continued run'; END IF;
 rejected := false; BEGIN UPDATE public.sessions SET stage_13_output = 'Changed' WHERE id = run_id; EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Stage 13 changed on a continued run'; END IF;
 rejected := false; BEGIN UPDATE public.sessions SET selected_smp = 'BG one' WHERE id = run_id; EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Selection changed on a continued run'; END IF;

 RAISE EXCEPTION 'INCUMBENT_FOLLOWUP_TEST_PASSED: word-for-word elements and references, Validate statement fixed at the start, assessment before lock without a version change, Stage 13 gate, handover for every verdict with the blind pick kept as a finding, retention at lock, Admin-only continue to creative with warning and constraints under a new version, creative stages open only on a continued run, locked runs without one unchanged.';
END $$;
