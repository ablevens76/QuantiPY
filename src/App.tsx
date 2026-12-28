import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_PRESET,
  GATE_META,
  MAX_QUBITS,
  MAX_STEPS,
  MIN_QUBITS,
  MIN_STEPS,
  PRESETS,
  appendCircuit,
  invertCircuit,
  simulateCircuit,
  type CircuitState,
  type GateOp,
  type GateType,
  type Preset,
  type SimulationMode,
} from './engine/index.ts';
import { GatePalette } from './components/GatePalette.tsx';
import { CircuitComposer, type PendingPlacement } from './components/CircuitComposer.tsx';
import { ProbabilityChart } from './components/ProbabilityChart.tsx';
import { BlochSpherePanel } from './components/BlochSphere.tsx';
import { CodeExportPanel } from './components/CodeExportPanel.tsx';
import { TutorPanel } from './components/TutorPanel.tsx';

type InspectorTab = 'amplitudes' | 'bloch' | 'code' | 'tutor';

const MAX_HISTORY = 50;

const CATEGORY_COLORS: Record<Preset['category'], string> = {
  foundations: '#22d3ee',
  entanglement: '#a78bfa',
  protocol: '#34d399',
  algorithm: '#fbbf24',
};

function makeGateId(prefix = 'g'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function resizeCircuitQubits(circuit: CircuitState, newNumQubits: number): CircuitState {
  const validGates = circuit.gates.filter((g) => {
    if (g.target >= newNumQubits) return false;
    if (g.control !== undefined && g.control >= newNumQubits) return false;
    if (g.control2 !== undefined && g.control2 >= newNumQubits) return false;
    return true;
  });
  return { ...circuit, numQubits: newNumQubits, gates: validGates };
}

export default function App(): React.ReactElement {
  const [circuit, setCircuit] = useState<CircuitState>(DEFAULT_PRESET.circuit);
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [historyPast, setHistoryPast] = useState<CircuitState[]>([]);
  const [historyFuture, setHistoryFuture] = useState<CircuitState[]>([]);
  const [selectedGate, setSelectedGate] = useState<GateType>('H');
  const [rotationAngle, setRotationAngle] = useState<number>(Math.PI / 2);
  const [pending, setPending] = useState<PendingPlacement | null>(null);
  const [activeStep, setActiveStep] = useState<number>(DEFAULT_PRESET.circuit.steps);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [mode, setMode] = useState<SimulationMode>('coherent');
  const [seed, setSeed] = useState<number>(42);
  const [tab, setTab] = useState<InspectorTab>('amplitudes');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const playTimerRef = useRef<number | null>(null);

  const commitCircuit = useCallback((next: CircuitState, presetId: string | null = null) => {
    setErrorMsg(null);
    setPending(null);
    setIsPlaying(false);
    setHistoryPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), circuit]);
    setHistoryFuture([]);
    setCircuit(next);
    setActivePresetId(presetId);
    setActiveStep(next.steps);
  }, [circuit]);

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const prev = historyPast[historyPast.length - 1];
    setHistoryPast((h) => h.slice(0, -1));
    setHistoryFuture((f) => [circuit, ...f.slice(0, MAX_HISTORY - 1)]);
    setCircuit(prev);
    setActivePresetId(null);
    setPending(null);
    setIsPlaying(false);
    setActiveStep(prev.steps);
  }, [historyPast, circuit]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((h) => [...h.slice(-(MAX_HISTORY - 1)), circuit]);
    setCircuit(next);
    setActivePresetId(null);
    setPending(null);
    setIsPlaying(false);
    setActiveStep(next.steps);
  }, [historyFuture, circuit]);

  // Global keyboard shortcuts: Esc cancels placement, Ctrl/Cmd+Z undo, Ctrl/Cmd+Y redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPending(null);
        setIsPlaying(false);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo]);

  // Exact instantaneous simulation
  const simOutcome = useMemo(() => {
    try {
      return { result: simulateCircuit(circuit, { mode, seed }), error: null as string | null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Simulation failed.',
      };
    }
  }, [circuit, mode, seed]);

  // Fallback empty snapshot if validation ever rejects an intermediate state
  const safeStep = Math.max(0, Math.min(activeStep, circuit.steps));
  const currentSnapshot = useMemo(() => {
    if (!simOutcome.result) return null;
    return simOutcome.result.snapshots[safeStep] ?? simOutcome.result.snapshots[simOutcome.result.snapshots.length - 1];
  }, [simOutcome.result, safeStep]);

  // Playback timer for stepping through real snapshots
  useEffect(() => {
    if (!isPlaying) {
      if (playTimerRef.current !== null) {
        window.clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
      return;
    }
    playTimerRef.current = window.setInterval(() => {
      setActiveStep((prev) => {
        if (prev >= circuit.steps) {
          setIsPlaying(false);
          return circuit.steps;
        }
        return prev + 1;
      });
    }, 650);
    return () => {
      if (playTimerRef.current !== null) {
        window.clearInterval(playTimerRef.current);
        playTimerRef.current = null;
      }
    };
  }, [isPlaying, circuit.steps]);

  const handleTogglePlay = () => {
    if (!isPlaying && safeStep >= circuit.steps) {
      setActiveStep(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleSelectGate = (gate: GateType) => {
    setSelectedGate(gate);
    setPending(null);
    const def = GATE_META[gate].defaultAngle;
    if (def !== undefined) setRotationAngle(def);
  };

  const handleCellClick = (qubit: number, step: number) => {
    const meta = GATE_META[selectedGate];

    if (meta.arity === 1) {
      const gate: GateOp = {
        id: makeGateId(selectedGate.toLowerCase()),
        type: selectedGate,
        target: qubit,
        angle: meta.parameterized ? rotationAngle : undefined,
        step,
      };
      commitCircuit({ ...circuit, gates: [...circuit.gates, gate] }, null);
      return;
    }

    // Multi-qubit interactive placement flow
    if (!pending || pending.type !== selectedGate || pending.step !== step) {
      setPending({ type: selectedGate, step, qubits: [qubit] });
      return;
    }

    if (pending.qubits.includes(qubit)) {
      setPending(null);
      return;
    }

    const picked = [...pending.qubits, qubit];
    if (picked.length < meta.arity) {
      setPending({ type: selectedGate, step, qubits: picked });
      return;
    }

    const newGate: GateOp =
      selectedGate === 'CCX'
        ? { id: makeGateId('ccx'), type: 'CCX', control: picked[0], control2: picked[1], target: picked[2], step }
        : selectedGate === 'SWAP'
          ? { id: makeGateId('sw'), type: 'SWAP', target: picked[0], control: picked[1], step }
          : {
              id: makeGateId(selectedGate.toLowerCase()),
              type: selectedGate,
              control: picked[0],
              target: picked[1],
              angle: meta.parameterized ? rotationAngle : undefined,
              step,
            };

    commitCircuit({ ...circuit, gates: [...circuit.gates, newGate] }, null);
  };

  const handleRemoveGate = (gateId: string) => {
    commitCircuit({ ...circuit, gates: circuit.gates.filter((g) => g.id !== gateId) }, null);
  };

  const handleLoadPreset = (preset: Preset) => {
    commitCircuit(preset.circuit, preset.id);
    if (GATE_META[selectedGate].arity > preset.circuit.numQubits) {
      setSelectedGate('H');
    }
  };

  const handleResizeQubits = (newCount: number) => {
    commitCircuit(resizeCircuitQubits(circuit, newCount), null);
    if (GATE_META[selectedGate].arity > newCount) {
      setSelectedGate('H');
    }
  };

  const handleChangeSteps = (delta: number) => {
    const nextSteps = Math.max(MIN_STEPS, Math.min(MAX_STEPS, circuit.steps + delta));
    if (nextSteps === circuit.steps) return;
    commitCircuit(
      {
        ...circuit,
        steps: nextSteps,
        gates: circuit.gates.filter((g) => g.step < nextSteps),
      },
      null,
    );
  };

  const handleAppendInverse = () => {
    try {
      // For QFT preset, invert only the QFT portion (steps 1+) so the state returns to |101⟩
      if (activePresetId === 'qft-3') {
        const qftOnly: CircuitState = {
          numQubits: circuit.numQubits,
          steps: circuit.steps - 1,
          gates: circuit.gates.filter((g) => g.step >= 1).map((g) => ({ ...g, step: g.step - 1 })),
        };
        commitCircuit(appendCircuit(circuit, invertCircuit(qftOnly, 'qft-inv')), null);
        return;
      }
      commitCircuit(appendCircuit(circuit, invertCircuit(circuit)), null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to append inverse circuit.');
    }
  };

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === activePresetId) ?? null,
    [activePresetId],
  );

  // Compute live teleportation target angles when user edits Ry/Rz on teleportation preset
  const liveTeleportTarget = useMemo(() => {
    if (activePresetId !== 'teleportation') return undefined;
    const ry = circuit.gates.find((g) => g.id === 'tp-ry');
    const rz = circuit.gates.find((g) => g.id === 'tp-rz');
    if (!ry && !rz) return undefined;
    return {
      qubit: 2,
      theta: ry?.angle ?? 0,
      phi: rz?.angle ?? 0,
    };
  }, [activePresetId, circuit.gates]);

  const displayedError = errorMsg ?? simOutcome.error;

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="app-header">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="hdr-ring" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#a78bfa" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="14" fill="#0b1528" stroke="url(#hdr-ring)" strokeOpacity="0.45" strokeWidth="2" />
            <circle cx="32" cy="32" r="20" stroke="url(#hdr-ring)" strokeWidth="2.2" />
            <ellipse cx="32" cy="32" rx="20" ry="7.5" stroke="#22d3ee" strokeOpacity="0.72" strokeWidth="1.6" />
            <line x1="32" y1="32" x2="45" y2="19" stroke="#34d399" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="45" cy="19" r="3.6" fill="#22d3ee" />
            <circle cx="32" cy="32" r="2.6" fill="#e6eefc" />
          </svg>
          <div>
            <h1 className="brand-title">
              Quanti<span className="accent">PY</span>
              <span className="brand-pill">Lab v2</span>
            </h1>
            <p className="brand-subtitle">Exact Complex State-Vector Quantum Simulator</p>
          </div>
        </div>

        <div className="header-controls">
          <div className="status-pill" title="Runs 100% locally in your browser with IEEE-754 double precision — zero external API calls">
            <span className="status-dot" />
            Offline Exact Engine
          </div>

          <div className="control-group" aria-label="Qubit register size">
            <span className="control-label">Qubits</span>
            {Array.from({ length: MAX_QUBITS - MIN_QUBITS + 1 }, (_, i) => MIN_QUBITS + i).map((n) => (
              <button
                key={n}
                type="button"
                className={`seg-btn${circuit.numQubits === n ? ' active' : ''}`}
                onClick={() => handleResizeQubits(n)}
                aria-pressed={circuit.numQubits === n}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="control-group" aria-label="Measurement simulation mode">
            <span className="control-label">Mode</span>
            <button
              type="button"
              className={`seg-btn${mode === 'coherent' ? ' active' : ''}`}
              onClick={() => setMode('coherent')}
              title="Terminal measurements preserve coherent state vector for Bloch & phase inspection; mid-circuit measurements collapse with PRNG seed"
            >
              Coherent
            </button>
            <button
              type="button"
              className={`seg-btn${mode === 'collapse' ? ' active' : ''}`}
              onClick={() => setMode('collapse')}
              title="Every measurement gate projects & collapses the wavefunction using the active PRNG seed"
            >
              Collapse
            </button>
          </div>

          <button type="button" className="icon-btn" onClick={handleUndo} disabled={historyPast.length === 0} title="Undo (Ctrl+Z)">
            Undo
          </button>
          <button type="button" className="icon-btn" onClick={handleRedo} disabled={historyFuture.length === 0} title="Redo (Ctrl+Y)">
            Redo
          </button>
        </div>
      </header>

      {/* Presets Ribbon */}
      <nav className="preset-ribbon" aria-label="Classic quantum algorithm presets">
        <span className="preset-ribbon-label">Presets:</span>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`preset-chip${activePresetId === p.id ? ' active' : ''}`}
            onClick={() => handleLoadPreset(p)}
            title={p.description}
          >
            <span className="preset-dot" style={{ background: CATEGORY_COLORS[p.category] }} />
            {p.shortName}
          </button>
        ))}
      </nav>

      {displayedError && (
        <div className="error-banner" role="alert">
          <span>{displayedError}</span>
          <button type="button" className="mini-chip" onClick={() => setErrorMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="workspace">
        <div className="workspace-left">
          {activePreset && (
            <section className="panel">
              <div className="preset-banner">
                <div className="preset-banner-top">
                  <span className="preset-banner-title">{activePreset.name}</span>
                  <span className="badge badge-pure">{activePreset.category}</span>
                </div>
                <p className="preset-banner-desc">{activePreset.physicsNote}</p>
              </div>
            </section>
          )}

          <GatePalette
            selectedGate={selectedGate}
            numQubits={circuit.numQubits}
            rotationAngle={rotationAngle}
            onSelectGate={handleSelectGate}
            onChangeAngle={setRotationAngle}
          />

          {currentSnapshot && (
            <CircuitComposer
              circuit={circuit}
              selectedGate={selectedGate}
              activeStep={safeStep}
              isPlaying={isPlaying}
              snapshot={currentSnapshot}
              pending={pending}
              onCellClick={handleCellClick}
              onRemoveGate={handleRemoveGate}
              onCancelPending={() => setPending(null)}
              onScrubStep={(s) => {
                setIsPlaying(false);
                setActiveStep(s);
              }}
              onTogglePlay={handleTogglePlay}
              onChangeSteps={handleChangeSteps}
              onAppendInverse={handleAppendInverse}
              onClear={() => commitCircuit({ numQubits: circuit.numQubits, steps: circuit.steps, gates: [] }, null)}
            />
          )}

          {simOutcome.result && simOutcome.result.measurements.length > 0 && (
            <section className="panel" aria-label="Collapsed measurement register">
              <div className="panel-header">
                <h2 className="panel-title">Classical Measurement Register (Seed {simOutcome.result.seed})</h2>
                <button type="button" className="mini-chip" onClick={() => setSeed((s) => (s + 137) >>> 0)}>
                  Next Shot Seed
                </button>
              </div>
              <div className="panel-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {simOutcome.result.measurements.map((m, idx) => (
                  <div
                    key={idx}
                    className="mono"
                    style={{
                      background: 'var(--bg-well)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '6px 12px',
                      fontSize: '0.78rem',
                    }}
                  >
                    c[{m.classicalBit}] ← q{m.qubit}: <strong style={{ color: 'var(--amber)' }}>{m.outcome}</strong>{' '}
                    <span style={{ color: 'var(--text-dim)' }}>(P={(m.probability * 100).toFixed(1)}%)</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Telemetry Panel */}
        <div className="workspace-right">
          <section className="panel" aria-label="Quantum State Telemetry & Tools">
            <div className="tabs-bar" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'amplitudes'} className={`tab-btn${tab === 'amplitudes' ? ' active' : ''}`} onClick={() => setTab('amplitudes')}>
                Amplitudes &amp; Phase
              </button>
              <button type="button" role="tab" aria-selected={tab === 'bloch'} className={`tab-btn${tab === 'bloch' ? ' active' : ''}`} onClick={() => setTab('bloch')}>
                Bloch &amp; Entanglement
              </button>
              <button type="button" role="tab" aria-selected={tab === 'code'} className={`tab-btn${tab === 'code' ? ' active' : ''}`} onClick={() => setTab('code')}>
                Export Code
              </button>
              <button type="button" role="tab" aria-selected={tab === 'tutor'} className={`tab-btn${tab === 'tutor' ? ' active' : ''}`} onClick={() => setTab('tutor')}>
                Physics Tutor
              </button>
            </div>

            <div className="panel-body">
              {tab === 'amplitudes' && simOutcome.result && currentSnapshot && (
                <ProbabilityChart
                  snapshot={currentSnapshot}
                  numQubits={circuit.numQubits}
                  executionTimeMs={simOutcome.result.executionTimeMs}
                  normError={simOutcome.result.normError}
                  seed={seed}
                  onChangeSeed={setSeed}
                />
              )}

              {tab === 'bloch' && currentSnapshot && (
                <BlochSpherePanel
                  snapshot={currentSnapshot}
                  numQubits={circuit.numQubits}
                  teleportTarget={liveTeleportTarget}
                />
              )}

              {tab === 'code' && <CodeExportPanel circuit={circuit} />}

              {tab === 'tutor' && simOutcome.result && (
                <TutorPanel circuit={circuit} result={simOutcome.result} activeStep={safeStep} />
              )}
            </div>
          </section>
        </div>
      </main>

      <footer className="app-footer">
        <span>QuantiPY v2.0 · Big-endian ket order |q₀ q₁ … qₙ₋₁⟩ · IEEE-754 complex128 stride engine</span>
        <span>
          Built by <a href="https://github.com/ablevens76" target="_blank" rel="noreferrer">Aaron Blevens (ablevens76)</a> · Enhanced with Google Antigravity · MIT License
        </span>
      </footer>
    </div>
  );
}
