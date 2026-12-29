<div align="center">

![QuantiPY Banner](docs/assets/banner.svg)

# QuantiPY — Exact Quantum Circuit Lab

**A 100% offline, zero-API-key, mathematically exact complex state-vector quantum circuit simulator in TypeScript — featuring interactive 3D Bloch spheres, exact Von Neumann entanglement entropy, seeded Born-rule shot sampling, and deterministic OpenQASM 3.0 / Qiskit / Python 3.14 code export.**

[![CI](https://github.com/ablevens76/QuantiPY/actions/workflows/ci.yml/badge.svg)](https://github.com/ablevens76/QuantiPY/actions/workflows/ci.yml)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-5.8_strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![Offline Engine](https://img.shields.io/badge/Runtime-100%25_Offline-34d399)](#)
[![Zero API Keys](https://img.shields.io/badge/API_Keys-None_Required-a78bfa)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-fbbf24.svg)](LICENSE)

</div>

---

## Why QuantiPY v2.0 Exists

QuantiPY began as an AI Studio web prototype ("QuantumPy 3.14") that asked Gemini to *imagine* quantum state vectors, execution times, and fictional Python 3.14 imports. **v2.0 replaces every stub, LLM hallucination, CDN dependency, and API-key wall with a genuine, textbook-verified IEEE-754 double-precision (`complex128`) quantum simulator running instantaneously in your browser.**

See [docs/UPGRADE_AUDIT.md](docs/UPGRADE_AUDIT.md) for the complete forensic transformation log.

---

## Key Capabilities

- **Exact Stride-Based State-Vector Engine (1–6 Qubits)**: Operates directly on paired `Float64Array` real/imaginary buffers (no bloated $2^n \times 2^n$ matrix allocation), preserving unitarity $\sum|\alpha_i|^2 = 1$ to IEEE-754 precision ($\sim 10^{-15}$).
- **15 Quantum Operations**: `H`, `X`, `Y`, `Z`, `S`, `T`, `Rx(θ)`, `Ry(θ)`, `Rz(θ)`, `CNOT`, `CZ`, `SWAP`, `CP(θ)`, `Toffoli (CCX)`, and projective measurement `M`.
- **Two Scientifically Honest Simulation Modes**:
  - **Coherent** (default): Preserves analytical amplitudes for terminal measurements so Bloch spheres, phase dials, and entropy stay exact while mid-circuit `M` gates perform real Born-rule projective collapse.
  - **Collapse**: Projects and collapses every `M` gate sequentially using the active deterministic `mulberry32` PRNG seed.
- **Interactive Circuit Composer SVG**: Proper quantum gate symbols, multi-click controlled-gate placement, keyboard navigation, undo/redo (`Ctrl+Z` / `Ctrl+Y`), dynamic `+ Step` / `− Step`, 1-click **`Append U†`** reversibility verifier, and a **live Step-by-Step Scrubber & Playback**.
- **Interactive 3D Bloch Spheres & Entanglement Lab**: Click-drag to orbit Bloch spheres for every qubit; watch maximally entangled qubits shrink to the center $(r = 0, \operatorname{Tr}(\rho^2) = 0.5)$. Explore arbitrary bipartition cuts $A \mid B$ with **exact Jacobi-diagonalized Von Neumann entropy $S(\rho_A)$** and Schmidt eigenvalues.
- **Born-Rule Probability Histogram + Phase Dial Wheel + Shot Sampler**: Side-by-side theoretical probabilities and empirical seeded shot histograms with Total Variation Distance (**TVD**), plus circular phase dials encoding $\arg(\alpha)$ via needle angle and HSV color wheel.
- **Deterministic Code Export (Copy & Download)**:
  - **OpenQASM 3.0** (`stdgates.inc`)
  - **Qiskit (Python)** with `reverse_bits()` alignment note
  - **Zero-Dependency Python 3.14** (real runnable script using slotted dataclasses and PEP 695 type aliases — PEP 703 free-threaded compatible)
- **8 Textbook-Verified Presets**: Superposition `|+⟩`, Bell `|Φ⁺⟩`, GHZ (3q), Quantum Teleportation (deferred measurement, $F = 1.000000$), Deutsch–Jozsa (balanced), Grover's Search (2q → `1.000`, 3q → `121/128 = 94.53125%`), and 3-Qubit QFT (`|101⟩`).
- **Offline Deterministic Physics Tutor**: Zero raw HTML injection, zero LLM hallucinations, grounded directly in the live state vector and reduced density matrices (even answering questions about optical computing, qubits vs trits, and phase wobble!).

---

## Architecture

```mermaid
flowchart LR
    UI["React 19 UI<br/>(Custom CSS + Handcrafted SVG)"] --> Engine["src/engine/"]
    Engine --> Complex["complex.ts<br/>IEEE-754 complex128 math"]
    Engine --> Gates["gates.ts<br/>Exact 2x2 unitaries + U†U checks"]
    Engine --> Sim["simulator.ts<br/>Stride-based evolution + snapshots"]
    Engine --> Info["quantumInfo.ts<br/>ρ_k, Bloch, Jacobi S(ρ_A), shots"]
    Engine --> Codegen["codegen.ts<br/>OpenQASM 3.0 / Qiskit / Py 3.14"]
    Engine --> Tutor["explainer.ts<br/>Deterministic physics tutor"]
    Sim --> Info
    Sim --> UI
    Codegen --> UI
    Tutor --> UI
```

---

## Quickstart

**Prerequisites:** Node.js `>= 22.6` (tested on Node `24.22.1`). Zero API keys or external services needed.

```bash
npm install
npm run dev        # Start local Vite dev server at http://127.0.0.1:3000
npm test           # Run Node native unit test suite (node --test)
npm run typecheck  # Strict TypeScript verification (tsc --noEmit)
npm run build      # Typecheck + production offline bundle in dist/
```

The production build in `dist/` is **100% self-contained** with zero CDN scripts, external fonts, or runtime network calls.

---

## Scientific & Mathematical Foundations

| Concept | Convention / Exact Formula |
| --- | --- |
| **Bit Ordering** | Big-endian ket order $\lvert q_0 q_1 \dots q_{n-1}\rangle$ (qubit $k$ at bit $n-1-k$). Exported Qiskit code calls `reverse_bits()` to match bit-for-bit. |
| **Reduced Density Matrix** | $\rho_k = \operatorname{Tr}_{\setminus k}(\lvert\psi\rangle\langle\psi\rvert)$, $\rho_{01} = \sum_{b_k=0}\alpha_j \alpha_{j\oplus m_k}^*$ |
| **Bloch Coordinates** | $x = 2\operatorname{Re}(\rho_{01}),\; y = -2\operatorname{Im}(\rho_{01}),\; z = \rho_{00} - \rho_{11}$ |
| **Purity** | $\operatorname{Tr}(\rho_k^2) = \tfrac{1 + x^2 + y^2 + z^2}{2} \in [0.5, 1]$ |
| **Von Neumann Entropy** | $S(\rho_A) = -\sum_i \lambda_i \log_2 \lambda_i$ using Schmidt symmetry $S(\rho_A)=S(\rho_B)$ and cyclic Jacobi diagonalization of the real-symmetric $2d\times 2d$ embedding of $\rho_A$. |
| **Teleportation** | Principle of Deferred Measurement: coherent `CNOT(q1→q2)` + `CZ(q0→q2)` yields Bob's $\rho_2$ with Uhlmann fidelity $F(\lvert\psi\rangle, \rho_2) = 1.00000000$. |
| **Shot Sampling** | Deterministic `mulberry32` PRNG + binary-searched normalized CDF; Total Variation Distance $\mathrm{TVD} = \tfrac{1}{2}\sum_i \lvert f_i - p_i\rvert$. |

---

## Hidden & High-Leverage Uses

1. **Circuit Reversibility & Equivalence Debugger**: Build any unitary circuit and click **`Append U†`** — if the histogram doesn't snap back to `100.0% |0…0⟩`, you'll immediately spot an unwanted phase kickback or non-unitary measurement.
2. **Phase-Interference Intuition Lab**: Toggle `H → Rz(θ) → H` and scrub the angle slider from $0$ to $2\pi$ to visualize coherent optical-style constructive/destructive interference (equivalent to a single-qubit Mach–Zehnder interferometer!).
3. **Rapid OpenQASM 3.0 / Qiskit / Python 3.14 Prototyping**: Visually verify multi-qubit Grover or QFT circuits in zero latency, then download ready-to-run OpenQASM 3.0 or Qiskit scripts aligned to the exact same basis ordering.

---

## Credits & License

- Created and maintained by **Aaron Blevens ([ablevens76](https://github.com/ablevens76))**.
- Upgraded from v1 prototype to QuantiPY v2.0 exact engine with **Google Antigravity**.
- Released under the [MIT License](LICENSE).
