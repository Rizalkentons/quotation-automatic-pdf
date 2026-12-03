/**
 * Matches a product description to a picture in the library.
 *
 * The picture's name counts as a keyword; extra keywords are optional.
 *
 * 1. Keyword, word by word. A keyword matches when all of its words appear
 *    in the description IN THE SAME ORDER, even with other words or sizes
 *    in between. "Mechanical splice sling with thimble heavy duty both end"
 *    therefore matches "Mechanical splice sling with thimble heavy duty
 *    3/4 mm both end". Small connecting words (with, on, at, dengan, ...)
 *    are optional, "ends" equals "end", and a one-letter typo in a long
 *    word is forgiven ("spice" -> "splice"). When several keywords match,
 *    the one with the most words wins: the most specific picture.
 *
 * 2. Same kind of sling. Without a keyword match, a picture is still used
 *    when the sling category overlaps and the end finishes (soft eye,
 *    thimble, polos, hooks, ...) and the number of legs are exactly the
 *    same, so Indonesian shorthand such as "thimble kedua sisi" works.
 *
 * In both cases a picture that is explicitly about other end finishes is
 * never used: "thimble both end" never gets the soft-eye picture. No
 * picture is better than a wrong one.
 */

export interface LibraryEntry {
  id: number;
  label: string;
  keywords: string[];
}

const CATEGORY_PATTERNS: Record<string, string[]> = {
  mechanical_splice_sling: ["mechanical splice sling", "mechanical sling", "sling mechanical"],
  hand_splice_sling: ["hand splice sling", "sling hand splice"],
  wire_rope_sling: ["wire rope sling", "sling wire rope", "sling seling"],
  steel_wire_rope_sling: ["steel wire rope sling"],
  chain_sling: ["chain sling", "rantai"],
  webbing_sling: ["webbing sling", "polyester sling", "round sling"],
};

const LEG_PATTERNS: Record<string, string[]> = {
  five_legs: ["five legs", "5 legs", "kaki 5"],
  four_legs: ["four legs", "4 legs", "kaki 4"],
  three_legs: ["three legs", "3 legs", "kaki 3"],
  double_legs: ["double legs", "double leg", "two legs", "2 legs", "kaki 2"],
  single_leg: ["single leg", "1 leg", "kaki 1"],
};

const END_PATTERNS: Record<string, string[]> = {
  solid_thimble_eye: ["solid thimble"],
  thimble_socket: ["thimble socket"],
  thimble_eye: ["thimble", "hard eye", "mata thimble"],
  soft_eye: ["soft eye", "mata soft", "mata lembut"],
  stop_end: ["stop end"],
  open_spelter_socket: ["open spelter socket"],
  close_spelter_socket: ["close spelter socket", "closed spelter socket"],
  tappered_plain_seizing: ["tappered", "tapered", "plain", "seizing", "polos"],
  sling_hook: ["sling hook"],
  safety_hook: ["safety hook"],
  grab_hook: ["grab hook"],
  single_basket: ["single basket"],
};

// "hand splice" as an END finish is different from "hand splice sling" (the category).
const HAND_SPLICE_END = /hand splice(?!\s+sling)/;

function normalizeSpaces(text: string): string {
  return text.toLowerCase().trim().replace(/\s+/g, " ");
}

/** Words that may be left out of a description without breaking a keyword. */
const OPTIONAL_WORDS = new Set(["with", "on", "at", "the", "and", "of", "for", "a", "dengan", "di", "pada", "dan", "yang", "untuk"]);

/** Lowercase words; sizes like "3/4" and "4.1" stay one word; "ends" -> "end". */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}/.]+/gu, " ")
    .split(" ")
    .map((w) => w.replace(/^[./]+|[./]+$/g, ""))
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !/\d/.test(w) ? w.slice(0, -1) : w));
}

/** True when a and b differ by at most one inserted, deleted or changed letter. */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function sameWord(keywordWord: string, word: string): boolean {
  if (keywordWord === word) return true;
  // Numbers and sizes must match exactly; typos are forgiven only in longer words.
  if (/\d/.test(keywordWord) || /\d/.test(word) || keywordWord.length < 5 || word.length < 5) return false;
  return oneEditApart(keywordWord, word);
}

