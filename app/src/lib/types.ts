/* Shapes written by scripts/build-v3-data.js. Optional fields are omitted from the JSON when empty. */
export type Flag = 'rel' | 'op' | 'end' | 'load' | 'dis' | 'age';
export type PropClass = 'diesel' | 'hybrid' | 'zero';

export interface RouteRow {
  id: string; op: string; g?: string; gn?: string; pvr?: number; veh?: string; prop?: string; pc: PropClass; deck?: string;
  freq?: string; km?: number; type?: string; cs?: string; ce?: string; from?: string; to?: string; age?: number; bids?: number;
  cpm?: number; bid?: number; opPct?: number; opMin?: number; rel?: number; relStd?: number; ewt?: 1; relOk?: 0 | 1; vc?: number;
  st?: string; flags?: Flag[]; nx?: { issue?: string; start?: string };
}
export interface FleetStats {
  n: number; avg?: number; ze?: number; young?: number; old?: number; oldest?: number;
  hist?: { label: string; n: number }[];
  limit?: { at: number; over: number; soon: number; within36: number; known: number; rows: { label: string; n: number }[] };
  makes?: [string, number][]; mix?: Record<PropClass, number>;
}
export interface Record5 { retained: number; won: number; lost: number | null; wonFrom: Record<string, number>; lostTo: Record<string, number>; partial?: boolean }
export interface ScopeStats {
  kind: 'all' | 'op' | 'garage'; name: string; colour: string; code?: string; op?: string;
  n: number; pvr: number; value?: number; cpm?: number; age?: number; ze?: number; dd?: number; mix: Record<PropClass, number>;
  opPct?: number; opSeries: (number | null)[]; yoy?: number; lostKm?: number; relPassPct?: number; relN?: number;
  crowded?: number; disrupted?: number; attention?: string[]; exp24?: number; renewalValue?: number; exp24InProg?: number; waut?: number;
  valuePerPvr?: number; kmPerPvr?: number; singleBid?: number; bidN?: number; garages?: number; companies?: number; spare?: number;
  fleet?: FleetStats; rec?: Record5;
}
export interface Garage { code: string; name: string; op: string; company?: string; postcode?: string; lat?: number; lng?: number; pvr: number; cap?: number; util?: number; n: number }
export interface Core {
  asOf: string | null; today: string; period: string | null; year: number; benchCpm: number | null; last13: string[];
  ops: { name: string; colour: string; code: string }[]; scopes: Record<string, ScopeStats>; routes: RouteRow[]; garages: Garage[];
  incoming: { op: string; routes: string[]; pvr: number; provisional?: boolean; start?: string }[];
}
export interface Award {
  id: string; route: string; op: string; raw?: string; date: string; n?: number; bid?: number; lo?: number; hi?: number; cpm?: number; miles?: number;
  from?: string; chg?: 1; start?: string; end?: string; term?: number; prov?: 1; joint?: 1; note?: string;
}
export interface Tender {
  route: string; ids: string[]; lead: string; pvr: number; tranche?: number; issue?: string; ret?: string; est?: string; start: string; veh?: string; ext?: 1;
  awarded?: { op: string; date?: string }; near?: [string, number][];
}
export interface Contracts {
  awards: Award[]; pipeline: Tender[];
  price: { years: number[]; cpiNow: number; net: { nom: [number | null, number][]; real: [number | null, number][] }; ops: Record<string, { nom: [number | null, number][]; real: [number | null, number][] }> };
  transfers: { reg: string; from?: string[]; to?: string[]; at?: string; fg?: string; tg?: string; op?: string }[];
}
export interface RouteDetail {
  id: string; company?: string; tvr?: number; fleetN?: number; makes?: { make: string; n: number }[]; hist?: Award[];
  periods: string[]; op: (number | null)[]; rel: (number | null)[]; relMetric?: string; opLY?: number;
  dk?: { weekday?: number; saturday?: number; sunday?: number }; trips?: { outbound?: number; inbound?: number };
  crowd?: { vc?: number; band?: string; load?: number; cap?: number; time?: string; stop?: string; day?: string; byDay?: Record<string, { vc?: number; time?: string; stop?: string }> };
  status?: { status: string; reason?: string };
  works?: { id: string; where?: string; sub?: string; sev?: string; text?: string; end?: string; closure?: 1 }[];
  next?: { issue?: string; ret?: string; est?: string; start?: string; veh?: string; tranche?: number };
  near?: [string, number][]; line?: [number, number][];
}
export type Lines = Record<string, [number, number][]>;
