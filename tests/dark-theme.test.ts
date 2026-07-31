import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const root = process.cwd()

describe('dark theme system', () => {
  it('defines .dark token block and canvas surfaces', () => {
    const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8')
    expect(css).toContain('.dark {')
    expect(css).toContain('.dark .app-main-surface')
    expect(css).toContain('--card-glass:')
    expect(css).toContain('.dark .kpi-cash')
    expect(css).toContain('.dark .stat-teal')
    expect(css).toContain('color-scheme')
  })

  it('has theme helper and FOUC-safe boot script', () => {
    const theme = fs.readFileSync(path.join(root, 'src/lib/theme.ts'), 'utf8')
    expect(theme).toContain("ThemeMode = 'light' | 'dark' | 'system'")
    expect(theme).toContain('applyTheme')
    expect(theme).toContain('kafe-theme')

    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    expect(html).toContain('kafe-theme')
    expect(html).toContain("classList.toggle('dark'")
  })

  it('Settings and TopBar expose theme controls', () => {
    const settings = fs.readFileSync(path.join(root, 'src/pages/SettingsPage.tsx'), 'utf8')
    expect(settings).toContain('Görünüm')
    expect(settings).toContain("id: 'dark'")
    expect(settings).toContain('ui.theme')

    const top = fs.readFileSync(path.join(root, 'src/components/layout/TopBar.tsx'), 'utf8')
    expect(top).toContain('useTheme')
    expect(top).toContain('toggle')
  })

  it('cards and stat cards use theme-aware surfaces', () => {
    const card = fs.readFileSync(path.join(root, 'src/components/ui/card.tsx'), 'utf8')
    expect(card).toContain('card-glass')

    const stat = fs.readFileSync(path.join(root, 'src/components/ui/stat-card.tsx'), 'utf8')
    expect(stat).toContain('stat-${tone}')
    expect(stat).toContain('stat-icon')
  })

  it('tailwind darkMode is class-based', () => {
    const tw = fs.readFileSync(path.join(root, 'tailwind.config.cjs'), 'utf8')
    expect(tw).toContain("darkMode: ['class']")
    expect(tw).toContain('var(--shadow-soft)')
  })
})
