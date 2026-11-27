import React from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Database, Map, Settings, Users } from 'lucide-react';
import './TeamPage.css';

type Lang = 'ru' | 'kk' | 'en';
type Text = Record<Lang, string>;

type TeamMember = {
  name: string;
  role: Text;
  focus: Text;
  tags: string[];
};

// Texts from «Роли сотрудников в Проекте_25112026.docx»; KK and EN are translations.
const ROLE_FULLSTACK: Text = { ru: 'Ведущий Full-Stack разработчик', kk: 'Жетекші Full-Stack әзірлеуші', en: 'Senior full-stack developer' };
const FOCUS_FULLSTACK: Text = {
  ru: 'Осуществляет комплексную разработку системы визуализации и реализует функциональные разделы.',
  kk: 'Визуализация жүйесін кешенді әзірлеуді жүзеге асырады және функционалдық бөлімдерді іске асырады.',
  en: 'Carries out end-to-end development of the visualization system and builds its functional sections.',
};
const ROLE_ANALYST: Text = { ru: 'Бизнес-аналитик', kk: 'Бизнес-талдаушы', en: 'Business analyst' };
const FOCUS_ANALYST: Text = {
  ru: 'Определяет направления развития продукта и формирует бизнес-требования, тестирует функциональность.',
  kk: 'Өнімнің даму бағыттарын айқындайды, бизнес-талаптарды қалыптастырады және функционалды тестілейді.',
  en: 'Defines product development directions, shapes business requirements and tests the functionality.',
};
const TAGS_FULLSTACK = ['Full-Stack Development', 'System Architecture', 'Integration'];
const TAGS_ANALYST = ['Product Management', 'Business Analysis', 'Product Development'];

const coreTeam: TeamMember[] = [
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
    role: ROLE_FULLSTACK,
    focus: FOCUS_FULLSTACK,
    tags: TAGS_FULLSTACK,
  },
];

// Shown as one wide card under the four above, as in the mockup.
const analystsCard: TeamMember = {
  name: 'Джумагалиева Асылзада Нурлановна, Кулбулова Юлия',
  role: ROLE_ANALYST,
  focus: FOCUS_ANALYST,
  tags: TAGS_ANALYST,
};

const procurementTeam: TeamMember[] = [
  { name: 'Оразбек Рустем Муратұлы', role: ROLE_FULLSTACK, focus: FOCUS_FULLSTACK, tags: TAGS_FULLSTACK },
  { name: 'Оракбаева Гулдана', role: ROLE_ANALYST, focus: FOCUS_ANALYST, tags: TAGS_ANALYST },
];

const TEXT = {
  kicker: { ru: 'Наша команда', kk: 'Біздің команда', en: 'Our team' },
  title: { ru: 'Команда ЕИСНК', kk: 'БИАЖ командасы', en: 'UISKS Team' },
  intro: {
    ru: 'Профессионалы, которые создают и развивают единую информационную систему сферы науки Казахстана. Мы объединяем экспертизу, технологии и знания для поддержки научной деятельности.',
    kk: 'Қазақстанның ғылым саласының бірыңғай ақпараттық жүйесін құрып, дамытып отырған мамандар. Ғылыми қызметті қолдау үшін сараптаманы, технологиялар мен білімді біріктіреміз.',
    en: "Professionals who build and develop the unified information system of Kazakhstan's science sector. We bring together expertise, technology and knowledge to support research.",
  },
  coreTitle: {
    ru: 'Управление, разработка и развитие информационной системы',
    kk: 'Ақпараттық жүйені басқару, әзірлеу және дамыту',
    en: 'Management, development and evolution of the information system',
  },
  coreDesc: {
    ru: 'Стратегическое управление проектом, системный анализ и техническая реализация информационной системы.',
    kk: 'Жобаны стратегиялық басқару, жүйелік талдау және ақпараттық жүйені техникалық іске асыру.',
    en: 'Strategic project management, systems analysis and technical implementation of the information system.',
  },
  procurementTitle: { ru: 'Карта Закупки ТРУ', kk: 'ТЖҚ сатып алу картасы', en: 'Procurement Map' },
  procurementDesc: {
    ru: 'Функциональный раздел для анализа закупок товаров, работ и услуг (ТРУ) в сфере науки. Обеспечивает визуализацию закупок, анализ поставщиков и заказчиков.',
    kk: 'Ғылым саласындағы тауарлар, жұмыстар және қызметтер (ТЖҚ) сатып алуын талдауға арналған функционалдық бөлім. Сатып алуларды визуализациялауды, жеткізушілер мен тапсырыс берушілерді талдауды қамтамасыз етеді.',
    en: 'A functional section for analysing procurement of goods, works and services in science. It visualises procurement and analyses suppliers and customers.',
  },
  procurementTeam: { ru: 'Команда разработки раздела', kk: 'Бөлімді әзірлеу командасы', en: 'Section development team' },
  howTitle: { ru: 'Как мы работаем', kk: 'Қалай жұмыс істейміз', en: 'How we work' },
  howDesc: {
    ru: 'Объединяем экспертизу, научные данные и современные технологии для создания удобной и полезной информационной системы.',
    kk: 'Ыңғайлы әрі пайдалы ақпараттық жүйе құру үшін сараптаманы, ғылыми деректерді және заманауи технологияларды біріктіреміз.',
    en: 'We combine expertise, research data and modern technology to build a convenient and useful information system.',
  },
} satisfies Record<string, Text>;

