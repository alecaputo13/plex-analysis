export interface LibraryLanguageOption {
  /** 3-letter uppercase ISO 639-2/T code displayed in badges & stored on requests */
  iso3: string;
  /** Human-readable English language name for searching */
  name: string;
  /** Representative ISO 3166-1 alpha-2 country code for flagcdn.com */
  flagIso: string;
  /** All raw Plex DB language codes (2-letter, 3-letter, regional) that match this language */
  dbCodes: string[];
}

/**
 * Curated exclusively from the distinct audio/subtitle stream languages
 * present in this Plex database, sorted strictly from most common to rarest
 * across all movies and TV episodes (ITA: 237,733 -> ENG: 75,641 -> JPN: 13,774 -> ...).
 */
export const LIBRARY_LANGUAGES: LibraryLanguageOption[] = [
  { iso3: 'ITA', name: 'Italian', flagIso: 'it', dbCodes: ['it', 'ita', 'it-it'] },
  { iso3: 'ENG', name: 'English', flagIso: 'gb', dbCodes: ['en', 'eng', 'en-us', 'en-za', 'en-resync'] },
  { iso3: 'JPN', name: 'Japanese', flagIso: 'jp', dbCodes: ['ja'] },
  { iso3: 'SPA', name: 'Spanish', flagIso: 'es', dbCodes: ['es', 'es-es', 'es-419'] },
  { iso3: 'FRA', name: 'French', flagIso: 'fr', dbCodes: ['fr'] },
  { iso3: 'KOR', name: 'Korean', flagIso: 'kr', dbCodes: ['ko'] },
  { iso3: 'DEU', name: 'German', flagIso: 'de', dbCodes: ['de'] },
  { iso3: 'POR', name: 'Portuguese', flagIso: 'pt', dbCodes: ['pt', 'pt-br'] },
  { iso3: 'TUR', name: 'Turkish', flagIso: 'tr', dbCodes: ['tr'] },
  { iso3: 'POL', name: 'Polish', flagIso: 'pl', dbCodes: ['pl'] },
  { iso3: 'ZHO', name: 'Chinese', flagIso: 'cn', dbCodes: ['zh'] },
  { iso3: 'NOR', name: 'Norwegian', flagIso: 'no', dbCodes: ['no', 'nb', 'nn'] },
  { iso3: 'SWE', name: 'Swedish', flagIso: 'se', dbCodes: ['sv'] },
  { iso3: 'DAN', name: 'Danish', flagIso: 'dk', dbCodes: ['da'] },
  { iso3: 'NLD', name: 'Dutch', flagIso: 'nl', dbCodes: ['nl'] },
  { iso3: 'HEB', name: 'Hebrew', flagIso: 'il', dbCodes: ['he'] },
  { iso3: 'RUS', name: 'Russian', flagIso: 'ru', dbCodes: ['ru'] },
  { iso3: 'ARA', name: 'Arabic', flagIso: 'sa', dbCodes: ['ar', 'ara'] },
  { iso3: 'FIN', name: 'Finnish', flagIso: 'fi', dbCodes: ['fi'] },
  { iso3: 'ISL', name: 'Icelandic', flagIso: 'is', dbCodes: ['is'] },
  { iso3: 'FAS', name: 'Persian', flagIso: 'ir', dbCodes: ['fa'] },
  { iso3: 'THA', name: 'Thai', flagIso: 'th', dbCodes: ['th'] },
  { iso3: 'ZUL', name: 'Zulu', flagIso: 'za', dbCodes: ['zu'] },
  { iso3: 'CAT', name: 'Catalan', flagIso: 'es', dbCodes: ['ca'] },
  { iso3: 'HIN', name: 'Hindi', flagIso: 'in', dbCodes: ['hi'] },
  { iso3: 'LTZ', name: 'Luxembourgish', flagIso: 'lu', dbCodes: ['lb'] },
  { iso3: 'IND', name: 'Indonesian', flagIso: 'id', dbCodes: ['id'] },
  { iso3: 'RON', name: 'Romanian', flagIso: 'ro', dbCodes: ['ro'] },
  { iso3: 'FIL', name: 'Filipino', flagIso: 'ph', dbCodes: ['fil'] },
  { iso3: 'LAT', name: 'Latin', flagIso: 'va', dbCodes: ['la'] },
  { iso3: 'TAM', name: 'Tamil', flagIso: 'in', dbCodes: ['ta'] },
  { iso3: 'EST', name: 'Estonian', flagIso: 'ee', dbCodes: ['et'] },
  { iso3: 'HUN', name: 'Hungarian', flagIso: 'hu', dbCodes: ['hu'] },
  { iso3: 'SRP', name: 'Serbian', flagIso: 'rs', dbCodes: ['sr'] },
  { iso3: 'LAV', name: 'Latvian', flagIso: 'lv', dbCodes: ['lv'] },
  { iso3: 'GSW', name: 'Swiss German', flagIso: 'ch', dbCodes: ['gsw'] },
  { iso3: 'ELL', name: 'Greek', flagIso: 'gr', dbCodes: ['el', 'grc'] },
  { iso3: 'CES', name: 'Czech', flagIso: 'cz', dbCodes: ['cs'] },
  { iso3: 'WOL', name: 'Wolof', flagIso: 'sn', dbCodes: ['wo'] },
  { iso3: 'DZO', name: 'Dzongkha', flagIso: 'bt', dbCodes: ['dz'] },
  { iso3: 'LIT', name: 'Lithuanian', flagIso: 'lt', dbCodes: ['lt'] },
  { iso3: 'BOS', name: 'Bosnian', flagIso: 'ba', dbCodes: ['bs'] },
  { iso3: 'SLV', name: 'Slovenian', flagIso: 'si', dbCodes: ['sl'] },
  { iso3: 'ALB', name: 'Albanian', flagIso: 'al', dbCodes: ['sq'] },
  { iso3: 'BUL', name: 'Bulgarian', flagIso: 'bg', dbCodes: ['bg'] },
  { iso3: 'KAZ', name: 'Kazakh', flagIso: 'kz', dbCodes: ['kk'] },
  { iso3: 'CHE', name: 'Chechen', flagIso: 'ru', dbCodes: ['ce'] },
  { iso3: 'GLE', name: 'Irish', flagIso: 'ie', dbCodes: ['ga'] },
  { iso3: 'SME', name: 'Northern Sami', flagIso: 'no', dbCodes: ['se'] },
  { iso3: 'VIE', name: 'Vietnamese', flagIso: 'vn', dbCodes: ['vi'] },
  { iso3: 'SOM', name: 'Somali', flagIso: 'so', dbCodes: ['so'] },
  { iso3: 'AFR', name: 'Afrikaans', flagIso: 'za', dbCodes: ['af'] },
  { iso3: 'ARM', name: 'Armenian', flagIso: 'am', dbCodes: ['hy'] },
  { iso3: 'TEL', name: 'Telugu', flagIso: 'in', dbCodes: ['te'] },
  { iso3: 'KUR', name: 'Kurdish', flagIso: 'iq', dbCodes: ['ku'] },
  { iso3: 'MON', name: 'Mongolian', flagIso: 'mn', dbCodes: ['mn'] },
  { iso3: 'HRV', name: 'Croatian', flagIso: 'hr', dbCodes: ['hr'] },
  { iso3: 'MKD', name: 'Macedonian', flagIso: 'mk', dbCodes: ['mk'] },
  { iso3: 'SLK', name: 'Slovak', flagIso: 'sk', dbCodes: ['sk'] },
];

