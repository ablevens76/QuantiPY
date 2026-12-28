import React, { useMemo, useRef, useState } from 'react';
import {
  computeBipartitionEntropy,
  formatPhaseShort,
  singleQubitPureFidelity,
  type QubitMetrics,
  type StepSnapshot,
} from '../engine/index.ts';

interface BlochSpherePanelProps {
  snapshot: StepSnapshot;
  numQubits: number;
  teleportTarget?: {
    readonly qubit: number;
    readonly theta: number;
    readonly phi: number;
  };
}

const DEFAULT_YAW = 0.62;
const DEFAULT_PITCH = 0.38;

/** Right-handed 3D orthographic projection with Bloch +Z straight up, +X front-left, +Y front-right. */
function project3D(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  radius: number,
): { sx: number; sy: number; depth: number } {
  // Standard Bloch sphere viewing coordinates:
  // Rotate around Z axis by yaw, then tilt by pitch
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const xr = -x * sinY + y * cosY;
  const yr = x * cosY + y * sinY;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const sx = xr * radius;
  const sy = -(z * cosP - yr * sinP) * radius;
  const depth = z * sinP + yr * cosP;
  return { sx, sy, depth };
}

function buildEllipsePath(
  points: readonly { x: number; y: number; z: number }[],
  yaw: number,
  pitch: number,
  radius: number,
  front: boolean,
): string {
  const segs: string[] = [];
  let penDown = false;
  for (let i = 0; i < points.length; i++) {
    const p = project3D(points[i].x, points[i].y, points[i].z, yaw, pitch, radius);
    const isFront = p.depth >= 0;
    if (isFront === front) {
      segs.push(`${penDown ? 'L' : 'M'} ${p.sx.toFixed(1)} ${p.sy.toFixed(1)}`);
      penDown = true;
    } else {
      penDown = false;
    }
  }
  return segs.join(' ');
}

const CIRCLE_STEPS = 72;
const EQUATOR_PTS = Array.from({ length: CIRCLE_STEPS + 1 }, (_, i) => {
  const a = (i / CIRCLE_STEPS) * Math.PI * 2;
  return { x: Math.cos(a), y: Math.sin(a), z: 0 };
});
const MERIDIAN_XZ = Array.from({ length: CIRCLE_STEPS + 1 }, (_, i) => {
  const a = (i / CIRCLE_STEPS) * Math.PI * 2;
  return { x: Math.cos(a), y: 0, z: Math.sin(a) };
});
const MERIDIAN_YZ = Array.from({ length: CIRCLE_STEPS + 1 }, (_, i) => {
  const a = (i / CIRCLE_STEPS) * Math.PI * 2;
  return { x: 0, y: Math.cos(a), z: Math.sin(a) };
});

