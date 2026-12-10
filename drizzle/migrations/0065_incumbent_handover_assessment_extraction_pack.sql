-- A. Assessment of the confirmed existing strategy before the run locks.
ALTER TABLE public.current_position_addon_jobs DROP CONSTRAINT current_position_addon_jobs_entry_path_check;
ALTER TABLE public.current_position_addon_jobs ADD CONSTRAINT current_position_addon_jobs_entry_path_check CHECK (entry_path IN ('addon','new','incumbent'));

CREATE FUNCTION public.bg_incumbent_queue_assessment(_session uuid, _actor uuid, _manifest jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s public.sessions; r public.incumbent_records; j uuid; st text;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = _session FOR UPDATE;
  IF s.id IS NULL OR _actor IS NULL OR NOT public.can_access_session(_session, _actor) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = _session;
  IF r.id IS NULL THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  SELECT id, status INTO j, st FROM public.current_position_addon_jobs WHERE session_id = _session AND entry_path = 'incumbent';
  IF j IS NOT NULL THEN
    IF st IN ('failed','paused') THEN
      IF s.locked_at IS NOT NULL THEN RAISE EXCEPTION 'This run is locked. The assessment cannot be retried.' USING ERRCODE = 'P0001'; END IF;
      UPDATE public.current_position_addon_jobs SET status = 'queued', lease_token = NULL, lease_until = NULL, error_code = NULL, error_message = NULL WHERE id = j;
    END IF;
    RETURN j;
  END IF;
  IF s.locked_at IS NOT NULL THEN RAISE EXCEPTION 'This run is locked. The existing strategy must be assessed before the run locks.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.current_position_addon_jobs(session_id, source_version, actor_id, proposition, source_manifest, source_fingerprint, entry_path)
  VALUES (_session, 0, _actor, r.statement,
    coalesce(_manifest, '{}'::jsonb) || jsonb_build_object('derivation_label', 'Client-supplied', 'requested_derivation_label', 'Client-supplied', 'subject_brand', s.brand_name, 'category', s.category,
      'proposition', r.statement, 'proposition_source', r.citation->>'title', 'proposition_source_date', r.citation->>'date', 'supplied_by', r.citation->>'owner', 'entry_path', 'incumbent', 'incumbent_record_id', r.id),
    'incumbent', 'incumbent')
  RETURNING id INTO j;
  RETURN j;
END $$;
REVOKE ALL ON FUNCTION public.bg_incumbent_queue_assessment(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_queue_assessment(uuid, uuid, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.bg_publish_current_position_addon(_job uuid,_lease uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j public.current_position_addon_jobs; s public.sessions; v integer; n text;
BEGIN
 SELECT * INTO j FROM public.current_position_addon_jobs WHERE id=_job FOR UPDATE;
 IF j.id IS NULL THEN RAISE EXCEPTION 'BASELINE_JOB_NOT_FOUND'; END IF;
 IF j.status='complete' THEN RETURN j.published_version; END IF;
 IF j.status<>'running' OR j.lease_token IS DISTINCT FROM _lease OR j.lease_until<now() THEN RAISE EXCEPTION 'BASELINE_LEASE_LOST'; END IF;
 SELECT * INTO s FROM public.sessions WHERE id=j.session_id FOR UPDATE;
 SELECT count(DISTINCT created_at)+1 INTO v FROM public.run_output_versions WHERE run_table='sessions' AND run_id=j.session_id;
 -- The existing strategy is assessed while the run is still open: no source binding and no version boundary.
 IF j.entry_path<>'incumbent' AND (v<>j.source_version OR md5(to_jsonb(s)::text)<>j.source_fingerprint) THEN RAISE EXCEPTION 'BASELINE_SOURCE_VERSION_CHANGED'; END IF;
 FOREACH n IN ARRAY ARRAY['10','11','13'] LOOP
 IF NOT(n=ANY(j.completed_stages)) OR j.results->n->>'status'<>'scored' OR j.results->n->>'line'<>j.proposition OR j.results->n->>'derivation_label' IS DISTINCT FROM j.source_manifest->>'derivation_label' OR j.results->n->>'is_current'<>'true' OR j.results->n->>'excluded_from_selection'<>'true' THEN RAISE EXCEPTION 'BASELINE_RESULT_CONTRACT_FAILED: %',n; END IF;
 END LOOP;
 IF j.entry_path='incumbent' THEN
  UPDATE public.current_position_addon_jobs SET status='complete',published_version=1,completed_at=now(),lease_until=NULL,error_code=NULL,error_message=NULL WHERE id=j.id;
  RETURN 1;
 END IF;
 INSERT INTO public.run_output_versions(run_table,run_id,field,version_no,content,reason,created_by)
 VALUES('sessions',j.session_id,'__current_position_addon_boundary',v,'null'::jsonb,format('%s %s current-position add-on; original outputs unchanged',j.source_manifest->>'derivation_label',j.source_manifest->>'subject_brand'),j.actor_id);
 UPDATE public.current_position_addon_jobs SET status='complete',published_version=v+1,completed_at=now(),lease_until=NULL,error_code=NULL,error_message=NULL WHERE id=j.id;
 RETURN v+1;
END $$;

-- B. Extraction: every confirmed element is word for word from the document; the statement is the proposition.
CREATE OR REPLACE FUNCTION public.bg_incumbent_confirm(p_document_id uuid, p_statement text, p_structured jsonb, p_level text, p_scope jsonb, p_enactment jsonb, p_references jsonb, p_corrected boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); d public.incumbent_documents%ROWTYPE; rid uuid; e jsonb; k text; doc text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to confirm.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM public.incumbent_documents WHERE id = p_document_id AND user_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Strategy document not found.' USING ERRCODE = '42501'; END IF;
  IF p_level IN ('Campaign line', 'Tagline') THEN RAISE EXCEPTION 'A campaign line or tagline cannot be tested as the existing strategy.' USING ERRCODE = 'P0001'; END IF;
  IF p_level NOT IN ('Brand positioning', 'Brand platform') THEN RAISE EXCEPTION 'Choose Brand positioning or Brand platform.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(p_statement), '') = '' THEN RAISE EXCEPTION 'The strategy statement is empty.' USING ERRCODE = 'P0001'; END IF;
  doc := regexp_replace(d.extracted_text, '\s+', ' ', 'g');
  IF position(regexp_replace(btrim(p_statement), '\s+', ' ', 'g') in doc) = 0 THEN
    RAISE EXCEPTION 'The statement must match the source document word for word.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(coalesce(p_structured, '{}'::jsonb)) <> 'object' THEN RAISE EXCEPTION 'The extraction is not readable.' USING ERRCODE = 'P0001'; END IF;
  FOREACH k IN ARRAY ARRAY['proposition', 'territory', 'positioning_statement'] LOOP
    IF jsonb_typeof(p_structured->k) = 'string' AND btrim(p_structured->>k) <> '' AND position(regexp_replace(btrim(p_structured->>k), '\s+', ' ', 'g') in doc) = 0 THEN
      RAISE EXCEPTION 'The % must match the source document word for word.', replace(k, '_', ' ') USING ERRCODE = 'P0001';
    END IF;
  END LOOP;
  IF jsonb_typeof(p_structured->'proposition') = 'string' AND regexp_replace(btrim(p_structured->>'proposition'), '\s+', ' ', 'g') <> regexp_replace(btrim(p_statement), '\s+', ' ', 'g') THEN
    RAISE EXCEPTION 'The statement under test must be the confirmed proposition.' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_enactment) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Enactment must be declared per market.' USING ERRCODE = 'P0001'; END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(p_enactment) LOOP
    IF coalesce(btrim(e->>'market'), '') = '' OR (e->>'enactment') NOT IN ('Fully used', 'Partly used', 'Not used', 'Unknown') THEN RAISE EXCEPTION 'Each enactment needs a market and one of the four values.' USING ERRCODE = 'P0001'; END IF;
  END LOOP;
  INSERT INTO public.incumbent_records (user_id, statement, structured, level, scope, citation, enactment, source_references, corrected_from_source, confirmed_by)
  VALUES (uid, btrim(p_statement), coalesce(p_structured, '{}'::jsonb), p_level, p_scope,
          jsonb_build_object('title', d.title, 'owner', d.owner, 'date', d.document_date, 'file_hash', d.file_hash),
          p_enactment, coalesce(p_references, '[]'::jsonb), coalesce(p_corrected, false), uid)
  RETURNING id INTO rid;
  UPDATE public.incumbent_documents SET extraction = coalesce(extraction, '{}'::jsonb) || jsonb_build_object('confirmed_record_id', rid) WHERE id = p_document_id;
  RETURN rid;
END $$;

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
  -- The confirmed statement becomes the run's current proposition.
  IF s.current_proposition IS DISTINCT FROM r.statement THEN
    UPDATE public.sessions SET current_proposition = r.statement, current_proposition_source = coalesce(nullif(btrim(r.citation->>'title'), ''), current_proposition_source),
      current_proposition_date = coalesce(nullif(r.citation->>'date', '')::date, current_proposition_date),
      version_reason = 'Confirmed existing strategy becomes the current proposition', version_actor = uid WHERE id = p_session_id;
  END IF;
  UPDATE public.incumbent_records SET session_id = p_session_id WHERE id = p_record_id;
  UPDATE public.incumbent_documents SET session_id = p_session_id WHERE (extraction->>'confirmed_record_id')::uuid = p_record_id;
END $$;

-- C. Handover: the verdict decision sets the proposition that goes to Stage 13.
CREATE OR REPLACE FUNCTION public.bg_guard_confirmed_selection_save() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
 IF current_setting('bg.incumbent_handover', true) = 'on' THEN RETURN NEW; END IF;
 IF coalesce(OLD.checkpoint_c_confirmed,false) AND NEW.selected_smp IS DISTINCT FROM OLD.selected_smp AND coalesce(NEW.checkpoint_c_confirmed,false) THEN
  RAISE EXCEPTION 'This selection is already confirmed. Use Choose again to keep the earlier decision and confirm the new one.' USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END $function$;

CREATE FUNCTION public.bg_incumbent_handover_passthrough() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  -- Runs before the reset trigger: when the verdict decision hands over, the confirmed checkpoint and saved stages stay as they are.
  IF current_setting('bg.incumbent_handover', true) = 'on' AND coalesce(OLD.checkpoint_c_confirmed, false) THEN
    NEW.checkpoint_c_confirmed := true; NEW.checkpoint_c_confirmed_at := OLD.checkpoint_c_confirmed_at;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.bg_incumbent_decide(p_session_id uuid, p_decision jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE; m jsonb; did uuid; blind text;
  fwd text; src text; blocked boolean; gov text; verdicts text[]; mixed boolean; vno integer;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF uid IS NULL OR NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  IF s.locked_at IS NOT NULL THEN RAISE EXCEPTION 'This run is locked. Its verdict decision cannot change.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(s.stage_13_output, '') <> '' THEN RAISE EXCEPTION 'Stage 13 has already run on the recorded decision. Use Choose again at Stage 12 to decide again.' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = p_session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  SELECT payload->>'proposition' INTO blind FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'reveal' AND (payload->>'selection_confirmed_at')::timestamptz = s.checkpoint_c_confirmed_at ORDER BY created_at DESC LIMIT 1;
  IF blind IS NULL THEN RAISE EXCEPTION 'Record the reveal before the verdict decision.' USING ERRCODE = 'P0001'; END IF;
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

  -- Which proposition goes to Stage 13 follows the decided verdict (brief step 12).
  SELECT array_agg(DISTINCT x->>'decided') INTO verdicts FROM jsonb_array_elements(p_decision->'markets') x;
  mixed := cardinality(verdicts) > 1; gov := verdicts[1];
  blocked := coalesce((p_decision->'proceeding'->>'blocked')::boolean, false);
  fwd := btrim(coalesce(p_decision->'proceeding'->>'proposition', '')); src := p_decision->'proceeding'->>'source';
  IF NOT blocked THEN
    IF fwd = '' OR src NOT IN ('incumbent', 'bg_proposition') THEN RAISE EXCEPTION 'State which proposition goes forward.' USING ERRCODE = 'P0001'; END IF;
    IF src = 'incumbent' AND fwd <> r.statement THEN RAISE EXCEPTION 'The existing strategy goes forward exactly as confirmed.' USING ERRCODE = 'P0001'; END IF;
    IF src = 'bg_proposition' AND (fwd = r.statement OR position(fwd in coalesce(s.stage_10_output, '')) = 0) THEN RAISE EXCEPTION 'The alternative going forward must be one of the scored propositions, exactly as written.' USING ERRCODE = 'P0001'; END IF;
    IF mixed OR gov IN ('Insufficient evidence', 'Keep or Re-enact: execution not assessed') THEN
      IF coalesce(btrim(p_decision->'proceeding'->>'choice_reason'), '') = '' THEN RAISE EXCEPTION 'Choosing which proposition goes forward needs a reason.' USING ERRCODE = 'P0001'; END IF;
    ELSIF gov = 'Replace' THEN
      IF src <> 'bg_proposition' THEN RAISE EXCEPTION 'Replace sends an approved alternative forward, not the existing strategy.' USING ERRCODE = 'P0001'; END IF;
    ELSIF gov IN ('Keep', 'Re-enact', 'Reactivate', 'Refresh') THEN
      IF src <> 'incumbent' THEN RAISE EXCEPTION '% sends the existing strategy forward.', gov USING ERRCODE = 'P0001'; END IF;
    ELSE RAISE EXCEPTION 'Unknown verdict.' USING ERRCODE = 'P0001';
    END IF;
  ELSIF NOT (mixed OR gov IN ('Insufficient evidence', 'Keep or Re-enact: execution not assessed') OR gov = 'Replace') THEN
    RAISE EXCEPTION '% sends the existing strategy forward.', gov USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor)
  VALUES (r.id, p_session_id, 'verdict_decision', p_decision || jsonb_build_object('decided_by', uid, 'decided_at', now(), 'blind_pick', blind, 'selection_confirmed_at', s.checkpoint_c_confirmed_at,
          'markets_differ', mixed, 'blind_pick_differs_from_proceeding', fwd <> '' AND fwd <> btrim(blind)), uid)
  RETURNING id INTO did;

  IF NOT blocked AND fwd <> btrim(coalesce(s.selected_smp, '')) THEN
    -- The blind pick is kept as a recorded finding; the run goes forward on the decided proposition.
    SELECT coalesce(max(version_no), 0) + 1 INTO vno FROM public.selection_versions WHERE session_id = p_session_id;
    INSERT INTO public.selection_versions(session_id, version_no, selected_smp, selected_smp_field_name, selection_source, selection_engine, selected_loc_expression, selection_rationale, checkpoint_c_confirmed_at, stage_13_verdict, stage_13_output, superseded_by, reason)
    VALUES (p_session_id, vno, s.selected_smp, s.selected_smp_field_name, s.selection_source, s.selection_engine, s.selected_loc_expression, s.selection_rationale, s.checkpoint_c_confirmed_at, NULL, NULL, uid, 'Blind selection kept as a finding; the verdict decision sets the proposition going forward');
    PERFORM set_config('bg.incumbent_handover', 'on', true);
    UPDATE public.sessions SET selected_smp = fwd, selected_smp_field_name = CASE WHEN src = 'incumbent' THEN 'Existing strategy' ELSE nullif(btrim(coalesce(p_decision->'proceeding'->>'field_name', '')), '') END,
      selection_source = 'verdict_decision', selection_engine = NULL, selected_loc_expression = NULL,
      version_reason = 'Verdict decision sets the proposition going forward', version_actor = uid WHERE id = p_session_id;
    PERFORM set_config('bg.incumbent_handover', 'off', true);
  END IF;
  RETURN did;
END $$;

CREATE FUNCTION public.bg_incumbent_stage13_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE d jsonb;
BEGIN
  IF coalesce(NEW.stage_13_output, '') = '' OR coalesce(OLD.stage_13_output, '') <> '' THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.incumbent_records WHERE session_id = NEW.id) THEN RETURN NEW; END IF;
  SELECT payload INTO d FROM public.incumbent_decisions WHERE session_id = NEW.id AND kind = 'verdict_decision' AND (payload->>'selection_confirmed_at')::timestamptz = NEW.checkpoint_c_confirmed_at ORDER BY created_at DESC LIMIT 1;
  IF d IS NULL THEN RAISE EXCEPTION 'INCUMBENT_VERDICT_DECISION_REQUIRED: record the verdict decision before Stage 13.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce((d->'proceeding'->>'blocked')::boolean, false) THEN RAISE EXCEPTION 'INCUMBENT_PROPOSITION_NOT_CHOSEN: choose which proposition goes forward, with a reason, before Stage 13.' USING ERRCODE = 'P0001'; END IF;
  IF btrim(coalesce(d->'proceeding'->>'proposition', '')) <> btrim(coalesce(NEW.selected_smp, '')) THEN RAISE EXCEPTION 'INCUMBENT_HANDOVER_MISMATCH: Stage 13 must run on the proposition the verdict decision set.' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.bg_incumbent_stage13_gate() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER incumbent_stage13_gate BEFORE UPDATE ON public.sessions FOR EACH ROW EXECUTE FUNCTION public.bg_incumbent_stage13_gate();

-- D. Research-pack items: the pack never says what an item supports or contradicts; BG records that separately.
ALTER TABLE public.incumbent_market_items DROP CONSTRAINT incumbent_market_items_stance_check;
ALTER TABLE public.incumbent_market_items ADD CONSTRAINT incumbent_market_items_stance_check CHECK (stance IN ('supports', 'contradicts', 'not_assessed'));
ALTER TABLE public.incumbent_market_items ADD COLUMN heading text, ADD COLUMN source text, ADD COLUMN published_text text, ADD COLUMN period_covered text, ADD COLUMN limitations text, ADD COLUMN feeds text;
CREATE TABLE public.incumbent_item_stances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL REFERENCES public.incumbent_records(id),
  item_ref text NOT NULL,
  element text NOT NULL CHECK (btrim(element) <> ''),
  stance text NOT NULL CHECK (stance IN ('supports', 'contradicts')),
  set_by text NOT NULL CHECK (set_by IN ('adapter', 'reviewer')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incumbent_item_stances_record_idx ON public.incumbent_item_stances (record_id, item_ref, created_at DESC);
GRANT SELECT, INSERT ON public.incumbent_item_stances TO authenticated;
GRANT ALL ON public.incumbent_item_stances TO service_role;
ALTER TABLE public.incumbent_item_stances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Run members read item readings" ON public.incumbent_item_stances FOR SELECT TO authenticated USING (public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members add item readings" ON public.incumbent_item_stances FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()) AND public.bg_incumbent_can_read(record_id, (select auth.uid())));
COMMENT ON TABLE public.incumbent_item_stances IS 'Which element of the confirmed strategy a public item supports or contradicts, set by BG (adapter or reviewer), never by the research pack. Append-only; the latest row per item applies.';