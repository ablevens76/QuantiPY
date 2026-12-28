/**
 * Exact stride-based complex state-vector quantum circuit simulator.
 * Zero giant matrix allocations: operates directly on paired Float64Array (re, im) buffers.
 *
 * Big-endian ket ordering: |q₀ q₁ … q_{n-1}⟩ with qubit k at bit position (n - 1 - k).
 */

import { cleanZero } from './complex.ts';
import { getSingleQubitMatrix } from './gates.ts';
import { computeAllQubitMetrics, createSeededRng } from './quantumInfo.ts';
import {
  CircuitValidationError,
  MAX_QUBITS,
  MAX_STEPS,
  MIN_QUBITS,
  MIN_STEPS,
  type AmplitudeEntry,
  type CircuitState,
  type GateOp,
  type MeasurementRecord,
  type SimulationMode,
  type SimulationResult,
  type StepSnapshot,
} from './types.ts';

export interface SimulateOptions {
  readonly mode?: SimulationMode;
  readonly seed?: number;
}

export function formatKet(index: number, numQubits: number): string {
  return `|${index.toString(2).padStart(numQubits, '0')}⟩`;
}

/** Validates circuit dimensions, gate indices, angles, and slot conflicts before execution. */
export function validateCircuit(circuit: CircuitState): void {
  if (!Number.isInteger(circuit.numQubits) || circuit.numQubits < MIN_QUBITS || circuit.numQubits > MAX_QUBITS) {
    throw new CircuitValidationError(
      `Qubit count must be an integer between ${MIN_QUBITS} and ${MAX_QUBITS} (got ${circuit.numQubits}).`,
    );
  }
  if (!Number.isInteger(circuit.steps) || circuit.steps < MIN_STEPS || circuit.steps > MAX_STEPS) {
    throw new CircuitValidationError(
      `Step count must be an integer between ${MIN_STEPS} and ${MAX_STEPS} (got ${circuit.steps}).`,
    );
  }

  const occupied = new Set<string>();
  const assertQubit = (q: number | undefined, role: string, gate: GateOp): number => {
    if (q === undefined || !Number.isInteger(q) || q < 0 || q >= circuit.numQubits) {
      throw new CircuitValidationError(
        `Gate ${gate.type} (${gate.id}) has invalid ${role} qubit ${String(q)} for ${circuit.numQubits}-qubit circuit.`,
      );
    }
    return q;
  };

  for (const gate of circuit.gates) {
    if (!Number.isInteger(gate.step) || gate.step < 0 || gate.step >= circuit.steps) {
      throw new CircuitValidationError(
        `Gate ${gate.type} (${gate.id}) has step ${gate.step} outside [0, ${circuit.steps - 1}].`,
      );
    }

    const usedQubits: number[] = [assertQubit(gate.target, 'target', gate)];

    if (gate.type === 'CNOT' || gate.type === 'CZ' || gate.type === 'SWAP' || gate.type === 'CP') {
      const c = assertQubit(gate.control, gate.type === 'SWAP' ? 'second SWAP' : 'control', gate);
      if (c === gate.target) {
        throw new CircuitValidationError(
          `Gate ${gate.type} (${gate.id}) cannot use the same qubit Q${c} for both operands.`,
        );
      }
      usedQubits.push(c);
    }

    if (gate.type === 'CCX') {
      const c1 = assertQubit(gate.control, 'first control', gate);
      const c2 = assertQubit(gate.control2, 'second control', gate);
      if (new Set([gate.target, c1, c2]).size !== 3) {
        throw new CircuitValidationError(
          `Toffoli CCX (${gate.id}) requires 3 distinct qubits (got target=Q${gate.target}, c1=Q${c1}, c2=Q${c2}).`,
        );
      }
      usedQubits.push(c1, c2);
    }

    if (gate.type === 'RX' || gate.type === 'RY' || gate.type === 'RZ' || gate.type === 'CP') {
      const angle = gate.angle ?? 0;
      if (!Number.isFinite(angle)) {
        throw new CircuitValidationError(
          `Gate ${gate.type} (${gate.id}) has non-finite rotation angle: ${String(gate.angle)}.`,
        );
      }
    }

    for (const q of usedQubits) {
      const key = `${gate.step}:${q}`;
      if (occupied.has(key)) {
        throw new CircuitValidationError(
          `Overlapping gates detected on Q${q} at step ${gate.step + 1}.`,
        );
      }
      occupied.add(key);
    }
  }
}

