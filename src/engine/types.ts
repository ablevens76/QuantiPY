/**
 * Core type definitions for QuantiPY's exact state-vector quantum circuit engine.
 * Uses erasable TypeScript syntax (union literals, no enums) so Node 24 runs tests directly.
 *
 * Bit-ordering convention (big-endian / textbook Nielsen & Chuang order):
 *   Basis ket |q₀ q₁ … q_{n-1}⟩ maps qubit k to bit position (n - 1 - k).
 *   Example for n = 2: index 2 = 0b10 corresponds to |q₀=1, q₁=0⟩ = |10⟩.
 */

export const SINGLE_GATES = ['H', 'X', 'Y', 'Z', 'S', 'T'] as const;
export const ROTATION_GATES = ['RX', 'RY', 'RZ'] as const;
export const MULTI_GATES = ['CNOT', 'CZ', 'SWAP', 'CP', 'CCX'] as const;
export const MEASURE_GATES = ['M'] as const;

export const ALL_GATE_TYPES = [
  ...SINGLE_GATES,
  ...ROTATION_GATES,
  ...MULTI_GATES,
  ...MEASURE_GATES,
] as const;

export type GateType = (typeof ALL_GATE_TYPES)[number];

export type GateCategory = 'pauli' | 'superposition' | 'phase' | 'rotation' | 'entangle' | 'measure';

export type SimulationMode = 'coherent' | 'collapse';

export interface GateOp {
  readonly id: string;
  readonly type: GateType;
  /** Primary target qubit (or first operand for SWAP). */
  readonly target: number;
  /** Control qubit (CNOT, CZ, CP, first control of CCX) or second operand for SWAP. */
  readonly control?: number;
  /** Second control qubit for CCX (Toffoli). */
  readonly control2?: number;
  /** Rotation angle θ in radians for RX, RY, RZ, CP. */
  readonly angle?: number;
  /** Discrete column step (0 .. steps-1). */
  readonly step: number;
  /** Optional classical bit index recorded during measurement. */
  readonly classicalBit?: number;
  /** Optional human-readable label (e.g. "Oracle", "Init |ψ⟩"). */
  readonly label?: string;
}

export interface CircuitState {
  readonly numQubits: number;
  readonly steps: number;
  readonly gates: readonly GateOp[];
}

export interface AmplitudeEntry {
  readonly index: number;
  readonly ket: string;
  readonly re: number;
  readonly im: number;
  readonly magnitude: number;
  readonly probability: number;
  readonly phase: number;
}

export interface BlochVector {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Bloch vector length r = sqrt(x^2 + y^2 + z^2) in [0, 1]. */
  readonly radius: number;
  /** Polar angle θ ∈ [0, π]. */
  readonly theta: number;
  /** Azimuthal angle φ ∈ (-π, π]. */
  readonly phi: number;
}

export interface ComplexMatrix2x2 {
  readonly r00: number;
  readonly i00: number;
  readonly r01: number;
  readonly i01: number;
  readonly r10: number;
  readonly i10: number;
  readonly r11: number;
  readonly i11: number;
}

export interface QubitMetrics {
  readonly qubit: number;
  readonly rho: ComplexMatrix2x2;
  readonly bloch: BlochVector;
  /** Tr(ρ_k^2) ∈ [0.5, 1]. 1 = pure, 0.5 = maximally mixed/entangled. */
  readonly purity: number;
  /** Von Neumann entropy S(ρ_k) in bits ∈ [0, 1]. */
  readonly entropy: number;
  /** Probability of measuring |0⟩ on qubit k. */
  readonly prob0: number;
  /** Probability of measuring |1⟩ on qubit k. */
  readonly prob1: number;
}

export interface MeasurementRecord {
  readonly step: number;
  readonly qubit: number;
  readonly classicalBit: number;
  readonly outcome: 0 | 1;
  readonly probability: number;
}

export interface StepSnapshot {
  readonly step: number; // 0 = initial |0…0⟩, s+1 = after column s
  readonly label: string;
  readonly re: Float64Array;
  readonly im: Float64Array;
  readonly norm: number;
  readonly probabilities: readonly number[];
  readonly qubits: readonly QubitMetrics[];
}

export interface SimulationResult {
  readonly numQubits: number;
  readonly steps: number;
  readonly mode: SimulationMode;
  readonly seed: number;
  readonly re: Float64Array;
  readonly im: Float64Array;
  readonly amplitudes: readonly AmplitudeEntry[];
  readonly probabilities: readonly number[];
  readonly norm: number;
  readonly normError: number;
  readonly qubits: readonly QubitMetrics[];
  readonly minPurity: number;
  readonly maxSingleQubitEntropy: number;
  readonly isEntangled: boolean;
  readonly measurements: readonly MeasurementRecord[];
  readonly snapshots: readonly StepSnapshot[];
  readonly executionTimeMs: number;
}

export interface ShotSampleResult {
  readonly numShots: number;
  readonly seed: number;
  readonly counts: readonly number[];
  readonly frequencies: readonly number[];
  /** Total variation distance 0.5 * Σ |f_i - p_i| between empirical and Born probs. */
  readonly totalVariationDistance: number;
}

export interface Preset {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly category: 'foundations' | 'entanglement' | 'protocol' | 'algorithm';
  readonly description: string;
  readonly physicsNote: string;
  readonly circuit: CircuitState;
  /** Optional reference qubit & pure state target for verifying teleportation fidelity. */
  readonly expectedSingleQubit?: {
    readonly qubit: number;
    readonly theta: number;
    readonly phi: number;
  };
}

export class CircuitValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CircuitValidationError';
  }
}

export const MIN_QUBITS = 1;
export const MAX_QUBITS = 6;
export const MIN_STEPS = 1;
export const MAX_STEPS = 24;
export const MIN_SHOTS = 1;
export const MAX_SHOTS = 100_000;
