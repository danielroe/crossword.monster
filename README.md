# crossword.monster

> Scan, solve and share printed crosswords on your phone

<p align="center">
  <a href="https://crossword.monster/" target="_blank">
    <img width="1280" alt="Screenshot of crossword.monster, ready for a photo of a crossword" src="./test/browser/index.spec.ts-snapshots/home-page-1-linux.png">
  </a>
</p>

- [👉 &nbsp;Check it out](https://crossword.monster/)

Take a photo of a crossword, and crossword.monster turns it into a grid you can type into. If the scan misreads something, turn on the lens to see your photo under the selected cell, or fix the grid by hand. And you can send the puzzle to a friend as a link!

Everything happens in your browser. There's no account, and nothing is ever uploaded.

## Features

- Built on [Nuxt](https://nuxt.com/), generated as a static site
- Runs offline: a service worker precaches the generated site, so it keeps working without a connection
- Grid detection written from scratch, running in a [Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)
- Clue reading with [Tesseract.js](https://tesseract.projectnaptha.com/), plus a spelling check against [SCOWL](http://wordlist.aspell.net/) word lists
- [Tailwind CSS](https://tailwindcss.com/) and [VueUse](https://vueuse.org/)
- [Archivo](https://fonts.google.com/specimen/Archivo) and [Literata](https://fonts.google.com/specimen/Literata), served by [`@nuxt/fonts`](https://fonts.nuxt.com/)
- Social card and icons rendered with [Takumi](https://takumi.kane.tw)

## Try it out locally

You'll need Node.js (v22.22+, v24.15+ or v26+) and pnpm.

```bash
# clone the repository
git clone https://github.com/danielroe/crossword.monster.git
cd crossword.monster

# install dependencies
pnpm install

# serve in dev mode, with hot reload at localhost:3000
pnpm dev

# generate the static site into .output/public
pnpm build
```

### Tests

```bash
pnpm test:unit      # unit and component tests
pnpm test:types     # type check
pnpm test:browser   # Playwright, including the screenshot above
```

### Icons and social card

The social card and icons are drawn from the mark in `app/assets/crossword-monster.svg` and the colours in `app/assets/css/main.css`. If you change either, regenerate them:

```bash
pnpm og
pnpm icons
```

Each PNG records a hash of its inputs, so the tests will tell you if you forget.

## Credits

Clue spelling checks use word lists from [SCOWL](http://wordlist.aspell.net/), Copyright 2000-2016 by Kevin Atkinson, via [`wordlist-english`](https://github.com/jacksonrayhamilton/wordlist-english):

> Permission to use, copy, modify, distribute and sell these word lists, the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby granted without fee, provided that the above copyright notice appears in all copies and that both that copyright notice and this permission notice appear in supporting documentation. Kevin Atkinson makes no representations about the suitability of this array for any purpose. It is provided "as is" without express or implied warranty.

## License

Made with ❤️

Published under the MIT License.
