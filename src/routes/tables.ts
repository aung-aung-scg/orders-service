import { randomBytes } from 'node:crypto'
import type { EventEmitter } from 'node:events'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'
import type { PrismaClient } from '../../generated/prisma/client.js'
import { HttpError } from '../lib/errors.js'
import { activeSession, listDiningSessions, lockTable, resetDiningSession, submittedOrderFields } from '../services/dining-sessions.js'
import { staffSession } from './staff-auth.js'

const positiveInt = z.number().int().min(1).max(2147483647)
const identifier = z.string().trim().min(1).max(50).regex(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/)
const tableBody = z.strictObject({
  number: z.union([z.string(), positiveInt.transform(String)]).pipe(identifier),
  capacity: positiveInt.optional(),
})
const editBody = tableBody.extend({ active: z.boolean().optional() }).partial()
  .refine(value => Object.keys(value).length > 0)
const tableFields = { id: true, number: true, qrToken: true, active: true, capacity: true } as const
const tableParams = z.object({ id: z.uuid() })
const missing = () => new HttpError(404, 'TABLE_NOT_FOUND', 'Table not found')

export function registerTables(app: FastifyInstance, db: PrismaClient, publicBaseUrl: string, kitchenEvents: EventEmitter) {
  async function requireAdmin(request: FastifyRequest) {
    const admin = await db.staffUser.findUnique({
      where: { ...staffSession(request), role: 'ADMIN', mustChangePassword: false }, select: { id: true },
    })
    if (!admin) throw new HttpError(403, 'ADMIN_REQUIRED', 'Restaurant admin access is required')
  }

  async function updateTable(id: string, restaurantId: string, data: z.infer<typeof editBody>, archive = false) {
    return db.$transaction(async tx => {
      await lockTable(tx, id)
      const [table] = await tx.$queryRaw<{ active: boolean; capacity: number; archivedAt: Date | null }[]>`
        SELECT "active", "capacity", "archivedAt" FROM "DiningTable"
        WHERE "id" = ${id} AND "restaurantId" = ${restaurantId} FOR UPDATE`
      if (!table || (table.archivedAt && !archive)) throw missing()
      if (table.archivedAt) return
      const closing = archive || data.active === false
      if (closing && await activeSession(tx, restaurantId, id)) {
        throw new HttpError(409, 'TABLE_ACTIVE_SESSION', 'End the active dining session before closing this table')
      }
      const smaller = data.capacity !== undefined && data.capacity < table.capacity
      if ((closing || smaller) && await tx.reservation.findFirst({
        where: {
          restaurantId, tableId: id, status: { in: ['CONFIRMED', 'SEATED'] }, endsAt: { gt: new Date() },
          ...(closing ? {} : { partySize: { gt: data.capacity } }),
        },
        select: { id: true },
      })) {
        throw new HttpError(409, 'TABLE_RESERVATIONS', 'Move or resolve conflicting reservations before changing this table')
      }
      return tx.diningTable.update({
        where: { id, restaurantId }, data: archive ? { active: false, archivedAt: new Date() } : data,
        select: tableFields,
      })
    })
  }

  app.get('/tables', { preHandler: requireAdmin }, request => db.diningTable.findMany({
    where: { restaurantId: request.restaurant.id, archivedAt: null }, orderBy: { number: 'asc' }, select: tableFields,
  }))

  app.get('/staff/table-sessions', async (request, reply) =>
    reply.header('Cache-Control', 'no-store').send(await listDiningSessions(db, request.restaurant.id)))

  app.get('/staff/table-sessions/:id/orders', async (request, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(request.params)
    const table = await db.diningTable.findUnique({
      where: { id, restaurantId: request.restaurant.id },
      select: {
        number: true,
        orders: {
          where: { restaurantId: request.restaurant.id, submittedAt: { not: null } },
          orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
          select: submittedOrderFields,
        },
      },
    })
    if (!table) throw new HttpError(404, 'TABLE_NOT_FOUND', 'Table not found')
    return reply.header('Cache-Control', 'no-store').send(table)
  })

  app.post('/staff/table-sessions/:id/reset', async (request, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(request.params)
    const input = z.strictObject({
      expectedSessionId: z.uuid().nullable(),
      actor: z.object({ id: z.string().min(1).max(200), role: z.enum(['ADMIN', 'KITCHEN']) }),
      overrideReason: z.string().trim().min(1).max(500).optional(),
    }).parse(request.body)
    const session = await resetDiningSession(db, request.restaurant.id, id, input)
    if (input.overrideReason) kitchenEvents.emit('change', request.restaurant.id)
    return reply.header('Cache-Control', 'no-store').send(session)
  })

  app.post('/tables', { preHandler: requireAdmin }, async (request, reply) => {
    const input = tableBody.parse(request.body)
    const table = await db.diningTable.create({
      data: { ...input, restaurantId: request.restaurant.id, qrToken: randomBytes(24).toString('base64url') },
      select: tableFields,
    })
    return reply.code(201).send(table)
  })

  app.patch('/tables/:id', { preHandler: requireAdmin }, request =>
    updateTable(tableParams.parse(request.params).id, request.restaurant.id, editBody.parse(request.body)))

  app.delete('/tables/:id', { preHandler: requireAdmin }, async (request, reply) => {
    await updateTable(tableParams.parse(request.params).id, request.restaurant.id, {}, true)
    return reply.code(204).send()
  })

  app.get('/tables/:id/qr', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = tableParams.parse(request.params)
    const table = await db.diningTable.findUnique({ where: { id, restaurantId: request.restaurant.id, archivedAt: null }, select: { qrToken: true } })
    if (!table) throw missing()
    const url = new URL('/t/' + table.qrToken, publicBaseUrl)
    const svg = await QRCode.toString(url.href, { type: 'svg' })
    return reply.type('image/svg+xml').send(svg)
  })
}
