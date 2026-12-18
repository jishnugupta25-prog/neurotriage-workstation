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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          api_url: string
          id: boolean
          inference_mode: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_url?: string
          id?: boolean
          inference_mode?: string
          updated_at?: string
        }
        Update: {
          api_url?: string
          id?: boolean
          inference_mode?: string
          updated_at?: string
        }
        Relationships: []
      }
      prediction_logs: {
        Row: {
          case_number: number
          clinician_notes: string | null
          clinician_verified_label: string | null
          confidence: number
          created_at: string
          dicom_meta: NonNullable<Json>
          filename: string
          gradcam_b64: string
          id: string
          needs_manual_review: boolean
          original_b64: string
          patient_id: string
          predicted_class: string
          probabilities: NonNullable<Json>
          report_id: string | null
          symptom_onset_at: string | null
          triage_priority: string
          uncertainty_std: number
          user_id: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          case_number?: number
          clinician_notes?: string | null
          clinician_verified_label?: string | null
          confidence: number
          created_at?: string
          dicom_meta?: NonNullable<Json>
          filename: string
          gradcam_b64?: string
          id?: string
          needs_manual_review?: boolean
          original_b64?: string
          patient_id?: string
          predicted_class: string
          probabilities?: NonNullable<Json>
          report_id?: string | null
          symptom_onset_at?: string | null
          triage_priority: string
          uncertainty_std: number
          user_id?: string | null
          verified_at?: string | null
        }
        Update: {
          case_number?: number
          clinician_notes?: string | null
          clinician_verified_label?: string | null
          confidence?: number
          created_at?: string
          dicom_meta?: NonNullable<Json>
          filename?: string
          gradcam_b64?: string
          id?: string
          needs_manual_review?: boolean
          original_b64?: string
          patient_id?: string
          predicted_class?: string
          probabilities?: NonNullable<Json>
          report_id?: string | null
          symptom_onset_at?: string | null
          triage_priority?: string
          uncertainty_std?: number
          user_id?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      site_reviews: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          rating: number
          review: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          rating: number
          review: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          rating?: number
          review?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_messages: {
        Row: {
          case_id: string
          created_at: string
          id: string
          kind: string
          message: string
          patient_user_id: string
          staff_user_id: string
          verified_label: string | null
        }
        ComputedFields: never
        Insert: {
          case_id: string
          created_at?: string
          id?: string
          kind?: string
          message: string
          patient_user_id: string
          staff_user_id: string
          verified_label?: string | null
        }
        Update: {
          case_id?: string
          created_at?: string
          id?: string
          kind?: string
          message?: string
          patient_user_id?: string
          staff_user_id?: string
          verified_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_messages_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "prediction_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      patient_report_summary: {
        Row: {
          critical_count: number | null
          last_report_at: string | null
          patient_id: string | null
          report_count: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      inference_engine: {
        Args: Record<PropertyKey, never>
        Returns: {
          api_url: string
          inference_mode: string
        }[]
      }
      list_site_reviews: {
        Args: Record<PropertyKey, never>
        Returns: {
          average_rating: number
          created_at: string
          display_name: string
          id: string
          rating: number
          review: string
          review_count: number
        }[]
      }
      patient_code: { Args: { _user_id: string }; Returns: string }
    }
    Enums: {
      app_role: "staff" | "patient"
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
    Enums: {
      app_role: ["staff", "patient"],
    },
  },
} as const
