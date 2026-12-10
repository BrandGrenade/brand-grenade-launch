-- Records for testing an existing strategy as a contender, the recorded Stage 12 card order, and Admin-only continue to creative.
-- Additive only: no existing table, function or row is changed, except one new AFTER trigger on sessions that deletes incumbent documents at lock.

CREATE TABLE public.incumbent_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid,
  title text NOT NULL CHECK (btrim(title) <> ''),
  owner text NOT NULL CHECK (btrim(owner) <> ''),
  document_date date,
  file_name text NOT NULL,
  file_hash text NOT NULL CHECK (file_hash ~ '^sha256:[0-9a-f]{64}$'),
  label text NOT NULL DEFAULT 'client_supplied' CHECK (label = 'client_supplied'),
  extracted_text text NOT NULL,
  extraction jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incumbent_documents_user_idx ON public.incumbent_documents (user_id);
CREATE INDEX incumbent_documents_session_idx ON public.incumbent_documents (session_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.incumbent_documents TO authenticated;
GRANT ALL ON public.incumbent_documents TO service_role;
ALTER TABLE public.incumbent_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Uploader reads own strategy document" ON public.incumbent_documents FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.bg_is_admin((select auth.uid()))));
CREATE POLICY "Uploader adds own strategy document" ON public.incumbent_documents FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND session_id IS NULL);
CREATE POLICY "Uploader saves extraction on own unbound document" ON public.incumbent_documents FOR UPDATE TO authenticated USING (user_id = (select auth.uid()) AND session_id IS NULL) WITH CHECK (user_id = (select auth.uid()) AND session_id IS NULL);
CREATE POLICY "Uploader discards own unbound document" ON public.incumbent_documents FOR DELETE TO authenticated USING (user_id = (select auth.uid()) AND session_id IS NULL);

CREATE TABLE public.incumbent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid UNIQUE,
  statement text NOT NULL CHECK (btrim(statement) <> ''),
  structured jsonb NOT NULL,
  level text NOT NULL CHECK (level IN ('Brand positioning', 'Brand platform')),
  scope jsonb NOT NULL CHECK (scope->>'kind' = 'global' OR (scope->>'kind' = 'markets' AND jsonb_array_length(scope->'markets') > 0)),
  citation jsonb NOT NULL CHECK (citation ? 'title' AND citation ? 'owner' AND citation ? 'date' AND citation ? 'file_hash'),
  enactment jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  corrected_from_source boolean NOT NULL DEFAULT false,
  confirmed_by uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  document_deleted_at timestamptz
);
CREATE INDEX incumbent_records_user_idx ON public.incumbent_records (user_id);
GRANT SELECT ON public.incumbent_records TO authenticated;
GRANT ALL ON public.incumbent_records TO service_role;
ALTER TABLE public.incumbent_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Run members read the confirmed strategy" ON public.incumbent_records FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.bg_is_admin((select auth.uid()))) OR (session_id IS NOT NULL AND public.can_access_session(session_id, (select auth.uid()))));
COMMENT ON TABLE public.incumbent_records IS 'Confirmed existing strategy ("Incumbent"). Written only by bg_incumbent_confirm; the statement never changes.';

CREATE FUNCTION public.bg_incumbent_record_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'The confirmed strategy is kept and cannot be deleted.' USING ERRCODE = 'P0001'; END IF;
  IF (to_jsonb(NEW) - 'session_id' - 'document_deleted_at') IS DISTINCT FROM (to_jsonb(OLD) - 'session_id' - 'document_deleted_at')
     OR (OLD.session_id IS NOT NULL AND NEW.session_id IS DISTINCT FROM OLD.session_id)
     OR (OLD.document_deleted_at IS NOT NULL AND NEW.document_deleted_at IS DISTINCT FROM OLD.document_deleted_at) THEN
    RAISE EXCEPTION 'The confirmed strategy never changes.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER incumbent_record_immutable BEFORE UPDATE OR DELETE ON public.incumbent_records FOR EACH ROW EXECUTE FUNCTION public.bg_incumbent_record_immutable();

CREATE TABLE public.incumbent_search_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL REFERENCES public.incumbent_records(id),
  market text NOT NULL CHECK (btrim(market) <> ''),
  channel text NOT NULL CHECK (channel IN ('campaigns', 'website', 'social', 'press')),
  searched_on date NOT NULL,
  query text NOT NULL CHECK (btrim(query) <> ''),
  items_found integer NOT NULL CHECK (items_found >= 0),
  completed boolean NOT NULL,
  period_months integer NOT NULL CHECK (period_months > 0),
  origin text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'pack')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incumbent_search_log_record_idx ON public.incumbent_search_log (record_id, market, channel);
