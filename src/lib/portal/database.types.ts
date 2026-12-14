// Hand-written in the shape of `supabase gen types typescript`.
// Mirrors supabase/migrations. Regenerate against the live project in Task 0
// and fix any drift. Of the `portal` schema functions, only the ones the app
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
      posts: {
        Row: {
          id: string;
          ministry_id: string | null;
          author_id: string | null;
          title: string;
          body: string;
          priority: Database["public"]["Enums"]["manifest_priority"] | null;
          pinned: boolean;
          created_at: string;
          edited_at: string | null;
        };
        Insert: {
          id?: string;
          ministry_id?: string | null;
          author_id?: string | null;
          title: string;
          body?: string;
          priority?: Database["public"]["Enums"]["manifest_priority"] | null;
          pinned?: boolean;
          created_at?: string;
          edited_at?: string | null;
        };
        Update: {
          id?: string;
          ministry_id?: string | null;
          author_id?: string | null;
          title?: string;
          body?: string;
          priority?: Database["public"]["Enums"]["manifest_priority"] | null;
          pinned?: boolean;
          created_at?: string;
          edited_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "posts_ministry_id_fkey";
            columns: ["ministry_id"];
            isOneToOne: false;
            referencedRelation: "ministries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "posts_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      folders: {
        Row: {
          id: string;
          name: string;
          ministry_id: string | null;
          visibility: Database["public"]["Enums"]["folder_visibility"];
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          ministry_id?: string | null;
          visibility?: Database["public"]["Enums"]["folder_visibility"];
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          ministry_id?: string | null;
          visibility?: Database["public"]["Enums"]["folder_visibility"];
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "folders_ministry_id_fkey";
            columns: ["ministry_id"];
            isOneToOne: false;
            referencedRelation: "ministries";
            referencedColumns: ["id"];
          },
        ];
      };
      files: {
        Row: {
          id: string;
          folder_id: string;
          storage_path: string;
          name: string;
          size_bytes: number;
          mime: string;
          uploaded_by: string | null;
          post_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          folder_id: string;
          storage_path: string;
          name: string;
          size_bytes: number;
          mime: string;
          uploaded_by?: string | null;
          post_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          folder_id?: string;
          storage_path?: string;
          name?: string;
          size_bytes?: number;
          mime?: string;
          uploaded_by?: string | null;
          post_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "files_folder_id_fkey";
            columns: ["folder_id"];
            isOneToOne: false;
            referencedRelation: "folders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "files_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "files_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
        ];
      };
      locations: {
        Row: {
          id: string;
          name: string;
          bookable: boolean;
        };
        Insert: {
          id?: string;
          name: string;
          bookable?: boolean;
        };
        Update: {
          id?: string;
          name?: string;
          bookable?: boolean;
        };
        Relationships: [];
      };
      key_dates: {
        Row: {
          id: string;
          date: string;
          label: string;
          is_blackout: boolean;
        };
        Insert: {
          id?: string;
          date: string;
          label: string;
          is_blackout?: boolean;
        };
        Update: {
          id?: string;
          date?: string;
          label?: string;
          is_blackout?: boolean;
        };
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          title: string;
          notes: string | null;
          starts_at: string;
          ends_at: string;
          all_day: boolean;
          recurrence: Database["public"]["Enums"]["event_recurrence"];
          recurrence_until: string | null;
          location_id: string | null;
          ministry_id: string | null;
          owner_id: string | null;
          created_by: string | null;
          priority: Database["public"]["Enums"]["manifest_priority"] | null;
          support_teams: Database["public"]["Enums"]["support_team"][];
          status: Database["public"]["Enums"]["event_status"];
          visibility: Database["public"]["Enums"]["event_visibility"];
          approved_by: string | null;
          approved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          notes?: string | null;
          starts_at: string;
          ends_at: string;
          all_day?: boolean;
          recurrence?: Database["public"]["Enums"]["event_recurrence"];
          recurrence_until?: string | null;
          location_id?: string | null;
          ministry_id?: string | null;
          owner_id?: string | null;
          created_by?: string | null;
          priority?: Database["public"]["Enums"]["manifest_priority"] | null;
          support_teams?: Database["public"]["Enums"]["support_team"][];
          status?: Database["public"]["Enums"]["event_status"];
          visibility?: Database["public"]["Enums"]["event_visibility"];
          approved_by?: string | null;
          approved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          notes?: string | null;
          starts_at?: string;
          ends_at?: string;
          all_day?: boolean;
          recurrence?: Database["public"]["Enums"]["event_recurrence"];
          recurrence_until?: string | null;
          location_id?: string | null;
          ministry_id?: string | null;
          owner_id?: string | null;
          created_by?: string | null;
          priority?: Database["public"]["Enums"]["manifest_priority"] | null;
          support_teams?: Database["public"]["Enums"]["support_team"][];
          status?: Database["public"]["Enums"]["event_status"];
          visibility?: Database["public"]["Enums"]["event_visibility"];
          approved_by?: string | null;
          approved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_ministry_id_fkey";
            columns: ["ministry_id"];
            isOneToOne: false;
            referencedRelation: "ministries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_feeds: {
        Row: {
          profile_id: string;
          token: string;
          ministry_ids: string[] | null;
          created_at: string;
        };
        // token is generated in the database: no column INSERT/UPDATE grant.
        // Rotate with portal.rotate_calendar_feed().
        Insert: {
          profile_id: string;
          token?: never;
          ministry_ids?: string[] | null;
          created_at?: string;
        };
        Update: {
          profile_id?: string;
          token?: never;
          ministry_ids?: string[] | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_feeds_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: true;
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
      manifest_priority: "growth" | "provision" | "impact";
      folder_visibility: "all" | "leadership" | "ministry";
      event_status: "proposed" | "confirmed" | "declined";
      event_visibility: "staff" | "leadership" | "public";
      event_recurrence: "none" | "weekly" | "monthly";
      support_team: "operations" | "events" | "media" | "administration";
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
          email_announcements: boolean;
        }[];
      };
      admin_profile_facts: {
        Args: { p_profile?: string };
        Returns: {
          id: string;
          requested_ministries: string[];
          email_confirmed: boolean;
          mfa_required_from: string | null;
          approved_at: string | null;
          created_at: string;
        }[];
      };
      record_upload: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      new_feed_token: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      rotate_calendar_feed: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      revoke_calendar_feed: {
        Args: { p_profile: string };
        Returns: boolean;
      };
      can_administer: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      session_aal2: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      log_admin_action: {
        Args: { p_action: string; p_target: string; p_detail: Json };
        Returns: number;
      };
      can_see_folder: {
        Args: { folder: string };
        Returns: boolean;
      };
      can_upload_to: {
        Args: { folder: string };
        Returns: boolean;
      };
      can_manage_folder: {
        Args: { folder: string };
        Returns: boolean;
      };
      can_post_to: {
        Args: { ministry: string | null };
        Returns: boolean;
      };
      directory_contacts: {
        Args: Record<PropertyKey, never>;
        Returns: { profile_id: string; email: string | null; phone: string | null }[];
      };
      record_contact: {
        Args: { p_to: string };
        Returns: boolean;
      };
      record_announcement: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      can_pin: {
        Args: { ministry: string | null };
        Returns: boolean;
      };
      prune_logs: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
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
export type ManifestPriority = Enums<"manifest_priority">;
export type FolderVisibility = Enums<"folder_visibility">;
export type EventStatus = Enums<"event_status">;
export type EventVisibility = Enums<"event_visibility">;
export type EventRecurrence = Enums<"event_recurrence">;
export type SupportTeam = Enums<"support_team">;
