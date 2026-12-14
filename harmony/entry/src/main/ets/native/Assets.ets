import { resourceManager } from '@kit.LocalizationKit'
import { webview } from '@kit.ArkWeb'

/**
 * 固定虚拟源。IndexedDB、ES module 与 Service Worker 都按源隔离，
 * 源一变本机数据就等于清空（M3 规格 1.3 / 3.2），所以这里用固定 https 域名，
 * 而不是 file:// 或随机路径。
 */
export const VIRTUAL_ORIGIN: string = 'https://appassets.local'

/** rawfile 里的内核根目录，由 scripts/build-harmony.mjs 从 dist 同步。 */
export const ASSET_ROOT: string = 'web'

const INDEX_PATH: string = `${ASSET_ROOT}/index.html`

/**
 * 把虚拟源请求映射到 rawfile。
 * 只接管虚拟源；其他域名（Worker 云同步、AI 代理）返回 null 交给系统网络，壳不代理也不改写。
 */
export class AssetRouter {
  private readonly manager: resourceManager.ResourceManager

  constructor(manager: resourceManager.ResourceManager) {
    this.manager = manager
  }

  respond(request: webview.WebResourceRequest): webview.WebResourceResponse | null {
    const path: string | null = AssetRouter.virtualPath(request.getRequestUrl())
    if (path === null) {
      return null
    }

    const rawPath: string = AssetRouter.rawPathOf(path)
    const mime: string = AssetRouter.mimeOf(rawPath)
    const content: ArrayBuffer | null = this.read(rawPath)
    if (content === null) {
      return AssetRouter.notFound(rawPath)
    }
    return AssetRouter.ok(content, mime)
  }

  /** 命中虚拟源时返回路径部分（含查询串剥离）；不是虚拟源返回 null。 */
  private static virtualPath(url: string): string | null {
    if (!url.startsWith(VIRTUAL_ORIGIN)) {
      return null
    }
    const rest: string = url.substring(VIRTUAL_ORIGIN.length)
    // 防止 https://appassets.local.example.com 这类前缀相同的域名被误接管
    if (rest.length > 0 && !rest.startsWith('/')) {
      return null
    }
    return rest.split('?')[0].split('#')[0]
  }

  /**
   * 有扩展名按静态资源取；没有扩展名一律回 index.html——
   * /display 这类 SPA 路由是内核用 location.pathname 判定的，刷新不能 404。
   */
  private static rawPathOf(path: string): string {
    if (path.length === 0 || path === '/') {
      return INDEX_PATH
    }
    const lastSlash: number = path.lastIndexOf('/')
    const lastDot: number = path.lastIndexOf('.')
    if (lastDot > lastSlash) {
      return `${ASSET_ROOT}${path}`
    }
    return INDEX_PATH
  }

  private static mimeOf(rawPath: string): string {
    const lastDot: number = rawPath.lastIndexOf('.')
    const suffix: string = lastDot >= 0 ? rawPath.substring(lastDot + 1).toLowerCase() : ''
    switch (suffix) {
      case 'html':
        return 'text/html'
      case 'js':
        return 'text/javascript'
      case 'mjs':
        return 'text/javascript'
      case 'css':
        return 'text/css'
      case 'json':
        return 'application/json'
      case 'webmanifest':
        return 'application/manifest+json'
      case 'svg':
        return 'image/svg+xml'
      case 'png':
        return 'image/png'
      case 'jpg':
        return 'image/jpeg'
      case 'jpeg':
        return 'image/jpeg'
      case 'webp':
        return 'image/webp'
      case 'ico':
        return 'image/x-icon'
      case 'woff2':
        return 'font/woff2'
      case 'ttf':
        return 'font/ttf'
      case 'txt':
        return 'text/plain'
      case 'map':
        return 'application/json'
      default:
        return 'application/octet-stream'
    }
  }

  private static isText(mime: string): boolean {
    return mime.startsWith('text/') || mime === 'application/json' || mime === 'application/manifest+json'
  }

  private read(rawPath: string): ArrayBuffer | null {
    try {
      const data: Uint8Array = this.manager.getRawFileContentSync(rawPath)
      const copy: Uint8Array = new Uint8Array(data.length)
      copy.set(data)
      return copy.buffer
    } catch (error) {
      // 没同步内核、或这个文件被刻意排除（例如 sw.js）：交给调用方回 404
      return null
    }
  }

  private static ok(content: ArrayBuffer, mime: string): webview.WebResourceResponse {
    const response: webview.WebResourceResponse = new webview.WebResourceResponse()
    response.setResponseMimeType(mime)
    if (AssetRouter.isText(mime)) {
      response.setResponseEncoding('utf-8')
    }
    response.setResponseCode(200)
    response.setReason('OK')
    // rawfile 随版本走，不让 ArkWeb 缓存住旧内核：升级 HAP 后立刻生效
    const headers: Array<webview.WebHeader> = [
      { headerKey: 'Cache-Control', headerValue: 'no-cache' },
    ]
    response.setResponseHeader(headers)
    response.setResponseData(content)
    return response
  }

  private static notFound(rawPath: string): webview.WebResourceResponse {
    const response: webview.WebResourceResponse = new webview.WebResourceResponse()
    response.setResponseMimeType('text/plain')
    response.setResponseEncoding('utf-8')
    response.setResponseCode(404)
    response.setReason('Not Found')
    response.setResponseData(`rawfile 里没有这个资源：${rawPath}`)
    return response
  }
}
