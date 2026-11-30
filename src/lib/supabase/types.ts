import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/** Typed Supabase client. Always acts as the signed-in user, so RLS applies to every call. */
export type HomiesClient = SupabaseClient<Database>;

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Enums<T extends keyof Database["public"]["Enums"]> = Database["public"]["Enums"][T];
