import React, { useMemo } from 'react';
import {
  GATE_META,
  MAX_STEPS,
  MIN_STEPS,
  formatPhaseShort,
  type CircuitState,
  type GateOp,
  type GateType,
  type StepSnapshot,
} from '../engine/index.ts';

export interface PendingPlacement {
  readonly type: GateType;
  readonly step: number;
  readonly qubits: readonly number[];
}

interface CircuitComposerProps {
  circuit: CircuitState;
  selectedGate: GateType;
  activeStep: number; // 0 = initial |0...0>, 1..steps = after column s-1
  isPlaying: boolean;
  snapshot: StepSnapshot;
  pending: PendingPlacement | null;
  onCellClick: (qubit: number, step: number) => void;
  onRemoveGate: (gateId: string) => void;
  onCancelPending: () => void;
  onScrubStep: (step: number) => void;
  onTogglePlay: () => void;
  onChangeSteps: (delta: number) => void;
  onAppendInverse: () => void;
  onClear: () => void;
}

const LEFT_PAD = 76;
const RIGHT_PAD = 92;
const TOP_PAD = 38;
const BOTTOM_PAD = 24;
const CELL_W = 58;
const CELL_H = 62;
const GATE_SZ = 40;

function getGateOccupiedQubits(g: GateOp): number[] {
  const qs = [g.target];
  if (g.control !== undefined) qs.push(g.control);
  if (g.control2 !== undefined) qs.push(g.control2);
  return qs;
}

function getPendingPrompt(pending: PendingPlacement): string {
  if (pending.type === 'CCX') {
    if (pending.qubits.length === 1) return `Toffoli step ${pending.step + 1}: Control 1 on q${pending.qubits[0]} — click Control 2 wire.`;
    return `Toffoli step ${pending.step + 1}: Controls q${pending.qubits[0]}, q${pending.qubits[1]} — click Target (⊕) wire.`;
  }
  if (pending.type === 'SWAP') {
    return `SWAP step ${pending.step + 1}: First wire q${pending.qubits[0]} — click second wire to swap.`;
  }
  return `${GATE_META[pending.type].name} step ${pending.step + 1}: Control on q${pending.qubits[0]} — click Target wire in column ${pending.step + 1}.`;
}

