import type { CapacitorConfig } from '@capacitor/cli'

/**
 * 只打包显示端 App：控制端仍走浏览器 PWA（D039）。
 * WebView 内的路由由 `src/platform/route.ts` 判定为显示端，不需要改 URL，
 * 这样离线重载不会请求一个不存在的 /display 路径。
 */
const config: CapacitorConfig = {
  appId: 'com.chadbi.thirdscreen',
  appName: '第三块屏',
  webDir: 'dist',
  android: {
    // 旧机 WebView 上禁用混合内容，避免 http 资源被静默拦截后白屏
    allowMixedContent: false,
    backgroundColor: '#0B0E13',
  },
  server: {
    androidScheme: 'https',
  },
}

export default config
