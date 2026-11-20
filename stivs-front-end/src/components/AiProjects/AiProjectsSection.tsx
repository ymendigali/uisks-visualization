import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Building2, CalendarClock, Cpu, Download, Rocket, Sparkles, Target, UserRound, Wallet } from 'lucide-react';
import {
  AI_PROJECT_STAGES,
  AI_PROJECTS,
  type AiProjectField,
  type AiProjectLang,
  type AiProjectStage,
} from '../../data/aiProjects';
import './AiProjectsSection.css';

const APPENDIX_URL = '/docs/ai-projects-appendix-1.docx';

// The four fields shown as tiles under the goal, each with its own icon and accent.
const TILE_FIELDS: Array<{ field: AiProjectField; Icon: typeof Cpu }> = [
  { field: 'tech', Icon: Cpu },
  { field: 'results', Icon: BadgeCheck },
  { field: 'prospects', Icon: Rocket },
  { field: 'funding', Icon: Wallet },
];

const STAGE_ORDER: AiProjectStage[] = ['live', 'pilot', 'dev'];

const toLang = (language: string): AiProjectLang => {
  const code = language.slice(0, 2);
  return code === 'kk' || code === 'en' ? code : 'ru';
};

const pad = (value: number) => String(value).padStart(2, '0');

// "Цель: … Задачи: …" -> bold labels, with the tasks starting on a new line.
const GOAL_LABELS = /(Цель:|Задачи:|Мақсаты:|Міндеттері:|Goal:|Tasks:)/;
const renderGoal = (text: string) =>
  text.split(GOAL_LABELS).map((part, index) => {
    if (!GOAL_LABELS.test(part)) return <React.Fragment key={index}>{part.replace(/^[ \t]+/, ' ').trimEnd()}</React.Fragment>;
    return (
      <React.Fragment key={index}>
        {index > 1 && '\n'}
        <strong>{part}</strong>
      </React.Fragment>
    );
  });

// Appendix 1: the NCSTE AI projects as a list on the left and the selected project's card on the right.
const AiProjectsSection: React.FC = () => {
  const { i18n } = useTranslation();
  const content = AI_PROJECTS[toLang(i18n.language)];
  const { labels, projects } = content;
  const [active, setActive] = useState(0);
  const project = projects[active];
  const stage = AI_PROJECT_STAGES[active];

  const stageCounts = STAGE_ORDER.map((key) => ({
    key,
    count: AI_PROJECT_STAGES.filter((item) => item === key).length,
  })).filter((item) => item.count > 0);

  return (
    <section className="aip" aria-labelledby="aip-heading">
      <header className="aip-hero">
        <div className="aip-hero-text">
          <p className="aip-kicker">
            <Sparkles size={14} aria-hidden="true" />
            {content.appendix}
          </p>
          <h2 id="aip-heading">{content.heading}</h2>
          <ul className="aip-stats">
            <li className="aip-stat aip-stat--total">
              <strong>{projects.length}</strong> {labels.projects}
            </li>
            {stageCounts.map((item) => (
              <li key={item.key} className={`aip-stat aip-stat--${item.key}`}>
                <span className="aip-dot" aria-hidden="true" />
                <strong>{item.count}</strong> {labels.stages[item.key]}
              </li>
            ))}
          </ul>
        </div>
        <a className="aip-download" href={APPENDIX_URL} download="приложение 1.docx">
          <Download size={16} aria-hidden="true" />
          {labels.download}
        </a>
      </header>

      <div className="aip-body">
        <div className="aip-nav" role="tablist" aria-label={content.heading} aria-orientation="vertical">
          {projects.map((item, index) => {
            const isActive = index === active;
            const itemStage = AI_PROJECT_STAGES[index];
            return (
              <button
                key={index}
                type="button"
                role="tab"
                id={`aip-tab-${index}`}
                aria-selected={isActive}
                aria-controls="aip-panel"
                tabIndex={isActive ? 0 : -1}
                className={isActive ? 'aip-tab is-active' : 'aip-tab'}
                onClick={() => setActive(index)}
                onKeyDown={(event) => {
                  const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
                  if (!step) return;
                  event.preventDefault();
                  const next = (index + step + projects.length) % projects.length;
                  setActive(next);
                  document.getElementById(`aip-tab-${next}`)?.focus();
                }}
              >
                <span className="aip-tab-number">{pad(index + 1)}</span>
                <span className="aip-tab-text">
                  <span className="aip-tab-title">{item.title}</span>
                  <span className={`aip-stage aip-stage--${itemStage}`}>
                    <span className="aip-dot" aria-hidden="true" />
                    {labels.stages[itemStage]}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <article
          key={`${i18n.language}-${active}`}
          id="aip-panel"
          role="tabpanel"
          aria-labelledby={`aip-tab-${active}`}
          className="aip-panel"
        >
          <div className="aip-panel-top">
            <span className={`aip-stage aip-stage--${stage} aip-stage--lg`}>
              <span className="aip-dot" aria-hidden="true" />
              {labels.stages[stage]}
            </span>
            <span className="aip-counter">
              {pad(active + 1)} / {pad(projects.length)}
            </span>
          </div>
          <h3 className="aip-panel-title">{project.title}</h3>

          <dl className="aip-facts">
            <div className="aip-fact">
              <CalendarClock size={18} aria-hidden="true" />
              <div>
                <dt>{labels.period}</dt>
                <dd>{project.period}</dd>
              </div>
            </div>
            <div className="aip-fact">
              <Building2 size={18} aria-hidden="true" />
              <div>
                <dt>{labels.org}</dt>
                <dd>{project.org}</dd>
              </div>
            </div>
            <div className="aip-fact">
              <UserRound size={18} aria-hidden="true" />
              <div>
                <dt>{labels.leader}</dt>
                <dd>{project.leader}</dd>
              </div>
            </div>
          </dl>

          <section className="aip-goal">
            <h4>
              <Target size={18} aria-hidden="true" />
              {labels.goal}
            </h4>
            <p>{renderGoal(project.goal)}</p>
          </section>

          <div className="aip-tiles">
            {TILE_FIELDS.filter(({ field }) => project[field].trim()).map(({ field, Icon }) => (
              <section key={field} className={`aip-tile aip-tile--${field}`}>
                <h4>
                  <span className="aip-tile-icon">
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  {labels[field]}
                </h4>
                <p>{project[field]}</p>
              </section>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
};

export default AiProjectsSection;
