// Multi-select filters send several values in one query parameter joined by "||" (names of
// organizations, contests and priorities often contain commas, so a comma can't separate them).
// The frontend joins with the same separator (src/utils/multiValue.ts).
export const MULTI_VALUE_SEPARATOR = "||";

export const splitMultiValue = (value?: string): string[] =>
  String(value ?? "")
    .split(MULTI_VALUE_SEPARATOR)
    .map((item) => item.trim())
    .filter(Boolean);
