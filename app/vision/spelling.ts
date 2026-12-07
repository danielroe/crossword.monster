export interface OcrWord {
  text: string
  /** Tesseract's confidence in the reading, from 0 to 100. */
  confidence: number
}

/** Character pairs OCR commonly mistakes for each other in printed text. */
const CONFUSIONS: [string, string][] = [
  ['c', 'o'],
  ['c', 'e'],
  ['e', 'o'],
  ['a', 'e'],
  ['a', 'o'],
  ['l', 'f'],
  ['l', 'i'],
  ['l', '1'],
  ['i', '1'],
  ['f', 't'],
  ['h', 'b'],
  ['rn', 'm'],
  ['cl', 'd'],
  ['vv', 'w'],
  ['o', '0'],
  ['s', '5'],
]
const SWAPS = CONFUSIONS.flatMap(([a, b]) => [[a, b], [b, a]] as const)

/** Words read at or above this confidence are kept as read. */
const TRUSTED = 85

/** Loads the word list used to check OCR'd clue text. */
export async function loadDictionary(): Promise<Set<string>> {
  const lists = await Promise.all([
    import('wordlist-english/english-words-10.json'),
    import('wordlist-english/english-words-20.json'),
    import('wordlist-english/english-words-35.json'),
    import('wordlist-english/english-words-40.json'),
    import('wordlist-english/english-words-50.json'),
    import('wordlist-english/british-words-10.json'),
    import('wordlist-english/british-words-20.json'),
    import('wordlist-english/british-words-35.json'),
    import('wordlist-english/british-words-40.json'),
    import('wordlist-english/british-words-50.json'),
    import('wordlist-english/american-words-10.json'),
    import('wordlist-english/american-words-20.json'),
    import('wordlist-english/american-words-35.json'),
    import('wordlist-english/american-words-40.json'),
    import('wordlist-english/american-words-50.json'),
  ])
  return new Set(lists.flatMap(list => list.default).map(word => word.toLowerCase()))
}

function candidates(word: string, dictionary: Set<string>) {
  const found = new Set<string>()
  for (const [from, to] of SWAPS) {
    for (let at = word.indexOf(from); at !== -1; at = word.indexOf(from, at + 1)) {
      const next = word.slice(0, at) + to + word.slice(at + from.length)
      if (dictionary.has(next)) found.add(next)
    }
  }
  return [...found]
}

/**
 * Corrects a low-confidence word that is not in the dictionary but becomes
 * exactly one dictionary word with a single swap of commonly confused
 * characters. Capitalised words are left alone unless they start a clue,
 * since they are likely to be names.
 */
export function correctWord(word: OcrWord, dictionary: Set<string>, startsClue: boolean): string {
  const match = /^([^A-Za-z0-9]*)([A-Za-z0-9]+)(['’]s)?([^A-Za-z0-9]*)$/.exec(word.text)
  if (!match || word.confidence >= TRUSTED) return word.text
  const [, before = '', core = '', possessive = '', after = ''] = match
  const lower = core.toLowerCase()
  const capitalised = /^[A-Z]/.test(core)
  if (core.length < 4 || /^\d+$/.test(core) || dictionary.has(lower)) return word.text
  if (/[A-Z]/.test(core.slice(1)) || (capitalised && !startsClue)) return word.text
  const found = candidates(lower, dictionary)
  if (found.length !== 1) return word.text
  const fixed = capitalised ? found[0]!.charAt(0).toUpperCase() + found[0]!.slice(1) : found[0]!
  return `${before}${fixed}${possessive}${after}`
}

/** Joins a line's words, correcting likely misreads. */
export function correctLine(words: OcrWord[], dictionary: Set<string>): string {
  return words
    .map((word, k) => correctWord(word, dictionary, k === 0 || /^\d{1,3}[.:)]?$/.test(words[k - 1]!.text)))
    .join(' ')
}
