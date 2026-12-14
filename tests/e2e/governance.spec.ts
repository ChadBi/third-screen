import { expect, test } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'

interface SpacePayload {
  spaceId: string
  token: string
}

async function createSpace(request: APIRequestContext, name: string): Promise<SpacePayload> {
  const response = await request.post('/api/spaces', { data: { name } })
  expect(response.status()).toBe(201)
  return (await response.json()) as SpacePayload
}

test('3 个客户端并发 10 条事件，无丢失无重复', async ({ context, request }) => {
  const space = await createSpace(request, '并发验收')
  const pages = await Promise.all(
    [0, 1, 2].map(async () => {
      const page = await context.newPage()
      await page.goto('/')
      return page
    }),
  )

  await Promise.all(
    pages.map((page, client) =>
      page.evaluate(
        ({ spaceId, token, client }) =>
          new Promise<void>((resolve, reject) => {
            const socket = new WebSocket(
              `ws://${location.host}/api/rooms/${spaceId}/ws?token=${token}`,
            )

            socket.onopen = () => {
              for (let index = 0; index < 10; index += 1) {
                socket.send(
                  JSON.stringify({
                    kind: 'event',
                    event: {
                      id: `c${client}-${index}`,
                      type: 'message',
                      authorId: 'm1',
                      createdAt: Date.now(),
                      priority: 'normal',
                      visibility: 'space',
                      payload: { text: `并发 ${client}-${index}` },
                    },
                  }),
                )
              }
              setTimeout(() => socket.close(), 300)
              resolve()
            }

            socket.onerror = () => reject(new Error('websocket error'))
          }),
        { spaceId: space.spaceId, token: space.token, client },
      ),
    ),
  )

  let received: string[] = []

  await expect
    .poll(
      async () => {
        const response = await request.get(
          `/api/rooms/${space.spaceId}/snapshot?token=${space.token}`,
        )
        const body = (await response.json()) as { events: Array<{ id: string }> }
        received = body.events.map((event) => event.id).filter((id) => id.startsWith('c'))
        return new Set(received).size
      },
      { timeout: 15_000 },
    )
    .toBe(30)

  expect(received).toHaveLength(30)
  expect(new Set(received).size).toBe(30)
})

test('private 事件被拒绝且不进入房间快照', async ({ context, request }) => {
  const space = await createSpace(request, '隐私验收')
  const page = await context.newPage()
  await page.goto('/')

  const error = await page.evaluate(
    ({ spaceId, token }) =>
      new Promise<string>((resolve) => {
        const socket = new WebSocket(`ws://${location.host}/api/rooms/${spaceId}/ws?token=${token}`)

        socket.onopen = () => {
          socket.send(
            JSON.stringify({
              kind: 'event',
              event: {
                id: 'private-1',
                type: 'message',
                authorId: 'm1',
                createdAt: Date.now(),
                priority: 'urgent',
                visibility: 'private',
                payload: { text: '只给自己看' },
              },
            }),
          )
        }

        socket.onmessage = (message) => {
          const frame = JSON.parse(message.data)
          if (frame.kind === 'error') resolve(frame.message)
        }

        setTimeout(() => resolve('timeout'), 5000)
      }),
    { spaceId: space.spaceId, token: space.token },
  )

  expect(error).toContain('private')

  const snapshot = await request.get(
    `/api/rooms/${space.spaceId}/snapshot?token=${space.token}`,
  )
  const body = (await snapshot.json()) as { events: Array<{ id: string }> }
  expect(body.events.map((event) => event.id)).not.toContain('private-1')
})

test('23:30 进入静默：屏幕变暗、紧急留言排队，叫醒可突破', async ({ context, request }) => {
  const space = await createSpace(request, '静默验收')
  const query = `?space=${space.spaceId}&token=${space.token}&noOnboarding=1`

  const display = await context.newPage()
  await display.clock.install({ time: new Date(2026, 11, 7, 23, 30) })
  await display.goto(`/display${query}`)

  await expect(display.getByText('安静时段')).toBeVisible()
  await expect(display.getByText('1 人在睡')).toBeVisible()
  // M1 起静默改为覆盖层遮挡（四槽节点不再被移除），这里验证主区不可被点到。
  const quietCoversMain = await display.evaluate(() => {
    const region = document.querySelector('[data-role="main"]')
    if (!region) return false
    const box = region.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return Boolean(hit) && !region.contains(hit)
  })
  expect(quietCoversMain).toBe(true)

  const control = await context.newPage()
  await control.clock.install({ time: new Date(2026, 11, 7, 23, 30) })
  await control.goto(`/${query}`)

  await control.getByLabel('发到屏上').fill('明早有考试，记得带证件')
  await control.getByRole('button', { name: '紧急', exact: true }).click()
  await control.getByRole('button', { name: '发到屏上' }).click()

  await expect(display.getByText('1 条紧急留言排队中')).toBeVisible({ timeout: 10_000 })

  await control.getByLabel('发到屏上').fill('楼下外卖到了')
  await control.getByRole('checkbox', { name: '深夜也允许叫醒' }).check()
  await control.getByRole('button', { name: '发到屏上' }).click()

  await expect(display.getByText('楼下外卖到了')).toBeVisible({ timeout: 10_000 })
})
