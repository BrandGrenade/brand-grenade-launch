CREATE FUNCTION public.bg_creative_continued(_session uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.incumbent_decisions WHERE session_id = _session AND kind = 'creative_continuation');
$$;
REVOKE ALL ON FUNCTION public.bg_creative_continued(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_creative_continued(uuid) TO authenticated, service_role;

-- Headroom and Turnaround runs may pass Stage 13 only once an Admin has continued them to creative.
DO $$ DECLARE d text; BEGIN
  d := pg_get_functiondef('public.bg_exploration_brief_guard'::regproc);
  IF position('IF NEW.current_stage>13 THEN' in d) = 0 THEN RAISE EXCEPTION 'bg_exploration_brief_guard: expected text not found'; END IF;
  EXECUTE replace(d, 'IF NEW.current_stage>13 THEN', 'IF NEW.current_stage>13 AND NOT public.bg_creative_continued(NEW.id) THEN');
END $$;

-- The lock keeps Stages 1-13, the selection, the brief and the saved documents exactly as today.
-- On a continued run only the creative stages can be written, and the run's progress can move.
DO $$ DECLARE d text; a text; b text; BEGIN
  d := pg_get_functiondef('public.bg_version_and_lock'::regproc);
  a := 'grant_used boolean := false;';
  IF position(a in d) = 0 THEN RAISE EXCEPTION 'bg_version_and_lock: declaration not found'; END IF;
  d := replace(d, a, 'grant_used boolean := false; cont boolean := false;');
  a := E'  IF TG_TABLE_NAME = ''sessions'' THEN\n    streaming :=';
  IF position(a in d) = 0 THEN RAISE EXCEPTION 'bg_version_and_lock: sessions block not found'; END IF;
  d := replace(d, a, E'  IF TG_TABLE_NAME = ''sessions'' THEN\n    cont := locked AND public.bg_creative_continued(OLD.id);\n    streaming :=');
  a := E'    IF locked THEN\n      fmt := CASE';
  IF position(a in d) = 0 THEN RAISE EXCEPTION 'bg_version_and_lock: field lock not found'; END IF;
  d := replace(d, a, E'    IF locked AND NOT (cont AND k ~ ''^(stage_(13b|14[a-z]?|15|17[a-z]?|18|19|2[0-9][a-z]?)_|locked_big_idea|locked_campaign_line)'') THEN\n      fmt := CASE');
  a := E'    IF locked THEN\n      NEW.status := OLD.status;';
  IF position(a in d) = 0 THEN RAISE EXCEPTION 'bg_version_and_lock: progress freeze not found'; END IF;
  d := replace(d, a, E'    IF locked AND NOT cont THEN\n      NEW.status := OLD.status;');
  EXECUTE d;
END $$;

CREATE FUNCTION public.bg_incumbent_continue_to_creative_v2(_session uuid, _actor uuid, _note text, _guardrails jsonb, _warning text, _acknowledged boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE; d jsonb; did uuid; v integer; bno integer;
BEGIN
  IF _actor IS NULL OR NOT public.bg_is_admin(_actor) THEN RAISE EXCEPTION 'Only an Admin can continue this run to creative.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.sessions WHERE id = _session FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = _session;
  IF r.id IS NULL THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO did FROM public.incumbent_decisions WHERE session_id = _session AND kind = 'creative_continuation' LIMIT 1;
  IF did IS NOT NULL THEN RETURN did; END IF;
  SELECT payload INTO d FROM public.incumbent_decisions WHERE session_id = _session AND kind = 'verdict_decision' AND (payload->>'selection_confirmed_at')::timestamptz = s.checkpoint_c_confirmed_at ORDER BY created_at DESC LIMIT 1;
  IF d IS NULL THEN RAISE EXCEPTION 'Record the verdict decision first.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(d->'proceeding'->>'proposition'), '') = '' OR coalesce((d->'proceeding'->>'blocked')::boolean, false) THEN RAISE EXCEPTION 'Choose which proposition goes forward first.' USING ERRCODE = 'P0001'; END IF;
  IF btrim(d->'proceeding'->>'proposition') <> btrim(coalesce(s.selected_smp, '')) THEN RAISE EXCEPTION 'The run is not on the proposition the verdict decision set.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(s.stage_13_output, '') = '' OR s.locked_at IS NULL THEN RAISE EXCEPTION 'Stage 13 must be saved and the run signed off before continuing to creative.' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_typeof(_guardrails) IS DISTINCT FROM 'object' OR jsonb_typeof(_guardrails->'constraints') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'The constraints carried into creative are missing.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(_warning), '') <> '' AND NOT coalesce(_acknowledged, false) THEN RAISE EXCEPTION 'Read the warning and choose to continue anyway.' USING ERRCODE = 'P0001'; END IF;
  SELECT count(DISTINCT created_at) + 1 INTO v FROM public.run_output_versions WHERE run_table = 'sessions' AND run_id = _session;
  SELECT coalesce(max(version_no), 0) + 1 INTO bno FROM public.run_output_versions WHERE run_table = 'sessions' AND run_id = _session AND field = '__creative_continuation_boundary';
  INSERT INTO public.run_output_versions(run_table, run_id, field, version_no, content, reason, created_by)
  VALUES ('sessions', _session, '__creative_continuation_boundary', bno, 'null'::jsonb, 'Continue to creative: creative stages run under a new version; the original analysis and its Strategy Verdict Report are unchanged', _actor);
  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor)
  VALUES (r.id, _session, 'creative_continuation', jsonb_build_object('proposition', d->'proceeding'->>'proposition', 'source', d->'proceeding'->>'source', 'creative_direction', d->'proceeding'->>'creative_direction',
    'verdict', d->'proceeding'->>'verdict', 'verdict_decided_at', d->>'decided_at', 'verdict_decided_by', d->>'decided_by', 'selection_confirmed_at', s.checkpoint_c_confirmed_at,
    'original_version', v, 'new_version', v + 1, 'guardrails', _guardrails, 'warning', nullif(btrim(coalesce(_warning, '')), ''), 'continued_anyway', coalesce(btrim(_warning), '') <> '',
    'note', nullif(btrim(coalesce(_note, '')), ''), 'continued_by', _actor, 'continued_at', now()), _actor)
  RETURNING id INTO did;
  RETURN did;
END $$;
REVOKE ALL ON FUNCTION public.bg_incumbent_continue_to_creative_v2(uuid, uuid, text, jsonb, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_continue_to_creative_v2(uuid, uuid, text, jsonb, text, boolean) TO service_role;
-- The earlier recording-only function is retired: continuing now goes through the server, which carries the constraints forward.
REVOKE ALL ON FUNCTION public.bg_incumbent_continue_to_creative(uuid, text) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.bg_incumbent_continue_to_creative(uuid, text) IS 'DEPRECATED: replaced by bg_incumbent_continue_to_creative_v2';