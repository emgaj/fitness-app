import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import type { CatalogueVideo, Trainer } from "@/types";

type CatalogueResult<Row> = { data: Row[] } | { error: PostgrestError };

export async function listTrainers(supabase: SupabaseClient<Database>): Promise<CatalogueResult<Trainer>> {
  const { data, error } = await supabase.from("trainers").select("id, display_name").order("display_name");

  if (error) {
    return { error };
  }

  return { data };
}

export async function listActiveVideos(supabase: SupabaseClient<Database>): Promise<CatalogueResult<CatalogueVideo>> {
  const { data, error } = await supabase
    .from("videos")
    .select("id, trainer_id, title, url, duration_minutes, type, intensity, high_impact")
    .eq("is_active", true)
    .order("id");

  if (error) {
    return { error };
  }

  return { data };
}
