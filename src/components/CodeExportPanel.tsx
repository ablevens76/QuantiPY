import React, { useMemo, useState } from 'react';
import {
  exportToOpenQASM3,
  exportToPython314,
  exportToQiskitPython,
  type CircuitState,
} from '../engine/index.ts';

type ExportTarget = 'qasm3' | 'qiskit' | 'py314';

interface CodeExportPanelProps {
  circuit: CircuitState;
}

const TOKEN_RE =
  /(\/\/.*$|#.*$|"""|"(?:[^"\\]|\\.)*"|\b(?:OPENQASM|include|qubit|bit|measure|from|import|def|class|return|for|in|if|and|not|as|None|True|False|type|__name__|__main__)\b|\b(?:h|x|y|z|s|t|rx|ry|rz|cx|cz|cp|ccx|swap|H|X|Y|Z|S|T|QuantumCircuit|Statevector|QuantumState|GateMatrix)\b|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?j?)/;

function highlightLine(line: string, lineKey: number): React.ReactNode {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
    return (
      <span key={lineKey} className="tok-comment">
        {line}
      </span>
    );
  }
  const parts = line.split(TOKEN_RE);
  return (
    <React.Fragment key={lineKey}>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith('//') || part.startsWith('#')) {
          return <span key={idx} className="tok-comment">{part}</span>;
        }
        if (part.startsWith('"')) {
          return <span key={idx} className="tok-string">{part}</span>;
        }
        if (/^(?:OPENQASM|include|qubit|bit|measure|from|import|def|class|return|for|in|if|and|not|as|None|True|False|type|__name__|__main__)$/.test(part)) {
          return <span key={idx} className="tok-keyword">{part}</span>;
        }
        if (/^(?:h|x|y|z|s|t|rx|ry|rz|cx|cz|cp|ccx|swap|H|X|Y|Z|S|T|QuantumCircuit|Statevector|QuantumState|GateMatrix)$/.test(part)) {
          return <span key={idx} className="tok-gate">{part}</span>;
        }
        if (/^-?\d/.test(part)) {
          return <span key={idx} className="tok-number">{part}</span>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </React.Fragment>
  );
}

export const CodeExportPanel: React.FC<CodeExportPanelProps> = ({ circuit }) => {
  const [target, setTarget] = useState<ExportTarget>('qasm3');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const code = useMemo(() => {
    switch (target) {
      case 'qasm3':
        return exportToOpenQASM3(circuit);
      case 'qiskit':
        return exportToQiskitPython(circuit);
      case 'py314':
        return exportToPython314(circuit);
    }
  }, [circuit, target]);

  const filename =
    target === 'qasm3' ? 'quantipy_circuit.qasm' : target === 'qiskit' ? 'quantipy_qiskit.py' : 'quantipy_py314.py';

  const handleCopy = async () => {
    try {
      if (typeof window !== 'undefined' && navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 1800);
    } catch {
      setCopyStatus('error');
      window.setTimeout(() => setCopyStatus('idle'), 2000);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderedLines = useMemo(() => {
    let inDocstring = false;
    return code.split('\n').map((line, i) => {
      const trimmed = line.trim();
      if (trimmed === '"""') {
        inDocstring = !inDocstring;
        return (
          <span key={i} className="tok-comment">
            {line}
          </span>
        );
      }
      if (inDocstring) {
        return (
          <span key={i} className="tok-comment">
            {line}
          </span>
        );
      }
      return highlightLine(line, i);
    });
  }, [code]);

  return (
    <div>
      <div className="subcard-head">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className={`seg-btn${target === 'qasm3' ? ' active' : ''}`} onClick={() => setTarget('qasm3')}>
            OpenQASM 3.0
          </button>
          <button type="button" className={`seg-btn${target === 'qiskit' ? ' active' : ''}`} onClick={() => setTarget('qiskit')}>
            Qiskit (Python)
          </button>
          <button type="button" className={`seg-btn${target === 'py314' ? ' active' : ''}`} onClick={() => setTarget('py314')}>
            Python 3.14 (Stdlib)
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="icon-btn" onClick={handleCopy}>
            {copyStatus === 'copied' ? 'Copied!' : copyStatus === 'error' ? 'Copy Failed' : 'Copy'}
          </button>
          <button type="button" className="icon-btn primary" onClick={handleDownload}>
            Download
          </button>
        </div>
      </div>

      <p style={{ margin: '0 0 10px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
        {target === 'qasm3' && 'Standards-compliant OpenQASM 3.0 (stdgates.inc) compiled deterministically from the live circuit AST.'}
        {target === 'qiskit' && 'Runnable Qiskit script using reverse_bits() so printed ket ordering matches QuantiPY big-endian notation.'}
        {target === 'py314' && 'Zero-dependency Python 3.12–3.14 state-vector script (PEP 703 free-threaded compatible, slotted dataclasses, exact math).'}
      </p>

      <pre className="code-box" tabIndex={0} aria-label={`${filename} exported source code`}>
        <code>
          {renderedLines.map((node, i) => (
            <React.Fragment key={i}>
              {node}
              {i < renderedLines.length - 1 ? '\n' : ''}
            </React.Fragment>
          ))}
        </code>
      </pre>
    </div>
  );
};
