import { access, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const publicDir = resolve(process.cwd(), 'public')
const siteOrigin = 'https://crossword.monster'

const urnComponent = `(?:[a-zA-Z0-9._~!$&'()*+,;=@/-]|%[0-9a-fA-F]{2})+`
const ardUrnPattern = new RegExp(`^urn:air:[a-zA-Z0-9.-]+:${urnComponent}(?::${urnComponent})?$`)

const standardArdMediaTypes = new Set([
  'application/ai-catalog+json',
  'application/agent-card+json',
  'application/a2a-agent-card+json',
  'application/mcp-server-card+json',
  'application/agent-skills+json',
  'application/agent-skills+md',
  'application/agent-skills+zip',
  'application/agent-skills+gzip',
  'text/markdown; profile="urn:air:agent-skills"',
  'application/agent-plugins+zip',
  'application/agent-plugins+gzip',
  'application/ai-registry',
  'application/ai-registry+json',
])

async function expectPublicPathExists(url: string) {
  const { origin, pathname } = new URL(url)
  if (origin !== siteOrigin || pathname === '/') return
  await expect(access(resolve(publicDir, pathname.slice(1)))).resolves.toBeUndefined()
}

describe('agent discovery assets', () => {
  it('ships a valid llms.txt whose local links exist', async () => {
    const content = await readFile(resolve(publicDir, 'llms.txt'), 'utf-8')
    expect(content.length).toBeGreaterThanOrEqual(50)
    expect(content).toMatch(/^[^\S\r\n]*#[^\S\r\n]+.+/m)
    expect(content).not.toMatch(/^\s*<(!doctype\s+html|html)\b/i)

    const links = [...content.matchAll(/\[[^[\]\r\n]+\]\(([^)\r\n]+)\)/g)].map(match => match[1]!)
    expect(links.length).toBeGreaterThan(0)
    for (const url of links) {
      await expectPublicPathExists(url)
    }
  })

  it('ships a conformant ARD manifest at /.well-known/ard.json', async () => {
    const raw = await readFile(resolve(publicDir, '.well-known/ard.json'), 'utf-8')
    const manifest = JSON.parse(raw) as { entries?: Array<Record<string, unknown>>, collections?: unknown }

    expect(manifest.collections).toBeUndefined()
    expect(Array.isArray(manifest.entries)).toBe(true)
    expect(manifest.entries!.length).toBeGreaterThan(0)

    for (const entry of manifest.entries!) {
      expect(entry.identifier).toMatch(ardUrnPattern)
      expect(typeof entry.displayName).toBe('string')
      expect((entry.displayName as string).length).toBeGreaterThan(0)
      expect(standardArdMediaTypes.has(entry.type as string)).toBe(true)

      const hasUrl = typeof entry.url === 'string'
      const hasData = typeof entry.data === 'object' && entry.data !== null
      expect(hasUrl !== hasData).toBe(true)

      const queries = entry.representativeQueries as string[]
      expect(Array.isArray(queries)).toBe(true)
      expect(queries.length).toBeGreaterThanOrEqual(2)
      expect(queries.length).toBeLessThanOrEqual(5)

      if (hasUrl) {
        await expectPublicPathExists(entry.url as string)
      }
    }
  })

  it('documents a working example URL in the crossword-url skill', async () => {
    const skill = await readFile(resolve(publicDir, 'skills/crossword-url/SKILL.md'), 'utf-8')
    expect(skill).toMatch(/^---\nname: crossword-url\ndescription: .+\n---/)

    const match = skill.match(/https:\/\/crossword\.monster\/(#[A-Za-z0-9+/=]+)/)
    expect(match).not.toBeNull()

    const decoded = getShareDataFromUrl(match![1]!)
    expect(decoded).not.toBeNull()
    expect(decoded!.grid.map(row => row.map(cell => cell.isBlack ? '#' : '.').join(''))).toEqual([
      '...',
      '.#.',
      '...',
    ])
    expect(decoded!.clues).toEqual([
      { number: 1, text: 'Feline pet (3)', direction: 'across' },
      { number: 1, text: 'Road vehicle (3)', direction: 'down' },
      { number: 2, text: 'Unit of weight (3)', direction: 'down' },
      { number: 3, text: 'Move quickly on foot (3)', direction: 'across' },
    ])
  })
})
