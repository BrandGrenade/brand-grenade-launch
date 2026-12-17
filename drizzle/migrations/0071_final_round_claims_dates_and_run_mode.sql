-- Partial source dates ("2022-05", "Undated") were refused by the date column, so whole claim sets failed to save.
-- The date as written is kept in its own text column; source_date keeps full dates only.
ALTER TABLE public.synthesiser_claims ADD COLUMN IF NOT EXISTS source_date_text text;
COMMENT ON COLUMN public.synthesiser_claims.source_date_text IS 'Source date exactly as extracted (YYYY, YYYY-MM, YYYY-MM-DD or Undated). source_date holds it only when it is a full date.';
UPDATE public.synthesiser_claims SET source_date_text = source_date::text WHERE source_date IS NOT NULL AND source_date_text IS NULL;

CREATE OR REPLACE VIEW public.brand_register_sessions WITH (security_invoker = true) AS
 SELECT id,
    brand_name,
    category,
    status,
    current_stage,
    created_at,
    updated_at,
    phase_2_status,
    stage_status,
    interrupted_stage,
    last_heartbeat_at,
    is_preflight_test,
    stage_16_consulting_output IS NOT NULL AS has_stage_16_consulting,
    stage_17_output IS NOT NULL AS has_stage_17,
    stage_22_output IS NOT NULL AS has_stage_22,
    bg_client_id,
    engagement_id,
    brief_type,
    run_mode,
    archived_at,
    COALESCE(stage_16_consulting_output, stage_16_agency_output, stage_16_workshop_output, stage_16_vision_output, stage_16_valuation_output) IS NOT NULL AS has_stage_16,
    stage_17b_output IS NOT NULL AS has_stage_17b,
    stage_18_output IS NOT NULL AS has_stage_18,
    stage_19_output IS NOT NULL AS has_stage_19,
    stage_20_output IS NOT NULL AS has_stage_20,
    COALESCE(stage_20_approved, false) AS stage_20_approved,
    stage_20b_output IS NOT NULL AS has_stage_20b,
    stage_21_outputs IS NOT NULL AND (stage_21_outputs <> ALL (ARRAY['{}'::jsonb, '[]'::jsonb, 'null'::jsonb])) AS has_stage_21,
    stage_15_output IS NOT NULL AS has_stage_15,
    CASE
      WHEN (exploration_brief ->> 'mode') IN ('turnaround', 'headroom') THEN exploration_brief ->> 'mode'
      WHEN validate_brief IS NOT NULL THEN 'validate'
      WHEN brief_type = 'deal' THEN 'deal'
      ELSE 'campaign'
    END AS analysis_mode
   FROM sessions s
  WHERE NOT (exploration_brief IS NOT NULL AND test_copy_of IS NOT NULL);

CREATE OR REPLACE FUNCTION public.hub_sessions_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c text := NEW.hub_client; j text := NEW.hub_job; a text; fp text; t text := NEW.brand_name; tm text; k text;
BEGIN
  IF c IS NULL THEN RETURN NEW; END IF;
  a := public.hub_actor(NEW.user_id);
  -- Name the analysis (Campaign, Deal, Validate, Turnaround, Headroom) on every Hub event for the run.
  tm := NEW.brand_name || ' (' || CASE
      WHEN (NEW.exploration_brief ->> 'mode') IN ('turnaround', 'headroom') THEN initcap(NEW.exploration_brief ->> 'mode')
      WHEN NEW.validate_brief IS NOT NULL THEN 'Validate'
      WHEN NEW.brief_type = 'deal' THEN 'Deal'
      ELSE 'Campaign' END || ')';
  fp := public.hub_fp(jsonb_build_object('brief', NEW.brief_text, 'research_ids', '[]'::jsonb));
  IF TG_OP = 'INSERT' OR OLD.hub_client IS NULL THEN
    PERFORM public.hub_enqueue(c,j,'room-03','run_started','Strategy Pipeline run started — '||tm,a,fp,NULL);
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'complete' AND OLD.status IS DISTINCT FROM 'complete' THEN
      PERFORM public.hub_enqueue(c,j,'room-03','run_completed','Strategy Pipeline run completed — '||tm,a,fp,NULL);
    END IF;
    FOREACH k IN ARRAY ARRAY['a','b','c','d','e','f'] LOOP
      IF coalesce((to_jsonb(NEW)->>('checkpoint_'||k||'_confirmed'))::boolean,false) AND NOT coalesce((to_jsonb(OLD)->>('checkpoint_'||k||'_confirmed'))::boolean,false) THEN
        PERFORM public.hub_enqueue(c,j,'room-03','review_decision','Checkpoint '||upper(k)||' approved — '||tm,a,NULL,NULL);
      END IF;
    END LOOP;
    IF NEW.strategy_signoff_confirmed AND NOT OLD.strategy_signoff_confirmed THEN
      PERFORM public.hub_enqueue(c,j,'room-03','signed_off','Strategy signed off — '||tm,a,NULL,NULL);
    END IF;
    IF NEW.strategy_signoff_stop AND NOT OLD.strategy_signoff_stop THEN
      PERFORM public.hub_enqueue(c,j,'room-03','review_decision','Strategy sent back at sign-off — '||tm,a,NULL,NULL);
    END IF;
    FOREACH k IN ARRAY ARRAY['consulting','agency','workshop'] LOOP
      IF to_jsonb(NEW)->>('doc_'||k||'_status') = 'ready' AND (to_jsonb(OLD)->>('doc_'||k||'_status')) IS DISTINCT FROM 'ready' THEN
        PERFORM public.hub_enqueue(c,j,'room-03','document_created',initcap(k)||' document — '||tm,a,fp,
          public.hub_doc(initcap(k)||' document — '||t, 'session:'||NEW.id||':'||k));
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $function$;
