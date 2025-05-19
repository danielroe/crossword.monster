<script setup lang="ts">
import { createWorker } from 'tesseract.js'
import * as _cv from 'opencv-ts'

const cv = _cv.default

const props = defineProps<{
  imageData: string
}>()

const emit = defineEmits<{
  processed: [result: ProcessedCrossword]
  error: [message: string]
  processing: [status: boolean]
}>()

interface Cell {
  row: number
  col: number
  number?: number
  isBlack: boolean
  value?: string
}

interface Clue {
  number: number
  text: string
  direction: 'across' | 'down'
}

interface ProcessedCrossword {
  grid: Cell[][]
  clues: Clue[]
  imageData: string
}

const isProcessing = ref(false)
const progressMessage = ref('')

async function processImage(imageData: string) {
  if (!imageData) return

  isProcessing.value = true
  emit('processing', true)

  try {
    progressMessage.value = 'Loading image...'

    // Make sure OpenCV is available
    if (!cv) {
      throw new Error('OpenCV is not available')
    }

    // Load image into OpenCV
    const img = await loadImage(imageData)
    const src = cv.imread(img)

    // Process image to detect grid
    progressMessage.value = 'Detecting crossword grid...'
    const gridResult = await detectGrid(src)

    if (!gridResult.success) {
      throw new Error('Could not detect crossword grid')
    }

    // Extract grid cells
    progressMessage.value = 'Extracting grid cells...'
    const cells = extractGridCells(gridResult.grid, src)

    // Detect cell numbers
    progressMessage.value = 'Detecting cell numbers...'
    const numberedCells = assignCellNumbers(cells)

    // Extract clues using OCR
    progressMessage.value = 'Extracting clues...'
    const clues = await extractClues(imageData)

    // Create final result
    const result: ProcessedCrossword = {
      grid: numberedCells,
      clues: clues,
      imageData: imageData,
    }

    console.log('Final result:', result)

    emit('processed', result)
  }
  catch (error) {
    console.error('Error processing crossword:', error)
    emit('error', (error as Error).message || 'Failed to process crossword image')
  }
  finally {
    isProcessing.value = false
    emit('processing', false)
    progressMessage.value = ''
  }
}

defineExpose({
  processImage,
})

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.src = src
  })
}

interface Grid {
  x: number
  y: number
  width: number
  height: number
}

async function detectGrid(src: _cv.Mat): Promise<{ success: true, grid: Grid } | { success: false, grid?: undefined }> {
  // This is a simplified placeholder for grid detection
  // In a real implementation, this would use more complex CV techniques

  try {
    // Convert to grayscale
    const gray = new cv.Mat()
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)

    // Apply blur and adaptive threshold
    const blurred = new cv.Mat()
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, 0)

    const thresh = new cv.Mat()
    cv.adaptiveThreshold(
      blurred,
      thresh,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY_INV,
      11,
      2,
    )

    // Find contours
    const contours = new cv.MatVector()
    const hierarchy = new cv.Mat()
    cv.findContours(
      thresh,
      contours,
      hierarchy,
      cv.RETR_EXTERNAL,
      cv.CHAIN_APPROX_SIMPLE,
    )

    // Find the largest square/rectangular contour
    let maxArea = 0
    let gridContourIdx = -1

    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i)
      const area = cv.contourArea(contour)

      if (area > maxArea) {
        const perimeter = cv.arcLength(contour, true)
        const approx = new cv.Mat()
        cv.approxPolyDP(contour, approx, 0.02 * perimeter, true)

        // Check if it's roughly a rectangle (4 points) or has reasonable number of points
        if (approx.rows >= 4 && approx.rows <= 8) {
          maxArea = area
          gridContourIdx = i
        }

        approx.delete()
      }
    }

    if (gridContourIdx === -1) {
      // Clean up
      gray.delete()
      blurred.delete()
      thresh.delete()
      contours.delete()
      hierarchy.delete()

      return { success: false }
    }

    const gridContour = contours.get(gridContourIdx)

    // Get bounding rectangle
    const rect = cv.boundingRect(gridContour)

    // Clean up
    gray.delete()
    blurred.delete()
    thresh.delete()
    contours.delete()
    hierarchy.delete()

    return {
      success: true,
      grid: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
    }
  }
  catch (error) {
    console.error('Error in grid detection:', error)
    return { success: false }
  }
}

