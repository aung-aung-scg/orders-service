import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { buildApp } from '../src/app.js'
import { createDb } from '../src/lib/db.js'
import { readBookingConfig, shiftDay } from '../src/lib/booking.js'
import type { Restaurant, StaffUser } from '../generated/prisma/client.js'

const db = createDb()
const key = randomUUID()
const app = buildApp({ db, kitchenApiKey: key })
const ids: string[] = []
let restaurant: Restaurant
let other: Restaurant
let admin: StaffUser
let kitchen: StaffUser
let otherAdmin: StaffUser
const headers = (staff: StaffUser, restaurantId = staff.restaurantId!) => ({
  'x-kitchen-api-key': key, 'x-restaurant-id': restaurantId, 'x-staff-id': staff.id, 'x-staff-version': '0',
})

beforeAll(async () => {
  for (let i = 0; i < 2; i++) {
    const created = await db.restaurant.create({ data: { slug: 'table-' + randomUUID().slice(0, 12), name: 'Table test' } })
    ids.push(created.id)
    if (i === 0) restaurant = created
    else other = created
  }
  ;[admin, kitchen, otherAdmin] = await Promise.all([
    db.staffUser.create({ data: { restaurantId: restaurant.id, role: 'ADMIN', username: 'admin', passwordHash: 'test' } }),
    db.staffUser.create({ data: { restaurantId: restaurant.id, role: 'KITCHEN', username: 'kitchen', passwordHash: 'test' } }),
    db.staffUser.create({ data: { restaurantId: other.id, role: 'ADMIN', username: 'admin', passwordHash: 'test' } }),
  ])
})

afterAll(async () => {
  await app.close()
  const where = { restaurantId: { in: ids } }
  try {
    await db.$transaction([
      db.idempotencyRecord.deleteMany({ where: { OR: ids.map(id => ({ key: { startsWith: 'restaurant-booking:[' + JSON.stringify(id) + ',' } })) } }),
      db.tableOrder.deleteMany({ where }), db.reservation.deleteMany({ where }), db.diningSession.deleteMany({ where }),
      db.diningTable.deleteMany({ where }), db.staffUser.deleteMany({ where }), db.restaurant.deleteMany({ where: { id: { in: ids } } }),
    ])
  } finally { await db.$disconnect() }
})

let nextNumber = 0
async function createTable(capacity = 4) {
  const response = await app.inject({ method: 'POST', url: '/tables', headers: headers(admin), payload: { number: ++nextNumber, capacity } })
  expect(response.statusCode).toBe(201)
  return response.json<{ id: string; number: string; qrToken: string; active: boolean }>()
}

test('creates, edits, deactivates, reactivates and archives without rotating or reusing QR tokens', async () => {
  const table = await createTable()
  const second = await createTable()
  expect(second.qrToken).not.toBe(table.qrToken)
  const url = '/tables/' + table.id
  const patch = (payload: object) => app.inject({ method: 'PATCH', url, headers: headers(admin), payload })
  const qr = () => app.inject({ url: url + '/qr', headers: headers(admin) })
  const before = await qr()
  expect(before.headers['content-type']).toContain('image/svg+xml')
  expect(before.body).toContain('<svg')
  expect((await patch({ number: second.number })).statusCode).toBe(409)
  expect((await patch({ qrToken: 'replacement' })).statusCode).toBe(400)
  const edited = await patch({ number: 300, capacity: 8 })
  expect(edited.json()).toMatchObject({ number: '300', capacity: 8, qrToken: table.qrToken })
  expect((await qr()).body).toBe(before.body)
  expect((await patch({ active: false })).json().active).toBe(false)
  expect((await app.inject('/t/' + table.qrToken)).statusCode).toBe(404)
  expect((await patch({ active: true })).json().active).toBe(true)
  expect((await app.inject('/t/' + table.qrToken)).json().tableNumber).toBe('300')
  for (let i = 0; i < 2; i++) expect((await app.inject({ method: 'DELETE', url, headers: headers(admin) })).statusCode).toBe(204)
  expect((await qr()).statusCode).toBe(404)
  expect((await patch({ active: true })).statusCode).toBe(404)
  expect((await app.inject({ url: '/tables', headers: headers(admin) })).json()).not.toContainEqual(expect.objectContaining({ id: table.id }))
  expect(await db.diningTable.findUnique({ where: { id: table.id } })).toMatchObject({ active: false, qrToken: table.qrToken, archivedAt: expect.any(Date) })
})

test('checks the API key, current restaurant admin credential and tenant on all table endpoints', async () => {
  const table = await createTable()
  const url = '/tables/' + table.id
  for (const request of [
    { method: 'GET', url: '/tables' },
    { method: 'POST', url: '/tables', payload: { number: 999 } },
    { method: 'GET', url: url + '/qr' },
    { method: 'PATCH', url, payload: { active: false } },
    { method: 'DELETE', url },
  ] as const) {
    expect((await app.inject(request)).statusCode).toBe(401)
    expect((await app.inject({ ...request, headers: { 'x-kitchen-api-key': key, 'x-restaurant-id': restaurant.id } })).statusCode).toBe(401)
    expect((await app.inject({ ...request, headers: headers(kitchen) })).statusCode).toBe(403)
    expect((await app.inject({ ...request, headers: headers(admin, other.id) })).statusCode).toBe(403)
    expect((await app.inject({ ...request, headers: { ...headers(admin), 'x-staff-version': '1' } })).statusCode).toBe(403)
    if (request.url !== '/tables') expect((await app.inject({ ...request, headers: headers(otherAdmin) })).statusCode).toBe(404)
  }
})

