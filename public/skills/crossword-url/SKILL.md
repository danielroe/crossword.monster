---
name: crossword-url
description: Encode a crossword grid and clues into a playable crossword.monster URL, or decode an existing crossword.monster share link back into a grid and clues.
---

# Crossword URL encoding

crossword.monster loads shared puzzles directly from the URL fragment (`https://crossword.monster/#<payload>`). No server call or account is required, and solver answers are never included in the URL.

The payload is the fragment without the leading `#`, encoded as base64url (alphabet `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_`) with no padding, over a bit stream read most significant bit first. The version field puts the first character in `I` to `P`, which also tells a puzzle link apart from a page anchor such as `#main`.

## Layout

| Field | Bits | Meaning |
| --- | --- | --- |
| version | 3 | `001` |
| flags | 2 | bit 1 set means the clue texts are raw deflate, bit 0 set means the clue list is every slot of the grid in order |
| rows | 6 | row count, `0` for an empty grid |
| square | 1 | set when the grid is square |
| cols | 6 | column count, present only when not square |
| body | uint | byte count of the grid, clue and text sections together |
| padding | to the next byte boundary | zeros |
| grid | `rows * cols` | row-major, `1` for a black cell and `0` for a white one |
| count | uint | number of clues, present only when flags bit 0 is clear |
| clues | see below | per clue: number step and direction, only when flags bit 0 is clear |
| padding | to the next byte boundary | zeros |
| texts | | every clue's UTF-8 text in clue order, separated by two zero bytes |

Per clue, in order:

| Field | Bits | Meaning |
| --- | --- | --- |
| step | 1 | `1` means the clue number is the previous number plus one, `0` is followed by `uint(zigzag(number - previousNumber))`. Absent when flags bit 0 is set |
| direction | 1 | `0` across, `1` down. Absent when flags bit 0 is set |

The first clue's step is relative to a previous number of `0`.

`uint(n)`: `0` and 2 bits for n below 4, `10` and 4 bits for n - 4 below 16, `110` and 7 bits for n - 20 below 128, `111` and 16 bits beyond that.

`zigzag(v)`: `2v` when v is not negative, `-2v - 1` when it is.

With flags bit 1 set, the `texts` section is a raw deflate stream (RFC 1951) holding that same separated text. Its length is whatever is left of the body after the padding. The last payload character may carry up to five bits of zero padding. Whichever of the raw and deflated text encodings is shorter is the one written, so the texts of a small puzzle are usually stored raw.

A clue text that contains a zero byte is written with a `1` after it, so `00 00` separates two clues and `00 01` is a literal zero byte inside one.

Cell numbers are computed when decoding. A white cell gets the next sequential number starting at 1 if it starts an across word (leftmost cell, or preceded by a black cell with a white cell to its right) or a down word (topmost cell, or preceded by a black cell above with a white cell below). Read the grid row by row, and each numbered cell adds its across slot then its down slot. With flags bit 0 set, that slot list is used as the clue list, giving the clue count and each clue's number and direction.

## Decoding a link

1. Strip the leading `#`, map each character to its 6-bit index in the base64url alphabet, and read the header from the resulting bit stream.
2. Skip to the next byte boundary. Everything after it is the body, and its byte count must match the header's `body` field.
3. Read `rows * cols` grid bits. Number the grid cells, then read the clue count, and each clue's number step and direction. When flags bit 0 is set, take the clue count, numbers and directions from the slot list instead.
4. Skip to the next byte boundary, inflate the rest of the body if flags bit 1 is set, then split it on the separators into the clue texts.

## Example

For a 3x3 grid with a single black cell in the center (`. . .` / `. # .` / `. . .`), with one across clue and three down clues:

```text
https://crossword.monster/#OHzECABzS83JzEtVKEgtUdAw1mRgCMpPTFEoS83ITM5JhYiE5mWWKOSnKZSnZqZnQFX55pelKhSWZiZn51Qq5OcppOXng2UA
```

That decodes to a `3 x 3` grid (rows `...`, `.#.`, `...`) and the clues:

- 1 across, `Feline pet (3)`
- 1 down, `Road vehicle (3)`
- 2 down, `Unit of weight (3)`
- 3 across, `Move quickly on foot (3)`