CREATE TABLE public.incumbent_market_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL REFERENCES public.incumbent_records(id),
  ref text NOT NULL,
  market text NOT NULL CHECK (btrim(market) <> ''),
  channel text NOT NULL CHECK (channel IN ('campaigns', 'website', 'social', 'press')),
  published_on date NOT NULL,
  url text NOT NULL CHECK (url ~* '^https?://'),
  retrieved_on date NOT NULL,
  element text NOT NULL,
  stance text NOT NULL CHECK (stance IN ('supports', 'contradicts')),
  claim text NOT NULL,
  label text NOT NULL CHECK (label IN ('verified', 'unverified', 'contradicted', 'not_checked')),
  evidence_type text,
  origin text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'pack')),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (record_id, ref)
);
CREATE INDEX incumbent_market_items_record_idx ON public.incumbent_market_items (record_id, market);
CREATE TABLE public.incumbent_execution_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL REFERENCES public.incumbent_records(id),
  market text NOT NULL,
  rating text NOT NULL CHECK (rating IN ('Strong', 'Inconsistent', 'Weak', 'Not visible in market', 'Insufficient evidence')),
  result jsonb NOT NULL,
  checks jsonb,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incumbent_execution_ratings_record_idx ON public.incumbent_execution_ratings (record_id, market, created_at DESC);
CREATE TABLE public.incumbent_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL REFERENCES public.incumbent_records(id),
  session_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('blind_pick', 'reveal', 'verdict_decision', 'stage13_adjustment', 'creative_continuation')),
  payload jsonb NOT NULL,
  actor uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incumbent_decisions_session_idx ON public.incumbent_decisions (session_id, kind, created_at DESC);
CREATE INDEX incumbent_decisions_record_idx ON public.incumbent_decisions (record_id);

