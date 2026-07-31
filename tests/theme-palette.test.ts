/**
 * Theme palette regression — eski bej/kahverengi hex'ler kaynakta kalmamalı.
 */
import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const FORBIDDEN = [
  '#FAF6F0',
  '#F5EDE4',
  '#FBE7DF',
  '#EADFD4',
  '#5B3827',
  '#D96C47',
  '#E3A34A',
  '#719276',
  '#79685F',
  '#F0E8DE',
  '#FFF1D8',
  '#783E2B',
  '#355E3B',
  '#638B68',
  '#D76540',
  '#E5D6C8',
  '#FBE3D7'
]

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.(tsx?|css|cjs)$/.test(entry.name)) out.push(full)
  }
  return out
}

describe('modern theme palette', () => {
  it('removes warm beige/brown hexes from src and theme config', () => {
    const roots = [
      path.join(process.cwd(), 'src'),
      path.join(process.cwd(), 'tailwind.config.cjs'),
      path.join(process.cwd(), 'index.html')
    ]
    const files = roots.flatMap((r) =>
      fs.statSync(r).isDirectory() ? walk(r) : [r]
    )
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8')
      for (const hex of FORBIDDEN) {
        expect(text.toUpperCase(), `${path.relative(process.cwd(), file)} still has ${hex}`).not.toContain(
          hex.toUpperCase()
        )
      }
    }
  })

  it('defines navy-coral-sage tokens in CSS', () => {
    const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8')
    expect(css).toContain('--navy:')
    expect(css).toContain('--primary:')
    expect(css).toContain('--success:')
    expect(css).toContain('--sidebar:')
    expect(css).toContain('--apricot:')
  })
})
