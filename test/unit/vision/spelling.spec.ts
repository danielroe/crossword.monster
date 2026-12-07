import { beforeAll, describe, expect, it } from 'vitest'
import { correctLine, correctWord, loadDictionary } from '../../../app/vision/spelling'

let dictionary: Set<string>

beforeAll(async () => {
  dictionary = await loadDictionary()
})

const low = (text: string) => ({ text, confidence: 40 })

describe('correctWord', () => {
  it('should fix a single confused character in a low-confidence word', () => {
    expect(correctWord(low('goller'), dictionary, false)).toBe('golfer')
    expect(correctWord(low('Pojorative'), dictionary, true)).toBe('Pejorative')
  })

  it('should keep surrounding punctuation and possessives', () => {
    expect(correctWord(low('cbviously!”'), dictionary, false)).toBe('obviously!”')
    expect(correctWord(low('goller\'s'), dictionary, false)).toBe('golfer\'s')
  })

  it('should keep words read with high confidence', () => {
    expect(correctWord({ text: 'lego', confidence: 95 }, dictionary, false)).toBe('lego')
  })

  it('should keep capitalised words inside a clue', () => {
    expect(correctWord(low('Sealood'), dictionary, false)).toBe('Sealood')
    expect(correctWord(low('Sealood'), dictionary, true)).toBe('Seafood')
  })

  it('should keep words with no single correction', () => {
    expect(correctWord(low('haard'), dictionary, false)).toBe('haard')
    expect(correctWord(low('enfertanment'), dictionary, false)).toBe('enfertanment')
  })

  it('should keep short words, numbers and capitals', () => {
    expect(correctWord(low('wes'), dictionary, false)).toBe('wes')
    expect(correctWord(low('(4,5)'), dictionary, false)).toBe('(4,5)')
    expect(correctWord(low('NATO'), dictionary, false)).toBe('NATO')
  })
})

describe('correctLine', () => {
  it('should treat the first word and the word after a clue number as the start of a clue', () => {
    expect(correctLine([low('Pojorative'), { text: 'for', confidence: 96 }, low('Sealood')], dictionary))
      .toBe('Pejorative for Sealood')
    expect(correctLine([{ text: '9', confidence: 96 }, low('Foature'), { text: 'of', confidence: 96 }, low('Sealood?')], dictionary))
      .toBe('9 Feature of Sealood?')
  })
})