function extractGridCells(grid: Grid, src: _cv.Mat) {
  // Instead of assuming a fixed grid size, let's detect it from the image
  try {
    // Create a grayscale version for processing
    const gray = new cv.Mat()
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)

    // Crop to the detected grid area
    const gridROI = gray.roi(new cv.Rect(grid.x, grid.y, grid.width, grid.height))

    // Apply threshold to clearly separate grid lines
    const thresh = new cv.Mat()
    cv.adaptiveThreshold(
      gridROI,
      thresh,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY_INV,
      11,
      2,
    )

    // Find horizontal and vertical lines using morphological operations
    const horizontalKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(thresh.cols / 8, 1), new cv.Point(-1, -1))
    const verticalKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(1, thresh.rows / 8), new cv.Point(-1, -1))

    const horizontalLines = new cv.Mat()
    const verticalLines = new cv.Mat()

    cv.morphologyEx(thresh, horizontalLines, cv.MORPH_OPEN, horizontalKernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, new cv.Scalar())
    cv.morphologyEx(thresh, verticalLines, cv.MORPH_OPEN, verticalKernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, new cv.Scalar())

    // Find contours for horizontal and vertical lines
    const hContours = new cv.MatVector()
    const vContours = new cv.MatVector()
    const hHierarchy = new cv.Mat()
    const vHierarchy = new cv.Mat()

    cv.findContours(horizontalLines, hContours, hHierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    cv.findContours(verticalLines, vContours, vHierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)

    // Get positions of horizontal and vertical lines
    const horizontalPositions: number[] = []
    const verticalPositions: number[] = []

    for (let i = 0; i < hContours.size(); i++) {
      const rect = cv.boundingRect(hContours.get(i))
      horizontalPositions.push(rect.y + rect.height / 2)
    }

    for (let i = 0; i < vContours.size(); i++) {
      const rect = cv.boundingRect(vContours.get(i))
      verticalPositions.push(rect.x + rect.width / 2)
    }

    // Sort positions
    horizontalPositions.sort((a, b) => a - b)
    verticalPositions.sort((a, b) => a - b)

    // Filter out duplicate or very close lines (within 5 pixels)
    const uniqueHorizontal = [horizontalPositions[0]]
    const uniqueVertical = [verticalPositions[0]]

    for (let i = 1; i < horizontalPositions.length; i++) {
      if (horizontalPositions[i]! - uniqueHorizontal[uniqueHorizontal.length - 1]! > 5) {
        uniqueHorizontal.push(horizontalPositions[i])
      }
    }

    for (let i = 1; i < verticalPositions.length; i++) {
      if (verticalPositions[i]! - uniqueVertical[uniqueVertical.length - 1]! > 5) {
        uniqueVertical.push(verticalPositions[i])
      }
    }

    // The number of rows and columns is one more than the number of lines
    const gridRows = uniqueHorizontal.length - 1
    const gridCols = uniqueVertical.length - 1

    console.log(`Detected grid size: ${gridRows}x${gridCols}`)

    // If detection failed or gave unreasonable results, fall back to common sizes
    let finalRows = gridRows
    let finalCols = gridCols

    if (gridRows < 3 || gridRows > 21 || gridCols < 3 || gridCols > 21) {
      console.warn('Grid size detection failed, falling back to default 15x15')
      finalRows = finalCols = 15
    }

    // Calculate cell dimensions
    const cellHeight = grid.height / finalRows
    const cellWidth = grid.width / finalCols

    // Clean up temporary matrices
    gray.delete()
    gridROI.delete()
    thresh.delete()
    horizontalLines.delete()
    verticalLines.delete()
    horizontalKernel.delete()
    verticalKernel.delete()
    hContours.delete()
    vContours.delete()
    hHierarchy.delete()
    vHierarchy.delete()

    // Create the grid of cells
    const cells: Cell[][] = []

    for (let row = 0; row < finalRows; row++) {
      const cellRow = cells[row] = [] as Cell[]

      for (let col = 0; col < finalCols; col++) {
        // Get region of the image for this cell
        const cellRect = new cv.Rect(
          grid.x + col * cellWidth,
          grid.y + row * cellHeight,
          cellWidth,
          cellHeight,
        )

        const cellROI = src.roi(cellRect)

        // Check if the cell is black by analyzing its center area
        // This is more reliable than taking the mean of the entire cell
        const centerWidth = cellWidth * 0.6
        const centerHeight = cellHeight * 0.6
        const centerX = (cellWidth - centerWidth) / 2
        const centerY = (cellHeight - centerHeight) / 2

        const centerRect = new cv.Rect(centerX, centerY, centerWidth, centerHeight)
        const centerROI = cellROI.roi(centerRect)

        const mean = cv.mean(centerROI)
        // Adjust threshold for better detection of black cells
        const isBlack = mean[0] < 100 // Lower threshold to better detect black

        cellRow[col] = {
          row,
          col,
          isBlack,
        }

        centerROI.delete()
        cellROI.delete()
      }
    }

    return cells
  }
  catch (error) {
    console.error('Error in grid cell extraction:', error)

    // Fallback to a standard grid if detection fails
    const gridSize = 15 // Default size
    const cellWidth = grid.width / gridSize
    const cellHeight = grid.height / gridSize
    const cells: Cell[][] = []

    for (let row = 0; row < gridSize; row++) {
      const cellRow = cells[row] = [] as Cell[]

      for (let col = 0; col < gridSize; col++) {
        const cellRect = new cv.Rect(
          grid.x + col * cellWidth,
          grid.y + row * cellHeight,
          cellWidth,
          cellHeight,
        )

        const cellROI = src.roi(cellRect)
        const mean = cv.mean(cellROI)
        const isBlack = mean[0] < 128

        cellRow[col] = {
          row,
          col,
          isBlack,
        }

        cellROI.delete()
      }
    }

    return cells
  }
}

