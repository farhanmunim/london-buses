/* Number, money and date formatting. One place, so every table and tile reads the same. */
const DASH = '–';
const nf = new Intl.NumberFormat('en-GB');
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const fInt = (v?: number | null) => ok(v) ? nf.format(Math.round(v)) : DASH;
export const fNum = (v?: number | null, dp = 1) => ok(v) ? v.toFixed(dp) : DASH;
export const fPct = (v?: number | null, dp = 1) => ok(v) ? v.toFixed(dp) + '%' : DASH;
export const fCpm = (v?: number | null) => ok(v) ? '£' + v.toFixed(2) : DASH;
/* £3.14bn, £13.7m, £842k: three significant figures is as much as a tile can honestly carry */
export function fGBP(v?: number | null): string {
  if(!ok(v)) return DASH;
  const a = Math.abs(v);
  if(a >= 1e9) return '£' + (v / 1e9).toFixed(2) + 'bn';
  if(a >= 1e6) return '£' + (v / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'm';
  if(a >= 1e3) return '£' + Math.round(v / 1e3) + 'k';
  return '£' + Math.round(v);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* ISO date → "5 Dec 2026". Parsed by hand: Date() would shift a bare date by the viewer's time zone. */
export function fDate(iso?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? ''); if(!m) return DASH;
  return `${+m[3]!} ${MONTHS[+m[2]! - 1]} ${m[1]}`;
}
export function fMonth(iso?: string | null): string {
  const m = /^(\d{4})-(\d{2})/.exec(iso ?? ''); if(!m) return DASH;
  return `${MONTHS[+m[2]! - 1]} ${m[1]}`;
}
export const fKm = (m?: number | null) => !ok(m) ? DASH : m < 950 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`;
export const plural = (n: number, one: string, many = one + 's') => `${fInt(n)} ${n === 1 ? one : many}`;
/* whole months from `from` to `to` (ISO dates); negative when `to` is earlier */
export function monthsBetween(from: string, to: string): number {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(from), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(to); if(!a || !b) return NaN;
  return (+b[1]! - +a[1]!) * 12 + (+b[2]! - +a[2]!) + (+b[3]! < +a[3]! ? -1 : 0);
}
export function addMonths(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10);
}
export const titleCase = (s?: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : DASH;
/* "Stagecoach London" → "Stagecoach": the suffix carries no information inside a London-only app */
export const shortOp = (o?: string) => (o ?? DASH).replace(/ London Bus$| London$| Coaches$/, '');
export const FLAGS: Record<string, { label: string; long: string }> = {
  rel: { label: 'Reliability', long: 'Reliability is more than 10% worse than the contract standard' },
  op: { label: 'Mileage', long: 'Operated mileage is more than 2 points below the contract minimum' },
  end: { label: 'Ends < 12 mo', long: 'Contract ends within 12 months' },
  load: { label: 'Crowded', long: 'Peak load is at or above 80% of capacity' },
  dis: { label: 'Disrupted', long: 'Disrupted right now' },
  age: { label: 'Old fleet', long: 'Average fleet age is over 12 years' },
};
export const PROP: Record<string, string> = { diesel: 'Diesel', hybrid: 'Hybrid', zero: 'Zero emission' };
