// Hand-written in the shape of `supabase gen types typescript`.
// Mirrors supabase/migrations. Regenerate against the live project in Task 0
// and fix any drift. Of the `portal` schema functions, only the two the app
// calls are typed; the is_* and mfa_satisfied helpers are for RLS policies.
// Calling them needs `portal` in the project's exposed schemas:
// supabase.schema("portal").rpc("my_access").
//
// profiles.email and profiles.phone exist in Row, but `authenticated` has no
// column SELECT on them: select explicit columns, never "*", and read contact
// details through portal.profile_contact.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string | null;
          role_title: string | null;
          requested_ministries: string[];
          status: Database["public"]["Enums"]["account_status"];
          church_role: Database["public"]["Enums"]["church_role"];
          email_confirmed: boolean;
          mfa_required_from: string | null;
          keep_signed_in_default: boolean;
          directory_show_email: boolean;
          directory_show_phone: boolean;
          email_announcements: boolean;
          approved_by: string | null;
          approved_at: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          role_title?: string | null;
          requested_ministries?: string[];
          status?: Database["public"]["Enums"]["account_status"];
          church_role?: Database["public"]["Enums"]["church_role"];
          email_confirmed?: boolean;
          mfa_required_from?: string | null;
          keep_signed_in_default?: boolean;
          directory_show_email?: boolean;
          directory_show_phone?: boolean;
          email_announcements?: boolean;
          approved_by?: string | null;
          approved_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          role_title?: string | null;
          requested_ministries?: string[];
          status?: Database["public"]["Enums"]["account_status"];
          church_role?: Database["public"]["Enums"]["church_role"];
          email_confirmed?: boolean;
          mfa_required_from?: string | null;
          keep_signed_in_default?: boolean;
          directory_show_email?: boolean;
          directory_show_phone?: boolean;
          email_announcements?: boolean;
          approved_by?: string | null;
          approved_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ministries: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string | null;
          sort_order: number;
          archived: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description?: string | null;
          sort_order?: number;
          archived?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          description?: string | null;
          sort_order?: number;
          archived?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      ministry_members: {
        Row: {
          ministry_id: string;
          profile_id: string;
          role: Database["public"]["Enums"]["ministry_role"];
          created_at: string;
        };
        Insert: {
          ministry_id: string;
          profile_id: string;
          role?: Database["public"]["Enums"]["ministry_role"];
          created_at?: string;
        };
        Update: {
          ministry_id?: string;
          profile_id?: string;
          role?: Database["public"]["Enums"]["ministry_role"];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ministry_members_ministry_id_fkey";
            columns: ["ministry_id"];
            isOneToOne: false;
            referencedRelation: "ministries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ministry_members_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          id: number;
          actor_id: string | null;
          action: string;
          target_type: string;
          target_id: string | null;
          detail: Json;
          created_at: string;
        };
        Insert: {
          id?: never;
          actor_id?: string | null;
          action: string;
          target_type: string;
          target_id?: string | null;
          detail?: Json;
          created_at?: string;
        };
        Update: {
          id?: never;
          actor_id?: string | null;
          action?: string;
          target_type?: string;
          target_id?: string | null;
          detail?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      account_status: "pending" | "approved" | "declined" | "suspended";
      church_role: "admin" | "leadership" | "staff" | "member";
      ministry_role: "lead" | "team";
    };
    CompositeTypes: Record<string, never>;
  };
  portal: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: {
      my_access: {
        Args: Record<PropertyKey, never>;
        Returns: {
          status: Database["public"]["Enums"]["account_status"];
          church_role: Database["public"]["Enums"]["church_role"];
          mfa_required_from: string | null;
        }[];
      };
      profile_contact: {
        Args: { p_profile: string };
        Returns: {
          email: string | null;
          phone: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

type PublicSchema = Database["public"];

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];

export type AccountStatus = Enums<"account_status">;
export type ChurchRole = Enums<"church_role">;
export type MinistryRole = Enums<"ministry_role">;
