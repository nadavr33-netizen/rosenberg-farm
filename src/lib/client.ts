// Browser-side helpers (safe to import from client components).

export function imageUrl(path?: string | null): string | null {
  return path ? `/img/${path}` : null;
}

export type ApiResult<T = Record<string, unknown>> = { data: T | null; error: { message: string } | null };

async function call<T>(url: string, init: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, { credentials: "same-origin", ...init });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) return { data: null, error: { message: String(body.error || res.statusText || res.status) } };
    return { data: body as T, error: null };
  } catch (e) {
    return { data: null, error: { message: String((e as Error).message || e) } };
  }
}

export const postJson = <T>(url: string, body: unknown) =>
  call<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** One admin action (see src/lib/admin.ts runAction). */
export const adminAction = <T = Record<string, unknown>>(action: string, args: Record<string, unknown> = {}) =>
  postJson<T>("/api/admin/action", { action, args });

export const adminData = <T>() => call<T>("/api/admin/data", { method: "GET", cache: "no-store" });

export const uploadPhoto = (product: string, file: Blob, name: string) => {
  const f = new FormData();
  f.append("product", product);
  f.append("file", file, name);
  return call<{ image_path: string }>("/api/admin/photo", { method: "POST", body: f });
};
export const deletePhoto = (product: string) => call("/api/admin/photo?product=" + encodeURIComponent(product), { method: "DELETE" });
