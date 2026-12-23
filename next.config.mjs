import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = { reactStrictMode: true };
export default nextConfig;

// Lets `next dev` use the local D1 database and R2 bucket from wrangler.jsonc.
initOpenNextCloudflareForDev();
