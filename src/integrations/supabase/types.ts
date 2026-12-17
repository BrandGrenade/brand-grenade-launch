export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      bg_access_keys: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          key_hash: string
          label: string
          revoked_at: string | null
          scope: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          key_hash: string
          label: string
          revoked_at?: string | null
          scope: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          key_hash?: string
          label?: string
          revoked_at?: string | null
          scope?: string
        }
        Relationships: []
      }
      bg_access_log: {
        Row: {
          client_ref: string | null
          created_at: string
          error_code: string | null
          id: number
          key_id: string | null
          outcome: string
          output_id: string | null
          request: string | null
          request_id: string
          run_id: string | null
          scope: string | null
        }
        ComputedFields: never
        Insert: {
          client_ref?: string | null
          created_at?: string
          error_code?: string | null
          id?: never
          key_id?: string | null
          outcome: string
          output_id?: string | null
          request?: string | null
          request_id: string
          run_id?: string | null
          scope?: string | null
        }
        Update: {
          client_ref?: string | null
          created_at?: string
          error_code?: string | null
          id?: never
          key_id?: string | null
          outcome?: string
          output_id?: string | null
          request?: string | null
          request_id?: string
          run_id?: string | null
          scope?: string | null
        }
        Relationships: []
      }
      bg_clients: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string | null
        }
        Relationships: []
      }
      bg_engagements: {
        Row: {
          bg_client_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          bg_client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          bg_client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_engagements_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_exploration_assessments: {
        Row: {
          baseline_job_id: string
          created_at: string
          id: string
          outputs: NonNullable<Json>
          run_version: number
          selected_smp: string | null
          selection_confirmed_at: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          baseline_job_id: string
          created_at?: string
          id?: string
          outputs: NonNullable<Json>
          run_version: number
          selected_smp?: string | null
          selection_confirmed_at?: string | null
          session_id: string
        }
        Update: {
          baseline_job_id?: string
          created_at?: string
          id?: string
          outputs?: NonNullable<Json>
          run_version?: number
          selected_smp?: string | null
          selection_confirmed_at?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_exploration_assessments_baseline_job_id_fkey"
            columns: ["baseline_job_id"]
            isOneToOne: false
            referencedRelation: "current_position_addon_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bg_exploration_assessments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bg_exploration_assessments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_exploration_attempts: {
        Row: {
          attempt: number
          created_at: string
          error: string | null
          generation: number
          id: string
          job_id: string
          raw_output: string | null
        }
        ComputedFields: never
        Insert: {
          attempt: number
          created_at?: string
          error?: string | null
          generation?: number
          id?: string
          job_id: string
          raw_output?: string | null
        }
        Update: {
          attempt?: number
          created_at?: string
          error?: string | null
          generation?: number
          id?: string
          job_id?: string
          raw_output?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bg_exploration_attempts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "bg_exploration_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_exploration_jobs: {
        Row: {
          created_at: string
          error: string | null
          generation: number
          id: string
          lease_token: string | null
          lease_until: string | null
          projection_jobs: NonNullable<Json>
          session_id: string
          status: string
          wake_token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          generation?: number
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          projection_jobs?: NonNullable<Json>
          session_id: string
          status?: string
          wake_token?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          generation?: number
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          projection_jobs?: NonNullable<Json>
          session_id?: string
          status?: string
          wake_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_exploration_jobs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bg_exploration_jobs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_external_ids: {
        Row: {
          bg_client_id: string
          created_at: string
          created_by: string | null
          engagement_id: string | null
          external_id: string
          id: string
          system: string
        }
        ComputedFields: never
        Insert: {
          bg_client_id: string
          created_at?: string
          created_by?: string | null
          engagement_id?: string | null
          external_id: string
          id?: string
          system: string
        }
        Update: {
          bg_client_id?: string
          created_at?: string
          created_by?: string | null
          engagement_id?: string | null
          external_id?: string
          id?: string
          system?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_external_ids_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bg_external_ids_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_hub_batch_attempts: {
        Row: {
          attempt_no: number
          batch_id: string
          brand_id: string
          created_at: string
          error: string | null
          id: string
          kind: string
          result: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_no: number
          batch_id: string
          brand_id: string
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          result?: Json | null
          status: string
        }
        Update: {
          attempt_no?: number
          batch_id?: string
          brand_id?: string
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          result?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_hub_batch_attempts_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "bg_hub_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_hub_batches: {
        Row: {
          analyses: string[]
          bg_client_id: string
          brands: string[]
          created_at: string
          id: string
          key_id: string
          market: string | null
        }
        ComputedFields: never
        Insert: {
          analyses: string[]
          bg_client_id: string
          brands: string[]
          created_at?: string
          id?: string
          key_id: string
          market?: string | null
        }
        Update: {
          analyses?: string[]
          bg_client_id?: string
          brands?: string[]
          created_at?: string
          id?: string
          key_id?: string
          market?: string | null
        }
        Relationships: []
      }
      bg_link_events: {
        Row: {
          bg_client_id: string | null
          created_at: string
          engagement_id: string | null
          from_status: string | null
          id: string
          linked_by: string | null
          run_id: string
          run_table: string
          source: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          bg_client_id?: string | null
          created_at?: string
          engagement_id?: string | null
          from_status?: string | null
          id?: string
          linked_by?: string | null
          run_id: string
          run_table: string
          source: string
          to_status: string
        }
        Update: {
          bg_client_id?: string | null
          created_at?: string
          engagement_id?: string | null
          from_status?: string | null
          id?: string
          linked_by?: string | null
          run_id?: string
          run_table?: string
          source?: string
          to_status?: string
        }
        Relationships: []
      }
      bg_modelled_projections: {
        Row: {
          baseline_job_id: string
          baseline_version: number
          created_at: string
          id: string
          job_id: string
          method_version: string
          output: NonNullable<Json>
          scorer_prompt_version: string
        }
        ComputedFields: never
        Insert: {
          baseline_job_id: string
          baseline_version: number
          created_at?: string
          id?: string
          job_id: string
          method_version: string
          output: NonNullable<Json>
          scorer_prompt_version: string
        }
        Update: {
          baseline_job_id?: string
          baseline_version?: number
          created_at?: string
          id?: string
          job_id?: string
          method_version?: string
          output?: NonNullable<Json>
          scorer_prompt_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_modelled_projections_baseline_job_id_fkey"
            columns: ["baseline_job_id"]
            isOneToOne: false
            referencedRelation: "current_position_addon_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bg_modelled_projections_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "bg_projection_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_projection_attempts: {
        Row: {
          attempt: number
          created_at: string
          error: string | null
          id: string
          job_id: string
          raw_output: string | null
          usage: Json | null
        }
        ComputedFields: never
        Insert: {
          attempt: number
          created_at?: string
          error?: string | null
          id?: string
          job_id: string
          raw_output?: string | null
          usage?: Json | null
        }
        Update: {
          attempt?: number
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string
          raw_output?: string | null
          usage?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "bg_projection_attempts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "bg_projection_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      bg_projection_jobs: {
        Row: {
          baseline_job_id: string
          baseline_snapshot: NonNullable<Json>
          bg_client_id: string
          created_at: string
          error: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          proposed_change: NonNullable<Json>
          status: string
          wake_token: string
        }
        ComputedFields: never
        Insert: {
          baseline_job_id: string
          baseline_snapshot: NonNullable<Json>
          bg_client_id: string
          created_at?: string
          error?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          proposed_change: NonNullable<Json>
          status?: string
          wake_token?: string
        }
        Update: {
          baseline_job_id?: string
          baseline_snapshot?: NonNullable<Json>
          bg_client_id?: string
          created_at?: string
          error?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          proposed_change?: NonNullable<Json>
          status?: string
          wake_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "bg_projection_jobs_baseline_job_id_fkey"
            columns: ["baseline_job_id"]
            isOneToOne: false
            referencedRelation: "current_position_addon_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_asset_rules: {
        Row: {
          brand_key: string
          brand_name: string
          colours: string | null
          created_at: string
          id: string
          legal_lines: string | null
          logo_references: string | null
          notes: string | null
          packaging_rules: string | null
          typography: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          brand_key: string
          brand_name: string
          colours?: string | null
          created_at?: string
          id?: string
          legal_lines?: string | null
          logo_references?: string | null
          notes?: string | null
          packaging_rules?: string | null
          typography?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          brand_key?: string
          brand_name?: string
          colours?: string | null
          created_at?: string
          id?: string
          legal_lines?: string | null
          logo_references?: string | null
          notes?: string | null
          packaging_rules?: string | null
          typography?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      briefing_room_workspaces: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          bg_client_id: string | null
          bg_source_id: string | null
          brand_name: string
          category: string
          created_at: string
          diagnosis: Json | null
          earlier_versions_kept: boolean
          engagement_id: string | null
          hub_client: string | null
          hub_ctx: string | null
          hub_job: string | null
          id: string
          last_error: string | null
          link_status: string
          lock_reason: string | null
          locked_at: string | null
          locked_by: string | null
          raw_brief: string
          relevance: Json | null
          selected_frame: string | null
          selected_tension_index: number | null
          status: string
          supporting_evidence: NonNullable<Json>
          tensions: Json | null
          truths: Json | null
          updated_at: string
          user_id: string
          version_actor: string | null
          version_reason: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          bg_source_id?: string | null
          brand_name?: string
          category?: string
          created_at?: string
          diagnosis?: Json | null
          earlier_versions_kept?: boolean
          engagement_id?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          last_error?: string | null
          link_status?: string
          lock_reason?: string | null
          locked_at?: string | null
          locked_by?: string | null
          raw_brief?: string
          relevance?: Json | null
          selected_frame?: string | null
          selected_tension_index?: number | null
          status?: string
          supporting_evidence?: NonNullable<Json>
          tensions?: Json | null
          truths?: Json | null
          updated_at?: string
          user_id: string
          version_actor?: string | null
          version_reason?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          bg_source_id?: string | null
          brand_name?: string
          category?: string
          created_at?: string
          diagnosis?: Json | null
          earlier_versions_kept?: boolean
          engagement_id?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          last_error?: string | null
          link_status?: string
          lock_reason?: string | null
          locked_at?: string | null
          locked_by?: string | null
          raw_brief?: string
          relevance?: Json | null
          selected_frame?: string | null
          selected_tension_index?: number | null
          status?: string
          supporting_evidence?: NonNullable<Json>
          tensions?: Json | null
          truths?: Json | null
          updated_at?: string
          user_id?: string
          version_actor?: string | null
          version_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "briefing_room_workspaces_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "briefing_room_workspaces_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_prompt_versions: {
        Row: {
          created_at: string
          created_by: string | null
          direction_id: string
          fidelity: Json | null
          id: string
          origin: string
          run_id: string
          session_id: string
          text: string
          version_no: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          direction_id: string
          fidelity?: Json | null
          id?: string
          origin?: string
          run_id: string
          session_id: string
          text: string
          version_no: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          direction_id?: string
          fidelity?: Json | null
          id?: string
          origin?: string
          run_id?: string
          session_id?: string
          text?: string
          version_no?: number
        }
        Relationships: []
      }
      checkpoint_confirmations: {
        Row: {
          checkpoint: string
          confirmed_at: string
          confirmed_by: string
          id: string
          selected_smp: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          checkpoint: string
          confirmed_at?: string
          confirmed_by: string
          id?: string
          selected_smp?: string | null
          session_id: string
        }
        Update: {
          checkpoint?: string
          confirmed_at?: string
          confirmed_by?: string
          id?: string
          selected_smp?: string | null
          session_id?: string
        }
        Relationships: []
      }
      current_position_addon_attempts: {
        Row: {
          attempt: number
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          job_id: string
          raw_output: string
          result: Json | null
          stage: string
        }
        ComputedFields: never
        Insert: {
          attempt: number
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          job_id: string
          raw_output?: string
          result?: Json | null
          stage: string
        }
        Update: {
          attempt?: number
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          job_id?: string
          raw_output?: string
          result?: Json | null
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "current_position_addon_attempts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "current_position_addon_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      current_position_addon_jobs: {
        Row: {
          actor_id: string
          completed_at: string | null
          completed_stages: string[]
          created_at: string
          entry_path: string
          error_code: string | null
          error_message: string | null
          heartbeat_at: string | null
          id: string
          lease_token: string | null
          lease_until: string | null
          proposition: string
          published_version: number | null
          results: NonNullable<Json>
          session_id: string
          source_fingerprint: string
          source_manifest: NonNullable<Json>
          source_version: number
          status: string
          valuation_document: string | null
          valuation_document_error: string | null
          valuation_document_saved_at: string | null
          wake_token: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          completed_at?: string | null
          completed_stages?: string[]
          created_at?: string
          entry_path?: string
          error_code?: string | null
          error_message?: string | null
          heartbeat_at?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          proposition: string
          published_version?: number | null
          results?: NonNullable<Json>
          session_id: string
          source_fingerprint: string
          source_manifest: NonNullable<Json>
          source_version: number
          status?: string
          valuation_document?: string | null
          valuation_document_error?: string | null
          valuation_document_saved_at?: string | null
          wake_token?: string
        }
        Update: {
          actor_id?: string
          completed_at?: string | null
          completed_stages?: string[]
          created_at?: string
          entry_path?: string
          error_code?: string | null
          error_message?: string | null
          heartbeat_at?: string | null
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          proposition?: string
          published_version?: number | null
          results?: NonNullable<Json>
          session_id?: string
          source_fingerprint?: string
          source_manifest?: NonNullable<Json>
          source_version?: number
          status?: string
          valuation_document?: string | null
          valuation_document_error?: string | null
          valuation_document_saved_at?: string | null
          wake_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "current_position_addon_jobs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "current_position_addon_jobs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_request_rate: {
        Row: {
          created_at: string
          id: number
          ip_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          ip_hash: string
        }
        Update: {
          created_at?: string
          id?: number
          ip_hash?: string
        }
        Relationships: []
      }
      demo_requests: {
        Row: {
          company: string
          created_at: string
          email: string
          email_error: string | null
          email_sent: boolean
          id: string
          message: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          company: string
          created_at?: string
          email: string
          email_error?: string | null
          email_sent?: boolean
          id?: string
          message?: string | null
          name: string
        }
        Update: {
          company?: string
          created_at?: string
          email?: string
          email_error?: string | null
          email_sent?: boolean
          id?: string
          message?: string | null
          name?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      hub_outbox: {
        Row: {
          attempts: number
          created_at: string
          doc_bytes: number | null
          doc_delivery: string | null
          hub_client: string
          hub_job: string | null
          id: string
          last_error: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          doc_bytes?: number | null
          doc_delivery?: string | null
          hub_client: string
          hub_job?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          payload: NonNullable<Json>
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          doc_bytes?: number | null
          doc_delivery?: string | null
          hub_client?: string
          hub_job?: string | null
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          sent_at?: string | null
          status?: string
        }
        Relationships: []
      }
      incumbent_decisions: {
        Row: {
          actor: string
          created_at: string
          id: string
          kind: string
          payload: NonNullable<Json>
          record_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          id?: string
          kind: string
          payload: NonNullable<Json>
          record_id: string
          session_id: string
        }
        Update: {
          actor?: string
          created_at?: string
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          record_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "incumbent_decisions_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "incumbent_records"
            referencedColumns: ["id"]
          },
        ]
      }
      incumbent_documents: {
        Row: {
          created_at: string
          document_date: string | null
          extracted_text: string
          extraction: Json | null
          file_hash: string
          file_name: string
          id: string
          label: string
          owner: string
          session_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_date?: string | null
          extracted_text: string
          extraction?: Json | null
          file_hash: string
          file_name: string
          id?: string
          label?: string
          owner: string
          session_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          document_date?: string | null
          extracted_text?: string
          extraction?: Json | null
          file_hash?: string
          file_name?: string
          id?: string
          label?: string
          owner?: string
          session_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      incumbent_execution_ratings: {
        Row: {
          checks: Json | null
          created_at: string
          created_by: string
          id: string
          market: string
          rating: string
          record_id: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          checks?: Json | null
          created_at?: string
          created_by?: string
          id?: string
          market: string
          rating: string
          record_id: string
          result: NonNullable<Json>
        }
        Update: {
          checks?: Json | null
          created_at?: string
          created_by?: string
          id?: string
          market?: string
          rating?: string
          record_id?: string
          result?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "incumbent_execution_ratings_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "incumbent_records"
            referencedColumns: ["id"]
          },
        ]
      }
      incumbent_item_stances: {
        Row: {
          created_at: string
          created_by: string
          element: string
          id: string
          item_ref: string
          record_id: string
          set_by: string
          stance: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          element: string
          id?: string
          item_ref: string
          record_id: string
          set_by: string
          stance: string
        }
        Update: {
          created_at?: string
          created_by?: string
          element?: string
          id?: string
          item_ref?: string
          record_id?: string
          set_by?: string
          stance?: string
        }
        Relationships: [
          {
            foreignKeyName: "incumbent_item_stances_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "incumbent_records"
            referencedColumns: ["id"]
          },
        ]
      }
      incumbent_market_items: {
        Row: {
          channel: string
          claim: string
          created_at: string
          created_by: string
          element: string
          evidence_type: string | null
          feeds: string | null
          heading: string | null
          id: string
          label: string
          limitations: string | null
          market: string
          origin: string
          period_covered: string | null
          published_on: string
          published_text: string | null
          record_id: string
          ref: string
          retrieved_on: string
          source: string | null
          stance: string
          url: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          claim: string
          created_at?: string
          created_by?: string
          element: string
          evidence_type?: string | null
          feeds?: string | null
          heading?: string | null
          id?: string
          label: string
          limitations?: string | null
          market: string
          origin?: string
          period_covered?: string | null
          published_on: string
          published_text?: string | null
          record_id: string
          ref: string
          retrieved_on: string
          source?: string | null
          stance: string
          url: string
        }
        Update: {
          channel?: string
          claim?: string
          created_at?: string
          created_by?: string
          element?: string
          evidence_type?: string | null
          feeds?: string | null
          heading?: string | null
          id?: string
          label?: string
          limitations?: string | null
          market?: string
          origin?: string
          period_covered?: string | null
          published_on?: string
          published_text?: string | null
          record_id?: string
          ref?: string
          retrieved_on?: string
          source?: string | null
          stance?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "incumbent_market_items_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "incumbent_records"
            referencedColumns: ["id"]
          },
        ]
      }
      incumbent_records: {
        Row: {
          citation: NonNullable<Json>
          confirmed_at: string
          confirmed_by: string
          corrected_from_source: boolean
          document_deleted_at: string | null
          enactment: NonNullable<Json>
          id: string
          level: string
          scope: NonNullable<Json>
          session_id: string | null
          source_references: NonNullable<Json>
          statement: string
          structured: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          citation: NonNullable<Json>
          confirmed_at?: string
          confirmed_by: string
          corrected_from_source?: boolean
          document_deleted_at?: string | null
          enactment?: NonNullable<Json>
          id?: string
          level: string
          scope: NonNullable<Json>
          session_id?: string | null
          source_references?: NonNullable<Json>
          statement: string
          structured: NonNullable<Json>
          user_id: string
        }
        Update: {
          citation?: NonNullable<Json>
          confirmed_at?: string
          confirmed_by?: string
          corrected_from_source?: boolean
          document_deleted_at?: string | null
          enactment?: NonNullable<Json>
          id?: string
          level?: string
          scope?: NonNullable<Json>
          session_id?: string | null
          source_references?: NonNullable<Json>
          statement?: string
          structured?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      incumbent_search_log: {
        Row: {
          channel: string
          completed: boolean
          created_at: string
          created_by: string
          id: string
          items_found: number
          market: string
          origin: string
          period_months: number
          query: string
          record_id: string
          searched_on: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          completed: boolean
          created_at?: string
          created_by?: string
          id?: string
          items_found: number
          market: string
          origin?: string
          period_months: number
          query: string
          record_id: string
          searched_on: string
        }
        Update: {
          channel?: string
          completed?: boolean
          created_at?: string
          created_by?: string
          id?: string
          items_found?: number
          market?: string
          origin?: string
          period_months?: number
          query?: string
          record_id?: string
          searched_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "incumbent_search_log_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "incumbent_records"
            referencedColumns: ["id"]
          },
        ]
      }
      intelligence_report_versions: {
        Row: {
          created_at: string
          final_report: string | null
          id: string
          reason: string
          report_metadata: Json | null
          session_id: string
          territory_count: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          final_report?: string | null
          id?: string
          reason: string
          report_metadata?: Json | null
          session_id: string
          territory_count?: number | null
          user_id: string
        }
        Update: {
          created_at?: string
          final_report?: string | null
          id?: string
          reason?: string
          report_metadata?: Json | null
          session_id?: string
          territory_count?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intelligence_report_versions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "intelligence_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      intelligence_sessions: {
        Row: {
          additional_context: string | null
          archived_at: string | null
          archived_by: string | null
          bg_client_id: string | null
          brand_name: string
          category: string | null
          completed_at: string | null
          created_at: string
          current_layer: number
          engagement_id: string | null
          final_report: string | null
          handoff_payload: Json | null
          handoff_written_at: string | null
          hub_client: string | null
          hub_ctx: string | null
          hub_job: string | null
          id: string
          input_audience_segmentation: string | null
          input_bg_intel_pack: string | null
          input_brand_health: string | null
          input_competitive_audit: string | null
          input_cultural_trends: string | null
          input_files: Json | null
          input_primary_consumer: string | null
          last_error: string | null
          layer_1_output: string | null
          layer_10_output: string | null
          layer_2_output: string | null
          layer_3_output: string | null
          layer_4_output: string | null
          layer_5_output: string | null
          layer_6_output: string | null
          layer_7_output: string | null
          layer_8_output: string | null
          layer_9_output: string | null
          link_status: string
          report_metadata: Json | null
          retry_count: number
          stage_status: string | null
          started_at: string | null
          status: string
          territory_input: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          additional_context?: string | null
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          brand_name: string
          category?: string | null
          completed_at?: string | null
          created_at?: string
          current_layer?: number
          engagement_id?: string | null
          final_report?: string | null
          handoff_payload?: Json | null
          handoff_written_at?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          input_audience_segmentation?: string | null
          input_bg_intel_pack?: string | null
          input_brand_health?: string | null
          input_competitive_audit?: string | null
          input_cultural_trends?: string | null
          input_files?: Json | null
          input_primary_consumer?: string | null
          last_error?: string | null
          layer_1_output?: string | null
          layer_10_output?: string | null
          layer_2_output?: string | null
          layer_3_output?: string | null
          layer_4_output?: string | null
          layer_5_output?: string | null
          layer_6_output?: string | null
          layer_7_output?: string | null
          layer_8_output?: string | null
          layer_9_output?: string | null
          link_status?: string
          report_metadata?: Json | null
          retry_count?: number
          stage_status?: string | null
          started_at?: string | null
          status?: string
          territory_input?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          additional_context?: string | null
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          brand_name?: string
          category?: string | null
          completed_at?: string | null
          created_at?: string
          current_layer?: number
          engagement_id?: string | null
          final_report?: string | null
          handoff_payload?: Json | null
          handoff_written_at?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          input_audience_segmentation?: string | null
          input_bg_intel_pack?: string | null
          input_brand_health?: string | null
          input_competitive_audit?: string | null
          input_cultural_trends?: string | null
          input_files?: Json | null
          input_primary_consumer?: string | null
          last_error?: string | null
          layer_1_output?: string | null
          layer_10_output?: string | null
          layer_2_output?: string | null
          layer_3_output?: string | null
          layer_4_output?: string | null
          layer_5_output?: string | null
          layer_6_output?: string | null
          layer_7_output?: string | null
          layer_8_output?: string | null
          layer_9_output?: string | null
          link_status?: string
          report_metadata?: Json | null
          retry_count?: number
          stage_status?: string | null
          started_at?: string | null
          status?: string
          territory_input?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intelligence_sessions_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intelligence_sessions_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      job_supervision: {
        Row: {
          attempts: number
          created_at: string
          detail: string | null
          domain: string
          first_seen_at: string
          id: string
          job_id: string
          last_attempt_at: string | null
          last_error: string | null
          next_attempt_at: string | null
          owner_user_id: string | null
          state: string
          total_attempts: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          detail?: string | null
          domain: string
          first_seen_at?: string
          id?: string
          job_id: string
          last_attempt_at?: string | null
          last_error?: string | null
          next_attempt_at?: string | null
          owner_user_id?: string | null
          state?: string
          total_attempts?: number
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          detail?: string | null
          domain?: string
          first_seen_at?: string
          id?: string
          job_id?: string
          last_attempt_at?: string | null
          last_error?: string | null
          next_attempt_at?: string | null
          owner_user_id?: string | null
          state?: string
          total_attempts?: number
          updated_at?: string
        }
        Relationships: []
      }
      preflight_checks: {
        Row: {
          check_type: string
          completed_at: string | null
          created_at: string
          id: string
          overall_result: string | null
          override_reason: string | null
          override_session_id: string | null
          override_timestamp: string | null
          override_used: boolean
          started_at: string
          started_by: string | null
          status: string
          tier_one_results: Json | null
          tier_two_results: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          check_type: string
          completed_at?: string | null
          created_at?: string
          id?: string
          overall_result?: string | null
          override_reason?: string | null
          override_session_id?: string | null
          override_timestamp?: string | null
          override_used?: boolean
          started_at?: string
          started_by?: string | null
          status?: string
          tier_one_results?: Json | null
          tier_two_results?: Json | null
          updated_at?: string
        }
        Update: {
          check_type?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          overall_result?: string | null
          override_reason?: string | null
          override_session_id?: string | null
          override_timestamp?: string | null
          override_used?: boolean
          started_at?: string
          started_by?: string | null
          status?: string
          tier_one_results?: Json | null
          tier_two_results?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preflight_checks_override_session_id_fkey"
            columns: ["override_session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preflight_checks_override_session_id_fkey"
            columns: ["override_session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      repositories: {
        Row: {
          created_at: string
          disclaimer: string | null
          intro: string
          slug: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          disclaimer?: string | null
          intro?: string
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          disclaimer?: string | null
          intro?: string
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      repository_access_log: {
        Row: {
          created_at: string
          document_id: string | null
          document_title: string | null
          event_type: string
          id: string
          ip_address: string | null
          repository_slug: string
          user_agent: string | null
          visitor_id: string | null
          visitor_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_id?: string | null
          document_title?: string | null
          event_type: string
          id?: string
          ip_address?: string | null
          repository_slug: string
          user_agent?: string | null
          visitor_id?: string | null
          visitor_name?: string | null
        }
        Update: {
          created_at?: string
          document_id?: string | null
          document_title?: string | null
          event_type?: string
          id?: string
          ip_address?: string | null
          repository_slug?: string
          user_agent?: string | null
          visitor_id?: string | null
          visitor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "repository_access_log_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "repository_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repository_access_log_visitor_id_fkey"
            columns: ["visitor_id"]
            isOneToOne: false
            referencedRelation: "repository_visitors"
            referencedColumns: ["id"]
          },
        ]
      }
      repository_documents: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          file_type: string
          id: string
          repository_slug: string
          storage_path: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          file_type: string
          id?: string
          repository_slug: string
          storage_path: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          file_type?: string
          id?: string
          repository_slug?: string
          storage_path?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repository_documents_repository_slug_fkey"
            columns: ["repository_slug"]
            isOneToOne: false
            referencedRelation: "repositories"
            referencedColumns: ["slug"]
          },
        ]
      }
      repository_visitors: {
        Row: {
          created_at: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          organisation: string | null
          password_hash: string
          password_hash_bcrypt: string | null
          plaintext_password: string | null
          repository_slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          organisation?: string | null
          password_hash: string
          password_hash_bcrypt?: string | null
          plaintext_password?: string | null
          repository_slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organisation?: string | null
          password_hash?: string
          password_hash_bcrypt?: string | null
          plaintext_password?: string | null
          repository_slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "repository_visitors_repository_slug_fkey"
            columns: ["repository_slug"]
            isOneToOne: false
            referencedRelation: "repositories"
            referencedColumns: ["slug"]
          },
        ]
      }
      run_lock_exemptions: {
        Row: {
          close_reason: string | null
          closed_at: string | null
          format: string | null
          id: string
          open_reason: string
          opened_at: string
          opened_by: string
          run_id: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          close_reason?: string | null
          closed_at?: string | null
          format?: string | null
          id?: string
          open_reason: string
          opened_at?: string
          opened_by: string
          run_id: string
          scope: string
        }
        Update: {
          close_reason?: string | null
          closed_at?: string | null
          format?: string | null
          id?: string
          open_reason?: string
          opened_at?: string
          opened_by?: string
          run_id?: string
          scope?: string
        }
        Relationships: []
      }
      run_output_versions: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          field: string
          id: string
          reason: string
          run_id: string
          run_table: string
          version_no: number
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          field: string
          id?: string
          reason: string
          run_id: string
          run_table: string
          version_no: number
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          field?: string
          id?: string
          reason?: string
          run_id?: string
          run_table?: string
          version_no?: number
        }
        Relationships: []
      }
      saved_briefs: {
        Row: {
          bg_client_id: string | null
          bg_source_id: string | null
          brand_name: string
          brief_fields: Json | null
          brief_id: string
          brief_text: string
          category: string
          created_at: string
          engagement_id: string | null
          hub_client: string | null
          hub_ctx: string | null
          hub_job: string | null
          link_status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bg_client_id?: string | null
          bg_source_id?: string | null
          brand_name: string
          brief_fields?: Json | null
          brief_id?: string
          brief_text?: string
          category?: string
          created_at?: string
          engagement_id?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          link_status?: string
          user_id: string
        }
        Update: {
          bg_client_id?: string | null
          bg_source_id?: string | null
          brand_name?: string
          brief_fields?: Json | null
          brief_id?: string
          brief_text?: string
          category?: string
          created_at?: string
          engagement_id?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          link_status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_briefs_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_briefs_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      selection_versions: {
        Row: {
          checkpoint_c_confirmed_at: string | null
          id: string
          reason: string
          selected_loc_expression: string | null
          selected_smp: string | null
          selected_smp_field_name: string | null
          selection_engine: string | null
          selection_rationale: Json | null
          selection_source: string | null
          session_id: string
          stage_13_output: string | null
          stage_13_verdict: string | null
          superseded_at: string
          superseded_by: string | null
          version_no: number
        }
        ComputedFields: never
        Insert: {
          checkpoint_c_confirmed_at?: string | null
          id?: string
          reason: string
          selected_loc_expression?: string | null
          selected_smp?: string | null
          selected_smp_field_name?: string | null
          selection_engine?: string | null
          selection_rationale?: Json | null
          selection_source?: string | null
          session_id: string
          stage_13_output?: string | null
          stage_13_verdict?: string | null
          superseded_at?: string
          superseded_by?: string | null
          version_no: number
        }
        Update: {
          checkpoint_c_confirmed_at?: string | null
          id?: string
          reason?: string
          selected_loc_expression?: string | null
          selected_smp?: string | null
          selected_smp_field_name?: string | null
          selection_engine?: string | null
          selection_rationale?: Json | null
          selection_source?: string | null
          session_id?: string
          stage_13_output?: string | null
          stage_13_verdict?: string | null
          superseded_at?: string
          superseded_by?: string | null
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "selection_versions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "selection_versions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_collaborators: {
        Row: {
          claimed_at: string | null
          created_at: string
          email: string
          id: string
          invited_by: string
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by: string
          session_id: string
          user_id?: string | null
        }
        Update: {
          claimed_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          session_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_collaborators_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_collaborators_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          bg_client_id: string | null
          bg_source_id: string | null
          brand_audience_relationship: string | null
          brand_constraints: string | null
          brand_intel_assets: Json | null
          brand_intel_confirmed: boolean
          brand_intel_tone: string | null
          brand_intel_type: string | null
          brand_intel_values: string | null
          brand_intelligence: Json | null
          brand_name: string
          brand_organisational_context: string | null
          brand_positioning: string | null
          brand_product_truth: string | null
          brand_tone_of_voice: string | null
          brief_text: string
          brief_type: string
          brief_versions: NonNullable<Json>
          category: string
          checkpoint_a_confirmed: boolean
          checkpoint_a_confirmed_at: string | null
          checkpoint_a_confirmed_by: string | null
          checkpoint_a_notes: string | null
          checkpoint_b_confirmed: boolean
          checkpoint_b_confirmed_at: string | null
          checkpoint_b_confirmed_by: string | null
          checkpoint_b_notes: string | null
          checkpoint_c_confirmed: boolean
          checkpoint_c_confirmed_at: string | null
          checkpoint_c_confirmed_by: string | null
          checkpoint_c_notes: string | null
          checkpoint_d_confirmed: boolean
          checkpoint_d_confirmed_at: string | null
          checkpoint_d_confirmed_by: string | null
          checkpoint_d_notes: string | null
          checkpoint_e_confirmed: boolean
          checkpoint_e_confirmed_at: string | null
          checkpoint_e_confirmed_by: string | null
          checkpoint_e_notes: string | null
          checkpoint_f_confirmed: boolean
          checkpoint_f_confirmed_at: string | null
          checkpoint_f_confirmed_by: string | null
          checkpoint_f_notes: string | null
          continues_diagnostic_id: string | null
          created_at: string
          current_proposition: string | null
          current_proposition_date: string | null
          current_proposition_source: string | null
          current_stage: number
          deal_competitors: string[] | null
          deal_decision_date: string | null
          deal_decision_questions: string[] | null
          deal_depth: string | null
          deal_target_brands: string[] | null
          deal_transaction_type: string | null
          dev_mode: boolean
          diagnostic_status: string | null
          doc_agency_sections: Json | null
          doc_agency_status: string | null
          doc_agency_status_at: string | null
          doc_agency_url: string | null
          doc_consulting_sections: Json | null
          doc_consulting_status: string | null
          doc_consulting_status_at: string | null
          doc_consulting_url: string | null
          doc_workshop_sections: Json | null
          doc_workshop_status: string | null
          doc_workshop_status_at: string | null
          doc_workshop_url: string | null
          earlier_versions_kept: boolean
          engagement_id: string | null
          exploration_brief: Json | null
          hub_client: string | null
          hub_ctx: string | null
          hub_job: string | null
          id: string
          interrupted_at: string | null
          interrupted_stage: number | null
          is_preflight_test: boolean
          last_heartbeat_at: string | null
          link_status: string
          loc_classifier_rationale: string | null
          loc_decision_packages: Json | null
          loc_engine_outputs: Json | null
          loc_error: string | null
          loc_generated_at: string | null
          loc_retry_count: number
          loc_status: string | null
          loc_task_runner_up: string | null
          loc_task_type: string | null
          loc_validation: Json | null
          lock_reason: string | null
          locked_at: string | null
          locked_big_idea: string | null
          locked_big_idea_at: string | null
          locked_big_idea_lens: string | null
          locked_big_idea_run_id: string | null
          locked_by: string | null
          locked_campaign_line: string | null
          phase_2_current_stage: string
          phase_2_status: string
          retry_count: number
          retry_status: string | null
          run_mode: string
          selected_format: string | null
          selected_loc_expression: string | null
          selected_smp: string | null
          selected_smp_field_name: string | null
          selection_engine: string | null
          selection_rationale: Json | null
          selection_rationale_1: string | null
          selection_rationale_2: string | null
          selection_rationale_3: string | null
          selection_rationale_4: string | null
          selection_rationale_5: string | null
          selection_rationale_6: string | null
          selection_source: string | null
          stage_1_error: string | null
          stage_1_output: string | null
          stage_1_tension_score: number | null
          stage_10_error: string | null
          stage_10_output: string | null
          stage_10_structured: Json | null
          stage_10_structured_error: string | null
          stage_11_error: string | null
          stage_11_logic_version: number | null
          stage_11_output: string | null
          stage_11_structured: Json | null
          stage_11_structured_error: string | null
          stage_12_error: string | null
          stage_12_output: string | null
          stage_12_smps: Json | null
          stage_13_error: string | null
          stage_13_output: string | null
          stage_13_structured: Json | null
          stage_13_structured_error: string | null
          stage_13_verdict: string | null
          stage_13b_error: string | null
          stage_13b_output: string | null
          stage_14_error: string | null
          stage_14_output: string | null
          stage_14b_error: string | null
          stage_14b_output: string | null
          stage_14c_error: string | null
          stage_14c_output: string | null
          stage_15_clearance_status: string | null
          stage_15_error: string | null
          stage_15_output: string | null
          stage_16_agency_output: string | null
          stage_16_completed_formats: string[]
          stage_16_consulting_output: string | null
          stage_16_error: string | null
          stage_16_format: string | null
          stage_16_valuation_output: string | null
          stage_16_vision_output: string | null
          stage_16_workshop_output: string | null
          stage_17_error: string | null
          stage_17_output: string | null
          stage_17_selected_territory: string | null
          stage_17b_error: string | null
          stage_17b_output: string | null
          stage_18_detonation_line: string | null
          stage_18_error: string | null
          stage_18_output: string | null
          stage_18_selected_detonation: string | null
          stage_19_error: string | null
          stage_19_output: string | null
          stage_1b_output: string | null
          stage_1b_required: boolean
          stage_2_error: string | null
          stage_2_output: string | null
          stage_20_approved: boolean
          stage_20_error: string | null
          stage_20_output: string | null
          stage_20b_audience_input: Json | null
          stage_20b_error: string | null
          stage_20b_output: string | null
          stage_20l_approved: boolean
          stage_20l_error: string | null
          stage_20l_medium: string | null
          stage_20l_output: string | null
          stage_21_error: string | null
          stage_21_fidelity: Json | null
          stage_21_fidelity_override: Json | null
          stage_21_outputs: Json | null
          stage_22_brand_architecture: string | null
          stage_22_distinctive_assets: string | null
          stage_22_error: string | null
          stage_22_output: string | null
          stage_3_error: string | null
          stage_3_output: string | null
          stage_4_error: string | null
          stage_4_output: string | null
          stage_4b_error: string | null
          stage_4b_output: string | null
          stage_5_error: string | null
          stage_5_output: string | null
          stage_6_error: string | null
          stage_6_output: string | null
          stage_6_status: string | null
          stage_7_error: string | null
          stage_7_output: string | null
          stage_7_territory_count: number | null
          stage_8_error: string | null
          stage_8_feedback: string | null
          stage_8_output: string | null
          stage_9_error: string | null
          stage_9_leftofcentre_output: string | null
          stage_9_output: string | null
          stage_9_structured: Json | null
          stage_9_structured_error: string | null
          stage_amendments: NonNullable<Json>
          stage_started_at: string | null
          stage_status: string | null
          status: string
          strategic_mode: string
          strategy_signoff_confirmed: boolean
          strategy_signoff_confirmed_at: string | null
          strategy_signoff_stop: boolean
          strategy_signoff_stop_at: string | null
          stream_last_delta_at: string | null
          test_copy_of: string | null
          truth_consumer: string | null
          truth_cultural: string | null
          truth_cultural_confidence: string | null
          truth_cultural_confirmed: boolean
          truth_product: string | null
          updated_at: string
          user_id: string | null
          validate_brief: Json | null
          version_actor: string | null
          version_reason: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          bg_source_id?: string | null
          brand_audience_relationship?: string | null
          brand_constraints?: string | null
          brand_intel_assets?: Json | null
          brand_intel_confirmed?: boolean
          brand_intel_tone?: string | null
          brand_intel_type?: string | null
          brand_intel_values?: string | null
          brand_intelligence?: Json | null
          brand_name: string
          brand_organisational_context?: string | null
          brand_positioning?: string | null
          brand_product_truth?: string | null
          brand_tone_of_voice?: string | null
          brief_text: string
          brief_type?: string
          brief_versions?: NonNullable<Json>
          category: string
          checkpoint_a_confirmed?: boolean
          checkpoint_a_confirmed_at?: string | null
          checkpoint_a_confirmed_by?: string | null
          checkpoint_a_notes?: string | null
          checkpoint_b_confirmed?: boolean
          checkpoint_b_confirmed_at?: string | null
          checkpoint_b_confirmed_by?: string | null
          checkpoint_b_notes?: string | null
          checkpoint_c_confirmed?: boolean
          checkpoint_c_confirmed_at?: string | null
          checkpoint_c_confirmed_by?: string | null
          checkpoint_c_notes?: string | null
          checkpoint_d_confirmed?: boolean
          checkpoint_d_confirmed_at?: string | null
          checkpoint_d_confirmed_by?: string | null
          checkpoint_d_notes?: string | null
          checkpoint_e_confirmed?: boolean
          checkpoint_e_confirmed_at?: string | null
          checkpoint_e_confirmed_by?: string | null
          checkpoint_e_notes?: string | null
          checkpoint_f_confirmed?: boolean
          checkpoint_f_confirmed_at?: string | null
          checkpoint_f_confirmed_by?: string | null
          checkpoint_f_notes?: string | null
          continues_diagnostic_id?: string | null
          created_at?: string
          current_proposition?: string | null
          current_proposition_date?: string | null
          current_proposition_source?: string | null
          current_stage?: number
          deal_competitors?: string[] | null
          deal_decision_date?: string | null
          deal_decision_questions?: string[] | null
          deal_depth?: string | null
          deal_target_brands?: string[] | null
          deal_transaction_type?: string | null
          dev_mode?: boolean
          diagnostic_status?: string | null
          doc_agency_sections?: Json | null
          doc_agency_status?: string | null
          doc_agency_status_at?: string | null
          doc_agency_url?: string | null
          doc_consulting_sections?: Json | null
          doc_consulting_status?: string | null
          doc_consulting_status_at?: string | null
          doc_consulting_url?: string | null
          doc_workshop_sections?: Json | null
          doc_workshop_status?: string | null
          doc_workshop_status_at?: string | null
          doc_workshop_url?: string | null
          earlier_versions_kept?: boolean
          engagement_id?: string | null
          exploration_brief?: Json | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          interrupted_at?: string | null
          interrupted_stage?: number | null
          is_preflight_test?: boolean
          last_heartbeat_at?: string | null
          link_status?: string
          loc_classifier_rationale?: string | null
          loc_decision_packages?: Json | null
          loc_engine_outputs?: Json | null
          loc_error?: string | null
          loc_generated_at?: string | null
          loc_retry_count?: number
          loc_status?: string | null
          loc_task_runner_up?: string | null
          loc_task_type?: string | null
          loc_validation?: Json | null
          lock_reason?: string | null
          locked_at?: string | null
          locked_big_idea?: string | null
          locked_big_idea_at?: string | null
          locked_big_idea_lens?: string | null
          locked_big_idea_run_id?: string | null
          locked_by?: string | null
          locked_campaign_line?: string | null
          phase_2_current_stage?: string
          phase_2_status?: string
          retry_count?: number
          retry_status?: string | null
          run_mode?: string
          selected_format?: string | null
          selected_loc_expression?: string | null
          selected_smp?: string | null
          selected_smp_field_name?: string | null
          selection_engine?: string | null
          selection_rationale?: Json | null
          selection_rationale_1?: string | null
          selection_rationale_2?: string | null
          selection_rationale_3?: string | null
          selection_rationale_4?: string | null
          selection_rationale_5?: string | null
          selection_rationale_6?: string | null
          selection_source?: string | null
          stage_1_error?: string | null
          stage_1_output?: string | null
          stage_1_tension_score?: number | null
          stage_10_error?: string | null
          stage_10_output?: string | null
          stage_10_structured?: Json | null
          stage_10_structured_error?: string | null
          stage_11_error?: string | null
          stage_11_logic_version?: number | null
          stage_11_output?: string | null
          stage_11_structured?: Json | null
          stage_11_structured_error?: string | null
          stage_12_error?: string | null
          stage_12_output?: string | null
          stage_12_smps?: Json | null
          stage_13_error?: string | null
          stage_13_output?: string | null
          stage_13_structured?: Json | null
          stage_13_structured_error?: string | null
          stage_13_verdict?: string | null
          stage_13b_error?: string | null
          stage_13b_output?: string | null
          stage_14_error?: string | null
          stage_14_output?: string | null
          stage_14b_error?: string | null
          stage_14b_output?: string | null
          stage_14c_error?: string | null
          stage_14c_output?: string | null
          stage_15_clearance_status?: string | null
          stage_15_error?: string | null
          stage_15_output?: string | null
          stage_16_agency_output?: string | null
          stage_16_completed_formats?: string[]
          stage_16_consulting_output?: string | null
          stage_16_error?: string | null
          stage_16_format?: string | null
          stage_16_valuation_output?: string | null
          stage_16_vision_output?: string | null
          stage_16_workshop_output?: string | null
          stage_17_error?: string | null
          stage_17_output?: string | null
          stage_17_selected_territory?: string | null
          stage_17b_error?: string | null
          stage_17b_output?: string | null
          stage_18_detonation_line?: string | null
          stage_18_error?: string | null
          stage_18_output?: string | null
          stage_18_selected_detonation?: string | null
          stage_19_error?: string | null
          stage_19_output?: string | null
          stage_1b_output?: string | null
          stage_1b_required?: boolean
          stage_2_error?: string | null
          stage_2_output?: string | null
          stage_20_approved?: boolean
          stage_20_error?: string | null
          stage_20_output?: string | null
          stage_20b_audience_input?: Json | null
          stage_20b_error?: string | null
          stage_20b_output?: string | null
          stage_20l_approved?: boolean
          stage_20l_error?: string | null
          stage_20l_medium?: string | null
          stage_20l_output?: string | null
          stage_21_error?: string | null
          stage_21_fidelity?: Json | null
          stage_21_fidelity_override?: Json | null
          stage_21_outputs?: Json | null
          stage_22_brand_architecture?: string | null
          stage_22_distinctive_assets?: string | null
          stage_22_error?: string | null
          stage_22_output?: string | null
          stage_3_error?: string | null
          stage_3_output?: string | null
          stage_4_error?: string | null
          stage_4_output?: string | null
          stage_4b_error?: string | null
          stage_4b_output?: string | null
          stage_5_error?: string | null
          stage_5_output?: string | null
          stage_6_error?: string | null
          stage_6_output?: string | null
          stage_6_status?: string | null
          stage_7_error?: string | null
          stage_7_output?: string | null
          stage_7_territory_count?: number | null
          stage_8_error?: string | null
          stage_8_feedback?: string | null
          stage_8_output?: string | null
          stage_9_error?: string | null
          stage_9_leftofcentre_output?: string | null
          stage_9_output?: string | null
          stage_9_structured?: Json | null
          stage_9_structured_error?: string | null
          stage_amendments?: NonNullable<Json>
          stage_started_at?: string | null
          stage_status?: string | null
          status?: string
          strategic_mode?: string
          strategy_signoff_confirmed?: boolean
          strategy_signoff_confirmed_at?: string | null
          strategy_signoff_stop?: boolean
          strategy_signoff_stop_at?: string | null
          stream_last_delta_at?: string | null
          test_copy_of?: string | null
          truth_consumer?: string | null
          truth_cultural?: string | null
          truth_cultural_confidence?: string | null
          truth_cultural_confirmed?: boolean
          truth_product?: string | null
          updated_at?: string
          user_id?: string | null
          validate_brief?: Json | null
          version_actor?: string | null
          version_reason?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          bg_source_id?: string | null
          brand_audience_relationship?: string | null
          brand_constraints?: string | null
          brand_intel_assets?: Json | null
          brand_intel_confirmed?: boolean
          brand_intel_tone?: string | null
          brand_intel_type?: string | null
          brand_intel_values?: string | null
          brand_intelligence?: Json | null
          brand_name?: string
          brand_organisational_context?: string | null
          brand_positioning?: string | null
          brand_product_truth?: string | null
          brand_tone_of_voice?: string | null
          brief_text?: string
          brief_type?: string
          brief_versions?: NonNullable<Json>
          category?: string
          checkpoint_a_confirmed?: boolean
          checkpoint_a_confirmed_at?: string | null
          checkpoint_a_confirmed_by?: string | null
          checkpoint_a_notes?: string | null
          checkpoint_b_confirmed?: boolean
          checkpoint_b_confirmed_at?: string | null
          checkpoint_b_confirmed_by?: string | null
          checkpoint_b_notes?: string | null
          checkpoint_c_confirmed?: boolean
          checkpoint_c_confirmed_at?: string | null
          checkpoint_c_confirmed_by?: string | null
          checkpoint_c_notes?: string | null
          checkpoint_d_confirmed?: boolean
          checkpoint_d_confirmed_at?: string | null
          checkpoint_d_confirmed_by?: string | null
          checkpoint_d_notes?: string | null
          checkpoint_e_confirmed?: boolean
          checkpoint_e_confirmed_at?: string | null
          checkpoint_e_confirmed_by?: string | null
          checkpoint_e_notes?: string | null
          checkpoint_f_confirmed?: boolean
          checkpoint_f_confirmed_at?: string | null
          checkpoint_f_confirmed_by?: string | null
          checkpoint_f_notes?: string | null
          continues_diagnostic_id?: string | null
          created_at?: string
          current_proposition?: string | null
          current_proposition_date?: string | null
          current_proposition_source?: string | null
          current_stage?: number
          deal_competitors?: string[] | null
          deal_decision_date?: string | null
          deal_decision_questions?: string[] | null
          deal_depth?: string | null
          deal_target_brands?: string[] | null
          deal_transaction_type?: string | null
          dev_mode?: boolean
          diagnostic_status?: string | null
          doc_agency_sections?: Json | null
          doc_agency_status?: string | null
          doc_agency_status_at?: string | null
          doc_agency_url?: string | null
          doc_consulting_sections?: Json | null
          doc_consulting_status?: string | null
          doc_consulting_status_at?: string | null
          doc_consulting_url?: string | null
          doc_workshop_sections?: Json | null
          doc_workshop_status?: string | null
          doc_workshop_status_at?: string | null
          doc_workshop_url?: string | null
          earlier_versions_kept?: boolean
          engagement_id?: string | null
          exploration_brief?: Json | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          interrupted_at?: string | null
          interrupted_stage?: number | null
          is_preflight_test?: boolean
          last_heartbeat_at?: string | null
          link_status?: string
          loc_classifier_rationale?: string | null
          loc_decision_packages?: Json | null
          loc_engine_outputs?: Json | null
          loc_error?: string | null
          loc_generated_at?: string | null
          loc_retry_count?: number
          loc_status?: string | null
          loc_task_runner_up?: string | null
          loc_task_type?: string | null
          loc_validation?: Json | null
          lock_reason?: string | null
          locked_at?: string | null
          locked_big_idea?: string | null
          locked_big_idea_at?: string | null
          locked_big_idea_lens?: string | null
          locked_big_idea_run_id?: string | null
          locked_by?: string | null
          locked_campaign_line?: string | null
          phase_2_current_stage?: string
          phase_2_status?: string
          retry_count?: number
          retry_status?: string | null
          run_mode?: string
          selected_format?: string | null
          selected_loc_expression?: string | null
          selected_smp?: string | null
          selected_smp_field_name?: string | null
          selection_engine?: string | null
          selection_rationale?: Json | null
          selection_rationale_1?: string | null
          selection_rationale_2?: string | null
          selection_rationale_3?: string | null
          selection_rationale_4?: string | null
          selection_rationale_5?: string | null
          selection_rationale_6?: string | null
          selection_source?: string | null
          stage_1_error?: string | null
          stage_1_output?: string | null
          stage_1_tension_score?: number | null
          stage_10_error?: string | null
          stage_10_output?: string | null
          stage_10_structured?: Json | null
          stage_10_structured_error?: string | null
          stage_11_error?: string | null
          stage_11_logic_version?: number | null
          stage_11_output?: string | null
          stage_11_structured?: Json | null
          stage_11_structured_error?: string | null
          stage_12_error?: string | null
          stage_12_output?: string | null
          stage_12_smps?: Json | null
          stage_13_error?: string | null
          stage_13_output?: string | null
          stage_13_structured?: Json | null
          stage_13_structured_error?: string | null
          stage_13_verdict?: string | null
          stage_13b_error?: string | null
          stage_13b_output?: string | null
          stage_14_error?: string | null
          stage_14_output?: string | null
          stage_14b_error?: string | null
          stage_14b_output?: string | null
          stage_14c_error?: string | null
          stage_14c_output?: string | null
          stage_15_clearance_status?: string | null
          stage_15_error?: string | null
          stage_15_output?: string | null
          stage_16_agency_output?: string | null
          stage_16_completed_formats?: string[]
          stage_16_consulting_output?: string | null
          stage_16_error?: string | null
          stage_16_format?: string | null
          stage_16_valuation_output?: string | null
          stage_16_vision_output?: string | null
          stage_16_workshop_output?: string | null
          stage_17_error?: string | null
          stage_17_output?: string | null
          stage_17_selected_territory?: string | null
          stage_17b_error?: string | null
          stage_17b_output?: string | null
          stage_18_detonation_line?: string | null
          stage_18_error?: string | null
          stage_18_output?: string | null
          stage_18_selected_detonation?: string | null
          stage_19_error?: string | null
          stage_19_output?: string | null
          stage_1b_output?: string | null
          stage_1b_required?: boolean
          stage_2_error?: string | null
          stage_2_output?: string | null
          stage_20_approved?: boolean
          stage_20_error?: string | null
          stage_20_output?: string | null
          stage_20b_audience_input?: Json | null
          stage_20b_error?: string | null
          stage_20b_output?: string | null
          stage_20l_approved?: boolean
          stage_20l_error?: string | null
          stage_20l_medium?: string | null
          stage_20l_output?: string | null
          stage_21_error?: string | null
          stage_21_fidelity?: Json | null
          stage_21_fidelity_override?: Json | null
          stage_21_outputs?: Json | null
          stage_22_brand_architecture?: string | null
          stage_22_distinctive_assets?: string | null
          stage_22_error?: string | null
          stage_22_output?: string | null
          stage_3_error?: string | null
          stage_3_output?: string | null
          stage_4_error?: string | null
          stage_4_output?: string | null
          stage_4b_error?: string | null
          stage_4b_output?: string | null
          stage_5_error?: string | null
          stage_5_output?: string | null
          stage_6_error?: string | null
          stage_6_output?: string | null
          stage_6_status?: string | null
          stage_7_error?: string | null
          stage_7_output?: string | null
          stage_7_territory_count?: number | null
          stage_8_error?: string | null
          stage_8_feedback?: string | null
          stage_8_output?: string | null
          stage_9_error?: string | null
          stage_9_leftofcentre_output?: string | null
          stage_9_output?: string | null
          stage_9_structured?: Json | null
          stage_9_structured_error?: string | null
          stage_amendments?: NonNullable<Json>
          stage_started_at?: string | null
          stage_status?: string | null
          status?: string
          strategic_mode?: string
          strategy_signoff_confirmed?: boolean
          strategy_signoff_confirmed_at?: string | null
          strategy_signoff_stop?: boolean
          strategy_signoff_stop_at?: string | null
          stream_last_delta_at?: string | null
          test_copy_of?: string | null
          truth_consumer?: string | null
          truth_cultural?: string | null
          truth_cultural_confidence?: string | null
          truth_cultural_confirmed?: boolean
          truth_product?: string | null
          updated_at?: string
          user_id?: string | null
          validate_brief?: Json | null
          version_actor?: string | null
          version_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_continues_diagnostic_id_fkey"
            columns: ["continues_diagnostic_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_continues_diagnostic_id_fkey"
            columns: ["continues_diagnostic_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      stage12_card_orders: {
        Row: {
          card_order: NonNullable<Json>
          card_set_hash: string
          created_at: string
          created_by: string
          id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          card_order: NonNullable<Json>
          card_set_hash: string
          created_at?: string
          created_by: string
          id?: string
          session_id: string
        }
        Update: {
          card_order?: NonNullable<Json>
          card_set_hash?: string
          created_at?: string
          created_by?: string
          id?: string
          session_id?: string
        }
        Relationships: []
      }
      stimulus_cross_refs: {
        Row: {
          created_at: string
          decided_at: string | null
          decision_reason: string | null
          id: string
          orchestration_id: string
          prompt_id: string
          rationale: string
          registry_version: number
          signature_id: string | null
          source_direction_id: string | null
          status: string
          suggestion: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decision_reason?: string | null
          id?: string
          orchestration_id: string
          prompt_id: string
          rationale?: string
          registry_version?: number
          signature_id?: string | null
          source_direction_id?: string | null
          status?: string
          suggestion: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decision_reason?: string | null
          id?: string
          orchestration_id?: string
          prompt_id?: string
          rationale?: string
          registry_version?: number
          signature_id?: string | null
          source_direction_id?: string | null
          status?: string
          suggestion?: string
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_cross_refs_orchestration_id_fkey"
            columns: ["orchestration_id"]
            isOneToOne: false
            referencedRelation: "stimulus_orchestrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_cross_refs_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "stimulus_prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_cross_refs_signature_id_fkey"
            columns: ["signature_id"]
            isOneToOne: false
            referencedRelation: "stimulus_signatures"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_direction_attempts: {
        Row: {
          attempt_no: number
          campaign_line: string | null
          convergence: Json | null
          created_at: string
          direction: string | null
          direction_id: string
          expression_under_master: string | null
          id: string
          line_check: Json | null
          master_line_at_generation: string | null
          origin: string
          previous_convergence: Json | null
          rated_at: string | null
          rating_status: string
          ratings: Json | null
          rationale: string | null
          revise_notes: string | null
          root_tension: string | null
          run_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_no: number
          campaign_line?: string | null
          convergence?: Json | null
          created_at?: string
          direction?: string | null
          direction_id: string
          expression_under_master?: string | null
          id?: string
          line_check?: Json | null
          master_line_at_generation?: string | null
          origin?: string
          previous_convergence?: Json | null
          rated_at?: string | null
          rating_status?: string
          ratings?: Json | null
          rationale?: string | null
          revise_notes?: string | null
          root_tension?: string | null
          run_id: string
        }
        Update: {
          attempt_no?: number
          campaign_line?: string | null
          convergence?: Json | null
          created_at?: string
          direction?: string | null
          direction_id?: string
          expression_under_master?: string | null
          id?: string
          line_check?: Json | null
          master_line_at_generation?: string | null
          origin?: string
          previous_convergence?: Json | null
          rated_at?: string | null
          rating_status?: string
          ratings?: Json | null
          rationale?: string | null
          revise_notes?: string | null
          root_tension?: string | null
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_direction_attempts_direction_id_fkey"
            columns: ["direction_id"]
            isOneToOne: false
            referencedRelation: "stimulus_directions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_direction_attempts_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "stimulus_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_directions: {
        Row: {
          active_attempt_id: string | null
          campaign_line: string | null
          convergence: Json | null
          convergence_regen_count: number
          created_at: string
          direction: string
          error: string | null
          expression_under_master: string | null
          gate_one_approved: boolean
          gate_one_approved_at: string | null
          gate_one_approved_by: string | null
          gate_one_notes: string | null
          gate_one_snapshot: Json | null
          generation_attempts: number
          guidance_alignment: string | null
          guidance_alignment_note: string | null
          id: string
          instinct_brief: string | null
          lens_id: string
          lens_name: string
          line_check: Json | null
          master_line_at_generation: string | null
          rated_at: string | null
          rating_error: string | null
          rating_status: string
          ratings: Json | null
          rationale: string | null
          revise_count: number
          revise_notes: string | null
          rewrite_error: string | null
          rewrite_error_at: string | null
          root_tension: string | null
          run_id: string
          sort_order: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_attempt_id?: string | null
          campaign_line?: string | null
          convergence?: Json | null
          convergence_regen_count?: number
          created_at?: string
          direction?: string
          error?: string | null
          expression_under_master?: string | null
          gate_one_approved?: boolean
          gate_one_approved_at?: string | null
          gate_one_approved_by?: string | null
          gate_one_notes?: string | null
          gate_one_snapshot?: Json | null
          generation_attempts?: number
          guidance_alignment?: string | null
          guidance_alignment_note?: string | null
          id?: string
          instinct_brief?: string | null
          lens_id: string
          lens_name: string
          line_check?: Json | null
          master_line_at_generation?: string | null
          rated_at?: string | null
          rating_error?: string | null
          rating_status?: string
          ratings?: Json | null
          rationale?: string | null
          revise_count?: number
          revise_notes?: string | null
          rewrite_error?: string | null
          rewrite_error_at?: string | null
          root_tension?: string | null
          run_id: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          active_attempt_id?: string | null
          campaign_line?: string | null
          convergence?: Json | null
          convergence_regen_count?: number
          created_at?: string
          direction?: string
          error?: string | null
          expression_under_master?: string | null
          gate_one_approved?: boolean
          gate_one_approved_at?: string | null
          gate_one_approved_by?: string | null
          gate_one_notes?: string | null
          gate_one_snapshot?: Json | null
          generation_attempts?: number
          guidance_alignment?: string | null
          guidance_alignment_note?: string | null
          id?: string
          instinct_brief?: string | null
          lens_id?: string
          lens_name?: string
          line_check?: Json | null
          master_line_at_generation?: string | null
          rated_at?: string | null
          rating_error?: string | null
          rating_status?: string
          ratings?: Json | null
          rationale?: string | null
          revise_count?: number
          revise_notes?: string | null
          rewrite_error?: string | null
          rewrite_error_at?: string | null
          root_tension?: string | null
          run_id?: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_directions_active_attempt_id_fkey"
            columns: ["active_attempt_id"]
            isOneToOne: false
            referencedRelation: "stimulus_direction_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_directions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "stimulus_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_orchestrations: {
        Row: {
          amendment_log: NonNullable<Json>
          cd_output: string | null
          cd_revision_count: number
          cd_status: string
          created_at: string
          created_by: string | null
          driver_heartbeat_at: string | null
          driver_started_at: string | null
          driver_status: string
          error: string | null
          gate_two_confirmed: boolean
          gate_two_confirmed_at: string | null
          gate_two_confirmed_by: string | null
          gate_two_notes: string | null
          gate_two_snapshot: Json | null
          id: string
          mandate_applied_at: string | null
          mandate_log: NonNullable<Json>
          mandate_signature_id: string | null
          mandate_source: string | null
          mandate_text: string | null
          pending_amendment: string | null
          phase_note: string | null
          registry_version: number
          repair_next: string | null
          session_id: string
          status: string
          test_faults: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amendment_log?: NonNullable<Json>
          cd_output?: string | null
          cd_revision_count?: number
          cd_status?: string
          created_at?: string
          created_by?: string | null
          driver_heartbeat_at?: string | null
          driver_started_at?: string | null
          driver_status?: string
          error?: string | null
          gate_two_confirmed?: boolean
          gate_two_confirmed_at?: string | null
          gate_two_confirmed_by?: string | null
          gate_two_notes?: string | null
          gate_two_snapshot?: Json | null
          id?: string
          mandate_applied_at?: string | null
          mandate_log?: NonNullable<Json>
          mandate_signature_id?: string | null
          mandate_source?: string | null
          mandate_text?: string | null
          pending_amendment?: string | null
          phase_note?: string | null
          registry_version?: number
          repair_next?: string | null
          session_id: string
          status?: string
          test_faults?: Json | null
          updated_at?: string
        }
        Update: {
          amendment_log?: NonNullable<Json>
          cd_output?: string | null
          cd_revision_count?: number
          cd_status?: string
          created_at?: string
          created_by?: string | null
          driver_heartbeat_at?: string | null
          driver_started_at?: string | null
          driver_status?: string
          error?: string | null
          gate_two_confirmed?: boolean
          gate_two_confirmed_at?: string | null
          gate_two_confirmed_by?: string | null
          gate_two_notes?: string | null
          gate_two_snapshot?: Json | null
          id?: string
          mandate_applied_at?: string | null
          mandate_log?: NonNullable<Json>
          mandate_signature_id?: string | null
          mandate_source?: string | null
          mandate_text?: string | null
          pending_amendment?: string | null
          phase_note?: string | null
          registry_version?: number
          repair_next?: string | null
          session_id?: string
          status?: string
          test_faults?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_orchestrations_mandate_signature_id_fkey"
            columns: ["mandate_signature_id"]
            isOneToOne: false
            referencedRelation: "stimulus_signatures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_orchestrations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_orchestrations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_prompts: {
        Row: {
          amendment_reason: string | null
          amendment_retries: number
          amendment_status: string | null
          cd_note: string | null
          channel_name: string
          created_at: string
          direction_id: string
          error: string | null
          fidelity_reason: string | null
          fidelity_retries: number
          fidelity_score: number | null
          fidelity_status: string | null
          field2_placement: string | null
          final_prompt: string | null
          gate_two_approved: boolean
          gate_two_approved_at: string | null
          gate_two_approved_by: string | null
          gate_two_notes: string | null
          gate_two_snapshot: Json | null
          id: string
          initial_prompt: string | null
          issue_resolutions: NonNullable<Json>
          lens_name: string
          mandate_carrier: string | null
          mandate_checked_at: string | null
          mandate_compliance: string | null
          mandate_retries: number
          orchestration_id: string
          output_revision: number
          preserved_fields: NonNullable<Json>
          propagated: boolean
          rejected_at: string | null
          rejected_reason: string | null
          repair_kind: string | null
          repair_snapshot: Json | null
          required_exact_sentences: NonNullable<Json>
          revision_log: NonNullable<Json>
          run_id: string
          run_state: string | null
          signatures_extracted: boolean
          sort_order: number
          status: string
          tool_target: string
          updated_at: string
          wad_notes: string | null
          wad_reasoning: string | null
          wad_revision_count: number
          wad_status: string
          worker_lease_until: string | null
          worker_token: string | null
          working_prompt: string | null
        }
        ComputedFields: never
        Insert: {
          amendment_reason?: string | null
          amendment_retries?: number
          amendment_status?: string | null
          cd_note?: string | null
          channel_name: string
          created_at?: string
          direction_id: string
          error?: string | null
          fidelity_reason?: string | null
          fidelity_retries?: number
          fidelity_score?: number | null
          fidelity_status?: string | null
          field2_placement?: string | null
          final_prompt?: string | null
          gate_two_approved?: boolean
          gate_two_approved_at?: string | null
          gate_two_approved_by?: string | null
          gate_two_notes?: string | null
          gate_two_snapshot?: Json | null
          id?: string
          initial_prompt?: string | null
          issue_resolutions?: NonNullable<Json>
          lens_name?: string
          mandate_carrier?: string | null
          mandate_checked_at?: string | null
          mandate_compliance?: string | null
          mandate_retries?: number
          orchestration_id: string
          output_revision?: number
          preserved_fields?: NonNullable<Json>
          propagated?: boolean
          rejected_at?: string | null
          rejected_reason?: string | null
          repair_kind?: string | null
          repair_snapshot?: Json | null
          required_exact_sentences?: NonNullable<Json>
          revision_log?: NonNullable<Json>
          run_id: string
          run_state?: string | null
          signatures_extracted?: boolean
          sort_order?: number
          status?: string
          tool_target?: string
          updated_at?: string
          wad_notes?: string | null
          wad_reasoning?: string | null
          wad_revision_count?: number
          wad_status?: string
          worker_lease_until?: string | null
          worker_token?: string | null
          working_prompt?: string | null
        }
        Update: {
          amendment_reason?: string | null
          amendment_retries?: number
          amendment_status?: string | null
          cd_note?: string | null
          channel_name?: string
          created_at?: string
          direction_id?: string
          error?: string | null
          fidelity_reason?: string | null
          fidelity_retries?: number
          fidelity_score?: number | null
          fidelity_status?: string | null
          field2_placement?: string | null
          final_prompt?: string | null
          gate_two_approved?: boolean
          gate_two_approved_at?: string | null
          gate_two_approved_by?: string | null
          gate_two_notes?: string | null
          gate_two_snapshot?: Json | null
          id?: string
          initial_prompt?: string | null
          issue_resolutions?: NonNullable<Json>
          lens_name?: string
          mandate_carrier?: string | null
          mandate_checked_at?: string | null
          mandate_compliance?: string | null
          mandate_retries?: number
          orchestration_id?: string
          output_revision?: number
          preserved_fields?: NonNullable<Json>
          propagated?: boolean
          rejected_at?: string | null
          rejected_reason?: string | null
          repair_kind?: string | null
          repair_snapshot?: Json | null
          required_exact_sentences?: NonNullable<Json>
          revision_log?: NonNullable<Json>
          run_id?: string
          run_state?: string | null
          signatures_extracted?: boolean
          sort_order?: number
          status?: string
          tool_target?: string
          updated_at?: string
          wad_notes?: string | null
          wad_reasoning?: string | null
          wad_revision_count?: number
          wad_status?: string
          worker_lease_until?: string | null
          worker_token?: string | null
          working_prompt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_prompts_direction_id_fkey"
            columns: ["direction_id"]
            isOneToOne: false
            referencedRelation: "stimulus_directions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_prompts_orchestration_id_fkey"
            columns: ["orchestration_id"]
            isOneToOne: false
            referencedRelation: "stimulus_orchestrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_prompts_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "stimulus_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_runs: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          bg_client_id: string | null
          brief_stale_ack_at: string | null
          channel_brief: string
          channel_name: string
          convergence_ledger: Json | null
          convergence_ledger_at: string | null
          created_at: string
          created_by: string | null
          creative_guidance: string | null
          creative_guidance_target: number | null
          engagement_id: string | null
          error: string | null
          gate_one_confirmed: boolean
          gate_one_confirmed_at: string | null
          gate_one_confirmed_by: string | null
          hub_client: string | null
          hub_ctx: string | null
          hub_job: string | null
          id: string
          last_batch_at: string | null
          link_status: string
          locked_at: string | null
          locked_big_idea_at_generation: string | null
          locked_line_at_generation: string | null
          run_mode: string
          session_id: string
          smp: string
          status: string
          tiebreaker_at: string | null
          tiebreaker_fired: boolean
          tiebreaker_output: string | null
          tiebreaker_reason: string | null
          updated_at: string
          winning_direction_id: string | null
          winning_line: string | null
          winning_line_direction_id: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          brief_stale_ack_at?: string | null
          channel_brief?: string
          channel_name: string
          convergence_ledger?: Json | null
          convergence_ledger_at?: string | null
          created_at?: string
          created_by?: string | null
          creative_guidance?: string | null
          creative_guidance_target?: number | null
          engagement_id?: string | null
          error?: string | null
          gate_one_confirmed?: boolean
          gate_one_confirmed_at?: string | null
          gate_one_confirmed_by?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          last_batch_at?: string | null
          link_status?: string
          locked_at?: string | null
          locked_big_idea_at_generation?: string | null
          locked_line_at_generation?: string | null
          run_mode?: string
          session_id: string
          smp?: string
          status?: string
          tiebreaker_at?: string | null
          tiebreaker_fired?: boolean
          tiebreaker_output?: string | null
          tiebreaker_reason?: string | null
          updated_at?: string
          winning_direction_id?: string | null
          winning_line?: string | null
          winning_line_direction_id?: string | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          brief_stale_ack_at?: string | null
          channel_brief?: string
          channel_name?: string
          convergence_ledger?: Json | null
          convergence_ledger_at?: string | null
          created_at?: string
          created_by?: string | null
          creative_guidance?: string | null
          creative_guidance_target?: number | null
          engagement_id?: string | null
          error?: string | null
          gate_one_confirmed?: boolean
          gate_one_confirmed_at?: string | null
          gate_one_confirmed_by?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          last_batch_at?: string | null
          link_status?: string
          locked_at?: string | null
          locked_big_idea_at_generation?: string | null
          locked_line_at_generation?: string | null
          run_mode?: string
          session_id?: string
          smp?: string
          status?: string
          tiebreaker_at?: string | null
          tiebreaker_fired?: boolean
          tiebreaker_output?: string | null
          tiebreaker_reason?: string | null
          updated_at?: string
          winning_direction_id?: string | null
          winning_line?: string | null
          winning_line_direction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_runs_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_runs_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_runs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_runs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_runs_winning_direction_id_fkey"
            columns: ["winning_direction_id"]
            isOneToOne: false
            referencedRelation: "stimulus_directions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_runs_winning_line_direction_id_fkey"
            columns: ["winning_line_direction_id"]
            isOneToOne: false
            referencedRelation: "stimulus_directions"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_signatures: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          name: string
          orchestration_id: string
          origin: string
          registry_version: number
          retired_at: string | null
          retired_reason: string | null
          source_channel: string | null
          source_direction_id: string | null
          source_prompt_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string
          id?: string
          name: string
          orchestration_id: string
          origin?: string
          registry_version?: number
          retired_at?: string | null
          retired_reason?: string | null
          source_channel?: string | null
          source_direction_id?: string | null
          source_prompt_id?: string | null
          status?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          name?: string
          orchestration_id?: string
          origin?: string
          registry_version?: number
          retired_at?: string | null
          retired_reason?: string | null
          source_channel?: string | null
          source_direction_id?: string | null
          source_prompt_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_signatures_orchestration_id_fkey"
            columns: ["orchestration_id"]
            isOneToOne: false
            referencedRelation: "stimulus_orchestrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stimulus_signatures_source_prompt_id_fkey"
            columns: ["source_prompt_id"]
            isOneToOne: false
            referencedRelation: "stimulus_prompts"
            referencedColumns: ["id"]
          },
        ]
      }
      stimulus_sweep_jobs: {
        Row: {
          error: string | null
          lease_token: string | null
          lease_until: string | null
          remaining_hops: number
          run_id: string
          status: string
          updated_at: string
          wake_token: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          remaining_hops?: number
          run_id: string
          status?: string
          updated_at?: string
          wake_token?: string
        }
        Update: {
          error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          remaining_hops?: number
          run_id?: string
          status?: string
          updated_at?: string
          wake_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "stimulus_sweep_jobs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "stimulus_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      synthesiser_claims: {
        Row: {
          claim_text: string
          created_at: string
          heading: string
          id: string
          label: string
          position: number
          source: string | null
          source_date: string | null
          source_date_text: string | null
          synthesiser_run_id: string
        }
        ComputedFields: never
        Insert: {
          claim_text: string
          created_at?: string
          heading: string
          id?: string
          label: string
          position: number
          source?: string | null
          source_date?: string | null
          source_date_text?: string | null
          synthesiser_run_id: string
        }
        Update: {
          claim_text?: string
          created_at?: string
          heading?: string
          id?: string
          label?: string
          position?: number
          source?: string | null
          source_date?: string | null
          source_date_text?: string | null
          synthesiser_run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "synthesiser_claims_synthesiser_run_id_fkey"
            columns: ["synthesiser_run_id"]
            isOneToOne: false
            referencedRelation: "synthesiser_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      synthesiser_runs: {
        Row: {
          applied_at: string | null
          archived_at: string | null
          archived_by: string | null
          bg_client_id: string | null
          brand_name: string
          category: string | null
          claim_count: number
          claims_error: string | null
          claims_stored: boolean
          created_at: string
          engagement_id: string | null
          hub_client: string | null
          hub_ctx: string | null
          hub_job: string | null
          id: string
          link_status: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          brand_name: string
          category?: string | null
          claim_count?: number
          claims_error?: string | null
          claims_stored?: boolean
          created_at?: string
          engagement_id?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          link_status?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          applied_at?: string | null
          archived_at?: string | null
          archived_by?: string | null
          bg_client_id?: string | null
          brand_name?: string
          category?: string | null
          claim_count?: number
          claims_error?: string | null
          claims_stored?: boolean
          created_at?: string
          engagement_id?: string | null
          hub_client?: string | null
          hub_ctx?: string | null
          hub_job?: string | null
          id?: string
          link_status?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "synthesiser_runs_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "synthesiser_runs_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      tier2_harness_runs: {
        Row: {
          attempts: number
          claimed_at: string | null
          created_at: string
          donor_session_id: string | null
          id: string
          log: NonNullable<Json>
          phase: string
          result_detail: string | null
          session_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          donor_session_id?: string | null
          id?: string
          log?: NonNullable<Json>
          phase?: string
          result_detail?: string | null
          session_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          donor_session_id?: string | null
          id?: string
          log?: NonNullable<Json>
          phase?: string
          result_detail?: string | null
          session_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          created_at: string
          email: string
          id: string
          is_admin: boolean
          plan: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          is_admin?: boolean
          plan?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_admin?: boolean
          plan?: string
        }
        Relationships: []
      }
      validate_assessments: {
        Row: {
          actor_id: string
          assessment_revision: number
          brief: NonNullable<Json>
          created_at: string
          entry_path: string
          id: string
          mode: string
          outputs: NonNullable<Json>
          run_version: number
          session_id: string
          source_baseline_job: string | null
          source_fingerprint: string
          source_kind: string
          subject_brand: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          assessment_revision?: number
          brief: NonNullable<Json>
          created_at?: string
          entry_path: string
          id?: string
          mode?: string
          outputs: NonNullable<Json>
          run_version: number
          session_id: string
          source_baseline_job?: string | null
          source_fingerprint: string
          source_kind: string
          subject_brand: string
        }
        Update: {
          actor_id?: string
          assessment_revision?: number
          brief?: NonNullable<Json>
          created_at?: string
          entry_path?: string
          id?: string
          mode?: string
          outputs?: NonNullable<Json>
          run_version?: number
          session_id?: string
          source_baseline_job?: string | null
          source_fingerprint?: string
          source_kind?: string
          subject_brand?: string
        }
        Relationships: [
          {
            foreignKeyName: "validate_assessments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "brand_register_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validate_assessments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validate_assessments_source_baseline_job_fkey"
            columns: ["source_baseline_job"]
            isOneToOne: false
            referencedRelation: "current_position_addon_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      brand_register_briefings: {
        Row: {
          archived_at: string | null
          bg_client_id: string | null
          brand_name: string | null
          category: string | null
          created_at: string | null
          engagement_id: string | null
          has_diagnosis: boolean | null
          has_relevance: boolean | null
          has_tensions: boolean | null
          has_truths: boolean | null
          id: string | null
          selected_tension_index: number | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          bg_client_id?: string | null
          brand_name?: string | null
          category?: string | null
          created_at?: string | null
          engagement_id?: string | null
          has_diagnosis?: never
          has_relevance?: never
          has_tensions?: never
          has_truths?: never
          id?: string | null
          selected_tension_index?: number | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          archived_at?: string | null
          bg_client_id?: string | null
          brand_name?: string | null
          category?: string | null
          created_at?: string | null
          engagement_id?: string | null
          has_diagnosis?: never
          has_relevance?: never
          has_tensions?: never
          has_truths?: never
          id?: string | null
          selected_tension_index?: number | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "briefing_room_workspaces_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "briefing_room_workspaces_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_register_sessions: {
        Row: {
          analysis_mode: string | null
          archived_at: string | null
          bg_client_id: string | null
          brand_name: string | null
          brief_type: string | null
          category: string | null
          created_at: string | null
          current_stage: number | null
          engagement_id: string | null
          has_stage_15: boolean | null
          has_stage_16: boolean | null
          has_stage_16_consulting: boolean | null
          has_stage_17: boolean | null
          has_stage_17b: boolean | null
          has_stage_18: boolean | null
          has_stage_19: boolean | null
          has_stage_20: boolean | null
          has_stage_20b: boolean | null
          has_stage_21: boolean | null
          has_stage_22: boolean | null
          id: string | null
          interrupted_stage: number | null
          is_preflight_test: boolean | null
          last_heartbeat_at: string | null
          phase_2_status: string | null
          run_mode: string | null
          stage_20_approved: boolean | null
          stage_status: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_mode?: never
          archived_at?: string | null
          bg_client_id?: string | null
          brand_name?: string | null
          brief_type?: string | null
          category?: string | null
          created_at?: string | null
          current_stage?: number | null
          engagement_id?: string | null
          has_stage_15?: never
          has_stage_16?: never
          has_stage_16_consulting?: never
          has_stage_17?: never
          has_stage_17b?: never
          has_stage_18?: never
          has_stage_19?: never
          has_stage_20?: never
          has_stage_20b?: never
          has_stage_21?: never
          has_stage_22?: never
          id?: string | null
          interrupted_stage?: number | null
          is_preflight_test?: boolean | null
          last_heartbeat_at?: string | null
          phase_2_status?: string | null
          run_mode?: string | null
          stage_20_approved?: never
          stage_status?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          analysis_mode?: never
          archived_at?: string | null
          bg_client_id?: string | null
          brand_name?: string | null
          brief_type?: string | null
          category?: string | null
          created_at?: string | null
          current_stage?: number | null
          engagement_id?: string | null
          has_stage_15?: never
          has_stage_16?: never
          has_stage_16_consulting?: never
          has_stage_17?: never
          has_stage_17b?: never
          has_stage_18?: never
          has_stage_19?: never
          has_stage_20?: never
          has_stage_20b?: never
          has_stage_21?: never
          has_stage_22?: never
          id?: string | null
          interrupted_stage?: number | null
          is_preflight_test?: boolean | null
          last_heartbeat_at?: string | null
          phase_2_status?: string | null
          run_mode?: string | null
          stage_20_approved?: never
          stage_status?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_bg_client_id_fkey"
            columns: ["bg_client_id"]
            isOneToOne: false
            referencedRelation: "bg_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_engagement_id_fkey"
            columns: ["engagement_id"]
            isOneToOne: false
            referencedRelation: "bg_engagements"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      bg_admin_attach_client: {
        Args: { _client: string; _run_id: string; _table: string }
        Returns: string
      }
      bg_admin_link_run: {
        Args: {
          _client: string
          _engagement: string
          _run_id: string
          _table: string
        }
        Returns: string
      }
      bg_admin_remove_client: {
        Args: { _client: string; _confirm_name: string; _mode: string }
        Returns: string
      }
      bg_append_validate_assessment: {
        Args: {
          _actor: string
          _baseline: string
          _brand: string
          _brief: Json
          _outputs: Json
          _session: string
          _version: number
        }
        Returns: string
      }
      bg_append_validate_assessment_v2: {
        Args: {
          _actor: string
          _baseline: string
          _brand: string
          _brief: Json
          _entry: string
          _outputs: Json
          _session: string
          _version: number
        }
        Returns: string
      }
      bg_attach_client: {
        Args: { _bg_client_id: string; _hub_client_id: string }
        Returns: {
          bg_client_id: string
          created_at: string
          hub_client_id: string
          name: string
        }[]
      }
      bg_claim_creative_prompt: {
        Args: { p_id: string; p_token: string }
        Returns: boolean
      }
      bg_client_holdings: {
        Args: { _client: string }
        Returns: {
          archived_runs: number
          client_name: string
          jobs: number
          runs: number
        }[]
      }
      bg_client_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_id: string
          client_name: string
          engagement_id: string
          engagement_name: string
        }[]
      }
      bg_confirm_checkpoint_c: {
        Args: { p_output: string; p_rationale: Json; p_session_id: string }
        Returns: string
      }
      bg_creative_continued: { Args: { _session: string }; Returns: boolean }
      bg_diagnostic_complete: { Args: { n: Json }; Returns: boolean }
      bg_effective_derivation: {
        Args: { _date: string; _label: string; _quote: string; _source: string }
        Returns: string
      }
      bg_ensure_client: {
        Args: { _hub_client_id: string; _name: string }
        Returns: {
          bg_client_id: string
          created_at: string
          hub_client_id: string
          name: string
        }[]
      }
      bg_exploration_projection: {
        Args: {
          _baseline: Json
          _change: Json
          _client: string
          _job: string
          _key: string
          _lease: string
        }
        Returns: string
      }
      bg_grant_stage16_regeneration: {
        Args: { _format: string; _reason: string; _run_id: string }
        Returns: string
      }
      bg_incumbent_bind: {
        Args: { p_record_id: string; p_session_id: string }
        Returns: undefined
      }
      bg_incumbent_can_read: {
        Args: { p_record: string; p_uid: string }
        Returns: boolean
      }
      bg_incumbent_confirm: {
        Args: {
          p_corrected: boolean
          p_document_id: string
          p_enactment: Json
          p_level: string
          p_references: Json
          p_scope: Json
          p_statement: string
          p_structured: Json
        }
        Returns: string
      }
      bg_incumbent_continue_to_creative: {
        Args: { p_note: string; p_session_id: string }
        Returns: string
      }
      bg_incumbent_continue_to_creative_v2: {
        Args: {
          _acknowledged: boolean
          _actor: string
          _guardrails: Json
          _note: string
          _session: string
          _warning: string
        }
        Returns: string
      }
      bg_incumbent_decide: {
        Args: { p_decision: Json; p_session_id: string }
        Returns: string
      }
      bg_incumbent_queue_assessment: {
        Args: { _actor: string; _manifest: Json; _session: string }
        Returns: string
      }
      bg_incumbent_record_brand_fit: {
        Args: { p_reason: string; p_result: string; p_session_id: string }
        Returns: string
      }
      bg_incumbent_reveal: { Args: { p_session_id: string }; Returns: Json }
      bg_is_admin: { Args: { _uid: string }; Returns: boolean }
      bg_lookup_hub_client: {
        Args: { _hub_client_id: string }
        Returns: {
          client_id: string
          client_name: string
        }[]
      }
      bg_manual_edit_idea: {
        Args: {
          _description: string
          _direction_id: string
          _expected_attempt_id: string
          _field1: string
          _field2: string
        }
        Returns: string
      }
      bg_output_field: {
        Args: { _k: string; _table: string; _versioned: boolean }
        Returns: boolean
      }
      bg_publish_current_position_addon: {
        Args: { _job: string; _lease: string }
        Returns: number
      }
      bg_publish_exploration: {
        Args: {
          _baseline: string
          _job: string
          _lease: string
          _outputs: Json
          _version: number
        }
        Returns: string
      }
      bg_publish_projection: {
        Args: {
          _job: string
          _lease: string
          _method: string
          _output: Json
          _prompt: string
        }
        Returns: string
      }
      bg_queue_current_position_addon: {
        Args: {
          _actor: string
          _manifest: Json
          _proposition: string
          _session: string
          _version: number
        }
        Returns: string
      }
      bg_rebind_validate_job: {
        Args: { _job: string; _manifest: Json }
        Returns: undefined
      }
      bg_reselect_proposition: {
        Args: {
          p_engine: string
          p_field: string
          p_loc_expression: string
          p_session_id: string
          p_smp: string
          p_source: string
        }
        Returns: number
      }
      bg_resolve_hub: {
        Args: { _client: string; _job: string }
        Returns: Record<string, unknown>
      }
      bg_run_group_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_id: string
          client_name: string
          engagement_id: string
          engagement_name: string
        }[]
      }
      bg_set_run_archived: {
        Args: { _archived: boolean; _run_id: string; _table: string }
        Returns: string
      }
      bg_shared_clients: {
        Args: Record<PropertyKey, never>
        Returns: {
          bg_client_id: string
          created_at: string
          hub_client_id: string
          name: string
        }[]
      }
      bg_source_link: {
        Args: { _owner: string; _source: string; _table: string }
        Returns: Record<string, unknown>
      }
      bg_stage12_card_order: {
        Args: { p_cards: string[]; p_session_id: string }
        Returns: Json
      }
      bg_user_link_run: {
        Args: {
          _client: string
          _engagement: string
          _run_id: string
          _table: string
        }
        Returns: string
      }
      can_access_session: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      hub_actor: { Args: { _uid: string }; Returns: string }
      hub_disarm_if_drained: { Args: { _force?: boolean }; Returns: undefined }
      hub_doc: { Args: { _name: string; _path: string }; Returns: Json }
      hub_enqueue: {
        Args: {
          _actor: string
          _client: string
          _doc: Json
          _event: string
          _fp: string
          _job: string
          _room: string
          _title: string
        }
        Returns: undefined
      }
      hub_fp: { Args: { _j: Json }; Returns: string }
      hub_wake: { Args: Record<PropertyKey, never>; Returns: undefined }
      is_session_owner: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