function applySingleQubit(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  target: number,
  gate: GateOp,
): void {
  const u = getSingleQubitMatrix(gate.type, gate.angle ?? 0);
  const u00r = u[0][0].re, u00i = u[0][0].im;
  const u01r = u[0][1].re, u01i = u[0][1].im;
  const u10r = u[1][0].re, u10i = u[1][0].im;
  const u11r = u[1][1].re, u11i = u[1][1].im;

  const dim = re.length;
  const mask = 1 << (numQubits - 1 - target);
  const stride = mask << 1;

  for (let base = 0; base < dim; base += stride) {
    for (let offset = 0; offset < mask; offset++) {
      const i0 = base + offset;
      const i1 = i0 | mask;

      const a0r = re[i0];
      const a0i = im[i0];
      const a1r = re[i1];
      const a1i = im[i1];

      re[i0] = u00r * a0r - u00i * a0i + (u01r * a1r - u01i * a1i);
      im[i0] = u00r * a0i + u00i * a0r + (u01r * a1i + u01i * a1r);
      re[i1] = u10r * a0r - u10i * a0i + (u11r * a1r - u11i * a1i);
      im[i1] = u10r * a0i + u10i * a0r + (u11r * a1i + u11i * a1r);
    }
  }
}

function applyCNOT(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  control: number,
  target: number,
): void {
  const dim = re.length;
  const ctrlMask = 1 << (numQubits - 1 - control);
  const tgtMask = 1 << (numQubits - 1 - target);
  for (let i = 0; i < dim; i++) {
    if ((i & ctrlMask) !== 0 && (i & tgtMask) === 0) {
      const j = i | tgtMask;
      const tr = re[i];
      const ti = im[i];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = tr;
      im[j] = ti;
    }
  }
}

function applyCZ(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  control: number,
  target: number,
): void {
  const dim = re.length;
  const bothMask = (1 << (numQubits - 1 - control)) | (1 << (numQubits - 1 - target));
  for (let i = 0; i < dim; i++) {
    if ((i & bothMask) === bothMask) {
      re[i] = -re[i];
      im[i] = -im[i];
    }
  }
}

function applyCP(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  control: number,
  target: number,
  angle: number,
): void {
  const dim = re.length;
  const bothMask = (1 << (numQubits - 1 - control)) | (1 << (numQubits - 1 - target));
  const cosT = Math.cos(angle);
  const sinT = Math.sin(angle);
  for (let i = 0; i < dim; i++) {
    if ((i & bothMask) === bothMask) {
      const r = re[i];
      const ii = im[i];
      re[i] = r * cosT - ii * sinT;
      im[i] = r * sinT + ii * cosT;
    }
  }
}

function applySWAP(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  qA: number,
  qB: number,
): void {
  const dim = re.length;
  const maskA = 1 << (numQubits - 1 - qA);
  const maskB = 1 << (numQubits - 1 - qB);
  for (let i = 0; i < dim; i++) {
    if ((i & maskA) !== 0 && (i & maskB) === 0) {
      const j = (i ^ maskA) | maskB;
      const tr = re[i];
      const ti = im[i];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = tr;
      im[j] = ti;
    }
  }
}

function applyCCX(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  control1: number,
  control2: number,
  target: number,
): void {
  const dim = re.length;
  const ctrlMask = (1 << (numQubits - 1 - control1)) | (1 << (numQubits - 1 - control2));
  const tgtMask = 1 << (numQubits - 1 - target);
  for (let i = 0; i < dim; i++) {
    if ((i & ctrlMask) === ctrlMask && (i & tgtMask) === 0) {
      const j = i | tgtMask;
      const tr = re[i];
      const ti = im[i];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = tr;
      im[j] = ti;
    }
  }
}

function applyMeasurementCollapse(
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
  target: number,
  rng: () => number,
): { readonly outcome: 0 | 1; readonly probability: number } {
  const dim = re.length;
  const mask = 1 << (numQubits - 1 - target);
  let p0 = 0;
  for (let i = 0; i < dim; i++) {
    if ((i & mask) === 0) {
      p0 += re[i] * re[i] + im[i] * im[i];
    }
  }
  const p1 = Math.max(0, 1 - p0);
  const outcome: 0 | 1 = rng() < p0 ? 0 : 1;
  const prob = outcome === 0 ? p0 : p1;
  const normFactor = prob > 1e-15 ? 1 / Math.sqrt(prob) : 1;

  for (let i = 0; i < dim; i++) {
    const bit = (i & mask) !== 0 ? 1 : 0;
    if (bit === outcome) {
      re[i] *= normFactor;
      im[i] *= normFactor;
    } else {
      re[i] = 0;
      im[i] = 0;
    }
  }
  return { outcome, probability: prob };
}