/** All keyword words appear in the description in this order (other words may sit in between). */
function containsInOrder(description: string[], keyword: string[]): boolean {
  let k = 0;
  for (const word of description) {
    if (k < keyword.length && sameWord(keyword[k]!, word)) k++;
  }
  return k === keyword.length;
}

function found(norm: string, patterns: Record<string, string[]>): string[] {
  return Object.entries(patterns)
    .filter(([, triggers]) => triggers.some((t) => norm.includes(t)))
    .map(([concept]) => concept);
}

export interface Profile {
  categories: Set<string>;
  /** Sorted end finishes joined with "+", e.g. "soft_eye" or "tappered_plain_seizing+thimble_eye". */
  ends: string;
  legs: string;
}

export function profileOf(text: string): Profile {
  const norm = normalizeSpaces(text);
  let ends = found(norm, END_PATTERNS);
  // "solid thimble" and "thimble socket" are their own finishes, not an extra plain thimble.
  const special = ends.includes("solid_thimble_eye") || ends.includes("thimble_socket");
  if (special && !/thimble|hard eye/.test(norm.replace(/solid thimble|thimble socket/g, ""))) {
    ends = ends.filter((e) => e !== "thimble_eye");
  }
  if (HAND_SPLICE_END.test(norm)) ends.push("hand_splice_end");
  const legs = found(norm, LEG_PATTERNS);
  return {
    categories: new Set(found(norm, CATEGORY_PATTERNS)),
    ends: [...new Set(ends)].sort().join("+"),
    legs: legs.length ? [...legs].sort().join("+") : "single_leg",
  };
}

function sameKind(a: Profile, b: Profile): boolean {
  return [...a.categories].some((c) => b.categories.has(c)) && a.ends === b.ends && a.legs === b.legs;
}

export interface MatchResult {
  pictureId: number;
  keyword: string;
  how: "keyword" | "concept";
}

/** Prepare the library once, then call the returned function per description. */
export function createMatcher(library: LibraryEntry[]) {
  const keywords: { keyword: string; words: string[]; id: number }[] = [];
  const profiles: { keyword: string; profile: Profile; id: number }[] = [];
  // The end finishes each picture is explicitly about, from all of its keywords.
  const entryEnds = new Map<number, Set<string>>();

  for (const entry of library) {
    const ends = new Set<string>();
    // The picture's name works as a keyword too.
    for (const keyword of [entry.label, ...entry.keywords]) {
      const required = words(keyword).filter((w) => !OPTIONAL_WORDS.has(w));
      if (required.length) keywords.push({ keyword, words: required, id: entry.id });
      const profile = profileOf(keyword);
      if (profile.categories.size > 0) profiles.push({ keyword, profile, id: entry.id });
      if (profile.ends) ends.add(profile.ends);
    }
    entryEnds.set(entry.id, ends);
  }
  // Most specific (most words) first; equal length: the older picture first.
  keywords.sort((a, b) => b.words.length - a.words.length || a.id - b.id);
  profiles.sort((a, b) => a.id - b.id);

  return (description: string): MatchResult | null => {
    const descriptionWords = words(description);
    if (descriptionWords.length === 0) return null;
    const profile = profileOf(description);
    const allowed = (id: number) => {
      const ends = entryEnds.get(id)!;
      return ends.size === 0 || ends.has(profile.ends);
    };

    // 1. Keyword words in order, most specific first.
    for (const k of keywords) {
      if (containsInOrder(descriptionWords, k.words) && allowed(k.id)) {
        return { pictureId: k.id, keyword: k.keyword, how: "keyword" };
      }
    }

    // 2. Same kind of sling with exactly the same ends and legs.
    if (profile.categories.size > 0) {
      const hit = profiles.find((p) => sameKind(profile, p.profile));
      if (hit) return { pictureId: hit.id, keyword: hit.keyword, how: "concept" };
    }
    return null;
  };
}
