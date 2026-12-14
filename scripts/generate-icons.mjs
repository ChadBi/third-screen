#!/usr/bin/env node
/**
 * 生成品牌图标与启动图：PWA（192 / 512 / maskable）、Android adaptive foreground、
 * 各密度 mipmap 与 splash，以及 favicon.svg。
 *
 * 标识是「一块带底座的屏」：深色底 + 单一强调色，纯几何、无渐变、无阴影。
 * 不引图像依赖：用 Node 内置 zlib 手写 RGBA PNG，4×4 超采样做边缘，产物固定可复现。
 *
 * 用法：node scripts/generate-icons.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PWA_DIR = resolve(ROOT, 'public/icons')
const RES_DIR = resolve(ROOT, 'android/app/src/main/res')

/** 与 docs/DESIGN.md 的 `--bg` / `--accent` 保持一致。 */
const BG = [11, 14, 19, 255]
const ACCENT = [125, 211, 252, 255]
const BG_HEX = '#0B0E13'
const ACCENT_HEX = '#7DD3FC'

// ---------- PNG 编码 ----------

const CRC_TABLE = new Uint32Array(256)
for (let index = 0; index < 256; index += 1) {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  }
  CRC_TABLE[index] = value >>> 0
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4 + 1
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4)
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  header[10] = 0
  header[11] = 0
  header[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------- 几何：64×64 设计网格 ----------

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

function roundRect(x0, y0, x1, y1, radius) {
  return (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false
    const cx = clamp(x, x0 + radius, x1 - radius)
    const cy = clamp(y, y0 + radius, y1 - radius)
    const dx = x - cx
    const dy = y - cy
    return dx * dx + dy * dy <= radius * radius
  }
}

/** 圆角矩形描边：外框减去内框，代替「画线」，边缘更干净。 */
function roundRing(x0, y0, x1, y1, radius, stroke) {
  const outer = roundRect(x0, y0, x1, y1, radius)
  const inner = roundRect(x0 + stroke, y0 + stroke, x1 - stroke, y1 - stroke, Math.max(0, radius - stroke))
  return (x, y) => outer(x, y) && !inner(x, y)
}

const circle = (x, y) => (x - 32) ** 2 + (y - 32) ** 2 <= 32 * 32

/** 以画布中心缩放形状，让同一套标识适配 maskable 安全区与 adaptive 前景。 */
function scaleShape(shape, factor) {
  if (factor === 1) return shape
  return (x, y) => shape(32 + (x - 32) / factor, 32 + (y - 32) / factor)
}

/** 屏（圆角描边）+ 两块内容 + 底座，全部使用同一强调色。 */
function markShapes(factor = 1) {
  return [
    roundRing(11, 13, 53, 41, 6, 3),
    roundRect(17, 20, 31, 27, 2),
    roundRect(35, 22, 47, 25, 1.5),
    roundRect(26, 44, 38, 47, 1.5),
  ].map((shape) => scaleShape(shape, factor))
}

// ---------- 光栅化 ----------

function raster(width, height, layers, samples = 4) {
  const pixels = Buffer.alloc(width * height * 4)
  const step = 1 / samples
  // 非方形画布（竖屏 / 横屏启动图）按长边等比映射，避免标识被拉伸
  const span = Math.max(width, height)

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      let red = 0
      let green = 0
      let blue = 0
      let alpha = 0

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const x = ((px + (sx + 0.5) * step - width / 2) / span) * 64 + 32
          const y = ((py + (sy + 0.5) * step - height / 2) / span) * 64 + 32

          let sr = 0
          let sg = 0
          let sb = 0
          let sa = 0
          for (const layer of layers) {
            if (!layer.test(x, y)) continue
            const opacity = layer.color[3] / 255
            const keep = 1 - opacity
            sr = layer.color[0] * opacity + sr * keep
            sg = layer.color[1] * opacity + sg * keep
            sb = layer.color[2] * opacity + sb * keep
            sa = opacity + sa * keep
          }

          red += sr
          green += sg
          blue += sb
          alpha += sa
        }
      }

      const count = samples * samples
      const index = (py * width + px) * 4
      pixels[index] = Math.round(red / count)
      pixels[index + 1] = Math.round(green / count)
      pixels[index + 2] = Math.round(blue / count)
      pixels[index + 3] = Math.round((alpha / count) * 255)
    }
  }

  return encodePng(width, height, pixels)
}

