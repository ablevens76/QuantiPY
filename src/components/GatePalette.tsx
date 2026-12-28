import React from 'react';
import {
  GATE_META,
  MEASURE_GATES,
  MULTI_GATES,
  ROTATION_GATES,
  SINGLE_GATES,
  formatPhaseShort,
  type GateType,
} from '../engine/index.ts';

interface GatePaletteProps {
  selectedGate: GateType;
  numQubits: number;
  rotationAngle: number;
  onSelectGate: (gate: GateType) => void;
  onChangeAngle: (angle: number) => void;
}

const ANGLE_PRESETS: readonly { label: string; value: number }[] = [
  { label: '-π', value: -Math.PI },
  { label: '-π/2', value: -Math.PI / 2 },
  { label: '-π/4', value: -Math.PI / 4 },
  { label: 'π/4', value: Math.PI / 4 },
  { label: 'π/2', value: Math.PI / 2 },
  { label: '3π/4', value: (3 * Math.PI) / 4 },
  { label: 'π', value: Math.PI },
];

export const GatePalette: React.FC<GatePaletteProps> = ({
  selectedGate,
  numQubits,
  rotationAngle,
  onSelectGate,
  onChangeAngle,
}) => {
  const meta = GATE_META[selectedGate];

  const renderBtn = (type: GateType) => {
    const info = GATE_META[type];
    const isSelected = selectedGate === type;
    const isDisabled = info.arity > numQubits;
    return (
      <button
        key={type}
        type="button"
        onClick={() => !isDisabled && onSelectGate(type)}
        disabled={isDisabled}
        aria-pressed={isSelected}
        title={isDisabled ? `${info.name} requires at least ${info.arity} qubits` : `${info.name}: ${info.shortDesc}`}
        className={`gate-btn${isSelected ? ' selected' : ''}`}
        style={{
          '--gate-accent': info.accent,
          opacity: isDisabled ? 0.35 : 1,
          cursor: isDisabled ? 'not-allowed' : 'pointer',
        } as React.CSSProperties}
      >
        {info.symbol}
      </button>
    );
  };

  return (
    <section className="panel" aria-label="Quantum Gate Palette">
      <div className="panel-header">
        <h2 className="panel-title">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="2">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <circle cx="17.5" cy="17.5" r="3.5" />
          </svg>
          Gate Palette
        </h2>
        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>
          {meta.arity === 1 ? '1-qubit gate' : meta.arity === 2 ? '2-qubit (click 2 wires)' : '3-qubit (2 ctrls + target)'}
        </span>
      </div>

      <div className="panel-body">
        <div className="palette-grid">
          <div className="palette-group">
            <span className="palette-group-label">Single-Qubit</span>
            <div className="gate-row">{SINGLE_GATES.map(renderBtn)}</div>
          </div>

          <div className="palette-group">
            <span className="palette-group-label">Rotations θ</span>
            <div className="gate-row">{ROTATION_GATES.map(renderBtn)}</div>
          </div>

          <div className="palette-group">
            <span className="palette-group-label">Entangling</span>
            <div className="gate-row">{MULTI_GATES.map(renderBtn)}</div>
          </div>

          <div className="palette-group">
            <span className="palette-group-label">Readout</span>
            <div className="gate-row">{MEASURE_GATES.map(renderBtn)}</div>
          </div>
        </div>

        {meta.parameterized && (
          <div className="angle-editor">
            <span className="control-label" style={{ paddingLeft: 0 }}>
              θ ({meta.symbol}) = <strong style={{ color: 'var(--cyan)' }}>{formatPhaseShort(rotationAngle)}</strong>
            </span>
            <input
              type="range"
              min={-2 * Math.PI}
              max={2 * Math.PI}
              step={Math.PI / 16}
              value={rotationAngle}
              onChange={(e) => onChangeAngle(Number(e.target.value))}
              className="angle-slider"
              aria-label="Rotation angle in radians"
            />
            <div className="angle-chips">
              {ANGLE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onChangeAngle(p.value)}
                  className={`mini-chip${Math.abs(rotationAngle - p.value) < 1e-4 ? ' active' : ''}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="gate-info-bar">
          <div className="gate-info-text">
            <strong style={{ color: meta.accent }}>{meta.name}</strong> — {meta.physicsDesc}
          </div>
          <span className="gate-matrix-pill">{meta.matrixText}</span>
        </div>
      </div>
    </section>
  );
};
