CREATE OR REPLACE FUNCTION public.bg_incumbent_bind(p_record_id uuid, p_session_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.incumbent_records WHERE id = p_record_id AND user_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Confirmed strategy not found.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  IF r.session_id = p_session_id THEN RETURN; END IF;
  IF r.session_id IS NOT NULL THEN RAISE EXCEPTION 'This confirmed strategy already belongs to another run.' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM public.incumbent_records x WHERE x.session_id = p_session_id) THEN RAISE EXCEPTION 'This run already has a confirmed existing strategy.' USING ERRCODE = 'P0001'; END IF;
  IF s.validate_brief IS NULL AND s.exploration_brief IS NULL THEN RAISE EXCEPTION 'An existing strategy can be tested only in Validate, Headroom or Turnaround.' USING ERRCODE = 'P0001'; END IF;
  IF s.locked_at IS NOT NULL OR coalesce(s.stage_10_output, '') <> '' THEN RAISE EXCEPTION 'The existing strategy must be confirmed before scoring starts.' USING ERRCODE = 'P0001'; END IF;
  IF s.current_proposition IS DISTINCT FROM r.statement THEN
    -- A Validate run's statement under test is fixed when the run starts (bg_validate_brief_immutable); that protection is unchanged.
    IF s.validate_brief IS NOT NULL THEN
      RAISE EXCEPTION 'On a Validate run the statement under test is fixed when the run starts. The confirmed statement must be that statement, word for word. To test different wording, start a new Validate run with it.' USING ERRCODE = 'P0001';
    END IF;
    -- Headroom and Turnaround: the confirmed statement becomes the run's current proposition.
    UPDATE public.sessions SET current_proposition = r.statement, current_proposition_source = coalesce(nullif(btrim(r.citation->>'title'), ''), current_proposition_source),
      current_proposition_date = coalesce(nullif(r.citation->>'date', '')::date, current_proposition_date),
      version_reason = 'Confirmed existing strategy becomes the current proposition', version_actor = uid WHERE id = p_session_id;
  END IF;
  UPDATE public.incumbent_records SET session_id = p_session_id WHERE id = p_record_id;
  UPDATE public.incumbent_documents SET session_id = p_session_id WHERE (extraction->>'confirmed_record_id')::uuid = p_record_id;
END $$;