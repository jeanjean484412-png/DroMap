import { DROMAP_MARKER_SYMBOL_CATEGORIES, type DroMapMarkerSymbolOption } from "./marker-symbol-data";

const MARKER_SEARCH_SYNONYMS: Record<string, string[]> = {
  aeroport: ["avion", "plane", "airport", "piste", "transport aerien"],
  aerien: ["avion", "plane", "airport", "helicoptere", "drone"],
  avion: ["plane", "airport", "aeroport", "vol"],
  armee: ["militaire", "guerre", "conflit", "soldat", "battle", "tank", "defense"],
  autoroute: ["route", "road", "traffic", "voiture", "transport"],
  bataille: ["guerre", "militaire", "conflit", "target", "sword", "shield"],
  batiment: ["building", "maison", "ville", "habitat", "urbain"],
  catastrophe: ["risque", "danger", "alerte", "urgence", "crise"],
  centrale: ["energie", "electricite", "power", "factory", "bolt"],
  charbon: ["energie", "mine", "industrie", "ressource"],
  climat: ["meteo", "nuage", "cloud", "soleil", "pluie", "temperature", "environnement"],
  colonie: ["histoire", "empire", "territoire", "geopolitique", "drapeau"],
  commerce: ["marche", "shop", "shopping", "store", "economie", "trade"],
  conflit: ["guerre", "militaire", "armee", "bataille", "front", "danger"],
  danger: ["risque", "alerte", "warning", "urgent", "crise"],
  deplacement: ["transport", "mobilite", "flux", "route", "arrows", "migration"],
  deces: ["mort", "mortalite", "death", "skull", "victime"],
  economie: ["commerce", "industrie", "ressource", "argent", "finance", "production", "chart"],
  ecole: ["education", "school", "livre", "societe"],
  energie: ["electricite", "bolt", "battery", "plug", "nucleaire", "solaire", "eolien", "petrole", "gaz"],
  eolien: ["wind", "windmill", "turbine", "energie"],
  etat: ["pouvoir", "frontiere", "territoire", "drapeau", "geopolitique"],
  usine: ["industrie", "factory", "production", "economie"],
  finance: ["argent", "monnaie", "banque", "cash", "currency", "economie"],
  fleuve: ["riviere", "water", "eau", "droplet", "environnement"],
  foret: ["tree", "trees", "leaf", "environment", "nature"],
  frontiere: ["border", "limite", "territoire", "geopolitique", "etat"],
  gaz: ["energie", "flame", "petrole", "ressource"],
  guerre: ["militaire", "armee", "conflit", "bataille", "front", "danger"],
  hopital: ["sante", "hospital", "medical", "urgence"],
  incendie: ["feu", "flame", "fire", "pompiers", "risque"],
  industrie: ["usine", "factory", "production", "economie", "ressource"],
  inondation: ["eau", "flood", "waves", "pluie", "risque"],
  littoral: ["mer", "beach", "coast", "port", "navire"],
  logistique: ["transport", "truck", "container", "warehouse", "route", "port"],
  maritime: ["mer", "port", "ship", "boat", "navire", "transport"],
  migration: ["population", "deplacement", "flux", "users", "arrows"],
  militaire: ["armee", "guerre", "conflit", "bataille", "defense"],
  mine: ["extraction", "ressource", "industrie", "shovel", "pick"],
  mondialisation: ["monde", "world", "globe", "commerce", "flux", "transport", "echange"],
  montagne: ["relief", "mountain", "hill", "environnement"],
  mort: ["mortalite", "deces", "death", "skull", "victime"],
  mortalite: ["mort", "deces", "death", "skull", "victime"],
  nucleaire: ["atom", "energie", "centrale", "electricite"],
  petrole: ["oil", "barrel", "gaz", "energie", "ressource"],
  port: ["maritime", "ship", "boat", "anchor", "container", "transport"],
  population: ["habitants", "users", "societe", "ville", "migration"],
  religion: ["eglise", "church", "mosquee", "temple", "pray", "cross"],
  ressource: ["energie", "eau", "mine", "agriculture", "industrie", "economie"],
  risque: ["danger", "alerte", "catastrophe", "crise", "urgence"],
  route: ["road", "autoroute", "transport", "traffic", "itineraire"],
  sante: ["hopital", "medical", "hospital", "stethoscope", "urgence"],
  seisme: ["tremblement", "earthquake", "risque", "danger"],
  solaire: ["sun", "energie", "electricite"],
  transport: ["route", "train", "avion", "port", "flux", "mobilite"],
  urbain: ["ville", "building", "habitat", "urbanisation"],
  urbanisation: ["ville", "urbain", "building", "habitat"],
  ville: ["city", "building", "habitat", "urbain", "peuplement"],
};

