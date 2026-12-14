#!/usr/bin/env node
/**
 * 生成 PWA 安装图标（192 / 512 / maskable 512）。
 * 不引图像依赖：用 Node 内置 zlib 手写 RGBA PNG，产物固定、可复现。
 * 用法：node scripts/generate-icons.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = resolve(ROOT, 'public/icons')

const BG = [11, 14, 19, 255]
const ACCENT = [125, 211, 252, 255]
const TEXT = [232, 237, 245, 255]
const MUTED = [139, 150, 168, 255]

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

function encodePng(size, rgba) {
  const stride = size * 4 + 1
  const raw = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4)
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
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

function makeIcon(size, scale) {
  const pixels = Buffer.alloc(size * size * 4)
  for (let index = 0; index < size * size; index += 1) {
    pixels[index * 4] = BG[0]
    pixels[index * 4 + 1] = BG[1]
    pixels[index * 4 + 2] = BG[2]
    pixels[index * 4 + 3] = BG[3]
  }

  const unit = (size / 64) * scale
  const offset = (size - 64 * unit) / 2

  const rect = (x, y, width, height, color) => {
    const left = Math.round(offset + x * unit)
    const top = Math.round(offset + y * unit)
    const right = Math.round(offset + (x + width) * unit)
    const bottom = Math.round(offset + (y + height) * unit)
    for (let py = Math.max(0, top); py < Math.min(size, bottom); py += 1) {
      for (let px = Math.max(0, left); px < Math.min(size, right); px += 1) {
        const index = (py * size + px) * 4
        pixels[index] = color[0]
        pixels[index + 1] = color[1]
        pixels[index + 2] = color[2]
        pixels[index + 3] = color[3]
      }
    }
  }

  // 与 favicon.svg 同一套「三条横线」标记：强调色 + 文本 + 弱化。
  rect(14, 18, 36, 4, ACCENT)
  rect(14, 30, 24, 4, TEXT)
  rect(14, 42, 32, 4, MUTED)

  return encodePng(size, pixels)
}

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(resolve(OUT_DIR, 'icon-192.png'), makeIcon(192, 1))
writeFileSync(resolve(OUT_DIR, 'icon-512.png'), makeIcon(512, 1))
// maskable 需要留出安全区，内容缩到 70%，背景铺满。
writeFileSync(resolve(OUT_DIR, 'icon-maskable-512.png'), makeIcon(512, 0.7))

console.log('已生成 public/icons/icon-192.png、icon-512.png、icon-maskable-512.png')
