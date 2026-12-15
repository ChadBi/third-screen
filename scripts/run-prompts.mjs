import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROMPTS } from '../tests/prompts/cases.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUTPUT = resolve(HERE, '../tests/prompts/results.json')
const BASE = (process.env.API_BASE ?? 'http://127.0.0.1:8788').replace(/\/+$/, '')
const THRESHOLD = 0.9

function sleep(ms) {
  return new Promise((item) => setTimeout(item, ms))
}

function summarize(doc) {
  if (!doc || typeof doc !== 'object') return null

  const counts = {}
  for (const block of doc.blocks ?? []) {
    counts[block.widget] = (counts[block.widget] ?? 0) + 1
  }
  return { title: doc.title ?? null, theme: doc.theme?.id ?? null, density: doc.density ?? null, counts }
}

/** modify 用例需要一份合法基线文档；与 dsl.test 的 classic 预设保持一致。 */
const CURRENT_DOC = {
  version: '2.0',
  id: 'scr_prompt_base',
  title: '回归基线',
  theme: { id: 'dorm-night' },
  density: 'comfortable',
  fontScale: 1,
  layout: {
    type: 'region',
    role: 'main',
    children: [
      {
        type: 'stack',
        direction: 'column',
        gap: 'md',
        padding: 'lg',
        children: [
          { type: 'block', ref: 'b1_clock' },
          { type: 'block', ref: 'b2_note' },
        ],
      },
    ],
  },
  blocks: [
    {
      id: 'b1_clock',
      widget: 'clock',
      widgetVersion: 2,
      props: { format: 'auto' },
      visibility: 'space',
    },
    {
      id: 'b2_note',
      widget: 'note',
      widgetVersion: 2,
      props: { text: '今晚谁最后一个走？记得关窗' },
      visibility: 'space',
    },
  ],
  meta: { source: 'preset', createdAt: 0, updatedAt: 0 },
}

/** 与单测同口径：build 必须命中组件，modify 必须让目标字段真的变化。 */
function judge(payload, item) {
  const doc = payload?.doc
  if (!doc || typeof doc !== 'object') return { pass: false, reason: '没有返回合法屏文档' }

  const widgets = new Set((doc.blocks ?? []).map((block) => block.widget))

  if (item.intent === 'build') {
    const required = item.widgets ?? (item.widget ? [item.widget] : [])
    const missing = required.filter((widget) => !widgets.has(widget))
    if (missing.length > 0) return { pass: false, reason: `缺少组件 ${missing.join(',')}` }
    if (item.anyOf && !item.anyOf.some((widget) => widgets.has(widget))) {
      return { pass: false, reason: `需要命中 ${item.anyOf.join(' 或 ')}` }
    }
    return { pass: true, reason: '' }
  }

  if (item.intent === 'modify') {
    const before = CURRENT_DOC
    const changed = {
      title: doc.title !== before.title,
      theme: doc.theme?.id !== before.theme?.id,
      accent: (doc.theme?.accent ?? '') !== (before.theme?.accent ?? ''),
      density: doc.density !== before.density,
      fontScale: doc.fontScale !== before.fontScale,
      'clock.hour12':
        (doc.blocks?.find((block) => block.widget === 'clock')?.props?.hour12 ?? false) !==
        (before.blocks.find((block) => block.widget === 'clock')?.props?.hour12 ?? false),
    }[item.field]

    if (!changed) return { pass: false, reason: `字段 ${item.field} 未变化` }
    if ((doc.blocks ?? []).length !== before.blocks.length) {
      return { pass: false, reason: 'patch 改变了块数量' }
    }
    return { pass: true, reason: '' }
  }

  return { pass: false, reason: `未知 intent ${item.intent}` }
}

async function main() {
  const created = await fetch(`${BASE}/api/spaces`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'prompt 回归集' }),
  })
  if (!created.ok) throw new Error(`创建空间失败：${created.status}`)

  const space = await created.json()
  const results = []

  for (const item of PROMPTS) {
    const started = performance.now()
    let status = 0
    let payload = null
    let failure = null

    try {
      const response = await fetch(`${BASE}/api/ai/compile`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${space.token}`,
        },
        body: JSON.stringify({
          spaceId: space.spaceId,
          prompt: item.prompt,
          ...(item.intent === 'modify' ? { currentDoc: CURRENT_DOC } : {}),
        }),
      })
      status = response.status
      payload = await response.json()
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }

    const latency = Math.round(performance.now() - started)
    const verdict = failure
      ? { pass: false, reason: failure }
      : status === 200
        ? judge(payload, item)
        : { pass: false, reason: payload?.message ?? payload?.error ?? `HTTP ${status}` }

    results.push({
      ...item,
      status,
      intent: payload?.intent ?? null,
      pass: verdict.pass,
      latency,
      spec: summarize(payload?.doc),
      error: failure ?? payload?.message ?? payload?.error ?? null,
      reason: verdict.reason,
    })

    console.log(
      `#${String(item.id).padStart(2, '0')} ${verdict.pass ? 'PASS' : 'FAIL'} ${String(status).padEnd(3)} ${String(latency).padStart(5)}ms  ${item.prompt}${verdict.pass ? '' : `  ← ${verdict.reason}`}`,
    )
    await sleep(300)
  }

  const passed = results.filter((item) => item.pass).length
  const latencies = results.map((item) => item.latency).sort((left, right) => left - right)
  const p95 = latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)]
  const passRate = passed / results.length

  const report = {
    base: BASE,
    // mock / real 由调用方声明，避免把 mock 结果当成真实模型结论。
    mode: process.env.PROMPT_MODE === 'mock' ? 'mock' : 'real',
    model: process.env.PROMPT_MODEL ?? null,
    ranAt: new Date().toISOString(),
    total: results.length,
    passed,
    passRate,
    p95,
    failures: results
      .filter((item) => !item.pass)
      .map((item) => ({ id: item.id, prompt: item.prompt, status: item.status, reason: item.reason })),
    results,
  }

  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  console.log(`\n通过 ${passed}/${results.length}（${(passRate * 100).toFixed(1)}%），P95 ${p95}ms`)
  console.log(`结果已写入 ${OUTPUT}`)

  if (passRate < THRESHOLD) {
    console.error(`技术通过率低于 ${THRESHOLD * 100}%，请检查模型输出或白名单。`)
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
