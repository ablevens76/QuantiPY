import React, { useMemo, useState } from 'react';
import {
  formatComplex,
  formatKet,
  formatPhaseShort,
  phaseToColor,
  sampleShots,
  type StepSnapshot,
} from '../engine/index.ts';

interface ProbabilityChartProps {
  snapshot: StepSnapshot;
  numQubits: number;
  executionTimeMs: number;
  normError: number;
  seed: number;
  onChangeSeed: (seed: number) => void;
}

const SHOT_OPTIONS = [100, 1024, 4096, 10000] as const;

/** Mini circular SVG phase dial showing amplitude magnitude (inner fill) and phase angle (needle + hue). */
const PhaseDial: React.FC<{ re: number; im: number; size?: number }> = ({ re, im, size = 44 }) => {
  const mag = Math.min(1, Math.hypot(re, im));
  const phase = mag < 1e-9 ? 0 : Math.atan2(im, re);
  const color = mag < 1e-9 ? '#334155' : phaseToColor(phase);
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 4;
  // Standard math orientation: 0 rad points right (+X), +π/2 points up (-Y in SVG)
  const nx = cx + Math.cos(phase) * (r * Math.max(0.25, mag));
  const ny = cy - Math.sin(phase) * (r * Math.max(0.25, mag));

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={cx} cy={cy} r={r} fill="#080d19" stroke={color} strokeOpacity={mag < 1e-6 ? 0.3 : 0.85} strokeWidth={1.6} />
      {mag > 1e-6 && (
        <>
          <circle cx={cx} cy={cy} r={r * mag} fill={color} fillOpacity={0.22} />
          <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
          <circle cx={nx} cy={ny} r={2.4} fill="#f8fafc" />
        </>
      )}
      <circle cx={cx} cy={cy} r={1.6} fill="#cbd5e1" />
    </svg>
  );
};

