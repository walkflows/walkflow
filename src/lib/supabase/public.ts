import { createClient } from "@supabase/supabase-js";
import { supabaseAnonKey, supabaseConfigured, supabaseUrl } from "@/lib/blog/config";

/** Cookie-less read client for the public blog (anon key; Row Level Security only lets it see published posts). */
export function createPublicClient() {
  if (!supabaseConfigured()) return null;
  return createClient(supabaseUrl(), supabaseAnonKey(), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
