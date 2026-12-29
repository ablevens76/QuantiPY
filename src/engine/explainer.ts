/**
 * Deterministic, offline Quantum Physics Tutor & Circuit Explainer.
 * Grounded strictly in the live exact state vector, reduced density matrices,
 * and circuit topology — zero LLM hallucinations, zero API keys required.
 */

import { formatComplex, formatPhaseShort } from './complex.ts';
import type { CircuitState, SimulationResult } from './types.ts';

export interface TutorReply {
  readonly title: string;
  readonly paragraphs: readonly string[];
  readonly bulletPoints: readonly string[];
}

export const QUICK_PROMPTS: readonly string[] = [
  'Explain this circuit',
  'Is this state entangled?',
  'How does interference work?',
  'Check unitarity & norm',
  'Explain Bloch sphere purity',
  'Qubits vs Trits (optical)',
];

/** Produces a concise, mathematically exact summary of the current simulation state. */
export function explainCircuitState(
  circuit: CircuitState,
  result: SimulationResult,
  activeStep?: number,
): TutorReply {
  const snapIdx =
    activeStep !== undefined && activeStep >= 0 && activeStep < result.snapshots.length
      ? activeStep
      : result.snapshots.length - 1;
  const snap = result.snapshots[snapIdx];
  const nonZero = result.amplitudes
    .map((a, idx) => {
      const re = snap.re[idx];
      const im = snap.im[idx];
      const prob = re * re + im * im;
      return { ket: a.ket, re, im, prob, phase: Math.atan2(im, re) };
    })
    .filter((x) => x.prob > 1e-6)
    .sort((a, b) => b.prob - a.prob);

  const gateCounts = new Map<string, number>();
  for (const g of circuit.gates) {
    gateCounts.set(g.type, (gateCounts.get(g.type) ?? 0) + 1);
  }
  const summaryGates =
    circuit.gates.length === 0
      ? 'no gates (pure ground state)'
      : Array.from(gateCounts.entries())
          .map(([t, c]) => `${c}× ${t}`)
          .join(', ');

  const maxEnt = Math.max(...snap.qubits.map((q) => q.entropy));
  const minPur = Math.min(...snap.qubits.map((q) => q.purity));
  const entText =
    circuit.numQubits === 1
      ? 'A single-qubit register cannot be entangled with another qubit; its pure Bloch radius is r = 1.000.'
      : maxEnt > 0.999
        ? `Maximally entangled across at least one single-qubit cut: max S(ρₖ) = ${maxEnt.toFixed(3)} bit, min purity Tr(ρₖ²) = ${minPur.toFixed(3)}.`
        : maxEnt > 1e-5
          ? `Partially entangled: max single-qubit Von Neumann entropy S(ρₖ) = ${maxEnt.toFixed(3)} bit, min purity = ${minPur.toFixed(3)}.`
          : `Separable (product state): every qubit is pure with S(ρₖ) = 0.000 bit and Bloch radius r = 1.000.`;

  const topKets = nonZero
    .slice(0, 6)
    .map(
      (x) =>
        `${x.ket}: ${formatComplex({ re: x.re, im: x.im }, 3)} (P = ${(x.prob * 100).toFixed(2)}%, φ = ${formatPhaseShort(x.phase)})`,
    );
  if (nonZero.length > 6) {
    topKets.push(`… plus ${nonZero.length - 6} more non-zero basis states (total ${nonZero.length} of ${1 << circuit.numQubits}).`);
  }

  return {
    title: `Step ${snap.step}/${circuit.steps} — ${snap.label}`,
    paragraphs: [
      `This ${circuit.numQubits}-qubit circuit contains ${summaryGates} spanning a 2^${circuit.numQubits} = ${1 << circuit.numQubits}-dimensional complex Hilbert space.`,
      entText,
    ],
    bulletPoints: [
      `Norm conservation: Σ|αᵢ|² = ${snap.norm.toFixed(12)} (drift ${Math.abs(1 - snap.norm).toExponential(2)}).`,
      ...topKets,
    ],
  };
}

