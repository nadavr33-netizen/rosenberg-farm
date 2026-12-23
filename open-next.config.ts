import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page is rendered on request (prices and stock change), so no Next.js cache store is needed.
export default defineCloudflareConfig({});
