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
- **OpenCV.js**: Computer vision library for image processing and grid detection
- **Tesseract.js**: Optical character recognition for extracting text and numbers

## Getting Started

### Prerequisites

- Node.js (v20 or higher)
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
# Generate static files
pnpm generate

# Build for production
pnpm build
```

## License

MIT