export const CircuitComposer: React.FC<CircuitComposerProps> = ({
  circuit,
  selectedGate,
  activeStep,
  isPlaying,
  snapshot,
  pending,
  onCellClick,
  onRemoveGate,
  onCancelPending,
  onScrubStep,
  onTogglePlay,
  onChangeSteps,
  onAppendInverse,
  onClear,
}) => {
  const svgW = LEFT_PAD + circuit.steps * CELL_W + RIGHT_PAD;
  const svgH = TOP_PAD + circuit.numQubits * CELL_H + BOTTOM_PAD;

  // Map (step, qubit) -> GateOp owning that slot
  const slotOwner = useMemo(() => {
    const map = new Map<string, GateOp>();
    for (const g of circuit.gates) {
      for (const q of getGateOccupiedQubits(g)) {
        map.set(`${g.step}:${q}`, g);
      }
    }
    return map;
  }, [circuit.gates]);

  const colX = (step: number) => LEFT_PAD + step * CELL_W + CELL_W / 2;
  const rowY = (q: number) => TOP_PAD + q * CELL_H + CELL_H / 2;

  const canAppendInverse = circuit.gates.some((g) => g.type !== 'M') && circuit.steps < MAX_STEPS;

  return (
    <section className="panel" aria-label="Interactive Quantum Circuit Composer">
      <div className="panel-header">
        <h2 className="panel-title">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2">
            <line x1="2" y1="7" x2="22" y2="7" />
            <line x1="2" y1="17" x2="22" y2="17" />
            <rect x="6" y="3" width="8" height="8" rx="1.5" fill="#0b1120" />
            <circle cx="16" cy="7" r="2" fill="#34d399" />
            <line x1="16" y1="7" x2="16" y2="20" />
            <circle cx="16" cy="17" r="3" />
          </svg>
          Circuit Composer
        </h2>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onChangeSteps(-1)}
            disabled={circuit.steps <= MIN_STEPS}
            title="Remove last time step"
          >
            − Step
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onChangeSteps(1)}
            disabled={circuit.steps >= MAX_STEPS}
            title="Add time step column"
          >
            + Step
          </button>
          <button
            type="button"
            className="icon-btn primary"
            onClick={onAppendInverse}
            disabled={!canAppendInverse}
            title="Append Hermitian conjugate U† (unitary gates only; measurement gates stripped) to verify reversibility"
          >
            Append U†
          </button>
          <button type="button" className="icon-btn danger" onClick={onClear} title="Clear all gates">
            Clear
          </button>
        </div>
      </div>

      {pending && (
        <div className="placement-hint" role="status">
          <span>{getPendingPrompt(pending)}</span>
          <button type="button" className="mini-chip" onClick={onCancelPending}>
            Cancel (Esc)
          </button>
        </div>
      )}

      <div className="circuit-scroll">
        <svg
          className="circuit-svg"
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="img"
          aria-label={`Quantum circuit diagram with ${circuit.numQubits} qubits and ${circuit.steps} steps`}
        >
          <defs>
            <linearGradient id="activeColGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.06" />
            </linearGradient>
          </defs>

          {/* Column headers (click to jump scrubber) */}
          {Array.from({ length: circuit.steps }).map((_, s) => {
            const cx = colX(s);
            const isPast = s < activeStep;
            const isNow = s === activeStep - 1;
            const isLocked = pending !== null && pending.step === s;
            return (
              <g key={`hdr-${s}`}>
                {isNow && (
                  <rect
                    x={LEFT_PAD + s * CELL_W + 2}
                    y={TOP_PAD - 6}
                    width={CELL_W - 4}
                    height={circuit.numQubits * CELL_H + 12}
                    rx="8"
                    fill="url(#activeColGrad)"
                    stroke="#22d3ee"
                    strokeOpacity="0.45"
                    strokeDasharray="4 3"
                  />
                )}
                {isLocked && (
                  <rect
                    x={LEFT_PAD + s * CELL_W + 2}
                    y={TOP_PAD - 6}
                    width={CELL_W - 4}
                    height={circuit.numQubits * CELL_H + 12}
                    rx="8"
                    fill="rgba(251, 191, 36, 0.08)"
                    stroke="#fbbf24"
                    strokeOpacity="0.55"
                  />
                )}
                <g
                  style={{ cursor: 'pointer' }}
                  onClick={() => onScrubStep(s + 1)}
                >
                  <rect x={cx - 16} y={6} width={32} height={20} rx={5} fill={isNow ? 'rgba(34,211,238,0.22)' : 'transparent'} />
                  <text
                    x={cx}
                    y={20}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontFamily="var(--font-mono)"
                    fontWeight={isNow ? '700' : '500'}
                    fill={isNow ? '#22d3ee' : isPast ? '#92a4c2' : '#4f6282'}
                  >
                    {s + 1}
                  </text>
                </g>
              </g>
            );
          })}

          {/* Horizontal qubit wires & right-side marginal P(1) bars */}
          {Array.from({ length: circuit.numQubits }).map((_, q) => {
            const y = rowY(q);
            const qm = snapshot.qubits[q];
            const p1 = qm ? qm.prob1 : 0;
            const ent = qm ? qm.entropy : 0;
            const barX = LEFT_PAD + circuit.steps * CELL_W + 14;
            const barW = 46;
            return (
              <g key={`wire-${q}`}>
                <text
                  x={16}
                  y={y - 3}
                  fontSize="12.5"
                  fontFamily="var(--font-mono)"
                  fontWeight="700"
                  fill={ent > 0.05 ? '#a78bfa' : '#e6eefc'}
                >
                  q{q}
                </text>
                <text x={16} y={y + 13} fontSize="10.5" fontFamily="var(--font-mono)" fill="#637594">
                  |0⟩
                </text>
                <line
                  x1={LEFT_PAD - 10}
                  y1={y}
                  x2={LEFT_PAD + circuit.steps * CELL_W + 6}
                  y2={y}
                  stroke="#2f4368"
                  strokeWidth="2"
                />
                {/* Marginal P(|1⟩) readout meter */}
                <rect x={barX} y={y - 5} width={barW} height={10} rx={4} fill="#111a2e" stroke="#1e2c45" />
                <rect
                  x={barX}
                  y={y - 5}
                  width={Math.max(0, Math.min(barW, p1 * barW))}
                  height={10}
                  rx={4}
                  fill={ent > 0.05 ? '#a78bfa' : '#22d3ee'}
                />
                <text
                  x={barX + barW + 6}
                  y={y + 3.5}
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                  fill="#92a4c2"
                >
                  {(p1 * 100).toFixed(0)}%
                </text>
              </g>
            );
          })}
          <text
            x={LEFT_PAD + circuit.steps * CELL_W + 37}
            y={20}
            textAnchor="middle"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
            fill="#637594"
          >
            P(|1⟩)
          </text>

          {/* Interactive hit targets for every empty slot */}
          {Array.from({ length: circuit.numQubits }).map((_, q) =>
            Array.from({ length: circuit.steps }).map((__, s) => {
              const owner = slotOwner.get(`${s}:${q}`);
              if (owner) return null;
              const cx = colX(s);
              const cy = rowY(q);
              const isPendingQ = pending?.step === s && pending.qubits.includes(q);
              const isDisabledCol = pending !== null && pending.step !== s;
              return (
                <g
                  key={`slot-${s}-${q}`}
                  className={isDisabledCol ? undefined : 'circuit-cell-hit'}
                  role="button"
                  tabIndex={0}
                  aria-label={`Place ${selectedGate} on q${q} at step ${s + 1}`}
                  onClick={() => !isDisabledCol && onCellClick(q, s)}
                  onKeyDown={(e) => {
                    if (!isDisabledCol && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onCellClick(q, s);
                    }
                  }}
                >
                  <rect x={cx - CELL_W / 2 + 2} y={cy - CELL_H / 2 + 2} width={CELL_W - 4} height={CELL_H - 4} fill="transparent" />
                  <circle cx={cx} cy={cy} r={2.2} fill={isDisabledCol ? '#1b263b' : '#354b75'} />
                  {!isDisabledCol && (
                    <g className="cell-hover-ring">
                      <rect
                        x={cx - GATE_SZ / 2}
                        y={cy - GATE_SZ / 2}
                        width={GATE_SZ}
                        height={GATE_SZ}
                        rx={8}
                        fill="rgba(34,211,238,0.12)"
                        stroke={GATE_META[selectedGate].accent}
                        strokeDasharray="3 2"
                        strokeWidth="1.5"
                      />
                      <text
                        x={cx}
                        y={cy + 4}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                        fill={GATE_META[selectedGate].accent}
                        fontWeight="700"
                      >
                        {GATE_META[selectedGate].symbol}
                      </text>
                    </g>
                  )}
                  {isPendingQ && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={12}
                      fill="rgba(251, 191, 36, 0.25)"
                      stroke="#fbbf24"
                      strokeWidth="2.5"
                    />
                  )}
                </g>
              );
            }),
          )}

          {/* Render actual placed quantum gates */}
          {circuit.gates.map((g) => {
            const cx = colX(g.step);
            const meta = GATE_META[g.type];
            const isPast = g.step < activeStep;
            const opacity = activeStep === 0 ? 0.55 : isPast ? 1 : 0.42;

            const clickProps = {
              style: { cursor: 'pointer' } as React.CSSProperties,
              role: 'button' as const,
              tabIndex: 0,
              'aria-label': `Remove ${meta.name} gate at step ${g.step + 1} on q${g.target}`,
              onClick: () => onRemoveGate(g.id),
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onRemoveGate(g.id);
                }
              },
            };

            if (g.type === 'CNOT' && g.control !== undefined) {
              const yC = rowY(g.control);
              const yT = rowY(g.target);
              return (
                <g key={g.id} opacity={opacity} {...clickProps}>
                  <title>{`CNOT (q${g.control} → q${g.target}) — click to remove`}</title>
                  <line x1={cx} y1={yC} x2={cx} y2={yT} stroke={meta.accent} strokeWidth="2.4" />
                  <circle cx={cx} cy={yC} r={5.5} fill={meta.accent} />
                  <circle cx={cx} cy={yT} r={14} fill="#0a1f24" stroke={meta.accent} strokeWidth="2.4" />
                  <line x1={cx - 8} y1={yT} x2={cx + 8} y2={yT} stroke={meta.accent} strokeWidth="2.2" />
                  <line x1={cx} y1={yT - 8} x2={cx} y2={yT + 8} stroke={meta.accent} strokeWidth="2.2" />
                </g>
              );
            }

            if (g.type === 'CZ' && g.control !== undefined) {
              const yC = rowY(g.control);
              const yT = rowY(g.target);
              return (
                <g key={g.id} opacity={opacity} {...clickProps}>
                  <title>{`CZ (q${g.control}, q${g.target}) — click to remove`}</title>
                  <line x1={cx} y1={yC} x2={cx} y2={yT} stroke={meta.accent} strokeWidth="2.4" />
                  <circle cx={cx} cy={yC} r={6} fill={meta.accent} />
                  <circle cx={cx} cy={yT} r={6} fill={meta.accent} />
                </g>
              );
            }

            if (g.type === 'SWAP' && g.control !== undefined) {
              const yA = rowY(g.target);
              const yB = rowY(g.control);
              const xSize = 7;
              return (
                <g key={g.id} opacity={opacity} {...clickProps}>
                  <title>{`SWAP (q${g.target} ↔ q${g.control}) — click to remove`}</title>
                  <line x1={cx} y1={yA} x2={cx} y2={yB} stroke={meta.accent} strokeWidth="2.4" />
                  {[yA, yB].map((yy, i) => (
                    <g key={i}>
                      <line x1={cx - xSize} y1={yy - xSize} x2={cx + xSize} y2={yy + xSize} stroke={meta.accent} strokeWidth="2.6" strokeLinecap="round" />
                      <line x1={cx - xSize} y1={yy + xSize} x2={cx + xSize} y2={yy - xSize} stroke={meta.accent} strokeWidth="2.6" strokeLinecap="round" />
                    </g>
                  ))}
                </g>
              );
            }

            if (g.type === 'CP' && g.control !== undefined) {
              const yC = rowY(g.control);
              const yT = rowY(g.target);
              return (
                <g key={g.id} opacity={opacity} {...clickProps}>
                  <title>{`CP(${formatPhaseShort(g.angle ?? 0)}) q${g.control} → q${g.target} — click to remove`}</title>
                  <line x1={cx} y1={yC} x2={cx} y2={yT} stroke={meta.accent} strokeWidth="2.4" />
                  <circle cx={cx} cy={yC} r={5.5} fill={meta.accent} />
                  <rect
                    x={cx - GATE_SZ / 2}
                    y={yT - GATE_SZ / 2}
                    width={GATE_SZ}
                    height={GATE_SZ}
                    rx={8}
                    fill="#1f1708"
                    stroke={meta.accent}
                    strokeWidth="2"
                  />
                  <text x={cx} y={yT - 2} textAnchor="middle" fontSize="10.5" fontFamily="var(--font-mono)" fontWeight="700" fill="#fef3c7">
                    CP
                  </text>
                  <text x={cx} y={yT + 11} textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill={meta.accent}>
                    {formatPhaseShort(g.angle ?? 0)}
                  </text>
                </g>
              );
            }

            if (g.type === 'CCX' && g.control !== undefined && g.control2 !== undefined) {
              const y1 = rowY(g.control);
              const y2 = rowY(g.control2);
              const yT = rowY(g.target);
              const minY = Math.min(y1, y2, yT);
              const maxY = Math.max(y1, y2, yT);
              return (
                <g key={g.id} opacity={opacity} {...clickProps}>
                  <title>{`Toffoli CCX (q${g.control}, q${g.control2} → q${g.target}) — click to remove`}</title>
                  <line x1={cx} y1={minY} x2={cx} y2={maxY} stroke={meta.accent} strokeWidth="2.4" />
                  <circle cx={cx} cy={y1} r={5.5} fill={meta.accent} />
                  <circle cx={cx} cy={y2} r={5.5} fill={meta.accent} />
                  <circle cx={cx} cy={yT} r={14} fill="#251409" stroke={meta.accent} strokeWidth="2.4" />
                  <line x1={cx - 8} y1={yT} x2={cx + 8} y2={yT} stroke={meta.accent} strokeWidth="2.2" />
                  <line x1={cx} y1={yT - 8} x2={cx} y2={yT + 8} stroke={meta.accent} strokeWidth="2.2" />
                </g>
              );
            }

            // Single-qubit & measurement gate boxes
            const y = rowY(g.target);
            const isMeas = g.type === 'M';
            return (
              <g key={g.id} opacity={opacity} {...clickProps}>
                <title>{`${meta.name}${meta.parameterized ? `(${formatPhaseShort(g.angle ?? 0)})` : ''} on q${g.target} — click to remove`}</title>
                <rect
                  x={cx - GATE_SZ / 2}
                  y={y - GATE_SZ / 2}
                  width={GATE_SZ}
                  height={GATE_SZ}
                  rx={8}
                  fill="#0d1729"
                  stroke={meta.accent}
                  strokeWidth="2"
                />
                {isMeas ? (
                  <g>
                    <path
                      d={`M ${cx - 11} ${y + 7} A 11 11 0 0 1 ${cx + 11} ${y + 7}`}
                      fill="none"
                      stroke={meta.accent}
                      strokeWidth="2"
                    />
                    <line
                      x1={cx}
                      y1={y + 7}
                      x2={cx + 8}
                      y2={y - 7}
                      stroke="#fde68a"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <circle cx={cx} cy={y + 7} r="1.8" fill="#fde68a" />
                  </g>
                ) : meta.parameterized ? (
                  <g>
                    <text x={cx} y={y - 2} textAnchor="middle" fontSize="11.5" fontFamily="var(--font-mono)" fontWeight="700" fill="#f0f9ff">
                      {meta.symbol}
                    </text>
                    <text x={cx} y={y + 11.5} textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill={meta.accent}>
                      {formatPhaseShort(g.angle ?? 0)}
                    </text>
                  </g>
                ) : (
                  <text x={cx} y={y + 5.5} textAnchor="middle" fontSize="15.5" fontFamily="var(--font-mono)" fontWeight="800" fill="#f8fafc">
                    {meta.symbol}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Step-by-Step Scrubber */}
      <div className="scrubber-bar">
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="seg-btn" onClick={() => onScrubStep(0)} disabled={activeStep === 0} title="Jump to |0…0⟩">
            |&lt;
          </button>
          <button
            type="button"
            className="seg-btn"
            onClick={() => onScrubStep(Math.max(0, activeStep - 1))}
            disabled={activeStep === 0}
            title="Previous step"
          >
            &lt;
          </button>
          <button type="button" className="icon-btn primary" onClick={onTogglePlay} style={{ padding: '4px 10px' }}>
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            className="seg-btn"
            onClick={() => onScrubStep(Math.min(circuit.steps, activeStep + 1))}
            disabled={activeStep === circuit.steps}
            title="Next step"
          >
            &gt;
          </button>
          <button
            type="button"
            className="seg-btn"
            onClick={() => onScrubStep(circuit.steps)}
            disabled={activeStep === circuit.steps}
            title="Jump to final state"
          >
            &gt;|
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={circuit.steps}
          step={1}
          value={activeStep}
          onChange={(e) => onScrubStep(Number(e.target.value))}
          className="scrubber-slider"
          aria-label="Inspect circuit evolution step"
        />

        <div className="scrubber-meta">
          Step <strong>{activeStep}/{circuit.steps}</strong> · {snapshot.label}
        </div>
      </div>
      <div
        className="mono"
        style={{
          padding: '5px 14px 7px',
          fontSize: '0.66rem',
          color: 'var(--text-dim)',
          borderTop: '1px solid rgba(30, 44, 69, 0.5)',
          background: 'rgba(8, 13, 25, 0.85)',
        }}
      >
        Click empty slot to place · Click any gate to remove · Click column # to jump step · Ctrl+Z / Ctrl+Y undo/redo
      </div>
    </section>
  );
};
