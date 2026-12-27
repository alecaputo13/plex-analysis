const COUNTRY_TO_ISO: Record<string, string> = {
  'united states of america': 'us',
  'united states': 'us',
  usa: 'us',
  italy: 'it',
  'united kingdom': 'gb',
  uk: 'gb',
  france: 'fr',
  canada: 'ca',
  germany: 'de',
  japan: 'jp',
  spain: 'es',
  belgium: 'be',
  australia: 'au',
  china: 'cn',
  'republic of korea': 'kr',
  'south korea': 'kr',
  sweden: 'se',
  'hong kong': 'hk',
  ireland: 'ie',
  denmark: 'dk',
  poland: 'pl',
  switzerland: 'ch',
  mexico: 'mx',
  netherlands: 'nl',
  'russian federation': 'ru',
  russia: 'ru',
  norway: 'no',
  brazil: 'br',
  india: 'in',
  argentina: 'ar',
  austria: 'at',
  'new zealand': 'nz',
  'czech republic': 'cz',
  czechia: 'cz',
  hungary: 'hu',
  finland: 'fi',
  turkey: 'tr',
  taiwan: 'tw',
  thailand: 'th',
  'south africa': 'za',
  israel: 'il',
  greece: 'gr',
  portugal: 'pt',
  romania: 'ro',
  iceland: 'is',
  colombia: 'co',
  chile: 'cl',
  iran: 'ir',
  ukraine: 'ua',
  indonesia: 'id',
  philippines: 'ph',
  egypt: 'eg',
  morocco: 'ma',
  luxembourg: 'lu',
  bulgaria: 'bg',
  serbia: 'rs',
  croatia: 'hr',
  slovakia: 'sk',
  slovenia: 'si',
  estonia: 'ee',
  latvia: 'lv',
  lithuania: 'lt',
  vietnam: 'vn',
  malaysia: 'my',
  singapore: 'sg',
  peru: 'pe',
  venezuela: 've',
  cuba: 'cu',
  'soviet union': 'ru',
  'west germany': 'de',
  'east germany': 'de',
  yugoslavia: 'rs',
};

export function getCountryIso(country: string): string | null {
  return COUNTRY_TO_ISO[country.trim().toLowerCase()] || null;
}

export function getFlagUrl(iso: string): string {
  return `https://flagcdn.com/w40/${iso.toLowerCase()}.png`;
}

export function shortCountryName(country: string): string {
  const map: Record<string, string> = {
    'United States of America': 'USA',
    'United Kingdom': 'UK',
    'Republic of Korea': 'South Korea',
    'Russian Federation': 'Russia',
  };
  return map[country] || country;
}

const COUNTRY_LANGUAGES: Record<string, string[]> = {
  'united states of america': ['en', 'eng', 'es', 'spa'],
  'united states': ['en', 'eng'],
  usa: ['en', 'eng'],
  'united kingdom': ['en', 'eng'],
  uk: ['en', 'eng'],
  australia: ['en', 'eng'],
  'new zealand': ['en', 'eng'],
  ireland: ['en', 'eng', 'ga'],
  canada: ['en', 'eng', 'fr', 'fre', 'fra'],
  'south africa': ['en', 'eng', 'af', 'zu', 'xh'],
  italy: ['it', 'ita'],
  france: ['fr', 'fre', 'fra'],
  belgium: ['fr', 'fre', 'fra', 'nl', 'dut', 'nld'],
  switzerland: ['de', 'ger', 'deu', 'fr', 'fre', 'fra', 'it', 'ita'],
  luxembourg: ['fr', 'fre', 'fra', 'de', 'ger', 'deu', 'lb'],
  germany: ['de', 'ger', 'deu'],
  'west germany': ['de', 'ger', 'deu'],
  'east germany': ['de', 'ger', 'deu'],
  austria: ['de', 'ger', 'deu'],
  spain: ['es', 'spa', 'ca', 'eu', 'gl'],
  mexico: ['es', 'spa'],
  argentina: ['es', 'spa'],
  colombia: ['es', 'spa'],
  chile: ['es', 'spa'],
  peru: ['es', 'spa'],
  cuba: ['es', 'spa'],
  venezuela: ['es', 'spa'],
  japan: ['ja', 'jpn'],
  'republic of korea': ['ko', 'kor'],
  'south korea': ['ko', 'kor'],
  china: ['zh', 'chi', 'zho', 'cn', 'cmn', 'yue'],
  taiwan: ['zh', 'chi', 'zho', 'cn', 'cmn'],
  'hong kong': ['zh', 'chi', 'zho', 'cn', 'yue', 'en', 'eng'],
  denmark: ['da', 'dan'],
  norway: ['no', 'nb', 'nn', 'nor'],
  sweden: ['sv', 'swe'],
  finland: ['fi', 'fin', 'sv', 'swe'],
  netherlands: ['nl', 'dut', 'nld'],
  poland: ['pl', 'pol'],
  'russian federation': ['ru', 'rus'],
  russia: ['ru', 'rus'],
  'soviet union': ['ru', 'rus'],
  brazil: ['pt', 'por'],
  portugal: ['pt', 'por'],
  india: ['hi', 'hin', 'ta', 'te', 'ml', 'kn', 'bn', 'mr', 'pa', 'en', 'eng'],
  turkey: ['tr', 'tur'],
  'czech republic': ['cs', 'cze', 'ces'],
  czechia: ['cs', 'cze', 'ces'],
  slovakia: ['sk', 'slo', 'slk'],
  hungary: ['hu', 'hun'],
  greece: ['el', 'gre', 'ell'],
  iceland: ['is', 'ice', 'isl'],
  iran: ['fa', 'per', 'fas'],
  israel: ['he', 'heb', 'iw', 'ar'],
  thailand: ['th', 'tha'],
  romania: ['ro', 'rum', 'ron'],
  ukraine: ['uk', 'ukr', 'ru'],
  indonesia: ['id', 'ind'],
  philippines: ['tl', 'fil', 'en', 'eng'],
  vietnam: ['vi', 'vie'],
  singapore: ['en', 'eng', 'zh', 'ms', 'ta'],
  malaysia: ['ms', 'may', 'en', 'zh'],
  egypt: ['ar', 'ara'],
  morocco: ['ar', 'ara', 'fr'],
  bulgaria: ['bg', 'bul'],
  serbia: ['sr', 'srp', 'sh'],
  croatia: ['hr', 'hrv', 'sh'],
  yugoslavia: ['sr', 'hr', 'sh', 'sl'],
  slovenia: ['sl', 'slv'],
  estonia: ['et', 'est'],
  latvia: ['lv', 'lav'],
  lithuania: ['lt', 'lit'],
};

