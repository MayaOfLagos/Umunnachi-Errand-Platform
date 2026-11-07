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
    PostgrestVersion: "14.17"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_settings: {
        Row: {
          description: string | null
          is_public: boolean
          key: string
          requires_dual_approval: boolean
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          description?: string | null
          is_public?: boolean
          key: string
          requires_dual_approval?: boolean
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          description?: string | null
          is_public?: boolean
          key?: string
          requires_dual_approval?: boolean
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settings_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_value: Json | null
          id: string
          key: string
          to_value: Json
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_value?: Json | null
          id?: string
          key: string
          to_value: Json
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_value?: Json | null
          id?: string
          key?: string
          to_value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settings_pending: {
        Row: {
          current_value: Json | null
          id: string
          key: string
          note: string | null
          proposed_at: string
          proposed_by: string
          proposed_value: Json
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        Insert: {
          current_value?: Json | null
          id?: string
          key: string
          note?: string | null
          proposed_at?: string
          proposed_by: string
          proposed_value: Json
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          current_value?: Json | null
          id?: string
          key?: string
          note?: string | null
          proposed_at?: string
          proposed_by?: string
          proposed_value?: Json
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_feature_flags"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_settings"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_settings_public"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_settings_with_pending"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_pending_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: Database["public"]["Enums"]["app_role"][]
          body_md: string
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          is_active: boolean
          starts_at: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          audience?: Database["public"]["Enums"]["app_role"][]
          body_md: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          starts_at?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          audience?: Database["public"]["Enums"]["app_role"][]
          body_md?: string
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          starts_at?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "announcements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          after: Json | null
          before: Json | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: unknown
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: unknown
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: unknown
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_enabled: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
        }
        Insert: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_enabled?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
          vendor_category?:
            | Database["public"]["Enums"]["vendor_category"]
            | null
        }
        Update: {
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_enabled?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
          vendor_category?:
            | Database["public"]["Enums"]["vendor_category"]
            | null
        }
        Relationships: []
      }
      custom_errand_details: {
        Row: {
          budget_kobo: number
          created_at: string
          description: string
          order_id: string
          photo_urls: string[]
          receipt_path: string | null
          reimbursement_kobo: number | null
          spend_recorded_at: string | null
          voice_note_url: string | null
        }
        Insert: {
          budget_kobo: number
          created_at?: string
          description: string
          order_id: string
          photo_urls?: string[]
          receipt_path?: string | null
          reimbursement_kobo?: number | null
          spend_recorded_at?: string | null
          voice_note_url?: string | null
        }
        Update: {
          budget_kobo?: number
          created_at?: string
          description?: string
          order_id?: string
          photo_urls?: string[]
          receipt_path?: string | null
          reimbursement_kobo?: number | null
          spend_recorded_at?: string | null
          voice_note_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_errand_details_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_addresses: {
        Row: {
          created_at: string
          customer_id: string
          id: string
          is_default: boolean
          label: string
          line1: string
          line2: string | null
          location: unknown
          updated_at: string
          village_id: string | null
        }
        Insert: {
          created_at?: string
          customer_id: string
          id?: string
          is_default?: boolean
          label: string
          line1: string
          line2?: string | null
          location: unknown
          updated_at?: string
          village_id?: string | null
        }
        Update: {
          created_at?: string
          customer_id?: string
          id?: string
          is_default?: boolean
          label?: string
          line1?: string
          line2?: string | null
          location?: unknown
          updated_at?: string
          village_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "customer_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_addresses_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "customer_addresses_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      diaspora_orders: {
        Row: {
          created_at: string
          fx_rate_snapshot: number
          fx_source: string
          order_id: string
          otp_delivered_at: string | null
          payer_amount_minor: number
          payer_country: string
          payer_currency: Database["public"]["Enums"]["currency"]
          payer_id: string
          recipient_message: string | null
          recipient_name: string
          recipient_phone: string
          recipient_relationship: string | null
        }
        Insert: {
          created_at?: string
          fx_rate_snapshot: number
          fx_source?: string
          order_id: string
          otp_delivered_at?: string | null
          payer_amount_minor: number
          payer_country: string
          payer_currency: Database["public"]["Enums"]["currency"]
          payer_id: string
          recipient_message?: string | null
          recipient_name: string
          recipient_phone: string
          recipient_relationship?: string | null
        }
        Update: {
          created_at?: string
          fx_rate_snapshot?: number
          fx_source?: string
          order_id?: string
          otp_delivered_at?: string | null
          payer_amount_minor?: number
          payer_country?: string
          payer_currency?: Database["public"]["Enums"]["currency"]
          payer_id?: string
          recipient_message?: string | null
          recipient_name?: string
          recipient_phone?: string
          recipient_relationship?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_payer_id_fkey"
            columns: ["payer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diaspora_orders_payer_id_fkey"
            columns: ["payer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "diaspora_orders_payer_id_fkey"
            columns: ["payer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      dispatch_events: {
        Row: {
          attempt_number: number
          candidates_count: number
          created_at: string
          duration_ms: number | null
          id: string
          order_id: string
          outcome: string
          radius_km: number
          winner_runner_id: string | null
        }
        Insert: {
          attempt_number: number
          candidates_count: number
          created_at?: string
          duration_ms?: number | null
          id?: string
          order_id: string
          outcome: string
          radius_km: number
          winner_runner_id?: string | null
        }
        Update: {
          attempt_number?: number
          candidates_count?: number
          created_at?: string
          duration_ms?: number | null
          id?: string
          order_id?: string
          outcome?: string
          radius_km?: number
          winner_runner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          description: string | null
          enabled: boolean
          key: string
          rollout_percentage: number
          targeting_rules: Json | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          description?: string | null
          enabled?: boolean
          key: string
          rollout_percentage?: number
          targeting_rules?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          description?: string | null
          enabled?: boolean
          key?: string
          rollout_percentage?: number
          targeting_rules?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feature_flags_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_flags_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "feature_flags_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_events: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          item_id: string
          note: string | null
          qty_after: number
          qty_delta: number
          related_order: string | null
          type: Database["public"]["Enums"]["inventory_event_type"]
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          item_id: string
          note?: string | null
          qty_after: number
          qty_delta: number
          related_order?: string | null
          type: Database["public"]["Enums"]["inventory_event_type"]
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          item_id?: string
          note?: string | null
          qty_after?: number
          qty_delta?: number
          related_order?: string | null
          type?: Database["public"]["Enums"]["inventory_event_type"]
        }
        Relationships: [
          {
            foreignKeyName: "inventory_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "inventory_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["related_order"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          category_tag: string | null
          created_at: string
          description: string | null
          id: string
          image_path: string | null
          image_url: string | null
          is_available: boolean
          low_stock_threshold: number
          name: string
          name_ig: string | null
          price_kobo: number
          stock_qty: number
          unit: Database["public"]["Enums"]["inventory_unit"]
          updated_at: string
          vendor_id: string
        }
        Insert: {
          category_tag?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          image_url?: string | null
          is_available?: boolean
          low_stock_threshold?: number
          name: string
          name_ig?: string | null
          price_kobo: number
          stock_qty?: number
          unit: Database["public"]["Enums"]["inventory_unit"]
          updated_at?: string
          vendor_id: string
        }
        Update: {
          category_tag?: string | null
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          image_url?: string | null
          is_available?: boolean
          low_stock_threshold?: number
          name?: string
          name_ig?: string | null
          price_kobo?: number
          stock_qty?: number
          unit?: Database["public"]["Enums"]["inventory_unit"]
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      kyc_requirements: {
        Row: {
          created_at: string
          help: string | null
          id: string
          is_active: boolean
          key: string
          label: string
          options: Json | null
          required: boolean
          sort_order: number
          subject: string
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          help?: string | null
          id?: string
          is_active?: boolean
          key: string
          label: string
          options?: Json | null
          required?: boolean
          sort_order?: number
          subject?: string
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          help?: string | null
          id?: string
          is_active?: boolean
          key?: string
          label?: string
          options?: Json | null
          required?: boolean
          sort_order?: number
          subject?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      markets: {
        Row: {
          closes_at: string | null
          created_at: string
          id: string
          location: unknown
          name: string
          opens_at: string | null
          updated_at: string
          village_id: string | null
        }
        Insert: {
          closes_at?: string | null
          created_at?: string
          id?: string
          location: unknown
          name: string
          opens_at?: string | null
          updated_at?: string
          village_id?: string | null
        }
        Update: {
          closes_at?: string | null
          created_at?: string
          id?: string
          location?: unknown
          name?: string
          opens_at?: string | null
          updated_at?: string
          village_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "markets_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "markets_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          id: string
          image_path: string | null
          image_url: string | null
          is_available: boolean
          is_new: boolean
          is_popular: boolean
          is_spicy: boolean
          name: string
          name_ig: string | null
          price_kobo: number
          section: Database["public"]["Enums"]["menu_section"]
          updated_at: string
          vendor_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          image_path?: string | null
          image_url?: string | null
          is_available?: boolean
          is_new?: boolean
          is_popular?: boolean
          is_spicy?: boolean
          name: string
          name_ig?: string | null
          price_kobo: number
          section?: Database["public"]["Enums"]["menu_section"]
          updated_at?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          image_path?: string | null
          image_url?: string | null
          is_available?: boolean
          is_new?: boolean
          is_popular?: boolean
          is_spicy?: boolean
          name?: string
          name_ig?: string | null
          price_kobo?: number
          section?: Database["public"]["Enums"]["menu_section"]
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "menu_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          channel: Database["public"]["Enums"]["notification_channel"]
          created_at: string
          destination: string | null
          error: string | null
          id: string
          payload: Json
          provider: string | null
          provider_ref: string | null
          read_at: string | null
          related_order_id: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["notification_status"]
          template_key: string
          user_id: string | null
        }
        Insert: {
          channel: Database["public"]["Enums"]["notification_channel"]
          created_at?: string
          destination?: string | null
          error?: string | null
          id?: string
          payload: Json
          provider?: string | null
          provider_ref?: string | null
          read_at?: string | null
          related_order_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["notification_status"]
          template_key: string
          user_id?: string | null
        }
        Update: {
          channel?: Database["public"]["Enums"]["notification_channel"]
          created_at?: string
          destination?: string | null
          error?: string | null
          id?: string
          payload?: Json
          provider?: string | null
          provider_ref?: string | null
          read_at?: string | null
          related_order_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["notification_status"]
          template_key?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          order_id: string
          payload: Json | null
          type: Database["public"]["Enums"]["order_event_type"]
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          order_id: string
          payload?: Json | null
          type: Database["public"]["Enums"]["order_event_type"]
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          order_id?: string
          payload?: Json | null
          type?: Database["public"]["Enums"]["order_event_type"]
        }
        Relationships: [
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          order_id: string
          qty: number
          source_id: string | null
          source_type: string
          subtotal_kobo: number
          unit: string | null
          unit_price_kobo: number
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          order_id: string
          qty: number
          source_id?: string | null
          source_type: string
          subtotal_kobo: number
          unit?: string | null
          unit_price_kobo: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          order_id?: string
          qty?: number
          source_id?: string | null
          source_type?: string
          subtotal_kobo?: number
          unit?: string | null
          unit_price_kobo?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          accepted_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string
          delivered_at: string | null
          delivery_fee_kobo: number
          delivery_otp_hash: string | null
          delivery_photo_path: string | null
          delivery_village_id: string | null
          distance_meters: number | null
          dropoff_address_line1: string
          dropoff_address_line2: string | null
          dropoff_label: string | null
          dropoff_location: unknown
          eta_minutes: number | null
          id: string
          idempotency_key: string | null
          notes_for_runner: string | null
          notes_for_vendor: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          picked_up_at: string | null
          pickup_code: string | null
          pickup_location: unknown
          placed_at: string
          ready_at: string | null
          ref: string
          runner_fee_kobo: number
          runner_id: string | null
          service_fee_kobo: number
          status: Database["public"]["Enums"]["order_status"]
          subtotal_kobo: number
          tip_kobo: number
          total_kobo: number
          type: Database["public"]["Enums"]["order_type"]
          updated_at: string
          vendor_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id: string
          delivered_at?: string | null
          delivery_fee_kobo?: number
          delivery_otp_hash?: string | null
          delivery_photo_path?: string | null
          delivery_village_id?: string | null
          distance_meters?: number | null
          dropoff_address_line1: string
          dropoff_address_line2?: string | null
          dropoff_label?: string | null
          dropoff_location: unknown
          eta_minutes?: number | null
          id?: string
          idempotency_key?: string | null
          notes_for_runner?: string | null
          notes_for_vendor?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          picked_up_at?: string | null
          pickup_code?: string | null
          pickup_location?: unknown
          placed_at?: string
          ready_at?: string | null
          ref: string
          runner_fee_kobo?: number
          runner_id?: string | null
          service_fee_kobo?: number
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_kobo?: number
          tip_kobo?: number
          total_kobo?: number
          type: Database["public"]["Enums"]["order_type"]
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string
          delivered_at?: string | null
          delivery_fee_kobo?: number
          delivery_otp_hash?: string | null
          delivery_photo_path?: string | null
          delivery_village_id?: string | null
          distance_meters?: number | null
          dropoff_address_line1?: string
          dropoff_address_line2?: string | null
          dropoff_label?: string | null
          dropoff_location?: unknown
          eta_minutes?: number | null
          id?: string
          idempotency_key?: string | null
          notes_for_runner?: string | null
          notes_for_vendor?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"]
          picked_up_at?: string | null
          pickup_code?: string | null
          pickup_location?: unknown
          placed_at?: string
          ready_at?: string | null
          ref?: string
          runner_fee_kobo?: number
          runner_id?: string | null
          service_fee_kobo?: number
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_kobo?: number
          tip_kobo?: number
          total_kobo?: number
          type?: Database["public"]["Enums"]["order_type"]
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["delivery_village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["delivery_village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          created_at: string
          from_status:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          id: string
          intent_id: string
          provider_signature_hash: string | null
          raw_payload: Json | null
          to_status: Database["public"]["Enums"]["payment_intent_status"] | null
          type: string
        }
        Insert: {
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          id?: string
          intent_id: string
          provider_signature_hash?: string | null
          raw_payload?: Json | null
          to_status?:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          type: string
        }
        Update: {
          created_at?: string
          from_status?:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          id?: string
          intent_id?: string
          provider_signature_hash?: string | null
          raw_payload?: Json | null
          to_status?:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["payment_intent_id"]
          },
          {
            foreignKeyName: "payment_events_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "admin_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_events_intent_id_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_intents: {
        Row: {
          amount_minor: number
          authorized_at: string | null
          captured_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          external_ref: string
          hosted_checkout_url: string | null
          id: string
          order_id: string | null
          provider: Database["public"]["Enums"]["payment_provider"]
          purpose: string
          raw_metadata: Json | null
          refunded_at: string | null
          settled_at: string | null
          status: Database["public"]["Enums"]["payment_intent_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_minor: number
          authorized_at?: string | null
          captured_at?: string | null
          created_at?: string
          currency: Database["public"]["Enums"]["currency"]
          external_ref: string
          hosted_checkout_url?: string | null
          id?: string
          order_id?: string | null
          provider: Database["public"]["Enums"]["payment_provider"]
          purpose: string
          raw_metadata?: Json | null
          refunded_at?: string | null
          settled_at?: string | null
          status?: Database["public"]["Enums"]["payment_intent_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_minor?: number
          authorized_at?: string | null
          captured_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          external_ref?: string
          hosted_checkout_url?: string | null
          id?: string
          order_id?: string | null
          provider?: Database["public"]["Enums"]["payment_provider"]
          purpose?: string
          raw_metadata?: Json | null
          refunded_at?: string | null
          settled_at?: string | null
          status?: Database["public"]["Enums"]["payment_intent_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "payment_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payouts: {
        Row: {
          amount_kobo: number
          bank_account_id: string | null
          currency: Database["public"]["Enums"]["currency"]
          destination_account_name: string
          destination_account_number: string
          destination_bank: string
          external_ref: string | null
          failure_reason: string | null
          fee_kobo: number
          id: string
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          processed_at: string | null
          provider: Database["public"]["Enums"]["payment_provider"]
          requested_at: string
          runner_bank_account_id: string | null
          speed: string
          status: Database["public"]["Enums"]["payout_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_kobo: number
          bank_account_id?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          destination_account_name: string
          destination_account_number: string
          destination_bank: string
          external_ref?: string | null
          failure_reason?: string | null
          fee_kobo?: number
          id?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          processed_at?: string | null
          provider?: Database["public"]["Enums"]["payment_provider"]
          requested_at?: string
          runner_bank_account_id?: string | null
          speed?: string
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_kobo?: number
          bank_account_id?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          destination_account_name?: string
          destination_account_number?: string
          destination_bank?: string
          external_ref?: string | null
          failure_reason?: string | null
          fee_kobo?: number
          id?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          processed_at?: string | null
          provider?: Database["public"]["Enums"]["payment_provider"]
          requested_at?: string
          runner_bank_account_id?: string | null
          speed?: string
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payouts_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "vendor_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_runner_bank_account_id_fkey"
            columns: ["runner_bank_account_id"]
            isOneToOne: false
            referencedRelation: "runner_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_ledger: {
        Row: {
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          id: string
          idempotency_key: string | null
          metadata: Json
          note: string | null
          related_order_id: string | null
          related_user_id: string | null
          related_vendor_id: string | null
          signed_kobo: number
          source: Database["public"]["Enums"]["ledger_source"]
        }
        Insert: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          id?: string
          idempotency_key?: string | null
          metadata?: Json
          note?: string | null
          related_order_id?: string | null
          related_user_id?: string | null
          related_vendor_id?: string | null
          signed_kobo: number
          source: Database["public"]["Enums"]["ledger_source"]
        }
        Update: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          id?: string
          idempotency_key?: string | null
          metadata?: Json
          note?: string | null
          related_order_id?: string | null
          related_user_id?: string | null
          related_vendor_id?: string | null
          signed_kobo?: number
          source?: Database["public"]["Enums"]["ledger_source"]
        }
        Relationships: [
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_user_id_fkey"
            columns: ["related_user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_user_id_fkey"
            columns: ["related_user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_user_id_fkey"
            columns: ["related_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "platform_ledger_related_vendor_id_fkey"
            columns: ["related_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          banned_at: string | null
          banned_reason: string | null
          created_at: string
          display_name: string
          id: string
          language: Database["public"]["Enums"]["locale"]
          phone: string | null
          updated_at: string
          village_id: string | null
        }
        Insert: {
          banned_at?: string | null
          banned_reason?: string | null
          created_at?: string
          display_name: string
          id: string
          language?: Database["public"]["Enums"]["locale"]
          phone?: string | null
          updated_at?: string
          village_id?: string | null
        }
        Update: {
          banned_at?: string | null
          banned_reason?: string | null
          created_at?: string
          display_name?: string
          id?: string
          language?: Database["public"]["Enums"]["locale"]
          phone?: string | null
          updated_at?: string
          village_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_seen_at: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_seen_at?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_seen_at?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ratings: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          order_id: string
          rated_user_id: string | null
          rated_vendor_id: string | null
          rater_id: string
          stars: number
          tags: string[]
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          order_id: string
          rated_user_id?: string | null
          rated_vendor_id?: string | null
          rater_id: string
          stars: number
          tags?: string[]
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          order_id?: string
          rated_user_id?: string | null
          rated_vendor_id?: string | null
          rater_id?: string
          stars?: number
          tags?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_user_id_fkey"
            columns: ["rated_user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_user_id_fkey"
            columns: ["rated_user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "ratings_rated_user_id_fkey"
            columns: ["rated_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["rated_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rater_id_fkey"
            columns: ["rater_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rater_id_fkey"
            columns: ["rater_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "ratings_rater_id_fkey"
            columns: ["rater_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_codes: {
        Row: {
          code: string
          created_at: string
          user_id: string
        }
        Insert: {
          code: string
          created_at?: string
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referral_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referral_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          admin_note: string | null
          code_used: string
          created_at: string
          flagged_at: string | null
          flagged_by: string | null
          fraud_signals: string[]
          id: string
          invitee_first_order_id: string | null
          invitee_id: string
          invitee_reward_kobo: number | null
          outcome_reason: string | null
          referrer_id: string
          referrer_reward_kobo: number | null
          rewarded_at: string | null
          status: Database["public"]["Enums"]["referral_status"]
        }
        Insert: {
          admin_note?: string | null
          code_used: string
          created_at?: string
          flagged_at?: string | null
          flagged_by?: string | null
          fraud_signals?: string[]
          id?: string
          invitee_first_order_id?: string | null
          invitee_id: string
          invitee_reward_kobo?: number | null
          outcome_reason?: string | null
          referrer_id: string
          referrer_reward_kobo?: number | null
          rewarded_at?: string | null
          status?: Database["public"]["Enums"]["referral_status"]
        }
        Update: {
          admin_note?: string | null
          code_used?: string
          created_at?: string
          flagged_at?: string | null
          flagged_by?: string | null
          fraud_signals?: string[]
          id?: string
          invitee_first_order_id?: string | null
          invitee_id?: string
          invitee_reward_kobo?: number | null
          outcome_reason?: string | null
          referrer_id?: string
          referrer_reward_kobo?: number | null
          rewarded_at?: string | null
          status?: Database["public"]["Enums"]["referral_status"]
        }
        Relationships: [
          {
            foreignKeyName: "referrals_code_used_fkey"
            columns: ["code_used"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["referral_code"]
          },
          {
            foreignKeyName: "referrals_code_used_fkey"
            columns: ["code_used"]
            isOneToOne: false
            referencedRelation: "referral_codes"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "referrals_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referrals_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referrals_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      related_vendors: {
        Row: {
          co_orders: number
          jaccard_score: number
          related_id: string
          updated_at: string
          vendor_id: string
        }
        Insert: {
          co_orders?: number
          jaccard_score?: number
          related_id: string
          updated_at?: string
          vendor_id: string
        }
        Update: {
          co_orders?: number
          jaccard_score?: number
          related_id?: string
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_related_id_fkey"
            columns: ["related_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "related_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip: unknown
          meta: Json
          runner_id: string
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: unknown
          meta?: Json
          runner_id: string
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: unknown
          meta?: Json
          runner_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_audit_log_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_bank_accounts: {
        Row: {
          account_last4: string | null
          account_name: string | null
          account_number: string
          bank_code: string | null
          bank_name: string | null
          created_at: string
          id: string
          is_default: boolean
          provider_raw: Json | null
          runner_id: string
          verified: boolean
          verified_at: string | null
        }
        Insert: {
          account_last4?: string | null
          account_name?: string | null
          account_number: string
          bank_code?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          provider_raw?: Json | null
          runner_id: string
          verified?: boolean
          verified_at?: string | null
        }
        Update: {
          account_last4?: string | null
          account_name?: string | null
          account_number?: string
          bank_code?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          provider_raw?: Json | null
          runner_id?: string
          verified?: boolean
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_bank_accounts_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_billing_overrides: {
        Row: {
          custom_fee_pct: number | null
          custom_max_kobo: number | null
          mode: string | null
          note: string | null
          plan_id: string | null
          runner_id: string
          set_at: string
          set_by: string | null
        }
        Insert: {
          custom_fee_pct?: number | null
          custom_max_kobo?: number | null
          mode?: string | null
          note?: string | null
          plan_id?: string | null
          runner_id: string
          set_at?: string
          set_by?: string | null
        }
        Update: {
          custom_fee_pct?: number | null
          custom_max_kobo?: number | null
          mode?: string | null
          note?: string | null
          plan_id?: string | null
          runner_id?: string
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_billing_overrides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_billing_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_debt_ledger: {
        Row: {
          actor_id: string | null
          balance_after: number
          created_at: string
          id: string
          idempotency_key: string | null
          note: string | null
          reason: Database["public"]["Enums"]["debt_reason"]
          related_order_id: string | null
          runner_id: string
          signed_kobo: number
        }
        Insert: {
          actor_id?: string | null
          balance_after: number
          created_at?: string
          id?: string
          idempotency_key?: string | null
          note?: string | null
          reason: Database["public"]["Enums"]["debt_reason"]
          related_order_id?: string | null
          runner_id: string
          signed_kobo: number
        }
        Update: {
          actor_id?: string | null
          balance_after?: number
          created_at?: string
          id?: string
          idempotency_key?: string | null
          note?: string | null
          reason?: Database["public"]["Enums"]["debt_reason"]
          related_order_id?: string | null
          runner_id?: string
          signed_kobo?: number
        }
        Relationships: [
          {
            foreignKeyName: "runner_debt_ledger_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_feature_overrides: {
        Row: {
          enabled: boolean
          feature: string
          note: string | null
          runner_id: string
          set_at: string
          set_by: string | null
        }
        Insert: {
          enabled: boolean
          feature: string
          note?: string | null
          runner_id: string
          set_at?: string
          set_by?: string | null
        }
        Update: {
          enabled?: boolean
          feature?: string
          note?: string | null
          runner_id?: string
          set_at?: string
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_feature_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_kyc: {
        Row: {
          created_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          runner_id: string
          status: Database["public"]["Enums"]["kyc_status"]
          submitted_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          runner_id: string
          status?: Database["public"]["Enums"]["kyc_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          runner_id?: string
          status?: Database["public"]["Enums"]["kyc_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "runner_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_kyc_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_kyc_answers: {
        Row: {
          file_path: string | null
          id: string
          requirement_key: string
          runner_id: string
          updated_at: string
          value: Json | null
        }
        Insert: {
          file_path?: string | null
          id?: string
          requirement_key: string
          runner_id: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          file_path?: string | null
          id?: string
          requirement_key?: string
          runner_id?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["requirement_key"]
          },
          {
            foreignKeyName: "runner_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["requirement_key"]
          },
          {
            foreignKeyName: "runner_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "kyc_requirements"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "runner_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "runner_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_kyc_answers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_locations: {
        Row: {
          accuracy: number | null
          heading: number | null
          id: string
          location: unknown
          recorded_at: string
          speed: number | null
          user_id: string
        }
        Insert: {
          accuracy?: number | null
          heading?: number | null
          id?: string
          location: unknown
          recorded_at?: string
          speed?: number | null
          user_id: string
        }
        Update: {
          accuracy?: number | null
          heading?: number | null
          id?: string
          location?: unknown
          recorded_at?: string
          speed?: number | null
          user_id?: string
        }
        Relationships: []
      }
      runner_locations_default: {
        Row: {
          accuracy: number | null
          heading: number | null
          id: string
          location: unknown
          recorded_at: string
          speed: number | null
          user_id: string
        }
        Insert: {
          accuracy?: number | null
          heading?: number | null
          id?: string
          location: unknown
          recorded_at?: string
          speed?: number | null
          user_id: string
        }
        Update: {
          accuracy?: number | null
          heading?: number | null
          id?: string
          location?: unknown
          recorded_at?: string
          speed?: number | null
          user_id?: string
        }
        Relationships: []
      }
      runner_offers: {
        Row: {
          attempt_number: number
          decline_reason: string | null
          dispatch_event_id: string | null
          distance_meters: number | null
          expires_at: string
          id: string
          offered_at: string
          order_id: string
          radius_km: number
          responded_at: string | null
          responded_within_ms: number | null
          runner_id: string
          status: Database["public"]["Enums"]["offer_status"]
        }
        Insert: {
          attempt_number?: number
          decline_reason?: string | null
          dispatch_event_id?: string | null
          distance_meters?: number | null
          expires_at: string
          id?: string
          offered_at?: string
          order_id: string
          radius_km: number
          responded_at?: string | null
          responded_within_ms?: number | null
          runner_id: string
          status?: Database["public"]["Enums"]["offer_status"]
        }
        Update: {
          attempt_number?: number
          decline_reason?: string | null
          dispatch_event_id?: string | null
          distance_meters?: number | null
          expires_at?: string
          id?: string
          offered_at?: string
          order_id?: string
          radius_km?: number
          responded_at?: string | null
          responded_within_ms?: number | null
          runner_id?: string
          status?: Database["public"]["Enums"]["offer_status"]
        }
        Relationships: [
          {
            foreignKeyName: "runner_offers_dispatch_event_id_fkey"
            columns: ["dispatch_event_id"]
            isOneToOne: false
            referencedRelation: "admin_dispatch_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_dispatch_event_id_fkey"
            columns: ["dispatch_event_id"]
            isOneToOne: false
            referencedRelation: "dispatch_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_status: {
        Row: {
          last_seen_at: string
          online_since: string | null
          status: Database["public"]["Enums"]["runner_availability"]
          updated_at: string
          user_id: string
        }
        Insert: {
          last_seen_at?: string
          online_since?: string | null
          status?: Database["public"]["Enums"]["runner_availability"]
          updated_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          online_since?: string | null
          status?: Database["public"]["Enums"]["runner_availability"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_status_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          note: string | null
          plan_id: string
          runner_id: string
          source: string
          status: Database["public"]["Enums"]["sub_status"]
          updated_at: string
        }
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end: string
          current_period_start?: string
          id?: string
          note?: string | null
          plan_id: string
          runner_id: string
          source?: string
          status?: Database["public"]["Enums"]["sub_status"]
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          id?: string
          note?: string | null
          plan_id?: string
          runner_id?: string
          source?: string
          status?: Database["public"]["Enums"]["sub_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "runner_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_subscriptions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runners: {
        Row: {
          bank_account_name: string | null
          bank_account_number: string | null
          bank_name: string | null
          cash_eligible: boolean
          commission_exempt: boolean
          commission_max_kobo: number | null
          commission_note: string | null
          commission_pct: number | null
          commission_set_at: string | null
          commission_set_by: string | null
          created_at: string
          debt_blocked_at: string | null
          debt_kobo: number
          first_online_at: string | null
          grade: Database["public"]["Enums"]["runner_grade"]
          grade_override: Database["public"]["Enums"]["runner_grade"] | null
          grade_override_by: string | null
          grade_override_note: string | null
          grade_override_until: string | null
          license_photo_url: string | null
          plate_number: string | null
          preferences: Json
          rating_avg: number
          ratings_count: number
          score: number
          score_breakdown: Json
          score_computed_at: string | null
          suspended_at: string | null
          suspended_reason: string | null
          trips_count: number
          updated_at: string
          user_id: string
          vehicle_photo_url: string | null
          vehicle_type: Database["public"]["Enums"]["vehicle_type"]
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_name?: string | null
          cash_eligible?: boolean
          commission_exempt?: boolean
          commission_max_kobo?: number | null
          commission_note?: string | null
          commission_pct?: number | null
          commission_set_at?: string | null
          commission_set_by?: string | null
          created_at?: string
          debt_blocked_at?: string | null
          debt_kobo?: number
          first_online_at?: string | null
          grade?: Database["public"]["Enums"]["runner_grade"]
          grade_override?: Database["public"]["Enums"]["runner_grade"] | null
          grade_override_by?: string | null
          grade_override_note?: string | null
          grade_override_until?: string | null
          license_photo_url?: string | null
          plate_number?: string | null
          preferences?: Json
          rating_avg?: number
          ratings_count?: number
          score?: number
          score_breakdown?: Json
          score_computed_at?: string | null
          suspended_at?: string | null
          suspended_reason?: string | null
          trips_count?: number
          updated_at?: string
          user_id: string
          vehicle_photo_url?: string | null
          vehicle_type?: Database["public"]["Enums"]["vehicle_type"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_name?: string | null
          cash_eligible?: boolean
          commission_exempt?: boolean
          commission_max_kobo?: number | null
          commission_note?: string | null
          commission_pct?: number | null
          commission_set_at?: string | null
          commission_set_by?: string | null
          created_at?: string
          debt_blocked_at?: string | null
          debt_kobo?: number
          first_online_at?: string | null
          grade?: Database["public"]["Enums"]["runner_grade"]
          grade_override?: Database["public"]["Enums"]["runner_grade"] | null
          grade_override_by?: string | null
          grade_override_note?: string | null
          grade_override_until?: string | null
          license_photo_url?: string | null
          plate_number?: string | null
          preferences?: Json
          rating_avg?: number
          ratings_count?: number
          score?: number
          score_breakdown?: Json
          score_computed_at?: string | null
          suspended_at?: string | null
          suspended_reason?: string | null
          trips_count?: number
          updated_at?: string
          user_id?: string
          vehicle_photo_url?: string | null
          vehicle_type?: Database["public"]["Enums"]["vehicle_type"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_commission_set_by_fkey"
            columns: ["commission_set_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_commission_set_by_fkey"
            columns: ["commission_set_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_commission_set_by_fkey"
            columns: ["commission_set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_grade_override_by_fkey"
            columns: ["grade_override_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_grade_override_by_fkey"
            columns: ["grade_override_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_grade_override_by_fkey"
            columns: ["grade_override_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      settlement_recon_results: {
        Row: {
          accounted_kobo: number
          checked_at: string
          components: Json
          drift_kobo: number
          order_id: string
          run_id: string
          total_kobo: number
        }
        Insert: {
          accounted_kobo: number
          checked_at?: string
          components?: Json
          drift_kobo: number
          order_id: string
          run_id: string
          total_kobo: number
        }
        Update: {
          accounted_kobo?: number
          checked_at?: string
          components?: Json
          drift_kobo?: number
          order_id?: string
          run_id?: string
          total_kobo?: number
        }
        Relationships: [
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_recon_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_recon_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "wallet_recon_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount_kobo: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          id: string
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          plan_id: string | null
          provider: string
          provider_ref: string
          raw: Json | null
          runner_id: string | null
          runner_subscription_id: string | null
          status: string
          subscription_id: string | null
          vendor_id: string | null
        }
        Insert: {
          amount_kobo: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          id?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          plan_id?: string | null
          provider?: string
          provider_ref: string
          raw?: Json | null
          runner_id?: string | null
          runner_subscription_id?: string | null
          status?: string
          subscription_id?: string | null
          vendor_id?: string | null
        }
        Update: {
          amount_kobo?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          id?: string
          paid_at?: string | null
          period_end?: string | null
          period_start?: string | null
          plan_id?: string | null
          provider?: string
          provider_ref?: string
          raw?: Json | null
          runner_id?: string | null
          runner_subscription_id?: string | null
          status?: string
          subscription_id?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_subscription_id_fkey"
            columns: ["runner_subscription_id"]
            isOneToOne: false
            referencedRelation: "runner_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "vendor_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          audience: Database["public"]["Enums"]["plan_audience"]
          code: string
          commission_max_kobo: number | null
          commission_pct: number | null
          created_at: string
          description: string | null
          dispatch_boost: number
          features: string[]
          id: string
          interval: string
          is_active: boolean
          name: string
          payout_fee_kobo: number
          payout_speed: string
          price_kobo: number
          sort_order: number
          trial_days: number
          updated_at: string
        }
        Insert: {
          audience?: Database["public"]["Enums"]["plan_audience"]
          code: string
          commission_max_kobo?: number | null
          commission_pct?: number | null
          created_at?: string
          description?: string | null
          dispatch_boost?: number
          features?: string[]
          id?: string
          interval?: string
          is_active?: boolean
          name: string
          payout_fee_kobo?: number
          payout_speed?: string
          price_kobo?: number
          sort_order?: number
          trial_days?: number
          updated_at?: string
        }
        Update: {
          audience?: Database["public"]["Enums"]["plan_audience"]
          code?: string
          commission_max_kobo?: number | null
          commission_pct?: number | null
          created_at?: string
          description?: string | null
          dispatch_boost?: number
          features?: string[]
          id?: string
          interval?: string
          is_active?: boolean
          name?: string
          payout_fee_kobo?: number
          payout_speed?: string
          price_kobo?: number
          sort_order?: number
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      tips: {
        Row: {
          amount_kobo: number
          created_at: string
          from_user_id: string
          id: string
          order_id: string
          to_runner_id: string
        }
        Insert: {
          amount_kobo: number
          created_at?: string
          from_user_id: string
          id?: string
          order_id: string
          to_runner_id: string
        }
        Update: {
          amount_kobo?: number
          created_at?: string
          from_user_id?: string
          id?: string
          order_id?: string
          to_runner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tips_from_user_id_fkey"
            columns: ["from_user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_from_user_id_fkey"
            columns: ["from_user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tips_from_user_id_fkey"
            columns: ["from_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "tips_to_runner_id_fkey"
            columns: ["to_runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_roles: {
        Row: {
          granted_at: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          granted_at?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          granted_at?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_attendance_events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          note: string | null
          source: string
          vendor_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          source?: string
          vendor_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          source?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_attendance_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_attendance_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip: unknown
          meta: Json
          user_agent: string | null
          vendor_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: unknown
          meta?: Json
          user_agent?: string | null
          vendor_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: unknown
          meta?: Json
          user_agent?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bank_accounts: {
        Row: {
          account_last4: string | null
          account_name: string | null
          account_number: string
          bank_code: string | null
          bank_name: string | null
          created_at: string
          id: string
          is_default: boolean
          provider_raw: Json | null
          vendor_id: string
          verified: boolean
          verified_at: string | null
        }
        Insert: {
          account_last4?: string | null
          account_name?: string | null
          account_number: string
          bank_code?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          provider_raw?: Json | null
          vendor_id: string
          verified?: boolean
          verified_at?: string | null
        }
        Update: {
          account_last4?: string | null
          account_name?: string | null
          account_number?: string
          bank_code?: string | null
          bank_name?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          provider_raw?: Json | null
          vendor_id?: string
          verified?: boolean
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_bank_accounts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_billing_overrides: {
        Row: {
          custom_fee_pct: number | null
          mode: string
          note: string | null
          plan_id: string | null
          set_at: string
          set_by: string | null
          vendor_id: string
        }
        Insert: {
          custom_fee_pct?: number | null
          mode: string
          note?: string | null
          plan_id?: string | null
          set_at?: string
          set_by?: string | null
          vendor_id: string
        }
        Update: {
          custom_fee_pct?: number | null
          mode?: string
          note?: string | null
          plan_id?: string | null
          set_at?: string
          set_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_billing_overrides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_billing_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_feature_overrides: {
        Row: {
          enabled: boolean
          feature: string
          note: string | null
          set_at: string
          set_by: string | null
          vendor_id: string
        }
        Insert: {
          enabled: boolean
          feature: string
          note?: string | null
          set_at?: string
          set_by?: string | null
          vendor_id: string
        }
        Update: {
          enabled?: boolean
          feature?: string
          note?: string | null
          set_at?: string
          set_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_feature_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_feature_overrides_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_kyc: {
        Row: {
          created_at: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["kyc_status"]
          submitted_at: string | null
          updated_at: string
          vendor_id: string
        }
        Insert: {
          created_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["kyc_status"]
          submitted_at?: string | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["kyc_status"]
          submitted_at?: string | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_kyc_answers: {
        Row: {
          file_path: string | null
          id: string
          requirement_key: string
          updated_at: string
          value: Json | null
          vendor_id: string
        }
        Insert: {
          file_path?: string | null
          id?: string
          requirement_key: string
          updated_at?: string
          value?: Json | null
          vendor_id: string
        }
        Update: {
          file_path?: string | null
          id?: string
          requirement_key?: string
          updated_at?: string
          value?: Json | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["requirement_key"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["requirement_key"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "kyc_requirements"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_requirement_key_fkey"
            columns: ["requirement_key"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_kyc_answers_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          note: string | null
          plan_id: string
          source: string
          status: Database["public"]["Enums"]["sub_status"]
          updated_at: string
          vendor_id: string
        }
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end: string
          current_period_start?: string
          id?: string
          note?: string | null
          plan_id: string
          source?: string
          status?: Database["public"]["Enums"]["sub_status"]
          updated_at?: string
          vendor_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          id?: string
          note?: string | null
          plan_id?: string
          source?: string
          status?: Database["public"]["Enums"]["sub_status"]
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_subscriptions_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          bank_account_name: string | null
          bank_account_number: string | null
          bank_name: string | null
          category: Database["public"]["Enums"]["vendor_category"]
          closes_at: string | null
          commission_pct: number | null
          cover_url: string | null
          created_at: string
          display_name: string | null
          id: string
          is_featured: boolean
          is_verified: boolean
          location: unknown
          logo_path: string | null
          logo_url: string | null
          market_id: string | null
          min_order_kobo: number
          name: string
          opens_at: string | null
          owner_id: string
          phone: string | null
          preferences: Json
          rating_avg: number
          ratings_count: number
          slug: string
          status: Database["public"]["Enums"]["vendor_status"]
          suspended_reason: string | null
          tagline: string | null
          updated_at: string
          verified_at: string | null
          village_id: string | null
        }
        Insert: {
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_name?: string | null
          category: Database["public"]["Enums"]["vendor_category"]
          closes_at?: string | null
          commission_pct?: number | null
          cover_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          is_featured?: boolean
          is_verified?: boolean
          location: unknown
          logo_path?: string | null
          logo_url?: string | null
          market_id?: string | null
          min_order_kobo?: number
          name: string
          opens_at?: string | null
          owner_id: string
          phone?: string | null
          preferences?: Json
          rating_avg?: number
          ratings_count?: number
          slug: string
          status?: Database["public"]["Enums"]["vendor_status"]
          suspended_reason?: string | null
          tagline?: string | null
          updated_at?: string
          verified_at?: string | null
          village_id?: string | null
        }
        Update: {
          bank_account_name?: string | null
          bank_account_number?: string | null
          bank_name?: string | null
          category?: Database["public"]["Enums"]["vendor_category"]
          closes_at?: string | null
          commission_pct?: number | null
          cover_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          is_featured?: boolean
          is_verified?: boolean
          location?: unknown
          logo_path?: string | null
          logo_url?: string | null
          market_id?: string | null
          min_order_kobo?: number
          name?: string
          opens_at?: string | null
          owner_id?: string
          phone?: string | null
          preferences?: Json
          rating_avg?: number
          ratings_count?: number
          slug?: string
          status?: Database["public"]["Enums"]["vendor_status"]
          suspended_reason?: string | null
          tagline?: string | null
          updated_at?: string
          verified_at?: string | null
          village_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      villages: {
        Row: {
          active: boolean
          boundary: unknown
          created_at: string
          id: string
          location: unknown
          name: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          boundary?: unknown
          created_at?: string
          id?: string
          location: unknown
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          boundary?: unknown
          created_at?: string
          id?: string
          location?: unknown
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      wallet_recon_results: {
        Row: {
          balance_kobo: number
          checked_at: string
          computed_kobo: number
          drift_kobo: number
          run_id: string
          wallet_id: string
        }
        Insert: {
          balance_kobo: number
          checked_at?: string
          computed_kobo: number
          drift_kobo: number
          run_id: string
          wallet_id: string
        }
        Update: {
          balance_kobo?: number
          checked_at?: string
          computed_kobo?: number
          drift_kobo?: number
          run_id?: string
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_recon_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "wallet_recon_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_recon_results_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_recon_results_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_recon_results_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["user_id"]
          },
        ]
      }
      wallet_recon_runs: {
        Row: {
          id: string
          orders_checked: number
          orders_unbalanced: number
          platform_net_kobo: number
          platform_rows: number
          ran_at: string
          ran_by: string | null
          scope: string
          total_abs_drift_kobo: number
          wallets_checked: number
          wallets_with_drift: number
        }
        Insert: {
          id?: string
          orders_checked?: number
          orders_unbalanced?: number
          platform_net_kobo?: number
          platform_rows?: number
          ran_at?: string
          ran_by?: string | null
          scope: string
          total_abs_drift_kobo: number
          wallets_checked: number
          wallets_with_drift: number
        }
        Update: {
          id?: string
          orders_checked?: number
          orders_unbalanced?: number
          platform_net_kobo?: number
          platform_rows?: number
          ran_at?: string
          ran_by?: string | null
          scope?: string
          total_abs_drift_kobo?: number
          wallets_checked?: number
          wallets_with_drift?: number
        }
        Relationships: [
          {
            foreignKeyName: "wallet_recon_runs_ran_by_fkey"
            columns: ["ran_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_recon_runs_ran_by_fkey"
            columns: ["ran_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_recon_runs_ran_by_fkey"
            columns: ["ran_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      wallet_transactions: {
        Row: {
          actor_id: string | null
          amount_kobo: number
          balance_after: number
          created_at: string
          direction: string
          id: string
          idempotency_key: string | null
          note: string | null
          related_intent_id: string | null
          related_order_id: string | null
          related_payout_id: string | null
          related_referral_id: string | null
          status: Database["public"]["Enums"]["tx_status"]
          type: Database["public"]["Enums"]["tx_type"]
          wallet_id: string
        }
        Insert: {
          actor_id?: string | null
          amount_kobo: number
          balance_after: number
          created_at?: string
          direction: string
          id?: string
          idempotency_key?: string | null
          note?: string | null
          related_intent_id?: string | null
          related_order_id?: string | null
          related_payout_id?: string | null
          related_referral_id?: string | null
          status?: Database["public"]["Enums"]["tx_status"]
          type: Database["public"]["Enums"]["tx_type"]
          wallet_id: string
        }
        Update: {
          actor_id?: string | null
          amount_kobo?: number
          balance_after?: number
          created_at?: string
          direction?: string
          id?: string
          idempotency_key?: string | null
          note?: string | null
          related_intent_id?: string | null
          related_order_id?: string | null
          related_payout_id?: string | null
          related_referral_id?: string | null
          status?: Database["public"]["Enums"]["tx_status"]
          type?: Database["public"]["Enums"]["tx_type"]
          wallet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_referral_id_fkey"
            columns: ["related_referral_id"]
            isOneToOne: false
            referencedRelation: "admin_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_referral_id_fkey"
            columns: ["related_referral_id"]
            isOneToOne: false
            referencedRelation: "referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["related_intent_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["payment_intent_id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["related_intent_id"]
            isOneToOne: false
            referencedRelation: "admin_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["related_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "admin_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "runner_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      wallets: {
        Row: {
          balance_kobo: number
          currency: Database["public"]["Enums"]["currency"]
          updated_at: string
          user_id: string
        }
        Insert: {
          balance_kobo?: number
          currency?: Database["public"]["Enums"]["currency"]
          updated_at?: string
          user_id: string
        }
        Update: {
          balance_kobo?: number
          currency?: Database["public"]["Enums"]["currency"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      admin_announcements: {
        Row: {
          audience: Database["public"]["Enums"]["app_role"][] | null
          author_name: string | null
          body_md: string | null
          created_at: string | null
          created_by: string | null
          ends_at: string | null
          id: string | null
          is_active: boolean | null
          starts_at: string | null
          state: string | null
          title: string | null
          updated_at: string | null
          updated_by: string | null
          updated_by_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "announcements_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_actions: {
        Row: {
          action: string | null
          entity_type: string | null
          entries: number | null
          last_at: string | null
        }
        Relationships: []
      }
      admin_audit_actors: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          entries: number | null
          last_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_log: {
        Row: {
          action: string | null
          actor_id: string | null
          actor_name: string | null
          actor_phone: string | null
          after: Json | null
          before: Json | null
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string | null
          ip_address: string | null
          user_agent: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_categories: {
        Row: {
          created_at: string | null
          description: string | null
          icon: string | null
          id: string | null
          is_enabled: boolean | null
          name: string | null
          slug: string | null
          sort_order: number | null
          updated_at: string | null
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
          vendors_count: number | null
        }
        Relationships: []
      }
      admin_customers: {
        Row: {
          banned_at: string | null
          banned_reason: string | null
          delivered_count: number | null
          email: string | null
          id: string | null
          is_banned: boolean | null
          joined_at: string | null
          language: Database["public"]["Enums"]["locale"] | null
          last_order_at: string | null
          last_sign_in_at: string | null
          ltv_kobo: number | null
          name: string | null
          orders_count: number | null
          phone: string | null
          referral_code: string | null
          referrals_count: number | null
          village_id: string | null
          village_name: string | null
          wallet_balance_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_dashboard_kpis: {
        Row: {
          active_orders: number | null
          avg_delivery_minutes: number | null
          delivered_today: number | null
          new_customers_today: number | null
          revenue_today_kobo: number | null
          revenue_yesterday_kobo: number | null
          runners_delivering: number | null
          runners_online: number | null
          vendors_open: number | null
        }
        Relationships: []
      }
      admin_dispatch_attempts: {
        Row: {
          attempt_number: number | null
          candidates_count: number | null
          created_at: string | null
          duration_ms: number | null
          id: string | null
          offers_count: number | null
          order_id: string | null
          order_ref: string | null
          order_status: Database["public"]["Enums"]["order_status"] | null
          outcome: string | null
          radius_km: number | null
          vendor_name: string | null
          village_name: string | null
          winner_name: string | null
          winner_runner_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "dispatch_events_winner_runner_id_fkey"
            columns: ["winner_runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      admin_dispatch_offers: {
        Row: {
          attempt_id: string | null
          attempt_number: number | null
          distance_meters: number | null
          expires_at: string | null
          id: string | null
          offered_at: string | null
          order_id: string | null
          order_ref: string | null
          radius_km: number | null
          responded_at: string | null
          response_ms: number | null
          runner_id: string | null
          runner_name: string | null
          runner_phone: string | null
          runner_rating: number | null
          runner_status:
            | Database["public"]["Enums"]["runner_availability"]
            | null
          status: Database["public"]["Enums"]["offer_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      admin_feature_flags: {
        Row: {
          description: string | null
          enabled: boolean | null
          is_public: boolean | null
          key: string | null
          pending_id: string | null
          pending_value: Json | null
          requires_dual_approval: boolean | null
          rollout_percentage: number | null
          targeting_rules: Json | null
          updated_at: string | null
          updated_by: string | null
          updated_by_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_kyc_answers: {
        Row: {
          answer_id: string | null
          answered_at: string | null
          file_path: string | null
          help: string | null
          is_active: boolean | null
          is_answered: boolean | null
          label: string | null
          options: Json | null
          required: boolean | null
          requirement_key: string | null
          sort_order: number | null
          type: string | null
          value: Json | null
          vendor_id: string | null
        }
        Relationships: []
      }
      admin_kyc_queue: {
        Row: {
          answered_count: number | null
          answered_required_count: number | null
          is_verified: boolean | null
          owner_id: string | null
          owner_name: string | null
          owner_phone: string | null
          required_count: number | null
          requirements_count: number | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_name: string | null
          status: Database["public"]["Enums"]["kyc_status"] | null
          submitted_at: string | null
          updated_at: string | null
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
          vendor_created_at: string | null
          vendor_id: string | null
          vendor_name: string | null
          vendor_status: Database["public"]["Enums"]["vendor_status"] | null
          waiting_hours: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_kyc_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_menu_items: {
        Row: {
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string | null
          image_url: string | null
          is_available: boolean | null
          is_low_stock: boolean | null
          is_new: boolean | null
          is_popular: boolean | null
          is_spicy: boolean | null
          kind: string | null
          low_stock_threshold: number | null
          name: string | null
          name_ig: string | null
          price_kobo: number | null
          section: string | null
          stock_qty: number | null
          unit: Database["public"]["Enums"]["inventory_unit"] | null
          updated_at: string | null
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
          vendor_id: string | null
          vendor_name: string | null
          vendor_status: Database["public"]["Enums"]["vendor_status"] | null
        }
        Relationships: []
      }
      admin_money_kpis: {
        Row: {
          delivered_30d: number | null
          delivered_all_time: number | null
          delivered_today: number | null
          earned_all_time_kobo: number | null
          earnings_30d_kobo: number | null
          earnings_7d_kobo: number | null
          earnings_all_time_kobo: number | null
          earnings_per_order_30d_kobo: number | null
          earnings_today_kobo: number | null
          earnings_yesterday_kobo: number | null
          gmv_30d_kobo: number | null
          gmv_7d_kobo: number | null
          gmv_all_time_kobo: number | null
          gmv_today_kobo: number | null
          gmv_yesterday_kobo: number | null
          ledger_rows: number | null
          paid_out_all_time_kobo: number | null
          sources_seen: number | null
          take_rate_30d_pct: number | null
          take_rate_all_time_pct: number | null
        }
        Relationships: []
      }
      admin_notification_templates: {
        Row: {
          channel: Database["public"]["Enums"]["notification_channel"] | null
          last_sent_at: string | null
          sent_count: number | null
          template_key: string | null
        }
        Relationships: []
      }
      admin_notifications: {
        Row: {
          channel: Database["public"]["Enums"]["notification_channel"] | null
          created_at: string | null
          destination: string | null
          error: string | null
          id: string | null
          payload: Json | null
          provider: string | null
          provider_ref: string | null
          related_order_id: string | null
          related_order_ref: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["notification_status"] | null
          template_key: string | null
          user_id: string | null
          user_name: string | null
          user_phone: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_order_timeline: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          actor_role: string | null
          created_at: string | null
          id: string | null
          order_id: string | null
          payload: Json | null
          type: Database["public"]["Enums"]["order_event_type"] | null
        }
        Relationships: [
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_orders: {
        Row: {
          accepted_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivered_at: string | null
          delivery_fee_kobo: number | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_address_line1: string | null
          dropoff_address_line2: string | null
          dropoff_label: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          eta_minutes: number | null
          has_issue: boolean | null
          id: string | null
          is_active: boolean | null
          issue: string | null
          items_count: number | null
          last_event_at: string | null
          last_event_type:
            | Database["public"]["Enums"]["order_event_type"]
            | null
          notes_for_runner: string | null
          notes_for_vendor: string | null
          paid_with: string | null
          payment_intent_id: string | null
          payment_provider:
            | Database["public"]["Enums"]["payment_provider"]
            | null
          payment_status:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          picked_up_at: string | null
          pickup_code: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          placed_at: string | null
          ready_at: string | null
          ref: string | null
          refunded_kobo: number | null
          runner_id: string | null
          runner_name: string | null
          runner_phone: string | null
          service_fee_kobo: number | null
          status: Database["public"]["Enums"]["order_status"] | null
          subtotal_kobo: number | null
          tip_kobo: number | null
          total_kobo: number | null
          type: Database["public"]["Enums"]["order_type"] | null
          updated_at: string | null
          vendor_id: string | null
          vendor_name: string | null
          vendor_phone: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_orders_by_hour_today: {
        Row: {
          hour: number | null
          orders: number | null
          revenue_kobo: number | null
        }
        Relationships: []
      }
      admin_payments: {
        Row: {
          amount_minor: number | null
          authorized_at: string | null
          captured_at: string | null
          created_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          events_count: number | null
          external_ref: string | null
          failure_reason: string | null
          id: string | null
          order_id: string | null
          order_ref: string | null
          order_status: Database["public"]["Enums"]["order_status"] | null
          order_total_kobo: number | null
          provider: Database["public"]["Enums"]["payment_provider"] | null
          purpose: string | null
          refunded_at: string | null
          refunded_kobo: number | null
          settled_at: string | null
          status: Database["public"]["Enums"]["payment_intent_status"] | null
          updated_at: string | null
          user_id: string | null
          user_name: string | null
          user_phone: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "payment_intents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_payouts: {
        Row: {
          amount_kobo: number | null
          currency: Database["public"]["Enums"]["currency"] | null
          destination_account_masked: string | null
          destination_account_name: string | null
          destination_bank: string | null
          external_ref: string | null
          failure_reason: string | null
          id: string | null
          kind: string | null
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          processed_at: string | null
          provider: Database["public"]["Enums"]["payment_provider"] | null
          requested_at: string | null
          status: Database["public"]["Enums"]["payout_status"] | null
          updated_at: string | null
          user_id: string | null
          user_name: string | null
          user_phone: string | null
          wallet_balance_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_platform_earnings_by_runner: {
        Row: {
          adjustment_kobo: number | null
          commission_kobo: number | null
          commission_take_pct: number | null
          delivered_trips: number | null
          gmv_kobo: number | null
          incentive_kobo: number | null
          last_delivered_at: string | null
          name: string | null
          net_kobo: number | null
          payout_fee_kobo: number | null
          phone: string | null
          runner_fee_kobo: number | null
          runner_id: string | null
          subscription_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_platform_earnings_by_vendor: {
        Row: {
          delivered_orders: number | null
          gmv_kobo: number | null
          last_delivered_at: string | null
          name: string | null
          net_kobo: number | null
          service_fee_kobo: number | null
          status: string | null
          subscription_kobo: number | null
          subtotal_kobo: number | null
          take_pct: number | null
          vendor_commission_kobo: number | null
          vendor_id: string | null
        }
        Relationships: []
      }
      admin_platform_earnings_daily: {
        Row: {
          adjustment_kobo: number | null
          cancellation_retained_kobo: number | null
          day: string | null
          earnings_kobo: number | null
          gmv_kobo: number | null
          ledger_rows: number | null
          orders: number | null
          referral_kobo: number | null
          refund_deduction_kobo: number | null
          refund_kobo: number | null
          runner_commission_kobo: number | null
          runner_incentive_kobo: number | null
          runner_payout_fee_kobo: number | null
          runner_subscription_kobo: number | null
          service_fee_kobo: number | null
          vendor_commission_kobo: number | null
          vendor_subscription_kobo: number | null
        }
        Relationships: []
      }
      admin_platform_ledger_recon: {
        Row: {
          earned_kobo: number | null
          first_at: string | null
          last_at: string | null
          net_kobo: number | null
          paid_out_kobo: number | null
          rows_count: number | null
          source: string | null
        }
        Relationships: []
      }
      admin_recent_activity: {
        Row: {
          actor_name: string | null
          created_at: string | null
          id: string | null
          order_id: string | null
          order_ref: string | null
          order_status: Database["public"]["Enums"]["order_status"] | null
          order_total_kobo: number | null
          payload: Json | null
          type: Database["public"]["Enums"]["order_event_type"] | null
        }
        Relationships: []
      }
      admin_recent_transactions: {
        Row: {
          amount_kobo: number | null
          created_at: string | null
          direction: string | null
          id: string | null
          order_id: string | null
          order_ref: string | null
          status: Database["public"]["Enums"]["tx_status"] | null
          type: Database["public"]["Enums"]["tx_type"] | null
          user_name: string | null
          user_phone: string | null
        }
        Relationships: []
      }
      admin_referrals: {
        Row: {
          admin_note: string | null
          code: string | null
          computed_flags: string[] | null
          created_at: string | null
          expires_at: string | null
          flagged_at: string | null
          flagged_by: string | null
          flags: string[] | null
          id: string | null
          invitee_first_order_at: string | null
          invitee_first_order_id: string | null
          invitee_first_order_ref: string | null
          invitee_first_order_status:
            | Database["public"]["Enums"]["order_status"]
            | null
          invitee_first_order_total_kobo: number | null
          invitee_id: string | null
          invitee_name: string | null
          invitee_phone: string | null
          invitee_reward_kobo: number | null
          is_flagged: boolean | null
          manual_flags: string[] | null
          outcome_reason: string | null
          paid_kobo: number | null
          referrer_id: string | null
          referrer_name: string | null
          referrer_phone: string | null
          referrer_referral_count: number | null
          referrer_referrals_24h: number | null
          referrer_reward_kobo: number | null
          reward_kobo: number | null
          reward_status: string | null
          rewarded_at: string | null
          status: Database["public"]["Enums"]["referral_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "referrals_code_used_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["referral_code"]
          },
          {
            foreignKeyName: "referrals_code_used_fkey"
            columns: ["code"]
            isOneToOne: false
            referencedRelation: "referral_codes"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "referrals_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referrals_flagged_by_fkey"
            columns: ["flagged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_first_order_id_fkey"
            columns: ["invitee_first_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referrals_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_refunds: {
        Row: {
          amount_kobo: number | null
          created_at: string | null
          id: string | null
          intent_external_ref: string | null
          intent_id: string | null
          intent_provider:
            | Database["public"]["Enums"]["payment_provider"]
            | null
          issued_by_id: string | null
          issued_by_name: string | null
          order_id: string | null
          order_ref: string | null
          order_status: Database["public"]["Enums"]["order_status"] | null
          order_total_kobo: number | null
          reason: string | null
          status: Database["public"]["Enums"]["tx_status"] | null
          user_id: string | null
          user_name: string | null
          user_phone: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["issued_by_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["issued_by_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["issued_by_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["payment_intent_id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "admin_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_revenue_last_7_days: {
        Row: {
          day: string | null
          orders: number | null
          revenue_kobo: number | null
        }
        Relationships: []
      }
      admin_runner_commission_by_band: {
        Row: {
          avg_distance_m: number | null
          avg_runner_fee_kobo: number | null
          band: number | null
          band_ceil_m: number | null
          band_floor_m: number | null
          band_label: string | null
          cap_binds_above_fee_kobo: number | null
          cap_kobo: number | null
          charged_kobo: number | null
          charged_take_pct: number | null
          charged_trips: number | null
          max_runner_fee_kobo: number | null
          modelled_avg_kobo: number | null
          modelled_capped_trips: number | null
          modelled_kobo: number | null
          modelled_take_pct: number | null
          rate_pct: number | null
          runner_fee_kobo: number | null
          trips: number | null
        }
        Relationships: []
      }
      admin_runner_debt: {
        Row: {
          applied_kobo: number | null
          cash_eligible: boolean | null
          cash_orders_count: number | null
          debt_blocked_at: string | null
          debt_kobo: number | null
          display_name: string | null
          first_activity_at: string | null
          incurred_kobo: number | null
          last_activity_at: string | null
          ledger_rows: number | null
          phone: string | null
          recoverable_now_kobo: number | null
          repaid_kobo: number | null
          runner_id: string | null
          suspended: boolean | null
          wallet_balance_kobo: number | null
          written_off_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_runner_directory: {
        Row: {
          active_order_id: string | null
          active_order_ref: string | null
          active_order_status:
            | Database["public"]["Enums"]["order_status"]
            | null
          balance_kobo: number | null
          bank_accounts_count: number | null
          earnings_today_kobo: number | null
          email: string | null
          is_online: boolean | null
          is_suspended: boolean | null
          is_verified: boolean | null
          joined_at: string | null
          kyc_review_note: string | null
          kyc_reviewed_at: string | null
          kyc_status: Database["public"]["Enums"]["kyc_status"] | null
          kyc_submitted_at: string | null
          last_lat: number | null
          last_lng: number | null
          last_seen_at: string | null
          location_recorded_at: string | null
          name: string | null
          online_since: string | null
          phone: string | null
          plate_number: string | null
          rating_avg: number | null
          ratings_count: number | null
          status: Database["public"]["Enums"]["runner_availability"] | null
          suspended_at: string | null
          suspended_reason: string | null
          trips_count: number | null
          trips_today: number | null
          user_id: string | null
          vehicle_type: Database["public"]["Enums"]["vehicle_type"] | null
          verified_at: string | null
          verified_bank_accounts_count: number | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_runner_fleet: {
        Row: {
          active_order_id: string | null
          active_order_ref: string | null
          active_order_status:
            | Database["public"]["Enums"]["order_status"]
            | null
          earnings_today_kobo: number | null
          is_suspended: boolean | null
          joined_at: string | null
          last_lat: number | null
          last_lng: number | null
          last_seen_at: string | null
          location_recorded_at: string | null
          name: string | null
          phone: string | null
          plate_number: string | null
          rating_avg: number | null
          ratings_count: number | null
          status: Database["public"]["Enums"]["runner_availability"] | null
          suspended_at: string | null
          suspended_reason: string | null
          trips_count: number | null
          trips_today: number | null
          user_id: string | null
          vehicle_type: Database["public"]["Enums"]["vehicle_type"] | null
          verified_at: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_runner_kyc_answers: {
        Row: {
          answer_id: string | null
          answered_at: string | null
          file_path: string | null
          help: string | null
          is_active: boolean | null
          is_answered: boolean | null
          label: string | null
          options: Json | null
          required: boolean | null
          requirement_key: string | null
          runner_id: string | null
          sort_order: number | null
          type: string | null
          value: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_runner_kyc_queue: {
        Row: {
          answered_count: number | null
          answered_required_count: number | null
          is_verified: boolean | null
          joined_at: string | null
          person_id: string | null
          person_name: string | null
          person_phone: string | null
          required_count: number | null
          requirements_count: number | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_name: string | null
          status: Database["public"]["Enums"]["kyc_status"] | null
          subject: string | null
          subject_detail: string | null
          subject_id: string | null
          subject_name: string | null
          submitted_at: string | null
          updated_at: string | null
          vendor_status: Database["public"]["Enums"]["vendor_status"] | null
          waiting_hours: number | null
        }
        Relationships: []
      }
      admin_runner_money: {
        Row: {
          billing_raw_status: string | null
          billing_status: string | null
          cancel_at_period_end: boolean | null
          cap_kobo: number | null
          cash_eligible: boolean | null
          current_period_end: string | null
          current_period_start: string | null
          days_left: number | null
          debt_blocked_at: string | null
          debt_kobo: number | null
          default_mode: string | null
          delivered_trips: number | null
          earned_kobo: number | null
          effective_grade: Database["public"]["Enums"]["runner_grade"] | null
          exempt: boolean | null
          fee_pct: number | null
          fee_source: string | null
          first_online_at: string | null
          grace_days: number | null
          grace_ends_at: string | null
          grade: Database["public"]["Enums"]["runner_grade"] | null
          grade_override: Database["public"]["Enums"]["runner_grade"] | null
          grade_override_by: string | null
          grade_override_by_name: string | null
          grade_override_note: string | null
          grade_override_until: string | null
          in_grace: boolean | null
          lapsed: boolean | null
          mode: string | null
          name: string | null
          override_fee_pct: number | null
          override_max_kobo: number | null
          override_mode: string | null
          override_note: string | null
          override_plan_id: string | null
          override_set_at: string | null
          override_set_by: string | null
          override_set_by_name: string | null
          phone: string | null
          plan_code: string | null
          plan_commission_max_kobo: number | null
          plan_commission_pct: number | null
          plan_dispatch_boost: number | null
          plan_id: string | null
          plan_interval: string | null
          plan_name: string | null
          plan_payout_fee_kobo: number | null
          plan_payout_speed: string | null
          plan_price_kobo: number | null
          platform_commission_kobo: number | null
          platform_net_kobo: number | null
          platform_payout_fee_kobo: number | null
          platform_subscription_kobo: number | null
          rating_avg: number | null
          runner_fee_kobo: number | null
          runner_id: string | null
          score: number | null
          score_breakdown: Json | null
          score_computed_at: string | null
          subscription_id: string | null
          subscription_source: string | null
          suspended: boolean | null
          tips_kobo: number | null
          trips_count: number | null
          verified: boolean | null
          wallet_balance_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_grade_override_by_fkey"
            columns: ["grade_override_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_grade_override_by_fkey"
            columns: ["grade_override_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_grade_override_by_fkey"
            columns: ["grade_override_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_runner_trips: {
        Row: {
          customer_name: string | null
          delivered_at: string | null
          delivery_fee_kobo: number | null
          distance_meters: number | null
          earnings_kobo: number | null
          order_id: string | null
          picked_up_at: string | null
          placed_at: string | null
          rating: number | null
          rating_comment: string | null
          ref: string | null
          runner_id: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          tip_kobo: number | null
          type: Database["public"]["Enums"]["order_type"] | null
          vendor_name: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      admin_settings_history_view: {
        Row: {
          changed_at: string | null
          changed_by: string | null
          changed_by_name: string | null
          from_value: Json | null
          id: string | null
          key: string | null
          to_value: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settings_pending_view: {
        Row: {
          current_value: Json | null
          description: string | null
          id: string | null
          key: string | null
          note: string | null
          proposed_at: string | null
          proposed_by: string | null
          proposed_by_name: string | null
          proposed_value: Json | null
          requires_dual_approval: boolean | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          resolved_by_name: string | null
          status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_feature_flags"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_settings"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_settings_public"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_key_fkey"
            columns: ["key"]
            isOneToOne: false
            referencedRelation: "admin_settings_with_pending"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_pending_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settings_public: {
        Row: {
          key: string | null
          value: Json | null
        }
        Insert: {
          key?: string | null
          value?: Json | null
        }
        Update: {
          key?: string | null
          value?: Json | null
        }
        Relationships: []
      }
      admin_settings_with_pending: {
        Row: {
          description: string | null
          is_public: boolean | null
          key: string | null
          pending_at: string | null
          pending_by: string | null
          pending_by_name: string | null
          pending_current_value: Json | null
          pending_id: string | null
          pending_note: string | null
          pending_value: Json | null
          requires_dual_approval: boolean | null
          updated_at: string | null
          updated_by: string | null
          updated_by_name: string | null
          value: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["pending_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["pending_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_pending_proposed_by_fkey"
            columns: ["pending_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "admin_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settlement_recon: {
        Row: {
          accounted_kobo: number | null
          balanced: boolean | null
          components: Json | null
          debt_recorded_kobo: number | null
          delivered_at: string | null
          drift_kobo: number | null
          goods_budget_kobo: number | null
          order_id: string | null
          order_type: string | null
          platform_take_kobo: number | null
          ref: string | null
          runner_id: string | null
          runner_net_kobo: number | null
          tip_kobo: number | null
          total_kobo: number | null
          vendor_id: string | null
          vendor_net_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_subscription_plans: {
        Row: {
          audience: Database["public"]["Enums"]["plan_audience"] | null
          code: string | null
          commission_max_kobo: number | null
          commission_pct: number | null
          created_at: string | null
          description: string | null
          dispatch_boost: number | null
          features: string[] | null
          id: string | null
          interval: string | null
          is_active: boolean | null
          name: string | null
          override_assignments: number | null
          payout_fee_kobo: number | null
          payout_speed: string | null
          price_kobo: number | null
          revenue_30d_kobo: number | null
          sort_order: number | null
          subscribers_ever: number | null
          subscribers_live: number | null
          subscribers_past_due: number | null
          subscribers_trialing: number | null
          trial_days: number | null
          updated_at: string | null
        }
        Relationships: []
      }
      admin_top_runners_today: {
        Row: {
          display_name: string | null
          earnings_today_kobo: number | null
          phone: string | null
          rating_avg: number | null
          trips_count: number | null
          trips_today: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_users_roles: {
        Row: {
          auth_banned_until: string | null
          banned_at: string | null
          email: string | null
          is_banned: boolean | null
          joined_at: string | null
          language: Database["public"]["Enums"]["locale"] | null
          last_sign_in_at: string | null
          name: string | null
          phone: string | null
          roles: Database["public"]["Enums"]["app_role"][] | null
          user_id: string | null
        }
        Relationships: []
      }
      admin_vendor_audit_log: {
        Row: {
          action: string | null
          actor_id: string | null
          actor_name: string | null
          actor_phone: string | null
          actor_role: string | null
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string | null
          ip: string | null
          meta: Json | null
          user_agent: string | null
          vendor_id: string | null
          vendor_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "vendor_audit_log_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_vendor_billing: {
        Row: {
          cancel_at_period_end: boolean | null
          current_period_end: string | null
          current_period_start: string | null
          days_left: number | null
          default_mode: string | null
          exempt: boolean | null
          feature_overrides: Json | null
          feature_overrides_count: number | null
          fee_pct: number | null
          fee_source: string | null
          grace_days: number | null
          grace_ends_at: string | null
          in_grace: boolean | null
          is_verified: boolean | null
          kyc_status: Database["public"]["Enums"]["kyc_status"] | null
          lapsed: boolean | null
          last_paid_at: string | null
          mode: string | null
          override_fee_pct: number | null
          override_mode: string | null
          override_note: string | null
          override_plan_id: string | null
          override_set_at: string | null
          override_set_by: string | null
          override_set_by_name: string | null
          owner_id: string | null
          owner_name: string | null
          owner_phone: string | null
          paid_kobo_total: number | null
          payments_count: number | null
          plan_code: string | null
          plan_features: string[] | null
          plan_id: string | null
          plan_interval: string | null
          plan_name: string | null
          plan_price_kobo: number | null
          raw_status: string | null
          status: string | null
          subscription_id: string | null
          subscription_source: string | null
          vendor_commission_pct: number | null
          vendor_id: string | null
          vendor_name: string | null
          vendor_status: Database["public"]["Enums"]["vendor_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_vendors: {
        Row: {
          category: Database["public"]["Enums"]["vendor_category"] | null
          closes_at: string | null
          commission_pct: number | null
          created_at: string | null
          effective_commission_pct: number | null
          id: string | null
          is_featured: boolean | null
          is_verified: boolean | null
          items_count: number | null
          lat: number | null
          lng: number | null
          logo_url: string | null
          market_id: string | null
          market_name: string | null
          min_order_kobo: number | null
          name: string | null
          opens_at: string | null
          orders_30d: number | null
          orders_7d: number | null
          owner_id: string | null
          owner_name: string | null
          owner_phone: string | null
          phone: string | null
          rating_avg: number | null
          ratings_count: number | null
          revenue_30d_kobo: number | null
          revenue_7d_kobo: number | null
          slug: string | null
          status: Database["public"]["Enums"]["vendor_status"] | null
          suspended_reason: string | null
          tagline: string | null
          updated_at: string | null
          verified_at: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_village_heatmap: {
        Row: {
          name: string | null
          orders_today: number | null
          revenue_today_kobo: number | null
          village_id: string | null
        }
        Relationships: []
      }
      admin_wallet_ledger: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          amount_kobo: number | null
          balance_after: number | null
          created_at: string | null
          direction: string | null
          id: string | null
          idempotency_key: string | null
          mismatch: boolean | null
          note: string | null
          order_ref: string | null
          related_intent_id: string | null
          related_order_id: string | null
          related_payout_id: string | null
          related_referral_id: string | null
          running_kobo: number | null
          signed_kobo: number | null
          status: Database["public"]["Enums"]["tx_status"] | null
          type: Database["public"]["Enums"]["tx_type"] | null
          wallet_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_referral_id_fkey"
            columns: ["related_referral_id"]
            isOneToOne: false
            referencedRelation: "admin_referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_referral_id_fkey"
            columns: ["related_referral_id"]
            isOneToOne: false
            referencedRelation: "referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["related_intent_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["payment_intent_id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["related_intent_id"]
            isOneToOne: false
            referencedRelation: "admin_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_intent_fkey"
            columns: ["related_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "admin_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "runner_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["related_payout_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_wallet_recon: {
        Row: {
          balance_kobo: number | null
          computed_kobo: number | null
          currency: Database["public"]["Enums"]["currency"] | null
          drift_kobo: number | null
          has_drift: boolean | null
          last_checked_at: string | null
          last_checked_drift_kobo: number | null
          last_tx_at: string | null
          role: string | null
          tx_count: number | null
          updated_at: string | null
          user_id: string | null
          user_name: string | null
          user_phone: string | null
          wallet_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_wallet_recon_summary: {
        Row: {
          last_run_at: string | null
          last_run_by_name: string | null
          last_run_wallets_checked: number | null
          last_run_wallets_with_drift: number | null
          total_abs_drift_kobo: number | null
          wallets_total: number | null
          wallets_with_drift: number | null
        }
        Relationships: []
      }
      customer_catalogue_items: {
        Row: {
          can_order: boolean | null
          description: string | null
          display_order: number | null
          id: string | null
          image_path: string | null
          image_url: string | null
          is_available: boolean | null
          is_new: boolean | null
          is_out_of_stock: boolean | null
          is_popular: boolean | null
          is_spicy: boolean | null
          kind: string | null
          name: string | null
          price_kobo: number | null
          section: string | null
          stock_qty: number | null
          unit: Database["public"]["Enums"]["inventory_unit"] | null
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
          vendor_id: string | null
          vendor_is_open: boolean | null
          vendor_name: string | null
          vendor_slug: string | null
        }
        Relationships: []
      }
      customer_notifications: {
        Row: {
          body: string | null
          created_at: string | null
          id: string | null
          is_unread: boolean | null
          kind: string | null
          order_id: string | null
          order_ref: string | null
          payload: Json | null
          read_at: string | null
          sender_kind: string | null
          sender_logo_path: string | null
          sender_name: string | null
          template_key: string | null
          title: string | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_order_detail: {
        Row: {
          accepted_at: string | null
          can_rate: boolean | null
          can_tip: boolean | null
          cancel_reason: string | null
          cancelled_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          delivered_at: string | null
          delivery_fee_kobo: number | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_address_line1: string | null
          dropoff_address_line2: string | null
          dropoff_label: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          errand_budget_kobo: number | null
          errand_description: string | null
          errand_photo_urls: string[] | null
          errand_reimbursement_kobo: number | null
          eta_minutes: number | null
          events: Json | null
          id: string | null
          is_active: boolean | null
          items: Json | null
          items_count: number | null
          items_summary: string | null
          last_event_at: string | null
          last_event_type:
            | Database["public"]["Enums"]["order_event_type"]
            | null
          my_runner_stars: number | null
          notes_for_runner: string | null
          notes_for_vendor: string | null
          paid_with: string | null
          payment_status:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          picked_up_at: string | null
          pickup_code: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          placed_at: string | null
          rated_at: string | null
          rating_comment: string | null
          rating_stars: number | null
          rating_tags: string[] | null
          ready_at: string | null
          ref: string | null
          refunded_kobo: number | null
          runner_id: string | null
          runner_name: string | null
          runner_phone: string | null
          runner_plate: string | null
          runner_rating: number | null
          runner_trips: number | null
          runner_vehicle: Database["public"]["Enums"]["vehicle_type"] | null
          service_fee_kobo: number | null
          stage: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          subtotal_kobo: number | null
          tip_kobo: number | null
          tip_paid_kobo: number | null
          tipped_at: string | null
          total_kobo: number | null
          type: Database["public"]["Enums"]["order_type"] | null
          units_count: number | null
          updated_at: string | null
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
          vendor_id: string | null
          vendor_logo_url: string | null
          vendor_name: string | null
          vendor_slug: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_orders: {
        Row: {
          accepted_at: string | null
          can_rate: boolean | null
          can_tip: boolean | null
          cancel_reason: string | null
          cancelled_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          delivered_at: string | null
          delivery_fee_kobo: number | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_label: string | null
          eta_minutes: number | null
          id: string | null
          is_active: boolean | null
          items_count: number | null
          items_summary: string | null
          last_event_at: string | null
          last_event_type:
            | Database["public"]["Enums"]["order_event_type"]
            | null
          my_runner_stars: number | null
          picked_up_at: string | null
          placed_at: string | null
          ready_at: string | null
          ref: string | null
          refunded_kobo: number | null
          runner_id: string | null
          service_fee_kobo: number | null
          stage: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          subtotal_kobo: number | null
          tip_kobo: number | null
          total_kobo: number | null
          type: Database["public"]["Enums"]["order_type"] | null
          units_count: number | null
          updated_at: string | null
          vendor_category: Database["public"]["Enums"]["vendor_category"] | null
          vendor_id: string | null
          vendor_logo_url: string | null
          vendor_name: string | null
          vendor_slug: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_vendors: {
        Row: {
          category: Database["public"]["Enums"]["vendor_category"] | null
          closes_at: string | null
          cover_url: string | null
          created_at: string | null
          display_name: string | null
          distance_meters: number | null
          id: string | null
          is_featured: boolean | null
          is_open: boolean | null
          is_verified: boolean | null
          items_count: number | null
          lat: number | null
          lng: number | null
          logo_path: string | null
          logo_url: string | null
          market_id: string | null
          market_name: string | null
          min_order_kobo: number | null
          name: string | null
          opens_at: string | null
          rating_avg: number | null
          ratings_count: number | null
          slug: string | null
          status: Database["public"]["Enums"]["vendor_status"] | null
          tagline: string | null
          tags: string[] | null
          updated_at: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_active_delivery: {
        Row: {
          accepted_at: string | null
          commission_cap_kobo: number | null
          commission_capped: boolean | null
          commission_kobo: number | null
          commission_plan_code: string | null
          commission_rate_pct: number | null
          commission_source: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          delivery_fee_kobo: number | null
          delivery_photo_required: boolean | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_label: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          earnings_kobo: number | null
          elapsed_seconds: number | null
          errand_budget_kobo: number | null
          errand_description: string | null
          errand_receipt_path: string | null
          errand_spent_kobo: number | null
          eta_minutes: number | null
          items_count: number | null
          items_summary: string | null
          net_fee_kobo: number | null
          notes_for_runner: string | null
          order_id: string | null
          order_type: Database["public"]["Enums"]["order_type"] | null
          payout_kobo: number | null
          picked_up_at: string | null
          pickup_address: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          pickup_name: string | null
          placed_at: string | null
          ready_at: string | null
          ref: string | null
          requires_otp: boolean | null
          runner_fee_kobo: number | null
          runner_id: string | null
          show_commission: boolean | null
          status: Database["public"]["Enums"]["order_status"] | null
          step: string | null
          tip_kobo: number | null
          total_kobo: number | null
          units_count: number | null
          vendor_id: string | null
          vendor_name: string | null
          vendor_phone: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_billing_state: {
        Row: {
          cancel_at_period_end: boolean | null
          cap_kobo: number | null
          current_period_end: string | null
          current_period_start: string | null
          days_left: number | null
          default_mode: string | null
          exempt: boolean | null
          fee_pct: number | null
          fee_source: string | null
          grace_days: number | null
          grace_ends_at: string | null
          in_grace: boolean | null
          lapsed: boolean | null
          mode: string | null
          override_fee_pct: number | null
          override_max_kobo: number | null
          override_mode: string | null
          override_note: string | null
          override_plan_id: string | null
          override_set_at: string | null
          override_set_by: string | null
          plan_code: string | null
          plan_commission_max_kobo: number | null
          plan_commission_pct: number | null
          plan_dispatch_boost: number | null
          plan_features: string[] | null
          plan_id: string | null
          plan_interval: string | null
          plan_name: string | null
          plan_payout_fee_kobo: number | null
          plan_payout_speed: string | null
          plan_price_kobo: number | null
          rate_from_plan: boolean | null
          raw_status: string | null
          runner_id: string | null
          status: string | null
          subscription_id: string | null
          subscription_source: string | null
        }
        Relationships: []
      }
      runner_debt_entries: {
        Row: {
          balance_after: number | null
          created_at: string | null
          id: string | null
          label: string | null
          note: string | null
          order_id: string | null
          order_ref: string | null
          reason: Database["public"]["Enums"]["debt_reason"] | null
          runner_id: string | null
          signed_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_debt_ledger_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_debt_summary: {
        Row: {
          applied_kobo: number | null
          auto_apply_earnings: boolean | null
          can_repay: boolean | null
          cash_eligible: boolean | null
          cash_enabled: boolean | null
          cash_orders_count: number | null
          debt_blocked_at: string | null
          debt_kobo: number | null
          headline: string | null
          incurred_kobo: number | null
          last_activity_at: string | null
          max_debt_kobo: number | null
          max_repayable_kobo: number | null
          over_ceiling: boolean | null
          repaid_kobo: number | null
          repay_blocked_reason: string | null
          runner_id: string | null
          wallet_balance_kobo: number | null
          written_off_kobo: number | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_kyc_progress: {
        Row: {
          answered_at: string | null
          file_path: string | null
          help: string | null
          is_answered: boolean | null
          key: string | null
          kyc_status: Database["public"]["Enums"]["kyc_status"] | null
          label: string | null
          options: Json | null
          required: boolean | null
          review_note: string | null
          reviewed_at: string | null
          runner_id: string | null
          sort_order: number | null
          submitted_at: string | null
          type: string | null
          value: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_notifications: {
        Row: {
          body: string | null
          created_at: string | null
          id: string | null
          is_unread: boolean | null
          kind: string | null
          order_id: string | null
          order_ref: string | null
          payload: Json | null
          read_at: string | null
          sender_kind: string | null
          sender_logo_path: string | null
          sender_name: string | null
          template_key: string | null
          title: string | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_payouts: {
        Row: {
          account_last4: string | null
          account_name: string | null
          amount_kobo: number | null
          bank_account_id: string | null
          bank_name: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          external_ref: string | null
          failure_reason: string | null
          fee_kobo: number | null
          id: string | null
          is_cancellable: boolean | null
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          processed_at: string | null
          provider: Database["public"]["Enums"]["payment_provider"] | null
          requested_at: string | null
          runner_id: string | null
          speed: string | null
          status: Database["public"]["Enums"]["payout_status"] | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payouts_runner_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "runner_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_pending_offers: {
        Row: {
          attempt_number: number | null
          commission_cap_kobo: number | null
          commission_capped: boolean | null
          commission_kobo: number | null
          commission_plan_code: string | null
          commission_rate_pct: number | null
          commission_source: string | null
          delivery_fee_kobo: number | null
          dropoff_address: string | null
          dropoff_label: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          earnings_kobo: number | null
          expires_at: string | null
          id: string | null
          items_count: number | null
          items_summary: string | null
          net_fee_kobo: number | null
          notes_for_runner: string | null
          offer_distance_meters: number | null
          offered_at: string | null
          order_id: string | null
          order_ref: string | null
          order_status: Database["public"]["Enums"]["order_status"] | null
          order_type: Database["public"]["Enums"]["order_type"] | null
          payout_kobo: number | null
          pickup_address: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          pickup_name: string | null
          placed_at: string | null
          radius_km: number | null
          ready_at: string | null
          runner_fee_kobo: number | null
          runner_id: string | null
          seconds_left: number | null
          show_commission: boolean | null
          status: Database["public"]["Enums"]["offer_status"] | null
          tip_kobo: number | null
          trip_distance_meters: number | null
          units_count: number | null
          vendor_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "runner_offers_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_subscription_history: {
        Row: {
          amount_kobo: number | null
          created_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          id: string | null
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          plan_code: string | null
          plan_id: string | null
          plan_name: string | null
          provider: string | null
          provider_ref: string | null
          runner_id: string | null
          runner_subscription_id: string | null
          status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "subscription_payments_runner_subscription_id_fkey"
            columns: ["runner_subscription_id"]
            isOneToOne: false
            referencedRelation: "runner_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_today: {
        Row: {
          active_order_id: string | null
          active_order_ref: string | null
          active_order_status:
            | Database["public"]["Enums"]["order_status"]
            | null
          balance_kobo: number | null
          commission_this_week_kobo: number | null
          commission_today_kobo: number | null
          debt_kobo: number | null
          earnings_this_week_kobo: number | null
          earnings_today_kobo: number | null
          effective_grade: Database["public"]["Enums"]["runner_grade"] | null
          fees_today_kobo: number | null
          grade: Database["public"]["Enums"]["runner_grade"] | null
          is_on_delivery: boolean | null
          is_online: boolean | null
          is_suspended: boolean | null
          is_verified: boolean | null
          joined_at: string | null
          last_lat: number | null
          last_lng: number | null
          last_seen_at: string | null
          location_recorded_at: string | null
          market_day: string | null
          name: string | null
          next_offer_expires_at: string | null
          next_offer_id: string | null
          online_seconds: number | null
          online_since: string | null
          paid_this_week_kobo: number | null
          paid_today_kobo: number | null
          pending_offers_count: number | null
          phone: string | null
          plate_number: string | null
          preferences: Json | null
          rating_avg: number | null
          ratings_count: number | null
          runner_id: string | null
          score: number | null
          status: Database["public"]["Enums"]["runner_availability"] | null
          suspended_at: string | null
          suspended_reason: string | null
          tips_today_kobo: number | null
          trips_count: number | null
          trips_this_week: number | null
          trips_today: number | null
          vehicle_type: Database["public"]["Enums"]["vehicle_type"] | null
          verified_at: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "profiles_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_trips: {
        Row: {
          accepted_at: string | null
          cancelled_at: string | null
          commission_kobo: number | null
          customer_name: string | null
          delivered_at: string | null
          delivered_on: string | null
          delivery_photo_path: string | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_label: string | null
          earnings_kobo: number | null
          fee_kobo: number | null
          happened_at: string | null
          has_proof_photo: boolean | null
          items_count: number | null
          items_summary: string | null
          order_id: string | null
          order_total_kobo: number | null
          order_type: Database["public"]["Enums"]["order_type"] | null
          outcome: string | null
          payout_kobo: number | null
          picked_up_at: string | null
          pickup_address: string | null
          pickup_name: string | null
          placed_at: string | null
          rating: number | null
          rating_comment: string | null
          rating_tags: string[] | null
          ref: string | null
          ride_seconds: number | null
          runner_fee_kobo: number | null
          runner_id: string | null
          show_commission: boolean | null
          status: Database["public"]["Enums"]["order_status"] | null
          tip_kobo: number | null
          units_count: number | null
          vendor_id: string | null
          vendor_name: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
        ]
      }
      runner_wallet_ledger: {
        Row: {
          amount_kobo: number | null
          balance_after: number | null
          created_at: string | null
          direction: string | null
          id: string | null
          label: string | null
          note: string | null
          order_id: string | null
          order_ref: string | null
          payout_id: string | null
          payout_status: Database["public"]["Enums"]["payout_status"] | null
          runner_id: string | null
          signed_kobo: number | null
          status: Database["public"]["Enums"]["tx_status"] | null
          type: Database["public"]["Enums"]["tx_type"] | null
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "admin_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "runner_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      runner_wallet_summary: {
        Row: {
          available_kobo: number | null
          balance_kobo: number | null
          bank_accounts_count: number | null
          can_request_payout: boolean | null
          debt_kobo: number | null
          default_bank_account: Json | null
          earnings_all_time_kobo: number | null
          earnings_prev_week_kobo: number | null
          earnings_this_month_kobo: number | null
          earnings_this_week_kobo: number | null
          earnings_today_kobo: number | null
          errand_reimbursed_all_time_kobo: number | null
          fees_all_time_kobo: number | null
          last_earning_at: string | null
          last_payout: Json | null
          min_payout_kobo: number | null
          paid_out_all_time_kobo: number | null
          payout_blocked_reason: string | null
          payouts_paid_count: number | null
          pending_payouts_count: number | null
          pending_payouts_kobo: number | null
          runner_id: string | null
          tips_all_time_kobo: number | null
          verified_bank_accounts_count: number | null
          wallet_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: true
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: true
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["runner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runners_user_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_billing_state: {
        Row: {
          cancel_at_period_end: boolean | null
          current_period_end: string | null
          current_period_start: string | null
          days_left: number | null
          default_mode: string | null
          exempt: boolean | null
          fee_pct: number | null
          fee_source: string | null
          grace_days: number | null
          grace_ends_at: string | null
          in_grace: boolean | null
          lapsed: boolean | null
          mode: string | null
          override_fee_pct: number | null
          override_mode: string | null
          override_note: string | null
          override_plan_id: string | null
          override_set_at: string | null
          override_set_by: string | null
          plan_code: string | null
          plan_commission_pct: number | null
          plan_features: string[] | null
          plan_id: string | null
          plan_interval: string | null
          plan_name: string | null
          plan_price_kobo: number | null
          raw_status: string | null
          status: string | null
          subscription_id: string | null
          subscription_required: boolean | null
          subscription_source: string | null
          vendor_id: string | null
        }
        Relationships: []
      }
      vendor_dashboard_today: {
        Row: {
          accepted_count: number | null
          active_count: number | null
          avg_accept_seconds_7d: number | null
          cancelled_today: number | null
          delivered_today: number | null
          delivering_count: number | null
          display_name: string | null
          disputed_count: number | null
          is_open: boolean | null
          last_attendance: Json | null
          logo_path: string | null
          logo_url: string | null
          low_stock_count: number | null
          market_date: string | null
          market_day: string | null
          oldest_pending_at: string | null
          opened_today_at: string | null
          orders_7d: number | null
          orders_today: number | null
          orders_yesterday: number | null
          out_of_stock_count: number | null
          pending_count: number | null
          preparing_count: number | null
          rating_avg: number | null
          rating_count: number | null
          ready_count: number | null
          revenue_7d_kobo: number | null
          revenue_today_kobo: number | null
          revenue_yesterday_kobo: number | null
          sales_today_kobo: number | null
          status: Database["public"]["Enums"]["vendor_status"] | null
          unavailable_menu_count: number | null
          unread_notifications: number | null
          vendor_id: string | null
          vendor_name: string | null
          wallet_balance_kobo: number | null
        }
        Relationships: []
      }
      vendor_inventory_events: {
        Row: {
          actor_id: string | null
          by_owner: boolean | null
          created_at: string | null
          id: string | null
          item_id: string | null
          item_name: string | null
          note: string | null
          order_id: string | null
          order_ref: string | null
          qty_after: number | null
          qty_delta: number | null
          type: Database["public"]["Enums"]["inventory_event_type"] | null
          unit: Database["public"]["Enums"]["inventory_unit"] | null
          vendor_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "inventory_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_events_related_order_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "inventory_items_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_kyc_progress: {
        Row: {
          answered_at: string | null
          file_path: string | null
          help: string | null
          is_answered: boolean | null
          key: string | null
          kyc_status: Database["public"]["Enums"]["kyc_status"] | null
          label: string | null
          options: Json | null
          required: boolean | null
          review_note: string | null
          reviewed_at: string | null
          sort_order: number | null
          submitted_at: string | null
          type: string | null
          value: Json | null
          vendor_id: string | null
        }
        Relationships: []
      }
      vendor_menu: {
        Row: {
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string | null
          image_path: string | null
          image_url: string | null
          is_available: boolean | null
          is_low_stock: boolean | null
          is_new: boolean | null
          is_out_of_stock: boolean | null
          is_popular: boolean | null
          is_spicy: boolean | null
          kind: string | null
          last_ordered_at: string | null
          low_stock_threshold: number | null
          name: string | null
          name_ig: string | null
          orders_30d: number | null
          price_kobo: number | null
          section: string | null
          stock_qty: number | null
          unit: Database["public"]["Enums"]["inventory_unit"] | null
          units_30d: number | null
          updated_at: string | null
          vendor_id: string | null
        }
        Relationships: []
      }
      vendor_notifications: {
        Row: {
          body: string | null
          created_at: string | null
          id: string | null
          is_unread: boolean | null
          kind: string | null
          order_id: string | null
          order_ref: string | null
          payload: Json | null
          read_at: string | null
          sender_kind: string | null
          sender_logo_path: string | null
          sender_name: string | null
          template_key: string | null
          title: string | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "notification_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_order_detail: {
        Row: {
          accept_deadline_at: string | null
          accept_seconds_left: number | null
          accepted_at: string | null
          age_seconds: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          customer_id: string | null
          customer_name: string | null
          customer_orders_count: number | null
          customer_phone: string | null
          delivered_at: string | null
          delivery_fee_kobo: number | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_address_line1: string | null
          dropoff_address_line2: string | null
          dropoff_label: string | null
          dropoff_lat: number | null
          dropoff_lng: number | null
          eta_minutes: number | null
          events: Json | null
          has_issue: boolean | null
          id: string | null
          is_active: boolean | null
          issue: string | null
          items: Json | null
          items_count: number | null
          items_summary: string | null
          last_event_at: string | null
          last_event_type:
            | Database["public"]["Enums"]["order_event_type"]
            | null
          notes_for_runner: string | null
          notes_for_vendor: string | null
          paid_with: string | null
          payment_status:
            | Database["public"]["Enums"]["payment_intent_status"]
            | null
          picked_up_at: string | null
          pickup_code: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          placed_at: string | null
          rating_comment: string | null
          rating_stars: number | null
          rating_tags: string[] | null
          ready_at: string | null
          ref: string | null
          refunded_kobo: number | null
          runner_id: string | null
          runner_name: string | null
          runner_phone: string | null
          runner_plate: string | null
          runner_vehicle: Database["public"]["Enums"]["vehicle_type"] | null
          service_fee_kobo: number | null
          stage: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          subtotal_kobo: number | null
          tip_kobo: number | null
          total_kobo: number | null
          type: Database["public"]["Enums"]["order_type"] | null
          units_count: number | null
          updated_at: string | null
          vendor_id: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_orders_queue: {
        Row: {
          accept_deadline_at: string | null
          accept_seconds_left: number | null
          accepted_at: string | null
          age_seconds: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          customer_id: string | null
          customer_name: string | null
          customer_orders_count: number | null
          customer_phone: string | null
          delivered_at: string | null
          delivery_fee_kobo: number | null
          distance_meters: number | null
          dropoff_address: string | null
          dropoff_label: string | null
          eta_minutes: number | null
          has_issue: boolean | null
          id: string | null
          is_active: boolean | null
          issue: string | null
          items_count: number | null
          items_summary: string | null
          last_event_at: string | null
          last_event_type:
            | Database["public"]["Enums"]["order_event_type"]
            | null
          notes_for_vendor: string | null
          picked_up_at: string | null
          pickup_code: string | null
          placed_at: string | null
          ready_at: string | null
          ref: string | null
          refunded_kobo: number | null
          runner_id: string | null
          runner_name: string | null
          runner_phone: string | null
          runner_plate: string | null
          runner_vehicle: Database["public"]["Enums"]["vehicle_type"] | null
          service_fee_kobo: number | null
          stage: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          subtotal_kobo: number | null
          tip_kobo: number | null
          total_kobo: number | null
          type: Database["public"]["Enums"]["order_type"] | null
          units_count: number | null
          updated_at: string | null
          vendor_id: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "orders_delivery_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_runner"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_debt"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_kyc_answers"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_money"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "admin_top_runners_today"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_debt_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_kyc_progress"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["runner_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runner_wallet_summary"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "orders_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "runners"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_payouts: {
        Row: {
          account_last4: string | null
          account_name: string | null
          amount_kobo: number | null
          bank_account_id: string | null
          bank_name: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          external_ref: string | null
          failure_reason: string | null
          id: string | null
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          processed_at: string | null
          provider: Database["public"]["Enums"]["payment_provider"] | null
          requested_at: string | null
          status: Database["public"]["Enums"]["payout_status"] | null
          updated_at: string | null
          user_id: string | null
          vendor_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payouts_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "vendor_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "payouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_ratings: {
        Row: {
          comment: string | null
          created_at: string | null
          customer_id: string | null
          customer_name: string | null
          id: string | null
          items_summary: string | null
          order_id: string | null
          order_placed_at: string | null
          order_ref: string | null
          stars: number | null
          tags: string[] | null
          vendor_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "ratings_rated_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rater_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ratings_rater_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "ratings_rater_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_ratings_summary: {
        Row: {
          avg_30d: number | null
          avg_prev_30d: number | null
          count_30d: number | null
          last_rated_at: string | null
          rating_avg: number | null
          ratings_count: number | null
          stars_1: number | null
          stars_2: number | null
          stars_3: number | null
          stars_4: number | null
          stars_5: number | null
          tag_counts: Json | null
          vendor_id: string | null
        }
        Relationships: []
      }
      vendor_revenue_last_7_days: {
        Row: {
          day: string | null
          delivered: number | null
          market_day: string | null
          orders: number | null
          revenue_kobo: number | null
          vendor_id: string | null
        }
        Relationships: []
      }
      vendor_store: {
        Row: {
          category: Database["public"]["Enums"]["vendor_category"] | null
          closes_at: string | null
          cover_url: string | null
          created_at: string | null
          display_name: string | null
          id: string | null
          is_featured: boolean | null
          is_open: boolean | null
          is_verified: boolean | null
          lat: number | null
          lng: number | null
          logo_path: string | null
          logo_url: string | null
          market_id: string | null
          market_name: string | null
          min_order_kobo: number | null
          name: string | null
          opens_at: string | null
          owner_id: string | null
          owner_name: string | null
          owner_phone: string | null
          phone: string | null
          preferences: Json | null
          rating_avg: number | null
          ratings_count: number | null
          slug: string | null
          status: Database["public"]["Enums"]["vendor_status"] | null
          suspended_reason: string | null
          tagline: string | null
          updated_at: string | null
          verified_at: string | null
          village_id: string | null
          village_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_market_id_fkey"
            columns: ["market_id"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "admin_village_heatmap"
            referencedColumns: ["village_id"]
          },
          {
            foreignKeyName: "vendors_village_id_fkey"
            columns: ["village_id"]
            isOneToOne: false
            referencedRelation: "villages"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_subscription_history: {
        Row: {
          amount_kobo: number | null
          created_at: string | null
          currency: Database["public"]["Enums"]["currency"] | null
          id: string | null
          paid_at: string | null
          period_end: string | null
          period_start: string | null
          plan_code: string | null
          plan_id: string | null
          plan_name: string | null
          provider: string | null
          provider_ref: string | null
          status: string | null
          subscription_id: string | null
          vendor_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "admin_subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "vendor_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_answers"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_kyc_queue"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_platform_earnings_by_vendor"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendor_billing"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "admin_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "customer_vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_dashboard_today"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_kyc_progress"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_ratings_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_revenue_last_7_days"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_store"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_ledger"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendor_wallet_summary"
            referencedColumns: ["vendor_id"]
          },
          {
            foreignKeyName: "subscription_payments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_wallet_ledger: {
        Row: {
          amount_kobo: number | null
          balance_after: number | null
          created_at: string | null
          direction: string | null
          id: string | null
          label: string | null
          note: string | null
          order_id: string | null
          order_ref: string | null
          payout_id: string | null
          payout_status: Database["public"]["Enums"]["payout_status"] | null
          signed_kobo: number | null
          status: Database["public"]["Enums"]["tx_status"] | null
          type: Database["public"]["Enums"]["tx_type"] | null
          vendor_id: string | null
          wallet_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_activity"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_recent_transactions"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_directory"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_fleet"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "admin_settlement_recon"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_active_delivery"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_today"
            referencedColumns: ["active_order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "runner_trips"
            referencedColumns: ["order_id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_order_detail"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_related_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "vendor_orders_queue"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_wallet_recon"
            referencedColumns: ["wallet_id"]
          },
          {
            foreignKeyName: "wallet_transactions_wallet_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "wallets"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "admin_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "runner_payouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallet_tx_payout_fkey"
            columns: ["payout_id"]
            isOneToOne: false
            referencedRelation: "vendor_payouts"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_wallet_summary: {
        Row: {
          balance_kobo: number | null
          bank_accounts_count: number | null
          can_request_payout: boolean | null
          default_bank_account: Json | null
          earnings_all_time_kobo: number | null
          earnings_prev_week_kobo: number | null
          earnings_this_month_kobo: number | null
          earnings_this_week_kobo: number | null
          earnings_today_kobo: number | null
          last_earning_at: string | null
          last_payout: Json | null
          min_payout_kobo: number | null
          paid_out_all_time_kobo: number | null
          payouts_paid_count: number | null
          pending_payouts_count: number | null
          pending_payouts_kobo: number | null
          tips_all_time_kobo: number | null
          vendor_id: string | null
          wallet_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "admin_users_roles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "vendors_owner_id_fkey"
            columns: ["wallet_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      address__lock: { Args: { _customer_id: string }; Returns: undefined }
      address__point: { Args: { _lat: number; _lng: number }; Returns: unknown }
      address__row: { Args: { _id: string }; Returns: Json }
      address__service_radius_m: { Args: never; Returns: number }
      address__text: { Args: { _max: number; _raw: string }; Returns: string }
      address__village: { Args: { _point: unknown }; Returns: string }
      admin__audit: {
        Args: {
          _action: string
          _after: Json
          _before: Json
          _entity_id: string
          _entity_type: string
        }
        Returns: string
      }
      admin__read_only_setting: { Args: { _key: string }; Returns: boolean }
      admin__refund_to_wallet: {
        Args: {
          _amount_kobo: number
          _extra?: Json
          _order_id: string
          _reason: string
        }
        Returns: Json
      }
      admin__runner_billing_state: {
        Args: { _runner_id: string }
        Returns: Json
      }
      admin__secret_shaped_key: { Args: { _key: string }; Returns: boolean }
      admin__setting_num: {
        Args: { _default: number; _key: string }
        Returns: number
      }
      admin__settlement_components: {
        Args: { _order_id: string }
        Returns: Json
      }
      admin__slugify: { Args: { _text: string }; Returns: string }
      admin_add_order_note: {
        Args: { _note: string; _order_id: string }
        Returns: Json
      }
      admin_adjust_wallet: {
        Args: { _amount_kobo: number; _reason: string; _user_id: string }
        Returns: Json
      }
      admin_approve_payout: { Args: { _payout_id: string }; Returns: Json }
      admin_approve_payouts: { Args: { _payout_ids: string[] }; Returns: Json }
      admin_approve_setting: { Args: { _pending_id: string }; Returns: Json }
      admin_auth_users: {
        Args: never
        Returns: {
          auth_created_at: string
          banned_until: string
          email: string
          last_sign_in_at: string
          user_id: string
        }[]
      }
      admin_billing_features: { Args: { _audience?: string }; Returns: Json }
      admin_bulk_set_menu_availability: {
        Args: { _available: boolean; _items: Json }
        Returns: number
      }
      admin_cancel_order: {
        Args: { _order_id: string; _reason: string; _refund_pct?: number }
        Returns: Json
      }
      admin_cancel_preview: {
        Args: { _order_id: string; _refund_pct?: number }
        Returns: Json
      }
      admin_clear_referral_flags: {
        Args: { _id: string; _note: string }
        Returns: Json
      }
      admin_clear_runner_grade_override: {
        Args: { _note?: string; _runner_id: string }
        Returns: Json
      }
      admin_create_vendor: { Args: { _payload: Json }; Returns: Json }
      admin_delete_announcement: { Args: { _id: string }; Returns: undefined }
      admin_delete_category: { Args: { _id: string }; Returns: undefined }
      admin_delete_kyc_requirement: {
        Args: { _key: string }
        Returns: undefined
      }
      admin_delete_menu_item: {
        Args: { _id: string; _kind: string }
        Returns: undefined
      }
      admin_dispatch_boost_ceiling: { Args: never; Returns: number }
      admin_dispute_preview: {
        Args: { _order_id: string; _refund_kobo?: number }
        Returns: Json
      }
      admin_extend_runner_subscription: {
        Args: { _days: number; _note?: string; _runner_id: string }
        Returns: Json
      }
      admin_extend_subscription: {
        Args: { _days: number; _note?: string; _vendor_id: string }
        Returns: Json
      }
      admin_feature_vendor: {
        Args: { _featured: boolean; _vendor_id: string }
        Returns: Json
      }
      admin_flag_referral: {
        Args: { _flag: string; _id: string; _note: string }
        Returns: Json
      }
      admin_force_runner_offline: { Args: { _user_id: string }; Returns: Json }
      admin_grant_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      admin_issue_refund: {
        Args: { _amount_kobo: number; _order_id: string; _reason: string }
        Returns: Json
      }
      admin_mark_disputed: {
        Args: { _order_id: string; _reason: string }
        Returns: Json
      }
      admin_mark_payout: {
        Args: {
          _external_ref?: string
          _note?: string
          _payout_id: string
          _status: Database["public"]["Enums"]["payout_status"]
        }
        Returns: Json
      }
      admin_order_money_trail: { Args: { _order_id: string }; Returns: Json }
      admin_order_price_check: { Args: { _order_id: string }; Returns: Json }
      admin_order_settlement_check: {
        Args: { _order_id: string }
        Returns: Json
      }
      admin_platform_ledger_backfill: { Args: never; Returns: Json }
      admin_platform_subscription_backfill: { Args: never; Returns: Json }
      admin_reassign_runner: {
        Args: { _order_id: string; _runner_id: string }
        Returns: Json
      }
      admin_recompute_runner_score: {
        Args: { _runner_id: string }
        Returns: Json
      }
      admin_reconcile_wallet: { Args: { _wallet_id: string }; Returns: Json }
      admin_redispatch_order: { Args: { _order_id: string }; Returns: Json }
      admin_refund_to_source: {
        Args: { _amount_kobo: number; _order_id: string; _reason: string }
        Returns: Json
      }
      admin_reject_setting: {
        Args: { _note: string; _pending_id: string }
        Returns: Json
      }
      admin_reorder_categories: { Args: { _ids: string[] }; Returns: undefined }
      admin_resend_notification: { Args: { _id: string }; Returns: Json }
      admin_resolve_dispute: {
        Args: {
          _order_id: string
          _outcome: string
          _refund_kobo?: number
          _resolution: string
        }
        Returns: Json
      }
      admin_review_kyc: {
        Args: {
          _decision: string
          _keep_hidden?: boolean
          _note?: string
          _vendor_id: string
        }
        Returns: Json
      }
      admin_review_runner_kyc: {
        Args: { _decision: string; _note?: string; _runner_id: string }
        Returns: Json
      }
      admin_revoke_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      admin_set_announcement_active: {
        Args: { _active: boolean; _id: string }
        Returns: Json
      }
      admin_set_feature_flag: {
        Args: { _enabled: boolean; _key: string }
        Returns: Json
      }
      admin_set_menu_item_availability: {
        Args: { _available: boolean; _id: string; _kind: string }
        Returns: Json
      }
      admin_set_plan_active: {
        Args: { _active: boolean; _id: string }
        Returns: Json
      }
      admin_set_runner_billing_override: {
        Args: {
          _custom_fee_pct?: number
          _custom_max_kobo?: number
          _mode?: string
          _note?: string
          _plan_id?: string
          _runner_id: string
        }
        Returns: Json
      }
      admin_set_runner_cash_eligible: {
        Args: { _eligible: boolean; _note?: string; _runner_id: string }
        Returns: Json
      }
      admin_set_runner_feature: {
        Args: {
          _enabled?: boolean
          _feature: string
          _note?: string
          _runner_id: string
        }
        Returns: Json
      }
      admin_set_runner_grade: {
        Args: {
          _grade: string
          _note: string
          _runner_id: string
          _until?: string
        }
        Returns: Json
      }
      admin_set_runner_status: {
        Args: { _note?: string; _runner_id: string; _status: string }
        Returns: Json
      }
      admin_set_runner_subscription: {
        Args: {
          _note?: string
          _period_end?: string
          _plan_id: string
          _runner_id: string
          _status?: Database["public"]["Enums"]["sub_status"]
        }
        Returns: Json
      }
      admin_set_runner_suspended: {
        Args: { _reason: string; _suspended: boolean; _user_id: string }
        Returns: Json
      }
      admin_set_user_banned: {
        Args: { _banned: boolean; _reason: string; _user_id: string }
        Returns: Json
      }
      admin_set_vendor_billing_override: {
        Args: {
          _custom_fee_pct?: number
          _mode: string
          _note?: string
          _plan_id?: string
          _vendor_id: string
        }
        Returns: Json
      }
      admin_set_vendor_commission: {
        Args: { _pct: number; _vendor_id: string }
        Returns: Json
      }
      admin_set_vendor_feature: {
        Args: {
          _enabled?: boolean
          _feature: string
          _note?: string
          _vendor_id: string
        }
        Returns: Json
      }
      admin_set_vendor_status: {
        Args: {
          _reason: string
          _status: Database["public"]["Enums"]["vendor_status"]
          _vendor_id: string
        }
        Returns: Json
      }
      admin_set_vendor_subscription: {
        Args: {
          _note?: string
          _period_end?: string
          _plan_id: string
          _status?: Database["public"]["Enums"]["sub_status"]
          _vendor_id: string
        }
        Returns: Json
      }
      admin_update_setting: {
        Args: { _key: string; _note?: string; _value: Json }
        Returns: Json
      }
      admin_update_vendor: {
        Args: { _payload: Json; _vendor_id: string }
        Returns: Json
      }
      admin_upsert_announcement: { Args: { _payload: Json }; Returns: Json }
      admin_upsert_category: { Args: { _payload: Json }; Returns: Json }
      admin_upsert_kyc_requirement: { Args: { _payload: Json }; Returns: Json }
      admin_upsert_menu_item: { Args: { _payload: Json }; Returns: Json }
      admin_upsert_plan: { Args: { _payload: Json }; Returns: Json }
      admin_void_referral_reward: {
        Args: { _id: string; _reason: string }
        Returns: Json
      }
      admin_wallet_recon_run: { Args: never; Returns: Json }
      admin_write_off_runner_debt: {
        Args: { _amount_kobo: number; _reason: string; _runner_id: string }
        Returns: Json
      }
      advance_order_to_runner_accepted: {
        Args: { _order_id: string; _runner_id: string }
        Returns: undefined
      }
      billing__feature_keys: { Args: { _audience?: string }; Returns: string[] }
      billing__features_not_in_use: {
        Args: { _audience?: string }
        Returns: string[]
      }
      billing__setting_array: {
        Args: { _default: string[]; _key: string }
        Returns: string[]
      }
      billing__setting_text: {
        Args: { _default: string; _key: string }
        Returns: string
      }
      billing_apply_payment: {
        Args: {
          _amount_kobo: number
          _paid_at?: string
          _plan_id: string
          _raw?: Json
          _reference: string
          _runner_id?: string
          _vendor_id: string
        }
        Returns: Json
      }
      billing_expire_due: { Args: never; Returns: number }
      customer__audit: {
        Args: {
          _action: string
          _after: Json
          _before: Json
          _entity_id: string
          _entity_type: string
        }
        Returns: string
      }
      customer__resolve: { Args: never; Returns: string }
      customer_add_address: { Args: { _payload: Json }; Returns: Json }
      customer_addresses_list: { Args: never; Returns: Json }
      customer_apply_referral_code: { Args: { _code: string }; Returns: Json }
      customer_cancel_order: {
        Args: { _order_id: string; _reason: string }
        Returns: Json
      }
      customer_cancel_preview: { Args: { _order_id: string }; Returns: Json }
      customer_claim_role: { Args: never; Returns: Json }
      customer_delete_address: { Args: { _address_id: string }; Returns: Json }
      customer_dispute_order: {
        Args: {
          _details: string
          _order_id: string
          _photo_path?: string
          _reason: string
        }
        Returns: Json
      }
      customer_errand_options: { Args: never; Returns: Json }
      customer_mark_notifications_read: {
        Args: { _ids?: string[] }
        Returns: number
      }
      customer_my_referral: { Args: never; Returns: Json }
      customer_payment_config: { Args: never; Returns: Json }
      customer_price_cart: { Args: { _payload: Json }; Returns: Json }
      customer_rate_order: {
        Args: {
          _comment?: string
          _order_id: string
          _runner_stars: number
          _tags?: string[]
          _vendor_stars?: number
        }
        Returns: Json
      }
      customer_request_payout: {
        Args: { _amount_kobo?: number; _bank_account_id?: string }
        Returns: Json
      }
      customer_resume_payment: { Args: { _order_id: string }; Returns: Json }
      customer_set_default_address: {
        Args: { _address_id: string }
        Returns: Json
      }
      customer_start_topup: {
        Args: { _amount_kobo: number; _idem: string }
        Returns: Json
      }
      customer_tip_order: {
        Args: { _amount_kobo: number; _order_id: string }
        Returns: Json
      }
      customer_update_address: {
        Args: { _address_id: string; _payload: Json }
        Returns: Json
      }
      customer_villages: { Args: never; Returns: Json }
      debt__auto_apply: { Args: never; Returns: boolean }
      debt__cash_enabled: { Args: never; Returns: boolean }
      debt__ceiling_kobo: { Args: never; Returns: number }
      debt__seed_demo: { Args: never; Returns: Json }
      debt__setting_bool: {
        Args: { _default: boolean; _key: string }
        Returns: boolean
      }
      debt__setting_num: {
        Args: { _default: number; _key: string }
        Returns: number
      }
      debt__write: {
        Args: {
          _actor_id: string
          _idempotency_key: string
          _note: string
          _order_id: string
          _reason: Database["public"]["Enums"]["debt_reason"]
          _runner_id: string
          _signed_kobo: number
        }
        Returns: number
      }
      dispatch__grade_points: {
        Args: { _grade: Database["public"]["Enums"]["runner_grade"] }
        Returns: number
      }
      dispatch__is_surge_trip: { Args: { _order_id: string }; Returns: boolean }
      dispatch__max_boost: { Args: never; Returns: number }
      dispatch__order_head_start_seconds: {
        Args: { _order_id: string }
        Returns: number
      }
      dispatch__plan_boost: { Args: { _runner_id: string }; Returns: number }
      dispatch__priority_head_start_seconds: { Args: never; Returns: number }
      dispatch__surge_gate_open: {
        Args: { _order_id: string }
        Returns: boolean
      }
      dispatch__surge_head_start_seconds: { Args: never; Returns: number }
      find_dispatch_candidates: {
        Args: {
          _exclude_runners: string[]
          _limit: number
          _location_freshness_seconds: number
          _order_id: string
          _radius_meters: number
        }
        Returns: {
          dispatch_rank: number
          distance_meters: number
          grade: Database["public"]["Enums"]["runner_grade"]
          rating_avg: number
          trips_count: number
          user_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hours__timezone: { Args: never; Returns: string }
      market_day: { Args: { _date?: string }; Returns: string }
      order__active_limit: { Args: never; Returns: number }
      order__audit: {
        Args: {
          _action: string
          _after?: Json
          _entity_id: string
          _entity_type: string
        }
        Returns: string
      }
      order__caller_is_party: { Args: { _order_id: string }; Returns: boolean }
      order__cancel_pay_shares: {
        Args: { _order_id: string; _split: Json }
        Returns: Json
      }
      order__cancel_refusal: {
        Args: { _actor: string; _order_id: string }
        Returns: Json
      }
      order__cancel_release: {
        Args: { _order_id: string; _runner_id: string }
        Returns: undefined
      }
      order__cancel_split: {
        Args: {
          _min_refund_kobo?: number
          _order_id: string
          _override_pct?: number
          _stage: string
        }
        Returns: Json
      }
      order__enforce_active_limit: {
        Args: { _customer_id: string; _lock?: boolean }
        Returns: undefined
      }
      order__errand_pickup: { Args: { _prep: Json }; Returns: unknown }
      order__expire_pending_intents: {
        Args: { _order_id: string; _why: string }
        Returns: number
      }
      order__fail_no_runner: {
        Args: { _detail?: Json; _order_id: string }
        Returns: Json
      }
      order__owns_dispute_folder: { Args: { _name: string }; Returns: boolean }
      order__paid_kobo: { Args: { _order_id: string }; Returns: number }
      order__payment_view: { Args: { _order_id: string }; Returns: Json }
      order__prepare: {
        Args: { _customer_id: string; _payload: Json }
        Returns: Json
      }
      order__price: { Args: { _lines: Json; _payload: Json }; Returns: Json }
      order__price_check: { Args: { _order_id: string }; Returns: Json }
      order__record_retained: {
        Args: { _at?: string; _order_id: string }
        Returns: number
      }
      order__refund_deducted_kobo: {
        Args: { _order_id: string }
        Returns: number
      }
      order__refundable_kobo: { Args: { _order_id: string }; Returns: number }
      order__resolve_dropoff: {
        Args: { _customer_id: string; _dropoff: Json }
        Returns: Json
      }
      order__response: {
        Args: { _order_id: string; _payment: Json; _replayed: boolean }
        Returns: Json
      }
      order__scan_client_prices: {
        Args: { _node: Json; _path?: string }
        Returns: string
      }
      order__take_payment: {
        Args: {
          _amount_kobo: number
          _idem: string
          _method: Database["public"]["Enums"]["payment_method"]
          _order_id: string
        }
        Returns: Json
      }
      order__validate_cart: {
        Args: { _items: Json; _vendor_id: string }
        Returns: Json
      }
      order__was_settled: { Args: { _order_id: string }; Returns: boolean }
      order_party: {
        Args: { _order_id: string; _user_id: string }
        Returns: {
          display_name: string
          phone: string
          plate_number: string
          user_id: string
          vehicle_type: Database["public"]["Enums"]["vehicle_type"]
        }[]
      }
      order_payment_summary: {
        Args: { _order_id: string }
        Returns: {
          paid_with: string
          payment_status: Database["public"]["Enums"]["payment_intent_status"]
          refunded_kobo: number
        }[]
      }
      order_runner_card: {
        Args: { _order_id: string }
        Returns: {
          display_name: string
          phone: string
          plate_number: string
          rating_avg: number
          trips_count: number
          user_id: string
          vehicle_type: Database["public"]["Enums"]["vehicle_type"]
        }[]
      }
      order_settlement_check: { Args: { _order_id: string }; Returns: Json }
      order_vendor_card: {
        Args: { _order_id: string }
        Returns: {
          category: Database["public"]["Enums"]["vendor_category"]
          logo_url: string
          name: string
          phone: string
          rating_avg: number
          ratings_count: number
          slug: string
          status: Database["public"]["Enums"]["vendor_status"]
          vendor_id: string
        }[]
      }
      orders__payment_in_flight: {
        Args: { _order_id: string; _window_minutes: number }
        Returns: boolean
      }
      orders__unpaid_expiry_minutes: { Args: never; Returns: number }
      orders_auto_decline_stale: { Args: never; Returns: number }
      orders_expire_unpaid: { Args: never; Returns: number }
      pay__attach_checkout_url: {
        Args: { _intent_id: string; _meta?: Json; _url: string }
        Returns: Json
      }
      pay__config: { Args: never; Returns: Json }
      pay__event: {
        Args: {
          _from: Database["public"]["Enums"]["payment_intent_status"]
          _intent_id: string
          _raw?: Json
          _to: Database["public"]["Enums"]["payment_intent_status"]
          _type: string
        }
        Returns: string
      }
      pay__intent_upsert: {
        Args: {
          _amount_kobo: number
          _meta?: Json
          _order_id: string
          _provider: Database["public"]["Enums"]["payment_provider"]
          _purpose: string
          _reference: string
          _status: Database["public"]["Enums"]["payment_intent_status"]
          _user_id: string
        }
        Returns: {
          amount_minor: number
          authorized_at: string | null
          captured_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          external_ref: string
          hosted_checkout_url: string | null
          id: string
          order_id: string | null
          provider: Database["public"]["Enums"]["payment_provider"]
          purpose: string
          raw_metadata: Json | null
          refunded_at: string | null
          settled_at: string | null
          status: Database["public"]["Enums"]["payment_intent_status"]
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "payment_intents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      pay__reference: {
        Args: { _id: string; _prefix: string }
        Returns: string
      }
      pay__resume_reference: {
        Args: { _attempt: number; _order_id: string }
        Returns: string
      }
      pay__wallet_move: {
        Args: {
          _amount_kobo: number
          _direction: string
          _intent_id?: string
          _key: string
          _note: string
          _order_id?: string
          _type: Database["public"]["Enums"]["tx_type"]
          _wallet_id: string
        }
        Returns: Json
      }
      payments_apply_paystack: {
        Args: {
          _amount_kobo?: number
          _paid_at?: string
          _raw?: Json
          _reference: string
          _status?: string
        }
        Returns: Json
      }
      place_order: { Args: { _payload: Json }; Returns: Json }
      platform__backfill_ledger: { Args: { _limit?: number }; Returns: Json }
      platform__backfill_subscriptions: { Args: never; Returns: Json }
      platform__write: {
        Args: {
          _created_at?: string
          _idempotency_key: string
          _metadata?: Json
          _note: string
          _order_id: string
          _signed_kobo: number
          _source: Database["public"]["Enums"]["ledger_source"]
          _user_id: string
          _vendor_id: string
        }
        Returns: string
      }
      pricing__clean_multiplier: { Args: { _value: number }; Returns: number }
      pricing__market_day_at: { Args: { _at?: string }; Returns: string }
      pricing__market_day_multiplier: {
        Args: { _at?: string }
        Returns: number
      }
      pricing__min_order: { Args: { _vendor_id: string }; Returns: Json }
      pricing__night_multiplier: { Args: { _at?: string }; Returns: number }
      pricing__rain_multiplier: { Args: never; Returns: number }
      pricing__runner_fee_kobo: {
        Args: { _delivery_fee_kobo: number }
        Returns: number
      }
      pricing__setting_bool: {
        Args: { _default: boolean; _key: string }
        Returns: boolean
      }
      pricing__setting_num: {
        Args: { _default: number; _key: string }
        Returns: number
      }
      pricing__setting_obj: { Args: { _key: string }; Returns: Json }
      pricing__setting_time: {
        Args: { _default: string; _key: string }
        Returns: string
      }
      pricing__surge_multiplier: {
        Args: { _village_id: string }
        Returns: number
      }
      quote_errand_pricing: {
        Args: {
          _at?: string
          _budget_kobo?: number
          _dropoff: unknown
          _village_id?: string
        }
        Returns: Json
      }
      quote_order_pricing: {
        Args: {
          _at?: string
          _dropoff: unknown
          _subtotal_kobo: number
          _vendor_id: string
          _village_id?: string
        }
        Returns: Json
      }
      record_platform_ledger: {
        Args: {
          _idempotency_key: string
          _note: string
          _order_id: string
          _signed_kobo: number
          _source: Database["public"]["Enums"]["ledger_source"]
          _user_id: string
          _vendor_id: string
        }
        Returns: string
      }
      referral__mint_code: { Args: { _user_id: string }; Returns: string }
      refund__credit_for: {
        Args: { _extra?: Json; _gross_kobo: number }
        Returns: number
      }
      refund__deduction_for: {
        Args: { _extra?: Json; _gross_kobo: number }
        Returns: number
      }
      refunds__deduction_kobo: { Args: never; Returns: number }
      refunds__destination: { Args: never; Returns: string }
      runner__active_order: {
        Args: { _runner_id: string }
        Returns: {
          accepted_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string
          delivered_at: string | null
          delivery_fee_kobo: number
          delivery_otp_hash: string | null
          delivery_photo_path: string | null
          delivery_village_id: string | null
          distance_meters: number | null
          dropoff_address_line1: string
          dropoff_address_line2: string | null
          dropoff_label: string | null
          dropoff_location: unknown
          eta_minutes: number | null
          id: string
          idempotency_key: string | null
          notes_for_runner: string | null
          notes_for_vendor: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          picked_up_at: string | null
          pickup_code: string | null
          pickup_location: unknown
          placed_at: string
          ready_at: string | null
          ref: string
          runner_fee_kobo: number
          runner_id: string | null
          service_fee_kobo: number
          status: Database["public"]["Enums"]["order_status"]
          subtotal_kobo: number
          tip_kobo: number
          total_kobo: number
          type: Database["public"]["Enums"]["order_type"]
          updated_at: string
          vendor_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      runner__active_row: { Args: { _runner_id: string }; Returns: Json }
      runner__audit: {
        Args: {
          _action: string
          _entity_id?: string
          _entity_type?: string
          _meta?: Json
          _runner_id: string
        }
        Returns: string
      }
      runner__bank_row: { Args: { _id: string }; Returns: Json }
      runner__billing_row: { Args: { _runner_id: string }; Returns: Json }
      runner__billing_state: {
        Args: { _runner_id: string }
        Returns: {
          cancel_at_period_end: boolean
          cap_kobo: number
          current_period_end: string
          current_period_start: string
          days_left: number
          default_mode: string
          exempt: boolean
          fee_pct: number
          fee_source: string
          grace_days: number
          grace_ends_at: string
          in_grace: boolean
          lapsed: boolean
          mode: string
          override_fee_pct: number
          override_max_kobo: number
          override_mode: string
          override_note: string
          override_plan_id: string
          override_set_at: string
          override_set_by: string
          plan_code: string
          plan_commission_max_kobo: number
          plan_commission_pct: number
          plan_dispatch_boost: number
          plan_features: string[]
          plan_id: string
          plan_interval: string
          plan_name: string
          plan_payout_fee_kobo: number
          plan_payout_speed: string
          plan_price_kobo: number
          rate_from_plan: boolean
          raw_status: string
          runner_id: string
          status: string
          subscription_id: string
          subscription_source: string
        }[]
      }
      runner__can_see_order: { Args: { _order_id: string }; Returns: boolean }
      runner__can_take_order: {
        Args: { _order_id: string; _runner_id: string }
        Returns: boolean
      }
      runner__commission_amount: {
        Args: { _cap_kobo: number; _fee_kobo: number; _rate_pct: number }
        Returns: number
      }
      runner__commission_on: {
        Args: { _fee_kobo: number; _runner_id: string }
        Returns: Json
      }
      runner__debt_row: { Args: { _runner_id: string }; Returns: Json }
      runner__empty_earnings_window: { Args: never; Returns: Json }
      runner__entitlements: { Args: { _runner_id: string }; Returns: Json }
      runner__feature_on: {
        Args: { _feature: string; _runner_id: string }
        Returns: boolean
      }
      runner__feature_reason: {
        Args: { _feature: string; _runner_id: string }
        Returns: string
      }
      runner__grade_floor: {
        Args: {
          _computed: Database["public"]["Enums"]["runner_grade"]
          _first_online_at: string
          _grace_days: number
          _lifetime_trips: number
          _min_trips: number
        }
        Returns: Database["public"]["Enums"]["runner_grade"]
      }
      runner__guard_attempts: {
        Args: { _action: string; _order_id: string; _runner_id: string }
        Returns: undefined
      }
      runner__hash_otp: { Args: { _otp: string }; Returns: string }
      runner__kyc_summary: { Args: { _runner_id: string }; Returns: Json }
      runner__lock_order: {
        Args: { _order_id: string }
        Returns: {
          accepted_at: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string
          delivered_at: string | null
          delivery_fee_kobo: number
          delivery_otp_hash: string | null
          delivery_photo_path: string | null
          delivery_village_id: string | null
          distance_meters: number | null
          dropoff_address_line1: string
          dropoff_address_line2: string | null
          dropoff_label: string | null
          dropoff_location: unknown
          eta_minutes: number | null
          id: string
          idempotency_key: string | null
          notes_for_runner: string | null
          notes_for_vendor: string | null
          payment_method: Database["public"]["Enums"]["payment_method"]
          picked_up_at: string | null
          pickup_code: string | null
          pickup_location: unknown
          placed_at: string
          ready_at: string | null
          ref: string
          runner_fee_kobo: number
          runner_id: string | null
          service_fee_kobo: number
          status: Database["public"]["Enums"]["order_status"]
          subtotal_kobo: number
          tip_kobo: number
          total_kobo: number
          type: Database["public"]["Enums"]["order_type"]
          updated_at: string
          vendor_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      runner__never_gated: { Args: never; Returns: string[] }
      runner__notify: {
        Args: {
          _body: string
          _extra?: Json
          _kind: string
          _order_id?: string
          _push?: boolean
          _title: string
          _user_id: string
        }
        Returns: string
      }
      runner__payout_row: { Args: { _id: string }; Returns: Json }
      runner__plan_or_raise: {
        Args: { _plan_id: string }
        Returns: {
          audience: Database["public"]["Enums"]["plan_audience"]
          code: string
          commission_max_kobo: number | null
          commission_pct: number | null
          created_at: string
          description: string | null
          dispatch_boost: number
          features: string[]
          id: string
          interval: string
          is_active: boolean
          name: string
          payout_fee_kobo: number
          payout_speed: string
          price_kobo: number
          sort_order: number
          trial_days: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "subscription_plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      runner__plan_state: { Args: { _runner_id: string }; Returns: Json }
      runner__require_active: {
        Args: { _runner_id: string }
        Returns: undefined
      }
      runner__require_can_take_order: {
        Args: { _order_id: string; _runner_id: string }
        Returns: undefined
      }
      runner__require_under_debt_ceiling: {
        Args: { _runner_id: string }
        Returns: undefined
      }
      runner__resolve: { Args: never; Returns: string }
      runner__today_row: { Args: { _runner_id: string }; Returns: Json }
      runner__whose: { Args: { _runner_id?: string }; Returns: string }
      runner_add_bank_account: { Args: { _payload: Json }; Returns: Json }
      runner_billing_resolve: {
        Args: { _runner_id: string }
        Returns: {
          cancel_at_period_end: boolean
          cap_kobo: number
          current_period_end: string
          current_period_start: string
          days_left: number
          default_mode: string
          exempt: boolean
          fee_pct: number
          fee_source: string
          grace_days: number
          grace_ends_at: string
          in_grace: boolean
          lapsed: boolean
          mode: string
          override_fee_pct: number
          override_max_kobo: number
          override_mode: string
          override_note: string
          override_plan_id: string
          override_set_at: string
          override_set_by: string
          plan_code: string
          plan_commission_max_kobo: number
          plan_commission_pct: number
          plan_dispatch_boost: number
          plan_features: string[]
          plan_id: string
          plan_interval: string
          plan_name: string
          plan_payout_fee_kobo: number
          plan_payout_speed: string
          plan_price_kobo: number
          raw_status: string
          runner_id: string
          status: string
          subscription_id: string
          subscription_source: string
        }[]
      }
      runner_cancel_payout: { Args: { _payout_id: string }; Returns: Json }
      runner_cancel_subscription: {
        Args: { _at_period_end?: boolean }
        Returns: Json
      }
      runner_cash_config: { Args: never; Returns: Json }
      runner_change_plan: { Args: { _plan_id: string }; Returns: Json }
      runner_commission_preview: {
        Args: { _fee_kobo: number; _tip_kobo?: number }
        Returns: Json
      }
      runner_commission_resolve: {
        Args: { _runner_id: string }
        Returns: {
          cap_kobo: number
          mode: string
          override_note: string
          plan_code: string
          plan_id: string
          rate_pct: number
          runner_id: string
          source: string
        }[]
      }
      runner_confirm_delivery: {
        Args: { _order_id: string; _otp?: string; _photo_path?: string }
        Returns: Json
      }
      runner_confirm_pickup: {
        Args: { _code: string; _order_id: string }
        Returns: Json
      }
      runner_earnings_summary: { Args: { _runner_id?: string }; Returns: Json }
      runner_effective_grade: {
        Args: { _runner_id: string }
        Returns: Database["public"]["Enums"]["runner_grade"]
      }
      runner_entitlements: { Args: { _runner_id?: string }; Returns: string[] }
      runner_has_feature: {
        Args: { _feature: string; _runner_id: string }
        Returns: boolean
      }
      runner_log_event: {
        Args: { _action: string; _meta?: Json }
        Returns: undefined
      }
      runner_mark_notifications_read: {
        Args: { _ids?: string[] }
        Returns: number
      }
      runner_order_brief: {
        Args: { _order_id: string }
        Returns: {
          accepted_at: string
          customer_id: string
          customer_name: string
          customer_phone: string
          delivered_at: string
          delivery_fee_kobo: number
          distance_meters: number
          dropoff_address: string
          dropoff_label: string
          dropoff_lat: number
          dropoff_lng: number
          earnings_kobo: number
          items_count: number
          items_summary: string
          notes_for_runner: string
          order_id: string
          picked_up_at: string
          pickup_address: string
          pickup_lat: number
          pickup_lng: number
          pickup_name: string
          placed_at: string
          ready_at: string
          ref: string
          requires_otp: boolean
          status: Database["public"]["Enums"]["order_status"]
          tip_kobo: number
          total_kobo: number
          type: Database["public"]["Enums"]["order_type"]
          units_count: number
          vendor_id: string
          vendor_name: string
          vendor_phone: string
          village_id: string
          village_name: string
        }[]
      }
      runner_owns_folder: { Args: { _name: string }; Returns: boolean }
      runner_payout_options: { Args: { _runner_id?: string }; Returns: Json }
      runner_ping_location: {
        Args: {
          _accuracy?: number
          _heading?: number
          _lat: number
          _lng: number
          _speed?: number
        }
        Returns: Json
      }
      runner_plan_breakeven: {
        Args: { _days?: number; _runner_id?: string }
        Returns: Json
      }
      runner_plan_state: { Args: { _runner_id?: string }; Returns: Json }
      runner_record_errand_spend: {
        Args: { _order_id: string; _receipt_path: string; _spent_kobo: number }
        Returns: Json
      }
      runner_remove_bank_account: { Args: { _id: string }; Returns: undefined }
      runner_repay_debt: { Args: { _amount_kobo: number }; Returns: Json }
      runner_report_problem: {
        Args: { _note: string; _order_id: string }
        Returns: Json
      }
      runner_request_payout: {
        Args: {
          _amount_kobo: number
          _bank_account_id: string
          _speed?: string
        }
        Returns: Json
      }
      runner_respond_to_offer: {
        Args: { _action: string; _offer_id: string; _reason?: string }
        Returns: Json
      }
      runner_save_kyc_answer: {
        Args: { _file_path?: string; _key: string; _value?: Json }
        Returns: Json
      }
      runner_score_recompute: { Args: { _runner_id: string }; Returns: Json }
      runner_score_recompute_all: { Args: never; Returns: Json }
      runner_score_state: { Args: { _runner_id?: string }; Returns: Json }
      runner_set_default_bank_account: { Args: { _id: string }; Returns: Json }
      runner_set_status: { Args: { _status: string }; Returns: Json }
      runner_submit_kyc: { Args: never; Returns: Json }
      runner_subscribe_to_plan: { Args: { _plan_id: string }; Returns: Json }
      runner_surge_access: { Args: { _runner_id?: string }; Returns: Json }
      runner_trip_earnings: {
        Args: { _order_id: string; _runner_id?: string }
        Returns: Json
      }
      runner_update_preferences: { Args: { _payload: Json }; Returns: Json }
      runner_update_profile: { Args: { _payload: Json }; Returns: Json }
      runner_verify_bank_account: {
        Args: {
          _account_name?: string
          _bank_name?: string
          _id: string
          _provider_raw?: Json
        }
        Returns: Json
      }
      score__grade_thresholds: { Args: never; Returns: Json }
      score__setting_int: {
        Args: { _default: number; _key: string }
        Returns: number
      }
      score__setting_json: {
        Args: { _default: Json; _key: string }
        Returns: Json
      }
      score__weights: { Args: never; Returns: Json }
      settle__components: { Args: { _order_id: string }; Returns: Json }
      settle__debt_applied: { Args: { _order_id: string }; Returns: number }
      settle__deferred_refunds: { Args: { _order_id: string }; Returns: Json }
      settle__errand_goods: {
        Args: { _order_id: string; _runner_id: string }
        Returns: Json
      }
      settle__payment_mode: { Args: { _order_id: string }; Returns: string }
      settle__referral: { Args: { _order_id: string }; Returns: Json }
      settle__resolve_runner_fee: {
        Args: { _order_id: string }
        Returns: number
      }
      settle__runner_commission: {
        Args: {
          _order_id: string
          _runner_fee_kobo: number
          _runner_id: string
        }
        Returns: Json
      }
      settle__runner_debt: {
        Args: {
          _amount_kobo: number
          _order_id: string
          _reason: Database["public"]["Enums"]["debt_reason"]
          _runner_id: string
        }
        Returns: number
      }
      settle__vendor_commission: {
        Args: { _order_id: string; _subtotal_kobo: number; _vendor_id: string }
        Returns: Json
      }
      vendor__audit: {
        Args: {
          _action: string
          _entity_id?: string
          _entity_type?: string
          _meta?: Json
          _vendor_id: string
        }
        Returns: string
      }
      vendor__billing_row: { Args: { _vendor_id: string }; Returns: Json }
      vendor__billing_state: {
        Args: { _vendor_id: string }
        Returns: {
          cancel_at_period_end: boolean
          current_period_end: string
          current_period_start: string
          days_left: number
          default_mode: string
          exempt: boolean
          fee_pct: number
          fee_source: string
          grace_days: number
          grace_ends_at: string
          in_grace: boolean
          lapsed: boolean
          mode: string
          override_fee_pct: number
          override_mode: string
          override_note: string
          override_plan_id: string
          override_set_at: string
          override_set_by: string
          plan_code: string
          plan_commission_pct: number
          plan_features: string[]
          plan_id: string
          plan_interval: string
          plan_name: string
          plan_price_kobo: number
          raw_status: string
          status: string
          subscription_id: string
          subscription_required: boolean
          subscription_source: string
          vendor_id: string
        }[]
      }
      vendor__commission_pct_for: {
        Args: { _vendor_id: string }
        Returns: number
      }
      vendor__entitlements: { Args: { _vendor_id: string }; Returns: Json }
      vendor__feature_on: {
        Args: { _feature: string; _vendor_id: string }
        Returns: boolean
      }
      vendor__feature_reason: {
        Args: { _feature: string; _vendor_id: string }
        Returns: string
      }
      vendor__fee_pct: {
        Args: { _vendor_id: string }
        Returns: {
          fee_pct: number
          fee_source: string
        }[]
      }
      vendor__kyc_summary: { Args: { _vendor_id: string }; Returns: Json }
      vendor__lock_order: { Args: { _order_id: string }; Returns: string }
      vendor__menu_row: { Args: { _id: string; _kind: string }; Returns: Json }
      vendor__notify: {
        Args: {
          _body: string
          _extra?: Json
          _kind: string
          _order_id?: string
          _push?: boolean
          _title: string
          _user_id: string
        }
        Returns: string
      }
      vendor__payout_row: { Args: { _id: string }; Returns: Json }
      vendor__pickup_code: { Args: never; Returns: string }
      vendor__queue_row: { Args: { _order_id: string }; Returns: Json }
      vendor__require_feature: {
        Args: { _feature: string; _vendor_id: string }
        Returns: undefined
      }
      vendor__resolve: { Args: { _vendor_id?: string }; Returns: string }
      vendor__set_attendance: {
        Args: {
          _note: string
          _open: boolean
          _source: string
          _vendor_id: string
        }
        Returns: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          note: string | null
          source: string
          vendor_id: string
        }
        SetofOptions: {
          from: "*"
          to: "vendor_attendance_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      vendor_adjust_stock: {
        Args: {
          _delta: number
          _id: string
          _reason?: string
          _type?: Database["public"]["Enums"]["inventory_event_type"]
          _vendor_id?: string
        }
        Returns: Json
      }
      vendor_advance_order: {
        Args: {
          _order_id: string
          _to: Database["public"]["Enums"]["order_status"]
        }
        Returns: Json
      }
      vendor_billing_resolve: {
        Args: { _vendor_id: string }
        Returns: {
          cancel_at_period_end: boolean
          current_period_end: string
          current_period_start: string
          days_left: number
          default_mode: string
          exempt: boolean
          fee_pct: number
          fee_source: string
          grace_days: number
          grace_ends_at: string
          in_grace: boolean
          lapsed: boolean
          mode: string
          override_fee_pct: number
          override_mode: string
          override_note: string
          override_plan_id: string
          override_set_at: string
          override_set_by: string
          plan_code: string
          plan_commission_pct: number
          plan_features: string[]
          plan_id: string
          plan_interval: string
          plan_name: string
          plan_price_kobo: number
          raw_status: string
          status: string
          subscription_id: string
          subscription_required: boolean
          subscription_source: string
          vendor_id: string
        }[]
      }
      vendor_cancel_payout: {
        Args: { _id: string; _vendor_id?: string }
        Returns: Json
      }
      vendor_cancel_subscription: {
        Args: { _at_period_end?: boolean; _vendor_id?: string }
        Returns: Json
      }
      vendor_delete_menu_item: {
        Args: { _id: string; _kind?: string; _vendor_id?: string }
        Returns: undefined
      }
      vendor_dispatch_priority: { Args: { _vendor_id?: string }; Returns: Json }
      vendor_entitlements: { Args: { _vendor_id?: string }; Returns: Json }
      vendor_featured_listing_on: {
        Args: { _vendor_id: string }
        Returns: boolean
      }
      vendor_has_feature: {
        Args: { _feature: string; _vendor_id: string }
        Returns: boolean
      }
      vendor_log_event: {
        Args: { _action: string; _meta?: Json }
        Returns: undefined
      }
      vendor_mark_notifications_read: {
        Args: { _ids?: string[] }
        Returns: number
      }
      vendor_owns_folder: { Args: { _name: string }; Returns: boolean }
      vendor_reject_order: {
        Args: { _order_id: string; _reason: string }
        Returns: Json
      }
      vendor_remove_bank_account: {
        Args: { _id: string; _vendor_id?: string }
        Returns: undefined
      }
      vendor_report_issue: {
        Args: { _note: string; _order_id: string }
        Returns: Json
      }
      vendor_request_payout: {
        Args: {
          _amount_kobo: number
          _bank_account_id: string
          _vendor_id?: string
        }
        Returns: Json
      }
      vendor_respond_to_order: {
        Args: { _action: string; _order_id: string; _reason?: string }
        Returns: Json
      }
      vendor_save_kyc_answer: {
        Args: {
          _file_path?: string
          _key: string
          _value?: Json
          _vendor_id?: string
        }
        Returns: Json
      }
      vendor_set_default_bank_account: {
        Args: { _id: string; _vendor_id?: string }
        Returns: Json
      }
      vendor_set_menu_availability: {
        Args: {
          _available: boolean
          _id: string
          _kind?: string
          _vendor_id?: string
        }
        Returns: Json
      }
      vendor_set_open: {
        Args: { _note?: string; _open: boolean; _vendor_id: string }
        Returns: Json
      }
      vendor_submit_kyc: { Args: { _vendor_id?: string }; Returns: Json }
      vendor_terms: { Args: never; Returns: Json }
      vendor_update_preferences: {
        Args: { _prefs: Json; _vendor_id?: string }
        Returns: Json
      }
      vendor_update_store: {
        Args: { _payload: Json; _vendor_id?: string }
        Returns: Json
      }
      vendor_upsert_inventory_item: {
        Args: { _payload: Json; _vendor_id?: string }
        Returns: Json
      }
      vendor_upsert_menu_item: {
        Args: { _payload: Json; _vendor_id?: string }
        Returns: Json
      }
      vendors_ranked_for_user: {
        Args: { _user_id: string }
        Returns: {
          distance_meters: number
          is_open: boolean
          past_orders: number
          score: number
          vendor_id: string
        }[]
      }
      wallet__customer_withdrawals_enabled: { Args: never; Returns: boolean }
      wallet__rate_check: {
        Args: { _amount_kobo?: number; _kind: string; _user: string }
        Returns: Json
      }
      wallet__rate_limits: { Args: { _kind: string }; Returns: Json }
      wallet__rate_setting: { Args: { _key: string }; Returns: number }
    }
    Enums: {
      app_role: "customer" | "runner" | "vendor_owner" | "admin"
      currency: "NGN" | "GBP" | "USD" | "EUR"
      debt_reason:
        | "cash_collected"
        | "repayment"
        | "earnings_applied"
        | "write_off"
        | "adjustment"
      inventory_event_type:
        | "restock"
        | "sale"
        | "waste"
        | "adjustment"
        | "return"
      inventory_unit:
        | "piece"
        | "paint"
        | "custard"
        | "bottle"
        | "tuber"
        | "basket"
        | "bag"
        | "kg"
        | "gram"
        | "litre"
        | "pack"
        | "crate"
        | "bunch"
        | "roll"
        | "tin"
      kyc_status:
        | "not_started"
        | "in_progress"
        | "submitted"
        | "changes_requested"
        | "approved"
        | "rejected"
      ledger_source:
        | "vendor_commission"
        | "service_fee"
        | "runner_commission"
        | "runner_subscription"
        | "vendor_subscription"
        | "runner_payout_fee"
        | "runner_incentive"
        | "refund"
        | "adjustment"
        | "referral"
        | "cancellation_retained"
        | "refund_deduction"
      locale: "en" | "ig"
      menu_section:
        | "starter"
        | "main"
        | "side"
        | "drink"
        | "dessert"
        | "combo"
        | "other"
      notification_channel: "push" | "sms" | "whatsapp" | "email" | "in_app"
      notification_status:
        | "pending"
        | "sent"
        | "failed"
        | "delivered"
        | "bounced"
      offer_status: "pending" | "accepted" | "declined" | "expired"
      order_event_type:
        | "created"
        | "vendor_accepted"
        | "vendor_declined"
        | "preparing_started"
        | "ready_for_pickup"
        | "runner_offered"
        | "runner_accepted"
        | "runner_declined"
        | "picked_up"
        | "en_route"
        | "delivered"
        | "cancelled_by_customer"
        | "cancelled_by_vendor"
        | "failed_no_runner"
        | "refunded"
        | "disputed"
        | "note_added"
        | "cancelled_by_admin"
        | "dispute_resolved"
        | "runner_reassigned"
        | "redispatched"
      order_status:
        | "created"
        | "vendor_pending"
        | "vendor_accepted"
        | "preparing"
        | "ready_for_pickup"
        | "runner_offered"
        | "runner_accepted"
        | "picked_up"
        | "en_route"
        | "delivered"
        | "cancelled_by_customer"
        | "cancelled_by_vendor"
        | "failed_no_runner"
        | "disputed"
        | "cancelled_by_admin"
      order_type: "vendor_order" | "custom_errand" | "diaspora"
      payment_intent_status:
        | "pending"
        | "processing"
        | "authorized"
        | "captured"
        | "settled"
        | "failed"
        | "refunded"
        | "partially_refunded"
        | "disputed"
      payment_method: "wallet" | "card" | "transfer" | "cash"
      payment_provider:
        | "paystack"
        | "flutterwave"
        | "stripe"
        | "internal"
        | "cash"
      payout_status: "pending" | "processing" | "paid" | "failed" | "cancelled"
      plan_audience: "vendor" | "runner"
      referral_status: "pending" | "credited" | "ineligible" | "fraud_flagged"
      runner_availability:
        | "offline"
        | "online"
        | "on_delivery"
        | "break"
        | "suspended"
      runner_grade: "bronze" | "silver" | "gold" | "platinum"
      sub_status:
        | "trialing"
        | "active"
        | "past_due"
        | "suspended"
        | "cancelled"
        | "expired"
      tx_status: "pending" | "completed" | "failed" | "reversed"
      tx_type:
        | "fund"
        | "spend"
        | "tip"
        | "payout"
        | "refund"
        | "referral_credit"
        | "commission"
        | "adjustment"
        | "earning"
      vehicle_type: "motorcycle" | "bicycle" | "car" | "foot"
      vendor_category: "food" | "groceries" | "pharmacy" | "other"
      vendor_status: "open" | "closed" | "suspended" | "pending_review"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["customer", "runner", "vendor_owner", "admin"],
      currency: ["NGN", "GBP", "USD", "EUR"],
      debt_reason: [
        "cash_collected",
        "repayment",
        "earnings_applied",
        "write_off",
        "adjustment",
      ],
      inventory_event_type: [
        "restock",
        "sale",
        "waste",
        "adjustment",
        "return",
      ],
      inventory_unit: [
        "piece",
        "paint",
        "custard",
        "bottle",
        "tuber",
        "basket",
        "bag",
        "kg",
        "gram",
        "litre",
        "pack",
        "crate",
        "bunch",
        "roll",
        "tin",
      ],
      kyc_status: [
        "not_started",
        "in_progress",
        "submitted",
        "changes_requested",
        "approved",
        "rejected",
      ],
      ledger_source: [
        "vendor_commission",
        "service_fee",
        "runner_commission",
        "runner_subscription",
        "vendor_subscription",
        "runner_payout_fee",
        "runner_incentive",
        "refund",
        "adjustment",
        "referral",
        "cancellation_retained",
        "refund_deduction",
      ],
      locale: ["en", "ig"],
      menu_section: [
        "starter",
        "main",
        "side",
        "drink",
        "dessert",
        "combo",
        "other",
      ],
      notification_channel: ["push", "sms", "whatsapp", "email", "in_app"],
      notification_status: [
        "pending",
        "sent",
        "failed",
        "delivered",
        "bounced",
      ],
      offer_status: ["pending", "accepted", "declined", "expired"],
      order_event_type: [
        "created",
        "vendor_accepted",
        "vendor_declined",
        "preparing_started",
        "ready_for_pickup",
        "runner_offered",
        "runner_accepted",
        "runner_declined",
        "picked_up",
        "en_route",
        "delivered",
        "cancelled_by_customer",
        "cancelled_by_vendor",
        "failed_no_runner",
        "refunded",
        "disputed",
        "note_added",
        "cancelled_by_admin",
        "dispute_resolved",
        "runner_reassigned",
        "redispatched",
      ],
      order_status: [
        "created",
        "vendor_pending",
        "vendor_accepted",
        "preparing",
        "ready_for_pickup",
        "runner_offered",
        "runner_accepted",
        "picked_up",
        "en_route",
        "delivered",
        "cancelled_by_customer",
        "cancelled_by_vendor",
        "failed_no_runner",
        "disputed",
        "cancelled_by_admin",
      ],
      order_type: ["vendor_order", "custom_errand", "diaspora"],
      payment_intent_status: [
        "pending",
        "processing",
        "authorized",
        "captured",
        "settled",
        "failed",
        "refunded",
        "partially_refunded",
        "disputed",
      ],
      payment_method: ["wallet", "card", "transfer", "cash"],
      payment_provider: [
        "paystack",
        "flutterwave",
        "stripe",
        "internal",
        "cash",
      ],
      payout_status: ["pending", "processing", "paid", "failed", "cancelled"],
      plan_audience: ["vendor", "runner"],
      referral_status: ["pending", "credited", "ineligible", "fraud_flagged"],
      runner_availability: [
        "offline",
        "online",
        "on_delivery",
        "break",
        "suspended",
      ],
      runner_grade: ["bronze", "silver", "gold", "platinum"],
      sub_status: [
        "trialing",
        "active",
        "past_due",
        "suspended",
        "cancelled",
        "expired",
      ],
      tx_status: ["pending", "completed", "failed", "reversed"],
      tx_type: [
        "fund",
        "spend",
        "tip",
        "payout",
        "refund",
        "referral_credit",
        "commission",
        "adjustment",
        "earning",
      ],
      vehicle_type: ["motorcycle", "bicycle", "car", "foot"],
      vendor_category: ["food", "groceries", "pharmacy", "other"],
      vendor_status: ["open", "closed", "suspended", "pending_review"],
    },
  },
} as const
