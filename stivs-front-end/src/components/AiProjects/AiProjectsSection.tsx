import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrainCircuit, CalendarClock, ChevronDown, Download } from 'lucide-react';
import { AI_PROJECTS, type AiProjectField, type AiProjectLang } from '../../data/aiProjects';
import './AiProjectsSection.css';

const DETAIL_FIELDS: AiProjectField[] = ['goal', 'tech', 'results', 'prospects', 'funding'];
const APPENDIX_URL = '/docs/ai-projects-appendix-1.docx';

const toLang = (language: string): AiProjectLang => {
  const code = language.slice(0, 2);
  return code === 'kk' || code === 'en' ? code : 'ru';
};

// Appendix 1: reference cards for the NCSTE AI projects, one card per project, details on demand.
const AiProjectsSection: React.FC = () => {
  const { i18n } = useTranslation();
  const content = AI_PROJECTS[toLang(i18n.language)];
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="ai-projects" aria-labelledby="ai-projects-heading">
      <header className="ai-projects-header">
        <div>
          <p className="ai-projects-kicker">{content.appendix}</p>
          <h2 id="ai-projects-heading">{content.heading}</h2>
        </div>
        <a className="ai-projects-download" href={APPENDIX_URL} download="приложение 1.docx">
          <Download size={16} aria-hidden="true" />
          {content.labels.download}
        </a>
      </header>

      <ol className="ai-projects-list">
        {content.projects.map((project, index) => {
          const isOpen = openIndex === index;
          const panelId = `ai-project-panel-${index}`;
          return (
            <li key={index} className={isOpen ? 'ai-project-card is-open' : 'ai-project-card'}>
              <button
                type="button"
                className="ai-project-summary"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? null : index)}
              >
                <span className="ai-project-number">{index + 1}</span>
                <span className="ai-project-main">
                  <span className="ai-project-title">
                    <BrainCircuit size={18} aria-hidden="true" />
                    {project.title}
                  </span>
                  <span className="ai-project-meta">
                    <span className="ai-project-period">
                      <CalendarClock size={14} aria-hidden="true" />
                      {project.period}
                    </span>
                    <span className="ai-project-org">{project.org}</span>
                  </span>
                </span>
                <span className="ai-project-toggle">
                  <span className="ai-project-toggle-text">{isOpen ? content.labels.collapse : content.labels.expand}</span>
                  <ChevronDown size={18} aria-hidden="true" />
                </span>
              </button>

              {isOpen && (
                <div id={panelId} className="ai-project-details">
                  <dl className="ai-project-people">
                    <div>
                      <dt>{content.labels.org}</dt>
                      <dd>{project.org}</dd>
                    </div>
                    <div>
                      <dt>{content.labels.leader}</dt>
                      <dd>{project.leader}</dd>
                    </div>
                  </dl>
                  <dl className="ai-project-fields">
                    {DETAIL_FIELDS.filter((field) => project[field].trim()).map((field) => (
                      <div key={field} className={`ai-project-field ai-project-field--${field}`}>
                        <dt>{content.labels[field]}</dt>
                        <dd>{project[field]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default AiProjectsSection;
