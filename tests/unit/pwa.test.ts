/// <reference types="node" />
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../..', import.meta.url))

function read(path: string): Buffer {
  return readFileSync(resolve(root, path))
}

function text(path: string): string {
  return read(path).toString('utf8')
}

function pngSize(path: string): { width: number; height: number } {
  const buffer = read(path)
  const signature = buffer.subarray(0, 8).toString('hex')
  expect(signature).toBe('89504e470d0a1a0a')
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose: string
}

interface Manifest {
  name: string
  short_name: string
  start_url: string
  display: string
  icons: ManifestIcon[]
}

const manifest = JSON.parse(text('public/manifest.webmanifest')) as Manifest

describe('PWA 可安装性', () => {
  it('manifest 具备 Android 安装必需字段', () => {
    expect(manifest.name.trim()).not.toBe('')
    expect(manifest.short_name.trim()).not.toBe('')
    expect(manifest.start_url).toBe('/')
    expect(['standalone', 'fullscreen', 'minimal-ui']).toContain(manifest.display)
    expect(manifest.icons.length).toBeGreaterThan(0)
  })

  it('提供 192 / 512 普通图标与 maskable 图标', () => {
    const any = manifest.icons.filter((icon) => icon.purpose === 'any')
    const maskable = manifest.icons.filter((icon) => icon.purpose === 'maskable')

    expect(any.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png')).toBe(true)
    expect(any.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png')).toBe(true)
    expect(maskable.some((icon) => icon.sizes === '512x512')).toBe(true)
  })

  it('图标文件真实存在且尺寸与声明一致', () => {
    for (const icon of manifest.icons) {
      if (icon.type !== 'image/png') continue
      const path = `public${icon.src}`
      expect(statSync(resolve(root, path)).size).toBeGreaterThan(0)

      const [width, height] = icon.sizes.split('x').map(Number)
      expect(pngSize(path)).toEqual({ width, height })
    }
  })

  it('页面声明 manifest 与 apple-touch-icon', () => {
    const html = text('index.html')
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"')
    expect(html).toContain('rel="apple-touch-icon" href="/icons/icon-192.png"')
  })

  it('Service Worker 预缓存应用壳与图标，并拦截离线导航', () => {
    const sw = text('public/sw.js')
    for (const asset of ['/', '/display', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']) {
      expect(sw).toContain(`'${asset}'`)
    }
    expect(sw).toContain("addEventListener('fetch'")
    expect(sw).toContain("request.mode === 'navigate'")
    expect(sw).toContain("third-screen-v2")
  })
})