// Vocabulaire volontairement proche des mots qu’un utilisateur non spécialiste
// peut taper dans la recherche. Il complète les mots-clés techniques des icônes.
const ADDITIONAL_MARKER_SEARCH_SYNONYMS: Record<string, string[]> = {
  agriculture: ["ferme", "champ", "culture", "tracteur", "food", "wheat"],
  ambulance: ["sante", "hopital", "urgence", "medical"],
  banque: ["finance", "argent", "economie", "bank", "currency"],
  barrage: ["eau", "energie", "hydro", "dam", "electricite"],
  base: ["militaire", "camp", "defense", "army", "fort"],
  bateau: ["navire", "ship", "port", "maritime", "transport"],
  bombe: ["explosion", "guerre", "militaire", "danger", "conflit"],
  bus: ["transport", "arret", "station", "route", "mobilite"],
  capitale: ["ville", "city", "etat", "gouvernement", "pouvoir"],
  char: ["tank", "militaire", "armee", "guerre", "vehicule"],
  douane: ["frontiere", "border", "poste", "controle", "etat"],
  drapeau: ["flag", "pays", "etat", "geopolitique", "frontiere"],
  eau: ["water", "fleuve", "riviere", "lac", "barrage", "ressource"],
  eglise: ["religion", "church", "culte", "societe"],
  election: ["vote", "politique", "etat", "gouvernement", "societe"],
  elevage: ["agriculture", "ferme", "animal", "food", "rural"],
  euro: ["monnaie", "argent", "finance", "economie", "currency"],
  ferme: ["agriculture", "champ", "rural", "food", "tracteur"],
  gare: ["train", "rail", "station", "transport", "chemin de fer"],
  gouvernement: ["etat", "politique", "pouvoir", "institution", "capitale"],
  helicoptere: ["aerien", "avion", "transport", "militaire", "urgence"],
  lac: ["eau", "water", "environnement", "ressource"],
  metro: ["transport", "train", "station", "urbain", "mobilite"],
  missile: ["militaire", "guerre", "arme", "rocket", "conflit"],
  monument: ["histoire", "patrimoine", "tourisme", "building", "culture"],
  mosquee: ["religion", "culte", "societe", "culture"],
  navire: ["bateau", "ship", "port", "maritime", "transport"],
  parlement: ["politique", "etat", "gouvernement", "institution"],
  pont: ["bridge", "route", "transport", "infrastructure"],
  rail: ["train", "gare", "transport", "chemin de fer"],
  riviere: ["fleuve", "eau", "water", "ressource", "environnement"],
  soldat: ["militaire", "armee", "guerre", "defense", "army"],
  station: ["gare", "metro", "bus", "train", "transport"],
  tempete: ["meteo", "risque", "danger", "vent", "storm"],
  train: ["gare", "rail", "transport", "chemin de fer", "station"],
  tram: ["transport", "rail", "station", "urbain", "mobilite"],
  tunnel: ["route", "rail", "transport", "infrastructure"],
  universite: ["education", "ecole", "school", "societe"],
  volcan: ["risque", "montagne", "eruption", "danger", "environnement"],
  voiture: ["route", "transport", "traffic", "mobilite", "car"],
};

const STOP_WORDS = new Set([
  "a", "au", "aux", "d", "de", "des", "du", "en", "et", "l", "la", "le", "les", "pour", "sur",
]);
const CATEGORY_LABELS = new Map(
  DROMAP_MARKER_SYMBOL_CATEGORIES.map(({ id, label }) => [id, label]),
);
const SYNONYMS = new Map(Object.entries({
  ...MARKER_SEARCH_SYNONYMS,
  ...ADDITIONAL_MARKER_SEARCH_SYNONYMS,
}));

export function normalizeMarkerSearchText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function tokenize(value: string) {
  return value ? value.split(" ") : [];
}

type TranslateLabel = (label: string) => string;

function getSearchFields(option: DroMapMarkerSymbolOption, t?: TranslateLabel) {
  const label = normalizeMarkerSearchText(t?.(option.label) ?? option.label);
  const id = normalizeMarkerSearchText(option.id);
  const source = normalizeMarkerSearchText(option.sourceIcon);
  const keywords = option.keywords.map(normalizeMarkerSearchText);
  const aliases = (option.searchAliases ?? []).map(normalizeMarkerSearchText);
  const original = normalizeMarkerSearchText(option.label);
  if (label !== original) aliases.push(original);
  const category = CATEGORY_LABELS.get(option.categoryId) ?? "";
  return {
    label,
    id,
    source,
    keywords,
    aliases,
    labelWords: tokenize(label),
    idWords: [...new Set([...tokenize(source), ...tokenize(id)])],
    keywordWords: [...new Set(keywords.flatMap(tokenize))],
    aliasWords: [...new Set(aliases.flatMap(tokenize))],
    categoryWords: tokenize(normalizeMarkerSearchText(t?.(category) ?? category)),
  };
}

