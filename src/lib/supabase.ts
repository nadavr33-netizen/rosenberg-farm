import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const configured = Boolean(URL && KEY);

/** Server-side client for the public functions (catalog, order lookup). No user session. */
export function serverClient(): SupabaseClient {
  return createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

let browser: SupabaseClient | null = null;
/** Browser client: customers place orders with it; admins sign in with it. */
export function browserClient(): SupabaseClient {
  if (!browser) browser = createBrowserClient(URL, KEY);
  return browser;
}

let admin: SupabaseClient | null = null;
/**
 * Admin sign-in client. Uses the implicit flow (token in the link's #hash) instead of PKCE,
 * so the emailed sign-in link works even when it opens in a different browser than the one
 * that asked for it (e.g. the Gmail app on a phone). Session lives in localStorage.
 */
export function adminClient(): SupabaseClient {
  if (!admin) {
    admin = createClient(URL, KEY, {
      auth: { flowType: "implicit", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "rf-admin-auth" },
    });
  }
  return admin;
}

export function imageUrl(path?: string | null): string | null {
  if (!path) return null;
  return `${URL}/storage/v1/object/public/product-images/${path}`;
}
