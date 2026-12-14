export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      account_metrics: {
        Row: {
          account_id: string;
          created_at: string;
          day: string;
          followers: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          created_at?: string;
          day: string;
          followers: number;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          day?: string;
          followers?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "account_metrics_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "account_metrics_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      api_keys: {
        Row: {
          created_at: string;
          id: string;
          key_hash: string;
          last_used_at: string | null;
          name: string;
          revoked_at: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          key_hash: string;
          last_used_at?: string | null;
          name: string;
          revoked_at?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          key_hash?: string;
          last_used_at?: string | null;
          name?: string;
          revoked_at?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "api_keys_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      app_settings: {
        Row: {
          allowed_email: string | null;
          id: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          allowed_email?: string | null;
          id?: boolean;
          updated_at?: string;
        };
        Update: {
          allowed_email?: string | null;
          id?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      avatar_versions: {
        Row: {
          avatar_id: string;
          created_at: string;
          note: string;
          profile: NonNullable<Json>;
          version: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_id: string;
          created_at?: string;
          note?: string;
          profile: NonNullable<Json>;
          version: number;
          workspace_id: string;
        };
        Update: {
          avatar_id?: string;
          created_at?: string;
          note?: string;
          profile?: NonNullable<Json>;
          version?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "avatar_versions_avatar_id_workspace_id_fkey";
            columns: ["avatar_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "avatars";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "avatar_versions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      avatars: {
        Row: {
          account_id: string | null;
          created_at: string;
          current_version: number;
          id: string;
          name: string;
          profile: NonNullable<Json>;
          studio: NonNullable<Json>;
          studio_step: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          created_at?: string;
          current_version?: number;
          id?: string;
          name: string;
          profile?: NonNullable<Json>;
          studio?: NonNullable<Json>;
          studio_step?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string | null;
          created_at?: string;
          current_version?: number;
          id?: string;
          name?: string;
          profile?: NonNullable<Json>;
          studio?: NonNullable<Json>;
          studio_step?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "avatars_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "avatars_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      board_cards: {
        Row: {
          id: string;
          position: number;
          production_id: string;
          scene_id: string | null;
          seconds: number;
          status: string;
          still_path: string | null;
          text: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          position: number;
          production_id: string;
          scene_id?: string | null;
          seconds: number;
          status?: string;
          still_path?: string | null;
          text?: string;
          workspace_id: string;
        };
        Update: {
          id?: string;
          position?: number;
          production_id?: string;
          scene_id?: string | null;
          seconds?: number;
          status?: string;
          still_path?: string | null;
          text?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "board_cards_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "board_cards_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      brand_assets: {
        Row: {
          brand_id: string;
          chosen: boolean;
          created_at: string;
          format: Database["public"]["Enums"]["brand_asset_format"];
          height: number | null;
          id: string;
          kind: Database["public"]["Enums"]["brand_asset_kind"];
          platform: string | null;
          storage_path: string;
          width: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          brand_id: string;
          chosen?: boolean;
          created_at?: string;
          format: Database["public"]["Enums"]["brand_asset_format"];
          height?: number | null;
          id?: string;
          kind: Database["public"]["Enums"]["brand_asset_kind"];
          platform?: string | null;
          storage_path: string;
          width?: number | null;
          workspace_id: string;
        };
        Update: {
          brand_id?: string;
          chosen?: boolean;
          created_at?: string;
          format?: Database["public"]["Enums"]["brand_asset_format"];
          height?: number | null;
          id?: string;
          kind?: Database["public"]["Enums"]["brand_asset_kind"];
          platform?: string | null;
          storage_path?: string;
          width?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_assets_brand_id_workspace_id_fkey";
            columns: ["brand_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "brands";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "brand_assets_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      brand_setup_steps: {
        Row: {
          attempt: number;
          brand_id: string;
          created_at: string;
          id: string;
          message: string | null;
          note: string | null;
          options: NonNullable<Json>;
          picked: Json | null;
          session_url: string | null;
          status: Database["public"]["Enums"]["brand_setup_status"];
          step: Database["public"]["Enums"]["brand_setup_step"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempt?: number;
          brand_id: string;
          created_at?: string;
          id?: string;
          message?: string | null;
          note?: string | null;
          options?: NonNullable<Json>;
          picked?: Json | null;
          session_url?: string | null;
          status?: Database["public"]["Enums"]["brand_setup_status"];
          step: Database["public"]["Enums"]["brand_setup_step"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          attempt?: number;
          brand_id?: string;
          created_at?: string;
          id?: string;
          message?: string | null;
          note?: string | null;
          options?: NonNullable<Json>;
          picked?: Json | null;
          session_url?: string | null;
          status?: Database["public"]["Enums"]["brand_setup_status"];
          step?: Database["public"]["Enums"]["brand_setup_step"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brand_setup_steps_brand_id_workspace_id_fkey";
            columns: ["brand_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "brands";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "brand_setup_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      brands: {
        Row: {
          created_at: string;
          id: string;
          idea: string;
          kit: NonNullable<Json>;
          kit_version: number;
          name: string;
          promise: string;
          updated_at: string;
          voice_key: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          idea?: string;
          kit?: NonNullable<Json>;
          kit_version?: number;
          name: string;
          promise?: string;
          updated_at?: string;
          voice_key?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          idea?: string;
          kit?: NonNullable<Json>;
          kit_version?: number;
          name?: string;
          promise?: string;
          updated_at?: string;
          voice_key?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "brands_voice_key_fkey";
            columns: ["voice_key"];
            isOneToOne: false;
            referencedRelation: "factory_voices";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "brands_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      content_uploads: {
        Row: {
          api_key_id: string;
          content_type: string;
          created_at: string;
          expires_at: string;
          file_name: string;
          id: string;
          storage_path: string;
          used_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          api_key_id: string;
          content_type: string;
          created_at?: string;
          expires_at: string;
          file_name: string;
          id: string;
          storage_path: string;
          used_at?: string | null;
          workspace_id: string;
        };
        Update: {
          api_key_id?: string;
          content_type?: string;
          created_at?: string;
          expires_at?: string;
          file_name?: string;
          id?: string;
          storage_path?: string;
          used_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "content_uploads_api_key_id_workspace_id_fkey";
            columns: ["api_key_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "api_keys";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "content_uploads_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_packs: {
        Row: {
          caption: string;
          checks: NonNullable<Json>;
          cover_path: string | null;
          cover_t_s: number | null;
          hashtags: string[];
          id: string;
          manifest: NonNullable<Json>;
          production_id: string;
          ready_at: string | null;
          version_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          caption?: string;
          checks?: NonNullable<Json>;
          cover_path?: string | null;
          cover_t_s?: number | null;
          hashtags?: string[];
          id?: string;
          manifest?: NonNullable<Json>;
          production_id: string;
          ready_at?: string | null;
          version_id: string;
          workspace_id: string;
        };
        Update: {
          caption?: string;
          checks?: NonNullable<Json>;
          cover_path?: string | null;
          cover_t_s?: number | null;
          hashtags?: string[];
          id?: string;
          manifest?: NonNullable<Json>;
          production_id?: string;
          ready_at?: string | null;
          version_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_packs_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "delivery_packs_version_id_production_id_workspace_id_fkey";
            columns: ["version_id", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "production_versions";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "delivery_packs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      factory_music: {
        Row: {
          artist: string;
          bpm: number | null;
          credit: string;
          key: string;
          licence: string;
          mood: string;
          sample_url: string;
          sort: number;
          source_url: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          artist: string;
          bpm?: number | null;
          credit: string;
          key: string;
          licence: string;
          mood?: string;
          sample_url: string;
          sort?: number;
          source_url: string;
          title: string;
        };
        Update: {
          artist?: string;
          bpm?: number | null;
          credit?: string;
          key?: string;
          licence?: string;
          mood?: string;
          sample_url?: string;
          sort?: number;
          source_url?: string;
          title?: string;
        };
        Relationships: [];
      };
      factory_settings: {
        Row: {
          cap_monthly_usd: number;
          cap_per_video_usd: number;
          created_at: string;
          default_face_model: string;
          default_mesh_model: string;
          enabled_mesh_models: string[];
          enabled_models: string[];
          fallback_face_model: string | null;
          fallback_mesh_model: string | null;
          step_modes: NonNullable<Json>;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          cap_monthly_usd?: number;
          cap_per_video_usd?: number;
          created_at?: string;
          default_face_model?: string;
          default_mesh_model?: string;
          enabled_mesh_models?: string[];
          enabled_models?: string[];
          fallback_face_model?: string | null;
          fallback_mesh_model?: string | null;
          step_modes?: NonNullable<Json>;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          cap_monthly_usd?: number;
          cap_per_video_usd?: number;
          created_at?: string;
          default_face_model?: string;
          default_mesh_model?: string;
          enabled_mesh_models?: string[];
          enabled_models?: string[];
          fallback_face_model?: string | null;
          fallback_mesh_model?: string | null;
          step_modes?: NonNullable<Json>;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "factory_settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      factory_tokens: {
        Row: {
          brand_id: string | null;
          created_at: string;
          expires_at: string;
          id: string;
          insights: boolean;
          last_used_at: string | null;
          production_id: string | null;
          revoked_at: string | null;
          routine_id: string | null;
          token_hash: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          brand_id?: string | null;
          created_at?: string;
          expires_at: string;
          id?: string;
          insights?: boolean;
          last_used_at?: string | null;
          production_id?: string | null;
          revoked_at?: string | null;
          routine_id?: string | null;
          token_hash: string;
          workspace_id: string;
        };
        Update: {
          brand_id?: string | null;
          created_at?: string;
          expires_at?: string;
          id?: string;
          insights?: boolean;
          last_used_at?: string | null;
          production_id?: string | null;
          revoked_at?: string | null;
          routine_id?: string | null;
          token_hash?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "factory_tokens_brand_fk";
            columns: ["brand_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "brands";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "factory_tokens_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "factory_tokens_routine_fk";
            columns: ["routine_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "factory_tokens_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      factory_usage: {
        Row: {
          cache_read_tokens: number;
          cache_write_tokens: number;
          created_at: string;
          input_tokens: number;
          model: string;
          output_tokens: number;
          production_id: string;
          session_id: string;
          step: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          cache_read_tokens?: number;
          cache_write_tokens?: number;
          created_at?: string;
          input_tokens?: number;
          model: string;
          output_tokens?: number;
          production_id: string;
          session_id: string;
          step?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          cache_read_tokens?: number;
          cache_write_tokens?: number;
          created_at?: string;
          input_tokens?: number;
          model?: string;
          output_tokens?: number;
          production_id?: string;
          session_id?: string;
          step?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "factory_usage_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "factory_usage_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      factory_voices: {
        Row: {
          credit: string;
          description: string;
          key: string;
          kind: string;
          label: string;
          licence: string;
          model: string | null;
          paid: boolean;
          provider: string;
          sample_text: string | null;
          sample_url: string | null;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          credit: string;
          description?: string;
          key: string;
          kind: string;
          label: string;
          licence: string;
          model?: string | null;
          paid?: boolean;
          provider?: string;
          sample_text?: string | null;
          sample_url?: string | null;
          sort?: number;
        };
        Update: {
          credit?: string;
          description?: string;
          key?: string;
          kind?: string;
          label?: string;
          licence?: string;
          model?: string | null;
          paid?: boolean;
          provider?: string;
          sample_text?: string | null;
          sample_url?: string | null;
          sort?: number;
        };
        Relationships: [];
      };
      fake_accounts: {
        Row: {
          account_id: string;
          created_at: string;
          failure_mode: string | null;
          failures_left: number | null;
          quota_limit: number;
          ready_after_checks: number;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          created_at?: string;
          failure_mode?: string | null;
          failures_left?: number | null;
          quota_limit?: number;
          ready_after_checks?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          created_at?: string;
          failure_mode?: string | null;
          failures_left?: number | null;
          quota_limit?: number;
          ready_after_checks?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fake_accounts_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "fake_accounts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      fake_containers: {
        Row: {
          account_id: string;
          caption: string;
          cover_url: string | null;
          created_at: string;
          id: string;
          media_id: string | null;
          permalink: string | null;
          published_at: string | null;
          status_checks: number;
          updated_at: string;
          video_url: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          caption?: string;
          cover_url?: string | null;
          created_at?: string;
          id: string;
          media_id?: string | null;
          permalink?: string | null;
          published_at?: string | null;
          status_checks?: number;
          updated_at?: string;
          video_url: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          caption?: string;
          cover_url?: string | null;
          created_at?: string;
          id?: string;
          media_id?: string | null;
          permalink?: string | null;
          published_at?: string | null;
          status_checks?: number;
          updated_at?: string;
          video_url?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fake_containers_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "fake_containers_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      gen_jobs: {
        Row: {
          avatar_id: string | null;
          completed_at: string | null;
          cost_usd: number | null;
          created_at: string;
          error: string | null;
          id: string;
          idempotency_key: string;
          input: NonNullable<Json>;
          kind: string;
          model: string;
          output_url: string | null;
          production_id: string | null;
          provider: string;
          provider_request_id: string | null;
          quote_usd: number;
          response_url: string | null;
          seconds: number;
          slot: string;
          status: Database["public"]["Enums"]["gen_job_status"];
          status_url: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_id?: string | null;
          completed_at?: string | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          idempotency_key: string;
          input?: NonNullable<Json>;
          kind?: string;
          model: string;
          output_url?: string | null;
          production_id?: string | null;
          provider: string;
          provider_request_id?: string | null;
          quote_usd: number;
          response_url?: string | null;
          seconds: number;
          slot: string;
          status?: Database["public"]["Enums"]["gen_job_status"];
          status_url?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          avatar_id?: string | null;
          completed_at?: string | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          idempotency_key?: string;
          input?: NonNullable<Json>;
          kind?: string;
          model?: string;
          output_url?: string | null;
          production_id?: string | null;
          provider?: string;
          provider_request_id?: string | null;
          quote_usd?: number;
          response_url?: string | null;
          seconds?: number;
          slot?: string;
          status?: Database["public"]["Enums"]["gen_job_status"];
          status_url?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gen_jobs_avatar_id_workspace_id_fkey";
            columns: ["avatar_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "avatars";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "gen_jobs_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "gen_jobs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      gen_keys: {
        Row: {
          created_at: string;
          key_enc: string;
          last4: string;
          provider: string;
          test_message: string | null;
          test_ok: boolean | null;
          tested_at: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          key_enc: string;
          last4: string;
          provider: string;
          test_message?: string | null;
          test_ok?: boolean | null;
          tested_at?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          key_enc?: string;
          last4?: string;
          provider?: string;
          test_message?: string | null;
          test_ok?: boolean | null;
          tested_at?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "gen_keys_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      hero_decisions: {
        Row: {
          budget_usd: number | null;
          choice: string;
          decided_at: string;
          hero_proposal_id: string;
          id: string;
          model: string | null;
          notes: string;
          reason: string;
          stage: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          budget_usd?: number | null;
          choice: string;
          decided_at?: string;
          hero_proposal_id: string;
          id?: string;
          model?: string | null;
          notes?: string;
          reason: string;
          stage: string;
          workspace_id: string;
        };
        Update: {
          budget_usd?: number | null;
          choice?: string;
          decided_at?: string;
          hero_proposal_id?: string;
          id?: string;
          model?: string | null;
          notes?: string;
          reason?: string;
          stage?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hero_decisions_hero_proposal_id_workspace_id_fkey";
            columns: ["hero_proposal_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "hero_proposals";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "hero_decisions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      hero_proposals: {
        Row: {
          comparison_stills: NonNullable<Json>;
          created_at: string;
          estimate_usd: number;
          id: string;
          input: NonNullable<Json>;
          object: string;
          on_screen: string;
          options: NonNullable<Json>;
          production_id: string;
          proposal_id: string;
          reason: string;
          scene: string;
          score: string;
          stage: string;
          status: string;
          stills: NonNullable<Json>;
          suggested_model: string | null;
          updated_at: string;
          why_generate: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          comparison_stills?: NonNullable<Json>;
          created_at?: string;
          estimate_usd?: number;
          id?: string;
          input?: NonNullable<Json>;
          object: string;
          on_screen?: string;
          options?: NonNullable<Json>;
          production_id: string;
          proposal_id: string;
          reason?: string;
          scene?: string;
          score?: string;
          stage?: string;
          status?: string;
          stills?: NonNullable<Json>;
          suggested_model?: string | null;
          updated_at?: string;
          why_generate?: string;
          workspace_id: string;
        };
        Update: {
          comparison_stills?: NonNullable<Json>;
          created_at?: string;
          estimate_usd?: number;
          id?: string;
          input?: NonNullable<Json>;
          object?: string;
          on_screen?: string;
          options?: NonNullable<Json>;
          production_id?: string;
          proposal_id?: string;
          reason?: string;
          scene?: string;
          score?: string;
          stage?: string;
          status?: string;
          stills?: NonNullable<Json>;
          suggested_model?: string | null;
          updated_at?: string;
          why_generate?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "hero_proposals_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "hero_proposals_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      insights_runs: {
        Row: {
          created_at: string;
          due: number;
          id: string;
          kind: string;
          message: string | null;
          session_url: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          due?: number;
          id?: string;
          kind: string;
          message?: string | null;
          session_url?: string | null;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          due?: number;
          id?: string;
          kind?: string;
          message?: string | null;
          session_url?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "insights_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      job_log: {
        Row: {
          account_id: string | null;
          at: string;
          id: number;
          kind: string;
          message: string | null;
          ok: boolean;
          post_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          at?: string;
          id?: never;
          kind: string;
          message?: string | null;
          ok: boolean;
          post_id?: string | null;
          workspace_id: string;
        };
        Update: {
          account_id?: string | null;
          at?: string;
          id?: never;
          kind?: string;
          message?: string | null;
          ok?: boolean;
          post_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "job_log_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "job_log_post_id_workspace_id_fkey";
            columns: ["post_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "job_log_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      media_assets: {
        Row: {
          bytes: number | null;
          cover_path: string | null;
          created_at: string;
          deleted_at: string | null;
          duration_s: number | null;
          height: number | null;
          id: string;
          recipe: Json | null;
          storage_path: string;
          thumbnail_path: string | null;
          updated_at: string;
          width: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          bytes?: number | null;
          cover_path?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          duration_s?: number | null;
          height?: number | null;
          id?: string;
          recipe?: Json | null;
          storage_path: string;
          thumbnail_path?: string | null;
          updated_at?: string;
          width?: number | null;
          workspace_id: string;
        };
        Update: {
          bytes?: number | null;
          cover_path?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          duration_s?: number | null;
          height?: number | null;
          id?: string;
          recipe?: Json | null;
          storage_path?: string;
          thumbnail_path?: string | null;
          updated_at?: string;
          width?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "media_assets_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      oauth_credentials: {
        Row: {
          access_token_enc: string;
          account_id: string;
          checked_at: string | null;
          created_at: string;
          expires_at: string | null;
          last_refreshed_at: string | null;
          refresh_claim_token: string | null;
          refresh_claimed_until: string | null;
          refresh_retry_at: string | null;
          refresh_token_enc: string | null;
          scopes: string[];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          access_token_enc: string;
          account_id: string;
          checked_at?: string | null;
          created_at?: string;
          expires_at?: string | null;
          last_refreshed_at?: string | null;
          refresh_claim_token?: string | null;
          refresh_claimed_until?: string | null;
          refresh_retry_at?: string | null;
          refresh_token_enc?: string | null;
          scopes?: string[];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          access_token_enc?: string;
          account_id?: string;
          checked_at?: string | null;
          created_at?: string;
          expires_at?: string | null;
          last_refreshed_at?: string | null;
          refresh_claim_token?: string | null;
          refresh_claimed_until?: string | null;
          refresh_retry_at?: string | null;
          refresh_token_enc?: string | null;
          scopes?: string[];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "oauth_credentials_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "oauth_credentials_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      oauth_states: {
        Row: {
          account_id: string | null;
          brand_id: string;
          created_at: string;
          expires_at: string;
          platform: Database["public"]["Enums"]["platform"];
          state: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          brand_id: string;
          created_at?: string;
          expires_at?: string;
          platform: Database["public"]["Enums"]["platform"];
          state: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string | null;
          brand_id?: string;
          created_at?: string;
          expires_at?: string;
          platform?: Database["public"]["Enums"]["platform"];
          state?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "oauth_states_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "oauth_states_brand_id_workspace_id_fkey";
            columns: ["brand_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "brands";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "oauth_states_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_video_days: {
        Row: {
          comments: number | null;
          comments_gain: number | null;
          day: string;
          likes: number | null;
          likes_gain: number | null;
          measured: boolean;
          saves: number | null;
          saves_gain: number | null;
          shares: number | null;
          shares_gain: number | null;
          taken_at: string;
          video_id: string;
          views: number | null;
          views_gain: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          comments?: number | null;
          comments_gain?: number | null;
          day: string;
          likes?: number | null;
          likes_gain?: number | null;
          measured?: boolean;
          saves?: number | null;
          saves_gain?: number | null;
          shares?: number | null;
          shares_gain?: number | null;
          taken_at?: string;
          video_id: string;
          views?: number | null;
          views_gain?: number | null;
          workspace_id: string;
        };
        Update: {
          comments?: number | null;
          comments_gain?: number | null;
          day?: string;
          likes?: number | null;
          likes_gain?: number | null;
          measured?: boolean;
          saves?: number | null;
          saves_gain?: number | null;
          shares?: number | null;
          shares_gain?: number | null;
          taken_at?: string;
          video_id?: string;
          views?: number | null;
          views_gain?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "platform_video_days_video_id_workspace_id_fkey";
            columns: ["video_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "platform_videos";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "platform_video_days_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_videos: {
        Row: {
          account_id: string;
          caption: string;
          comments: number | null;
          created_at: string;
          external_id: string;
          id: string;
          likes: number | null;
          permalink: string | null;
          platform: Database["public"]["Enums"]["platform"];
          post_id: string | null;
          published_at: string | null;
          reach: number | null;
          saves: number | null;
          shares: number | null;
          stats_at: string | null;
          thumbnail_url: string | null;
          updated_at: string;
          views: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          caption?: string;
          comments?: number | null;
          created_at?: string;
          external_id: string;
          id?: string;
          likes?: number | null;
          permalink?: string | null;
          platform: Database["public"]["Enums"]["platform"];
          post_id?: string | null;
          published_at?: string | null;
          reach?: number | null;
          saves?: number | null;
          shares?: number | null;
          stats_at?: string | null;
          thumbnail_url?: string | null;
          updated_at?: string;
          views?: number | null;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          caption?: string;
          comments?: number | null;
          created_at?: string;
          external_id?: string;
          id?: string;
          likes?: number | null;
          permalink?: string | null;
          platform?: Database["public"]["Enums"]["platform"];
          post_id?: string | null;
          published_at?: string | null;
          reach?: number | null;
          saves?: number | null;
          shares?: number | null;
          stats_at?: string | null;
          thumbnail_url?: string | null;
          updated_at?: string;
          views?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "platform_videos_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "platform_videos_post_id_workspace_id_fkey";
            columns: ["post_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "platform_videos_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      post_metrics: {
        Row: {
          comments: number | null;
          created_at: string;
          due_at: string;
          id: string;
          likes: number | null;
          missed: boolean;
          post_id: string;
          reach: number | null;
          saves: number | null;
          shares: number | null;
          stat_offset: Database["public"]["Enums"]["stat_offset"];
          taken_at: string | null;
          views: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          comments?: number | null;
          created_at?: string;
          due_at: string;
          id?: string;
          likes?: number | null;
          missed?: boolean;
          post_id: string;
          reach?: number | null;
          saves?: number | null;
          shares?: number | null;
          stat_offset: Database["public"]["Enums"]["stat_offset"];
          taken_at?: string | null;
          views?: number | null;
          workspace_id: string;
        };
        Update: {
          comments?: number | null;
          created_at?: string;
          due_at?: string;
          id?: string;
          likes?: number | null;
          missed?: boolean;
          post_id?: string;
          reach?: number | null;
          saves?: number | null;
          shares?: number | null;
          stat_offset?: Database["public"]["Enums"]["stat_offset"];
          taken_at?: string | null;
          views?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "post_metrics_post_id_workspace_id_fkey";
            columns: ["post_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "post_metrics_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      post_readings: {
        Row: {
          age: string;
          created_at: string;
          hypotheses: string[];
          id: string;
          observed: string[];
          post_id: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          age: string;
          created_at?: string;
          hypotheses?: string[];
          id?: string;
          observed?: string[];
          post_id: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          age?: string;
          created_at?: string;
          hypotheses?: string[];
          id?: string;
          observed?: string[];
          post_id?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "post_readings_post_id_age_workspace_id_fkey";
            columns: ["post_id", "age", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "post_snapshots";
            referencedColumns: ["post_id", "age", "workspace_id"];
          },
          {
            foreignKeyName: "post_readings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      post_snapshots: {
        Row: {
          age: string;
          avg_watch_s: number | null;
          captured_at: string;
          comments: number | null;
          created_at: string;
          follows: number | null;
          id: string;
          likes: number | null;
          post_id: string;
          published_at: string;
          reach: number | null;
          saves: number | null;
          shares: number | null;
          skip_rate: number | null;
          video_id: string | null;
          views: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          age: string;
          avg_watch_s?: number | null;
          captured_at: string;
          comments?: number | null;
          created_at?: string;
          follows?: number | null;
          id?: string;
          likes?: number | null;
          post_id: string;
          published_at: string;
          reach?: number | null;
          saves?: number | null;
          shares?: number | null;
          skip_rate?: number | null;
          video_id?: string | null;
          views?: number | null;
          workspace_id: string;
        };
        Update: {
          age?: string;
          avg_watch_s?: number | null;
          captured_at?: string;
          comments?: number | null;
          created_at?: string;
          follows?: number | null;
          id?: string;
          likes?: number | null;
          post_id?: string;
          published_at?: string;
          reach?: number | null;
          saves?: number | null;
          shares?: number | null;
          skip_rate?: number | null;
          video_id?: string | null;
          views?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "post_snapshots_post_id_workspace_id_fkey";
            columns: ["post_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "post_snapshots_video_id_workspace_id_fkey";
            columns: ["video_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "platform_videos";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "post_snapshots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      posts: {
        Row: {
          account_id: string;
          attempts: number;
          caption: string;
          claim_token: string | null;
          claimed_until: string | null;
          container_created_at: string | null;
          container_id: string | null;
          created_at: string;
          id: string;
          is_ai_generated: boolean;
          last_error: string | null;
          media_id: string;
          media_ig_id: string | null;
          next_attempt_at: string | null;
          permalink: string | null;
          published_at: string | null;
          queue_position: number | null;
          scheduled_at: string | null;
          status: Database["public"]["Enums"]["post_status"];
          tags: string[];
          timing: Database["public"]["Enums"]["post_timing"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          attempts?: number;
          caption?: string;
          claim_token?: string | null;
          claimed_until?: string | null;
          container_created_at?: string | null;
          container_id?: string | null;
          created_at?: string;
          id?: string;
          is_ai_generated?: boolean;
          last_error?: string | null;
          media_id: string;
          media_ig_id?: string | null;
          next_attempt_at?: string | null;
          permalink?: string | null;
          published_at?: string | null;
          queue_position?: number | null;
          scheduled_at?: string | null;
          status?: Database["public"]["Enums"]["post_status"];
          tags?: string[];
          timing?: Database["public"]["Enums"]["post_timing"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          attempts?: number;
          caption?: string;
          claim_token?: string | null;
          claimed_until?: string | null;
          container_created_at?: string | null;
          container_id?: string | null;
          created_at?: string;
          id?: string;
          is_ai_generated?: boolean;
          last_error?: string | null;
          media_id?: string;
          media_ig_id?: string | null;
          next_attempt_at?: string | null;
          permalink?: string | null;
          published_at?: string | null;
          queue_position?: number | null;
          scheduled_at?: string | null;
          status?: Database["public"]["Enums"]["post_status"];
          tags?: string[];
          timing?: Database["public"]["Enums"]["post_timing"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "posts_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "posts_media_id_workspace_id_fkey";
            columns: ["media_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "posts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      production_events: {
        Row: {
          actor: string;
          created_at: string;
          id: string;
          intent: string;
          production_id: string;
          session_url: string | null;
          step: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor: string;
          created_at?: string;
          id?: string;
          intent: string;
          production_id: string;
          session_url?: string | null;
          step?: string | null;
          workspace_id: string;
        };
        Update: {
          actor?: string;
          created_at?: string;
          id?: string;
          intent?: string;
          production_id?: string;
          session_url?: string | null;
          step?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "production_events_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "production_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      production_reworks: {
        Row: {
          created_at: string;
          id: string;
          note: string;
          production_id: string;
          quote_usd: number;
          ref: string | null;
          status: string;
          target: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          note?: string;
          production_id: string;
          quote_usd?: number;
          ref?: string | null;
          status?: string;
          target: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          note?: string;
          production_id?: string;
          quote_usd?: number;
          ref?: string | null;
          status?: string;
          target?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "production_reworks_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "production_reworks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      production_step_runs: {
        Row: {
          created_at: string;
          finished_at: string | null;
          id: string;
          kind: string;
          outcome: string;
          production_id: string;
          reason: string | null;
          started_at: string;
          step: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          finished_at?: string | null;
          id?: string;
          kind: string;
          outcome?: string;
          production_id: string;
          reason?: string | null;
          started_at: string;
          step: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          finished_at?: string | null;
          id?: string;
          kind?: string;
          outcome?: string;
          production_id?: string;
          reason?: string | null;
          started_at?: string;
          step?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "production_step_runs_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "production_step_runs_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      production_steps: {
        Row: {
          attempt: number;
          created_at: string;
          finished_at: string | null;
          message: string | null;
          output: NonNullable<Json>;
          production_id: string;
          progress: number;
          session_id: string | null;
          session_url: string | null;
          started_at: string | null;
          status: Database["public"]["Enums"]["factory_step_status"];
          step: Database["public"]["Enums"]["factory_step"];
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempt?: number;
          created_at?: string;
          finished_at?: string | null;
          message?: string | null;
          output?: NonNullable<Json>;
          production_id: string;
          progress?: number;
          session_id?: string | null;
          session_url?: string | null;
          started_at?: string | null;
          status?: Database["public"]["Enums"]["factory_step_status"];
          step: Database["public"]["Enums"]["factory_step"];
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          attempt?: number;
          created_at?: string;
          finished_at?: string | null;
          message?: string | null;
          output?: NonNullable<Json>;
          production_id?: string;
          progress?: number;
          session_id?: string | null;
          session_url?: string | null;
          started_at?: string | null;
          status?: Database["public"]["Enums"]["factory_step_status"];
          step?: Database["public"]["Enums"]["factory_step"];
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "production_steps_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "production_steps_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      production_versions: {
        Row: {
          batch_id: string | null;
          bytes: number | null;
          contact_sheet_path: string | null;
          created_at: string;
          duration_s: number | null;
          fps: number | null;
          git_sha: string;
          height: number | null;
          id: string;
          intent: string;
          loudness_lufs: number | null;
          made_by: string;
          media_id: string | null;
          number: number;
          production_id: string;
          proxy_path: string | null;
          pruned_at: string | null;
          qa: Json | null;
          revisions: Json | null;
          self_review: Json | null;
          stills: NonNullable<Json>;
          true_peak_db: number | null;
          visual_score: Json | null;
          width: number | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          bytes?: number | null;
          contact_sheet_path?: string | null;
          created_at?: string;
          duration_s?: number | null;
          fps?: number | null;
          git_sha: string;
          height?: number | null;
          id?: string;
          intent?: string;
          loudness_lufs?: number | null;
          made_by: string;
          media_id?: string | null;
          number: number;
          production_id: string;
          proxy_path?: string | null;
          pruned_at?: string | null;
          qa?: Json | null;
          revisions?: Json | null;
          self_review?: Json | null;
          stills?: NonNullable<Json>;
          true_peak_db?: number | null;
          visual_score?: Json | null;
          width?: number | null;
          workspace_id: string;
        };
        Update: {
          batch_id?: string | null;
          bytes?: number | null;
          contact_sheet_path?: string | null;
          created_at?: string;
          duration_s?: number | null;
          fps?: number | null;
          git_sha?: string;
          height?: number | null;
          id?: string;
          intent?: string;
          loudness_lufs?: number | null;
          made_by?: string;
          media_id?: string | null;
          number?: number;
          production_id?: string;
          proxy_path?: string | null;
          pruned_at?: string | null;
          qa?: Json | null;
          revisions?: Json | null;
          self_review?: Json | null;
          stills?: NonNullable<Json>;
          true_peak_db?: number | null;
          visual_score?: Json | null;
          width?: number | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "production_versions_batch_id_production_id_workspace_id_fkey";
            columns: ["batch_id", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "review_batches";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "production_versions_media_id_workspace_id_fkey";
            columns: ["media_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "production_versions_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "production_versions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      productions: {
        Row: {
          account_id: string | null;
          avatar_id: string | null;
          avatar_version: number | null;
          board_approved_at: string | null;
          board_rev: number;
          caption: string | null;
          caption_options: NonNullable<Json>;
          compare_styles: boolean;
          created_at: string;
          face_model: string | null;
          genre: string | null;
          id: string;
          idea: string;
          media_id: string | null;
          music_key: string | null;
          post_id: string | null;
          project_slug: string | null;
          remake_of: string | null;
          routine_id: string | null;
          run_mode: string;
          script: Json | null;
          session_id: string | null;
          session_url: string | null;
          status: Database["public"]["Enums"]["production_status"];
          step_modes: NonNullable<Json>;
          style: string | null;
          style_candidates: string[];
          tags: string[];
          title: string;
          updated_at: string;
          use_avatar: boolean;
          voice_key: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id?: string | null;
          avatar_id?: string | null;
          avatar_version?: number | null;
          board_approved_at?: string | null;
          board_rev?: number;
          caption?: string | null;
          caption_options?: NonNullable<Json>;
          compare_styles?: boolean;
          created_at?: string;
          face_model?: string | null;
          genre?: string | null;
          id?: string;
          idea?: string;
          media_id?: string | null;
          music_key?: string | null;
          post_id?: string | null;
          project_slug?: string | null;
          remake_of?: string | null;
          routine_id?: string | null;
          run_mode?: string;
          script?: Json | null;
          session_id?: string | null;
          session_url?: string | null;
          status?: Database["public"]["Enums"]["production_status"];
          step_modes?: NonNullable<Json>;
          style?: string | null;
          style_candidates?: string[];
          tags?: string[];
          title?: string;
          updated_at?: string;
          use_avatar?: boolean;
          voice_key?: string | null;
          workspace_id: string;
        };
        Update: {
          account_id?: string | null;
          avatar_id?: string | null;
          avatar_version?: number | null;
          board_approved_at?: string | null;
          board_rev?: number;
          caption?: string | null;
          caption_options?: NonNullable<Json>;
          compare_styles?: boolean;
          created_at?: string;
          face_model?: string | null;
          genre?: string | null;
          id?: string;
          idea?: string;
          media_id?: string | null;
          music_key?: string | null;
          post_id?: string | null;
          project_slug?: string | null;
          remake_of?: string | null;
          routine_id?: string | null;
          run_mode?: string;
          script?: Json | null;
          session_id?: string | null;
          session_url?: string | null;
          status?: Database["public"]["Enums"]["production_status"];
          step_modes?: NonNullable<Json>;
          style?: string | null;
          style_candidates?: string[];
          tags?: string[];
          title?: string;
          updated_at?: string;
          use_avatar?: boolean;
          voice_key?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "productions_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "productions_avatar_id_workspace_id_fkey";
            columns: ["avatar_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "avatars";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "productions_media_id_workspace_id_fkey";
            columns: ["media_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "media_assets";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "productions_music_key_fkey";
            columns: ["music_key"];
            isOneToOne: false;
            referencedRelation: "factory_music";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "productions_post_id_workspace_id_fkey";
            columns: ["post_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "productions_remake_of_workspace_id_fkey";
            columns: ["remake_of", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "productions_routine_fk";
            columns: ["routine_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "productions_voice_key_fkey";
            columns: ["voice_key"];
            isOneToOne: false;
            referencedRelation: "factory_voices";
            referencedColumns: ["key"];
          },
          {
            foreignKeyName: "productions_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      review_batches: {
        Row: {
          answered_by_version: string | null;
          id: string;
          production_id: string;
          sent_at: string;
          session_id: string | null;
          session_url: string | null;
          status: string;
          version_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_by_version?: string | null;
          id?: string;
          production_id: string;
          sent_at?: string;
          session_id?: string | null;
          session_url?: string | null;
          status?: string;
          version_id: string;
          workspace_id: string;
        };
        Update: {
          answered_by_version?: string | null;
          id?: string;
          production_id?: string;
          sent_at?: string;
          session_id?: string | null;
          session_url?: string | null;
          status?: string;
          version_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "review_batches_answered_by_version_production_id_workspace_fkey";
            columns: ["answered_by_version", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "production_versions";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "review_batches_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "review_batches_version_id_production_id_workspace_id_fkey";
            columns: ["version_id", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "production_versions";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "review_batches_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      review_notes: {
        Row: {
          answered_in_version: string | null;
          batch_id: string | null;
          box: Json | null;
          created_at: string;
          crop_path: string | null;
          frame: number | null;
          id: string;
          kind: string;
          number: number;
          production_id: string;
          reply: string | null;
          status: string;
          t_s: number | null;
          text: string;
          updated_at: string;
          version_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_in_version?: string | null;
          batch_id?: string | null;
          box?: Json | null;
          created_at?: string;
          crop_path?: string | null;
          frame?: number | null;
          id?: string;
          kind: string;
          number: number;
          production_id: string;
          reply?: string | null;
          status?: string;
          t_s?: number | null;
          text: string;
          updated_at?: string;
          version_id: string;
          workspace_id: string;
        };
        Update: {
          answered_in_version?: string | null;
          batch_id?: string | null;
          box?: Json | null;
          created_at?: string;
          crop_path?: string | null;
          frame?: number | null;
          id?: string;
          kind?: string;
          number?: number;
          production_id?: string;
          reply?: string | null;
          status?: string;
          t_s?: number | null;
          text?: string;
          updated_at?: string;
          version_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "review_notes_answered_in_version_production_id_workspace_i_fkey";
            columns: ["answered_in_version", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "production_versions";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "review_notes_batch_id_production_id_workspace_id_fkey";
            columns: ["batch_id", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "review_batches";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "review_notes_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "review_notes_version_id_production_id_workspace_id_fkey";
            columns: ["version_id", "production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "production_versions";
            referencedColumns: ["id", "production_id", "workspace_id"];
          },
          {
            foreignKeyName: "review_notes_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      routine_accounts: {
        Row: {
          account_id: string;
          routine_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          routine_id: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          routine_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routine_accounts_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routine_accounts_routine_id_workspace_id_fkey";
            columns: ["routine_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routine_accounts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      routine_slots: {
        Row: {
          account_id: string;
          brief: Json | null;
          build_at: string;
          created_at: string;
          id: string;
          message: string | null;
          position: number;
          post_at: string;
          post_id: string | null;
          production_id: string | null;
          retries: number;
          routine_id: string;
          status: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_id: string;
          brief?: Json | null;
          build_at: string;
          created_at?: string;
          id?: string;
          message?: string | null;
          position: number;
          post_at: string;
          post_id?: string | null;
          production_id?: string | null;
          retries?: number;
          routine_id: string;
          status?: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          account_id?: string;
          brief?: Json | null;
          build_at?: string;
          created_at?: string;
          id?: string;
          message?: string | null;
          position?: number;
          post_at?: string;
          post_id?: string | null;
          production_id?: string | null;
          retries?: number;
          routine_id?: string;
          status?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routine_slots_account_id_workspace_id_fkey";
            columns: ["account_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "social_accounts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routine_slots_post_id_workspace_id_fkey";
            columns: ["post_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routine_slots_production_id_workspace_id_fkey";
            columns: ["production_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "productions";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routine_slots_routine_id_workspace_id_fkey";
            columns: ["routine_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routine_slots_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      routine_templates: {
        Row: {
          config: NonNullable<Json>;
          created_at: string;
          description: string;
          id: string;
          name: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          config?: NonNullable<Json>;
          created_at?: string;
          description?: string;
          id?: string;
          name: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          config?: NonNullable<Json>;
          created_at?: string;
          description?: string;
          id?: string;
          name?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routine_templates_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      routines: {
        Row: {
          approval: string;
          approved_at: string | null;
          budget_usd: number | null;
          config: NonNullable<Json>;
          created_at: string;
          ends_at: string;
          id: string;
          lead_minutes: number;
          max_parallel: number;
          name: string;
          plan_message: string | null;
          plan_session_url: string | null;
          planned_at: string | null;
          posts_per_day: number;
          starts_at: string;
          status: string;
          tags: string[];
          template_id: string | null;
          updated_at: string;
          window_end: string;
          window_start: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          approval?: string;
          approved_at?: string | null;
          budget_usd?: number | null;
          config?: NonNullable<Json>;
          created_at?: string;
          ends_at: string;
          id?: string;
          lead_minutes?: number;
          max_parallel?: number;
          name: string;
          plan_message?: string | null;
          plan_session_url?: string | null;
          planned_at?: string | null;
          posts_per_day: number;
          starts_at: string;
          status?: string;
          tags?: string[];
          template_id?: string | null;
          updated_at?: string;
          window_end?: string;
          window_start?: string;
          workspace_id: string;
        };
        Update: {
          approval?: string;
          approved_at?: string | null;
          budget_usd?: number | null;
          config?: NonNullable<Json>;
          created_at?: string;
          ends_at?: string;
          id?: string;
          lead_minutes?: number;
          max_parallel?: number;
          name?: string;
          plan_message?: string | null;
          plan_session_url?: string | null;
          planned_at?: string | null;
          posts_per_day?: number;
          starts_at?: string;
          status?: string;
          tags?: string[];
          template_id?: string | null;
          updated_at?: string;
          window_end?: string;
          window_start?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routines_template_id_workspace_id_fkey";
            columns: ["template_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "routine_templates";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "routines_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      scheduler_status: {
        Row: {
          id: boolean;
          last_summary: Json | null;
          last_tick_at: string | null;
          last_tick_ms: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: boolean;
          last_summary?: Json | null;
          last_tick_at?: string | null;
          last_tick_ms?: number | null;
          updated_at?: string;
        };
        Update: {
          id?: boolean;
          last_summary?: Json | null;
          last_tick_at?: string | null;
          last_tick_ms?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      settings: {
        Row: {
          clock_override: string | null;
          created_at: string;
          timezone: string | null;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          clock_override?: string | null;
          created_at?: string;
          timezone?: string | null;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          clock_override?: string | null;
          created_at?: string;
          timezone?: string | null;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "settings_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: true;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      social_accounts: {
        Row: {
          ai_bio_done: boolean;
          ai_label_done: boolean;
          brand_id: string;
          created_at: string;
          description: string;
          face_model: string | null;
          followers: number | null;
          handle: string;
          id: string;
          platform: Database["public"]["Enums"]["platform"];
          platform_user_id: string | null;
          profile_url: string | null;
          slots: string[];
          status: Database["public"]["Enums"]["account_status"];
          status_reason: string | null;
          tags: string[];
          updated_at: string;
          vault_url: string | null;
          videos_retry_at: string | null;
          videos_synced_at: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          ai_bio_done?: boolean;
          ai_label_done?: boolean;
          brand_id: string;
          created_at?: string;
          description?: string;
          face_model?: string | null;
          followers?: number | null;
          handle: string;
          id?: string;
          platform: Database["public"]["Enums"]["platform"];
          platform_user_id?: string | null;
          profile_url?: string | null;
          slots?: string[];
          status?: Database["public"]["Enums"]["account_status"];
          status_reason?: string | null;
          tags?: string[];
          updated_at?: string;
          vault_url?: string | null;
          videos_retry_at?: string | null;
          videos_synced_at?: string | null;
          workspace_id: string;
        };
        Update: {
          ai_bio_done?: boolean;
          ai_label_done?: boolean;
          brand_id?: string;
          created_at?: string;
          description?: string;
          face_model?: string | null;
          followers?: number | null;
          handle?: string;
          id?: string;
          platform?: Database["public"]["Enums"]["platform"];
          platform_user_id?: string | null;
          profile_url?: string | null;
          slots?: string[];
          status?: Database["public"]["Enums"]["account_status"];
          status_reason?: string | null;
          tags?: string[];
          updated_at?: string;
          vault_url?: string | null;
          videos_retry_at?: string | null;
          videos_synced_at?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "social_accounts_brand_id_workspace_id_fkey";
            columns: ["brand_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "brands";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "social_accounts_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["workspace_kind"];
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: Database["public"]["Enums"]["workspace_kind"];
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["workspace_kind"];
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_refresh: {
        Args: {
          p_lease_seconds?: number;
          p_limit: number;
          p_min_age_seconds: number;
          p_platforms: Database["public"]["Enums"]["platform"][];
          p_window_seconds: number;
          p_workspace_ids?: string[];
        };
        Returns: {
          account_id: string;
          claim_token: string;
          workspace_id: string;
        }[];
      };
      claim_work: {
        Args: {
          p_kind: string;
          p_lease_seconds?: number;
          p_limit: number;
          p_platforms: Database["public"]["Enums"]["platform"][];
          p_workspace_ids?: string[];
        };
        Returns: {
          claim_token: string;
          post_id: string;
          workspace_id: string;
        }[];
      };
      is_allowed_user: { Args: Record<PropertyKey, never>; Returns: boolean };
      move_post: {
        Args: {
          p_account_id: string;
          p_post_id: string;
          p_queue_position?: number;
          p_renumber?: Json;
          p_scheduled_at?: string;
          p_status: Database["public"]["Enums"]["post_status"];
          p_timing: Database["public"]["Enums"]["post_timing"];
          p_workspace_id: string;
        };
        Returns: string;
      };
      reset_sandbox: { Args: Record<PropertyKey, never>; Returns: undefined };
      schedule_tick: { Args: Record<PropertyKey, never>; Returns: string };
      tracking_daily: {
        Args: { p_from: string; p_to: string; p_workspace_id: string };
        Returns: {
          account_id: string;
          comments: number;
          day: string;
          likes: number;
          routine_id: string;
          saves: number;
          shares: number;
          views: number;
        }[];
      };
      tracking_posts: {
        Args: { p_from: string; p_to: string; p_tz: string; p_workspace_id: string };
        Returns: {
          account_id: string;
          day: string;
          posts: number;
          routine_id: string;
        }[];
      };
      tracking_video_costs: {
        Args: { p_workspace_id: string };
        Returns: {
          fix_seconds: number;
          post_id: string;
          production_id: string;
          render_attempts: number;
          routine_id: string;
          spend_usd: number;
          total_seconds: number;
        }[];
      };
      tracking_video_gains: {
        Args: { p_from: string; p_to: string; p_workspace_id: string };
        Returns: {
          best_day: string;
          best_views: number;
          likes: number;
          video_id: string;
          views: number;
        }[];
      };
      tracking_video_routines: {
        Args: { p_workspace_id: string };
        Returns: {
          routine_id: string;
          video_id: string;
        }[];
      };
      tracking_video_tokens: {
        Args: { p_workspace_id: string };
        Returns: {
          cache_read_tokens: number;
          cache_write_tokens: number;
          input_tokens: number;
          output_tokens: number;
          post_id: string;
          production_id: string;
          sessions: number;
        }[];
      };
      unschedule_tick: { Args: Record<PropertyKey, never>; Returns: string };
      valid_slots: { Args: { slots: string[] }; Returns: boolean };
    };
    Enums: {
      account_status: "ready" | "needs_attention" | "not_connected";
      brand_asset_format: "svg" | "png";
      brand_asset_kind: "logo" | "profile_picture" | "banner";
      brand_setup_status: "pending" | "running" | "waiting" | "approved" | "failed";
      brand_setup_step: "name" | "palette" | "type" | "logo" | "voice" | "rules" | "profiles";
      factory_step: "idea" | "script" | "style" | "visuals" | "face_quote" | "render";
      factory_step_status: "pending" | "running" | "waiting" | "approved" | "failed" | "skipped";
      gen_job_status: "queued" | "running" | "completed" | "failed";
      platform: "instagram" | "fake";
      post_status: "queued" | "publishing" | "published" | "failed" | "paused" | "removed";
      post_timing: "queue" | "pinned";
      production_status: "draft" | "running" | "waiting" | "ready" | "scheduled" | "failed";
      stat_offset: "1h" | "6h" | "24h" | "48h" | "7d";
      workspace_kind: "live" | "sandbox";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      account_status: ["ready", "needs_attention", "not_connected"],
      brand_asset_format: ["svg", "png"],
      brand_asset_kind: ["logo", "profile_picture", "banner"],
      brand_setup_status: ["pending", "running", "waiting", "approved", "failed"],
      brand_setup_step: ["name", "palette", "type", "logo", "voice", "rules", "profiles"],
      factory_step: ["idea", "script", "style", "visuals", "face_quote", "render"],
      factory_step_status: ["pending", "running", "waiting", "approved", "failed", "skipped"],
      gen_job_status: ["queued", "running", "completed", "failed"],
      platform: ["instagram", "fake"],
      post_status: ["queued", "publishing", "published", "failed", "paused", "removed"],
      post_timing: ["queue", "pinned"],
      production_status: ["draft", "running", "waiting", "ready", "scheduled", "failed"],
      stat_offset: ["1h", "6h", "24h", "48h", "7d"],
      workspace_kind: ["live", "sandbox"],
    },
  },
} as const;
