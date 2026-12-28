import React, { useMemo, useRef, useState } from 'react';
import {
  QUICK_PROMPTS,
  answerTutorQuestion,
  explainCircuitState,
  type CircuitState,
  type SimulationResult,
  type TutorReply,
} from '../engine/index.ts';

interface TutorPanelProps {
  circuit: CircuitState;
  result: SimulationResult;
  activeStep: number;
}

interface Message {
  readonly id: number;
  readonly role: 'user' | 'assistant';
  readonly text?: string;
  readonly reply?: TutorReply;
}

export const TutorPanel: React.FC<TutorPanelProps> = ({ circuit, result, activeStep }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  const liveSummary = useMemo(
    () => explainCircuitState(circuit, result, activeStep),
    [circuit, result, activeStep],
  );

  const ask = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const reply = answerTutorQuestion(text, circuit, result, activeStep);
    const id = nextId.current;
    nextId.current += 2;
    setMessages((prev) => [
      ...prev.slice(-24),
      { id, role: 'user', text },
      { id: id + 1, role: 'assistant', reply },
    ]);
    setInput('');
    window.requestAnimationFrame(() => {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  };

  return (
    <div className="tutor-wrap">
      <div className="tutor-chips">
        {QUICK_PROMPTS.map((chip) => (
          <button key={chip} type="button" className="mini-chip" onClick={() => ask(chip)}>
            {chip}
          </button>
        ))}
      </div>

      <div className="tutor-messages" role="log" aria-live="polite">
        {/* Always-live deterministic analysis of current circuit & scrubbed step */}
        <div className="tutor-bubble assistant">
          <h5>Live Analysis · {liveSummary.title}</h5>
          {liveSummary.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <ul>
            {liveSummary.bulletPoints.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
        </div>

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="tutor-bubble user">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className="tutor-bubble assistant">
              <h5>{m.reply?.title}</h5>
              {m.reply?.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
              {m.reply && m.reply.bulletPoints.length > 0 && (
                <ul>
                  {m.reply.bulletPoints.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>

      <form
        className="tutor-form"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input
          type="text"
          className="tutor-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about entanglement, interference, Bloch spheres, Grover, QFT, trits…"
          aria-label="Ask the offline quantum physics tutor"
        />
        <button type="submit" className="icon-btn primary" disabled={!input.trim()}>
          Ask
        </button>
      </form>

      <div className="tutor-footer">
        100% offline deterministic physics explainer · No LLM hallucination · No API key required · Safe JSX rendering (zero raw HTML)
      </div>
    </div>
  );
};
