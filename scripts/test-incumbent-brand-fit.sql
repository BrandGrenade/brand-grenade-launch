-- Brand-fit result on a held verdict (Stage 13 "human review required" on the existing strategy).
-- Run through the SQL tool; it ends by raising BRAND_FIT_REVIEW_TEST_PASSED, which rolls everything back.
-- Uses the Turnaround test copy (held) and the Validate test copy (Stage 13 ran on the alternative).
DO $$
DECLARE owner_id uuid; r3 uuid := 'a1e5c0de-0000-4000-8000-000000000003'; r1 uuid := 'a1e5c0de-0000-4000-8000-000000000001'; did uuid; p jsonb; rejected boolean; before_n integer; s_before text; s_after text;
BEGIN
  SELECT user_id INTO owner_id FROM public.sessions WHERE id = r3;
  SELECT count(*) INTO before_n FROM public.incumbent_decisions WHERE session_id = r3;
  SELECT md5(to_jsonb(s)::text) INTO s_before FROM public.sessions s WHERE id = r3;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  rejected := false; BEGIN PERFORM public.bg_incumbent_record_brand_fit(r3, 'Brand fit confirmed', 'Reason'); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Recorded without a signed-in person'; END IF;
  PERFORM set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  rejected := false; BEGIN PERFORM public.bg_incumbent_record_brand_fit(r3, 'Brand fit confirmed', 'Reason'); EXCEPTION WHEN OTHERS THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Recorded by someone without access to the run'; END IF;
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  rejected := false; BEGIN PERFORM public.bg_incumbent_record_brand_fit(r3, 'Brand fit confirmed', '  '); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Recorded without a reason'; END IF;
  rejected := false; BEGIN PERFORM public.bg_incumbent_record_brand_fit(r3, 'Keep', 'Reason'); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Recorded a result outside the three allowed'; END IF;
  rejected := false; BEGIN PERFORM public.bg_incumbent_record_brand_fit(r1, 'Brand fit confirmed', 'Reason'); EXCEPTION WHEN raise_exception THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Recorded on a run where Stage 13 did not run on the existing strategy'; END IF;
  did := public.bg_incumbent_record_brand_fit(r3, 'Brand fit failed', '  No UK route to purchase.  ');
  SELECT payload INTO p FROM public.incumbent_decisions WHERE id = did AND kind = 'brand_fit_review' AND actor = owner_id;
  IF p IS NULL OR p->>'result' <> 'Brand fit failed' OR p->>'reason' <> 'No UK route to purchase.' OR p->>'reviewed_by' <> owner_id::text OR p->>'stage13_verdict' <> 'HUMAN REVIEW REQUIRED'
     OR (p->>'selection_confirmed_at')::timestamptz IS DISTINCT FROM (SELECT checkpoint_c_confirmed_at FROM public.sessions WHERE id = r3) THEN RAISE EXCEPTION 'Brand-fit result not recorded as expected: %', p; END IF;
  IF (SELECT count(*) FROM public.incumbent_decisions WHERE session_id = r3) <> before_n + 1 THEN RAISE EXCEPTION 'Decision record did not grow by exactly one entry'; END IF;
  SELECT md5(to_jsonb(s)::text) INTO s_after FROM public.sessions s WHERE id = r3;
  IF s_before <> s_after THEN RAISE EXCEPTION 'The locked run changed'; END IF;
  RAISE EXCEPTION 'BRAND_FIT_REVIEW_TEST_PASSED: refused when not signed in, without access, without a reason, with an unknown result and on a run not held; recorded once on the held run with who, when and reason; the locked run is unchanged. Rolled back.';
END $$;
