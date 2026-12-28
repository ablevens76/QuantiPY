/**
 * Scientifically exact, textbook-verified quantum circuit presets.
 */

import type { CircuitState, GateOp, Preset } from './types.ts';

function buildGrover3QubitTarget101(): CircuitState {
  const gates: GateOp[] = [
    // Step 0: Uniform superposition |+++⟩
    { id: 'g3-h0-0', type: 'H', target: 0, step: 0, label: 'Init |+⟩' },
    { id: 'g3-h1-0', type: 'H', target: 1, step: 0 },
    { id: 'g3-h2-0', type: 'H', target: 2, step: 0 },
  ];

  const appendIteration = (iter: number, start: number) => {
    const p = `g3-i${iter}`;
    // Phase Oracle marking |101⟩ (X on q1 converts |101⟩ → |111⟩, H·CCX·H = CCZ)
    gates.push(
      { id: `${p}-ox1`, type: 'X', target: 1, step: start, label: `Oracle #${iter}` },
      { id: `${p}-oh1`, type: 'H', target: 2, step: start },
      { id: `${p}-occ`, type: 'CCX', target: 2, control: 0, control2: 1, step: start + 1 },
      { id: `${p}-ox2`, type: 'X', target: 1, step: start + 2 },
      { id: `${p}-oh2`, type: 'H', target: 2, step: start + 2 },
    );
    // Grover Diffusion Operator: H⊗3 · X⊗3 · CCZ · X⊗3 · H⊗3
    gates.push(
      { id: `${p}-dh0a`, type: 'H', target: 0, step: start + 3, label: `Diff #${iter}` },
      { id: `${p}-dh1a`, type: 'H', target: 1, step: start + 3 },
      { id: `${p}-dh2a`, type: 'H', target: 2, step: start + 3 },
      { id: `${p}-dx0a`, type: 'X', target: 0, step: start + 4 },
      { id: `${p}-dx1a`, type: 'X', target: 1, step: start + 4 },
      { id: `${p}-dx2a`, type: 'X', target: 2, step: start + 4 },
      { id: `${p}-dh2m1`, type: 'H', target: 2, step: start + 5 },
      { id: `${p}-dcc`, type: 'CCX', target: 2, control: 0, control2: 1, step: start + 6 },
      { id: `${p}-dh2m2`, type: 'H', target: 2, step: start + 7 },
      { id: `${p}-dx0b`, type: 'X', target: 0, step: start + 8 },
      { id: `${p}-dx1b`, type: 'X', target: 1, step: start + 8 },
      { id: `${p}-dx2b`, type: 'X', target: 2, step: start + 8 },
      { id: `${p}-dh0b`, type: 'H', target: 0, step: start + 9 },
      { id: `${p}-dh1b`, type: 'H', target: 1, step: start + 9 },
      { id: `${p}-dh2b`, type: 'H', target: 2, step: start + 9 },
    );
  };

  // Optimal iterations for N=8 is floor(π/4 * √8) = 2 → P(|101⟩) = 121/128 = 94.53125%
  appendIteration(1, 1);
  appendIteration(2, 11);

  return {
    numQubits: 3,
    steps: 21,
    gates,
  };
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'superposition',
    name: 'Superposition |+⟩',
    shortName: 'Superposition',
    category: 'foundations',
    description: 'Places a single qubit into equal superposition |+⟩ = (|0⟩ + |1⟩)/√2 on the Bloch equator.',
    physicsNote: 'H rotates |0⟩ from the north pole (+Z) to the +X axis. Try adding Z or T followed by another H to watch constructive and destructive interference!',
    circuit: {
      numQubits: 1,
      steps: 4,
      gates: [
        { id: 'sup-h0', type: 'H', target: 0, step: 0, label: 'H → |+⟩' },
      ],
    },
  },
  {
    id: 'bell-phi-plus',
    name: 'Bell State |Φ⁺⟩',
    shortName: 'Bell Φ⁺',
    category: 'entanglement',
    description: 'Canonical two-qubit maximally entangled state (|00⟩ + |11⟩)/√2.',
    physicsNote: 'Each qubit individually has Bloch radius r = 0, purity Tr(ρ²) = 0.5, and Von Neumann entropy S(ρ₀) = 1.000 bit — all information lives in joint correlations.',
    circuit: {
      numQubits: 2,
      steps: 4,
      gates: [
        { id: 'bell-h0', type: 'H', target: 0, step: 0 },
        { id: 'bell-cx', type: 'CNOT', target: 1, control: 0, step: 1 },
        { id: 'bell-m0', type: 'M', target: 0, step: 2, classicalBit: 0 },
        { id: 'bell-m1', type: 'M', target: 1, step: 2, classicalBit: 1 },
      ],
    },
  },
  {
    id: 'ghz-3',
    name: 'GHZ State (3-Qubit)',
    shortName: 'GHZ (3q)',
    category: 'entanglement',
    description: 'Greenberger–Horne–Zeilinger state (|000⟩ + |111⟩)/√2 exhibiting genuine tripartite entanglement.',
    physicsNote: 'Every single-qubit cut and every two-qubit bipartition yields S(ρ_A) = 1.000 bit. Measuring just one qubit collapses the entire 3-qubit register instantaneously.',
    circuit: {
      numQubits: 3,
      steps: 5,
      gates: [
        { id: 'ghz-h0', type: 'H', target: 0, step: 0 },
        { id: 'ghz-cx1', type: 'CNOT', target: 1, control: 0, step: 1 },
        { id: 'ghz-cx2', type: 'CNOT', target: 2, control: 1, step: 2 },
        { id: 'ghz-m0', type: 'M', target: 0, step: 3, classicalBit: 0 },
        { id: 'ghz-m1', type: 'M', target: 1, step: 3, classicalBit: 1 },
        { id: 'ghz-m2', type: 'M', target: 2, step: 3, classicalBit: 2 },
      ],
    },
  },
  {
    id: 'teleportation',
    name: 'Quantum Teleportation',
    shortName: 'Teleportation',
    category: 'protocol',
    description: 'Teleports Alice’s arbitrary state |ψ⟩ = Rz(π/4)Ry(π/3)|0⟩ on q0 to Bob’s qubit q2 using an EPR pair and deferred measurement.',
    physicsNote: 'By the Principle of Deferred Measurement, CNOT(q1→q2) and CZ(q0→q2) are mathematically equivalent to classical feed-forward corrections. Bob’s q2 ends pure (purity 1.000) with Uhlmann fidelity F = 1.000000.',
    circuit: {
      numQubits: 3,
      steps: 8,
      gates: [
        { id: 'tp-ry', type: 'RY', target: 0, angle: Math.PI / 3, step: 0, label: 'Prep |ψ⟩' },
        { id: 'tp-rz', type: 'RZ', target: 0, angle: Math.PI / 4, step: 1 },
        { id: 'tp-eh', type: 'H', target: 1, step: 2, label: 'EPR Pair' },
        { id: 'tp-ec', type: 'CNOT', target: 2, control: 1, step: 3 },
        { id: 'tp-bc', type: 'CNOT', target: 1, control: 0, step: 4, label: 'Bell Meas' },
        { id: 'tp-bh', type: 'H', target: 0, step: 5 },
        { id: 'tp-cx', type: 'CNOT', target: 2, control: 1, step: 6, label: 'X Fix' },
        { id: 'tp-cz', type: 'CZ', target: 2, control: 0, step: 7, label: 'Z Fix' },
      ],
    },
    expectedSingleQubit: {
      qubit: 2,
      theta: Math.PI / 3,
      phi: Math.PI / 4,
    },
  },
  {
    id: 'deutsch-jozsa',
    name: 'Deutsch–Jozsa (Balanced)',
    shortName: 'Deutsch–Jozsa',
    category: 'algorithm',
    description: 'Distinguishes balanced f(x₀,x₁) = x₀ ⊕ x₁ from constant functions in a single oracle query.',
    physicsNote: 'Phase kickback imprints (−1)^f(x) onto the input register. Final Hadamards interfere |00⟩ destructively to 0 and concentrate 100% probability onto |11⟩ on (q0, q1).',
    circuit: {
      numQubits: 3,
      steps: 5,
      gates: [
        { id: 'dj-x2', type: 'X', target: 2, step: 0, label: 'Ancilla |−⟩' },
        { id: 'dj-h0a', type: 'H', target: 0, step: 1 },
        { id: 'dj-h1a', type: 'H', target: 1, step: 1 },
        { id: 'dj-h2a', type: 'H', target: 2, step: 1 },
        { id: 'dj-o0', type: 'CNOT', target: 2, control: 0, step: 2, label: 'Oracle x₀⊕x₁' },
        { id: 'dj-o1', type: 'CNOT', target: 2, control: 1, step: 3 },
        { id: 'dj-h0b', type: 'H', target: 0, step: 4, label: 'Interfere' },
        { id: 'dj-h1b', type: 'H', target: 1, step: 4 },
      ],
    },
  },
  {
    id: 'grover-2q',
    name: "Grover's Search (2q → |11⟩)",
    shortName: 'Grover 2q',
    category: 'algorithm',
    description: 'Single-iteration Grover amplitude amplification locating marked state |11⟩ with 100.0% exact probability.',
    physicsNote: 'CZ flips the phase of |11⟩; the diffusion operator reflects amplitudes about the mean, rotating the state vector squarely onto |11⟩ in one query (quadratic speedup vs classical search).',
    circuit: {
      numQubits: 2,
      steps: 7,
      gates: [
        { id: 'g2-h0a', type: 'H', target: 0, step: 0, label: 'Init' },
        { id: 'g2-h1a', type: 'H', target: 1, step: 0 },
        { id: 'g2-cz1', type: 'CZ', target: 1, control: 0, step: 1, label: 'Oracle |11⟩' },
        { id: 'g2-h0b', type: 'H', target: 0, step: 2, label: 'Diffuse' },
        { id: 'g2-h1b', type: 'H', target: 1, step: 2 },
        { id: 'g2-x0a', type: 'X', target: 0, step: 3 },
        { id: 'g2-x1a', type: 'X', target: 1, step: 3 },
        { id: 'g2-cz2', type: 'CZ', target: 1, control: 0, step: 4 },
        { id: 'g2-x0b', type: 'X', target: 0, step: 5 },
        { id: 'g2-x1b', type: 'X', target: 1, step: 5 },
        { id: 'g2-h0c', type: 'H', target: 0, step: 6 },
        { id: 'g2-h1c', type: 'H', target: 1, step: 6 },
      ],
    },
  },
  {
    id: 'grover-3q',
    name: "Grover's Search (3q → |101⟩)",
    shortName: 'Grover 3q',
    category: 'algorithm',
    description: 'Two exact Grover iterations searching N = 8 states for |101⟩, reaching P(|101⟩) = 121/128 (94.53%).',
    physicsNote: 'With θ = arcsin(1/√8), 2 iterations rotate to 5θ giving exact success probability sin²(5θ) = 121/128 = 0.9453125 — compared to 25% expected from two classical guesses.',
    circuit: buildGrover3QubitTarget101(),
  },
  {
    id: 'qft-3',
    name: 'Quantum Fourier Transform (3q)',
    shortName: 'QFT (3q)',
    category: 'algorithm',
    description: 'Exact 3-qubit QFT applied to basis state |101⟩ (j = 5), encoding frequency 5/8 into relative phases.',
    physicsNote: 'Every basis ket |k⟩ has uniform probability 1/8 = 12.5%, while its phase dial rotates cleanly by 2π·(5k)/8. Click "Append U†" to invert QFT and recover |101⟩ with fidelity 1.000000!',
    circuit: {
      numQubits: 3,
      steps: 8,
      gates: [
        { id: 'qft-x0', type: 'X', target: 0, step: 0, label: 'Prep |101⟩' },
        { id: 'qft-x2', type: 'X', target: 2, step: 0 },
        { id: 'qft-h0', type: 'H', target: 0, step: 1, label: 'QFT' },
        { id: 'qft-cp10', type: 'CP', target: 0, control: 1, angle: Math.PI / 2, step: 2 },
        { id: 'qft-cp20', type: 'CP', target: 0, control: 2, angle: Math.PI / 4, step: 3 },
        { id: 'qft-h1', type: 'H', target: 1, step: 4 },
        { id: 'qft-cp21', type: 'CP', target: 1, control: 2, angle: Math.PI / 2, step: 5 },
        { id: 'qft-h2', type: 'H', target: 2, step: 6 },
        { id: 'qft-sw', type: 'SWAP', target: 0, control: 2, step: 7, label: 'Bit-Rev' },
      ],
    },
  },
];

export const DEFAULT_PRESET = PRESETS[1]; // Bell State |Φ⁺⟩