/** background: 'square' 铺满（启动器自带遮罩）/ 'circle' 圆形（round 图标）/ 'none' 透明。 */
function renderIcon(size, { background = 'square', markScale = 1 } = {}) {
  const layers = []
  if (background === 'square') layers.push({ test: () => true, color: BG })
  if (background === 'circle') layers.push({ test: circle, color: BG })
  for (const test of markShapes(markScale)) layers.push({ test, color: ACCENT })
  return raster(size, size, layers)
}

function renderSplash(width, height) {
  return raster(
    width,
    height,
    [{ test: () => true, color: BG }, ...markShapes(0.42).map((test) => ({ test, color: ACCENT }))],
    2,
  )
}

// ---------- 写出 ----------

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data)
}

// PWA：尺寸与路径保持不变，manifest / sw.js 不用改
write(resolve(PWA_DIR, 'icon-192.png'), renderIcon(192))
write(resolve(PWA_DIR, 'icon-512.png'), renderIcon(512))
// maskable 内容缩到 82%，保证被系统裁成圆形后仍完整
write(resolve(PWA_DIR, 'icon-maskable-512.png'), renderIcon(512, { markScale: 0.82 }))

// Android：adaptive icon 前景保持透明，底色由 @color/ic_launcher_background 提供
const DENSITIES = [
  { name: 'mdpi', size: 48, foreground: 108 },
  { name: 'hdpi', size: 72, foreground: 162 },
  { name: 'xhdpi', size: 96, foreground: 216 },
  { name: 'xxhdpi', size: 144, foreground: 324 },
  { name: 'xxxhdpi', size: 192, foreground: 432 },
]

for (const { name, size, foreground } of DENSITIES) {
  const dir = resolve(RES_DIR, `mipmap-${name}`)
  write(resolve(dir, 'ic_launcher.png'), renderIcon(size))
  write(resolve(dir, 'ic_launcher_round.png'), renderIcon(size, { background: 'circle' }))
  write(
    resolve(dir, 'ic_launcher_foreground.png'),
    renderIcon(foreground, { background: 'none', markScale: 0.9 }),
  )
}

write(
  resolve(RES_DIR, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG_HEX}</color>\n</resources>\n`,
)

const SPLASHES = [
  ['drawable', 480, 320],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
]

for (const [dir, width, height] of SPLASHES) {
  write(resolve(RES_DIR, dir, 'splash.png'), renderSplash(width, height))
}

// Capacitor 模板自带的网格底 + Android 机器人前景已无引用，直接移除
for (const stale of ['drawable/ic_launcher_background.xml', 'drawable-v24/ic_launcher_foreground.xml']) {
  rmSync(resolve(RES_DIR, stale), { force: true })
}

write(
  resolve(ROOT, 'public/favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="第三块屏">
  <rect width="64" height="64" rx="14" fill="${BG_HEX}"/>
  <rect x="12.5" y="14.5" width="39" height="25" rx="4.5" fill="none" stroke="${ACCENT_HEX}" stroke-width="3"/>
  <rect x="17" y="20" width="14" height="7" rx="2" fill="${ACCENT_HEX}"/>
  <rect x="35" y="22" width="12" height="3" rx="1.5" fill="${ACCENT_HEX}"/>
  <rect x="26" y="44" width="12" height="3" rx="1.5" fill="${ACCENT_HEX}"/>
</svg>
`,
)

console.log('已生成 PWA 图标、Android adaptive / mipmap / splash 与 favicon.svg')
