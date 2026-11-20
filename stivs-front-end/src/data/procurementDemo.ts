// DEMO DATA for the "Карта Закупок ТРУ" page.
// The procurement module (ТЗ «Закупки ТРУ» v1.4) has no data source yet, so the page runs on
// generated records. Replace PROCUREMENT_RECORDS with data from the backend once it exists;
// the page only relies on the ProcurementRecord shape below.

export interface ProcurementRecord {
  id: number;
  year: number;
  regionId: string;
  financingForm: string;
  priority: string;
  contest: string;
  applicant: string; // organization that runs the project and buys (заказчик закупки по ТЗ)
  customer: string; // ministry / state body that funds the project
  projectStatus: string;
  contestStatus: string;
  supplier: string;
  equipmentUnits: number;
  amount: number; // ₸, with VAT
}

export const PROCUREMENT_IS_DEMO = true;

export const PROCUREMENT_YEAR_RANGE = { min: 2026, max: 2028 };

const REGION_WEIGHTS: Array<[string, number]> = [
  ['astana', 16],
  ['almaty-city', 14],
  ['mangystau', 6],
  ['atyrau', 6],
  ['turkistan', 5],
  ['aktobe', 5],
  ['kyzylorda', 4],
  ['almaty', 4],
  ['karaganda', 5],
  ['zhambyl', 3.5],
  ['akmola', 3.5],
  ['kostanay', 3],
  ['east-kazakhstan', 3],
  ['west-kazakhstan', 2.5],
  ['north-kazakhstan', 1.5],
  ['pavlodar', 2.5],
  ['shymkent', 1.5],
  ['jetisu', 1],
  ['abai', 1],
  ['ulytau', 0.5],
];

const FINANCING_FORMS = ['Грантовое финансирование', 'Программно-целевое финансирование', 'Базовое финансирование'];

const PRIORITIES = [
  'Энергетика и машиностроение',
  'Рациональное использование водных ресурсов, животного и растительного мира, экология',
  'Геология, добыча и переработка минерального и углеводородного сырья, новые материалы, технологии, безопасные изделия и конструкции',
  'Информационные, коммуникационные и космические технологии',
  'Научные исследования в области естественных наук',
  'Наука о жизни и здоровье',
  'Устойчивое развитие агропромышленного комплекса и безопасность сельскохозяйственной продукции',
  'Национальная безопасность и оборона',
];

const CONTESTS = [
  'Грантовое финансирование молодых учёных на 2026–2028 годы',
  'Грантовое финансирование по научным и (или) научно-техническим проектам на 2026–2028 годы',
  'Программно-целевое финансирование на 2026–2028 годы',
  'Коммерциализация результатов научной и (или) научно-технической деятельности',
];

const APPLICANTS = [
  'НАО «Казахский национальный университет имени аль-Фараби»',
  'НАО «Евразийский национальный университет имени Л.Н. Гумилёва»',
  'НАО «Satbayev University»',
  'АО «Назарбаев Университет»',
  'НАО «Казахский агротехнический исследовательский университет имени С. Сейфуллина»',
  'РГП на ПХВ «Институт ядерной физики»',
  'ТОО «Институт механики и машиноведения имени академика У.А. Джолдасбекова»',
  'НАО «Карагандинский университет имени академика Е.А. Букетова»',
  'НАО «Атырауский университет нефти и газа имени С. Утебаева»',
  'НАО «Каспийский университет технологий и инжиниринга имени Ш. Есенова»',
  'НАО «Южно-Казахстанский университет имени М. Ауэзова»',
  'НАО «Кызылординский университет имени Коркыт Ата»',
];

const CUSTOMERS = [
  'Министерство науки и высшего образования РК',
  'Министерство сельского хозяйства РК',
  'Министерство здравоохранения РК',
  'Министерство энергетики РК',
  'Министерство промышленности и строительства РК',
  'Министерство экологии и природных ресурсов РК',
  'Министерство цифрового развития, инноваций и аэрокосмической промышленности РК',
];

const PROJECT_STATUSES = ['Реализуется', 'Завершён', 'Приостановлен'];

const CONTEST_STATUSES = ['Приём предложений', 'Приём завершён', 'Завершена', 'Несостоявшаяся', 'Отменена'];

const SUPPLIERS = Array.from({ length: 140 }, (_, index) => `Поставщик №${index + 1}`);

// Small seeded PRNG (mulberry32) so the demo numbers stay the same on every load.
const createRandom = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const buildRecords = (count: number): ProcurementRecord[] => {
  const random = createRandom(20260601);
  const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
  const totalWeight = REGION_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
  const pickRegion = () => {
    let roll = random() * totalWeight;
    for (const [regionId, weight] of REGION_WEIGHTS) {
      roll -= weight;
      if (roll <= 0) return regionId;
    }
    return REGION_WEIGHTS[0][0];
  };

  return Array.from({ length: count }, (_, index) => {
    const year = PROCUREMENT_YEAR_RANGE.min + Math.floor(random() * (PROCUREMENT_YEAR_RANGE.max - PROCUREMENT_YEAR_RANGE.min + 1));
    const equipmentUnits = 1 + Math.floor(random() ** 2 * 12);
    // Lots between ~1 and ~400 million ₸, skewed towards smaller purchases.
    const amount = Math.round((1 + random() ** 3 * 399) * 1_000_000);
    return {
      id: index + 1,
      year,
      regionId: pickRegion(),
      financingForm: pick(FINANCING_FORMS),
      priority: pick(PRIORITIES),
      contest: pick(CONTESTS),
      applicant: pick(APPLICANTS),
      customer: pick(CUSTOMERS),
      projectStatus: random() < 0.75 ? PROJECT_STATUSES[0] : pick(PROJECT_STATUSES),
      contestStatus: pick(CONTEST_STATUSES),
      supplier: pick(SUPPLIERS),
      equipmentUnits,
      amount,
    };
  });
};

export const PROCUREMENT_RECORDS: ProcurementRecord[] = buildRecords(4200);