const ENGLISH_ONLY_COUNTRIES = new Set([
  'united states of america',
  'united states',
  'usa',
  'united kingdom',
  'uk',
  'australia',
  'new zealand',
  'ireland',
]);

/**
 * Returns true if a movie has known origin countries and audio language tags,
 * yet NONE of its audio tracks match any language spoken in its origin countries.
 * If original_title differs from title and non-English countries are listed,
 * minor UK/USA co-production tags won't let English pass as the original language.
 */
const LANG_CODE_NAMES: Record<string, string> = {
  en: 'English',
  it: 'Italian',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
  da: 'Danish',
  no: 'Norwegian',
  sv: 'Swedish',
  fi: 'Finnish',
  nl: 'Dutch',
  pl: 'Polish',
  ru: 'Russian',
  pt: 'Portuguese',
  hi: 'Hindi',
  tr: 'Turkish',
  cs: 'Czech',
  sk: 'Slovak',
  hu: 'Hungarian',
  el: 'Greek',
  is: 'Icelandic',
  fa: 'Persian',
  he: 'Hebrew',
  th: 'Thai',
  ro: 'Romanian',
  uk: 'Ukrainian',
  id: 'Indonesian',
  tl: 'Filipino',
  vi: 'Vietnamese',
  ms: 'Malay',
  ar: 'Arabic',
  bg: 'Bulgarian',
  sr: 'Serbian',
  hr: 'Croatian',
  sl: 'Slovenian',
  et: 'Estonian',
  lv: 'Latvian',
  lt: 'Lithuanian',
};

/**
 * Derive human-readable primary original language name(s) from origin countries
 * (e.g. "United States of America" -> "English", "Japan" -> "Japanese").
 */
export function getExpectedLanguageNames(
  countriesStr: string | null | undefined,
  title?: string | null,
  originalTitle?: string | null
): string {
  if (!countriesStr) return '';
  const countries = countriesStr
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  if (countries.length === 0) return '';

  const hasNonEnglishOrigTitle =
    Boolean(originalTitle && title) &&
    originalTitle!.trim().toLowerCase() !== title!.trim().toLowerCase();
  const nonEnglishCountries = countries.filter((c) => !ENGLISH_ONLY_COUNTRIES.has(c));
  const effectiveCountries =
    hasNonEnglishOrigTitle && nonEnglishCountries.length > 0 ? nonEnglishCountries : countries;

  const names = new Set<string>();
  for (const c of effectiveCountries) {
    const primaryCode = COUNTRY_LANGUAGES[c]?.[0];
    if (primaryCode && LANG_CODE_NAMES[primaryCode]) {
      names.add(LANG_CODE_NAMES[primaryCode]);
    }
  }
  return Array.from(names).join(' / ');
}

export function isMissingOriginalAudio(
  countriesStr: string | null | undefined,
  audioLangsStr: string | null | undefined,
  title?: string | null,
  originalTitle?: string | null
): boolean {
  if (!countriesStr || !audioLangsStr) return false;
  const countries = countriesStr
    .split(',')
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const audioLangs = audioLangsStr
    .split(',')
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean);
  if (countries.length === 0 || audioLangs.length === 0) return false;

  const hasNonEnglishOrigTitle =
    Boolean(originalTitle && title) &&
    originalTitle!.trim().toLowerCase() !== title!.trim().toLowerCase();
  const nonEnglishCountries = countries.filter((c) => !ENGLISH_ONLY_COUNTRIES.has(c));
  const effectiveCountries =
    hasNonEnglishOrigTitle && nonEnglishCountries.length > 0 ? nonEnglishCountries : countries;

  const expected = new Set<string>();
  for (const c of effectiveCountries) {
    const langs = COUNTRY_LANGUAGES[c];
    if (!langs) {
      // Unknown country — don't falsely flag
      return false;
    }
    for (const l of langs) expected.add(l);
  }

  return !audioLangs.some((a) => expected.has(a));
}
