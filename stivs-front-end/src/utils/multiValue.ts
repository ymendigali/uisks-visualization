// Several selected filter values travel in one query parameter joined by "||": names of
// organizations, contests and priorities often contain commas, so a comma can't separate them.
// The backend splits with the same separator (shared/filters/multiValue.ts).
export const MULTI_VALUE_SEPARATOR = '||';

export const joinMultiValue = (values: string[]): string | undefined =>
  values.length > 0 ? values.join(MULTI_VALUE_SEPARATOR) : undefined;

// Pages whose filter state is a plain string keep a multi-select's values joined by "||" there,
// with 'all' for an empty selection, so the value reaches the API unchanged.
export const toMultiValues = (value: string): string[] =>
  value === 'all' ? [] : value.split(MULTI_VALUE_SEPARATOR).filter(Boolean);

export const fromMultiValues = (values: string[]): string =>
  values.length > 0 ? values.join(MULTI_VALUE_SEPARATOR) : 'all';
