CREATE OR REPLACE FUNCTION public.bg_incumbent_decide(p_session_id uuid, p_decision jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE; m jsonb; did uuid; blind text;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF uid IS NULL OR NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  IF s.locked_at IS NOT NULL THEN RAISE EXCEPTION 'This run is locked. Its verdict decision cannot change.' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = p_session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  SELECT payload->>'proposition' INTO blind FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'reveal' AND (payload->>'selection_confirmed_at')::timestamptz = s.checkpoint_c_confirmed_at ORDER BY created_at DESC LIMIT 1;
  IF blind IS NULL THEN RAISE EXCEPTION 'Record the reveal before the verdict decision.' USING ERRCODE = 'P0001'; END IF;
  -- Brand fit on the confirmed statement itself must be saved first, so Replace on brand fit can be decided in time.
  IF NOT EXISTS (SELECT 1 FROM public.current_position_addon_jobs j WHERE j.session_id = p_session_id AND j.status = 'complete' AND btrim(j.proposition) = r.statement AND jsonb_typeof(j.results->'13'->'credibility') = 'object') THEN
    RAISE EXCEPTION 'The brand-fit check on the existing strategy must be saved before the verdict decision.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_decision->'markets') IS DISTINCT FROM 'array' OR jsonb_array_length(p_decision->'markets') = 0 THEN RAISE EXCEPTION 'A verdict is needed for each market.' USING ERRCODE = 'P0001'; END IF;
  FOR m IN SELECT * FROM jsonb_array_elements(p_decision->'markets') LOOP
    IF coalesce(m->>'market', '') = '' OR coalesce(m->>'computed', '') = '' OR coalesce(m->>'decided', '') = '' THEN RAISE EXCEPTION 'Each market needs its computed and decided verdict.' USING ERRCODE = 'P0001'; END IF;
    IF (m->>'decided') IS DISTINCT FROM (m->>'computed') AND coalesce(btrim(m->>'reason'), '') = '' THEN RAISE EXCEPTION 'Changing a computed verdict needs a reason.' USING ERRCODE = 'P0001'; END IF;
  END LOOP;
  IF (p_decision->'overall'->>'position') NOT IN ('Viable everywhere', 'Viable with market exceptions', 'Not viable', 'Not determined') THEN RAISE EXCEPTION 'Approve or amend the overall position.' USING ERRCODE = 'P0001'; END IF;
  IF (p_decision->'overall'->>'position') IS DISTINCT FROM (p_decision->'overall'->>'drafted') AND coalesce(btrim(p_decision->'overall'->>'reason'), '') = '' THEN RAISE EXCEPTION 'Amending the overall position needs a reason.' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(p_decision->'proceeding') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'State which proposition proceeds, or that none does yet.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor)
  VALUES (r.id, p_session_id, 'verdict_decision', p_decision || jsonb_build_object('decided_by', uid, 'decided_at', now(), 'blind_pick', blind,
          'blind_pick_differs_from_proceeding', coalesce(p_decision->'proceeding'->>'proposition', '') <> '' AND btrim(p_decision->'proceeding'->>'proposition') <> btrim(blind)), uid)
  RETURNING id INTO did;
  RETURN did;
END $$;
REVOKE ALL ON FUNCTION public.bg_incumbent_decide(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_decide(uuid, jsonb) TO authenticated;