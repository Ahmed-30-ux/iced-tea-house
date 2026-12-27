export function normalizeCupName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function extractCupName(notes: string | null | undefined): string | null {
  const match = /Cup:\s*([^|]+)/.exec(notes ?? "");
  return match?.[1]?.trim() || null;
}
