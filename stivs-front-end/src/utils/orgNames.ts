// Legal forms written out in full in the source data, and their usual abbreviations.
const LEGAL_FORMS: Array<[RegExp, string]> = [
  [/^Республиканское государственное предприятие на праве хозяйственного ведения\s*/i, 'РГП на ПХВ '],
  [/^Республиканское государственное казенное предприятие\s*/i, 'РГКП '],
  [/^Республиканское государственное учреждение\s*/i, 'РГУ '],
  [/^Некоммерческое акционерное общество\s*/i, 'НАО '],
  [/^Акционерное общество\s*/i, 'АО '],
  [/^Товарищество с ограниченной ответственностью\s*/i, 'ТОО '],
  [/^Частное учреждение\s*/i, 'ЧУ '],
  [/^Учреждение\s*/i, 'Учреждение '],
];

// "Некоммерческое акционерное общество "Казахский ... университет"" -> "НАО «Казахский ... университет»".
export const shortenOrgName = (name: string): string => {
  let result = name.trim();
  for (const [pattern, short] of LEGAL_FORMS) {
    if (pattern.test(result)) {
      result = result.replace(pattern, short);
      break;
    }
  }
  // Straight quotes around the name become «…» for readability.
  return result.replace(/"([^"]+)"/g, '«$1»');
};
