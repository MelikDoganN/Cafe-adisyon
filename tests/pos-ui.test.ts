import { describe, expect, it } from 'vitest'
import {
  buildBulkTableNames,
  clampPageAfterDelete,
  FORBIDDEN_NAV_LABELS,
  isPinEnabledValue,
  NAV_GROUPS,
  NAV_LABELS,
  paginationSkip,
  pinSettingsShape,
  resolveHomeRedirect,
  sanitizeTableName,
  seedTableNamesForArea,
  setupAreasValid,
  totalSeedTables
} from '../shared/pos-ui'

describe('route redirects', () => {
  it('sends home and users routes to masalar', () => {
    expect(resolveHomeRedirect('/')).toBe('/masalar')
    expect(resolveHomeRedirect('/kullanicilar')).toBe('/masalar')
    expect(resolveHomeRedirect('/masalar')).toBe('/masalar')
  })

  it('hides removed nav labels', () => {
    for (const label of FORBIDDEN_NAV_LABELS) {
      expect(NAV_LABELS).not.toContain(label as never)
    }
  })

  it('keeps sidebar group order', () => {
    expect([...NAV_GROUPS]).toEqual(['Ana İşlemler', 'Yönetim', 'Finans', 'Sistem'])
  })
})

describe('table bulk naming', () => {
  it('creates Masa 1..5', () => {
    expect(buildBulkTableNames('Masa', 1, 5)).toEqual([
      'Masa 1',
      'Masa 2',
      'Masa 3',
      'Masa 4',
      'Masa 5'
    ])
  })

  it('rejects empty prefix and bad ranges', () => {
    expect(() => buildBulkTableNames('  ', 1, 3)).toThrow()
    expect(() => buildBulkTableNames('Masa', 5, 1)).toThrow()
  })
})

describe('table name sanitize', () => {
  it('trims and rejects blank', () => {
    expect(sanitizeTableName('  Masa 1  ')).toBe('Masa 1')
    expect(sanitizeTableName('   ')).toBeNull()
  })
})

describe('product pagination', () => {
  it('uses skip/take math', () => {
    expect(paginationSkip(1, 20)).toBe(0)
    expect(paginationSkip(3, 20)).toBe(40)
    expect(paginationSkip(2, 99)).toBe(20)
  })

  it('clamps page after last item deactivated', () => {
    expect(clampPageAfterDelete(5, 20, 20)).toBe(1)
    expect(clampPageAfterDelete(3, 41, 20)).toBe(3)
    expect(clampPageAfterDelete(3, 40, 20)).toBe(2)
  })
})

describe('setup areas', () => {
  it('requires at least one named area', () => {
    expect(setupAreasValid([{ name: 'Salon', tableCount: 10 }])).toBe(true)
    expect(setupAreasValid([{ name: '  ', tableCount: 5 }])).toBe(false)
  })
})

describe('setup seed tables', () => {
  it('names Masa 1..N per area count', () => {
    expect(seedTableNamesForArea(3)).toEqual(['Masa 1', 'Masa 2', 'Masa 3'])
    expect(seedTableNamesForArea(0)).toEqual([])
  })

  it('sums seeded tables across areas', () => {
    expect(
      totalSeedTables([
        { name: 'Salon', tableCount: 10 },
        { name: 'Bahçe', tableCount: 5 },
        { name: '  ', tableCount: 99 }
      ])
    ).toBe(15)
  })
})

describe('pin settings shape', () => {
  it('writes auth.pinEnabled as string bool', () => {
    expect(pinSettingsShape(true)).toEqual({ 'auth.pinEnabled': 'true' })
    expect(pinSettingsShape(false)).toEqual({ 'auth.pinEnabled': 'false' })
  })

  it('parses pin enabled flag', () => {
    expect(isPinEnabledValue('true')).toBe(true)
    expect(isPinEnabledValue('false')).toBe(false)
    expect(isPinEnabledValue(undefined)).toBe(false)
  })
})