async function extractClues(imageData: string) {
  const worker = await tesseractWorkerPromise

  try {
    const img = await loadImage(imageData)
    const detectedClues: Clue[] = []

    // We'll check multiple regions around the grid where clues might appear
    const regions = [
      // Bottom half
      { name: 'bottom', x: 0, y: img.height / 2, width: img.width, height: img.height / 2 },
      // Left side
      { name: 'left', x: 0, y: 0, width: img.width * 0.3, height: img.height },
      // Right side
      { name: 'right', x: img.width * 0.7, y: 0, width: img.width * 0.3, height: img.height },
    ]

    console.log('Searching for clues in multiple regions...')

    // Check each region for clues
    for (const region of regions) {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!

      canvas.width = region.width
      canvas.height = region.height

      // Draw the region to the canvas
      ctx.drawImage(img, region.x, region.y, region.width, region.height, 0, 0, canvas.width, canvas.height)

      // Convert to data URL for Tesseract
      const regionImageData = canvas.toDataURL('image/png')

      // Perform OCR on the region
      console.log(`Running OCR on ${region.name} region...`)
      const result = await worker.recognize(regionImageData)
      const extractedText = result.data.text

      console.log(`OCR result from ${region.name} region:`, extractedText.substring(0, 100) + '...')

      // Extract clues from the OCR text
      const regionClues = parseCluesText(extractedText)
      detectedClues.push(...regionClues)

      // If we found a substantial number of clues in this region, other regions
      // might be parts of the puzzle or unrelated content
      if (regionClues.length > 10) {
        console.log(`Found ${regionClues.length} clues in ${region.name} region, this may be the main clues section`)
      }
    }

    // If no clues found, try once more with the whole image (lower resolution)
    if (detectedClues.length === 0) {
      console.log('No clues found in specific regions, trying whole image...')

      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!

      // Resize to a reasonable dimension to speed up OCR
      const maxDimension = 1000
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height))

      canvas.width = img.width * scale
      canvas.height = img.height * scale

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

      // Convert to data URL for Tesseract
      const fullImageData = canvas.toDataURL('image/png')

      // Perform OCR on the entire image
      const result = await worker.recognize(fullImageData)
      const extractedText = result.data.text

      // Extract clues from the OCR text
      const wholeImageClues = parseCluesText(extractedText)
      detectedClues.push(...wholeImageClues)
    }

    // Remove duplicates (by number and direction)
    const uniqueClues: Clue[] = []
    const seen = new Set()

    for (const clue of detectedClues) {
      const key = `${clue.number}-${clue.direction}`
      if (!seen.has(key)) {
        seen.add(key)
        uniqueClues.push(clue)
      }
    }

    console.log(`Found ${uniqueClues.length} unique clues after processing`)

    // Sort clues by number and direction (across first, then down)
    uniqueClues.sort((a, b) => {
      if (a.direction !== b.direction) {
        return a.direction === 'across' ? -1 : 1
      }
      return a.number - b.number
    })

    return uniqueClues
  }
  catch (error) {
    console.error('Error extracting clues:', error)
    return [] // Return empty array if extraction fails
  }
}

