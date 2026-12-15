# 第三块屏 · 国内服务器部署指南

> 适用版本：v2.2 起的单机全栈部署（Node 22 + SQLite + Caddy）
> 目标：一个域名、一条 `docker compose up -d`，同时提供前端、API 与 WebSocket，不依赖 Cloudflare。

---

## 1. 这套部署是什么

| 组件 | 作用 | 说明 |
|---|---|---|
| `app` | 前端静态文件 + `/api/*` + WebSocket | Node 22 单进程；SQLite（WAL）落盘；同源，无需 `VITE_API_BASE` |
| `caddy` | 自动 HTTPS、HTTP→HTTPS 跳转、反向代理 | 自动申请并续期 Let's Encrypt 证书 |
| `third-screen-data` 卷 | SQLite 数据库 | 备份与升级都围绕这个卷 |

- 一个进程可以承载多个空间（每个空间一个房间快照），单机 20 个空间不需要额外配置。
- 前端与 API 同源，浏览器端默认请求 `/api/...`；「高级：服务器地址」仍保留，用于 APK 或把前端单独托管的情况。
- Cloudflare 版后端已移到 `legacy/cloudflare/`，仅作历史参考，不参与构建。

---

## 2. 前置条件

1. **一台 Linux 服务器**：1 核 1 GB 起；建议 2 GB 内存。装 Docker 24+ 与 Compose v2（`docker compose version` 能输出版本）。
2. **一个域名**：A 记录指向服务器公网 IPv4；有 IPv6 时再加 AAAA。
3. **端口**：`80/tcp` 与 `443/tcp`（以及 `443/udp`，HTTP/3）对公网开放。Caddy 申请证书默认走 HTTP-01，**80 端口必须能被外网访问**。
4. **备案（中国大陆服务器）**：域名解析到中国大陆境内的服务器，通常需要完成 ICP 备案，否则 80/443 会被拦截。海外或港澳台服务器不需要备案，但访问延迟更高。只想临时试用可以先用非标端口 + 自有证书，见第 6 节。

检查端口占用（宿主机上不能已有 Nginx/Apache 占用 80/443）：

```bash
sudo ss -lntp | grep -E ':80|:443'
```

---

## 3. 五步部署

```bash
# 1. 取代码
git clone https://github.com/ChadBi/third-screen.git
cd third-screen

# 2. 配置
cp .env.example .env
#    必填：DOMAIN；要 AI 造屏再填 AI_BASE_URL / AI_MODEL / AI_API_KEY
$EDITOR .env

# 3. 构建并启动（首次会拉取基础镜像并构建前端，约 2–5 分钟）
docker compose up -d --build

# 4. 看状态
docker compose ps
docker compose logs -f app

# 5. 验证
curl -s https://你的域名/health
# 期望：{"status":"ok","version":"2.1.1","time":"..."}
```

浏览器打开 `https://你的域名/` 是控制端，`https://你的域名/display` 是屏端。

> 证书首次签发通常 10–60 秒；期间 Caddy 日志会出现 `obtaining certificate`。签发失败时先查 80 端口与 DNS（见第 9 节）。

### 3.1 `.env` 关键项

| 变量 | 必填 | 说明 |
|---|---|---|
| `DOMAIN` | 是 | 只写域名，不带协议；非标端口写成 `screen.example.com:8443` |
| `AI_BASE_URL` | 可选 | OpenAI 兼容地址，如 `https://api.example.com/v1` |
| `AI_MODEL` | 可选 | 模型名 |
| `AI_API_KEY` | 可选 | 只放 `.env`，绝不入库 |
| `CORS_ORIGINS` | 可选 | Web 同源不需要；APK/鸿蒙直连时填 `https://localhost,capacitor://localhost` |
| `LOG_LEVEL` | 可选 | `info`；排障时改 `debug` |

改完 `.env` 后 `docker compose up -d` 让容器重建即可生效（无需重新构建镜像）。

