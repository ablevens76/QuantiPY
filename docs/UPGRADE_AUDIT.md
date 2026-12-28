# QuantiPY — Forensic Upgrade Audit (v1 Prototype → v2.0 Exact Engine)

**Repository:** `QuantiPY` (`ablevens76/QuantiPY`)  
**Auditor / Engineer:** Aaron Blevens (`ablevens76`) & Google Antigravity  
**Target Standard:** Offline-first, scientifically exact, zero-key, zero-XSS, resume-worthy flagship release.

---

## 1. Original Intent vs. Pre-Upgrade Reality

### Original Author Intent
A friendly, educational web-based quantum circuit designer ("QuantumPy 3.14") showcasing classic quantum concepts (Bell state, GHZ state, superposition, wave interference, and an analogy connecting qubits/interference to optical/ternary computing) alongside generated Python 3.14 code (`PEP 703` free-threading, slotted dataclasses, modern typing).

### Pre-Upgrade Reality (Forensic Citations)
| File | Finding | Severity |
| --- | --- | --- |
| `services/geminiService.ts` | **No quantum simulator existed.** `simulateCircuitWithGemini` asked `gemini-3-pro-preview` (with `thinkingBudget: 32768`) to hallucinate complex amplitudes, probabilities, `fidelity: 1.0`, fake `"0.0042s"` execution times, and fictional `from quantum_simulator import ...` Python code. | Critical |
| `components/ChatPanel.tsx:113-115` | **XSS vulnerability.** Rendered `msg.text` via unsanitized `dangerouslySetInnerHTML` with regex replacements. Also had a `useEffect` dependency bug keyed on `result.executionTime` (colliding across runs). | Critical |
| `vite.config.ts:13-16` | Injected `process.env.GEMINI_API_KEY` and `process.env.API_KEY` into the client-side JS bundle, leaking secrets if deployed. | High |
| `index.html:7-40` | Hard-linked `cdn.tailwindcss.com`, `cdnjs.cloudflare.com` FontAwesome, and `aistudiocdn.com` import map — broke completely offline. | High |
| `App.tsx:19-24, 69-75, 114-119` | Fake cost formula (`0.015 + gateCount * 0.0042`), fake 300ms-per-step sleep loop pretending to run a remote kernel, misleading `"Free-Threading Active / Python 3.14.0a4"` badges. | High |
| `App.tsx:28-31` & `CircuitGrid.tsx` | Silently guessed `CNOT` control qubit with zero overlap check (allowing gates to overwrite control dots). Deprecated `Math.random().toString(36).substr(...)`. | Medium |
| `CircuitGrid.tsx:74-92` | `getQubitStateLabel` used a bogus heuristic (labeled `H → H` as `|+⟩` instead of `|0⟩`). Scanline left offset misaligned (`+84` vs `88px`). Unused `TOP_OFFSET`. | Medium |
| `ResultsPanel.tsx:44-56` | Labeled negative real amplitude as `"Destructive (-)"` with crude `0.1` tolerance; no Bloch spheres, entanglement entropy, shot sampler, OpenQASM/Qiskit export, or clipboard error feedback. | Medium |
| `package.json` | Bloated unused AI Studio dependencies (`@google/genai`, `recharts`); zero tests, zero typecheck/lint script, no `LICENSE`, no CI workflow, AI Studio boilerplate `README.md`. | Medium |

---

## 2. Round 1 — Full Transformation