// Helper function to parse clues from OCR text with support for various formats
function parseCluesText(text: string): Clue[] {
  const clues: Clue[] = []

  // First, try to identify if the text has section headers for Across and Down clues
  const acrossHeaderMatch = /\b(?:ACROSS|Across)\b/i.exec(text)
  const downHeaderMatch = /\b(?:DOWN|Down)\b/i.exec(text)

  // If we found section headers, process sections separately
  if (acrossHeaderMatch && downHeaderMatch) {
    // Process Across section
    const acrossSection = text.substring(
      acrossHeaderMatch.index,
      downHeaderMatch.index,
    )
    processClueSection(acrossSection, 'across', clues)

    // Process Down section
    const downSection = text.substring(downHeaderMatch.index)
    processClueSection(downSection, 'down', clues)
  }
  else {
    // No clear sections, try to detect direction in each line
    processClueSection(text, null, clues)
  }

  return clues
}

// Process a section of text for clues
function processClueSection(text: string, defaultDirection: 'across' | 'down' | null, clues: Clue[]) {
  // Split the text into lines
  const lines = text.split('\n')

  // Process each line
  for (const line of lines) {
    // Various regex patterns to match different clue formats:

    // Pattern 1: "1. Across: First clue" or "1 Across: First clue"
    const pattern1 = /(\d+)[.\s]*(?:(A(?:cross)?|D(?:own)?):?\s+)(.+)/i

    // Pattern 2: "1. First clue" (if we know the section direction)
    const pattern2 = /(\d+)[.\s]+(.*)/

    // Pattern 3: "1A. First clue" or "1D. First clue"
    const pattern3 = /(\d+)\s*([AD])[.\s]+(.+)/i

    let match: RegExpExecArray | null = null
    let number: number = 0
    let direction: 'across' | 'down' = defaultDirection || 'across'
    let text: string = ''

    // Try different patterns
    if ((match = pattern1.exec(line)) !== null) {
      number = parseInt(match[1])
      direction = match[2].toLowerCase().startsWith('a') ? 'across' : 'down'
      text = match[3].trim()
    }
    else if (defaultDirection && (match = pattern2.exec(line)) !== null) {
      number = parseInt(match[1])
      text = match[2].trim()
      direction = defaultDirection
    }
    else if ((match = pattern3.exec(line)) !== null) {
      number = parseInt(match[1])
      direction = match[2].toLowerCase() === 'a' ? 'across' : 'down'
      text = match[3].trim()
    }

    // If we found a match and have valid data, add the clue
    if (match && number > 0 && text.length > 0) {
      clues.push({
        number,
        text,
        direction,
      })
    }
  }
}

// Watch for imageData changes and process the image
watch(() => props.imageData, (newImageData) => {
  if (newImageData) {
    processImage(newImageData)
  }
}, { immediate: true })

let tesseractWorkerPromise: Promise<Tesseract.Worker>

onMounted(async () => {
  tesseractWorkerPromise = createWorker('eng')
})

// Cleanup on component unmount
onUnmounted(async () => {
  tesseractWorkerPromise?.then(r => r.terminate())
})
</script>

<template>
  <div
    v-if="isProcessing"
    class="mt-4 p-4 bg-orange-50 rounded-lg"
  >
    <div class="flex items-center">
      <div class="mr-3">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          class="text-orange-500"
        ><!-- Icon from SVG Spinners by Utkarsh Verma - https://github.com/n3r4zzurr0/svg-spinners/blob/main/LICENSE --><rect
          width="10"
          height="10"
          x="1"
          y="1"
          fill="currentColor"
          rx="1"
        ><animate
          id="svgSpinnersBlocksShuffle20"
          fill="freeze"
          attributeName="x"
          begin="0;svgSpinnersBlocksShuffle27.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle21"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle24.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle22"
          fill="freeze"
          attributeName="x"
          begin="svgSpinnersBlocksShuffle25.end"
          dur="0.2s"
          values="13;1"
        /><animate
          id="svgSpinnersBlocksShuffle23"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle26.end"
          dur="0.2s"
          values="13;1"
        /></rect><rect
          width="10"
          height="10"
          x="1"
          y="13"
          fill="currentColor"
          rx="1"
        ><animate
          id="svgSpinnersBlocksShuffle24"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle20.end"
          dur="0.2s"
          values="13;1"
        /><animate
          id="svgSpinnersBlocksShuffle25"
          fill="freeze"
          attributeName="x"
          begin="svgSpinnersBlocksShuffle21.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle26"
          fill="freeze"
          attributeName="y"
          begin="svgSpinnersBlocksShuffle22.end"
          dur="0.2s"
          values="1;13"
        /><animate
          id="svgSpinnersBlocksShuffle27"
          fill="freeze"
          attributeName="x"
          begin="svgSpinnersBlocksShuffle23.end"
          dur="0.2s"
          values="13;1"
        /></rect></svg>
      </div>
      <p class="text-sm text-orange-700">
        {{ progressMessage }}
      </p>
    </div>
  </div>
</template>
