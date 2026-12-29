import { useState } from "react";
import type { Project } from "../data/projects";
import "../styles/project-time-machine.css";

interface Props {
  project: Project;
}

export default function ProjectTimeMachine({ project }: Props) {
  const [activeStage, setActiveStage] = useState(0);

  const stages = [
    {
      label: "Need",
      detail: "Where it starts",
      eyebrow: "01 / THE FIRST WEEK",
      title: "Small questions arrive all at once.",
      summary: project.problem,
      evidenceLabel: "Questions behind the build",
      evidence: [
        "Is this message suspicious?",
        "What needs doing first?",
        "How do I say this?",
      ],
    },
    {
      label: "Build",
      detail: "What came together",
      eyebrow: "02 / ONE PLACE TO START",
      title: "Turn scattered questions into next steps.",
      summary: project.approach,
      evidenceLabel: "What Harbour brings together",
      evidence: [
        "Settling-in checklist",
        "Scam-warning practice",
        "Cantonese phrases and rental guidance",
      ],
    },
    {
      label: "Boundaries",
      detail: "What it does not promise",
      eyebrow: "03 / HONEST SCOPE",
      title: "The prototype makes its limits visible.",
      summary: "Useful context matters as much as the feature list. These notes show what the prototype does and where its data is only illustrative.",
      evidenceLabel: "Scope notes",
      evidence: project.projectNotes,
    },
  ];

  const stage = stages[activeStage];

  return (
    <section id="project-time-machine" className="project-time-machine" aria-labelledby="project-time-machine-title">
      <img
        className="project-time-machine__backdrop"
        src="/images/project-timeline-graph.png"
        alt=""
        aria-hidden="true"
        loading="lazy"
      />
      <div className="project-time-machine__inner">
        <header className="project-time-machine__header">
          <div className="project-time-machine__intro">
            <p className="project-time-machine__eyebrow">Interactive exhibit / Harbour</p>
            <h2 id="project-time-machine-title">One project, <em>unfolded.</em></h2>
            <p>
              Move through the need, the system, and the edges of the prototype. The graph sets the atmosphere; the notes carry the evidence.
            </p>
          </div>
          <dl className="project-time-machine__meta">
            <div><dt>Project</dt><dd>{project.title}</dd></div>
            <div><dt>Format</dt><dd>Interactive case study</dd></div>
            <div><dt>Story</dt><dd>Need · Build · Boundaries</dd></div>
          </dl>
        </header>

        <ol className="project-time-machine__steps" aria-label="Harbour project story">
          {stages.map((item, index) => (
            <li key={item.label}>
              <button
                type="button"
                className={`project-time-machine__step${activeStage === index ? " is-active" : ""}`}
                aria-pressed={activeStage === index}
                aria-controls="project-time-machine-panel"
                onClick={() => setActiveStage(index)}
              >
                <span className="project-time-machine__step-number">0{index + 1}</span>
                <span className="project-time-machine__step-label">{item.label}</span>
                <span className="project-time-machine__step-detail">{item.detail}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="project-time-machine__panel" id="project-time-machine-panel" aria-live="polite">
          <div className="project-time-machine__story">
            <p className="project-time-machine__stage-eyebrow">{stage.eyebrow}</p>
            <h3>{stage.title}</h3>
            <p className="project-time-machine__summary">{stage.summary}</p>
          </div>

          <div className="project-time-machine__evidence-panel">
            <p className="project-time-machine__evidence-label">{stage.evidenceLabel}</p>
            <ul className="project-time-machine__evidence">
              {stage.evidence.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>

          <aside className="project-time-machine__readout" aria-label="Project details">
            <p className="project-time-machine__readout-label">Project signal</p>
            <h4>{project.title}</h4>
            <p>{project.role}</p>
            <div className="project-time-machine__stack">
              <span>Built with</span>
              <p>{project.stack.join(" · ")}</p>
            </div>
            <div className="project-time-machine__links">
              <a href={project.liveUrl} target="_blank" rel="noreferrer">
                Open the live project <span aria-hidden="true">↗</span>
              </a>
              <a href={project.repoUrl} target="_blank" rel="noreferrer">
                Inspect source <span aria-hidden="true">↗</span>
              </a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
