import { getCloudflareContext } from "@opennextjs/cloudflare";

export const dynamic = "force-dynamic";

/** Product photos from the R2 bucket. Keys are <product id>/<timestamp>.<ext>, so a new photo gets a new URL. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.map(decodeURIComponent).join("/");
  if (!/^[a-zA-Z0-9_-]+\/\d+\.(jpg|png|webp)$/.test(key)) return new Response("Not found", { status: 404 });
  const obj = await getCloudflareContext().env.IMAGES.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  return new Response(obj.body as unknown as ReadableStream, {
    headers: {
      "content-type": obj.httpMetadata?.contentType || "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      etag: obj.httpEtag,
    },
  });
}
