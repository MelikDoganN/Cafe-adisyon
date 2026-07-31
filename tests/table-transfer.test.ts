import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  TABLE_TRANSFER_INACTIVE_MSG,
  TABLE_TRANSFER_OCCUPIED_MSG,
  TABLE_TRANSFER_SAME_MSG,
  buildTransferConfirmCopy,
  partitionTransferTargets,
  transferSuccessToast,
  validateTransferTarget
} from '../shared/table-transfer'

const root = process.cwd()

describe('table transfer validation', () => {
  const emptyTarget = {
    id: 't2',
    name: 'Bahçe 1',
    isActive: true,
    status: 'EMPTY',
    hasOpenOrder: false
  }

  it('allows open check to empty active table', () => {
    expect(
      validateTransferTarget({ sourceTableId: 't1', target: emptyTarget })
    ).toEqual({ ok: true })
  })

  it('blocks same table', () => {
    const r = validateTransferTarget({
      sourceTableId: 't2',
      target: emptyTarget
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe(TABLE_TRANSFER_SAME_MSG)
  })

  it('blocks occupied target with merge hint', () => {
    const r = validateTransferTarget({
      sourceTableId: 't1',
      target: { ...emptyTarget, hasOpenOrder: true, status: 'OCCUPIED' }
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe(TABLE_TRANSFER_OCCUPIED_MSG)
  })

  it('blocks inactive / passive table', () => {
    const inactive = validateTransferTarget({
      sourceTableId: 't1',
      target: { ...emptyTarget, isActive: false }
    })
    expect(inactive.ok).toBe(false)
    if (!inactive.ok) expect(inactive.error).toBe(TABLE_TRANSFER_INACTIVE_MSG)

    const statusInactive = validateTransferTarget({
      sourceTableId: 't1',
      target: { ...emptyTarget, status: 'INACTIVE' }
    })
    expect(statusInactive.ok).toBe(false)
    if (!statusInactive.ok) expect(statusInactive.error).toBe(TABLE_TRANSFER_INACTIVE_MSG)
  })

  it('partitions empty vs occupied excluding source', () => {
    const { empty, occupied } = partitionTransferTargets('src', [
      { id: 'src', name: 'Salon 1', isActive: true, status: 'OCCUPIED', hasOpenOrder: true },
      { id: 'a', name: 'Bahçe 1', isActive: true, status: 'EMPTY', hasOpenOrder: false },
      { id: 'b', name: 'Salon 2', isActive: true, status: 'OCCUPIED', hasOpenOrder: true },
      { id: 'c', name: 'Pasif', isActive: false, status: 'EMPTY', hasOpenOrder: false }
    ])
    expect(empty.map((t) => t.id)).toEqual(['a'])
    expect(occupied.map((t) => t.id)).toEqual(['b'])
  })

  it('builds confirm copy in Turkish', () => {
    const copy = buildTransferConfirmCopy({
      sourceName: 'Salon 3',
      targetName: 'Bahçe 2',
      itemCount: 4,
      totalLabel: '520,00 ₺'
    })
    expect(copy.title).toBe('Masa Taşınacak')
    expect(copy.lines).toContain('Kaynak: Salon 3')
    expect(copy.lines).toContain('Hedef: Bahçe 2')
    expect(copy.lines).toContain('Ürün: 4')
    expect(copy.lines).toContain('Toplam: 520,00 ₺')
    expect(copy.message).toBe('Salon 3 adisyonu Bahçe 2 masasına taşınacaktır.')
  })

  it('success toast names target table', () => {
    expect(transferSuccessToast('Bahçe 2')).toBe('Adisyon Bahçe 2 masasına taşındı')
  })
})

describe('table transfer service contracts', () => {
  const ordersSrc = fs.readFileSync(path.join(root, 'electron/main/services/orders.ts'), 'utf8')

  it('transfer runs in a single transaction and syncs occupancy', () => {
    expect(ordersSrc).toContain('export async function transferOrder')
    expect(ordersSrc).toContain('$transaction')
    expect(ordersSrc).toContain('syncTableOccupancy')
    expect(ordersSrc).toContain('transferInFlight')
  })

  it('moves parent/child family tableIds together', () => {
    expect(ordersSrc).toContain('parentOrderId')
    expect(ordersSrc).toContain('movedOrderIds')
    expect(ordersSrc).toMatch(/OR:\s*\[\s*\{\s*id:\s*rootId/)
  })

  it('preserves items/notes/discounts/payments by only updating tableId', () => {
    // Taşıma bloğunda sale/payment create yok
    const start = ordersSrc.indexOf('export async function transferOrder')
    const end = ordersSrc.indexOf('export async function mergeOrders')
    const body = ordersSrc.slice(start, end)
    expect(body).not.toContain('sale.create')
    expect(body).not.toContain('payment.create')
    expect(body).toContain("data: { tableId: target.id }")
    expect(body).toContain('beforeJson')
    expect(body).toContain('afterJson')
    expect(body).toContain('paidAmount')
    expect(body).toContain('discountAmount')
  })

  it('blocks occupied with merge message and same/inactive tables', () => {
    expect(ordersSrc).toContain('TABLE_TRANSFER_OCCUPIED_MSG')
    expect(ordersSrc).toContain('TABLE_TRANSFER_SAME_MSG')
    expect(ordersSrc).toContain('TABLE_TRANSFER_INACTIVE_MSG')
    expect(ordersSrc).toContain('validateTransferTarget')
  })

  it('errors return fail without throwing after writes — early fails use fail()', () => {
    expect(ordersSrc).toContain('return fail(TABLE_TRANSFER_OCCUPIED_MSG)')
    expect(ordersSrc).toContain('return fail(TABLE_TRANSFER_SAME_MSG)')
  })
})

describe('table transfer UI contracts', () => {
  it('OrderScreen Diğer menüsünde Masa Taşı var; QuickSale yok', () => {
    const orderUi = fs.readFileSync(path.join(root, 'src/pages/OrderScreen.tsx'), 'utf8')
    const quick = fs.readFileSync(path.join(root, 'src/pages/QuickSalePage.tsx'), 'utf8')
    expect(orderUi).toContain('Masa Taşı')
    expect(orderUi).toContain('TableTransferDialog')
    expect(orderUi).toContain('onTableMoved')
    expect(quick).not.toContain('Masa Taşı')
    expect(quick).not.toContain('TableTransferDialog')
  })

  it('transfer dialog lists empty/occupied and confirm flow', () => {
    const dlg = fs.readFileSync(path.join(root, 'src/components/TableTransferDialog.tsx'), 'utf8')
    expect(dlg).toContain('Uygun boş masalar')
    expect(dlg).toContain('Bu masada açık adisyon var')
    expect(dlg).toContain('Masayı Taşı')
    expect(dlg).toContain('Taşımayı Onayla')
    expect(dlg).toContain('buildTransferConfirmCopy')
    expect(dlg).toContain('orders.transfer')
  })

  it('preload exposes orders.transfer', () => {
    const preload = fs.readFileSync(path.join(root, 'electron/preload/index.ts'), 'utf8')
    expect(preload).toContain('transfer:')
    expect(preload).toContain('ORDERS_TRANSFER')
  })
})

describe('installer preserves userdata', () => {
  it('NSIS keeps app data and opens after finish', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      build: {
        appId: string
        productName: string
        nsis: Record<string, unknown>
        win: { target: Array<{ target: string; arch: string[] }> }
      }
    }
    expect(pkg.build.productName).toBe('Kafe Sanatt')
    expect(pkg.build.appId).toBe('com.kafesanatt.pos')
    expect(pkg.build.win.target[0].target).toBe('nsis')
    expect(pkg.build.win.target[0].arch).toContain('x64')
    expect(pkg.build.nsis.deleteAppDataOnUninstall).toBe(false)
    expect(pkg.build.nsis.runAfterFinish).toBe(true)
    expect(pkg.build.nsis.createDesktopShortcut).toBe(true)
    expect(pkg.build.nsis.allowToChangeInstallationDirectory).toBe(true)
  })
})