test('blocks archive and deactivation during live use and retains all history when archived', async () => {
  const table = await createTable()
  const url = '/tables/' + table.id
  const disable = () => app.inject({ method: 'PATCH', url, headers: headers(admin), payload: { active: false } })
  const archive = () => app.inject({ method: 'DELETE', url, headers: headers(admin) })
  const session = await db.diningSession.create({ data: {
    restaurantId: restaurant.id, tableId: table.id, joinCode: randomUUID(), accessToken: randomUUID(), startedBy: admin.id,
  } })
  expect((await disable()).json().code).toBe('TABLE_ACTIVE_SESSION')
  expect((await archive()).json().code).toBe('TABLE_ACTIVE_SESSION')
  await db.diningSession.update({ where: { id: session.id }, data: { endedAt: new Date() } })
  const order = await db.tableOrder.create({ data: {
    restaurantId: restaurant.id, tableId: table.id, sessionId: session.id, status: 'SERVED', submittedAt: new Date(),
  } })
  const booking = await db.reservation.create({ data: {
    restaurantId: restaurant.id, tableId: table.id, partySize: 4, startsAt: new Date(Date.now() + 3600000),
    endsAt: new Date(Date.now() + 7200000), guestName: 'History', phone: '0800000000', code: randomUUID(),
  } })
  expect((await disable()).json().code).toBe('TABLE_RESERVATIONS')
  expect((await archive()).json().code).toBe('TABLE_RESERVATIONS')
  expect((await app.inject({ method: 'PATCH', url, headers: headers(admin), payload: { capacity: 3 } })).json().code).toBe('TABLE_RESERVATIONS')
  await db.reservation.update({ where: { id: booking.id }, data: { status: 'CANCELLED' } })
  expect((await archive()).statusCode).toBe(204)
  expect(await db.tableOrder.findUnique({ where: { id: order.id } })).toMatchObject({ tableId: table.id, sessionId: session.id })
  expect(await db.reservation.findUnique({ where: { id: booking.id } })).toMatchObject({ tableId: table.id })
  expect(await db.diningSession.findUnique({ where: { id: session.id } })).toMatchObject({ tableId: table.id })
})

test('booking and deactivation cannot both succeed for the same table', async () => {
  const table = await createTable(10)
  const { instant, localParts, open } = readBookingConfig(restaurant)
  const day = shiftDay(localParts(Date.now()).day, 3)
  const result = await Promise.all([
    app.inject({
      method: 'POST', url: '/restaurants/' + restaurant.slug + '/reservations',
      headers: { 'idempotency-key': randomUUID() },
      payload: { startsAt: new Date(instant(day, open)!).toISOString(), guestName: 'Guest', phone: '0800000000', partySize: 10 },
    }),
    app.inject({ method: 'PATCH', url: '/tables/' + table.id, headers: headers(admin), payload: { active: false } }),
  ])
  expect(result.map(response => response.statusCode)).toEqual(result[0].statusCode === 201 ? [201, 409] : [409, 200])
})

test('accepts trimmed table identifiers and enforces case-insensitive uniqueness per restaurant', async () => {
  const create = (number: string | number, capacity: number, staff = admin) =>
    app.inject({ method: 'POST', url: '/tables', headers: headers(staff), payload: { number, capacity } })

  for (const [input, number] of [[6, '6'], [' A1 ', 'A1'], ['VIP-01', 'VIP-01'], ['Terrace-1', 'Terrace-1']] as const) {
    const response = await create(input, 4)
    expect(response.statusCode).toBe(201)
    const { id, qrToken } = response.json()
    expect(response.json().number).toBe(number)
    expect((await app.inject('/t/' + qrToken)).json().tableNumber).toBe(number)
    if (number === 'A1') {
      const edited = await app.inject({
        method: 'PATCH', url: '/tables/' + id, headers: headers(admin), payload: { number: '  Booth-1  ' },
      })
      expect(edited.json()).toMatchObject({ number: 'Booth-1', qrToken })
    }
  }

  expect((await create(' vip-01 ', 4)).statusCode).toBe(409)
  expect((await create('VIP-01', 4, otherAdmin)).statusCode).toBe(201)
  for (const invalid of [' ', 'A 1', '../A1', 'A--1', 'A'.repeat(51)]) {
    expect((await create(invalid, 4)).statusCode).toBe(400)
  }
  for (const invalid of [0, -1, 1.5]) {
    expect((await create('Window-1', invalid)).statusCode).toBe(400)
  }
})
