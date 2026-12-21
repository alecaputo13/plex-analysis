export interface LibraryLanguageOption {
  /** 3-letter uppercase ISO 639-2/T code displayed in badges & stored on requests */
  iso3: string;
  /** Human-readable English language name for searching */
  name: string;
  /** All raw Plex DB language codes (2-letter, 3-letter, regional) that match this language */
  dbCodes: string[];
}

/**
 * Curated exclusively from the distinct audio/subtitle stream languages
 * present in this Plex database, sorted strictly from most common to rarest
 * across all movies and TV episodes (ITA: 237,733 -> ENG: 75,641 -> JPN: 13,774 -> ...).
 */
export const LIBRARY_LANGUAGES: LibraryLanguageOption[] = [
  { iso3: 'ITA', name: 'Italian', dbCodes: ['it', 'ita', 'it-it'] },
  { iso3: 'ENG', name: 'English', dbCodes: ['en', 'eng', 'en-us', 'en-za', 'en-resync'] },
  { iso3: 'JPN', name: 'Japanese', dbCodes: ['ja'] },
  { iso3: 'SPA', name: 'Spanish', dbCodes: ['es', 'es-es', 'es-419'] },
  { iso3: 'FRA', name: 'French', dbCodes: ['fr'] },
  { iso3: 'KOR', name: 'Korean', dbCodes: ['ko'] },
  { iso3: 'DEU', name: 'German', dbCodes: ['de'] },
  { iso3: 'POR', name: 'Portuguese', dbCodes: ['pt', 'pt-br'] },
  { iso3: 'TUR', name: 'Turkish', dbCodes: ['tr'] },
  { iso3: 'POL', name: 'Polish', dbCodes: ['pl'] },
  { iso3: 'ZHO', name: 'Chinese', dbCodes: ['zh'] },
  { iso3: 'NOR', name: 'Norwegian', dbCodes: ['no', 'nb', 'nn'] },
  { iso3: 'SWE', name: 'Swedish', dbCodes: ['sv'] },
  { iso3: 'DAN', name: 'Danish', dbCodes: ['da'] },
  { iso3: 'NLD', name: 'Dutch', dbCodes: ['nl'] },
  { iso3: 'HEB', name: 'Hebrew', dbCodes: ['he'] },
  { iso3: 'RUS', name: 'Russian', dbCodes: ['ru'] },
  { iso3: 'ARA', name: 'Arabic', dbCodes: ['ar', 'ara'] },
  { iso3: 'FIN', name: 'Finnish', dbCodes: ['fi'] },
  { iso3: 'ISL', name: 'Icelandic', dbCodes: ['is'] },
  { iso3: 'FAS', name: 'Persian', dbCodes: ['fa'] },
  { iso3: 'THA', name: 'Thai', dbCodes: ['th'] },
  { iso3: 'ZUL', name: 'Zulu', dbCodes: ['zu'] },
  { iso3: 'CAT', name: 'Catalan', dbCodes: ['ca'] },
  { iso3: 'HIN', name: 'Hindi', dbCodes: ['hi'] },
  { iso3: 'LTZ', name: 'Luxembourgish', dbCodes: ['lb'] },
  { iso3: 'IND', name: 'Indonesian', dbCodes: ['id'] },
  { iso3: 'RON', name: 'Romanian', dbCodes: ['ro'] },
  { iso3: 'FIL', name: 'Filipino', dbCodes: ['fil'] },
  { iso3: 'LAT', name: 'Latin', dbCodes: ['la'] },
  { iso3: 'TAM', name: 'Tamil', dbCodes: ['ta'] },
  { iso3: 'EST', name: 'Estonian', dbCodes: ['et'] },
  { iso3: 'HUN', name: 'Hungarian', dbCodes: ['hu'] },
  { iso3: 'SRP', name: 'Serbian', dbCodes: ['sr'] },
  { iso3: 'LAV', name: 'Latvian', dbCodes: ['lv'] },
  { iso3: 'GSW', name: 'Swiss German', dbCodes: ['gsw'] },
  { iso3: 'ELL', name: 'Greek', dbCodes: ['el', 'grc'] },
  { iso3: 'CES', name: 'Czech', dbCodes: ['cs'] },
  { iso3: 'WOL', name: 'Wolof', dbCodes: ['wo'] },
  { iso3: 'DZO', name: 'Dzongkha', dbCodes: ['dz'] },
  { iso3: 'LIT', name: 'Lithuanian', dbCodes: ['lt'] },
  { iso3: 'BOS', name: 'Bosnian', dbCodes: ['bs'] },
  { iso3: 'SLV', name: 'Slovenian', dbCodes: ['sl'] },
  { iso3: 'ALB', name: 'Albanian', dbCodes: ['sq'] },
  { iso3: 'BUL', name: 'Bulgarian', dbCodes: ['bg'] },
  { iso3: 'KAZ', name: 'Kazakh', dbCodes: ['kk'] },
  { iso3: 'CHE', name: 'Chechen', dbCodes: ['ce'] },
  { iso3: 'GLE', name: 'Irish', dbCodes: ['ga'] },
  { iso3: 'SME', name: 'Northern Sami', dbCodes: ['se'] },
  { iso3: 'VIE', name: 'Vietnamese', dbCodes: ['vi'] },
  { iso3: 'SOM', name: 'Somali', dbCodes: ['so'] },
  { iso3: 'AFR', name: 'Afrikaans', dbCodes: ['af'] },
  { iso3: 'ARM', name: 'Armenian', dbCodes: ['hy'] },
  { iso3: 'TEL', name: 'Telugu', dbCodes: ['te'] },
  { iso3: 'KUR', name: 'Kurdish', dbCodes: ['ku'] },
  { iso3: 'MON', name: 'Mongolian', dbCodes: ['mn'] },
  { iso3: 'HRV', name: 'Croatian', dbCodes: ['hr'] },
  { iso3: 'MKD', name: 'Macedonian', dbCodes: ['mk'] },
  { iso3: 'SLK', name: 'Slovak', dbCodes: ['sk'] },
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