---

## 4. 日常运维

```bash
docker compose ps                  # 状态与健康检查
docker compose logs -f app         # 服务日志（JSON 单行，已脱敏）
docker compose logs -f caddy       # 证书与访问日志
docker compose restart app         # 重启服务
docker compose down                # 停止并删除容器（数据卷保留）
```

镜像内置健康检查：容器 `healthy` 表示 `/health` 可访问。也可以从外部检查：

```bash
curl -fsS https://你的域名/health
```

返回 `status: ok` 且 `version` 与 `package.json` 一致即正常。

---

## 5. 备份与恢复

SQLite 使用 WAL。**不要只复制 `third-screen.db` 一个文件**（可能漏掉 `-wal`）。用下面的在线备份，不停机：

```bash
# 1. 在容器内做一致性备份（node:sqlite 在线 backup）
docker compose exec -T app node -e "
const { DatabaseSync, backup } = require('node:sqlite')
const db = new DatabaseSync('/data/third-screen.db')
backup(db, '/data/backup.db').then(() => { db.close(); console.log('backup ok') })
"

# 2. 复制到宿主机
docker compose cp app:/data/backup.db "./backup-$(date +%F-%H%M).db"

# 3. 清理容器内临时文件
docker compose exec -T app rm -f /data/backup.db
```

建议把备份放到另一台机器或对象存储；数据库里有空间令牌哈希、屏结构与公开留言，仍应按敏感数据对待。

恢复（会覆盖当前数据，先停服务）：

```bash
docker compose stop app
docker compose cp ./backup-2026-12-15-1200.db app:/data/third-screen.db
docker compose exec -T app rm -f /data/third-screen.db-wal /data/third-screen.db-shm
docker compose start app
```

> 升级/回滚代码不会回滚数据；恢复备份才会。恢复后旧令牌仍然有效（哈希不变）。

---

## 6. 域名、端口与证书

### 6.1 标准做法（推荐）

- DNS：`screen.example.com A <服务器 IPv4>`，等待解析生效（`dig +short screen.example.com`）。
- 防火墙放行 80/443；云厂商安全组也要放行。
- `.env` 里 `DOMAIN=screen.example.com`，Caddy 自动签发并续期。
- 需要证书到期邮件提醒时，可在 `server/Caddyfile` 顶部加全局块 `{ email 你的邮箱 }`，然后 `docker compose restart caddy`。

### 6.2 非标端口

`DOMAIN=screen.example.com:8443` 时，Caddy 仍会尝试 HTTP-01（需要 80 可达）；如果 80 被封，需要改用 DNS-01 或自带证书。最省事的替代方案：

- 用 Cloudflare/其他 CDN 做好 443 再回源到本机（此时机器上可以只开 HTTP，Caddy 换成 `reverse_proxy` 到 `app:8788` 的站点块）；
- 或在内网使用 `DOMAIN=localhost` 让 Caddy 用内部 CA（浏览器需信任该 CA，只适合自用）。

### 6.3 只有内网 / IP 访问

不配域名时，Caddy 无法申请公共证书。可把 `server/Caddyfile` 改成：

```caddyfile
:80 {
	reverse_proxy app:8788
}
```

并直接访问 `http://服务器IP/`。此时没有 HTTPS，**只建议在可信内网使用**；Android WebView 的 Wake Lock、Service Worker 等能力在非 HTTPS 下会受限。

### 6.4 证书续期

Caddy 会自动续期，无需 cron。证书与账户信息在 `caddy-data` 卷里；**不要删除该卷**，否则会重新签发并可能触发 Let's Encrypt 频率限制。

---

## 7. Android / 鸿蒙壳怎么连

APK 内置 `dist`，WebView 来源是 `https://localhost`，没有同源后端。两种做法：

