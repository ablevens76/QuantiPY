import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  CircuitValidationError,
  PRESETS,
  SINGLE_GATES,
  answerTutorQuestion,
  appendCircuit,
  cAbs2,
  cApproxEqual,
  cExpI,
  cMul,
  complex,
  computeBipartitionEntropy,
  computeQubitMetrics,
  createSeededRng,
  explainCircuitState,
  exportToOpenQASM3,
  exportToPython314,
  exportToQiskitPython,
  formatAnglePi,
  formatComplex,
  getSingleQubitMatrix,
  invertCircuit,
  isUnitary2x2,
  matMul2x2,
  matricesEqualUpToGlobalPhase,
  sampleShots,
  simulateCircuit,
  singleQubitPureFidelity,
  stateFidelity,
  type CircuitState,
  type GateOp,
} from '../src/engine/index.ts';

const TOL = 1e-10;

function approxEq(actual: number, expected: number, tol = TOL, label = ''): void {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label ? `${label}: ` : ''}expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`,
  );
}

describe('Complex arithmetic & formatting', () => {
  test("Euler's identity e^(iπ) + 1 = 0", () => {
    const val = cExpI(Math.PI);
    assert.ok(cApproxEqual(val, complex(-1, 0), 1e-12));
  });

  test('multiplication and squared modulus', () => {
    const a = complex(3, 4);
    const b = complex(1, -2);
    approxEq(cAbs2(a), 25);
    assert.ok(cApproxEqual(cMul(a, b), complex(11, -2)));
  });

  test('symbolic π angle formatting', () => {
    assert.equal(formatAnglePi(0), '0');
    assert.equal(formatAnglePi(Math.PI), 'π');
    assert.equal(formatAnglePi(-Math.PI / 2), '-π/2');
    assert.equal(formatAnglePi(Math.PI / 4, true), 'pi/4');
    assert.equal(formatAnglePi(3 * Math.PI / 4, true), '3*pi/4');
    assert.equal(formatComplex(complex(0, -1), 2), '-1.00i');
  });
});

describe('Single-qubit unitarity & algebraic identities', () => {
  test('every single-qubit gate matrix is unitary (U†U = I)', () => {
    for (const g of SINGLE_GATES) {
      assert.equal(isUnitary2x2(getSingleQubitMatrix(g)), true, `${g} must be unitary`);
    }
    const angles = [0, -Math.PI, -Math.PI / 3, 0.73, Math.PI / 4, Math.PI / 2, Math.PI, 2.41];
    for (const theta of angles) {
      assert.equal(isUnitary2x2(getSingleQubitMatrix('RX', theta)), true);
      assert.equal(isUnitary2x2(getSingleQubitMatrix('RY', theta)), true);
      assert.equal(isUnitary2x2(getSingleQubitMatrix('RZ', theta)), true);
    }
  });

  test('Pauli, Hadamard, S, and T exact identities', () => {
    const I = [[complex(1), complex(0)], [complex(0), complex(1)]] as const;
    const H = getSingleQubitMatrix('H');
    const X = getSingleQubitMatrix('X');
    const Y = getSingleQubitMatrix('Y');
    const Z = getSingleQubitMatrix('Z');
    const S = getSingleQubitMatrix('S');
    const T = getSingleQubitMatrix('T');
    const minusY = [[complex(0), complex(0, 1)], [complex(0, -1), complex(0)]] as const;

    // Involutions: H^2 = X^2 = Y^2 = Z^2 = I
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(H, H), I), true);
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(X, X), I), true);
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(Y, Y), I), true);
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(Z, Z), I), true);
    // Exact check for H^2 = I (no global phase)
    approxEq(matMul2x2(H, H)[0][0].re, 1);
    approxEq(matMul2x2(H, H)[0][1].re, 0);
    approxEq(matMul2x2(H, H)[1][1].re, 1);

    // Phase hierarchy: T^2 = S, S^2 = Z, T^8 = I
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(T, T), S), true);
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(S, S), Z), true);
    const T4 = matMul2x2(matMul2x2(T, T), matMul2x2(T, T));
    assert.equal(matricesEqualUpToGlobalPhase(T4, Z), true);
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(T4, T4), I), true);

    // Conjugation & Pauli algebra:
    //   HXH = Z, HZH = X, HYH = -Y, XZ = -iY (equal to -Y up to global phase i), XYZ = iI
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(matMul2x2(H, X), H), Z), true);
    assert.equal(matricesEqualUpToGlobalPhase(matMul2x2(matMul2x2(H, Z), H), X), true);
    const hyh = matMul2x2(matMul2x2(H, Y), H);
    assert.ok(cApproxEqual(hyh[0][1], minusY[0][1], TOL));
    assert.ok(cApproxEqual(hyh[1][0], minusY[1][0], TOL));

    const xz = matMul2x2(X, Z);
    assert.equal(matricesEqualUpToGlobalPhase(xz, minusY), true);
    assert.ok(cApproxEqual(xz[0][1], complex(-1, 0), TOL)); // -i * (-i) = -1
    assert.ok(cApproxEqual(xz[1][0], complex(1, 0), TOL));  // -i * (i) = +1

    const xyz = matMul2x2(matMul2x2(X, Y), Z);
    assert.ok(cApproxEqual(xyz[0][0], complex(0, 1), TOL));
    assert.ok(cApproxEqual(xyz[1][1], complex(0, 1), TOL));

    // Note: H·X·Z·H = iY (also equals -Y up to global phase -i)
    const hxzh = matMul2x2(matMul2x2(matMul2x2(H, X), Z), H);
    assert.equal(matricesEqualUpToGlobalPhase(hxzh, minusY), true);
  });

  test('rotation gates reduce to Pauli/Clifford gates up to global phase', () => {
    assert.equal(matricesEqualUpToGlobalPhase(getSingleQubitMatrix('RX', Math.PI), getSingleQubitMatrix('X')), true);
    assert.equal(matricesEqualUpToGlobalPhase(getSingleQubitMatrix('RY', Math.PI), getSingleQubitMatrix('Y')), true);
    assert.equal(matricesEqualUpToGlobalPhase(getSingleQubitMatrix('RZ', Math.PI), getSingleQubitMatrix('Z')), true);
    assert.equal(matricesEqualUpToGlobalPhase(getSingleQubitMatrix('RZ', Math.PI / 2), getSingleQubitMatrix('S')), true);
    assert.equal(matricesEqualUpToGlobalPhase(getSingleQubitMatrix('RZ', Math.PI / 4), getSingleQubitMatrix('T')), true);
  });
});

describe('Bloch sphere coordinates & reduced density matrix', () => {
  const cases: Array<{ name: string; gates: GateOp[]; bx: number; by: number; bz: number }> = [
    { name: '|0⟩', gates: [], bx: 0, by: 0, bz: 1 },
    { name: '|1⟩', gates: [{ id: 'g', type: 'X', target: 0, step: 0 }], bx: 0, by: 0, bz: -1 },
    { name: '|+⟩', gates: [{ id: 'g', type: 'H', target: 0, step: 0 }], bx: 1, by: 0, bz: 0 },
    {
      name: '|−⟩',
      gates: [
        { id: 'g1', type: 'X', target: 0, step: 0 },
        { id: 'g2', type: 'H', target: 0, step: 1 },
      ],
      bx: -1, by: 0, bz: 0,
    },
    {
      name: '|+i⟩',
      gates: [
        { id: 'g1', type: 'H', target: 0, step: 0 },
        { id: 'g2', type: 'S', target: 0, step: 1 },
      ],
      bx: 0, by: 1, bz: 0,
    },
    {
      name: '|−i⟩',
      gates: [
        { id: 'g1', type: 'RX', target: 0, angle: Math.PI / 2, step: 0 },
      ],
      bx: 0, by: -1, bz: 0,
    },
  ];

  for (const tc of cases) {
    test(`Bloch vector of ${tc.name} is (${tc.bx}, ${tc.by}, ${tc.bz}) with purity 1`, () => {
      const res = simulateCircuit({ numQubits: 1, steps: 3, gates: tc.gates });
      const b = res.qubits[0].bloch;
      approxEq(b.x, tc.bx, TOL, `${tc.name} x`);
      approxEq(b.y, tc.by, TOL, `${tc.name} y`);
      approxEq(b.z, tc.bz, TOL, `${tc.name} z`);
      approxEq(b.radius, 1, TOL, `${tc.name} radius`);
      approxEq(res.qubits[0].purity, 1, TOL, `${tc.name} purity`);
      approxEq(res.qubits[0].entropy, 0, TOL, `${tc.name} entropy`);
    });
  }
});

describe('Multi-qubit gates & norm preservation', () => {
  test('SWAP equals 3 alternating CNOT gates on all 2-qubit basis states', () => {
    for (let init = 0; init < 4; init++) {
      const prep: GateOp[] = [];
      if (init & 2) prep.push({ id: 'p0', type: 'X', target: 0, step: 0 });
      if (init & 1) prep.push({ id: 'p1', type: 'X', target: 1, step: 0 });
      const sw = simulateCircuit({
        numQubits: 2,
        steps: 2,
        gates: [...prep, { id: 'sw', type: 'SWAP', target: 0, control: 1, step: 1 }],
      });
      const cx3 = simulateCircuit({
        numQubits: 2,
        steps: 4,
        gates: [
          ...prep,
          { id: 'c1', type: 'CNOT', control: 0, target: 1, step: 1 },
          { id: 'c2', type: 'CNOT', control: 1, target: 0, step: 2 },
          { id: 'c3', type: 'CNOT', control: 0, target: 1, step: 3 },
        ],
      });
      approxEq(stateFidelity(sw.re, sw.im, cx3.re, cx3.im), 1, TOL, `SWAP basis ${init}`);
    }
  });

  test('Toffoli (CCX) flips target iff both controls are |1⟩ across all 8 basis states', () => {
    for (let init = 0; init < 8; init++) {
      const gates: GateOp[] = [];
      if (init & 4) gates.push({ id: 'x0', type: 'X', target: 0, step: 0 });
      if (init & 2) gates.push({ id: 'x1', type: 'X', target: 1, step: 0 });
      if (init & 1) gates.push({ id: 'x2', type: 'X', target: 2, step: 0 });
      gates.push({ id: 'ccx', type: 'CCX', control: 0, control2: 1, target: 2, step: 1 });
      const res = simulateCircuit({ numQubits: 3, steps: 2, gates });
      const expected = (init & 6) === 6 ? init ^ 1 : init;
      approxEq(res.probabilities[expected], 1, TOL, `CCX init=${init}`);
    }
  });

  test('norm preservation across all presets and random 6-qubit circuit', () => {
    for (const preset of PRESETS) {
      const res = simulateCircuit(preset.circuit, { mode: 'coherent', seed: 123 });
      approxEq(res.norm, 1, 1e-11, preset.id);
      assert.equal(res.snapshots.length, preset.circuit.steps + 1);
      approxEq(res.snapshots[res.snapshots.length - 1].norm, res.norm, 1e-12);
    }

    // Random 6-qubit circuit (64 amplitudes) with mixed gate families
    const rng = createSeededRng(2026);
    const gates: GateOp[] = [];
    for (let step = 0; step < 10; step++) {
      if (step % 2 === 0) {
        for (let q = 0; q < 6; q++) {
          const r = rng();
          const type = r < 0.25 ? 'H' : r < 0.5 ? 'RX' : r < 0.75 ? 'RY' : 'RZ';
          gates.push({ id: `r-${step}-${q}`, type, target: q, angle: (rng() - 0.5) * 4 * Math.PI, step });
        }
      } else {
        gates.push(
          { id: `e1-${step}`, type: 'CNOT', control: step % 6, target: (step + 1) % 6, step },
          { id: `e2-${step}`, type: 'CP', control: (step + 2) % 6, target: (step + 3) % 6, angle: rng() * Math.PI, step },
          { id: `e3-${step}`, type: 'SWAP', target: (step + 4) % 6, control: (step + 5) % 6, step },
        );
      }
    }
    const res6 = simulateCircuit({ numQubits: 6, steps: 10, gates });
    assert.equal(res6.amplitudes.length, 64);
    approxEq(res6.norm, 1, 1e-11, '6-qubit random norm');
  });
});

describe('Preset algorithms & entanglement entropy', () => {
  test('Bell State |Φ⁺⟩ has S = 1 bit, purity = 0.5, Bloch = (0,0,0), exact 50/50 split', () => {
    const bell = PRESETS.find((p) => p.id === 'bell-phi-plus')!;
    const res = simulateCircuit(bell.circuit);
    approxEq(res.probabilities[0], 0.5);
    approxEq(res.probabilities[1], 0);
    approxEq(res.probabilities[2], 0);
    approxEq(res.probabilities[3], 0.5);
    approxEq(res.qubits[0].entropy, 1);
    approxEq(res.qubits[1].entropy, 1);
    approxEq(res.qubits[0].purity, 0.5);
    approxEq(res.qubits[0].bloch.radius, 0);
    assert.equal(res.isEntangled, true);

    const cut = computeBipartitionEntropy(res.re, res.im, 2, [0]);
    approxEq(cut.entropyBits, 1);
    approxEq(cut.purity, 0.5);
  });

  test('GHZ state has S = 1 bit across single- and two-qubit cuts', () => {
    const ghz = PRESETS.find((p) => p.id === 'ghz-3')!;
    const res = simulateCircuit(ghz.circuit);
    approxEq(res.probabilities[0], 0.5); // |000⟩
    approxEq(res.probabilities[7], 0.5); // |111⟩
    for (let q = 0; q < 3; q++) {
      approxEq(res.qubits[q].entropy, 1);
      approxEq(res.qubits[q].purity, 0.5);
    }
    const cut01 = computeBipartitionEntropy(res.re, res.im, 3, [0, 1]);
    approxEq(cut01.entropyBits, 1);
    approxEq(cut01.purity, 0.5);
  });

  test('W-state (|001⟩+|010⟩+|100⟩)/√3 has exact entropy H₂(1/3) ≈ 0.918296 bits', () => {
    const s = 1 / Math.sqrt(3);
    const re = new Float64Array(8);
    const im = new Float64Array(8);
    re[1] = s;
    re[2] = s;
    re[4] = s;
    const expectedH = -(1 / 3) * Math.log2(1 / 3) - (2 / 3) * Math.log2(2 / 3);
    const m0 = computeQubitMetrics(re, im, 3, 0);
    approxEq(m0.entropy, expectedH, 1e-10);
    const cut = computeBipartitionEntropy(re, im, 3, [0, 1]);
    approxEq(cut.entropyBits, expectedH, 1e-9);
    approxEq(cut.purity, 5 / 9, 1e-9);
  });

  test('Jacobi Hermitian diagonalizer handles 4-qubit & 6-qubit multi-Bell cuts (up to 16×16 embedding)', () => {
    // 2 Bell pairs on (0,1) and (2,3); cut A={0,2} | B={1,3} => S=2.0 bits, purity=0.25, 4 equal eigs=0.25
    const bell2 = simulateCircuit({
      numQubits: 4,
      steps: 2,
      gates: [
        { id: 'h0', type: 'H', target: 0, step: 0 },
        { id: 'h2', type: 'H', target: 2, step: 0 },
        { id: 'c01', type: 'CNOT', control: 0, target: 1, step: 1 },
        { id: 'c23', type: 'CNOT', control: 2, target: 3, step: 1 },
      ],
    });
    const cut2 = computeBipartitionEntropy(bell2.re, bell2.im, 4, [0, 2]);
    approxEq(cut2.entropyBits, 2, 1e-9);
    approxEq(cut2.purity, 0.25, 1e-9);
    for (const lam of cut2.eigenvalues) approxEq(lam, 0.25, 1e-9);

    // 3 Bell pairs with complex phases on (0,1), (2,3), (4,5); cut {0,2,4} | {1,3,5} => S=3.0 bits, 8 equal eigs=0.125
    const bell3 = simulateCircuit({
      numQubits: 6,
      steps: 3,
      gates: [
        { id: 'h0', type: 'H', target: 0, step: 0 },
        { id: 'h2', type: 'H', target: 2, step: 0 },
        { id: 'h4', type: 'H', target: 4, step: 0 },
        { id: 't0', type: 'T', target: 0, step: 1 },
        { id: 's2', type: 'S', target: 2, step: 1 },
        { id: 'cp4', type: 'RZ', target: 4, angle: 1.1, step: 1 },
        { id: 'c01', type: 'CNOT', control: 0, target: 1, step: 2 },
        { id: 'c23', type: 'CNOT', control: 2, target: 3, step: 2 },
        { id: 'c45', type: 'CNOT', control: 4, target: 5, step: 2 },
      ],
    });
    const cut3 = computeBipartitionEntropy(bell3.re, bell3.im, 6, [0, 2, 4]);
    approxEq(cut3.entropyBits, 3, 1e-9);
    approxEq(cut3.purity, 0.125, 1e-9);
    assert.equal(cut3.eigenvalues.length, 8);
    for (const lam of cut3.eigenvalues) approxEq(lam, 0.125, 1e-9);
  });

  test('Quantum Teleportation achieves Uhlmann fidelity F = 1.0 across multiple input states & collapse seeds', () => {
    const tp = PRESETS.find((p) => p.id === 'teleportation')!;
    const res = simulateCircuit(tp.circuit);
    const target = tp.expectedSingleQubit!;
    const fid = singleQubitPureFidelity(res.qubits[target.qubit].rho, target.theta, target.phi);
    approxEq(fid, 1, 1e-11, 'default teleportation fidelity');
    approxEq(res.qubits[2].purity, 1, 1e-11, 'Bob qubit purity');

    // Verify 3 additional arbitrary (θ, φ) payloads AND explicit mid-circuit projective measurements
    const payloads = [
      { theta: 0.9, phi: -1.2 },
      { theta: 2.1, phi: 2.7 },
      { theta: Math.PI / 2, phi: Math.PI / 2 },
    ];
    for (const { theta, phi } of payloads) {
      const gates: GateOp[] = [
        { id: 'ry', type: 'RY', target: 0, angle: theta, step: 0 },
        { id: 'rz', type: 'RZ', target: 0, angle: phi, step: 1 },
        { id: 'eh', type: 'H', target: 1, step: 2 },
        { id: 'ec', type: 'CNOT', control: 1, target: 2, step: 3 },
        { id: 'bc', type: 'CNOT', control: 0, target: 1, step: 4 },
        { id: 'bh', type: 'H', target: 0, step: 5 },
        { id: 'cx', type: 'CNOT', control: 1, target: 2, step: 6 },
        { id: 'cz', type: 'CZ', control: 0, target: 2, step: 7 },
        { id: 'm0', type: 'M', target: 0, step: 8 },
        { id: 'm1', type: 'M', target: 1, step: 8 },
      ];
      const out = simulateCircuit({ numQubits: 3, steps: 9, gates }, { mode: 'collapse', seed: Math.round((theta + 5) * 100) });
      approxEq(singleQubitPureFidelity(out.qubits[2].rho, theta, phi), 1, 1e-11);
      assert.equal(out.measurements.length, 2);
    }
  });

  test('Deutsch–Jozsa distinguishes balanced (|11⟩) from constant (|00⟩) in 1 query', () => {
    const dj = PRESETS.find((p) => p.id === 'deutsch-jozsa')!;
    const bal = simulateCircuit(dj.circuit);
    // Input qubits (q0, q1) = |11⟩ → indices 6 (|110⟩) and 7 (|111⟩)
    approxEq(bal.probabilities[6] + bal.probabilities[7], 1, TOL, 'DJ balanced → |11⟩');

    const constantCircuit: CircuitState = {
      numQubits: 3,
      steps: 3,
      gates: [
        { id: 'x2', type: 'X', target: 2, step: 0 },
        { id: 'h0a', type: 'H', target: 0, step: 1 },
        { id: 'h1a', type: 'H', target: 1, step: 1 },
        { id: 'h2a', type: 'H', target: 2, step: 1 },
        // Constant f(x) = 0 oracle = identity
        { id: 'h0b', type: 'H', target: 0, step: 2 },
        { id: 'h1b', type: 'H', target: 1, step: 2 },
      ],
    };
    const con = simulateCircuit(constantCircuit);
    approxEq(con.probabilities[0] + con.probabilities[1], 1, TOL, 'DJ constant → |00⟩');
  });

  test("Grover's Search amplifies exact textbook probabilities (2q: 1.0, 3q: 121/128)", () => {
    const g2 = PRESETS.find((p) => p.id === 'grover-2q')!;
    const res2 = simulateCircuit(g2.circuit);
    approxEq(res2.probabilities[3], 1, TOL, 'Grover 2q P(|11⟩)');

    const g3 = PRESETS.find((p) => p.id === 'grover-3q')!;
    const res3 = simulateCircuit(g3.circuit);
    approxEq(res3.probabilities[5], 121 / 128, 1e-11, 'Grover 3q P(|101⟩) = 121/128');
  });

  test('QFT produces exact Fourier phases and QFT⁻¹ · QFT = I on every basis state', () => {
    const qftPreset = PRESETS.find((p) => p.id === 'qft-3')!;
    const res = simulateCircuit(qftPreset.circuit);

    // Input is |101⟩ (j = 5): amplitude at |k⟩ must be (1/√8) * exp(2πi * 5k / 8)
    for (let k = 0; k < 8; k++) {
      const expected = cExpI((2 * Math.PI * 5 * k) / 8);
      const scale = 1 / Math.sqrt(8);
      approxEq(res.re[k], expected.re * scale, 1e-11, `QFT(|101⟩) re[${k}]`);
      approxEq(res.im[k], expected.im * scale, 1e-11, `QFT(|101⟩) im[${k}]`);
    }

    // Pure QFT gates (excluding |101⟩ prep step 0) inverted must recover EVERY basis state |0..7⟩
    const pureQftGates = qftPreset.circuit.gates
      .filter((g) => g.step >= 1)
      .map((g) => ({ ...g, step: g.step - 1 }));
    const pureQft: CircuitState = { numQubits: 3, steps: 7, gates: pureQftGates };
    const invQft = invertCircuit(pureQft);

    for (let j = 0; j < 8; j++) {
      const prep: GateOp[] = [];
      if (j & 4) prep.push({ id: 'px0', type: 'X', target: 0, step: 0 });
      if (j & 2) prep.push({ id: 'px1', type: 'X', target: 1, step: 0 });
      if (j & 1) prep.push({ id: 'px2', type: 'X', target: 2, step: 0 });
      const base: CircuitState = { numQubits: 3, steps: 1, gates: prep };
      const roundTrip = appendCircuit(appendCircuit(base, pureQft), invQft);
      const out = simulateCircuit(roundTrip);
      approxEq(out.probabilities[j], 1, 1e-11, `QFT⁻¹·QFT |${j}⟩`);
    }
  });
});

describe('Seeded Born-rule shot sampler & mid-circuit collapse', () => {
  test('sampler is deterministic per seed, sums to numShots, and converges to Born probs', () => {
    const probs = [0.5, 0, 0, 0.5];
    const s1 = sampleShots(probs, 4096, 77);
    const s2 = sampleShots(probs, 4096, 77);
    const s3 = sampleShots(probs, 4096, 999);
    assert.deepEqual(s1.counts, s2.counts);
    assert.notDeepEqual(s1.counts, s3.counts);
    assert.equal(s1.counts.reduce((a, b) => a + b, 0), 4096);
    assert.equal(s1.counts[1], 0);
    assert.equal(s1.counts[2], 0);
    assert.ok(s1.totalVariationDistance < 0.04, `TVD too large: ${s1.totalVariationDistance}`);
  });

  test('mid-circuit measurement collapses state immediately even in coherent mode', () => {
    const circuit: CircuitState = {
      numQubits: 2,
      steps: 3,
      gates: [
        { id: 'h0', type: 'H', target: 0, step: 0 },
        { id: 'm0', type: 'M', target: 0, step: 1 },
        { id: 'cx', type: 'CNOT', control: 0, target: 1, step: 2 },
      ],
    };
    const res = simulateCircuit(circuit, { mode: 'coherent', seed: 42 });
    assert.equal(res.measurements.length, 1);
    const outcome = res.measurements[0].outcome;
    // After measuring q0, CNOT copies it deterministically to q1 => |00⟩ or |11⟩ with probability 1
    approxEq(res.probabilities[outcome === 0 ? 0 : 3], 1, TOL);
    approxEq(res.qubits[0].entropy, 0, TOL);
  });
});

describe('Code exporters (OpenQASM 3.0, Qiskit, Python 3.14)', () => {
  test('OpenQASM 3.0 exporter produces valid syntax for QFT & Grover circuits', () => {
    const qft = PRESETS.find((p) => p.id === 'qft-3')!;
    const qasm = exportToOpenQASM3(qft.circuit);
    assert.match(qasm, /^OPENQASM 3\.0;/);
    assert.match(qasm, /include "stdgates\.inc";/);
    assert.match(qasm, /qubit\[3\] q;/);
    assert.match(qasm, /cp\(pi\/2\) q\[1\], q\[0\];/);
    assert.match(qasm, /cp\(pi\/4\) q\[2\], q\[0\];/);
    assert.match(qasm, /swap q\[0\], q\[2\];/);
    assert.doesNotMatch(qasm, /NaN|undefined|Infinity/);

    const bell = PRESETS.find((p) => p.id === 'bell-phi-plus')!;
    const bellQasm = exportToOpenQASM3(bell.circuit);
    assert.match(bellQasm, /bit\[2\] c;/);
    assert.match(bellQasm, /c\[0\] = measure q\[0\];/);

    const g3 = PRESETS.find((p) => p.id === 'grover-3q')!;
    assert.match(exportToOpenQASM3(g3.circuit), /ccx q\[0\], q\[1\], q\[2\];/);
  });

  test('Qiskit & Python 3.14 exports compile cleanly from circuit AST', () => {
    const tp = PRESETS.find((p) => p.id === 'teleportation')!;
    const qiskit = exportToQiskitPython(tp.circuit);
    assert.match(qiskit, /from qiskit import QuantumCircuit/);
    assert.match(qiskit, /reverse_bits\(\)/);
    assert.match(qiskit, /qc\.ry\(math\.pi\/3, 0\)/);
    assert.match(qiskit, /qc\.rz\(math\.pi\/4, 0\)/);
    assert.match(qiskit, /qc\.cz\(0, 2\)/);

    const py = exportToPython314(tp.circuit);
    assert.match(py, /@dataclass\(slots=True\)/);
    assert.match(py, /type GateMatrix =/);
    assert.match(py, /qs\.apply_1q\(0, ry\(math\.pi\/3\)\)/);
    assert.match(py, /qs\.cx\(1, 2\)/);
    assert.doesNotMatch(py, /from quantum_simulator import|NaN|undefined/);

    // Duplicate classical bit indices must never collide in OpenQASM 3.0
    const dupMeas: CircuitState = {
      numQubits: 2,
      steps: 2,
      gates: [
        { id: 'm0', type: 'M', target: 0, step: 0, classicalBit: 0 },
        { id: 'm1', type: 'M', target: 1, step: 1, classicalBit: 0 },
      ],
    };
    const dupQasm = exportToOpenQASM3(dupMeas);
    assert.match(dupQasm, /c\[0\] = measure q\[0\];/);
    assert.match(dupQasm, /c\[1\] = measure q\[1\];/);

    // Mid-circuit measurement in Qiskit must stay in chronological order (no Statevector reordering)
    const midMeas: CircuitState = {
      numQubits: 2,
      steps: 3,
      gates: [
        { id: 'h0', type: 'H', target: 0, step: 0 },
        { id: 'm0', type: 'M', target: 0, step: 1 },
        { id: 'cx', type: 'CNOT', control: 0, target: 1, step: 2 },
      ],
    };
    const midQiskit = exportToQiskitPython(midMeas);
    assert.match(midQiskit, /mid-circuit measurement/);
    assert.doesNotMatch(midQiskit, /from qiskit\.quantum_info import Statevector/);
    assert.doesNotMatch(midQiskit, /^sv = Statevector\.from_instruction/m);
    assert.ok(midQiskit.indexOf('qc.measure(0, 0)') < midQiskit.indexOf('qc.cx(0, 1)'));
  });
});

describe('Circuit validation & failure modes', () => {
  test('rejects invalid qubit counts, steps, overlaps, duplicates, and NaN angles', () => {
    assert.throws(() => simulateCircuit({ numQubits: 0, steps: 2, gates: [] }), CircuitValidationError);
    assert.throws(() => simulateCircuit({ numQubits: 7, steps: 2, gates: [] }), CircuitValidationError);
    assert.throws(() => simulateCircuit({ numQubits: 2, steps: 25, gates: [] }), CircuitValidationError);
    assert.throws(
      () => simulateCircuit({ numQubits: 2, steps: 2, gates: [{ id: 'a', type: 'CNOT', control: 0, target: 0, step: 0 }] }),
      CircuitValidationError,
    );
    assert.throws(
      () =>
        simulateCircuit({
          numQubits: 2,
          steps: 2,
          gates: [
            { id: 'a', type: 'H', target: 0, step: 0 },
            { id: 'b', type: 'X', target: 0, step: 0 },
          ],
        }),
      CircuitValidationError,
    );
    assert.throws(
      () =>
        simulateCircuit({
          numQubits: 2,
          steps: 2,
          gates: [
            { id: 'a', type: 'CNOT', control: 0, target: 1, step: 0 },
            { id: 'b', type: 'Z', target: 0, step: 0 },
          ],
        }),
      CircuitValidationError,
    );
    assert.throws(
      () => simulateCircuit({ numQubits: 1, steps: 2, gates: [{ id: 'a', type: 'RX', target: 0, angle: Number.NaN, step: 0 }] }),
      CircuitValidationError,
    );
    assert.throws(
      () => simulateCircuit({ numQubits: 3, steps: 2, gates: [{ id: 'a', type: 'CCX', control: 0, control2: 0, target: 2, step: 0 }] }),
      CircuitValidationError,
    );
    assert.throws(() => sampleShots([0.5, 0.5], 0, 1), RangeError);
  });
});

describe('Deterministic offline Quantum Tutor', () => {
  test('explainer cites real simulation entropy and answers physics topics', () => {
    const bell = PRESETS.find((p) => p.id === 'bell-phi-plus')!;
    const res = simulateCircuit(bell.circuit);
    const summary = explainCircuitState(bell.circuit, res);
    assert.match(summary.paragraphs.join(' '), /Maximally entangled/);
    assert.match(summary.bulletPoints.join(' '), /1\.000000000000/);

    const q1 = answerTutorQuestion('qubits vs trits optical wobble', bell.circuit, res);
    assert.match(q1.title, /Trits/i);
    const q2 = answerTutorQuestion('how does grover search work', bell.circuit, res);
    assert.match(q2.paragraphs.join(' '), /121\/128/);
  });
});
