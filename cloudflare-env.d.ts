// Bindings declared in wrangler.jsonc.
import type { D1Database, R2Bucket, Fetcher } from "@cloudflare/workers-types";

declare global {
  interface CloudflareEnv {
    DB: D1Database;
    IMAGES: R2Bucket;
    ASSETS: Fetcher;
    /** Secret, set in the Cloudflare dashboard: lets the owner set their first password at /admin. */
    SETUP_CODE?: string;
  }
}
export {};
