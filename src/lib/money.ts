/**
 * Exact PKR minor-unit (paisa) arithmetic for authoritative sale operations.
 * Legacy float columns are converted explicitly via legacyMajorToMinor / fromMinor.
 */
export function toMinor(major: number | string | null | undefined): number {
  const n = Number(major ?? 0);
  if (!Number.isFinite(n)) throw new Error("Invalid money amount");
  return Math.round(n * 100);
}

export function fromMinor(minor: number): number {
  return Math.round(minor) / 100;
}

/** Explicit compatibility conversion for amounts stored before minor-unit columns existed. */
export function legacyMajorToMinor(major: number | null | undefined): number {
  return major == null ? 0 : toMinor(major);
}

/** Reads the authoritative paisa value, falling back to explicit conversion of legacy float data. */
export function effectiveMinor(minor: number | null | undefined, major: number | null | undefined): number {
  return minor != null ? Math.round(minor) : legacyMajorToMinor(major);
}

export function formatMinor(minor: number): string {
  return (minor / 100).toFixed(2);
}

/**
 * Largest-remainder allocation of a discount across eligible paid lines.
 * Returns integer paisa amounts whose sum equals discountMinor.
 */
export function allocateDiscountMinor(
  discountMinor: number,
  lines: { weightMinor: number; eligible: boolean }[]
): number[] {
  const target = Math.max(0, Math.round(discountMinor));
  const eligible = lines.map((l, i) => ({ i, weight: l.eligible ? Math.max(0, Math.round(l.weightMinor)) : 0 }));
  const totalWeight = eligible.reduce((s, l) => s + l.weight, 0);
  const result = new Array(lines.length).fill(0);
  if (target === 0 || totalWeight === 0) return result;

  const capped = Math.min(target, totalWeight);
  const raw = eligible.map((l) => (capped * l.weight) / totalWeight);
  const floors = raw.map((v) => Math.floor(v));
  const remainder = capped - floors.reduce((s, v) => s + v, 0);
  const order = eligible
    .map((l, idx) => ({ idx, frac: raw[idx] - floors[idx], weight: l.weight }))
    .filter((x) => x.weight > 0)
    .sort((a, b) => b.frac - a.frac || b.weight - a.weight || a.idx - b.idx);
  for (let k = 0; k < remainder; k++) {
    const slot = order[k % order.length];
    if (!slot) break;
    floors[slot.idx] += 1;
  }
  eligible.forEach((l, idx) => { result[l.i] = floors[idx]; });
  return result;
}

/** Computes a percentage fee in paisa, rounded to the nearest paisa. */
export function percentageFeeMinor(baseMinor: number, percent: number): number {
  return Math.round((baseMinor * Number(percent || 0)) / 100);
}
