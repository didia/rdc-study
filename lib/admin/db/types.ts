export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      ai_access: {
        Row: {
          created_at: string
          created_by: string | null
          staff_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          staff_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_access_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_access_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_actions: {
        Row: {
          created_at: string
          grant_id: string | null
          id: number
          outcome: string
          permission: string
          request_id: string | null
          staff_id: string | null
          tool: string
          via: string
        }
        Insert: {
          created_at?: string
          grant_id?: string | null
          id?: never
          outcome?: string
          permission: string
          request_id?: string | null
          staff_id?: string | null
          tool: string
          via: string
        }
        Update: {
          created_at?: string
          grant_id?: string | null
          id?: never
          outcome?: string
          permission?: string
          request_id?: string | null
          staff_id?: string | null
          tool?: string
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_actions_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "ai_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_actions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_actions_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_grants: {
        Row: {
          client_id: string | null
          created_at: string
          expires_at: string
          id: string
          kind: string
          last_used_at: string | null
          name: string
          permissions: string[]
          revoked_at: string | null
          staff_id: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          kind: string
          last_used_at?: string | null
          name: string
          permissions: string[]
          revoked_at?: string | null
          staff_id: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          last_used_at?: string | null
          name?: string
          permissions?: string[]
          revoked_at?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_grants_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "ai_oauth_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_grants_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_oauth_clients: {
        Row: {
          created_at: string
          id: string
          name: string
          redirect_uris: string[]
        }
        Insert: {
          created_at?: string
          id: string
          name: string
          redirect_uris: string[]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          redirect_uris?: string[]
        }
        Relationships: []
      }
      ai_oauth_codes: {
        Row: {
          client_id: string
          code_challenge: string
          expires_at: string
          grant_id: string | null
          hash: string
          permissions: string[]
          redirect_uri: string
          staff_id: string
          used_at: string | null
        }
        Insert: {
          client_id: string
          code_challenge: string
          expires_at?: string
          grant_id?: string | null
          hash: string
          permissions: string[]
          redirect_uri: string
          staff_id: string
          used_at?: string | null
        }
        Update: {
          client_id?: string
          code_challenge?: string
          expires_at?: string
          grant_id?: string | null
          hash?: string
          permissions?: string[]
          redirect_uri?: string
          staff_id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_oauth_codes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "ai_oauth_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_oauth_codes_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "ai_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_oauth_codes_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_proposals: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          expires_at: string
          grant_id: string | null
          id: string
          kind: string
          payload: Json
          reason: string
          request_id: string | null
          result: string | null
          staff_id: string
          status: string
          target_key: string
          target_version: string
          via: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          grant_id?: string | null
          id?: string
          kind: string
          payload: Json
          reason: string
          request_id?: string | null
          result?: string | null
          staff_id: string
          status?: string
          target_key: string
          target_version: string
          via: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          grant_id?: string | null
          id?: string
          kind?: string
          payload?: Json
          reason?: string
          request_id?: string | null
          result?: string | null
          staff_id?: string
          status?: string
          target_key?: string
          target_version?: string
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_proposals_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_proposals_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "ai_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_proposals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_proposals_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_settings: {
        Row: {
          actions_enabled: boolean
          enabled: boolean
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          actions_enabled?: boolean
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          actions_enabled?: boolean
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_tokens: {
        Row: {
          expires_at: string
          grant_id: string
          hash: string
          kind: string
          used_at: string | null
        }
        Insert: {
          expires_at: string
          grant_id: string
          hash: string
          kind: string
          used_at?: string | null
        }
        Update: {
          expires_at?: string
          grant_id?: string
          hash?: string
          kind?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_tokens_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "ai_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          actor_id: string | null
          created_at: string
          id: number
          metadata: Json
          type: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: never
          metadata?: Json
          type: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: never
          metadata?: Json
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          anonymised_at: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          notes: string | null
          origin_country: string | null
          phone: string | null
          phone_e164: string | null
          preferred_channel: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          anonymised_at?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          notes?: string | null
          origin_country?: string | null
          phone?: string | null
          phone_e164?: string | null
          preferred_channel?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          anonymised_at?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          notes?: string | null
          origin_country?: string | null
          phone?: string | null
          phone_e164?: string | null
          preferred_channel?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      document_templates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          title: string
          version: number
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          title: string
          version: number
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          title?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          detail: Json
          finished_at: string | null
          id: number
          job: string
          ok: boolean | null
          started_at: string
        }
        Insert: {
          detail?: Json
          finished_at?: string | null
          id?: never
          job: string
          ok?: boolean | null
          started_at?: string
        }
        Update: {
          detail?: Json
          finished_at?: string | null
          id?: never
          job?: string
          ok?: boolean | null
          started_at?: string
        }
        Relationships: []
      }
      lost_reasons: {
        Row: {
          code: string
          is_active: boolean
          label_fr: string
          sort_order: number
        }
        Insert: {
          code: string
          is_active?: boolean
          label_fr: string
          sort_order: number
        }
        Update: {
          code?: string
          is_active?: boolean
          label_fr?: string
          sort_order?: number
        }
        Relationships: []
      }
      message_templates: {
        Row: {
          body_fr: string
          channel: string
          code: string
          id: string
          is_active: boolean
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          body_fr: string
          channel: string
          code: string
          id?: string
          is_active?: boolean
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          body_fr?: string
          channel?: string
          code?: string
          id?: string
          is_active?: boolean
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          external_ref: string | null
          id: string
          kind: string
          method: string
          note: string | null
          paid_at: string
          recorded_by: string | null
          request_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount_cents: number
          created_at?: string
          currency?: string
          external_ref?: string | null
          id?: string
          kind: string
          method: string
          note?: string | null
          paid_at: string
          recorded_by?: string | null
          request_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          external_ref?: string | null
          id?: string
          kind?: string
          method?: string
          note?: string | null
          paid_at?: string
          recorded_by?: string | null
          request_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        Insert: {
          hits?: number
          key: string
          window_start: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      request_documents: {
        Row: {
          created_at: string
          file_name: string
          id: string
          kind: string
          mime_type: string | null
          request_id: string
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          kind: string
          mime_type?: string | null
          request_id: string
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          kind?: string
          mime_type?: string | null
          request_id?: string
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_documents_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      request_events: {
        Row: {
          actor_id: string | null
          ai_grant_id: string | null
          body: string | null
          channel: string | null
          created_at: string
          from_status: string | null
          id: number
          metadata: Json
          request_id: string
          to_status: string | null
          type: string
          via: string | null
        }
        Insert: {
          actor_id?: string | null
          ai_grant_id?: string | null
          body?: string | null
          channel?: string | null
          created_at?: string
          from_status?: string | null
          id?: never
          metadata?: Json
          request_id: string
          to_status?: string | null
          type: string
          via?: string | null
        }
        Update: {
          actor_id?: string | null
          ai_grant_id?: string | null
          body?: string | null
          channel?: string | null
          created_at?: string
          from_status?: string | null
          id?: never
          metadata?: Json
          request_id?: string
          to_status?: string | null
          type?: string
          via?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_events_ai_grant_id_fkey"
            columns: ["ai_grant_id"]
            isOneToOne: false
            referencedRelation: "ai_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_statuses: {
        Row: {
          code: string
          color: string | null
          is_active: boolean
          label_fr: string
          sort_order: number
          stage: string
        }
        Insert: {
          code: string
          color?: string | null
          is_active?: boolean
          label_fr: string
          sort_order: number
          stage: string
        }
        Update: {
          code?: string
          color?: string | null
          is_active?: boolean
          label_fr?: string
          sort_order?: number
          stage?: string
        }
        Relationships: []
      }
      saved_views: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          params: Json
          shared: boolean
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id: string
          params: Json
          shared?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          params?: Json
          shared?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_price_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          currency: string
          id: number
          new_amount_cents: number | null
          old_amount_cents: number | null
          reason: string | null
          scope: string
          service_type: string
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          currency: string
          id?: never
          new_amount_cents?: number | null
          old_amount_cents?: number | null
          reason?: string | null
          scope: string
          service_type: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          currency?: string
          id?: never
          new_amount_cents?: number | null
          old_amount_cents?: number | null
          reason?: string | null
          scope?: string
          service_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_prices: {
        Row: {
          amount_cents: number
          currency: string
          scope: string
          service_type: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount_cents: number
          currency?: string
          scope?: string
          service_type: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount_cents?: number
          currency?: string
          scope?: string
          service_type?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_prices_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      service_requests: {
        Row: {
          agreed_currency: string
          agreed_price_cents: number | null
          assigned_to: string | null
          client_id: string
          closed_at: string | null
          created_at: string
          delivery_checklist: Json
          destination_country: string | null
          displayed_price_cents: number | null
          form_answers: Json
          has_dispute: boolean
          id: string
          idempotency_key: string | null
          last_activity_at: string
          lost_reason: string | null
          mentor_id: string | null
          next_follow_up_at: string | null
          original_message: string | null
          package_slug: string | null
          quoted_currency: string | null
          quoted_price_cents: number | null
          reference: string
          service_type: string
          source: string
          source_url: string | null
          status: string
          status_reason: string | null
          submitted_at: string
          updated_at: string
        }
        Insert: {
          agreed_currency?: string
          agreed_price_cents?: number | null
          assigned_to?: string | null
          client_id: string
          closed_at?: string | null
          created_at?: string
          delivery_checklist?: Json
          destination_country?: string | null
          displayed_price_cents?: number | null
          form_answers?: Json
          has_dispute?: boolean
          id?: string
          idempotency_key?: string | null
          last_activity_at?: string
          lost_reason?: string | null
          mentor_id?: string | null
          next_follow_up_at?: string | null
          original_message?: string | null
          package_slug?: string | null
          quoted_currency?: string | null
          quoted_price_cents?: number | null
          reference?: string
          service_type: string
          source: string
          source_url?: string | null
          status?: string
          status_reason?: string | null
          submitted_at?: string
          updated_at?: string
        }
        Update: {
          agreed_currency?: string
          agreed_price_cents?: number | null
          assigned_to?: string | null
          client_id?: string
          closed_at?: string | null
          created_at?: string
          delivery_checklist?: Json
          destination_country?: string | null
          displayed_price_cents?: number | null
          form_answers?: Json
          has_dispute?: boolean
          id?: string
          idempotency_key?: string | null
          last_activity_at?: string
          lost_reason?: string | null
          mentor_id?: string | null
          next_follow_up_at?: string | null
          original_message?: string | null
          package_slug?: string | null
          quoted_currency?: string | null
          quoted_price_cents?: number | null
          reference?: string
          service_type?: string
          source?: string
          source_url?: string | null
          status?: string
          status_reason?: string | null
          submitted_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_requests_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_requests_lost_reason_fkey"
            columns: ["lost_reason"]
            isOneToOne: false
            referencedRelation: "lost_reasons"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "service_requests_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "staff_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_requests_status_fkey"
            columns: ["status"]
            isOneToOne: false
            referencedRelation: "request_statuses"
            referencedColumns: ["code"]
          },
        ]
      }
      staff_profiles: {
        Row: {
          active: boolean
          created_at: string
          full_name: string
          id: string
          notify_digest: boolean
          notify_new_request: boolean
          role: Database["public"]["Enums"]["staff_role"]
          whatsapp: string | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          full_name: string
          id: string
          notify_digest?: boolean
          notify_new_request?: boolean
          role?: Database["public"]["Enums"]["staff_role"]
          whatsapp?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string
          id?: string
          notify_digest?: boolean
          notify_new_request?: boolean
          role?: Database["public"]["Enums"]["staff_role"]
          whatsapp?: string | null
        }
        Relationships: []
      }
      storage_delete_queue: {
        Row: {
          path: string
          queued_at: string
        }
        Insert: {
          path: string
          queued_at?: string
        }
        Update: {
          path?: string
          queued_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      request_paid: {
        Row: {
          currency: string | null
          net_cents: number | null
          request_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "service_requests"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      ack_storage_deletes: { Args: { p_paths: string[] }; Returns: undefined }
      ai_apply_proposal: {
        Args: { p_follow_up?: string; p_id: string; p_set_follow_up?: boolean }
        Returns: Json
      }
      ai_authenticate: { Args: { p_hash: string }; Returns: Json }
      ai_begin: {
        Args: {
          p_grant: string
          p_limit: number
          p_permission: string
          p_tool: string
        }
        Returns: Json
      }
      ai_can: { Args: { p_permission: string }; Returns: boolean }
      ai_check_permissions: {
        Args: { p_permissions: string[]; p_staff: string }
        Returns: undefined
      }
      ai_claim_proposal: {
        Args: { p_body?: string; p_id: string }
        Returns: Json
      }
      ai_cleanup: { Args: never; Returns: undefined }
      ai_client_duplicates: {
        Args: never
        Returns: {
          a_id: string
          a_name: string
          b_id: string
          b_name: string
          reason: string
        }[]
      }
      ai_client_info: {
        Args: { p_client: string }
        Returns: {
          name: string
          redirect_uris: string[]
        }[]
      }
      ai_close_proposal: {
        Args: { p_id: string; p_ok: boolean; p_result?: string }
        Returns: boolean
      }
      ai_contact: {
        Args: { p_request: string }
        Returns: {
          email: string
          first_name: string
          last_name: string
          phone: string
          phone_e164: string
          preferred_channel: string
        }[]
      }
      ai_create_code: {
        Args: {
          p_challenge: string
          p_client: string
          p_hash: string
          p_permissions: string[]
          p_redirect: string
        }
        Returns: undefined
      }
      ai_create_token: {
        Args: { p_hash: string; p_name: string; p_permissions: string[] }
        Returns: string
      }
      ai_database_kind: { Args: { p_kind: string }; Returns: boolean }
      ai_document_inputs: {
        Args: { p_payload: Json; p_request: string }
        Returns: Json
      }
      ai_exchange_code: {
        Args: {
          p_access: string
          p_challenge: string
          p_client: string
          p_hash: string
          p_redirect: string
          p_refresh: string
        }
        Returns: Json
      }
      ai_finish: {
        Args: { p_id: number; p_outcome: string; p_request?: string }
        Returns: undefined
      }
      ai_grant_id: { Args: never; Returns: string }
      ai_mentions_client: {
        Args: { p_emails: string[]; p_phones: string[] }
        Returns: boolean
      }
      ai_message_addresses: {
        Args: { p_ids: string[] }
        Returns: {
          address: string
          id: string
        }[]
      }
      ai_permissions_for: {
        Args: { p_role: Database["public"]["Enums"]["staff_role"] }
        Returns: string[]
      }
      ai_propose: {
        Args: {
          p_kind: string
          p_payload: Json
          p_reason: string
          p_request?: string
          p_seen?: string
        }
        Returns: string
      }
      ai_recipient_version: {
        Args: { p_address: string; p_client: string }
        Returns: string
      }
      ai_redirect_key: { Args: { p_uri: string }; Returns: string }
      ai_refresh: {
        Args: {
          p_access: string
          p_client: string
          p_hash: string
          p_refresh: string
        }
        Returns: Json
      }
      ai_refuse_proposal: {
        Args: { p_id: string; p_note?: string }
        Returns: boolean
      }
      ai_request_version: { Args: { p_request: string }; Returns: string }
      ai_require_person: { Args: { p_admin?: boolean }; Returns: string }
      ai_revoke: { Args: { p_grant: string }; Returns: boolean }
      ai_set_access: {
        Args: { p_allowed: boolean; p_staff: string }
        Returns: undefined
      }
      ai_set_switches: {
        Args: { p_actions: boolean; p_enabled: boolean }
        Returns: undefined
      }
      ai_staff_id: { Args: never; Returns: string }
      ai_stale_proposals: { Args: never; Returns: string[] }
      ai_target_version: {
        Args: {
          p_kind: string
          p_lock: boolean
          p_payload: Json
          p_request: string
        }
        Returns: string
      }
      ai_tick_step: {
        Args: {
          p_checklist: Json
          p_done: boolean
          p_expected_updated_at: string
          p_id: string
          p_key: string
          p_label: string
        }
        Returns: boolean
      }
      ai_waiting: {
        Args: never
        Returns: {
          oldest: string
          waiting: number
        }[]
      }
      ai_withdraw: { Args: { p_id: string }; Returns: boolean }
      anonymise_client: {
        Args: { p_client: string; p_reason?: string }
        Returns: string[]
      }
      check_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      fn_client_duplicates: {
        Args: never
        Returns: {
          a_id: string
          b_id: string
          reason: string
          score: number
        }[]
      }
      fn_client_export: { Args: { p_client: string }; Returns: Json }
      fn_conversion_by: {
        Args: { p_dimension: string; p_from: string; p_to: string }
        Returns: {
          label: string
          total: number
          won: number
        }[]
      }
      fn_delivery_stats: {
        Args: { p_from: string; p_to: string }
        Returns: {
          avg_days_deposit_to_completed: number
          completed_count: number
          refunded_share: number
        }[]
      }
      fn_funnel: {
        Args: { p_from: string; p_to: string }
        Returns: {
          n: number
          ord: number
          step: string
        }[]
      }
      fn_login_events: {
        Args: { p_actor?: string; p_from: string; p_to: string }
        Returns: {
          action: string
          at: string
          email: string
          ip_address: string
        }[]
      }
      fn_loss_analysis: {
        Args: { p_from: string; p_to: string }
        Returns: {
          kind: string
          label: string
          n: number
        }[]
      }
      fn_outstanding: {
        Args: never
        Returns: {
          currency: string
          outstanding_cents: number
          requests: number
        }[]
      }
      fn_retention_candidates: {
        Args: { p_months: number }
        Returns: {
          client_id: string
          first_name: string
          last_closed_at: string
          last_name: string
          request_refs: string[]
          requests: number
        }[]
      }
      fn_revenue_by: {
        Args: { p_dimension: string; p_from: string; p_to: string }
        Returns: {
          currency: string
          label: string
          net_cents: number
          payments: number
        }[]
      }
      fn_speed: {
        Args: { p_from: string; p_to: string }
        Returns: {
          contacted_count: number
          median_hours_to_contact: number
          median_hours_to_won: number
          won_count: number
        }[]
      }
      fn_storage_delete_queue: { Args: never; Returns: string[] }
      fn_trend: {
        Args: { p_from: string; p_grain: string; p_to: string; p_tz?: string }
        Returns: {
          n: number
          period: string
        }[]
      }
      is_my_request: { Args: { p_request_id: string }; Returns: boolean }
      is_my_request_object: { Args: { p_name: string }; Returns: boolean }
      merge_clients: {
        Args: { p_drop: string; p_keep: string }
        Returns: number
      }
      mfa_enforced: { Args: never; Returns: boolean }
      next_request_reference: { Args: never; Returns: string }
      pick_assignee: { Args: never; Returns: string }
      reached_status: {
        Args: { p_codes: string[]; p_current: string; p_request_id: string }
        Returns: boolean
      }
      remove_service_price: {
        Args: { p_reason: string; p_scope: string; p_service_type: string }
        Returns: undefined
      }
      resolve_price: {
        Args: { p_package_slug?: string; p_service_type: string }
        Returns: number
      }
      set_agreed_price: {
        Args: {
          p_cents: number
          p_currency: string
          p_id: string
          p_reason: string
        }
        Returns: undefined
      }
      set_delivery_checklist: {
        Args: {
          p_checklist: Json
          p_done: boolean
          p_expected_updated_at: string
          p_id: string
          p_key: string
          p_label: string
        }
        Returns: boolean
      }
      set_service_price: {
        Args: {
          p_amount_cents: number
          p_reason: string
          p_scope: string
          p_service_type: string
        }
        Returns: undefined
      }
      staff_role: {
        Args: never
        Returns: Database["public"]["Enums"]["staff_role"]
      }
      submit_service_request: { Args: { payload: Json }; Returns: Json }
    }
    Enums: {
      staff_role: "admin" | "agent" | "mentor" | "viewer"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      staff_role: ["admin", "agent", "mentor", "viewer"],
    },
  },
} as const

