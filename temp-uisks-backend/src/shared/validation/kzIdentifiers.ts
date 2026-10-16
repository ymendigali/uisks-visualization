// Check digit of Kazakhstan IIN/BIN (12 digits): weights 1..11, mod 11; if the result is 10,
// recompute with weights 3..11,1,2; a second 10 means the number is invalid.
const WEIGHTS_FIRST = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const WEIGHTS_SECOND = [3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2];

export const isValidKzIdentifier = (value: string): boolean => {
  if (!/^\d{12}$/.test(value)) {
    return false;
  }
  const digits = value.split("").map(Number);
  const checksum = (weights: number[]) => weights.reduce((sum, weight, index) => sum + weight * digits[index], 0) % 11;
  let control = checksum(WEIGHTS_FIRST);
  if (control === 10) {
    control = checksum(WEIGHTS_SECOND);
    if (control === 10) {
      return false;
    }
  }
  return control === digits[11];
};
