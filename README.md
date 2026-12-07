# crossword.monster - Crossword Scanner Web App

A web application that allows users to scan crossword puzzles from images. The app detects the grid structure, numbers, and clues to provide an interactive solving experience.

## Features

- **Image Upload**: Drag and drop, take a photo, or paste an image of a crossword puzzle
- **Grid Detection**: Automatically detects the crossword grid structure 
- **Number Recognition**: Identifies cell numbers and matches them with clues
- **Mobile-Friendly**: Optimized for both mobile and desktop experiences
- **Interactive Grid**: Navigate using touch, mouse, or keyboard

## Technologies Used

- **Nuxt.js**: Vue-based framework for server-side rendering and static site generation
- **Tailwind CSS**: Utility-first CSS framework for responsive design
- **VueUse**: Composables for file selection, drag and drop, focus tracking, and clipboard access
- **Web Workers**: Run the dependency-free grid detection pipeline off the main thread
- **Tesseract.js**: Optical character recognition for extracting text and numbers

## Getting Started

### Prerequisites

- Node.js (v22.22+, v24.15+, or v26+)
- pnpm

### Installation

```bash
# Clone the repository
git clone https://github.com/danielroe/crossword.monster.git
cd crossword.monster

# Install dependencies
pnpm install

# Start development server
pnpm dev
```

Visit http://localhost:3000 in your browser.

## How It Works

1. **Image Upload**: User uploads a photo of a crossword puzzle
2. **Grid Detection**: The app processes the image to detect the grid structure
3. **Number & Clue Extraction**: Uses OCR to identify cell numbers and associated clues
4. **Interactive Solving**: User can navigate and interact with the detected crossword grid

## Building for Production

```bash
# Generate the static site into .output/public
pnpm build
```

The social card and the icons are rendered with [Takumi](https://takumi.kane.tw) from the mark in `app/assets/crossword-monster.svg` and the colour tokens in `app/assets/css/main.css`. Regenerate them after changing either:

```bash
pnpm og
pnpm icons
```

Each PNG records a hash of its inputs, and the unit tests fail when one is out of date.

## License

MIT

Clue spelling checks use word lists from [SCOWL](http://wordlist.aspell.net/), Copyright 2000-2016 by Kevin Atkinson, via [`wordlist-english`](https://github.com/jacksonrayhamilton/wordlist-english):

> Permission to use, copy, modify, distribute and sell these word lists, the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby granted without fee, provided that the above copyright notice appears in all copies and that both that copyright notice and this permission notice appear in supporting documentation. Kevin Atkinson makes no representations about the suitability of this array for any purpose. It is provided "as is" without express or implied warranty.
