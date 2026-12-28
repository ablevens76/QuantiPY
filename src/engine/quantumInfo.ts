/**
 * Exact quantum information metrics:
 *   - Partial trace → single-qubit reduced density matrix ρ_k
 *   - Bloch sphere vector (x, y, z), radius, spherical angles (θ, φ)
 *   - Purity Tr(ρ^2)
 *   - Exact single-qubit and arbitrary-bipartition Von Neumann entropy S(ρ_A) = -Tr(ρ_A log2 ρ_A)
 *     via real-symmetric embedding + Jacobi eigenvalue diagonalization
 *   - Pure-state and single-qubit Uhlmann fidelity
 *   - Deterministic seeded PRNG (mulberry32) & Born-rule shot sampler
 */

import { cleanZero } from './complex.ts';
import {
  MAX_SHOTS,
  MIN_SHOTS,
  type BlochVector,
  type ComplexMatrix2x2,
  type QubitMetrics,
  type ShotSampleResult,
} from './types.ts';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Computes -λ log2(λ) safely with 0 log2(0) = 0. */
function shannonTermBits(lambda: number): number {
  if (lambda <= 1e-15) return 0;
  return -lambda * Math.log2(lambda);
}

/** Computes the exact 2×2 reduced density matrix ρ_k and Bloch metrics for qubit k. */
export function computeQubitMetrics(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  qubit: number,
): QubitMetrics {
  const dim = re.length;
  const mask = 1 << (numQubits - 1 - qubit);

  let rho00 = 0;
  let rho11 = 0;
  let rho01Re = 0;
  let rho01Im = 0;

  // ρ_k = Tr_{\k}(|ψ⟩⟨ψ|):
  //   ρ_{00} = Σ_{b_k=0} |α_j|^2
  //   ρ_{11} = Σ_{b_k=1} |α_j|^2
  //   ρ_{01} = Σ_{b_k=0} α_j · α_{j|mask}*
  for (let i = 0; i < dim; i++) {
    if ((i & mask) !== 0) continue;
    const j = i | mask;
    const ar = re[i];
    const ai = im[i];
    const br = re[j];
    const bi = im[j];
    rho00 += ar * ar + ai * ai;
    rho11 += br * br + bi * bi;
    rho01Re += ar * br + ai * bi;
    rho01Im += ai * br - ar * bi;
  }

  // Bloch vector: ρ = (I + xX + yY + zZ)/2 =>
  //   x = 2 Re(ρ_01), y = -2 Im(ρ_01), z = ρ_00 - ρ_11
  const x = cleanZero(2 * rho01Re, 1e-12);
  const y = cleanZero(-2 * rho01Im, 1e-12);
  const z = cleanZero(rho00 - rho11, 1e-12);
  const rRaw = Math.sqrt(x * x + y * y + z * z);
  const radius = cleanZero(clamp(rRaw, 0, 1), 1e-12);

  const theta = radius < 1e-12 ? 0 : Math.acos(clamp(z / rRaw, -1, 1));
  const phi = Math.hypot(x, y) < 1e-12 ? 0 : cleanZero(Math.atan2(y, x), 1e-12);

  const purity = clamp(0.5 * (1 + radius * radius), 0.5, 1);

  const lPlus = clamp(0.5 * (1 + radius), 0, 1);
  const lMinus = clamp(0.5 * (1 - radius), 0, 1);
  const entropy = cleanZero(shannonTermBits(lPlus) + shannonTermBits(lMinus), 1e-12);

  const rho: ComplexMatrix2x2 = {
    r00: cleanZero(rho00, 1e-12),
    i00: 0,
    r01: cleanZero(rho01Re, 1e-12),
    i01: cleanZero(rho01Im, 1e-12),
    r10: cleanZero(rho01Re, 1e-12),
    i10: cleanZero(-rho01Im, 1e-12),
    r11: cleanZero(rho11, 1e-12),
    i11: 0,
  };

  const bloch: BlochVector = { x, y, z, radius, theta, phi };

  return {
    qubit,
    rho,
    bloch,
    purity,
    entropy,
    prob0: clamp(cleanZero(rho00, 1e-12), 0, 1),
    prob1: clamp(cleanZero(rho11, 1e-12), 0, 1),
  };
}

export function computeAllQubitMetrics(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
): QubitMetrics[] {
  const out: QubitMetrics[] = [];
  for (let q = 0; q < numQubits; q++) {
    out.push(computeQubitMetrics(re, im, numQubits, q));
  }
  return out;
}

/**
 * Computes exact Von Neumann entanglement entropy S(ρ_A) = -Tr(ρ_A log2 ρ_A)
 * for any bipartition A | B of a pure n-qubit state vector.
 * Uses Schmidt symmetry S(ρ_A) = S(ρ_B) to keep the reduced density matrix at most
 * 2^floor(n/2) × 2^floor(n/2) (≤ 8×8 for n ≤ 6), diagonalized via exact Jacobi sweeps.
 */