function computeNormAndProbs(re: Float64Array, im: Float64Array): { norm: number; probabilities: number[] } {
  const dim = re.length;
  const probabilities = new Array<number>(dim);
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    const p = re[i] * re[i] + im[i] * im[i];
    probabilities[i] = p;
    norm += p;
  }
  return { norm, probabilities };
}

function buildSnapshot(
  step: number,
  label: string,
  re: Float64Array,
  im: Float64Array,
  numQubits: number,
): StepSnapshot {
  const reCopy = new Float64Array(re);
  const imCopy = new Float64Array(im);
  const { norm, probabilities } = computeNormAndProbs(reCopy, imCopy);
  const qubits = computeAllQubitMetrics(reCopy, imCopy, numQubits);
  return { step, label, re: reCopy, im: imCopy, norm, probabilities, qubits };
}

function describeStep(gates: readonly GateOp[]): string {
  if (gates.length === 0) return 'Identity';
  return gates
    .map((g) => {
      if (g.label) return g.label;
      if (g.type === 'CNOT') return `CNOT(q${g.control}→q${g.target})`;
      if (g.type === 'CZ') return `CZ(q${g.control},q${g.target})`;
      if (g.type === 'SWAP') return `SWAP(q${g.target},q${g.control})`;
      if (g.type === 'CP') return `CP(q${g.control},q${g.target})`;
      if (g.type === 'CCX') return `CCX(q${g.control},q${g.control2}→q${g.target})`;
      return `${g.type}(q${g.target})`;
    })
    .join(', ');
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Runs an exact state-vector simulation of the given circuit.
 * In `'coherent'` mode (default), terminal measurements preserve coherent amplitudes
 * for Bloch/phase inspection while mid-circuit measurements (followed by later gates
 * on any qubit) perform genuine Born-rule projective collapse.
 * In `'collapse'` mode, every `M` gate performs projective collapse with `seed`.
 */
export function simulateCircuit(
  circuit: CircuitState,
  options: SimulateOptions = {},
): SimulationResult {
  const t0 = nowMs();
  validateCircuit(circuit);

  const mode: SimulationMode = options.mode ?? 'coherent';
  const seed = (options.seed ?? 42) >>> 0;
  const rng = createSeededRng(seed);

  const { numQubits, steps, gates } = circuit;
  const dim = 1 << numQubits;
  const re = new Float64Array(dim);
  const im = new Float64Array(dim);
  re[0] = 1; // Initial state |00…0⟩

  // Group gates by step column and track the last non-measurement step
  const byStep: GateOp[][] = Array.from({ length: steps }, () => []);
  let lastUnitaryStep = -1;
  for (const g of gates) {
    byStep[g.step].push(g);
    if (g.type !== 'M' && g.step > lastUnitaryStep) {
      lastUnitaryStep = g.step;
    }
  }

  const snapshots: StepSnapshot[] = [
    buildSnapshot(0, `Init ${formatKet(0, numQubits)}`, re, im, numQubits),
  ];
  const measurements: MeasurementRecord[] = [];
  let classicalCounter = 0;

  for (let s = 0; s < steps; s++) {
    const columnGates = byStep[s];
    // Deterministic execution ordering within a column (non-measurement gates first, sorted by target)
    columnGates.sort((a, b) => {
      if (a.type === 'M' && b.type !== 'M') return 1;
      if (a.type !== 'M' && b.type === 'M') return -1;
      return a.target - b.target;
    });

    for (const gate of columnGates) {
      switch (gate.type) {
        case 'H':
        case 'X':
        case 'Y':
        case 'Z':
        case 'S':
        case 'T':
        case 'RX':
        case 'RY':
        case 'RZ':
          applySingleQubit(re, im, numQubits, gate.target, gate);
          break;
        case 'CNOT':
          applyCNOT(re, im, numQubits, gate.control!, gate.target);
          break;
        case 'CZ':
          applyCZ(re, im, numQubits, gate.control!, gate.target);
          break;
        case 'CP':
          applyCP(re, im, numQubits, gate.control!, gate.target, gate.angle ?? 0);
          break;
        case 'SWAP':
          applySWAP(re, im, numQubits, gate.target, gate.control!);
          break;
        case 'CCX':
          applyCCX(re, im, numQubits, gate.control!, gate.control2!, gate.target);
          break;
        case 'M': {
          const isMidCircuit = s < lastUnitaryStep;
          if (mode === 'collapse' || isMidCircuit) {
            const cBit = gate.classicalBit ?? classicalCounter++;
            const { outcome, probability } = applyMeasurementCollapse(re, im, numQubits, gate.target, rng);
            measurements.push({ step: s, qubit: gate.target, classicalBit: cBit, outcome, probability });
          } else {
            // Preserve coherent statevector for exact Born-probability/Bloch/phase inspection
            classicalCounter++;
          }
          break;
        }
      }
    }

    snapshots.push(buildSnapshot(s + 1, describeStep(columnGates), re, im, numQubits));
  }

  const finalSnap = snapshots[snapshots.length - 1];
  const amplitudes: AmplitudeEntry[] = [];
  for (let i = 0; i < dim; i++) {
    const r = cleanZero(re[i], 1e-12);
    const ii = cleanZero(im[i], 1e-12);
    const prob = finalSnap.probabilities[i];
    const mag = Math.sqrt(prob);
    const phase = mag < 1e-12 ? 0 : cleanZero(Math.atan2(ii, r), 1e-12);
    amplitudes.push({
      index: i,
      ket: formatKet(i, numQubits),
      re: r,
      im: ii,
      magnitude: mag,
      probability: prob,
      phase,
    });
  }

  const minPurity = Math.min(...finalSnap.qubits.map((q) => q.purity));
  const maxSingleQubitEntropy = Math.max(...finalSnap.qubits.map((q) => q.entropy));
  const executionTimeMs = Math.max(0, nowMs() - t0);

  return {
    numQubits,
    steps,
    mode,
    seed,
    re,
    im,
    amplitudes,
    probabilities: finalSnap.probabilities,
    norm: finalSnap.norm,
    normError: Math.abs(1 - finalSnap.norm),
    qubits: finalSnap.qubits,
    minPurity,
    maxSingleQubitEntropy,
    isEntangled: numQubits > 1 && maxSingleQubitEntropy > 1e-6,
    measurements,
    snapshots,
    executionTimeMs,
  };
}

/**
 * Returns the exact Hermitian-conjugate inverse U† of a unitary circuit (dropping measurement gates).
 * Useful for verifying QFT⁻¹ · QFT = I and testing circuit reversibility.
 */
export function invertCircuit(circuit: CircuitState, idPrefix = 'inv'): CircuitState {
  const unitaryGates = circuit.gates.filter((g) => g.type !== 'M');
  if (unitaryGates.length === 0) {
    return { numQubits: circuit.numQubits, steps: circuit.steps, gates: [] };
  }
  const maxStep = Math.max(...unitaryGates.map((g) => g.step));
  const inverted: GateOp[] = unitaryGates.map((g, idx) => {
    const step = maxStep - g.step;
    const baseId = `${idPrefix}-${idx}`;
    switch (g.type) {
      case 'S':
        return { ...g, id: baseId, type: 'RZ', angle: -Math.PI / 2, step };
      case 'T':
        return { ...g, id: baseId, type: 'RZ', angle: -Math.PI / 4, step };
      case 'RX':
      case 'RY':
      case 'RZ':
      case 'CP':
        return { ...g, id: baseId, angle: -(g.angle ?? 0), step };
      default:
        // H, X, Y, Z, CNOT, CZ, SWAP, CCX are all self-inverse (Hermitian)
        return { ...g, id: baseId, step };
    }
  });
  return {
    numQubits: circuit.numQubits,
    steps: Math.max(circuit.steps, maxStep + 1),
    gates: inverted,
  };
}

/** Concatenates circuit B immediately after circuit A (requiring identical numQubits). */
export function appendCircuit(a: CircuitState, b: CircuitState): CircuitState {
  if (a.numQubits !== b.numQubits) {
    throw new CircuitValidationError('Cannot compose circuits with different qubit counts.');
  }
  const aUnitary = a.gates.filter((g) => g.type !== 'M');
  const offset = aUnitary.length > 0 ? Math.max(...aUnitary.map((g) => g.step)) + 1 : 0;
  const shiftedB = b.gates.map((g, i) => ({
    ...g,
    id: `app-${i}-${g.id}`,
    step: g.step + offset,
  }));
  const maxEnd = Math.max(
    a.steps,
    shiftedB.length > 0 ? Math.max(...shiftedB.map((g) => g.step)) + 1 : 0,
  );
  if (maxEnd > MAX_STEPS) {
    throw new CircuitValidationError(`Combined circuit exceeds maximum ${MAX_STEPS} steps.`);
  }
  return {
    numQubits: a.numQubits,
    steps: maxEnd,
    gates: [...aUnitary, ...shiftedB],
  };
}