1. **应用内填写（推荐）**：装好后在「高级：服务器地址」填 `https://你的域名`，保存时会探测 `/health`。服务端 `.env` 需加：
   ```
   CORS_ORIGINS=https://localhost,capacitor://localhost
   ```
2. **打包时注入**：
   ```bash
   VITE_API_BASE=https://你的域名 pnpm build:android:debug
   ```
   之后仍可在应用内覆盖。

鸿蒙 Web 壳同理：把 `dist` 打进 `rawfile` 后，用应用内「服务器地址」指向部署域名。

---

## 8. 升级与回滚

```bash
git fetch --tags
git checkout v2.2.0          # 或 git pull 取最新 develop
docker compose up -d --build
curl -fsS https://你的域名/health
```

- 数据卷 `third-screen-data` 不随镜像删除；升级不会清空空间。
- 回滚：`git checkout <上一个标签>` 后再次 `docker compose up -d --build`。数据库结构按“只加不改”维护；跨版本降级前建议先做第 5 节备份。
- 前端资源带内容哈希并长缓存；`index.html` 为 `no-cache`，升级后刷新即可拿到新版本。
- 若在容器里看到旧页面，先强制刷新；PWA 已安装时可能需要关闭重开。

---

## 9. 排障

| 现象 | 先查什么 |
|---|---|
| 域名打不开、连接被重置 | DNS 是否生效；云安全组/防火墙是否放行 80/443；大陆服务器是否备案 |
| Caddy 日志 `obtaining certificate` 后失败 | 80 端口是否被占用；域名是否已解析到本机；是否触发了 Let's Encrypt 频率限制（换 staging 或等待） |
| 502 Bad Gateway | `docker compose ps` 看 app 是否 healthy；`docker compose logs app` 是否有启动错误；数据卷权限是否为 `node` 用户可写 |
| `/health` 正常但页面 404 | 镜像构建时 `dist` 是否生成；`PUBLIC_DIR` 是否指向 `/app/dist` |
| AI 返回 `ai_unconfigured` | `.env` 是否填齐 `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY`，改完是否 `docker compose up -d` |
| AI 返回 `ai_upstream` / `ai_timeout` | 服务器能否访问供应商地址；供应商是否限流；超时为 45 秒 |
| 加入空间提示配对码无效 | 配对码 10 分钟过期；换码会作废旧码；确认两端连的是同一域名 |
| 屏端显示「云端已断开」 | WebSocket 被中间代理拦截；确认反代允许 Upgrade；Caddy 默认已支持，自建 Nginx 需补 `proxy_set_header Upgrade/Connection` |
| 磁盘满 / 写入失败 | `df -h`；SQLite 文件在数据卷；定期清理容器日志 |
| 容器反复重启 | `docker compose logs app`；常见为 `.env` 缺失、数据目录无权限、端口被占用 |

日志是单行 JSON，`token`、`Authorization` 等字段会被替换为 `[redacted]`，可安全贴出排障。

---

## 10. 安全清单

- `.env` 权限设为 `600`，只放在服务器上；不要提交到 Git、不要发群。
- 只暴露 Caddy 的 80/443；`app:8788` 不映射到宿主机公网。
- 令牌在数据库里只存 SHA-256 哈希；每次 6 位码加入都会签发独立令牌。
- 服务端已内置：请求体上限、按 IP 限流、按空间 AI 配额、CORS 白名单、日志脱敏。
- 照片、记事本正文、语音仍只存设备本机；服务端只保存屏结构、公开留言、待办与日历等可同步内容。
- 建议开启服务器自动安全更新，并定期做备份演练。

---

## 11. 相关文档

- [上手指南](./quick-start.md)：用户视角的安装、配对与常见问题
- [交付说明](./handover.md)：当前版本状态与已知限制
- [README](../../README.md)：本地开发命令与目录
- [DECISIONS](../DECISIONS.md)：D089「单机全栈替代 Cloudflare」的取舍
