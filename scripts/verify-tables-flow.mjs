/**
 * Table create flow against a temporary SQLite DB — never touches production AppData.
 */
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { PrismaClient } = require('@prisma/client')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kafe-sanatt-test-'))
const dbPath = path.join(tmpDir, 'test.db')
const url = 'file:' + dbPath.replace(/\\/g, '/')

const push = spawnSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'prisma', 'build', 'index.js'),
    'db',
    'push',
    '--skip-generate',
    `--schema=${path.join(root, 'prisma', 'schema.prisma')}`
  ],
  {
    env: { ...process.env, DATABASE_URL: url, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8'
  }
)

if (push.status !== 0) {
  console.error(push.stdout, push.stderr)
  process.exit(1)
}

const prisma = new PrismaClient({ datasources: { db: { url } } })

try {
  const area = await prisma.area.create({
    data: { name: 'Salon', sortOrder: 1, isActive: true }
  })
  const table = await prisma.table.create({
    data: {
      areaId: area.id,
      name: 'Salon 11',
      capacity: 4,
      sortOrder: 1,
      status: 'EMPTY',
      isActive: true
    }
  })
  const teras = await prisma.area.create({
    data: { name: 'Teras', sortOrder: 2, isActive: true }
  })
  await prisma.table.create({
    data: {
      areaId: teras.id,
      name: 'Teras 1',
      capacity: 4,
      sortOrder: 1,
      status: 'EMPTY',
      isActive: true
    }
  })
  const listed = await prisma.table.findMany({ include: { area: true } })
  console.log(
    JSON.stringify({
      ok: true,
      tmpDb: dbPath,
      table: table.name,
      areas: [...new Set(listed.map((t) => t.area.name))],
      count: listed.length
    })
  )
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
} finally {
  await prisma.$disconnect()
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