const searchFields = new WeakMap<DroMapMarkerSymbolOption, {
  t?: TranslateLabel;
  fields: ReturnType<typeof getSearchFields>;
}>();

function variantsOf(word: string) {
  if (word.length >= 5 && word.endsWith("aux")) return [word, word.slice(0, -3) + "al", word.slice(0, -1)];
  return word.length >= 4 && /[sx]$/.test(word) ? [word, word.slice(0, -1)] : [word];
}

function matchesWithTypo(word: string, token: string) {
  if (!/^[a-z]{4,}$/.test(word) || !/^[a-z]{4,}$/.test(token)) return false;
  const longest = Math.max(word.length, token.length);
  if (longest <= 5 && word[0] !== token[0]) return false;
  const limit = longest >= 8 ? 2 : 1;
  if (Math.abs(word.length - token.length) > limit) return false;

  // La distance compte aussi l'inversion de deux lettres voisines comme une faute.
  const rows = [Array.from({ length: token.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= word.length; i++) {
    const row = [i];
    for (let j = 1; j <= token.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, rows[i - 1][j] + 1,
        rows[i - 1][j - 1] + Number(word[i - 1] !== token[j - 1]));
      if (i > 1 && j > 1 && word[i - 1] === token[j - 2] && word[i - 2] === token[j - 1]) {
        row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
      }
    }
    rows.push(row);
  }
  return rows[word.length][token.length] <= limit;
}

function createSearchTerm(word: string) {
  const variants = variantsOf(word);
  const synonyms = [...new Set(variants.flatMap((variant) => SYNONYMS.get(variant) ?? []))];
  const typoMatches = new Map<string, boolean>();
  return {
    variants,
    synonyms,
    matchesTypo(token: string) {
      const cached = typoMatches.get(token);
      if (cached !== undefined) return cached;
      const matches = variants.some((variant) => matchesWithTypo(variant, token));
      typoMatches.set(token, matches);
      return matches;
    },
  };
}

function containsPhrase(text: string, phrase: string) {
  return ` ${text} `.includes(` ${phrase} `);
}

function tokenScore(tokens: string[], variants: string[], exact: number, prefix: number) {
  if (variants.some((word) => tokens.includes(word))) return exact;
  return variants.some((word) => word.length >= 2 && tokens.some((token) => token.startsWith(word)))
    ? prefix
    : 0;
}

export function searchMarkerSymbols<Option extends DroMapMarkerSymbolOption>(
  options: readonly Option[],
  query: string,
  t?: TranslateLabel,
): readonly Option[] {
  if (!query) return options;
  const words = tokenize(query);
  const significantWords = words.filter((word) => !STOP_WORDS.has(word));
  const terms = [...new Set(significantWords.length ? significantWords : words)].map(createSearchTerm);

  return options.flatMap((option) => {
    let cached = searchFields.get(option);
    if (!cached || cached.t !== t) {
      cached = { t, fields: getSearchFields(option, t) };
      searchFields.set(option, cached);
    }
    const { fields } = cached;

    if (fields.label === query) return [{ option, score: 700 }];
    if (fields.id === query || fields.source === query) return [{ option, score: 650 }];
    if (fields.label.startsWith(query + " ")) return [{ option, score: 625 }];
    if (containsPhrase(fields.label, query)) return [{ option, score: 600 }];
    if (fields.aliases.includes(query)) return [{ option, score: 575 }];
    if (fields.keywords.includes(query)) return [{ option, score: 550 }];

    let score = 0;
    let weakestMatch = 3;
    for (const { variants, synonyms, matchesTypo } of terms) {
      const direct = Math.max(
        tokenScore(fields.labelWords, variants, 100, 85),
        tokenScore(fields.idWords, variants, 75, 65),
        tokenScore(fields.aliasWords, variants, 70, 50),
        tokenScore(fields.keywordWords, variants, 60, 45),
        tokenScore(fields.categoryWords, variants, 25, 15),
      );
      if (direct > 0) {
        score += direct;
      } else if (variants.some((word) =>
        word.length >= 4 && fields.labelWords.some((token) => token.includes(word)),
      )) {
        score += 12;
      } else if (synonyms.some((synonym) =>
        containsPhrase(fields.label, synonym) || containsPhrase(fields.source, synonym) || containsPhrase(fields.id, synonym),
      )) {
        score += 12;
        weakestMatch = Math.min(weakestMatch, 2);
      } else if (fields.labelWords.some(matchesTypo) || fields.idWords.some(matchesTypo)) {
        score += 5;
        weakestMatch = 1;
      } else {
        return [];
      }
    }
    return [{ option, score: weakestMatch * 100 + score / terms.length }];
  }).sort((a, b) => b.score - a.score).map(({ option }) => option);
}

