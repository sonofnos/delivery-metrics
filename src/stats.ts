export function sorted(xs: number[]): number[] {
  return [...xs].sort((a, b) => a - b);
}

export function median(xs: number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = sorted(xs);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1]! + s[mid]!) / 2;
}

/** nearest-rank percentile, p between 0 and 100 */
export function percentile(xs: number[], p: number): number | undefined {
  if (xs.length === 0) return undefined;
  const s = sorted(xs);
  const rank = Math.max(1, Math.ceil((p / 100) * s.length));
  return s[rank - 1];
}

export function hoursBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 3_600_000;
}

export function round1(x: number | undefined): number | undefined {
  return x === undefined ? undefined : Math.round(x * 10) / 10;
}

export function fmtHours(h: number | undefined): string {
  if (h === undefined) return "no data";
  if (h < 48) return `${round1(h)}h`;
  return `${round1(h / 24)}d`;
}

export function fmtPct(x: number | undefined): string {
  return x === undefined ? "no data" : `${Math.round(x * 1000) / 10}%`;
}

/** "90d", "12w" or "24h" into milliseconds */
export function parseSpan(s: string): number {
  const m = /^(\d+)([hdw])$/.exec(s.trim());
  if (!m) throw new Error(`cannot read "${s}" as a span, use something like 90d, 12w or 24h`);
  const n = Number(m[1]);
  const unit = { h: 3_600_000, d: 86_400_000, w: 604_800_000 }[m[2] as "h" | "d" | "w"];
  if (n === 0) throw new Error("a span of zero is not a window");
  return n * unit;
}
