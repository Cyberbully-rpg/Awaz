// Writes Hindi in English letters the way people type it ("mujhe garam chai chahiye").
// Used for text that arrives only in Devanagari: live captions, AI results and custom phrases.

// Words whose everyday spelling does not follow letter by letter.
const WORDS: Record<string, string> = {
  है: "hai",
  हैं: "hain",
  में: "mein",
  मैं: "main",
  नहीं: "nahin",
  हाँ: "haan",
  यह: "yeh",
  वह: "woh",
  चाय: "chai",
  डॉक्टर: "doctor",
  फोन: "phone",
  फ़ोन: "phone",
  यूपीआई: "UPI",
  हम्म: "hmm",
};

const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n",
  च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", ळ: "l", व: "v",
  श: "sh", ष: "sh", स: "s", ह: "h",
};
// A dot below (nukta) changes the sound.
const DOTTED: Record<string, string> = { क: "q", ख: "kh", ग: "g", ज: "z", ड: "d", ढ: "dh", फ: "f" };
const VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "i", उ: "u", ऊ: "oo", ऋ: "ri", ऍ: "e", ए: "e", ऐ: "ai", ऑ: "o", ओ: "o", औ: "au",
};
const SIGNS: Record<string, string> = {
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "oo", "ृ": "ri", "ॅ": "e", "े": "e", "ै": "ai", "ॉ": "o", "ो": "o", "ौ": "au",
};
const NUKTA = "़";
const VIRAMA = "्";
const NASALS = new Set(["ँ", "ं"]);

interface Syllable {
  consonant: string;
  letter: string;
  vowel: string;
  /** The vowel is the unwritten "a", which Hindi often leaves unspoken. */
  inherent: boolean;
  tail: string;
}

function romanizeWord(word: string): string {
  const known = WORDS[word];
  if (known) return known;

  const parts: Syllable[] = [];
  // NFD splits the single-code-point dotted letters into letter plus nukta.
  for (const char of word.normalize("NFD")) {
    const last = parts[parts.length - 1];
    if (CONSONANTS[char]) parts.push({ consonant: CONSONANTS[char], letter: char, vowel: "a", inherent: true, tail: "" });
    else if (VOWELS[char]) parts.push({ consonant: "", letter: char, vowel: VOWELS[char], inherent: false, tail: "" });
    else if (char >= "०" && char <= "९") parts.push({ consonant: String(char.charCodeAt(0) - 0x966), letter: char, vowel: "", inherent: false, tail: "" });
    else if (!last) continue;
    else if (char === NUKTA) last.consonant = DOTTED[last.letter] ?? last.consonant;
    else if (char === VIRAMA) Object.assign(last, { vowel: "", inherent: false });
    else if (SIGNS[char]) Object.assign(last, { vowel: SIGNS[char], inherent: false });
    else if (NASALS.has(char)) last.tail = "n";
    else if (char === "ः") last.tail = "h";
  }

  // Drop unspoken vowels, working from the end of the word.
  for (let i = parts.length - 1; i > 0; i--) {
    const part = parts[i];
    if (!part.inherent || part.tail) continue;
    const next = parts[i + 1];
    if (!next || (parts[i - 1].vowel && next.consonant && next.vowel)) part.vowel = "";
  }

  return parts
    .map((part, i) => {
      // "चाहिए" reads as "chahiye".
      const glide = part.letter === "ए" && i > 0 && parts[i - 1].vowel === "i" ? "y" : "";
      return glide + part.consonant + part.vowel + part.tail;
    })
    .join("");
}

/** Converts any Devanagari in `text` to English letters and leaves the rest as it is. */
export function romanize(text: string): string {
  const converted = text.replace(/[।॥]/g, ".").replace(/[ऀ-ॿ‌‍]+/g, romanizeWord);
  return converted.charAt(0).toUpperCase() + converted.slice(1);
}

export const hasDevanagari = (text: string) => /[ऀ-ॿ]/.test(text);

/** The English-letter form of a phrase, preferring a spelling that was supplied. */
export const inEnglish = (phrase: { hindi: string; hinglish: string }) => phrase.hinglish || romanize(phrase.hindi);
