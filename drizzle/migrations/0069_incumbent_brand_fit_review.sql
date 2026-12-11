ALTER TABLE public.incumbent_decisions DROP CONSTRAINT incumbent_decisions_kind_check;
ALTER TABLE public.incumbent_decisions ADD CONSTRAINT incumbent_decisions_kind_check
  CHECK (kind = ANY (ARRAY['blind_pick'::text, 'reveal'::text, 'verdict_decision'::text, 'stage13_adjustment'::text, 'creative_continuation'::text, 'brand_fit_review'::text]));

CREATE OR REPLACE FUNCTION public.bg_incumbent_record_brand_fit(p_session_id uuid, p_result text, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE; did uuid;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id;
  IF uid IS NULL OR NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = p_session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'verdict_decision' AND (payload->>'selection_confirmed_at')::timestamptz = s.checkpoint_c_confirmed_at) THEN
    RAISE EXCEPTION 'Record the verdict decision first.' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(s.stage_13_output, '') = '' OR btrim(coalesce(s.selected_smp, '')) <> btrim(r.statement) THEN
    RAISE EXCEPTION 'Stage 13 has not run on the existing strategy, so there is no brand-fit result to record.' USING ERRCODE = 'P0001';
  END IF;
  -- Only a held verdict takes a reviewer's result: the saved record says "human review required", or, where the record is missing, the saved answer's own verdict line does.
  IF NOT (coalesce(s.stage_13_structured->>'verdict', '') = 'HUMAN REVIEW REQUIRED'
       OR (s.stage_13_structured->>'verdict' IS NULL AND s.stage_13_output ~ '(^|\n)[[:space:]>*#]*(VERDICT:[[:space:]]*)?[*]*HUMAN REVIEW REQUIRED')) THEN
    RAISE EXCEPTION 'Stage 13 did not return "human review required" on this run, so the verdict is not held.' USING ERRCODE = 'P0001';
  END IF;
  IF p_result IS NULL OR p_result NOT IN ('Brand fit confirmed', 'Brand fit confirmed with adjustments', 'Brand fit failed') THEN
    RAISE EXCEPTION 'Choose the brand-fit result: confirmed, confirmed with adjustments, or failed.' USING ERRCODE = 'P0001';
  END IF;
  IF coalesce(btrim(p_reason), '') = '' THEN RAISE EXCEPTION 'Give the reason for the brand-fit result.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor)
  VALUES (r.id, p_session_id, 'brand_fit_review', jsonb_build_object('result', p_result, 'reason', btrim(p_reason), 'stage13_verdict', 'HUMAN REVIEW REQUIRED',
    'selection_confirmed_at', s.checkpoint_c_confirmed_at, 'reviewed_by', uid, 'reviewed_at', now()), uid)
  RETURNING id INTO did;
  RETURN did;
END $function$;

REVOKE ALL ON FUNCTION public.bg_incumbent_record_brand_fit(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_record_brand_fit(uuid, text, text) TO authenticated, service_role;