import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const hasSupabaseConfig = Boolean(url && key && key !== "PASTE_YOUR_PUBLISHABLE_KEY_HERE");
export const supabase = hasSupabaseConfig ? createClient(url!, key!) : null;