GRANT SELECT, INSERT ON public.incumbent_search_log, public.incumbent_market_items, public.incumbent_execution_ratings TO authenticated;
GRANT SELECT ON public.incumbent_decisions TO authenticated;
GRANT ALL ON public.incumbent_search_log, public.incumbent_market_items, public.incumbent_execution_ratings, public.incumbent_decisions TO service_role;
ALTER TABLE public.incumbent_search_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incumbent_market_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incumbent_execution_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incumbent_decisions ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.bg_incumbent_can_read(p_record uuid, p_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.incumbent_records r WHERE r.id = p_record AND (r.user_id = p_uid OR public.bg_is_admin(p_uid) OR (r.session_id IS NOT NULL AND public.can_access_session(r.session_id, p_uid))));
$$;
REVOKE ALL ON FUNCTION public.bg_incumbent_can_read(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_can_read(uuid, uuid) TO authenticated, service_role;
CREATE POLICY "Run members read the search log" ON public.incumbent_search_log FOR SELECT TO authenticated USING (public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members add to the search log" ON public.incumbent_search_log FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()) AND public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members read in-market items" ON public.incumbent_market_items FOR SELECT TO authenticated USING (public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members add in-market items" ON public.incumbent_market_items FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()) AND public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members read execution ratings" ON public.incumbent_execution_ratings FOR SELECT TO authenticated USING (public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members add execution ratings" ON public.incumbent_execution_ratings FOR INSERT TO authenticated WITH CHECK (created_by = (select auth.uid()) AND public.bg_incumbent_can_read(record_id, (select auth.uid())));
CREATE POLICY "Run members read the decision trail" ON public.incumbent_decisions FOR SELECT TO authenticated USING (public.bg_incumbent_can_read(record_id, (select auth.uid())));

CREATE FUNCTION public.bg_incumbent_confirm(p_document_id uuid, p_statement text, p_structured jsonb, p_level text, p_scope jsonb, p_enactment jsonb, p_references jsonb, p_corrected boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); d public.incumbent_documents%ROWTYPE; rid uuid; e jsonb;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to confirm.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM public.incumbent_documents WHERE id = p_document_id AND user_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Strategy document not found.' USING ERRCODE = '42501'; END IF;
  IF p_level IN ('Campaign line', 'Tagline') THEN RAISE EXCEPTION 'A campaign line or tagline cannot be tested as the existing strategy.' USING ERRCODE = 'P0001'; END IF;
  IF p_level NOT IN ('Brand positioning', 'Brand platform') THEN RAISE EXCEPTION 'Choose Brand positioning or Brand platform.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(p_statement), '') = '' THEN RAISE EXCEPTION 'The strategy statement is empty.' USING ERRCODE = 'P0001'; END IF;
  IF position(regexp_replace(btrim(p_statement), '\s+', ' ', 'g') in regexp_replace(d.extracted_text, '\s+', ' ', 'g')) = 0 THEN
    RAISE EXCEPTION 'The statement must match the source document word for word.' USING ERRCODE = 'P0001';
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

CREATE FUNCTION public.bg_incumbent_bind(p_record_id uuid, p_session_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.incumbent_records WHERE id = p_record_id AND user_id = uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Confirmed strategy not found.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  IF r.session_id = p_session_id THEN RETURN; END IF;
  IF r.session_id IS NOT NULL THEN RAISE EXCEPTION 'This confirmed strategy already belongs to another run.' USING ERRCODE = 'P0001'; END IF;
  IF s.validate_brief IS NULL AND s.exploration_brief IS NULL THEN RAISE EXCEPTION 'An existing strategy can be tested only in Validate, Headroom or Turnaround.' USING ERRCODE = 'P0001'; END IF;
  IF s.locked_at IS NOT NULL OR coalesce(s.stage_10_output, '') <> '' THEN RAISE EXCEPTION 'The existing strategy must be confirmed before scoring starts.' USING ERRCODE = 'P0001'; END IF;
  IF s.current_proposition IS DISTINCT FROM r.statement THEN RAISE EXCEPTION 'The run''s current proposition must be the confirmed statement, word for word.' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.incumbent_records SET session_id = p_session_id WHERE id = p_record_id;
  UPDATE public.incumbent_documents SET session_id = p_session_id WHERE (extraction->>'confirmed_record_id')::uuid = p_record_id;
END $$;

CREATE FUNCTION public.bg_incumbent_reveal(p_session_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE; existing jsonb; pick jsonb;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF uid IS NULL OR NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = p_session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  IF NOT coalesce(s.checkpoint_c_confirmed, false) OR coalesce(s.selected_smp, '') = '' OR s.checkpoint_c_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'Save the blind selection before the reveal.' USING ERRCODE = 'P0001';
  END IF;
  SELECT payload INTO existing FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'reveal' AND (payload->>'selection_confirmed_at')::timestamptz = s.checkpoint_c_confirmed_at ORDER BY created_at DESC LIMIT 1;
  IF existing IS NOT NULL THEN RETURN existing; END IF;
  pick := jsonb_build_object('proposition', s.selected_smp, 'selection_confirmed_at', s.checkpoint_c_confirmed_at, 'selected_by', s.checkpoint_c_confirmed_by, 'was_incumbent', btrim(s.selected_smp) = r.statement);
  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor) VALUES (r.id, p_session_id, 'blind_pick', pick, coalesce(s.checkpoint_c_confirmed_by, uid));
  existing := pick || jsonb_build_object('incumbent_statement', r.statement, 'revealed_by', uid, 'revealed_at', now());
  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor) VALUES (r.id, p_session_id, 'reveal', existing, uid);
  RETURN existing;
END $$;

CREATE FUNCTION public.bg_incumbent_decide(p_session_id uuid, p_decision jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; s public.sessions%ROWTYPE; m jsonb; did uuid; blind text;
BEGIN
  SELECT * INTO s FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF uid IS NULL OR NOT FOUND OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  IF s.locked_at IS NOT NULL THEN RAISE EXCEPTION 'This run is locked. Its verdict decision cannot change.' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = p_session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  SELECT payload->>'proposition' INTO blind FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'reveal' AND (payload->>'selection_confirmed_at')::timestamptz = s.checkpoint_c_confirmed_at ORDER BY created_at DESC LIMIT 1;
  IF blind IS NULL THEN RAISE EXCEPTION 'Record the reveal before the verdict decision.' USING ERRCODE = 'P0001'; END IF;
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

REVOKE ALL ON FUNCTION public.bg_incumbent_confirm(uuid, text, jsonb, text, jsonb, jsonb, jsonb, boolean), public.bg_incumbent_bind(uuid, uuid), public.bg_incumbent_reveal(uuid), public.bg_incumbent_decide(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_confirm(uuid, text, jsonb, text, jsonb, jsonb, jsonb, boolean), public.bg_incumbent_bind(uuid, uuid), public.bg_incumbent_reveal(uuid), public.bg_incumbent_decide(uuid, jsonb) TO authenticated;

CREATE FUNCTION public.bg_incumbent_delete_documents_at_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.incumbent_documents WHERE session_id = NEW.id;
  UPDATE public.incumbent_records SET document_deleted_at = now() WHERE session_id = NEW.id AND document_deleted_at IS NULL;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.bg_incumbent_delete_documents_at_lock() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER incumbent_delete_documents_at_lock AFTER UPDATE ON public.sessions
  FOR EACH ROW WHEN (OLD.locked_at IS NULL AND NEW.locked_at IS NOT NULL) EXECUTE FUNCTION public.bg_incumbent_delete_documents_at_lock();

CREATE TABLE public.stage12_card_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  card_set_hash text NOT NULL,
  card_order jsonb NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, card_set_hash)
);
GRANT SELECT ON public.stage12_card_orders TO authenticated;
GRANT ALL ON public.stage12_card_orders TO service_role;
ALTER TABLE public.stage12_card_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Run members read the card order" ON public.stage12_card_orders FOR SELECT TO authenticated USING (public.can_access_session(session_id, (select auth.uid())));
COMMENT ON TABLE public.stage12_card_orders IS 'Recorded random order of Stage 12 proposition cards per run and card set. Written only by bg_stage12_card_order.';

CREATE FUNCTION public.bg_stage12_card_order(p_session_id uuid, p_cards text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); h text; res jsonb;
BEGIN
  IF uid IS NULL OR NOT public.can_access_session(p_session_id, uid) THEN RAISE EXCEPTION 'Run not found.' USING ERRCODE = '42501'; END IF;
  IF p_cards IS NULL OR cardinality(p_cards) = 0 THEN RAISE EXCEPTION 'No cards to order.' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(DISTINCT c) FROM unnest(p_cards) c) <> cardinality(p_cards) THEN RAISE EXCEPTION 'Card keys must be distinct.' USING ERRCODE = 'P0001'; END IF;
  SELECT md5(string_agg(c, chr(31) ORDER BY c)) INTO h FROM unnest(p_cards) c;
  SELECT card_order INTO res FROM public.stage12_card_orders WHERE session_id = p_session_id AND card_set_hash = h;
  IF res IS NOT NULL THEN RETURN res; END IF;
  INSERT INTO public.stage12_card_orders (session_id, card_set_hash, card_order, created_by)
  SELECT p_session_id, h, jsonb_agg(c ORDER BY r), uid FROM (SELECT c, random() AS r FROM unnest(p_cards) c) x
  ON CONFLICT (session_id, card_set_hash) DO NOTHING;
  SELECT card_order INTO res FROM public.stage12_card_orders WHERE session_id = p_session_id AND card_set_hash = h;
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.bg_stage12_card_order(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_stage12_card_order(uuid, text[]) TO authenticated;

CREATE FUNCTION public.bg_incumbent_continue_to_creative(p_session_id uuid, p_note text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid uuid := auth.uid(); r public.incumbent_records%ROWTYPE; d jsonb; did uuid;
BEGIN
  IF uid IS NULL OR NOT public.bg_is_admin(uid) THEN RAISE EXCEPTION 'Only an Admin can continue this run to creative.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.incumbent_records WHERE session_id = p_session_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This run has no existing strategy under test.' USING ERRCODE = 'P0001'; END IF;
  SELECT payload INTO d FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'verdict_decision' ORDER BY created_at DESC LIMIT 1;
  IF d IS NULL THEN RAISE EXCEPTION 'Record the verdict decision first.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(btrim(d->'proceeding'->>'proposition'), '') = '' OR coalesce((d->'proceeding'->>'blocked')::boolean, false) THEN RAISE EXCEPTION 'Choose which proposition goes forward first.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO did FROM public.incumbent_decisions WHERE session_id = p_session_id AND kind = 'creative_continuation' AND payload->>'verdict_decided_at' = d->>'decided_at' LIMIT 1;
  IF did IS NOT NULL THEN RETURN did; END IF;
  INSERT INTO public.incumbent_decisions (record_id, session_id, kind, payload, actor)
  VALUES (r.id, p_session_id, 'creative_continuation', jsonb_build_object('proposition', d->'proceeding'->>'proposition', 'source', d->'proceeding'->>'source', 'creative_direction', d->'proceeding'->>'creative_direction', 'governing_verdict', d->>'governing_verdict', 'verdict_decided_at', d->>'decided_at', 'note', nullif(btrim(coalesce(p_note, '')), ''), 'continued_by', uid, 'continued_at', now()), uid)
  RETURNING id INTO did;
  RETURN did;
END $$;
REVOKE ALL ON FUNCTION public.bg_incumbent_continue_to_creative(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bg_incumbent_continue_to_creative(uuid, text) TO authenticated;