export function computeBipartitionEntropy(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  subsetA: readonly number[],
): {
  readonly entropyBits: number;
  readonly purity: number;
  readonly maxEntropyBits: number;
  readonly eigenvalues: readonly number[];
  readonly effectiveSubset: readonly number[];
} {
  const uniqueA = Array.from(new Set(subsetA))
    .filter((q) => q >= 0 && q < numQubits)
    .sort((a, b) => a - b);

  if (uniqueA.length === 0 || uniqueA.length === numQubits) {
    return {
      entropyBits: 0,
      purity: 1,
      maxEntropyBits: 0,
      eigenvalues: [1],
      effectiveSubset: uniqueA,
    };
  }

  const setA = new Set(uniqueA);
  const compB: number[] = [];
  for (let q = 0; q < numQubits; q++) {
    if (!setA.has(q)) compB.push(q);
  }

  // Use the smaller subsystem via Schmidt decomposition symmetry S(ρ_A) = S(ρ_B)
  const sub = uniqueA.length <= compB.length ? uniqueA : compB;
  const env = uniqueA.length <= compB.length ? compB : uniqueA;

  const dSub = 1 << sub.length;
  const dEnv = 1 << env.length;
  const subMasks = sub.map((q) => 1 << (numQubits - 1 - q));
  const envMasks = env.map((q) => 1 << (numQubits - 1 - q));

  // Build reduced density matrix ρ_sub (Hermitian dSub × dSub)
  const rhoRe = new Float64Array(dSub * dSub);
  const rhoIm = new Float64Array(dSub * dSub);

  // Precompute global state indices for each (s, e)
  const idxTable = new Int32Array(dSub * dEnv);
  for (let s = 0; s < dSub; s++) {
    let baseS = 0;
    for (let b = 0; b < sub.length; b++) {
      if ((s >> (sub.length - 1 - b)) & 1) baseS |= subMasks[b];
    }
    for (let e = 0; e < dEnv; e++) {
      let baseE = 0;
      for (let b = 0; b < env.length; b++) {
        if ((e >> (env.length - 1 - b)) & 1) baseE |= envMasks[b];
      }
      idxTable[s * dEnv + e] = baseS | baseE;
    }
  }

  for (let r = 0; r < dSub; r++) {
    for (let c = r; c < dSub; c++) {
      let sumRe = 0;
      let sumIm = 0;
      for (let e = 0; e < dEnv; e++) {
        const ir = idxTable[r * dEnv + e];
        const ic = idxTable[c * dEnv + e];
        // α_{r,e} · α_{c,e}*
        const ar = re[ir];
        const ai = im[ir];
        const br = re[ic];
        const bi = im[ic];
        sumRe += ar * br + ai * bi;
        sumIm += ai * br - ar * bi;
      }
      rhoRe[r * dSub + c] = sumRe;
      rhoIm[r * dSub + c] = sumIm;
      if (r !== c) {
        rhoRe[c * dSub + r] = sumRe;
        rhoIm[c * dSub + r] = -sumIm;
      }
    }
  }

  // Embed Hermitian H = A + iB as real symmetric 2d × 2d matrix [[A, -B], [B, A]].
  // Each eigenvalue of H appears exactly twice in the spectrum of M.
  const n2 = 2 * dSub;
  const mat = new Float64Array(n2 * n2);
  for (let r = 0; r < dSub; r++) {
    for (let c = 0; c < dSub; c++) {
      const a = rhoRe[r * dSub + c];
      const b = rhoIm[r * dSub + c];
      mat[r * n2 + c] = a;
      mat[(r + dSub) * n2 + (c + dSub)] = a;
      mat[r * n2 + (c + dSub)] = -b;
      mat[(r + dSub) * n2 + c] = b;
    }
  }

  const rawEigs = jacobiEigenvaluesSymmetric(mat, n2).sort((a, b) => b - a);
  // Take every second eigenvalue to collapse the exact multiplicity-2 pairing
  const eigenvalues: number[] = [];
  for (let i = 0; i < dSub; i++) {
    const val = Math.max(0, 0.5 * (rawEigs[2 * i] + rawEigs[2 * i + 1]));
    eigenvalues.push(cleanZero(val, 1e-12));
  }

  // Normalize slightly if floating-point rounding shifted trace by ~1e-15
  const trace = eigenvalues.reduce((s, v) => s + v, 0);
  const normEigs = trace > 1e-12 ? eigenvalues.map((v) => v / trace) : eigenvalues;

  let entropy = 0;
  let purity = 0;
  for (const lam of normEigs) {
    entropy += shannonTermBits(lam);
    purity += lam * lam;
  }

  return {
    entropyBits: cleanZero(entropy, 1e-10),
    purity: clamp(cleanZero(purity, 1e-10), 1 / dSub, 1),
    maxEntropyBits: sub.length,
    eigenvalues: normEigs,
    effectiveSubset: sub,
  };
}

