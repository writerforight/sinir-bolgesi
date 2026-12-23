// Petrol as a conserved quantity, in litres. Everything that can hold it (tank, jerrycan, wreck, pump)
// looks the same from outside: { litres, cap, room }. Petrol only ever moves, it is never created.
export const CAN = 20;                                  // the jerrycan
export const RATE = { pump: 7, siphon: 1.8, pour: 3.5 };  // litres per second

export class Tank {
  constructor(cap, litres = 0) { this.cap = cap; this._l = Math.min(cap, litres); }
  get litres() { return this._l; }
  set litres(x) { this._l = Math.min(this.cap, Math.max(0, x)); }
  get room() { return this.cap - this.litres; }
}
// the same view over a number kept elsewhere: o[key] holds litres, or percent of cap
export class FieldTank extends Tank {
  constructor(cap, o, key, percent = false) { super(cap); this.o = o; this.key = key; this.k = percent ? cap / 100 : 1; }
  get litres() { return (this.o?.[this.key] || 0) * this.k; }
  set litres(x) { if (this.o) this.o[this.key] = Math.min(this.cap, Math.max(0, x)) / this.k; }
}
export class Pump { get litres() { return Infinity; } set litres(x) {} get cap() { return Infinity; } get room() { return 0; } }

// move up to rate * dt litres; returns what really moved
export function transfer(from, to, rate, dt) {
  const q = Math.max(0, Math.min(rate * dt, from.litres, to.room));
  if (q > 0) { from.litres -= q; to.litres += q; }
  return q;
}
// what is left in an abandoned wreck: often nothing, never much; fire and a roll-over empty it
export function wreckFuel(r1, r2, state) { return state === 'burnt' ? 0 : state === 'rolled' ? r2 * 3 : r1 < 0.3 ? 0 : 2 + r2 * 12; }
