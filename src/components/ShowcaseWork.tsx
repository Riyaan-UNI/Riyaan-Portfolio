import React, { useState } from "react";
import type { Project } from "../data/projects";

const QUANTUM_CASES = [
  {
    id: "01",
    name: "Measurement",
    question: "Why does looking change the answer?",
    summary:
      "Visitors make a prediction before running a guided observation, then compare the collapsed result against what they expected.",
  },
  {
    id: "02",
    name: "Entanglement",
    question: "How can two distant things agree instantly?",
    summary:
      "A step-by-step field journal unpacking correlated states without flattening the physics into sci-fi magic.",
  },
  {
    id: "03",
    name: "No-cloning",
    question: "Why can't you just hit Ctrl+C on a qubit?",
    summary:
      "Shows why unknown quantum states cannot be copied perfectly—and what that breaks (and protects) in real systems.",
  },
];

interface Props {
  projects: Project[];
}

export default function ShowcaseWork({ projects }: Props) {
  const [activeCase, setActiveCase] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const quantum = projects.find((p) => p.color === "quantum");
  const harbour = projects.find((p) => p.color === "harbour");
  const currentCase = QUANTUM_CASES[activeCase];

  const handleTiltMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -py * 7, ry: px * 9 });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  return (
    <div className="showcase-stack">
      {quantum && (
        <article className="showcase-card">
          <div className="showcase-visual showcase-visual--quantum">
            <div className="case-tabs" role="tablist" aria-label="Quantum Lost & Found Bureau case files">
              {QUANTUM_CASES.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCase === idx}
                  className={`case-tab ${activeCase === idx ? "is-active" : ""}`}
                  onClick={() => setActiveCase(idx)}
                >
                  {item.id} · {item.name}
                </button>
              ))}
            </div>

            <div className="case-preview" role="tabpanel">
              <p className="case-preview__eyebrow">CASE_{currentCase.id} // STATE_MODEL</p>
              <h4>{currentCase.question}</h4>
              <p>{currentCase.summary}</p>
            </div>

            <div className="case-flow">
              <span>Prediction</span>
              <span aria-hidden="true">→</span>
              <span>Test</span>
              <span aria-hidden="true">→</span>
              <span>Finding</span>
              <span aria-hidden="true">·</span>
              <span>Browser Evidence Ledger</span>
            </div>
          </div>

          <div className="showcase-body">
            <div>
              <div className="showcase-body__top">
                <span>BUILD_{quantum.number}</span>
                <span>{quantum.status}</span>
              </div>
              <h3>{quantum.title}</h3>
              <p>{quantum.summary}</p>
            </div>

            <div className="showcase-specs" aria-label="Architecture summary">
              <div>
                <span className="showcase-specs__label">Architecture</span>
                <span className="showcase-specs__value">Client SPA + Local Storage</span>
              </div>
              <div>
                <span className="showcase-specs__label">Pattern</span>
                <span className="showcase-specs__value">Predict → Test → Finding</span>
              </div>
            </div>

            <p className="showcase-role">{quantum.role}</p>

            <ul className="showcase-tags" aria-label="Technology stack">
              {quantum.stack.map((tech) => (
                <li key={tech}>{tech}</li>
              ))}
            </ul>

            <div className="showcase-ctas">
              <a className="studio-btn studio-btn--primary" href={`/projects/${quantum.slug}/`}>
                Case study <span aria-hidden="true">↘</span>
              </a>
              <a className="studio-btn" href={quantum.liveUrl} target="_blank" rel="noreferrer">
                Live build <span aria-hidden="true">↗</span>
              </a>
              <a className="studio-btn studio-btn--ghost" href={quantum.repoUrl} target="_blank" rel="noreferrer">
                Source <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </article>
      )}

      {harbour && (
        <article className="showcase-card">
          <div
            className="showcase-visual showcase-visual--harbour"
            onPointerMove={handleTiltMove}
            onPointerLeave={resetTilt}
          >
            <div
              className="harbour-frame"
              style={{
                transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${tilt.rx || tilt.ry ? 1.03 : 1})`,
              }}
            >
              <img src="/images/harbour-arrival.webp" alt="Harbour student arrival app preview" loading="lazy" />
              <div className="harbour-badge">
                <span>HK · ARRIVAL_FLOW</span>
                <span>SCAM_SHIELD · TRANSLATE</span>
              </div>
            </div>
          </div>

          <div className="showcase-body">
            <div>
              <div className="showcase-body__top">
                <span>BUILD_{harbour.number}</span>
                <span>{harbour.status}</span>
              </div>
              <h3>{harbour.title}</h3>
              <p>{harbour.summary}</p>
            </div>

            <div className="showcase-specs" aria-label="Architecture summary">
              <div>
                <span className="showcase-specs__label">Architecture</span>
                <span className="showcase-specs__value">React Client + Express API</span>
              </div>
              <div>
                <span className="showcase-specs__label">Key Modules</span>
                <span className="showcase-specs__value">Chat · Translate · Scam Shield</span>
              </div>
            </div>

            <p className="showcase-role">{harbour.role}</p>

            <ul className="showcase-tags" aria-label="Technology stack">
              {harbour.stack.map((tech) => (
                <li key={tech}>{tech}</li>
              ))}
            </ul>

            <div className="showcase-ctas">
              <a className="studio-btn studio-btn--primary" href={`/projects/${harbour.slug}/`}>
                Case study <span aria-hidden="true">↘</span>
              </a>
              <a className="studio-btn" href={harbour.liveUrl} target="_blank" rel="noreferrer">
                Live app <span aria-hidden="true">↗</span>
              </a>
              <a className="studio-btn studio-btn--ghost" href={harbour.repoUrl} target="_blank" rel="noreferrer">
                Source <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