/** Classical cyclic Jacobi algorithm for real symmetric matrices (bounded sweeps, quadratic convergence). */
function jacobiEigenvaluesSymmetric(aIn: Float64Array, n: number, maxSweeps = 60): number[] {
  const a = new Float64Array(aIn);
  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOffDiag = 0;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const val = Math.abs(a[p * n + q]);
        if (val > maxOffDiag) maxOffDiag = val;
      }
    }
    if (maxOffDiag < 1e-14) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p * n + q];
        if (Math.abs(apq) < 1e-15) continue;

        const app = a[p * n + p];
        const aqq = a[q * n + q];
        const tau = (aqq - app) / (2 * apq);
        const t =
          tau >= 0
            ? 1 / (tau + Math.sqrt(1 + tau * tau))
            : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        a[p * n + p] = app - t * apq;
        a[q * n + q] = aqq + t * apq;
        a[p * n + q] = 0;
        a[q * n + p] = 0;

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const arp = a[r * n + p];
          const arq = a[r * n + q];
          a[r * n + p] = c * arp - s * arq;
          a[p * n + r] = a[r * n + p];
          a[r * n + q] = s * arp + c * arq;
          a[q * n + r] = a[r * n + q];
        }
      }
    }
  }

  const eigs: number[] = [];
  for (let i = 0; i < n; i++) eigs.push(a[i * n + i]);
  return eigs;
}

/** Pure state fidelity F(|ψ⟩, |φ⟩) = |⟨ψ|φ⟩|^2. */
export function stateFidelity(
  reA: Float64Array,
  imA: Float64Array,
  reB: Float64Array,
  imB: Float64Array,
): number {
  if (reA.length !== reB.length) {
    throw new Error('State vectors must have identical dimension to compute fidelity.');
  }
  let dotRe = 0;
  let dotIm = 0;
  for (let i = 0; i < reA.length; i++) {
    // ⟨A|B⟩ = Σ A_i* · B_i
    dotRe += reA[i] * reB[i] + imA[i] * imB[i];
    dotIm += reA[i] * imB[i] - imA[i] * reB[i];
  }
  return dotRe * dotRe + dotIm * dotIm;
}

/**
 * Single-qubit Uhlmann fidelity F(|ψ⟩, ρ) = ⟨ψ|ρ|ψ⟩ against pure state
 * |ψ⟩ = cos(θ/2)|0⟩ + e^(iφ) sin(θ/2)|1⟩.
 */
export function singleQubitPureFidelity(
  rho: ComplexMatrix2x2,
  theta: number,
  phi: number,
): number {
  const aRe = Math.cos(theta / 2);
  const aIm = 0;
  const bRe = Math.sin(theta / 2) * Math.cos(phi);
  const bIm = Math.sin(theta / 2) * Math.sin(phi);

  // Compute v = ρ|ψ⟩
  const v0Re = rho.r00 * aRe - rho.i00 * aIm + (rho.r01 * bRe - rho.i01 * bIm);
  const v0Im = rho.r00 * aIm + rho.i00 * aRe + (rho.r01 * bIm + rho.i01 * bRe);
  const v1Re = rho.r10 * aRe - rho.i10 * aIm + (rho.r11 * bRe - rho.i11 * bIm);
  const v1Im = rho.r10 * aIm + rho.i10 * aRe + (rho.r11 * bIm + rho.i11 * bRe);

  // ⟨ψ|v⟩
  const fid = aRe * v0Re + aIm * v0Im + (bRe * v1Re + bIm * v1Im);
  return clamp(cleanZero(fid, 1e-12), 0, 1);
}

/** Fast, deterministic 32-bit seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Samples discrete measurement outcomes according to Born probabilities using a seeded PRNG. */
export function sampleShots(
  probabilities: readonly number[],
  numShots: number,
  seed: number,
): ShotSampleResult {
  if (!Number.isInteger(numShots) || numShots < MIN_SHOTS || numShots > MAX_SHOTS) {
    throw new RangeError(`Shot count must be an integer between ${MIN_SHOTS} and ${MAX_SHOTS}.`);
  }
  const n = probabilities.length;
  const counts = new Array<number>(n).fill(0);

  // Build normalized CDF so tiny floating-point drifts never bias the last bucket
  const totalP = probabilities.reduce((acc, p) => acc + Math.max(0, p), 0);
  if (totalP <= 0) {
    throw new Error('Cannot sample shots from a zero-norm probability distribution.');
  }
  const cdf = new Float64Array(n);
  let cum = 0;
  for (let i = 0; i < n; i++) {
    cum += Math.max(0, probabilities[i]) / totalP;
    cdf[i] = cum;
  }
  cdf[n - 1] = 1;

  const rng = createSeededRng(seed);
  for (let s = 0; s < numShots; s++) {
    const r = rng();
    // Binary search CDF for O(log 2^n) sampling
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cdf[mid] < r) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    counts[lo]++;
  }

  const frequencies = counts.map((c) => c / numShots);
  let tvdSum = 0;
  for (let i = 0; i < n; i++) {
    tvdSum += Math.abs(frequencies[i] - Math.max(0, probabilities[i]) / totalP);
  }

  return {
    numShots,
    seed: seed >>> 0,
    counts,
    frequencies,
    totalVariationDistance: 0.5 * tvdSum,
  };
}
