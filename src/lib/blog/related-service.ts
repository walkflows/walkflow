import type { SupabaseClient } from "@supabase/supabase-js";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * The "related service" chosen for a post. Read on its own so that the blog keeps working if the column does not exist
 * yet (0008 not run): `available: false` then, and no box is shown.
 */
export async function readRelatedService(db: SupabaseClient, postId: string): Promise<{ available: boolean; value: string | null }> {
  const { data, error } = await db.from("blog_posts").select("related_service").eq("id", postId).maybeSingle();
  if (error) return { available: false, value: null };
  return { available: true, value: (data as { related_service: string | null } | null)?.related_service ?? null };
}

export async function getPublicRelatedService(postId: string): Promise<string | null> {
  const db = createPublicClient();
  return db ? (await readRelatedService(db, postId)).value : null;
}
