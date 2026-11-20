// Appendix 1 "Справочная информация по ИИ проектам АО «НЦГНТЭ»" (приложение 1.docx).
// Russian and Kazakh texts are taken from the document as is; English is a translation.
// Line breaks inside a field are list items in the source and are rendered as separate lines.

export type AiProjectLang = 'ru' | 'kk' | 'en';

export interface AiProject {
  title: string;
  org: string;
  leader: string;
  goal: string;
  period: string;
  funding: string;
  tech: string;
  results: string;
  prospects: string;
}

export type AiProjectField = Exclude<keyof AiProject, 'title'>;

// Stage per project (same order in every language), read from "Сроки реализации" / "Достигнутые результаты".
export type AiProjectStage = 'live' | 'pilot' | 'dev';
export const AI_PROJECT_STAGES: AiProjectStage[] = ['pilot', 'pilot', 'pilot', 'pilot', 'dev', 'live'];

interface AiProjectsContent {
  heading: string;
  appendix: string;
  labels: Record<AiProjectField, string> & { download: string; projects: string; stages: Record<AiProjectStage, string> };
  projects: AiProject[];
}

const KAZNU_FUNDING_RU =
  'Модуль разработан КазНУ на безвозмездной основе, дальнейшее внедрение и поддержка и финансовые вопросы на обсуждении с уполн. органом';
const KAZNU_FUNDING_KK =
  'Модуль ҚазҰУ-мен өтеусіз негізде әзірленді; оны одан әрі енгізу, сүйемелдеу және қаржыландыру мәселелері уәкілетті органмен талқылануда.';
const KAZNU_FUNDING_EN =
  'The module was developed by KazNU free of charge; further rollout, support and funding are under discussion with the authorized body.';

const LEADERS_RU = 'Мансурова М.Е. (КазНУ имени аль-Фараби),\nДжолдасов А.А. (АО «НЦГНТЭ»)';
const LEADERS_KK = 'Мансурова М.Е. (Әл-Фараби атындағы ҚазҰУ),\nДжолдасов А.А. («ҰМҒТСО» АҚ)';
const LEADERS_EN = 'M.E. Mansurova (Al-Farabi Kazakh National University),\nA.A. Dzholdasov (NCSTE JSC)';

