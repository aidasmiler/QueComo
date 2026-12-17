// Mirrors `supabase gen types` output for the public schema. Regenerate with npm run db:types.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      household_invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          expires_at: string;
          household_id: string;
          id: string;
          invited_by: string | null;
          revoked_at: string | null;
          token_hash: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      household_members: {
        Row: { household_id: string; joined_at: string; role: string; user_id: string };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'household_members_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      households: {
        Row: { created_at: string; created_by: string | null; id: string; name: string; updated_at: string };
        Insert: never;
        Update: { name?: string };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          display_name: string;
          id: string;
          locale: string;
          timezone: string;
          updated_at: string;
        };
        Insert: never;
        Update: { avatar_path?: string | null; display_name?: string; locale?: string; timezone?: string };
        Relationships: [];
      };
      recipe_categories: {
        Row: { color: string | null; created_at: string; household_id: string; icon: string | null; id: string; keywords: string[]; name: string };
        Insert: { color?: string | null; household_id: string; icon?: string | null; id?: string; keywords?: string[]; name: string };
        Update: { color?: string | null; icon?: string | null; keywords?: string[]; name?: string };
        Relationships: [];
      };
      recipe_category_links: {
        Row: { category_def_id: string | null; category_id: string | null; household_id: string; recipe_id: string };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'recipe_category_links_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_category_links_recipe_id_household_id_fkey';
            columns: ['recipe_id', 'household_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id', 'household_id'];
          },
        ];
      };
      recipe_ingredients: {
        Row: {
          household_id: string;
          id: string;
          name: string;
          optional: boolean;
          original_text: string;
          position: number;
          quantity: number | null;
          recipe_id: string;
          scalable: boolean;
          unit: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'recipe_ingredients_recipe_id_household_id_fkey';
            columns: ['recipe_id', 'household_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id', 'household_id'];
          },
        ];
      };
      recipe_steps: {
        Row: {
          body: string;
          household_id: string;
          id: string;
          position: number;
          recipe_id: string;
          timer_minutes: number | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'recipe_steps_recipe_id_household_id_fkey';
            columns: ['recipe_id', 'household_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id', 'household_id'];
          },
        ];
      };
      activity_routines: {
        Row: {
          activity_type: string;
          created_at: string;
          duration_minutes: number | null;
          id: string;
          intensity: string;
          name: string;
          notes: string | null;
          paused_from: string | null;
          start_time: string | null;
          updated_at: string;
          user_id: string;
          valid_from: string;
          valid_to: string | null;
          weekdays: number[];
        };
        Insert: {
          activity_type: string;
          duration_minutes?: number | null;
          intensity?: string;
          name: string;
          notes?: string | null;
          paused_from?: string | null;
          start_time?: string | null;
          valid_from: string;
          weekdays: number[];
        };
        Update: {
          paused_from?: string | null;
        };
        Relationships: [];
      };
      activity_overrides: {
        Row: {
          activity_type: string | null;
          created_at: string;
          duration_minutes: number | null;
          id: string;
          intensity: string | null;
          name: string | null;
          notes: string | null;
          occurrence_date: string | null;
          plan_date: string;
          routine_id: string | null;
          start_time: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          activity_type?: string | null;
          duration_minutes?: number | null;
          intensity?: string | null;
          name?: string | null;
          notes?: string | null;
          occurrence_date?: string | null;
          plan_date: string;
          routine_id?: string | null;
          start_time?: string | null;
          status: string;
        };
        Update: {
          activity_type?: string | null;
          duration_minutes?: number | null;
          intensity?: string | null;
          name?: string | null;
          notes?: string | null;
          plan_date?: string;
          start_time?: string | null;
          status?: string;
        };
        Relationships: [];
      };
      user_meal_times: {
        Row: {
          breakfast: string | null;
          dinner: string | null;
          lunch: string | null;
          snack: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          breakfast?: string | null;
          dinner?: string | null;
          lunch?: string | null;
          snack?: string | null;
        };
        Update: {
          breakfast?: string | null;
          dinner?: string | null;
          lunch?: string | null;
          snack?: string | null;
        };
        Relationships: [];
      };
      meal_plan_entries: {
        Row: {
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          kind: string;
          meal_slot: string;
          notes: string | null;
          plan_date: string;
          position: number;
          recipe_id: string | null;
          servings: number | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          household_id: string;
          kind: string;
          meal_slot: string;
          notes?: string | null;
          plan_date: string;
          position?: number;
          recipe_id?: string | null;
          servings?: number | null;
          title: string;
        };
        Update: {
          meal_slot?: string;
          notes?: string | null;
          plan_date?: string;
          position?: number;
          servings?: number | null;
          title?: string;
        };
        Relationships: [];
      };
      shopping_lists: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          date_from: string | null;
          date_to: string | null;
          excluded_entry_ids: string[];
          generated_at: string | null;
          household_id: string;
          id: string;
          title: string;
          updated_at: string;
        };
        Insert: { household_id: string; title: string };
        Update: { archived_at?: string | null; title?: string };
        Relationships: [];
      };
      shopping_list_items: {
        Row: {
          category: string;
          created_at: string;
          edited: boolean;
          generated_quantity: number | null;
          household_id: string;
          id: string;
          list_id: string;
          merge_key: string | null;
          name: string;
          note: string | null;
          origin: string;
          quantity: number | null;
          sources: Json;
          status: string;
          unit: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          category?: string;
          household_id: string;
          list_id: string;
          name: string;
          note?: string | null;
          quantity?: number | null;
          unit?: string | null;
        };
        Update: {
          category?: string;
          edited?: boolean;
          name?: string;
          note?: string | null;
          quantity?: number | null;
          status?: string;
          unit?: string | null;
        };
        Relationships: [];
      };
      recipe_import_drafts: {
        Row: {
          attempts: number;
          created_at: string;
          created_by: string | null;
          error: string | null;
          form: Json | null;
          household_id: string;
          id: string;
          method: string;
          original_text: string | null;
          source_url: string | null;
          status: string;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          error?: string | null;
          form?: Json | null;
          household_id: string;
          method: string;
          original_text?: string | null;
          source_url?: string | null;
          status?: string;
          title?: string | null;
        };
        Update: {
          attempts?: number;
          error?: string | null;
          form?: Json | null;
          original_text?: string | null;
          source_url?: string | null;
          status?: string;
          title?: string | null;
        };
        Relationships: [];
      };
      recipe_user_state: {
        Row: {
          favorite: boolean;
          rating: number | null;
          recipe_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: { favorite?: boolean; rating?: number | null; recipe_id: string; user_id?: string };
        Update: { favorite?: boolean; rating?: number | null };
        Relationships: [];
      };
      recipes: {
        Row: {
          active_minutes: number | null;
          archived_at: string | null;
          base_servings: number;
          created_at: string;
          created_by: string | null;
          description: string | null;
          difficulty: string | null;
          equipment_status: string;
          dismissed_suggestions: string[];
          freezing_notes: string | null;
          household_id: string;
          id: string;
          notes: string | null;
          passive_minutes: number | null;
          photo_path: string | null;
          photo_source_url: string | null;
          photo_url: string | null;
          reheating_notes: string | null;
          source_author: string | null;
          source_url: string | null;
          storage_notes: string | null;
          tags: string[];
          title: string;
          total_minutes: number | null;
          updated_at: string;
        };
        Insert: never;
        Update: {
          archived_at?: string | null;
          photo_path?: string | null;
          photo_source_url?: string | null;
          photo_url?: string | null;
        };
        Relationships: [];
      };
      category_definitions: {
        Row: { color: string; icon: string; id: string; name_en: string; name_es: string; position: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      tag_definitions: {
        Row: { id: string; name_en: string; name_es: string; position: number; tag_group: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      utensil_definitions: {
        Row: { common: boolean; id: string; name_en: string; name_es: string; position: number; utensil_group: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      household_tags: {
        Row: { created_at: string; household_id: string; id: string; keywords: string[]; name: string };
        Insert: { household_id: string; keywords?: string[]; name: string };
        Update: { keywords?: string[]; name?: string };
        Relationships: [];
      };
      household_utensils: {
        Row: { created_at: string; household_id: string; id: string; keywords: string[]; name: string };
        Insert: { household_id: string; keywords?: string[]; name: string };
        Update: { keywords?: string[]; name?: string };
        Relationships: [];
      };
      household_hidden_items: {
        Row: { household_id: string; item_id: string; kind: string };
        Insert: { household_id: string; item_id: string; kind: string };
        Update: never;
        Relationships: [];
      };
      household_utensil_availability: {
        Row: { created_at: string; household_id: string; household_utensil_id: string | null; id: string; utensil_def_id: string | null };
        Insert: { household_id: string; household_utensil_id?: string | null; utensil_def_id?: string | null };
        Update: never;
        Relationships: [];
      };
      household_kitchen: {
        Row: { configured_at: string; household_id: string };
        Insert: { household_id: string };
        Update: never;
        Relationships: [];
      };
      recipe_tag_links: {
        Row: { household_id: string; household_tag_id: string | null; id: string; recipe_id: string; tag_def_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [{ foreignKeyName: 'recipe_tag_links_recipe_id_household_id_fkey'; columns: ['recipe_id', 'household_id']; isOneToOne: false; referencedRelation: 'recipes'; referencedColumns: ['id', 'household_id'] }];
      };
      recipe_methods: {
        Row: { household_id: string; id: string; label: string | null; position: number; recipe_id: string };
        Insert: never;
        Update: never;
        Relationships: [{ foreignKeyName: 'recipe_methods_recipe_id_household_id_fkey'; columns: ['recipe_id', 'household_id']; isOneToOne: false; referencedRelation: 'recipes'; referencedColumns: ['id', 'household_id'] }];
      };
      recipe_method_utensils: {
        Row: { household_id: string; household_utensil_id: string | null; id: string; method_id: string; utensil_def_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [{ foreignKeyName: 'recipe_method_utensils_method_id_household_id_fkey'; columns: ['method_id', 'household_id']; isOneToOne: false; referencedRelation: 'recipe_methods'; referencedColumns: ['id', 'household_id'] }];
      };
      recipe_optional_utensils: {
        Row: { household_id: string; household_utensil_id: string | null; id: string; recipe_id: string; utensil_def_id: string | null };
        Insert: never;
        Update: never;
        Relationships: [{ foreignKeyName: 'recipe_optional_utensils_recipe_id_household_id_fkey'; columns: ['recipe_id', 'household_id']; isOneToOne: false; referencedRelation: 'recipes'; referencedColumns: ['id', 'household_id'] }];
      };
      recipe_cook_logs: {
        Row: {
          active_minutes: number | null;
          cooked_on: string;
          created_at: string;
          finished_at: string | null;
          household_id: string;
          id: string;
          method_position: number | null;
          notes: string | null;
          recipe_id: string;
          servings: number | null;
          source: string;
          started_at: string | null;
          total_minutes: number | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          active_minutes?: number | null;
          cooked_on?: string;
          household_id: string;
          method_position?: number | null;
          notes?: string | null;
          recipe_id: string;
          servings?: number | null;
          source?: string;
          started_at?: string | null;
          finished_at?: string | null;
          total_minutes?: number | null;
        };
        Update: {
          active_minutes?: number | null;
          cooked_on?: string;
          method_position?: number | null;
          notes?: string | null;
          servings?: number | null;
          started_at?: string | null;
          finished_at?: string | null;
          total_minutes?: number | null;
        };
        Relationships: [{ foreignKeyName: 'recipe_cook_logs_recipe_id_household_id_fkey'; columns: ['recipe_id', 'household_id']; isOneToOne: false; referencedRelation: 'recipes'; referencedColumns: ['id', 'household_id'] }];
      };
      user_dietary_preferences: {
        Row: {
          created_at: string;
          custom_label: string | null;
          id: string;
          kind: string;
          preset_key: string | null;
          user_id: string;
        };
        Insert: {
          custom_label?: string | null;
          id?: string;
          kind: string;
          preset_key?: string | null;
          user_id?: string;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      accept_household_invitation: { Args: { p_token: string }; Returns: string };
      create_household: { Args: { p_name: string }; Returns: string };
      create_household_invitation: {
        Args: { p_household_id: string };
        Returns: { expires_at: string; invitation_id: string; token: string }[];
      };
      delete_household: { Args: { p_household_id: string }; Returns: undefined };
      get_invitation_preview: {
        Args: { p_token: string };
        Returns: {
          already_member: boolean;
          household_name: string;
          invited_by_name: string | null;
          status: string;
        }[];
      };
      is_household_member: { Args: { p_household_id: string }; Returns: boolean };
      is_household_owner: { Args: { p_household_id: string }; Returns: boolean };
      leave_household: { Args: { p_household_id: string }; Returns: undefined };
      remove_household_member: { Args: { p_household_id: string; p_user_id: string }; Returns: undefined };
      save_imported_recipe: { Args: { p_draft_id: string; p_recipe: Json }; Returns: string };
      save_recipe: { Args: { p_recipe: Json }; Returns: string };
      revoke_household_invitation: { Args: { p_invitation_id: string }; Returns: undefined };
      shares_household_with: { Args: { p_user_id: string }; Returns: boolean };
      save_activity_routine: {
        Args: {
          p_id: string | null;
          p_today: string;
          p_name: string;
          p_activity_type: string;
          p_weekdays: number[];
          p_start_time: string | null;
          p_duration_minutes: number | null;
          p_intensity: string;
          p_notes: string | null;
          p_paused?: boolean;
        };
        Returns: string;
      };
      end_activity_routine: {
        Args: { p_id: string; p_today: string };
        Returns: undefined;
      };
      sync_shopping_list: {
        Args: {
          p_list_id: string;
          p_date_from: string;
          p_date_to: string;
          p_excluded: string[];
          p_items: Json;
        };
        Returns: Json;
      };
      transfer_household_ownership: {
        Args: { p_household_id: string; p_new_owner: string };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
