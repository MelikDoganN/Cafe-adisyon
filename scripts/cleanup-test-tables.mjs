import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PrismaClient } = require('@prisma/client')

const dbPath = path.join(process.env.APPDATA || '', 'kafe-sanatt', 'data', 'kafe-sanatt.db')
const prisma = new PrismaClient({
  datasources: { db: { url: 'file:' + dbPath.replace(/\\/g, '/') } }
})

const stampPattern = /^TestAlan \d{6}$/
const tablePatterns = [/^Masa T\d{6}$/, /^Masa 10[0-4]-\d{6}$/]

function isTestTableName(name) {
  return tablePatterns.some((re) => re.test(name))
}

try {
  const areas = await prisma.area.findMany({
    include: {
      tables: {
        include: {
          orders: { where: { status: 'OPEN' }, select: { id: true, paidAmount: true } },
          sales: { select: { id: true }, take: 1 }
        }
      }
    }
  })

  const report = {
    examined: 0,
    cancelledOrders: [],
    deletedTables: [],
    deletedAreas: [],
    skipped: []
  }

  for (const area of areas.filter((a) => stampPattern.test(a.name))) {
    report.examined++
    for (const t of area.tables) {
      if (!isTestTableName(t.name)) {
        report.skipped.push({ table: t.name, reason: 'name-not-test-pattern' })
        continue
      }
      if (t.sales.length > 0) {
        report.skipped.push({ table: t.name, reason: 'has-sales' })
        continue
      }

      for (const order of t.orders) {
        if (order.paidAmount > 0) {
          report.skipped.push({ table: t.name, reason: 'paid-open-order' })
          continue
        }
        await prisma.order.update({
          where: { id: order.id },
          data: {
            status: 'CANCELLED',
            cancelledAt: new Date(),
            cancelReason: 'Test verisi temizliği',
            closedAt: new Date()
          }
        })
        report.cancelledOrders.push(order.id)
      }

      const stillOpen = await prisma.order.count({
        where: { tableId: t.id, status: 'OPEN' }
      })
      if (stillOpen > 0) {
        report.skipped.push({ table: t.name, reason: 'still-open' })
        continue
      }

      await prisma.table.delete({ where: { id: t.id } })
      report.deletedTables.push(t.name)
    }

    const remaining = await prisma.table.count({ where: { areaId: area.id } })
    if (remaining === 0) {
      await prisma.area.delete({ where: { id: area.id } })
      report.deletedAreas.push(area.name)
    } else {
      report.skipped.push({ area: area.name, reason: `tables-remain:${remaining}` })
    }
  }

  console.log(JSON.stringify(report, null, 2))
} finally {
  await prisma.$disconnect()
}
