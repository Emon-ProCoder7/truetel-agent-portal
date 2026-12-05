export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

// With no database configured the portal runs on sample data (local preview only).
export const DEMO = !SUPABASE_URL || !SUPABASE_KEY;