export const ProbabilityChart: React.FC<ProbabilityChartProps> = ({
  snapshot,
  numQubits,
  executionTimeMs,
  normError,
  seed,
  onChangeSeed,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showShots, setShowShots] = useState(true);
  const [numShots, setNumShots] = useState<number>(1024);
  const [sampleNonce, setSampleNonce] = useState(0);
  const [showAllAmps, setShowAllAmps] = useState(false);

  const dim = 1 << numQubits;

  const shotResult = useMemo(() => {
    try {
      return sampleShots(snapshot.probabilities, numShots, (seed + sampleNonce * 7919) >>> 0);
    } catch {
      return null;
    }
  }, [snapshot.probabilities, numShots, seed, sampleNonce]);

  // Display all states for <= 4 qubits (16 bars), else filter to significant states + top fallback
  const barIndices = useMemo(() => {
    if (dim <= 16 || showAllAmps) {
      return Array.from({ length: dim }, (_, i) => i);
    }
    const sig = [];
    for (let i = 0; i < dim; i++) {
      if (snapshot.probabilities[i] > 1e-4 || (shotResult && shotResult.counts[i] > 0)) {
        sig.push(i);
      }
    }
    return sig.length > 0 ? sig : [0];
  }, [dim, showAllAmps, snapshot.probabilities, shotResult]);

  const nonZeroAmps = useMemo(() => {
    const rows = [];
    for (let i = 0; i < dim; i++) {
      const re = snapshot.re[i];
      const im = snapshot.im[i];
      const prob = snapshot.probabilities[i];
      if (showAllAmps || prob > 1e-6) {
        rows.push({
          index: i,
          ket: formatKet(i, numQubits),
          re,
          im,
          prob,
          mag: Math.sqrt(prob),
          phase: Math.atan2(im, re),
        });
      }
    }
    return rows;
  }, [dim, numQubits, showAllAmps, snapshot.re, snapshot.im, snapshot.probabilities]);

  const minPurity = Math.min(...snapshot.qubits.map((q) => q.purity));
  const maxEnt = Math.max(...snapshot.qubits.map((q) => q.entropy));

  const chartH = 190;
  const padL = 40;
  const padR = 14;
  const padT = 16;
  const padB = 34;
  const plotH = chartH - padT - padB;
  const minSlotW = dim <= 8 ? 48 : 34;
  const svgW = Math.max(460, padL + padR + barIndices.length * minSlotW);
  const slotW = (svgW - padL - padR) / Math.max(1, barIndices.length);

  const activeIdx = hoveredIdx !== null && hoveredIdx < dim ? hoveredIdx : null;
  const execText = executionTimeMs < 1 ? `${(executionTimeMs * 1000).toFixed(0)} µs` : `${executionTimeMs.toFixed(2)} ms`;

  return (
    <div>
      {/* KPI Telemetry Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Norm Σ|α|²</div>
          <div className="kpi-value" style={{ color: 'var(--emerald)' }}>
            {snapshot.norm.toFixed(6)}
          </div>
          <div className="kpi-sub">drift {normError.toExponential(1)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Max S(ρₖ)</div>
          <div className="kpi-value" style={{ color: maxEnt > 1e-4 ? 'var(--violet)' : 'var(--text-main)' }}>
            {maxEnt.toFixed(3)} bit
          </div>
          <div className="kpi-sub">{maxEnt > 0.999 ? 'Max entangled' : maxEnt > 1e-4 ? 'Entangled' : 'Separable'}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Min Purity</div>
          <div className="kpi-value" style={{ color: 'var(--cyan)' }}>
            {minPurity.toFixed(3)}
          </div>
          <div className="kpi-sub">Tr(ρ²) ∈ [0.5, 1]</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Solve Time</div>
          <div className="kpi-value" style={{ color: 'var(--amber)' }}>
            {execText}
          </div>
          <div className="kpi-sub">2^{numQubits} = {dim} amps</div>
        </div>
      </div>

      {/* Born Probability Histogram + Shot Overlay */}
      <div className="subcard">
        <div className="subcard-head">
          <h3 className="subcard-title">Born Probabilities |α|² {showShots ? '& Empirical Shots' : ''}</h3>
          <div className="sampler-bar">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.7rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={showShots} onChange={(e) => setShowShots(e.target.checked)} />
              Shots
            </label>
            <select
              className="select-input"
              value={numShots}
              onChange={(e) => setNumShots(Number(e.target.value))}
              aria-label="Number of measurement shots"
            >
              {SHOT_OPTIONS.map((s) => (
                <option key={s} value={s}>{s.toLocaleString()} shots</option>
              ))}
            </select>
            <input
              type="number"
              className="num-input"
              value={seed}
              min={0}
              max={4294967295}
              onChange={(e) => onChangeSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              aria-label="PRNG seed"
              title="Deterministic PRNG seed (mulberry32)"
            />
            <button type="button" className="mini-chip" onClick={() => setSampleNonce((n) => n + 1)} title="Draw fresh shot batch">
              Resample
            </button>
          </div>
        </div>

        <div className="hist-wrap">
          <svg width="100%" viewBox={`0 0 ${svgW} ${chartH}`} role="img" aria-label="Basis state probability histogram">
            {/* Y-axis ticks */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + (1 - t) * plotH;
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="#1a263c" strokeDasharray={t === 0 ? undefined : '3 3'} />
                  <text x={padL - 6} y={y + 3.5} textAnchor="end" fontSize="9.5" fontFamily="var(--font-mono)" fill="#637594">
                    {(t * 100).toFixed(0)}%
                  </text>
                </g>
              );
            })}

            {barIndices.map((idx, pos) => {
              const p = snapshot.probabilities[idx];
              const f = showShots && shotResult ? shotResult.frequencies[idx] : 0;
              const re = snapshot.re[idx];
              const im = snapshot.im[idx];
              const phase = Math.atan2(im, re);
              const barColor = p > 1e-6 ? phaseToColor(phase) : '#263653';
              const xCenter = padL + pos * slotW + slotW / 2;
              const bw = Math.max(8, Math.min(28, slotW * (showShots ? 0.36 : 0.62)));
              const bh = p * plotH;
              const fh = f * plotH;
              const isHov = activeIdx === idx;

              return (
                <g
                  key={idx}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect x={padL + pos * slotW} y={padT} width={slotW} height={plotH + padB} fill={isHov ? 'rgba(34,211,238,0.06)' : 'transparent'} />
                  {/* Theoretical Born bar */}
                  <rect
                    x={showShots ? xCenter - bw - 1 : xCenter - bw / 2}
                    y={padT + plotH - bh}
                    width={bw}
                    height={Math.max(p > 1e-6 ? 2 : 0, bh)}
                    rx={3}
                    fill={barColor}
                    fillOpacity={isHov ? 1 : 0.85}
                  />
                  {/* Empirical Shot bar */}
                  {showShots && (
                    <rect
                      x={xCenter + 1}
                      y={padT + plotH - fh}
                      width={bw}
                      height={Math.max(f > 0 ? 2 : 0, fh)}
                      rx={3}
                      fill="#fbbf24"
                      fillOpacity={0.68}
                      stroke="#fde68a"
                      strokeOpacity={0.6}
                      strokeWidth={0.8}
                    />
                  )}
                  <text
                    x={xCenter}
                    y={chartH - 12}
                    textAnchor="middle"
                    fontSize={numQubits >= 4 ? '8.5' : '9.5'}
                    fontFamily="var(--font-mono)"
                    fill={p > 1e-4 ? '#cbd5e1' : '#4b5f7f'}
                  >
                    {formatKet(idx, numQubits)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="hist-tooltip">
          {activeIdx !== null ? (
            <>
              <span style={{ color: 'var(--cyan)', fontWeight: 700 }}>{formatKet(activeIdx, numQubits)}</span>
              <span>α = {formatComplex({ re: snapshot.re[activeIdx], im: snapshot.im[activeIdx] }, 4)}</span>
              <span>P = {(snapshot.probabilities[activeIdx] * 100).toFixed(2)}%</span>
              <span>φ = {formatPhaseShort(Math.atan2(snapshot.im[activeIdx], snapshot.re[activeIdx]))}</span>
              {shotResult && (
                <span style={{ color: 'var(--amber)' }}>
                  shots: {shotResult.counts[activeIdx]}/{shotResult.numShots} ({(shotResult.frequencies[activeIdx] * 100).toFixed(2)}%)
                </span>
              )}
            </>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--cyan)' }}>●</strong> Born |α|² (hue = phase)
              {showShots && (
                <>
                  {' '}· <strong style={{ color: 'var(--amber)' }}>■</strong> Empirical shots
                </>
              )}
              {shotResult && (
                <>
                  {' '}· TVD = <strong style={{ color: 'var(--amber)' }}>{shotResult.totalVariationDistance.toFixed(4)}</strong> (seed {shotResult.seed})
                </>
              )}
              {' '}· Hover bar for exact α
            </span>
          )}
        </div>
      </div>

      {/* Phase Dial Wheel Gallery */}
      <div className="subcard">
        <div className="subcard-head">
          <h3 className="subcard-title">Phase Dial Wheel ({nonZeroAmps.length} shown)</h3>
          <button type="button" className="mini-chip" onClick={() => setShowAllAmps((v) => !v)}>
            {showAllAmps ? 'Non-zero only' : `Show all ${dim}`}
          </button>
        </div>
        <div className="phase-grid">
          {nonZeroAmps.slice(0, showAllAmps ? 64 : 16).map((a) => (
            <div key={a.index} className="phase-tile">
              <PhaseDial re={a.re} im={a.im} />
              <span className="phase-ket">{a.ket}</span>
              <span className="phase-meta">{(a.prob * 100).toFixed(1)}% · φ {formatPhaseShort(a.phase)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Exact Complex Amplitude Table */}
      <div className="subcard">
        <div className="subcard-head">
          <h3 className="subcard-title">State-Vector Amplitudes</h3>
          <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-dim)' }}>
            Big-endian |q₀ q₁ … q{numQubits - 1}⟩
          </span>
        </div>
        <div className="table-scroll">
          <table className="amp-table">
            <thead>
              <tr>
                <th>Ket</th>
                <th>Amplitude (a + bi)</th>
                <th>|α|²</th>
                <th>Phase</th>
              </tr>
            </thead>
            <tbody>
              {nonZeroAmps.map((a) => (
                <tr key={a.index}>
                  <td style={{ color: 'var(--cyan)', fontWeight: 700 }}>{a.ket}</td>
                  <td>{formatComplex({ re: a.re, im: a.im }, 4)}</td>
                  <td>{(a.prob * 100).toFixed(3)}%</td>
                  <td style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <PhaseDial re={a.re} im={a.im} size={22} />
                    <span>{formatPhaseShort(a.phase)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