const HOW_WE_WORK: Array<{ Icon: typeof Database; title: Text; text: Text }> = [
  {
    Icon: Database,
    title: { ru: 'Научные данные', kk: 'Ғылыми деректер', en: 'Research data' },
    text: {
      ru: 'Работаем с актуальными данными из надёжных источников и обеспечиваем их качество.',
      kk: 'Сенімді дереккөздерден алынған өзекті деректермен жұмыс істейміз және олардың сапасын қамтамасыз етеміз.',
      en: 'We work with up-to-date data from reliable sources and ensure its quality.',
    },
  },
  {
    Icon: Settings,
    title: { ru: 'Разработка и интеграция', kk: 'Әзірлеу және интеграция', en: 'Development and integration' },
    text: {
      ru: 'Создаём функциональные решения и интегрируем данные из различных систем.',
      kk: 'Функционалдық шешімдер жасаймыз және әртүрлі жүйелердің деректерін біріктіреміз.',
      en: 'We build functional solutions and integrate data from different systems.',
    },
  },
  {
    Icon: BarChart3,
    title: { ru: 'Аналитика и визуализация', kk: 'Талдау және визуализация', en: 'Analytics and visualization' },
    text: {
      ru: 'Преобразуем данные в понятные показатели и инструменты для принятия решений.',
      kk: 'Деректерді түсінікті көрсеткіштерге және шешім қабылдау құралдарына айналдырамыз.',
      en: 'We turn data into clear indicators and decision-making tools.',
    },
  },
  {
    Icon: Users,
    title: { ru: 'Развитие системы', kk: 'Жүйені дамыту', en: 'System evolution' },
    text: {
      ru: 'Постоянно совершенствуем функциональность с учётом потребностей пользователей.',
      kk: 'Пайдаланушылардың қажеттіліктерін ескере отырып, функционалды үнемі жетілдіреміз.',
      en: 'We keep improving the functionality based on what users need.',
    },
  },
];

const toLang = (language: string): Lang => {
  const code = language.slice(0, 2);
  return code === 'kk' || code === 'en' ? code : 'ru';
};

const Tags: React.FC<{ tags: string[] }> = ({ tags }) => (
  <div className="team-card-stack">
    {tags.map((tag) => (
      <span key={tag}>{tag}</span>
    ))}
  </div>
);

const TeamPage: React.FC = () => {
  const { i18n } = useTranslation();
  const lang = toLang(i18n.language);

  return (
    <div className="team-page">
      <section className="team-hero">
        <p className="team-kicker">{TEXT.kicker[lang]}</p>
        <h1>{TEXT.title[lang]}</h1>
        <p className="team-subtitle">{TEXT.intro[lang]}</p>
      </section>

      <section className="team-section">
        <div className="team-section-header team-section-header--bar">
          <h2>{TEXT.coreTitle[lang]}</h2>
          <p>{TEXT.coreDesc[lang]}</p>
        </div>
        <div className="team-grid team-grid--core">
          {coreTeam.map((member) => (
            <article className="team-card" key={member.name}>
              <div className="team-card-header">
                <h3>{member.name}</h3>
                <span className="team-card-role">{member.role[lang]}</span>
              </div>
              <p className="team-card-focus">{member.focus[lang]}</p>
              <Tags tags={member.tags} />
            </article>
          ))}
          <article className="team-card team-card--wide">
            <div className="team-card-header">
              <h3>{analystsCard.name}</h3>
              <span className="team-card-role">{analystsCard.role[lang]}</span>
              <p className="team-card-focus">{analystsCard.focus[lang]}</p>
            </div>
            <Tags tags={analystsCard.tags} />
          </article>
        </div>
      </section>

      <section className="team-section team-procurement">
        <div className="team-procurement-about">
          <h2>
            <Map size={24} aria-hidden="true" />
            {TEXT.procurementTitle[lang]}
          </h2>
          <p>{TEXT.procurementDesc[lang]}</p>
        </div>
        <div className="team-procurement-team">
          <span className="team-procurement-badge">{TEXT.procurementTeam[lang]}</span>
          {procurementTeam.map((member) => (
            <article className="team-row" key={member.name}>
              <div className="team-row-who">
                <h3>{member.name}</h3>
                <span>{member.role[lang]}</span>
              </div>
              <div className="team-row-what">
                <p>{member.focus[lang]}</p>
                <Tags tags={member.tags} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="team-section">
        <div className="team-section-header team-section-header--bar">
          <h2>{TEXT.howTitle[lang]}</h2>
          <p>{TEXT.howDesc[lang]}</p>
        </div>
        <div className="team-how-grid">
          {HOW_WE_WORK.map(({ Icon, title, text }) => (
            <article className="team-how-card" key={title.ru}>
              <span className="team-how-icon">
                <Icon size={26} aria-hidden="true" />
              </span>
              <div>
                <h3>{title[lang]}</h3>
                <p>{text[lang]}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};

export default TeamPage;