/** Answers user physics questions deterministically using the live circuit & state metrics. */
export function answerTutorQuestion(
  question: string,
  circuit: CircuitState,
  result: SimulationResult,
  activeStep?: number,
): TutorReply {
  const q = question.toLowerCase().trim();
  const snapIdx =
    activeStep !== undefined && activeStep >= 0 && activeStep < result.snapshots.length
      ? activeStep
      : result.snapshots.length - 1;
  const snap = result.snapshots[snapIdx];

  if (!q || q.includes('explain') || q.includes('this circuit') || q.includes('summary') || q.includes('what does')) {
    return explainCircuitState(circuit, result, snapIdx);
  }

  if (q.includes('entangl') || q.includes('bell') || q.includes('ghz') || q.includes('schmidt')) {
    const perQubit = snap.qubits.map(
      (m) => `q${m.qubit}: S(ρ)=${m.entropy.toFixed(3)} bit, Tr(ρ²)=${m.purity.toFixed(3)}, r=${m.bloch.radius.toFixed(3)}`,
    );
    return {
      title: 'Entanglement & Von Neumann Entropy',
      paragraphs: [
        'For a pure global state |ψ⟩, a subsystem A is entangled with its complement B if and only if its reduced density matrix ρ_A = Tr_B(|ψ⟩⟨ψ|) is mixed: Tr(ρ_A²) < 1, equivalently Von Neumann entropy S(ρ_A) = −Tr(ρ_A log₂ ρ_A) > 0.',
        circuit.numQubits === 1
          ? 'Add a second qubit (CNOT, CZ, or CP after H) to create entanglement.'
          : 'Open the Bloch & Entanglement tab to toggle arbitrary bipartition cuts A | B computed via exact Jacobi diagonalization.',
      ],
      bulletPoints: perQubit,
    };
  }

  if (q.includes('interfer') || q.includes('phase') || q.includes('wave') || q.includes('destructive') || q.includes('constructive')) {
    const hasH = circuit.gates.some((g) => g.type === 'H');
    const hasPhase = circuit.gates.some((g) => ['Z', 'S', 'T', 'RZ', 'CZ', 'CP'].includes(g.type));
    return {
      title: 'Quantum Interference & Relative Phase',
      paragraphs: [
        'Just like coherent optical waves, basis amplitudes are complex numbers α = |α|e^(iφ). Probabilities follow the Born rule P = |α|², so a phase alone does not change measurement odds until a mixing gate (such as H or Ry) recombines paths.',
        hasH && hasPhase
          ? 'Your circuit combines superposition (H) and phase control — ideal for constructive reinforcement of target states and destructive cancellation of wrong answers!'
          : 'Tip: try placing H → Z → H on Q0 to see phase kickback cancel |0⟩ completely and drive |1⟩ to 100%.',
      ],
      bulletPoints: [
        'Global phase (multiplying the entire state by e^(iθ)) is physically unobservable.',
        'Relative phase between |0⟩ and |1⟩ rotates the Bloch arrow around the equator and steers interference.',
        'Phase dials in QuantiPY encode arg(α) both by needle angle and HSV color wheel.',
      ],
    };
  }

  if (q.includes('bloch') || q.includes('purity') || q.includes('mixed')) {
    return {
      title: 'Bloch Sphere & Reduced Purity',
      paragraphs: [
        'Any single-qubit reduced density matrix decomposes as ρ = ½(I + xX + yY + zZ) with Bloch vector (x, y, z) = (2Re ρ₀₁, −2Im ρ₀₁, ρ₀₀ − ρ₁₁).',
        'Pure single-qubit states lie on the unit sphere surface (r = 1, purity = 1). Entangled qubits have Bloch vectors inside the sphere — shrinking all the way to the origin (r = 0, purity = 0.5) for Bell and GHZ states.',
      ],
      bulletPoints: snap.qubits.map(
        (m) => `q${m.qubit}: (${m.bloch.x.toFixed(3)}, ${m.bloch.y.toFixed(3)}, ${m.bloch.z.toFixed(3)})  |  r=${m.bloch.radius.toFixed(3)}`,
      ),
    };
  }

  if (q.includes('unitar') || q.includes('norm') || q.includes('fidelity') || q.includes('reversible')) {
    return {
      title: 'Unitarity & Norm Preservation',
      paragraphs: [
        'Every quantum gate (except measurement) is a unitary operator satisfying U†U = I, preserving total probability Σ|αᵢ|² = 1 identically and guaranteeing exact reversibility.',
        `At step ${snap.step}, your simulated norm is ${snap.norm.toFixed(15)} (IEEE-754 floating-point drift = ${Math.abs(1 - snap.norm).toExponential(2)}).`,
      ],
      bulletPoints: [
        'Click "Append U†" in the header to append the exact Hermitian conjugate circuit and verify U†U = I visually.',
        'Measurement gates (M) are non-unitary projections: mid-circuit M collapses |ψ⟩ using your active PRNG seed.',
      ],
    };
  }

  if (q.includes('grover') || q.includes('search') || q.includes('amplitude')) {
    return {
      title: "Grover's Amplitude Amplification",
      paragraphs: [
        "Grover's algorithm finds a marked item in an unsorted space of N = 2ⁿ items in O(√N) oracle queries by alternating a phase oracle (flipping the target sign) and a diffusion operator (reflecting all amplitudes about their mean).",
        'For 2 qubits (N=4), 1 iteration yields exactly 100.0% on |11⟩. For 3 qubits (N=8), 2 iterations yield sin²(5·arcsin(1/√8)) = 121/128 = 94.53125%.',
      ],
      bulletPoints: [
        'Notice that applying too many iterations over-rotates past the target and reduces success probability!',
        'Try the Grover 2q and Grover 3q presets and scrub step-by-step to watch probability amplify.',
      ],
    };
  }

  if (q.includes('qft') || q.includes('fourier')) {
    return {
      title: 'Quantum Fourier Transform (QFT)',
      paragraphs: [
        'The QFT maps computational basis state |j⟩ to a uniform superposition whose relative phases encode integer j as frequencies: (1/√2ⁿ) Σ_k e^(2πi·jk/2ⁿ)|k⟩.',
        'Load the QFT (3q) preset (input |101⟩, j=5) to inspect the rotating phase dials, then click "Append U†" to verify exact QFT⁻¹·QFT = I.',
      ],
      bulletPoints: [
        'SWAP at the end reverses bit order to match textbook big-endian Fourier indexing.',
        'Controlled-phase gates CP(π/2^k) build binary-fraction phase precision exponentially with only O(n²) gates.',
      ],
    };
  }

  if (q.includes('teleport')) {
    return {
      title: 'Quantum Teleportation (Deferred Measurement)',
      paragraphs: [
        'Teleportation moves an unknown quantum state |ψ⟩ from Alice (q0) to Bob (q2) using a shared Bell pair on (q1, q2) without cloning |ψ⟩ — Alice’s original state is destroyed in the process.',
        'QuantiPY’s preset uses the Principle of Deferred Measurement: CNOT(q1→q2) and CZ(q0→q2) reproduce Bob’s exact classical feed-forward corrections coherently, giving Uhlmann fidelity F = 1.00000000.',
      ],
      bulletPoints: [
        'No faster-than-light signaling occurs: Bob cannot distinguish his qubit from noise until Alice’s two classical bits arrive (or corrections execute).',
        'Try changing Alice’s Ry/Rz angles on q0 and watch Bob’s Bloch arrow track them exactly!',
      ],
    };
  }

  if (q.includes('trit') || q.includes('ternary') || q.includes('optical') || q.includes('wobble') || q.includes('noise')) {
    return {
      title: 'Qubits vs Trits, Optical Computing & Noise',
      paragraphs: [
        'QuantiPY simulates binary qubits (2-level Hilbert space {|0⟩, |1⟩}), whereas optical/ternary systems encode information in qutrits ({|−1⟩, |0⟩, |+1⟩} or 3-mode light paths) with Hilbert dimension 3ⁿ instead of 2ⁿ.',
        'Both share wave interference as their core mechanism: optical path-length wobble behaves just like quantum phase noise (RZ(ε) drift), gradually reducing off-diagonal coherence in the density matrix ρ.',
      ],
      bulletPoints: [
        'Try placing a tiny RZ(0.2) perturbation before H to simulate coherent phase wobble in real hardware.',
        'Ideal unitary simulation assumes zero decoherence; real NISQ hardware exhibits T₁ relaxation and T₂ dephasing.',
      ],
    };
  }

  if (q.includes('qasm') || q.includes('qiskit') || q.includes('python') || q.includes('3.14') || q.includes('export')) {
    return {
      title: 'OpenQASM 3.0, Qiskit & Python 3.14 Export',
      paragraphs: [
        'Open the Export Code tab to copy or download your exact circuit as standards-compliant OpenQASM 3.0, runnable Qiskit Python, or a zero-dependency Python 3.14 state-vector script.',
        'Unlike v1 of this project (which asked an LLM to invent Python code), every exported line is compiled deterministically from the live circuit AST and matches the exact simulator bit-for-bit.',
      ],
      bulletPoints: [
        'Qiskit uses little-endian bit ordering by default; our exported script calls reverse_bits() so printed kets match QuantiPY.',
        'The Python 3.14 export uses slotted dataclasses and PEP 695 type aliases with zero third-party packages.',
      ],
    };
  }

  return {
    title: 'Offline Physics Tutor Guidance',
    paragraphs: [
      `I operate 100% locally using the exact simulation state (no external API keys or guesses). Your current ${circuit.numQubits}-qubit circuit has norm ${snap.norm.toFixed(6)} and ${result.isEntangled ? 'exhibits entanglement' : 'is currently separable'}.`,
      'Ask about: entanglement, interference, phase, Bloch sphere purity, unitarity, Grover, QFT, teleportation, OpenQASM/Python 3.14 export, or qubits vs trits / phase noise!',
    ],
    bulletPoints: [
      `Active qubits: ${circuit.numQubits} (${1 << circuit.numQubits} complex amplitudes).`,
      `Execution time: ${result.executionTimeMs < 1 ? `${(result.executionTimeMs * 1000).toFixed(0)} µs` : `${result.executionTimeMs.toFixed(2)} ms`}.`,
    ],
  };
}
