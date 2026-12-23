import Link from "next/link";
import { getFarmPublic } from "@/lib/db";
import type { Farm } from "@/lib/types";

export async function getFarm(): Promise<Farm | null> {
  try { return await getFarmPublic(); } catch { return null; }
}

export function LegalShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="doc" dir="rtl" lang="he">
      <p><Link href="/">← משק רוזנברג</Link></p>
      {children}
    </main>
  );
}
