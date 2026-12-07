import type { Point } from './geometry'
import type { GrayImage } from './image'

export interface Component {
  label: number
  /** Pixel count. */
  area: number
  minX: number
  maxX: number
  minY: number
  maxY: number
  touchesBorder: boolean
}

export interface Labelling {
  width: number
  labels: Int32Array
  components: Component[]
}

function find(parent: Int32Array, x: number) {
  let root = x
  while (parent[root] !== root) root = parent[root]!
  while (parent[x] !== root) {
    const next = parent[x]!
    parent[x] = root
    x = next
  }
  return root
}

function merge(parent: Int32Array, label: number, neighbour: number) {
  if (!neighbour) return label
  if (!label) return neighbour
  if (neighbour !== label) {
    const ra = find(parent, label)
    const rb = find(parent, neighbour)
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb)
  }
  return label
}

/**
 * Labels connected regions of pixels equal to `value`. Labels start at 1;
 * 0 marks pixels of other values.
 */
export function labelComponents(image: GrayImage, value: number, connectivity: 4 | 8): Labelling {
  const { width, height, data } = image
  const labels = new Int32Array(width * height)
  const parent = new Int32Array(Math.ceil((width * height) / 2) + height + 2)
  let next = 1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (data[i] !== value) continue
      let label = x > 0 ? labels[i - 1]! : 0
      if (y > 0) {
        label = merge(parent, label, labels[i - width]!)
        if (connectivity === 8) {
          if (x > 0) label = merge(parent, label, labels[i - width - 1]!)
          if (x < width - 1) label = merge(parent, label, labels[i - width + 1]!)
        }
      }
      if (!label) {
        label = next++
        parent[label] = label
      }
      labels[i] = label
    }
  }

  const compact = new Int32Array(next)
  const components: Component[] = []
  for (let l = 1; l < next; l++) {
    const root = find(parent, l)
    if (root === l) {
      compact[l] = components.length + 1
      components.push({ label: components.length + 1, area: 0, minX: width, maxX: -1, minY: height, maxY: -1, touchesBorder: false })
    }
  }
  for (let l = 1; l < next; l++) compact[l] = compact[find(parent, l)]!

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (!labels[i]) continue
      const label = compact[labels[i]!]!
      labels[i] = label
      const c = components[label - 1]!
      c.area++
      if (x < c.minX) c.minX = x
      if (x > c.maxX) c.maxX = x
      if (y < c.minY) c.minY = y
      if (y > c.maxY) c.maxY = y
    }
  }
  for (const c of components) {
    c.touchesBorder = c.minX === 0 || c.minY === 0 || c.maxX === width - 1 || c.maxY === height - 1
  }
  return { width, labels, components }
}

const STEPS: Point[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]

/** Pixel centres along the outer boundary of a component, traced clockwise. */
export function outerContour({ width, labels }: Labelling, component: Component): Point[] {
  const height = labels.length / width
  const { label } = component
  let x = component.minX
  const y0 = component.minY
  while (labels[y0 * width + x] !== label) x++
  const start: Point = [x, y0]
  const contour: Point[] = [start]
  let [px, py] = start
  let dir = 0
  for (let guard = 0; guard < 4 * component.area + 8; guard++) {
    let moved = false
    for (let k = 0; k < 8; k++) {
      const d = (dir + 6 + k) % 8
      const nx = px + STEPS[d]![0]
      const ny = py + STEPS[d]![1]
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || labels[ny * width + nx] !== label) continue
      if (px === start[0] && py === start[1] && contour.length > 2 && nx === contour[1]![0] && ny === contour[1]![1]) {
        contour.pop()
        return contour
      }
      px = nx
      py = ny
      dir = d
      moved = true
      break
    }
    if (!moved) return contour
    contour.push([px, py])
  }
  return contour
}
