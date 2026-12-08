---
name: crossword-url
description: Encode a crossword grid and clues into a playable crossword.monster URL, or decode an existing crossword.monster share link back into a grid and clues.
---

# Crossword URL encoding

crossword.monster loads shared puzzles directly from the URL fragment (`https://crossword.monster/#<base64>`). No server call or account is required, and solver answers are never included in the URL.

## Payload format

The URL fragment (without the leading `#`) is standard base64 over a UTF-8 JSON array:

```json
[[pattern, rows, cols?], [number, text, direction], ...]
```

- `pattern`: Bit-packed grid string using the URL-safe 64-character alphabet `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_`.
- `rows`: Number of rows in the grid.
- `cols`: Number of columns. Omit `cols` when `cols === rows` (square grid).
- Each remaining element is a clue tuple `[number, text, direction]`, where `direction` is `"a"` for across or `"d"` for down.

## Packing the grid pattern

1. Traverse cells in row-major order (`row = 0..rows-1`, `col = 0..cols-1`). Emit `'1'` for a black cell and `'0'` for a white cell.
2. Pad the bit string on the right with `'0'` bits until its length is a multiple of 6.
3. Convert each 6-bit chunk (MSB first, `0..63`) to the character at that index in `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_`.

Cell numbers are computed automatically when decoding: a white cell gets the next sequential number starting at 1 if it starts an across word (leftmost cell or preceded by a black cell, with a white cell to its right) or a down word (topmost cell or preceded by a black cell above, with a white cell below).

## Decoding a link

1. Strip the leading `#` from the URL fragment and base64-decode it as UTF-8 JSON.
2. Read `[pattern, rows, cols]` from element `0`, defaulting `cols` to `rows`.
3. Map each character of `pattern` to its 6-bit binary index in `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_`, then read the first `rows * cols` bits in row-major order (`'1'` is black, `'0'` is white).
4. Read clues from the remaining elements (`"a"` maps to across, `"d"` maps to down).

## Example

For a 3x3 grid with a single black cell in the center (`. . .` / `. # .` / `. . .`):

- Row-major bits: `000010000` (padded to 12 bits: `000010` = `2` -> `C`, `000000` = `0` -> `A`), so `pattern` is `"CA"`.
- JSON payload:

```json
[["CA",3],[1,"Feline pet (3)","a"],[1,"Road vehicle (3)","d"],[2,"Unit of weight (3)","d"],[3,"Move quickly on foot (3)","a"]]
```

- Playable URL:

```text
https://crossword.monster/#W1siQ0EiLDNdLFsxLCJGZWxpbmUgcGV0ICgzKSIsImEiXSxbMSwiUm9hZCB2ZWhpY2xlICgzKSIsImQiXSxbMiwiVW5pdCBvZiB3ZWlnaHQgKDMpIiwiZCJdLFszLCJNb3ZlIHF1aWNrbHkgb24gZm9vdCAoMykiLCJhIl1d
```
