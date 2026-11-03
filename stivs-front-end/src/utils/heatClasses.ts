// Shared colouring of the region heat maps (Главная, Результативность).
export const HEAT_MAP_RAMP = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e3a8a'];

export interface HeatStep {
  color: string;
  from: number;
  to: number;
}

export interface HeatClasses {
  classOf: (value: number) => number;
  steps: HeatStep[];
}

// Quantile classes: values are very skewed (Almaty and Astana ≫ the rest), a linear scale
// would paint almost every region the same.
export const buildHeatClasses = (regionValues: Iterable<number>): HeatClasses | null => {
  const values = [...regionValues].filter((value) => value > 0).sort((a, b) => a - b);
  if (values.length === 0) {
    return null;
  }
  const breaks = [1, 2, 3, 4].map((k) => values[Math.floor((k * values.length) / HEAT_MAP_RAMP.length)]);
  const classOf = (value: number) => breaks.filter((limit) => value >= limit).length;
  // Legend steps: only the classes some region falls into, with their actual min–max
  // (with few regions several classes are empty or collapse into one value).
  const steps = HEAT_MAP_RAMP.map((color, index) => {
    const inClass = values.filter((value) => classOf(value) === index);
    return inClass.length ? { color, from: inClass[0], to: inClass[inClass.length - 1] } : null;
  }).filter((step): step is HeatStep => step !== null);
  return { classOf, steps };
};