const SingleBlochCard: React.FC<{
  metrics: QubitMetrics;
  yaw: number;
  pitch: number;
  onDragDelta: (dyaw: number, dpitch: number) => void;
}> = ({ metrics, yaw, pitch, onDragDelta }) => {
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const { bloch, purity, entropy, qubit } = metrics;
  const R = 64;
  const cx = 92;
  const cy = 92;

  const pX = project3D(1.18, 0, 0, yaw, pitch, R);
  const pXm = project3D(-1.14, 0, 0, yaw, pitch, R);
  const pY = project3D(0, 1.18, 0, yaw, pitch, R);
  const pYm = project3D(0, -1.14, 0, yaw, pitch, R);
  const pZ = project3D(0, 0, 1.18, yaw, pitch, R);
  const pZm = project3D(0, 0, -1.18, yaw, pitch, R);

  const pTip = project3D(bloch.x, bloch.y, bloch.z, yaw, pitch, R);
  const pEq = project3D(bloch.x, bloch.y, 0, yaw, pitch, R);

  const badgeClass =
    entropy > 0.999 ? 'badge badge-max' : entropy > 1e-4 ? 'badge badge-mixed' : 'badge badge-pure';
  const badgeText = entropy > 0.999 ? 'Max Ent' : entropy > 1e-4 ? 'Mixed' : 'Pure';

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    onDragDelta(dx * 0.012, dy * 0.012);
  };
  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="bloch-card">
      <div className="bloch-card-head">
        <strong style={{ color: 'var(--cyan)' }}>Qubit q{qubit}</strong>
        <span className={badgeClass}>{badgeText}</span>
      </div>

      <svg
        className="bloch-svg"
        width={184}
        height={184}
        viewBox="0 0 184 184"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="img"
        aria-label={`Interactive Bloch sphere for qubit q${qubit}: x=${bloch.x.toFixed(2)}, y=${bloch.y.toFixed(2)}, z=${bloch.z.toFixed(2)}`}
      >
        <defs>
          <radialGradient id={`bs-grad-${qubit}`} cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.16" />
            <stop offset="70%" stopColor="#0f172a" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#020617" stopOpacity="0.45" />
          </radialGradient>
        </defs>
        <g transform={`translate(${cx}, ${cy})`}>
          <circle cx={0} cy={0} r={R} fill={`url(#bs-grad-${qubit})`} stroke="#334b72" strokeWidth="1.2" />

          {/* Back latitude/meridians */}
          <path d={buildEllipsePath(EQUATOR_PTS, yaw, pitch, R, false)} fill="none" stroke="#22d3ee" strokeOpacity="0.22" strokeDasharray="3 3" strokeWidth="1" />
          <path d={buildEllipsePath(MERIDIAN_XZ, yaw, pitch, R, false)} fill="none" stroke="#475569" strokeOpacity="0.24" strokeDasharray="3 3" strokeWidth="0.9" />
          <path d={buildEllipsePath(MERIDIAN_YZ, yaw, pitch, R, false)} fill="none" stroke="#475569" strokeOpacity="0.24" strokeDasharray="3 3" strokeWidth="0.9" />

          {/* Axes */}
          <line x1={pXm.sx} y1={pXm.sy} x2={pX.sx} y2={pX.sy} stroke="#475569" strokeWidth="1" strokeDasharray="2.5 2.5" />
          <line x1={pYm.sx} y1={pYm.sy} x2={pY.sx} y2={pY.sy} stroke="#475569" strokeWidth="1" strokeDasharray="2.5 2.5" />
          <line x1={pZm.sx} y1={pZm.sy} x2={pZ.sx} y2={pZ.sy} stroke="#64748b" strokeWidth="1.1" strokeDasharray="2.5 2.5" />

          {/* Front latitude/meridians */}
          <path d={buildEllipsePath(EQUATOR_PTS, yaw, pitch, R, true)} fill="none" stroke="#22d3ee" strokeOpacity="0.52" strokeWidth="1.15" />
          <path d={buildEllipsePath(MERIDIAN_XZ, yaw, pitch, R, true)} fill="none" stroke="#64748b" strokeOpacity="0.32" strokeWidth="0.95" />
          <path d={buildEllipsePath(MERIDIAN_YZ, yaw, pitch, R, true)} fill="none" stroke="#64748b" strokeOpacity="0.32" strokeWidth="0.95" />

          {/* XY shadow drop lines */}
          {bloch.radius > 0.04 && (
            <>
              <line x1={0} y1={0} x2={pEq.sx} y2={pEq.sy} stroke="#38bdf8" strokeOpacity="0.35" strokeDasharray="2 2" strokeWidth="1.1" />
              <line x1={pEq.sx} y1={pEq.sy} x2={pTip.sx} y2={pTip.sy} stroke="#38bdf8" strokeOpacity="0.45" strokeDasharray="2 2" strokeWidth="1.1" />
            </>
          )}

          {/* Axis labels */}
          <text x={pZ.sx} y={pZ.sy - 4} textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="#e2e8f0">|0⟩</text>
          <text x={pZm.sx} y={pZm.sy + 10} textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="#94a3b8">|1⟩</text>
          <text x={pX.sx} y={pX.sy + 3} textAnchor="middle" fontSize="9" fontFamily="var(--font-mono)" fill="#67e8f9">+X</text>
          <text x={pY.sx} y={pY.sy + 3} textAnchor="middle" fontSize="9" fontFamily="var(--font-mono)" fill="#c4b5fd">+Y</text>

          {/* Bloch vector arrow or mixed-state core glow */}
          {bloch.radius > 0.03 ? (
            <>
              <line x1={0} y1={0} x2={pTip.sx} y2={pTip.sy} stroke={entropy > 1e-4 ? '#a78bfa' : '#34d399'} strokeWidth="2.8" strokeLinecap="round" />
              <circle cx={pTip.sx} cy={pTip.sy} r="4.8" fill={entropy > 1e-4 ? '#c4b5fd' : '#22d3ee'} />
              <circle cx={pTip.sx} cy={pTip.sy} r="9" fill="none" stroke={entropy > 1e-4 ? '#a78bfa' : '#22d3ee'} strokeOpacity="0.38" strokeWidth="1.2" />
            </>
          ) : (
            <>
              <circle cx={0} cy={0} r="14" fill="rgba(251, 113, 133, 0.14)" stroke="#fb7185" strokeDasharray="3 2" strokeWidth="1.4" />
              <circle cx={0} cy={0} r="4.5" fill="#fb7185" />
            </>
          )}
          <circle cx={0} cy={0} r="2.2" fill="#e6eefc" />
        </g>
      </svg>

      <div className="bloch-stats">
        <span>x: <strong>{bloch.x.toFixed(3)}</strong></span>
        <span>r: <strong>{bloch.radius.toFixed(3)}</strong></span>
        <span>y: <strong>{bloch.y.toFixed(3)}</strong></span>
        <span>Tr(ρ²): <strong>{purity.toFixed(3)}</strong></span>
        <span>z: <strong>{bloch.z.toFixed(3)}</strong></span>
        <span>S(ρ): <strong style={{ color: entropy > 1e-4 ? 'var(--violet)' : 'var(--emerald)' }}>{entropy.toFixed(3)}</strong></span>
        <span>θ: <strong>{formatPhaseShort(bloch.theta)}</strong></span>
        <span>φ: <strong>{formatPhaseShort(bloch.phi)}</strong></span>
      </div>
    </div>
  );
};

