import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

/**
 * 把服务端与共享的 src/core / src/ai 代码打成一个 ESM 文件，
 * 生产镜像里不需要 node_modules（ws 一并打包，可选的 native 加速依赖保持 external）。
 */
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

await build({
  entryPoints: [new URL('../server/index.ts', import.meta.url).pathname],
  outfile: new URL('../server/dist/index.js', import.meta.url).pathname,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  logLevel: 'info',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  external: ['bufferutil', 'utf-8-validate'],
  banner: {
    js: "import { createRequire } from 'node:module';const require = createRequire(import.meta.url);",
  },
})
