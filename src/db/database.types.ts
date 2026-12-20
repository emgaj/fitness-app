export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      day_proposals: {
        Row: {
          alt_1_video_id: string | null;
          alt_2_video_id: string | null;
          created_at: string;
          generated_at: string;
          intensity: Database["public"]["Enums"]["workout_intensity"];
          local_date: string;
          moved_from: string | null;
          origin: string;
          pick_video_id: string;
          rest_reason: string | null;
          type: Database["public"]["Enums"]["workout_type"];
          user_id: string;
        };
        Insert: {
          alt_1_video_id?: string | null;
          alt_2_video_id?: string | null;
          created_at?: string;
          generated_at?: string;
          intensity: Database["public"]["Enums"]["workout_intensity"];
          local_date: string;
          moved_from?: string | null;
          origin?: string;
          pick_video_id: string;
          rest_reason?: string | null;
          type: Database["public"]["Enums"]["workout_type"];
          user_id: string;
        };
        Update: {
          alt_1_video_id?: string | null;
          alt_2_video_id?: string | null;
          created_at?: string;
          generated_at?: string;
          intensity?: Database["public"]["Enums"]["workout_intensity"];
          local_date?: string;
          moved_from?: string | null;
          origin?: string;
          pick_video_id?: string;
          rest_reason?: string | null;
          type?: Database["public"]["Enums"]["workout_type"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "day_proposals_alt_1_video_id_fkey";
            columns: ["alt_1_video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "day_proposals_alt_2_video_id_fkey";
            columns: ["alt_2_video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "day_proposals_pick_video_id_fkey";
            columns: ["pick_video_id"];
            isOneToOne: false;
            referencedRelation: "videos";
            referencedColumns: ["id"];
          },
        ];
      };
      own_workouts: {
        Row: {
          created_at: string;
          intensity: Database["public"]["Enums"]["workout_intensity"];
          local_date: string;
          logged_at: string;
          type: Database["public"]["Enums"]["workout_type"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          intensity: Database["public"]["Enums"]["workout_intensity"];
          local_date: string;
          logged_at?: string;
          type: Database["public"]["Enums"]["workout_type"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          intensity?: Database["public"]["Enums"]["workout_intensity"];
          local_date?: string;
          logged_at?: string;
          type?: Database["public"]["Enums"]["workout_type"];
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          activity_last_month: Database["public"]["Enums"]["survey_activity_level"] | null;
          age_band: Database["public"]["Enums"]["survey_age_band"] | null;
          cardio_experience: Database["public"]["Enums"]["survey_experience"] | null;
          created_at: string;
          goal: Database["public"]["Enums"]["survey_goal"] | null;
          id: string;
          impact_allowed: boolean | null;
          intense_days: Database["public"]["Enums"]["weekday"][] | null;
          preferred_trainers: string[] | null;
          session_minutes: Database["public"]["Enums"]["survey_session_minutes"] | null;
          strength_experience: Database["public"]["Enums"]["survey_experience"] | null;
          survey_completed_at: string | null;
          survey_version: number | null;
          timezone: string | null;
          training_days: Database["public"]["Enums"]["weekday"][] | null;
          updated_at: string;
        };
        Insert: {
          activity_last_month?: Database["public"]["Enums"]["survey_activity_level"] | null;
          age_band?: Database["public"]["Enums"]["survey_age_band"] | null;
          cardio_experience?: Database["public"]["Enums"]["survey_experience"] | null;
          created_at?: string;
          goal?: Database["public"]["Enums"]["survey_goal"] | null;
          id: string;
          impact_allowed?: boolean | null;
          intense_days?: Database["public"]["Enums"]["weekday"][] | null;
          preferred_trainers?: string[] | null;
          session_minutes?: Database["public"]["Enums"]["survey_session_minutes"] | null;
          strength_experience?: Database["public"]["Enums"]["survey_experience"] | null;
          survey_completed_at?: string | null;
          survey_version?: number | null;
          timezone?: string | null;
          training_days?: Database["public"]["Enums"]["weekday"][] | null;
          updated_at?: string;
        };
        Update: {
          activity_last_month?: Database["public"]["Enums"]["survey_activity_level"] | null;
          age_band?: Database["public"]["Enums"]["survey_age_band"] | null;
          cardio_experience?: Database["public"]["Enums"]["survey_experience"] | null;
          created_at?: string;
          goal?: Database["public"]["Enums"]["survey_goal"] | null;
          id?: string;
          impact_allowed?: boolean | null;
          intense_days?: Database["public"]["Enums"]["weekday"][] | null;
          preferred_trainers?: string[] | null;
          session_minutes?: Database["public"]["Enums"]["survey_session_minutes"] | null;
          strength_experience?: Database["public"]["Enums"]["survey_experience"] | null;
          survey_completed_at?: string | null;
          survey_version?: number | null;
          timezone?: string | null;
          training_days?: Database["public"]["Enums"]["weekday"][] | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      session_confirmations: {
        Row: {
          answered_at: string;
          created_at: string;
          happened: boolean;
          local_date: string;
          user_id: string;
        };
        Insert: {
          answered_at?: string;
          created_at?: string;
          happened: boolean;
          local_date: string;
          user_id: string;
        };
        Update: {
          answered_at?: string;
          created_at?: string;
          happened?: boolean;
          local_date?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_confirmations_user_id_local_date_fkey";
            columns: ["user_id", "local_date"];
            isOneToOne: true;
            referencedRelation: "day_proposals";
            referencedColumns: ["user_id", "local_date"];
          },
        ];
      };
      trainers: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
        };
        Insert: {
          created_at?: string;
          display_name: string;
          id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
        };
        Relationships: [];
      };
      videos: {
        Row: {
          created_at: string;
          duration_minutes: number;
          high_impact: boolean;
          id: string;
          intensity: Database["public"]["Enums"]["workout_intensity"];
          is_active: boolean;
          title: string;
          trainer_id: string;
          type: Database["public"]["Enums"]["workout_type"];
          url: string;
        };
        Insert: {
          created_at?: string;
          duration_minutes: number;
          high_impact: boolean;
          id: string;
          intensity: Database["public"]["Enums"]["workout_intensity"];
          is_active?: boolean;
          title: string;
          trainer_id: string;
          type: Database["public"]["Enums"]["workout_type"];
          url: string;
        };
        Update: {
          created_at?: string;
          duration_minutes?: number;
          high_impact?: boolean;
          id?: string;
          intensity?: Database["public"]["Enums"]["workout_intensity"];
          is_active?: boolean;
          title?: string;
          trainer_id?: string;
          type?: Database["public"]["Enums"]["workout_type"];
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "videos_trainer_id_fkey";
            columns: ["trainer_id"];
            isOneToOne: false;
            referencedRelation: "trainers";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      array_is_distinct: { Args: { elements: unknown }; Returns: boolean };
    };
    Enums: {
      survey_activity_level: "0" | "under_1" | "1_2" | "3_4" | "5_plus";
      survey_age_band: "under_30" | "30s" | "40s" | "50s" | "60_plus" | "prefer_not_to_say";
      survey_experience: "none" | "occasional" | "regular_under_6m" | "regular_6m_plus";
      survey_goal: "weight_loss" | "healthy_lifestyle" | "strength";
      survey_session_minutes: "20" | "30" | "45" | "60_plus";
      weekday: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
      workout_intensity: "light" | "moderate" | "intense";
      workout_type: "cardio" | "strength";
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
    keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      survey_activity_level: ["0", "under_1", "1_2", "3_4", "5_plus"],
      survey_age_band: ["under_30", "30s", "40s", "50s", "60_plus", "prefer_not_to_say"],
      survey_experience: ["none", "occasional", "regular_under_6m", "regular_6m_plus"],
      survey_goal: ["weight_loss", "healthy_lifestyle", "strength"],
      survey_session_minutes: ["20", "30", "45", "60_plus"],
      weekday: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
      workout_intensity: ["light", "moderate", "intense"],
      workout_type: ["cardio", "strength"],
    },
  },
} as const;
