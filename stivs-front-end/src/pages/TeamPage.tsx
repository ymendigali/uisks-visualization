import React from 'react';
import { useTranslation } from 'react-i18next';
import { Layers, ShieldCheck, Sparkles, Mail } from 'lucide-react';
import './TeamPage.css';

type Lang = 'ru' | 'kk' | 'en';

type TeamMember = {
  name: string;
  role: Record<Lang, string>;
  focus: Record<Lang, string>;
  tags: string[];
};

const team: TeamMember[] = [
  {
    name: 'Джолдасов Айдос Абдисалимович',
    role: {
      ru: 'Инициатор и функциональный куратор информационной системы',
      kk: 'Ақпараттық жүйенің бастамашысы және функционалдық кураторы',
      en: 'Initiator and functional curator of the information system',
    },
    focus: {
      ru: 'Автор идеи и концепции системы. Формирует требования, ставит задачи разработчикам и координирует развитие функционала.',
      kk: 'Жүйе идеясы мен тұжырымдамасының авторы. Талаптарды қалыптастырады, әзірлеушілерге міндет қояды және функционалдың дамуын үйлестіреді.',
      en: 'Author of the system idea and concept. Shapes requirements, sets tasks for developers and coordinates the evolution of the functionality.',
    },
    tags: ['Concept', 'Requirements', 'Development'],
  },
  {
    name: 'Джиесова Асем Сапаргалиевна',
    role: {
      ru: 'Руководитель проекта и системный аналитик',
      kk: 'Жоба жетекшісі және жүйелік талдаушы',
      en: 'Project manager and systems analyst',
    },
    focus: {
      ru: 'Организует и координирует разработку системы визуализации, анализирует бизнес-процессы.',
      kk: 'Визуализация жүйесін әзірлеуді ұйымдастырады және үйлестіреді, бизнес-процестерді талдайды.',
      en: 'Organizes and coordinates development of the visualization system and analyzes business processes.',
    },
    tags: ['Project Management', 'System Analysis', 'Requirements'],
  },
  {
    name: 'Серікұлы Абылайхан',
    role: { ru: 'Главный разработчик', kk: 'Бас әзірлеуші', en: 'Lead developer' },
    focus: {
      ru: 'Руководит технической разработкой системы визуализации и обеспечивает реализацию ключевых функциональных возможностей системы.',
      kk: 'Визуализация жүйесін техникалық әзірлеуге басшылық етеді және жүйенің негізгі функционалдық мүмкіндіктерінің іске асырылуын қамтамасыз етеді.',
      en: 'Leads the technical development of the visualization system and delivers its key functional capabilities.',
    },
    tags: ['Tech Lead', 'System Architecture', 'Development'],
  },
  {
    name: 'Мендигали Ерсұлтан Ерланұлы',
    role: { ru: 'Ведущий Full-Stack разработчик', kk: 'Жетекші Full-Stack әзірлеуші', en: 'Senior full-stack developer' },
    focus: {
      ru: 'Осуществляет комплексную разработку системы визуализации и реализует функциональные разделы.',
      kk: 'Визуализация жүйесін кешенді әзірлеуді жүзеге асырады және функционалдық бөлімдерді іске асырады.',
      en: 'Carries out end-to-end development of the visualization system and builds its functional sections.',
    },
    tags: ['Full-Stack Development', 'System Architecture', 'Integration'],
  },
  {
    name: 'Джумагалиева Асылзада Нурлановна',
    role: { ru: 'Бизнес-аналитик', kk: 'Бизнес-талдаушы', en: 'Business analyst' },
    focus: {
      ru: 'Определяет направления развития продукта и формирует бизнес-требования, тестирует функциональность.',
      kk: 'Өнімнің даму бағыттарын айқындайды, бизнес-талаптарды қалыптастырады және функционалды тестілейді.',
      en: 'Defines product development directions, shapes business requirements and tests the functionality.',
    },
    tags: ['Product Management', 'Business Analysis', 'Product Development'],
  },
];

const TEAM_SECTION: Record<Lang, { title: string; desc: string }> = {
  ru: { title: 'Команда проекта', desc: 'Люди, которые придумали, развивают и поддерживают систему.' },
  kk: { title: 'Жоба командасы', desc: 'Жүйені ойлап тапқан, дамытып және қолдап отырған адамдар.' },
  en: { title: 'Project team', desc: 'The people who conceived, develop and support the system.' },
};

const toLang = (language: string): Lang => {
  const code = language.slice(0, 2);
  return code === 'kk' || code === 'en' ? code : 'ru';
};

// "Джолдасов Айдос Абдисалимович" -> "ДА".
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

const TeamPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = toLang(i18n.language);

  const stats = [
    { value: '18', label: t('team_stats_deployments') },
    { value: '42', label: t('team_stats_coverage') },
    { value: '12', label: t('team_stats_partners') },
  ];

  return (
    <div className="team-page">
      <section className="team-hero">
        <p className="team-kicker">{t('team_kicker')}</p>
        <h1>{t('team_page_title')}</h1>
        <p className="team-subtitle">{t('team_page_subtitle')}</p>
        <div className="team-stats">
          {stats.map((stat) => (
            <div className="team-stat" key={stat.label}>
              <span className="team-stat-value">{stat.value}</span>
              <span className="team-stat-label">{stat.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="team-section">
        <div className="team-section-header">
          <h2>{TEAM_SECTION[lang].title}</h2>
          <p>{TEAM_SECTION[lang].desc}</p>
        </div>
        <div className="team-grid team-grid--people">
          {team.map((member) => (
            <article className="team-card" key={member.name}>
              <div className="team-card-top">
                <span className="team-avatar" aria-hidden="true">
                  {initials(member.name)}
                </span>
                <div className="team-card-header">
                  <h3>{member.name}</h3>
                  <span>{member.role[lang]}</span>
                </div>
              </div>
              <p className="team-card-focus">{member.focus[lang]}</p>
              <div className="team-card-stack">
                {member.tags.map((tag) => (
                  <span key={`${member.name}-${tag}`}>{tag}</span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="team-values">
        <div className="team-values-header">
          <h2>{t('team_values_title')}</h2>
        </div>
        <div className="team-values-grid">
          <article className="team-value-card">
            <Sparkles size={28} />
            <h3>{t('team_values_delivery')}</h3>
            <p>{t('team_values_delivery_desc')}</p>
          </article>
          <article className="team-value-card">
            <ShieldCheck size={28} />
            <h3>{t('team_values_support')}</h3>
            <p>{t('team_values_support_desc')}</p>
          </article>
          <article className="team-value-card">
            <Layers size={28} />
            <h3>{t('team_values_research')}</h3>
            <p>{t('team_values_research_desc')}</p>
          </article>
        </div>
      </section>

      <section className="team-contact">
        <div>
          <h3>{t('team_contact_cta')}</h3>
          <p>{t('team_contact_note')}</p>
        </div>
        <a
          className="team-contact-button"
          href="mailto:science@minedu.kz"
          aria-label={`${t('team_contact_button')} science@minedu.kz`}
        >
          <Mail size={18} aria-hidden="true" />
          <span>{t('team_contact_button')}</span>
        </a>
      </section>
    </div>
  );
};

export default TeamPage;