export const BlochSpherePanel: React.FC<BlochSpherePanelProps> = ({
  snapshot,
  numQubits,
  teleportTarget,
}) => {
  const [yaw, setYaw] = useState(DEFAULT_YAW);
  const [pitch, setPitch] = useState(DEFAULT_PITCH);
  const [cutA, setCutA] = useState<number[]>([0]);

  // Keep selected cut valid if user changes qubit count
  const validCutA = useMemo(
    () => cutA.filter((q) => q < numQubits),
    [cutA, numQubits],
  );

  const bip = useMemo(
    () => computeBipartitionEntropy(snapshot.re, snapshot.im, numQubits, validCutA),
    [snapshot.re, snapshot.im, numQubits, validCutA],
  );

  const teleportFidelity = useMemo(() => {
    if (!teleportTarget || teleportTarget.qubit >= numQubits) return null;
    return singleQubitPureFidelity(
      snapshot.qubits[teleportTarget.qubit].rho,
      teleportTarget.theta,
      teleportTarget.phi,
    );
  }, [snapshot.qubits, numQubits, teleportTarget]);

  const toggleCutQubit = (q: number) => {
    setCutA((prev) =>
      prev.includes(q) ? prev.filter((x) => x !== q) : [...prev, q].sort((a, b) => a - b),
    );
  };

  const handleDrag = (dyaw: number, dpitch: number) => {
    setYaw((y) => y + dyaw);
    setPitch((p) => Math.max(-1.4, Math.min(1.4, p + dpitch)));
  };

  const compB = Array.from({ length: numQubits }, (_, i) => i).filter((q) => !validCutA.includes(q));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          Drag any sphere to orbit 3D view · Entangled qubits shrink inside the sphere (r &lt; 1).
        </span>
        <button
          type="button"
          className="mini-chip"
          onClick={() => {
            setYaw(DEFAULT_YAW);
            setPitch(DEFAULT_PITCH);
          }}
        >
          Reset View
        </button>
      </div>

      {teleportFidelity !== null && teleportTarget && (
        <div
          className="fidelity-banner"
          style={{
            borderColor: teleportFidelity > 0.9999 ? 'rgba(52, 211, 153, 0.45)' : 'rgba(251, 191, 36, 0.5)',
          }}
        >
          <div>
            <strong style={{ color: teleportFidelity > 0.9999 ? 'var(--emerald)' : 'var(--amber)' }}>
              Teleportation Fidelity (q{teleportTarget.qubit} vs initial q0):
            </strong>{' '}
            target θ={formatPhaseShort(teleportTarget.theta)}, φ={formatPhaseShort(teleportTarget.phi)}
          </div>
          <span className="mono" style={{ fontWeight: 700, color: teleportFidelity > 0.9999 ? 'var(--emerald)' : 'var(--amber)' }}>
            F(|ψ⟩, ρ{teleportTarget.qubit}) = {teleportFidelity.toFixed(6)}
          </span>
        </div>
      )}

      <div className="bloch-grid">
        {snapshot.qubits.map((m) => (
          <SingleBlochCard key={m.qubit} metrics={m} yaw={yaw} pitch={pitch} onDragDelta={handleDrag} />
        ))}
      </div>

      {/* Arbitrary Bipartition Von Neumann Entanglement Entropy Explorer */}
      {numQubits >= 2 && (
        <div className="subcard" style={{ marginTop: 14 }}>
          <div className="subcard-head">
            <h3 className="subcard-title">Bipartition Entanglement S(ρ_A)</h3>
            <span className={bip.entropyBits > 1e-5 ? (bip.maxEntropyBits > 0 && Math.abs(bip.entropyBits - bip.maxEntropyBits) < 1e-4 ? 'badge badge-max' : 'badge badge-mixed') : 'badge badge-pure'}>
              {bip.entropyBits < 1e-5
                ? 'Separable'
                : bip.maxEntropyBits > 0 && Math.abs(bip.entropyBits - bip.maxEntropyBits) < 1e-4
                  ? 'Maximally Entangled'
                  : 'Entangled'}
            </span>
          </div>

          <p style={{ margin: '0 0 8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Toggle qubits in subsystem <strong>A</strong> to compute exact Von Neumann entropy across cut{' '}
            <span className="mono" style={{ color: 'var(--cyan)' }}>
              {`{${validCutA.map((q) => `q${q}`).join(', ') || '∅'}} | {${compB.map((q) => `q${q}`).join(', ') || '∅'}}`}
            </span>
            :
          </p>

          <div className="cut-pills">
            {Array.from({ length: numQubits }, (_, q) => {
              const inA = validCutA.includes(q);
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => toggleCutQubit(q)}
                  className={`mini-chip${inA ? ' active' : ''}`}
                  aria-pressed={inA}
                >
                  q{q}: {inA ? 'A' : 'B'}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontFamily: 'var(--font-mono)', fontSize: '0.78rem', marginBottom: 8 }}>
            <span>
              S(ρ_A) = <strong style={{ color: 'var(--violet)' }}>{bip.entropyBits.toFixed(6)}</strong> / {bip.maxEntropyBits} bits
            </span>
            <span>
              Tr(ρ_A²) = <strong style={{ color: 'var(--cyan)' }}>{bip.purity.toFixed(6)}</strong>
            </span>
          </div>

          <div>
            <span className="kpi-label">Schmidt Eigenvalues λᵢ of ρ_sub</span>
            {bip.eigenvalues.map((lam, i) => (
              <div key={i} className="eig-bar-row">
                <span style={{ width: 32, color: 'var(--text-dim)' }}>λ{i}</span>
                <div className="eig-bar-track">
                  <div className="eig-bar-fill" style={{ width: `${Math.min(100, lam * 100)}%` }} />
                </div>
                <span style={{ width: 58, textAlign: 'right' }}>{lam.toFixed(4)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
