import { getCloudflareContext } from "@opennextjs/cloudflare";
import { db } from "@/lib/db";
import { AdminError } from "@/lib/admin";
import { asAdmin } from "../guard";

export const dynamic = "force-dynamic";
const MAX = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Upload a product photo (form fields: product, file). Replaces the old one. */
export async function POST(req: Request) {
  return asAdmin(async () => {
    const form = await req.formData();
    const pid = String(form.get("product") ?? "");
    const file = form.get("file");
    if (!(file instanceof File) || !TYPES.includes(file.type) || file.size > MAX) throw new AdminError("bad_image");
    const old = await db().prepare("SELECT image_path FROM products WHERE id = ?").bind(pid).first<{ image_path: string | null }>();
    if (!old) throw new AdminError("no such product");
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const key = `${pid}/${Date.now()}.${ext}`;
    const bucket = getCloudflareContext().env.IMAGES;
    await bucket.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type, cacheControl: "public, max-age=31536000, immutable" } });
    await db().prepare("UPDATE products SET image_path = ? WHERE id = ?").bind(key, pid).run();
    if (old.image_path) await bucket.delete(old.image_path);
    return { image_path: key };
  });
}

/** Remove a product's photo (?product=id). */
export async function DELETE(req: Request) {
  return asAdmin(async () => {
    const pid = new URL(req.url).searchParams.get("product") ?? "";
    const old = await db().prepare("SELECT image_path FROM products WHERE id = ?").bind(pid).first<{ image_path: string | null }>();
    await db().prepare("UPDATE products SET image_path = NULL WHERE id = ?").bind(pid).run();
    if (old?.image_path) await getCloudflareContext().env.IMAGES.delete(old.image_path);
    return {};
  });
}
