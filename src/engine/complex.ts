/**
 * Exact IEEE-754 double-precision complex arithmetic utilities for state-vector simulation.
 */

export interface Complex {
  readonly re: number;
  readonly im: number;
}

export const EPS = 1e-12;
export const DISPLAY_EPS = 1e-6;

export const ZERO: Complex = { re: 0, im: 0 };
export const ONE: Complex = { re: 1, im: 0 };
export const IMAG: Complex = { re: 0, im: 1 };

export function cleanZero(x: number, tol = EPS): number {
  return Math.abs(x) < tol ? 0 : x;
}

export function complex(re: number, im = 0): Complex {
  return { re: cleanZero(re), im: cleanZero(im) };
}

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a: Complex, b: Complex): Complex {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

export function cScale(a: Complex, s: number): Complex {
  return { re: a.re * s, im: a.im * s };
}

export function cConj(a: Complex): Complex {
  return { re: a.re, im: cleanZero(-a.im) };
}

export function cAbs2(a: Complex): number {
  return a.re * a.re + a.im * a.im;
}

export function cAbs(a: Complex): number {
  return Math.hypot(a.re, a.im);
}

/** Principal argument in radians within (-π, π]. Returns 0 for negligible magnitudes. */
export function cArg(a: Complex): number {
  if (cAbs2(a) < EPS * EPS) return 0;
  return cleanZero(Math.atan2(a.im, a.re));
}

/** Computes e^(i·θ) = cos(θ) + i·sin(θ). */
export function cExpI(theta: number): Complex {
  return { re: cleanZero(Math.cos(theta)), im: cleanZero(Math.sin(theta)) };
}

export function cApproxEqual(a: Complex, b: Complex, tol = 1e-9): boolean {
  return Math.hypot(a.re - b.re, a.im - b.im) <= tol;
}

export function formatComplex(a: Complex, digits = 3): string {
  const re = cleanZero(a.re, DISPLAY_EPS);
  const im = cleanZero(a.im, DISPLAY_EPS);
  const reStr = re.toFixed(digits);
  const imAbsStr = Math.abs(im).toFixed(digits);
  if (re === 0 && im === 0) return '0';
  if (im === 0) return reStr;
  if (re === 0) return `${im < 0 ? '-' : ''}${imAbsStr}i`;
  return `${reStr} ${im < 0 ? '-' : '+'} ${imAbsStr}i`;
}

/**
 * Formats an angle in radians as a clean symbolic multiple of π when it matches
 * a small rational p/q (denominator <= 16), otherwise decimal radians.
 */
export function formatAnglePi(rad: number, ascii = false): string {
  const piSym = ascii ? 'pi' : 'π';
  const cleaned = cleanZero(rad, 1e-9);
  if (cleaned === 0) return '0';

  const ratio = cleaned / Math.PI;
  const maxDen = 16;
  for (let den = 1; den <= maxDen; den++) {
    const num = Math.round(ratio * den);
    if (Math.abs(ratio - num / den) < 1e-6) {
      if (num === 0) return '0';
      const g = gcd(Math.abs(num), den);
      const n = num / g;
      const d = den / g;
      const sign = n < 0 ? '-' : '';
      const absN = Math.abs(n);
      if (d === 1) {
        return absN === 1 ? `${sign}${piSym}` : `${sign}${absN}*${piSym}`;
      }
      if (absN === 1) {
        return `${sign}${piSym}/${d}`;
      }
      return `${sign}${absN}*${piSym}/${d}`;
    }
  }
  return cleaned.toFixed(4);
}

/** Compact phase angle display (always formatted neatly for UI chips & tables). */
export function formatPhaseShort(rad: number): string {
  const cleaned = cleanZero(rad, 1e-6);
  if (cleaned === 0) return '0';
  const formatted = formatAnglePi(cleaned, false).replace('*', '');
  return formatted;
}

/** Maps a complex phase angle (-π, π] to a vivid perceptually distinct HSL color. */
export function phaseToColor(rad: number): string {
  const norm = ((rad / (2 * Math.PI)) % 1 + 1) % 1;
  // Offset so 0 rad = cyan (#22d3ee, hue ~190), π/2 = violet (~270), π = rose (~350), -π/2 = amber (~45)
  const hue = (190 + norm * 360) % 360;
  return `hsl(${hue.toFixed(1)}, 88%, 62%)`;
}

function gcd(a: number, b: number): number {
  let x = a;
  let y = b;
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}
