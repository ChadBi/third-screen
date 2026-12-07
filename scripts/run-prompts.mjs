import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROMPTS } from '../tests/prompts/cases.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUTPUT = resolve(HERE, '../tests/prompts/results.json')
const BASE = (process.env.API_BASE ?? 'http://127.0.0.1:8787').replace(/\/+$/, '')
const THRESHOLD = 0.9

function sleep(ms) {
  return new Promise((item) => setTimeout(item, ms))
}

function summarize(spec) {
  if (!spec || typeof spec !== 'object') return null

  const counts = {}
  for (const widgets of Object.values(spec.slots ?? {})) {
    for (const widget of widgets) {
      counts[widget.type] = (counts[widget.type] ?? 0) + 1
    }
  }
  return { title: spec.meta?.title ?? null, tone: spec.meta?.tone ?? null, theme: spec.theme?.mode ?? null, counts }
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
        body: JSON.stringify({ spaceId: space.spaceId, prompt: item.prompt }),
      })
      status = response.status
      payload = await response.json()
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }

    const latency = Math.round(performance.now() - started)
    const pass = status === 200 && (payload?.intent === 'action' || Boolean(payload?.spec))
    results.push({
      ...item,
      status,
      intent: payload?.intent ?? null,
      pass,
      latency,
      spec: summarize(payload?.spec),
      error: failure ?? payload?.message ?? payload?.error ?? null,
      verdict: '待人工判定',
    })

    console.log(
      `#${String(item.id).padStart(2, '0')} ${pass ? 'PASS' : 'FAIL'} ${String(status).padEnd(3)} ${String(latency).padStart(5)}ms  ${item.prompt}`,
    )
    await sleep(300)
  }

  const passed = results.filter((item) => item.pass).length
  const latencies = results.map((item) => item.latency).sort((left, right) => left - right)
  const p95 = latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)]
  const passRate = passed / results.length

  const report = {
    base: BASE,
    ranAt: new Date().toISOString(),
    total: results.length,
    passed,
    passRate,
    p95,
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
