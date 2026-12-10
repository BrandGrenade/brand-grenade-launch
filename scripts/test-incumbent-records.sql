-- Existing strategy as a contender + recorded Stage 12 card order.
-- Self-rolling-back: no model calls, stage runs, or permanent records. Run through the migration tool;
-- it ends by raising INCUMBENT_RECORDS_TEST_PASSED (or the first failed check), so nothing is applied.
DO $$
DECLARE run_id uuid := gen_random_uuid(); plain_id uuid := gen_random_uuid(); owner_id uuid; admin_id uuid; outsider uuid := gen_random_uuid(); doc_id uuid; rec_id uuid; did uuid; did2 uuid;
  stmt text := 'We make the everyday feel earned.'; o1 jsonb; o2 jsonb; rev jsonb; rejected boolean; n integer;
  answer jsonb := '{"f1":"A","f2":"B","f3":"C","f4":"D"}';
  decision jsonb := '{"markets":[{"market":"UK","computed":"Keep","decided":"Keep"}],"overall":{"position":"Viable everywhere","drafted":"Viable everywhere"},"governing_verdict":"Keep","proceeding":{"blocked":false,"source":"incumbent","proposition":"We make the everyday feel earned.","creative_direction":"Express the existing strategy"}}';
BEGIN
 SELECT user_id INTO owner_id FROM public.sessions s WHERE user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = s.user_id AND u.is_admin) LIMIT 1;
 IF owner_id IS NULL THEN SELECT user_id INTO owner_id FROM public.sessions WHERE user_id IS NOT NULL LIMIT 1; END IF;
 SELECT id INTO admin_id FROM public.users WHERE is_admin LIMIT 1;
 IF owner_id IS NULL OR admin_id IS NULL THEN RAISE EXCEPTION 'No fixture owner or admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);

 -- Document, then confirmation: level, word-for-word and who/when.
 INSERT INTO public.incumbent_documents (user_id, title, owner, document_date, file_name, file_hash, extracted_text)
 VALUES (owner_id, 'Brand strategy 2025', 'Fixture client', '2025-03-01', 'strategy.pdf', 'sha256:' || repeat('a', 64), 'Intro text. We make the everyday   feel earned. Closing text.') RETURNING id INTO doc_id;
 rejected := false; BEGIN PERFORM public.bg_incumbent_confirm(doc_id, stmt, '{}', 'Tagline', '{"kind":"global"}', '[]', '[]', false); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Tagline accepted as the existing strategy'; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_confirm(doc_id, 'We make every day feel earned.', '{}', 'Brand positioning', '{"kind":"global"}', '[]', '[]', false); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Reworded statement accepted'; END IF;
 rec_id := public.bg_incumbent_confirm(doc_id, stmt, '{"proposition":"We make the everyday feel earned."}', 'Brand positioning', '{"kind":"markets","markets":["UK"]}', '[{"market":"UK","enactment":"Fully used"}]', '[]', false);
 IF NOT EXISTS (SELECT 1 FROM public.incumbent_records WHERE id = rec_id AND confirmed_by = owner_id AND confirmed_at IS NOT NULL AND citation->>'title' = 'Brand strategy 2025') THEN RAISE EXCEPTION 'Confirmation did not record who and when'; END IF;
 rejected := false; BEGIN UPDATE public.incumbent_records SET statement = 'Changed' WHERE id = rec_id; EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Confirmed statement was changed'; END IF;
 rejected := false; BEGIN DELETE FROM public.incumbent_records WHERE id = rec_id; EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Confirmed record was deleted'; END IF;

 -- Run and binding.
 INSERT INTO public.sessions (id, user_id, brand_name, category, brief_text, status, current_stage, run_mode, brief_type, validate_brief, current_proposition, stage_12_output, stage_status)
 VALUES (run_id, owner_id, 'Transaction-only incumbent fixture', 'Test', 'Test', 'running', 12, 'diagnostic', 'campaign', jsonb_build_object('currentProposition', stmt), stmt, 'Saved full set', 'complete:12');
 -- A Validate run with no existing strategy under test still has no selection checkpoint.
 INSERT INTO public.sessions (id, user_id, brand_name, category, brief_text, status, current_stage, run_mode, brief_type, validate_brief, current_proposition, selected_smp, selected_smp_field_name, selection_source, stage_12_output, stage_status)
 VALUES (plain_id, owner_id, 'Transaction-only plain Validate fixture', 'Test', 'Test', 'running', 12, 'diagnostic', 'campaign', jsonb_build_object('currentProposition', stmt), stmt, 'BG one', 'Alpha', 'CORE', 'Saved full set', 'complete:12');
 rejected := false; BEGIN PERFORM public.bg_confirm_checkpoint_c(plain_id, answer, E'Selection Confirmed\n\nBG one\n\nRationale'); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Plain Validate run accepted a selection checkpoint'; END IF;
 PERFORM public.bg_incumbent_bind(rec_id, run_id);
 PERFORM public.bg_incumbent_bind(rec_id, run_id);
 IF NOT EXISTS (SELECT 1 FROM public.incumbent_documents WHERE id = doc_id AND session_id = run_id) THEN RAISE EXCEPTION 'Document not bound to the run'; END IF;

 -- Stage 12 card order: recorded once, stable, complete.
 o1 := public.bg_stage12_card_order(run_id, ARRAY['a','b','c','d','e','f','g','h']);
 o2 := public.bg_stage12_card_order(run_id, ARRAY['h','g','f','e','d','c','b','a']);
 IF o1 IS DISTINCT FROM o2 OR jsonb_array_length(o1) <> 8 THEN RAISE EXCEPTION 'Card order not stable or incomplete'; END IF;
 SELECT count(*) INTO n FROM public.stage12_card_orders WHERE session_id = run_id;
 IF n <> 1 THEN RAISE EXCEPTION 'Card order recorded % times, expected 1', n; END IF;
 SELECT count(DISTINCT public.bg_stage12_card_order(run_id, ARRAY['a','b','c','d','e','f','g','h', i::text])::text) INTO n FROM generate_series(1, 12) i;
 IF n < 2 THEN RAISE EXCEPTION 'Card order is not random across card sets'; END IF;
 rejected := false; BEGIN PERFORM public.bg_stage12_card_order(run_id, ARRAY['a','a']); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Duplicate card keys accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub', outsider::text, true);
 rejected := false; BEGIN PERFORM public.bg_stage12_card_order(run_id, ARRAY['a','b']); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Outsider obtained a card order'; END IF;
 PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);

 -- Items: manual and research-pack rows; a source address is required.
 INSERT INTO public.incumbent_market_items (record_id, ref, market, channel, published_on, url, retrieved_on, element, stance, claim, label, created_by)
 VALUES (rec_id, 'M-1', 'UK', 'website', '2025-05-01', 'https://example.com/1', '2026-12-01', 'proposition', 'supports', 'Homepage line', 'verified', owner_id);
 INSERT INTO public.incumbent_market_items (record_id, ref, market, channel, published_on, url, retrieved_on, element, stance, claim, label, evidence_type, origin, created_by)
 VALUES (rec_id, 'P-1', 'UK', 'press', '2025-06-01', 'https://example.com/2', '2026-12-01', 'territory', 'contradicts', 'Press line', 'unverified', 'press article', 'pack', owner_id);
 rejected := false; BEGIN INSERT INTO public.incumbent_market_items (record_id, ref, market, channel, published_on, url, retrieved_on, element, stance, claim, label, created_by) VALUES (rec_id, 'M-2', 'UK', 'website', '2025-05-01', 'not a link', '2026-12-01', 'proposition', 'supports', 'x', 'verified', owner_id); EXCEPTION WHEN check_violation THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Item without a source address accepted'; END IF;

 -- Order: blind pick, then reveal, then verdict decision.
 rejected := false; BEGIN PERFORM public.bg_incumbent_reveal(run_id); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Reveal allowed before the blind selection'; END IF;
 UPDATE public.sessions SET selected_smp = 'BG one', selected_smp_field_name = 'Alpha', selection_source = 'CORE' WHERE id = run_id;
 PERFORM public.bg_confirm_checkpoint_c(run_id, answer, E'Selection Confirmed\n\nBG one\n\nRationale');
 rejected := false; BEGIN PERFORM public.bg_incumbent_decide(run_id, decision); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Verdict decision allowed before the reveal'; END IF;
 rev := public.bg_incumbent_reveal(run_id);
 IF (rev->>'was_incumbent')::boolean OR rev->>'incumbent_statement' <> stmt THEN RAISE EXCEPTION 'Reveal recorded the wrong pick'; END IF;
 PERFORM public.bg_incumbent_reveal(run_id);
 SELECT count(*) INTO n FROM public.incumbent_decisions WHERE session_id = run_id AND kind = 'reveal';
 IF n <> 1 THEN RAISE EXCEPTION 'Reveal recorded % times, expected 1', n; END IF;
 -- Brand fit on the existing strategy must be saved before the verdict decision.
 rejected := false; BEGIN PERFORM public.bg_incumbent_decide(run_id, decision); EXCEPTION WHEN raise_exception THEN rejected := SQLERRM LIKE '%brand-fit check%'; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Verdict decision allowed before the brand-fit check'; END IF;
 INSERT INTO public.current_position_addon_jobs (session_id, source_version, published_version, status, actor_id, proposition, source_manifest, source_fingerprint, results, completed_stages, completed_at)
 VALUES (run_id, 1, 1, 'complete', owner_id, stmt, '{"subject_brand":"Fixture"}', 'fixture', '{"13":{"credibility":{"product_truth_alignment":{"score":7}}}}', ARRAY['10','11','13'], now());
 rejected := false; BEGIN PERFORM public.bg_incumbent_decide(run_id, jsonb_set(decision, '{markets,0,decided}', '"Replace"')); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Override without a reason accepted'; END IF;

 -- Continue to creative: needs a verdict decision, and an Admin.
 PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
 rejected := false; BEGIN PERFORM public.bg_incumbent_continue_to_creative(run_id, NULL); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Continue to creative allowed before the verdict decision'; END IF;
 PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
 did := public.bg_incumbent_decide(run_id, decision);
 IF NOT EXISTS (SELECT 1 FROM public.incumbent_decisions WHERE id = did AND payload->>'decided_by' = owner_id::text AND (payload->>'blind_pick_differs_from_proceeding')::boolean) THEN RAISE EXCEPTION 'Verdict decision not recorded with its blind-pick finding'; END IF;
 PERFORM set_config('request.jwt.claim.sub', outsider::text, true);
 rejected := false; BEGIN PERFORM public.bg_incumbent_continue_to_creative(run_id, NULL); EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Non-admin continued to creative'; END IF;
 PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
 did := public.bg_incumbent_continue_to_creative(run_id, 'Client asked for creative');
 did2 := public.bg_incumbent_continue_to_creative(run_id, 'Again');
 IF did IS DISTINCT FROM did2 THEN RAISE EXCEPTION 'Continue to creative recorded twice'; END IF;
 PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);

 -- Retention: at lock the document goes; the confirmed statement, citation and decisions stay.
 UPDATE public.sessions SET stage_13_output = 'Saved verdict', stage_status = 'complete:13', strategy_signoff_confirmed = true WHERE id = run_id;
 IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = run_id AND locked_at IS NOT NULL) THEN RAISE EXCEPTION 'Fixture run did not lock'; END IF;
 IF EXISTS (SELECT 1 FROM public.incumbent_documents WHERE id = doc_id) THEN RAISE EXCEPTION 'Document kept after lock'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.incumbent_records WHERE id = rec_id AND statement = stmt AND document_deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Confirmed record lost or no deletion receipt'; END IF;
 SELECT count(*) INTO n FROM public.incumbent_market_items WHERE record_id = rec_id;
 IF n <> 2 THEN RAISE EXCEPTION 'Research items not kept after lock'; END IF;
 rejected := false; BEGIN PERFORM public.bg_incumbent_decide(run_id, decision); EXCEPTION WHEN raise_exception THEN rejected := true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Verdict decision changed on a locked run'; END IF;
 RAISE EXCEPTION 'INCUMBENT_RECORDS_TEST_PASSED: level and word-for-word confirmation with who/when, immutable record, binding, recorded random card order, manual and pack items, blind pick -> reveal -> decision order, brand fit before decision, override reason, Admin-only continue to creative, deletion at lock with kept record.';
END $$;