1. **Exact Complex State-Vector Engine (`src/engine/`)**:
   - `complex.ts`: IEEE-754 double-precision (`complex128`) arithmetic, symbolic π-fraction formatting, HSV phase-to-color mapping.
   - `types.ts`: Erasable TypeScript string-literal union types (no `enum`, enabling native Node 24 test execution), strict bounds (`1–6` qubits, `1–24` steps, `1–100,000` shots), explicit big-endian `|q₀ q₁ … q_{n-1}⟩` convention, typed `CircuitValidationError`.
   - `gates.ts`: Exact 2×2 unitaries for `H, X, Y, Z, S, T, RX(θ), RY(θ), RZ(θ)` plus metadata for `CNOT, CZ, SWAP, CP(θ), CCX (Toffoli), M` and `isUnitary2x2` / global-phase equivalence helpers.
   - `simulator.ts`: Paired `Float64Array` stride-based in-place state evolution (no $2^n \times 2^n$ matrix allocation), step-by-step `StepSnapshot[]` recording, `'coherent'` (terminal `M` preserves analytical state while mid-circuit `M` collapses) and `'collapse'` modes, `invertCircuit` ($U^\dagger$), and `appendCircuit`.
   - `quantumInfo.ts`: Partial trace → reduced density matrix $\rho_k$, Bloch coordinates $(x, y, z, r, \theta, \phi)$, purity $\operatorname{Tr}(\rho^2)$, single-qubit & **arbitrary bipartition Von Neumann entropy $S(\rho_A)$** via Schmidt symmetry + real-symmetric $2d\times 2d$ embedding + cyclic Jacobi diagonalization, pure-state & Uhlmann single-qubit fidelity, deterministic `mulberry32` PRNG, binary-searched CDF shot sampler with Total Variation Distance (**TVD**).
   - `presets.ts`: 8 textbook-verified presets (`Superposition`, `Bell |Φ⁺⟩`, `GHZ (3q)`, `Quantum Teleportation`, `Deutsch–Jozsa`, `Grover 2q`, `Grover 3q → 121/128`, `QFT 3q`).
   - `codegen.ts`: Deterministic exporters for **OpenQASM 3.0**, **Qiskit (Python)** with `reverse_bits()` alignment, and runnable **zero-dependency Python 3.14** state-vector code (PEP 695 `type`, `@dataclass(slots=True)`, PEP 703 compatible).
   - `explainer.ts`: 100% offline deterministic Quantum Physics Tutor grounded strictly in live state metrics (including optical/ternary qubits-vs-trits and phase-wobble analogies).
2. **Offline 2037-Craft UI (`src/components/`, `src/styles.css`)**:
   - Removed `@google/genai`, `recharts`, and all external CDNs (`index.html` loads zero remote resources).
   - Built custom SVG Circuit Composer with multi-click multi-qubit placement, live marginal $P(\lvert 1\rangle)$ meters, Undo/Redo, `+ Step`/`− Step`, **`Append U†`**, and interactive **Step Scrubber & Playback**.
   - Built interactive 3D-orbitable SVG Bloch Spheres + Bipartition Entanglement Entropy Explorer, Born Histogram + Seeded Shot Overlay + Phase Dial Wheel Gallery, safe JSX syntax-highlighted Code Export (Copy + Download), and XSS-free Physics Tutor.
3. **Branding, Tests, CI & Docs**:
   - Added `public/favicon.svg`, `docs/assets/banner.svg`, `LICENSE` (MIT, Aaron Blevens `ablevens76`), `.github/workflows/ci.yml` (Node 24), polished `README.md`, and `tests/quantum.test.ts`.
   - Removed legacy AI Studio root files (`App.tsx`, `index.tsx`, `constants.ts`, `types.ts`, `components/`, `services/`).
4. **Python 3.14 Export Parity Check**:
   - Executed generated Python code across all 8 presets against Python 3.9 (rewriting only PEP 695 `type` & `slots=True` in-memory for the runtime check) — max complex-amplitude error vs TypeScript engine:
     - `superposition`: `1.11e-16`
     - `bell-phi-plus`: `1.11e-16`
     - `ghz-3`: `1.11e-16`
     - `teleportation`: `9.31e-17`
     - `deutsch-jozsa`: `4.44e-16`
     - `grover-2q`: `6.66e-16`
     - `grover-3q`: `3.33e-15`
     - `qft-3`: `1.67e-16`

---

## 3. Critique 1 (Adversarial 5-Lens Review)

1. **Domain PhD**:
   - Footer claimed `"IEEE-754 complex64"` when paired `Float64Array` buffers are actually **`complex128`** (double-precision complex).
   - Note on gate identity shorthand: the textbook exact identity for `XZ` is $XZ = -iY$ (equal to $-Y$ up to global phase $i$), $HYH = -Y$, and $HXZH = iY$ — all verified explicitly in `tests/quantum.test.ts`.
   - Jacobi diagonalizer needed stress testing at full 6-qubit / 16×16 real-symmetric embedding dimension with complex phases.