const DB_CODE_TO_ISO3 = new Map<string, string>();
const ISO3_TO_OPTION = new Map<string, LibraryLanguageOption>();

for (const opt of LIBRARY_LANGUAGES) {
  ISO3_TO_OPTION.set(opt.iso3, opt);
  DB_CODE_TO_ISO3.set(opt.iso3.toLowerCase(), opt.iso3);
  for (const code of opt.dbCodes) {
    DB_CODE_TO_ISO3.set(code.toLowerCase(), opt.iso3);
  }
}

export function normalizeDbLangToIso3(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (!clean || clean === 'zxx') return null;
  return DB_CODE_TO_ISO3.get(clean) || clean.toUpperCase();
}

export function getLanguageLabel(iso3: string): string {
  const opt = ISO3_TO_OPTION.get(iso3.toUpperCase());
  return opt ? `${opt.iso3} (${opt.name})` : iso3.toUpperCase();
}

export function getLanguageFlagUrl(iso3: string): string | null {
  const opt = ISO3_TO_OPTION.get(iso3.toUpperCase());
  return opt ? `https://flagcdn.com/w40/${opt.flagIso}.png` : null;
}

export function getLanguageIso2(iso3: string): string {
  const opt = ISO3_TO_OPTION.get(iso3.toUpperCase());
  return opt?.dbCodes[0] || iso3.toLowerCase();
}
