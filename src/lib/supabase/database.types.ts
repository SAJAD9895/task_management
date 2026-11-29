/**
 * Database types for the Phase 2 schema, written in the exact shape that
 * `supabase gen types typescript` produces. Once the Supabase project is linked,
 * replace this file with `npm run db:types` — the generated output is drop-in.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type Timestamps = { created_at: string; updated_at: string }

export type Database = {
  __InternalSupabase: { PostgrestVersion: "13" }
  public: {
    Tables: {
      permission_catalog: {
        Row: { key: string; module: string; label: string; sort_order: number }
        Insert: never
        Update: never
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
          full_name: string
          email: string
          avatar_url: string | null
          last_business_id: string | null
        } & Timestamps
        Insert: never
        Update: { full_name?: string; avatar_url?: string | null; last_business_id?: string | null }
        Relationships: [
          {
            foreignKeyName: "profiles_last_business_fk"
            columns: ["last_business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          id: string
          name: string
          slug: string
          logo_url: string | null
          currency: string
          timezone: string
          address: string | null
          status: Database["public"]["Enums"]["business_status"]
          created_by: string | null
        } & Timestamps
        Insert: never
        Update: {
          name?: string
          logo_url?: string | null
          currency?: string
          timezone?: string
          address?: string | null
        }
        Relationships: []
      }
      business_roles: {
        Row: {
          id: string
          business_id: string
          key: string
          name: string
          description: string | null
          permissions: string[]
          is_system: boolean
        } & Timestamps
        Insert: {
          business_id: string
          key: string
          name: string
          description?: string | null
          permissions?: string[]
        }
        Update: { name?: string; description?: string | null; permissions?: string[] }
        Relationships: [
          {
            foreignKeyName: "business_roles_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: { id: string; business_id: string; name: string; description: string | null } & Timestamps
        Insert: { business_id: string; name: string; description?: string | null }
        Update: { name?: string; description?: string | null }
        Relationships: [
          {
            foreignKeyName: "departments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          id: string
          business_id: string
          user_id: string
          role_id: string
          department_id: string | null
          status: Database["public"]["Enums"]["membership_status"]
          joined_at: string
        } & Timestamps
        Insert: never
        Update: {
          role_id?: string
          department_id?: string | null
          status?: Database["public"]["Enums"]["membership_status"]
        }
        Relationships: [
          {
            foreignKeyName: "memberships_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_business_id_role_id_fkey"
            columns: ["business_id", "role_id"]
            isOneToOne: false
            referencedRelation: "business_roles"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "memberships_business_id_department_id_fkey"
            columns: ["business_id", "department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "memberships_user_id_profiles_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      business_settings: {
        Row: { id: string; business_id: string; setting_key: string; setting_value: Json } & Timestamps
        Insert: { business_id: string; setting_key: string; setting_value: Json }
        Update: { setting_value?: Json }
        Relationships: []
      }
      invitations: {
        Row: {
          id: string
          business_id: string
          email: string
          role_id: string
          department_id: string | null
          status: Database["public"]["Enums"]["invitation_status"]
          invited_by: string | null
          expires_at: string
          accepted_by: string | null
          accepted_at: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: "invitations_business_id_role_id_fkey"
            columns: ["business_id", "role_id"]
            isOneToOne: false
            referencedRelation: "business_roles"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "invitations_business_id_department_id_fkey"
            columns: ["business_id", "department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["business_id", "id"]
          },
        ]
      }
      platform_admins: {
        Row: { id: string; user_id: string; role: string; status: string; created_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      audit_logs: {
        Row: {
          id: number
          business_id: string | null
          actor_id: string | null
          action: string
          entity_type: string
          entity_id: string | null
          before_data: Json | null
          after_data: Json | null
          request_id: string | null
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      create_business: {
        Args: { p_name: string; p_slug: string; p_currency?: string; p_timezone?: string }
        Returns: string
      }
      create_invitation: {
        Args: { p_business_id: string; p_email: string; p_role_id: string; p_department_id?: string | null }
        Returns: { invitation_id: string; token: string; expires_at: string }[]
      }
      revoke_invitation: { Args: { p_invitation_id: string }; Returns: undefined }
      get_invitation: {
        Args: { p_token: string }
        Returns: { business_name: string; role_name: string; email: string; expires_at: string; status: string }[]
      }
      accept_invitation: { Args: { p_token: string }; Returns: string }
    }
    Enums: {
      business_status: "active" | "suspended" | "closed"
      membership_status: "active" | "suspended"
      invitation_status: "pending" | "accepted" | "revoked"
    }
    CompositeTypes: { [_ in never]: never }
  }
}

type PublicSchema = Database["public"]
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