export const AI_PROJECTS: Record<AiProjectLang, AiProjectsContent> = {
  ru: {
    heading: 'Справочная информация по ИИ проектам АО «НЦГНТЭ»',
    appendix: 'Приложение 1',
    labels: {
      org: 'Организация-исполнитель',
      leader: 'Руководитель',
      goal: 'Цель и основные задачи',
      period: 'Сроки реализации',
      funding: 'Источник и объём финансирования',
      tech: 'Используемые технологии и методы ИИ',
      results: 'Достигнутые результаты',
      prospects: 'Перспективы практического применения',
      download: 'Скачать приложение (DOCX)',
      projects: 'проектов',
      stages: { live: 'В эксплуатации', pilot: 'Апробация', dev: 'В разработке' },
    },
    projects: [
      {
        title: 'ИИ-агент «Цифровой помощник НЦГНТЭ»',
        org: 'КазНУ имени аль-Фараби, АО «НЦГНТЭ»',
        leader: LEADERS_RU,
        goal: 'Цель: качественная консультационная поддержка заявителей и пользователей АИС «НЦГНТЭ». Задачи: консультирование по условиям конкурсов, составу заявки и критериям допуска; пошаговое сопровождение заполнения форм в АИС',
        period: '2025 год – этап апробации',
        funding: KAZNU_FUNDING_RU,
        tech: 'Большие языковые модели; обработка естественного языка на казахском, русском и английском языках; поиск по нормативной базе со ссылками на утверждённые материалы',
        results: 'Модуль проходит апробацию',
        prospects: 'Снижение нагрузки на call-центр и консультационные службы; сокращение числа формально некорректных заявок; равный доступ к качественной консультации',
      },
      {
        title: 'ИИ-агент формальной проверки заявок',
        org: 'КазНУ имени аль-Фараби (при участии АО «НЦГНТЭ»)',
        leader: LEADERS_RU,
        goal: 'Цель: автоматизация комплексной формальной проверки заявок на соответствие требованиям конкурсной документации и законодательства. Задачи: проверка комплектности заявки, квалификации руководителя и исполнителей, соответствия приоритетному направлению и ограничений по количеству заявок; сверка данных с реестрами учёных, ГБД ФЛ/ЮЛ, базами Scopus и Web of Science; выявление признаков дублирования; формирование протокола с рекомендацией о допуске',
        period: '2026 год – этап апробации',
        funding: KAZNU_FUNDING_RU,
        tech: 'Интеллектуальный анализ документов (извлечение сведений из заявки); семантический поиск для выявления дублирования; сверка с внешними источниками данных через интеграционный шлюз',
        results: 'Модуль проходит апробацию: разработаны карточка заявки, заключение проверки, журнал действий и отчёты в форматах HTML, JSON, PDF',
        prospects: 'Кратное сокращение времени этапа допуска; исключение ошибок «человеческого фактора»; единообразное применение критериев допуска ко всем участникам; снижение числа проектов, отклоняемых по формальным признакам',
      },
      {
        title: 'ИИ-агент информационно-аналитической поддержки экспертов ГНТЭ',
        org: 'КазНУ имени аль-Фараби (при участии АО «НЦГНТЭ»)',
        leader: LEADERS_RU,
        goal: 'Цель: информационно-аналитическая поддержка экспертов при проведении ГНТЭ и формирование обоснованных экспертных заключений. Задачи: формирование аналитической карточки заявки; проверка научной новизны и пересечений по Web of Science, Scopus и КазИНЦ; анализ обоснованности бюджета и календарного плана; подготовка проектов формулировок экспертного заключения',
        period: '2026 год – этап апробации',
        funding: KAZNU_FUNDING_RU,
        tech: 'Большие языковые модели; интеллектуальный анализ документов; семантический поиск схожих проектов и публикаций; интеграция с наукометрическими базами',
        results: 'Модуль проходит апробацию',
        prospects: 'Повышение качества и глубины экспертных заключений; сокращение времени подготовки одного заключения; обеспечение сопоставимости оценок. Итоговая оценка и решение остаются за экспертом',
      },
      {
        title: 'ИИ-агент поддержки принятия решений членами Национальных научных советов (ННС)',
        org: 'КазНУ имени аль-Фараби (при участии АО «НЦГНТЭ»)',
        leader: LEADERS_RU,
        goal: 'Цель: поддержка принятия членами ННС решений о финансировании проектов. Задачи: формирование сводной карточки проекта; построение ранжированных списков по приоритетным направлениям; выявление расхождений между оценками рецензентов; подготовка проектов протоколов и ведомостей голосования с трассировкой до экспертных заключений',
        period: '2026 год – этап апробации',
        funding: KAZNU_FUNDING_RU,
        tech: 'Агрегирование и ранжирование данных; генерация проектов документов на основе больших языковых моделей; трассировка решений до исходных заключений',
        results: 'Модуль проходит апробацию',
        prospects: 'Повышение прозрачности и воспроизводимости решений ННС; сокращение времени подготовки материалов к заседаниям. Обсуждение, голосование и решение остаются за членами ННС',
      },
      {
        title: 'ИИ-агент приёма отчётов по научным, научно-техническим проектам и программам',
        org: 'КазНУ имени аль-Фараби (при участии АО «НЦГНТЭ»)',
        leader: LEADERS_RU,
        goal: 'Цель: автоматизация первичной формальной и аналитической проверки отчётов и их подготовки к государственной регистрации. Задачи: проверка структуры и оформления по ГОСТ РК 7.32-2017; сопоставление отчёта с заявкой, календарным планом, индикаторами результативности и сметой; проверка публикаций по наукометрическим базам; формирование карточки для государственной регистрации',
        period: 'В разработке, ввод – III квартал 2027 года',
        funding: KAZNU_FUNDING_RU,
        tech: 'Интеллектуальный анализ документов; интеграция с наукометрическими базами; выявление признаков некорректных заимствований и повторного использования материалов',
        results: 'Определены функциональные требования; разработка начнётся после завершения агентов формальной проверки и поддержки экспертов',
        prospects: 'Сокращение сроков приёма и регистрации отчётов; снижение рисков штрафов за несвоевременную подачу; формирование цифровой базы результатов для оценки эффективности бюджетных расходов на науку',
      },
      {
        title: 'Автоматизированный подбор экспертов с применением ИИ',
        org: 'АО «НЦГНТЭ»',
        leader: 'Серикулы А.',
        goal: 'Цель: автоматизировать поиск, подбор и назначение казахстанских и зарубежных экспертов для ГНТЭ в АИС «НЦГНТЭ» методом случайной выборки, для обеспечения объективности и независимости экспертизы и соблюдение сроков, установленных Правилами проведения ГНТЭ. Задачи:\nавтоматически исключать аффилированных лиц и лиц с конфликтом интересов;\nискать экспертов по поисковым критериям;\nформировать ранжированный список (30 экспертов на объект);\nназначать экспертов методом случайной выборки в пределах ранга.',
        period: 'С 2023 года по настоящее время',
        funding: 'Из собственных средств АО «НЦГНТЭ», дальнейшее увеличение мощностей и модернизация – в обсуждении у уполн. органа',
        tech: 'Обработка естественного языка: ИИ выделяет ключевые слова из наименования и аннотации объекта ГНТЭ.\nСопоставление этих ключевых слов с публикациями потенциальных экспертов в Scopus и/или Web of Science и с ключевыми словами в профиле эксперта (не менее 3 совпадений).\nМногокритериальное сопоставление профилей эксперта и объекта по уровням Классификатора и рубрикам МРНТИ с ранжированием кандидатов.\nАлгоритм случайной выборки, при котором у всех экспертов одного ранга равная вероятность быть отобранными.\nАвтоматическая проверка аффилированности по библиографическим данным и сведениям АИС.',
        results: '',
        prospects: 'Сокращение времени подбора экспертов и трудозатрат координаторов.\nИсключение субъективного влияния на назначение экспертов и снижение рисков конфликта интересов.\nБолее точное соответствие эксперта тематике объекта и соблюдение сроков ГНТЭ.',
      },
    ],
  },
  kk: {
    heading: '«ҰМҒТСО» АҚ ЖИ жобалары бойынша анықтамалық ақпарат',
    appendix: 'Қосымша 1',
    labels: {
      org: 'Орындаушы ұйым',
      leader: 'Жетекшісі',
      goal: 'Мақсаты мен негізгі міндеттері',
      period: 'Іске асыру мерзімдері',
      funding: 'Қаржыландыру көзі және көлемі',
      tech: 'Пайдаланылатын ЖИ технологиялары мен әдістері',
      results: 'Қол жеткізілген нәтижелер',
      prospects: 'Тәжірибеде қолдану перспективалары',
      download: 'Қосымшаны жүктеп алу (DOCX)',
      projects: 'жоба',
      stages: { live: 'Пайдалануда', pilot: 'Сынақтан өтуде', dev: 'Әзірленуде' },
    },
    projects: [
      {
        title: '«ҰМҒТСО цифрлық көмекшісі» ЖИ-агенті',
        org: 'Әл-Фараби атындағы ҚазҰУ, «ҰМҒТСО» АҚ',
        leader: LEADERS_KK,
        goal: 'Мақсаты: өтінім берушілер мен «ҰМҒТСО» ААЖ пайдаланушыларына тәулік бойы консультациялық қолдау көрсету. Міндеттері: конкурс шарттары, өтінім құрамы мен жіберу өлшемшарттары бойынша кеңес беру; ААЖ-да нысандарды толтыруды қадамдап сүйемелдеу; қаржыландыру түрі мен басым бағытты таңдауға көмектесу',
        period: '2025 жыл – сынақтан өту кезеңі',
        funding: KAZNU_FUNDING_KK,
        tech: 'Үлкен тілдік модельдер; қазақ, орыс және ағылшын тілдеріндегі табиғи тілді өңдеу; бекітілген материалдарға сілтеме бере отырып нормативтік база бойынша іздеу',
        results: 'Агент іске қосылған, пайдаланушыларға қызмет көрсетуде',
        prospects: 'Call-орталық пен консультациялық қызметтерге жүктемені азайту; формальды түрде қате өтінімдер санын қысқарту; сапалы кеңеске тең қолжетімділік',
      },
      {
        title: 'Өтінімдерді формальды тексеру ЖИ-агенті',
        org: 'Әл-Фараби атындағы ҚазҰУ, «ҰМҒТСО» АҚ',
        leader: LEADERS_KK,
        goal: 'Мақсаты: өтінімдердің конкурстық құжаттама мен заңнама талаптарына сәйкестігін кешенді формальды тексеруді автоматтандыру. Міндеттері: өтінімнің толықтығын, жетекші мен орындаушылардың біліктілігін, басым бағытқа сәйкестігін және өтінімдер санына қойылатын шектеулерді тексеру; деректерді ғалымдар тізілімдерімен, ЖТ/ЗТ МДҚ-мен, Scopus және Web of Science базаларымен салыстыру; қайталану белгілерін анықтау; жіберу туралы ұсынымы бар хаттама қалыптастыру',
        period: '2026 жыл – сынақтан өту кезеңі',
        funding: KAZNU_FUNDING_KK,
        tech: 'Құжаттарды зияткерлік талдау (өтінімнен мәліметтер алу); қайталануды анықтауға арналған семантикалық іздеу; интеграциялық шлюз арқылы сыртқы деректер көздерімен салыстыру',
        results: 'Модуль сынақтан өтуде: өтінім карточкасы, тексеру қорытындысы, әрекеттер журналы және HTML, JSON, PDF форматтарындағы есептер әзірленді',
        prospects: 'Жіберу кезеңінің уақытын еселеп қысқарту; «адами фактор» қателерін болдырмау; жіберу өлшемшарттарын барлық қатысушыларға бірыңғай қолдану; формальды белгілер бойынша қабылданбайтын жобалар санын азайту',
      },
      {
        title: 'МҒТС сарапшыларын ақпараттық-талдамалық қолдау ЖИ-агенті',
        org: 'Әл-Фараби атындағы ҚазҰУ, «ҰМҒТСО» АҚ',
        leader: LEADERS_KK,
        goal: 'Мақсаты: МҒТС жүргізу кезінде сарапшыларды ақпараттық-талдамалық қолдау және дәлелді сараптамалық қорытындылар қалыптастыру. Міндеттері: өтінімнің талдамалық карточкасын жасау; Web of Science, Scopus және КазИНЦ бойынша ғылыми жаңалық пен қиылысуларды тексеру; бюджет пен күнтізбелік жоспардың негізділігін талдау; сараптамалық қорытынды тұжырымдарының жобаларын дайындау',
        period: '2026 жыл – сынақтан өту кезеңі',
        funding: KAZNU_FUNDING_KK,
        tech: 'Үлкен тілдік модельдер; құжаттарды зияткерлік талдау; ұқсас жобалар мен жарияланымдарды семантикалық іздеу; наукометриялық базалармен интеграция',
        results: 'Модуль сынақтан өтуде',
        prospects: 'Сараптамалық қорытындылардың сапасы мен тереңдігін арттыру; бір қорытындыны дайындау уақытын қысқарту; бағалардың салыстырмалылығын қамтамасыз ету. Түпкілікті баға мен шешім сарапшыда қалады',
      },
      {
        title: 'Ұлттық ғылыми кеңестер (ҰҒК) мүшелерінің шешім қабылдауын қолдау ЖИ-агенті',
        org: 'Әл-Фараби атындағы ҚазҰУ, «ҰМҒТСО» АҚ',
        leader: LEADERS_KK,
        goal: 'Мақсаты: ҰҒК мүшелерінің жобаларды қаржыландыру туралы шешім қабылдауын қолдау. Міндеттері: жобаның жиынтық карточкасын қалыптастыру; басым бағыттар бойынша саралау тізімдерін жасау; рецензенттер бағалары арасындағы алшақтықтарды анықтау; сараптамалық қорытындыларға дейін бақыланатын хаттамалар мен дауыс беру ведомостарының жобаларын дайындау',
        period: '2026 жыл – сынақтан өту кезеңі',
        funding: KAZNU_FUNDING_KK,
        tech: 'Деректерді агрегаттау және саралау; үлкен тілдік модельдер негізінде құжат жобаларын генерациялау; шешімдерді бастапқы қорытындыларға дейін бақылау (трассировка)',
        results: 'Модуль сынақтан өтуде',
        prospects: 'ҰҒК шешімдерінің ашықтығы мен қайталанымдылығын арттыру; отырыстарға материалдар дайындау уақытын қысқарту. Талқылау, дауыс беру және шешім ҰҒК мүшелерінде қалады',
      },
      {
        title: 'Ғылыми, ғылыми-техникалық жобалар мен бағдарламалар бойынша есептерді қабылдау ЖИ-агенті',
        org: 'Әл-Фараби атындағы ҚазҰУ, «ҰМҒТСО» АҚ',
        leader: LEADERS_KK,
        goal: 'Мақсаты: есептерді бастапқы формальды және талдамалық тексеруді автоматтандыру және мемлекеттік тіркеуге дайындау. Міндеттері: құрылымы мен ресімделуін ҚР СТ 7.32-2017 бойынша тексеру; есепті өтініммен, күнтізбелік жоспармен, нәтижелілік индикаторларымен және сметамен салыстыру; жарияланымдарды наукометриялық базалар бойынша тексеру; мемлекеттік тіркеуге арналған карточка қалыптастыру',
        period: 'Әзірленуде, енгізу – 2027 жылдың III тоқсаны',
        funding: KAZNU_FUNDING_KK,
        tech: 'Құжаттарды зияткерлік талдау; наукометриялық базалармен интеграция; дұрыс емес кірме мен материалдарды қайта пайдалану белгілерін анықтау',
        results: 'Функционалдық талаптар айқындалды; әзірлеу формальды тексеру және сарапшыларды қолдау агенттері аяқталғаннан кейін басталады',
        prospects: 'Есептерді қабылдау және тіркеу мерзімдерін қысқарту; уақтылы ұсынбағаны үшін айыппұл тәуекелдерін азайту; ғылымға бюджет шығыстарының тиімділігін бағалау үшін нәтижелердің цифрлық базасын қалыптастыру',
      },
      {
        title: 'ЖИ көмегімен сарапшыларды автоматтандырылған іріктеу',
        org: '«ҰМҒТСО» АҚ',
        leader: 'Серікұлы А.',
        goal: 'Мақсаты: сараптаманың объективтілігі мен тәуелсіздігін және МҒТС жүргізу қағидаларында белгіленген мерзімдердің сақталуын қамтамасыз ету үшін МҒТС-ға қазақстандық және шетелдік сарапшыларды «ҰМҒТСО» ААЖ-да кездейсоқ іріктеу әдісімен іздеуді, іріктеуді және тағайындауды автоматтандыру. Міндеттері:\nмүдделер қақтығысы бар тұлғаларды автоматты түрде алып тастау;\nсарапшыларды іздеу өлшемшарттары бойынша іздеу;\nсаралау тізімін қалыптастыру (бір объектіге 30 сарапшы);\nсарапшыларды бір ранг шегінде кездейсоқ іріктеу әдісімен тағайындау.',
        period: '2023 жылдан бастап қазіргі уақытқа дейін',
        funding: '«ҰМҒТСО» АҚ-ның меншікті қаражаты есебінен; қуаттарды одан әрі арттыру және жаңғырту мәселелері уәкілетті органның қарауында',
        tech: 'Табиғи тілді өңдеу: ЖИ МҒТС объектісінің атауы мен аңдатпасынан кілт сөздерді бөліп алады.\nОсы кілт сөздерді әлеуетті сарапшылардың Scopus және/немесе Web of Science базаларындағы жарияланымдарымен және сарапшы профиліндегі кілт сөздермен салыстыру (кемінде 3 сәйкестік).\nСарапшы мен объект профильдерін Сыныптауыш деңгейлері мен МҒТАР айдарлары бойынша көпөлшемді салыстыру және үміткерлерді саралау.\nБір рангтағы барлық сарапшыларға тең ықтималдық беретін кездейсоқ іріктеу алгоритмі.\nБиблиографиялық деректер мен ААЖ мәліметтері бойынша аффилиирленгендікті автоматты тексеру.',
        results: '',
        prospects: 'Сарапшыларды іріктеу уақытын және үйлестірушілердің еңбек шығынын қысқарту.\nСарапшыларды тағайындауға субъективті ықпалды болдырмау және мүдделер қақтығысы тәуекелдерін азайту.\nСарапшының объект тақырыбына дәлірек сәйкес келуі және МҒТС мерзімдерінің сақталуы.',
      },
    ],
  },
  en: {
    heading: 'Reference information on NCSTE JSC AI projects',
    appendix: 'Appendix 1',
    labels: {
      org: 'Implementing organization',
      leader: 'Project lead',
      goal: 'Goal and main tasks',
      period: 'Timeline',
      funding: 'Funding source and amount',
      tech: 'AI technologies and methods used',
      results: 'Results achieved',
      prospects: 'Prospects for practical use',
      download: 'Download appendix (DOCX)',
      projects: 'projects',
      stages: { live: 'In operation', pilot: 'Pilot', dev: 'In development' },
    },
    projects: [
      {
        title: 'AI agent "NCSTE Digital Assistant"',
        org: 'Al-Farabi Kazakh National University, NCSTE JSC',
        leader: LEADERS_EN,
        goal: 'Goal: quality advisory support for applicants and users of the NCSTE information system. Tasks: advice on competition terms, application contents and admission criteria; step-by-step guidance on filling in forms in the system',
        period: '2025 – pilot stage',
        funding: KAZNU_FUNDING_EN,
        tech: 'Large language models; natural language processing in Kazakh, Russian and English; search across the regulatory framework with links to approved materials',
        results: 'The module is being piloted',
        prospects: 'Lower load on the call center and advisory services; fewer formally incorrect applications; equal access to quality advice',
      },
      {
        title: 'AI agent for formal screening of applications',
        org: 'Al-Farabi Kazakh National University (with NCSTE JSC)',
        leader: LEADERS_EN,
        goal: 'Goal: automate the comprehensive formal check of applications against competition documentation and legal requirements. Tasks: check completeness of the application, qualifications of the lead and team, fit with the priority area and limits on the number of applications; cross-check data with registers of scientists, the state databases of individuals and legal entities, Scopus and Web of Science; detect signs of duplication; produce a report with an admission recommendation',
        period: '2026 – pilot stage',
        funding: KAZNU_FUNDING_EN,
        tech: 'Intelligent document analysis (extracting data from the application); semantic search to detect duplication; cross-checking with external data sources via an integration gateway',
        results: 'The module is being piloted: the application card, screening conclusion, action log and reports in HTML, JSON and PDF have been developed',
        prospects: 'A several-fold reduction in admission stage time; elimination of human error; uniform admission criteria for all participants; fewer projects rejected on formal grounds',
      },
      {
        title: 'AI agent for information and analytical support of state scientific and technical expert review (SSTE) experts',
        org: 'Al-Farabi Kazakh National University (with NCSTE JSC)',
        leader: LEADERS_EN,
        goal: 'Goal: information and analytical support for experts during SSTE and well-founded expert conclusions. Tasks: build an analytical card of the application; check scientific novelty and overlaps in Web of Science, Scopus and KazCSI; analyze whether the budget and schedule are justified; draft wording for the expert conclusion',
        period: '2026 – pilot stage',
        funding: KAZNU_FUNDING_EN,
        tech: 'Large language models; intelligent document analysis; semantic search for similar projects and publications; integration with scientometric databases',
        results: 'The module is being piloted',
        prospects: 'Higher quality and depth of expert conclusions; less time to prepare each conclusion; comparable assessments. The final score and decision remain with the expert',
      },
      {
        title: 'AI agent supporting decision-making by members of the National Scientific Councils (NSC)',
        org: 'Al-Farabi Kazakh National University (with NCSTE JSC)',
        leader: LEADERS_EN,
        goal: 'Goal: support NSC members in deciding on project funding. Tasks: build a summary card of the project; build ranked lists by priority area; detect discrepancies between reviewers\' scores; draft minutes and voting sheets traceable to the expert conclusions',
        period: '2026 – pilot stage',
        funding: KAZNU_FUNDING_EN,
        tech: 'Data aggregation and ranking; drafting documents with large language models; tracing decisions back to the original conclusions',
        results: 'The module is being piloted',
        prospects: 'More transparent and reproducible NSC decisions; less time to prepare meeting materials. Discussion, voting and the decision remain with NSC members',
      },
      {
        title: 'AI agent for accepting reports on scientific and scientific-technical projects and programs',
        org: 'Al-Farabi Kazakh National University (with NCSTE JSC)',
        leader: LEADERS_EN,
        goal: 'Goal: automate the initial formal and analytical check of reports and their preparation for state registration. Tasks: check structure and formatting against ST RK 7.32-2017; compare the report with the application, schedule, performance indicators and budget; check publications in scientometric databases; prepare the card for state registration',
        period: 'In development, launch – Q3 2027',
        funding: KAZNU_FUNDING_EN,
        tech: 'Intelligent document analysis; integration with scientometric databases; detection of improper borrowing and reuse of materials',
        results: 'Functional requirements are defined; development starts once the formal screening and expert support agents are complete',
        prospects: 'Shorter report acceptance and registration times; lower risk of fines for late submission; a digital database of results for assessing the efficiency of public spending on science',
      },
      {
        title: 'AI-assisted automated selection of experts',
        org: 'NCSTE JSC',
        leader: 'A. Serikuly',
        goal: 'Goal: automate the search, selection and assignment of Kazakhstani and foreign experts for SSTE in the NCSTE information system by random sampling, to ensure objective and independent review and meet the deadlines set by the SSTE Rules. Tasks:\nautomatically exclude affiliated persons and persons with a conflict of interest;\nsearch for experts by search criteria;\nbuild a ranked list (30 experts per object);\nassign experts by random sampling within a rank.',
        period: 'Since 2023 – ongoing',
        funding: 'Funded by NCSTE JSC\'s own resources; further capacity expansion and modernization are under discussion with the authorized body',
        tech: 'Natural language processing: AI extracts keywords from the title and abstract of the SSTE object.\nMatching these keywords with potential experts\' publications in Scopus and/or Web of Science and with keywords in the expert\'s profile (at least 3 matches).\nMulti-criteria matching of expert and object profiles by Classifier levels and IRSTI headings, with ranking of candidates.\nA random sampling algorithm that gives all experts of the same rank an equal chance of being selected.\nAutomatic affiliation check using bibliographic data and information system records.',
        results: '',
        prospects: 'Less time and coordinator effort spent on selecting experts.\nNo subjective influence on expert assignment and lower conflict-of-interest risk.\nA closer match between the expert and the object\'s subject, and SSTE deadlines met.',
      },
    ],
  },
};