2. **Senior Dev**:
   - `App.tsx` could lock users into an uncompletable multi-qubit placement if `CNOT`/`CCX` was selected when `numQubits < arity`.
   - `App.tsx` had an `eslint-disable-line react-hooks/exhaustive-deps` comment in playback timer effect and a dead empty `if` branch in `handleLoadPreset`.
   - `exportToQiskitPython` reordered mid-circuit `M` gates after unitary gates instead of emitting chronological instructions, and kept an unused `Statevector` import & misleading `reverse_bits()` docstring line when mid-circuit `M` was present.
   - `exportToOpenQASM3` could collide on duplicate user-supplied `classicalBit` indices.
   - `CodeExportPanel.tsx` didn't highlight multi-line `"""..."""` Python docstrings cleanly and lacked `typeof window !== 'undefined'` guard in clipboard fallback.
3. **Security Engineer**:
   - Zero hits across `src/`, `index.html`, `vite.config.ts`, and `tests/` for `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, `GEMINI_API_KEY`, `aistudiocdn`, `tailwindcss`, `fontawesome`, `@google/genai`, or `recharts`.
4. **UX / Consumer**:
   - Histogram lacked an inline color legend distinguishing Born probabilities from empirical shot bars.
   - Composer lacked a one-line shortcut hint below the scrubber bar.
   - Teleportation fidelity banner should shift to amber if a correction gate is deleted (`F < 0.9999`).
   - `Append U†` tooltip should mention measurement gates are stripped.
5. **Engineering Manager**:
   - `dist/` verified free of external CDNs or API-key strings; CI runs `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` on Node 24.

---

## 4. Round 2 — Hardening Fixes Applied

- **`src/App.tsx`**: Fixed footer label to `complex128`; removed dead `if` branch and `eslint-disable` suppression via `handleTogglePlay`; auto-reset `selectedGate` to `'H'` when `numQubits` drops below gate arity; passed `numQubits` into `GatePalette`.
- **`src/components/GatePalette.tsx`**: Disabled gates requiring more qubits than currently allocated with clear tooltips.
- **`src/engine/codegen.ts`**: Added unique classical-bit allocator for OpenQASM 3.0 & Qiskit; emitted chronological instructions (dropping unused `Statevector` import and adjusting docstring) when a circuit contains mid-circuit measurements.
- **`src/components/CodeExportPanel.tsx`**: Added stateful multi-line `"""..."""` docstring highlighting and guarded `window` access during clipboard copy.
- **`src/components/ProbabilityChart.tsx`**, **`CircuitComposer.tsx`**, **`BlochSphere.tsx`**: Added histogram legend, shortcut micro-bar, improved `Append U†` tooltip, and dynamic amber/emerald fidelity color feedback.
- **`tests/quantum.test.ts`**: Added 4-qubit & 6-qubit multi-Bell Jacobi Hermitian diagonalization tests (verifying $S=2.0$ and $S=3.0$ bits on 16×16 embeddings with complex phases), duplicate OpenQASM classical bit test, and chronological mid-circuit Qiskit test. (Caught & fixed `Statevector` import during Round 2 test run!)

---

## 5. Final Verification Results

| Check | Command | Result |
| --- | --- | --- |
| Strict TypeScript | `npm run typecheck` (`tsc --noEmit`) | Exit `0`, 0 errors |
| Lint | `npm run lint` (`tsc --noEmit`) | Exit `0`, 0 errors |
| Unit Tests | `npm test` (`node --test tests/quantum.test.ts`) | Exit `0`, **29/29 passed** (9 suites, `163.4 ms`) |
| Production Build | `npm run build` (`tsc --noEmit && vite build`) | Exit `0`, built in `773 ms` |
| Offline Bundle Audit | `Select-String` on `dist/` | **0 external CDN / secret matches** |

**Production Bundle Sizes (`dist/`):**
- `dist/index.html` — `0.75 kB` (`0.47 kB` gzip)
- `dist/favicon.svg` — `1.21 kB`
- `dist/assets/index-eqAA6GBw.css` — `17.41 kB` (`3.91 kB` gzip)
- `dist/assets/index-CK1G-kEZ.js` — `316.56 kB` (`99.65 kB` gzip)
