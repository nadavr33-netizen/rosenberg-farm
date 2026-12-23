import Shop from "@/components/Shop";
import { getCatalog } from "@/lib/db";
import type { Catalog } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  let catalog: Catalog | null = null;
  try { catalog = await getCatalog(); } catch (e) { console.error("catalog failed", e); }
  if (!catalog || !catalog.farm) {
    return <main className="doc"><h1>משק רוזנברג</h1><p>האתר לא זמין כרגע. נסו שוב בעוד כמה דקות.</p></main>;
  }
  return <Shop catalog={catalog} />;
}
