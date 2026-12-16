# 第三块屏 · 国内服务器部署指南

> 适用版本：v2.2 起的单机全栈部署（Node 22 + HTTP + WebSocket + SQLite）
> 当前线上形态：代码在 `/opt/third-screen`，使用服务器上的 `docker-compose.phase1.yml`，**只发布宿主机 8787**，**Caddy 未启用**（没有 HTTPS、没有域名依赖）。
> 目标：一台国内服务器跑起前端、API 与 WebSocket，不依赖 Cloudflare，也不影响同机已有的 `fitness-class`、`moment` 服务。

---

## 1. 这套部署是什么

| 组件 | 作用 | 说明 |
|---|---|---|
| `app` | 前端静态文件 + `/api/*` + WebSocket | Node 22 单进程；SQLite（WAL）落盘；同源，无需 `VITE_API_BASE` |
| `third-screen-data` 卷 | SQLite 数据库 | 备份与升级都围绕这个卷 |
| `docker-compose.phase1.yml` | 当前线上使用的 Compose 文件 | 只启动 `app` 一个服务，只把宿主机 `8787` 映射到容器；不启动 Caddy |
| `docker-compose.yml` | 仓库内的标准形态 | `app` + Caddy 自动 HTTPS；**当前线上未启用**，仅作为后续切换 HTTPS 的参考 |

- 一个进程可以承载多个空间（每个空间一个房间快照），单机 20 个空间不需要额外配置。
- 前端与 API 同源，浏览器端默认请求 `/api/...`；「高级：服务器地址」仍保留，用于以后启用 HTTPS 或把前端单独托管的情况。
- Cloudflare 版后端已移到 `legacy/cloudflare/`，仅作历史参考，不参与构建。
- 当前访问方式是 `http://<服务器公网 IP>:8787`，**不是 HTTPS**。这会影响 Service Worker / PWA 安装、Wake Lock 与 Android App 的服务器地址校验，见第 7、8 节。

---

## 2. 前置条件

1. **一台 Linux 服务器**：1 核 1 GB 起；与 `fitness-class`、`moment` 共用时建议至少 2 GB 内存。装 Docker 24+ 与 Compose v2（`docker compose version` 能输出版本）。
2. **代码目录**：`/opt/third-screen`（不要放进已有服务的目录，也不要复用它们的 Compose 项目）。
3. **端口**：宿主机只使用 `8787/tcp`，不需要 80/443。先确认 8787 没有被占用：

```bash
sudo ss -lntp | grep ':8787'
# 无输出表示可用；有输出先确认是不是本服务，避免和已有服务冲突
```

4. **阿里云安全组**：在实例的安全组入方向放行 `8787/tcp`。只放行需要的来源 IP 更好；如果暂时对所有来源开放，请知悉这是无 HTTPS 的明文 HTTP。
5. **不需要域名与备案**：没有域名、没有 Caddy，也就不存在证书签发与 ICP 备案前置。后续要上 HTTPS 时再按第 7.3 节切换。

---

## 3. 五步部署

```bash
# 1. 取代码（已存在则直接更新）
sudo mkdir -p /opt/third-screen
sudo chown "$USER":"$USER" /opt/third-screen
git clone https://github.com/ChadBi/third-screen.git /opt/third-screen
cd /opt/third-screen

# 2. 配置环境变量（.env 已被 .gitignore 忽略）
cp .env.example .env
#    必填：无（phase1 不需要 DOMAIN）
#    要 AI 造屏再填 AI_BASE_URL / AI_MODEL / AI_API_KEY
$EDITOR .env

# 3. 构建并启动（首次会拉取基础镜像并构建前端）
docker compose -f docker-compose.phase1.yml up -d --build

# 4. 看状态
docker compose -f docker-compose.phase1.yml ps
docker compose -f docker-compose.phase1.yml logs -f app

# 5. 验证
curl -s http://127.0.0.1:8787/health
# 期望：{"status":"ok","version":"2.1.1","time":"..."}
```

浏览器打开 `http://<服务器公网 IP>:8787/` 是控制端，`http://<服务器公网 IP>:8787/display` 是屏端。

> `version` 取自当前 `package.json`。v2.2.1 已封版，`package.json` 与 `/health` 均为 `2.2.1`；若返回旧值，说明容器没按新代码重建。
>
> 如果 8787 打不开，先在本机 `curl 127.0.0.1:8787/health` 确认服务在跑，再查阿里云安全组（第 7 节）。

### 3.1 `.env` 关键项

| 变量 | 必填 | 说明 |
|---|---|---|
| `AI_BASE_URL` | 可选 | OpenAI 兼容地址，如 `https://api.example.com/v1` |
| `AI_MODEL` | 可选 | 模型名 |
| `AI_API_KEY` | 可选 | 只放服务器 `.env`，绝不入库 |
| `CORS_ORIGINS` | 可选 | Web 同源不需要；APK/鸿蒙直连时填 `https://localhost,capacitor://localhost` |
| `TRUST_PROXY` | 可选 | 当前无反向代理，保持 `0`（或不设置），限流按直连 IP；以后放到 Caddy / Nginx 后面再改 `1` |
| `LOG_LEVEL` | 可选 | `info`；排障时改 `debug` |
| `DATA_DIR` / `PUBLIC_DIR` | phase1 已设 | 容器内分别是 `/data` 与 `/app/dist`，一般不用改 |
| `DOMAIN` | phase1 不需要 | 只有仓库内标准 `docker-compose.yml`（Caddy）才用 |

改完 `.env` 后 `docker compose -f docker-compose.phase1.yml up -d` 让容器重建即可生效（无需重新构建镜像）。

### 3.2 `docker-compose.phase1.yml` 要点

这份文件在服务器上维护，不在仓库内。它应当满足：

- 只启动 `app` 一个服务，**不启动 `caddy`**；
- 端口只写 `8787:8788`（宿主机 8787 → 容器内 Node 服务 8788），不映射 80/443；
- 复用仓库的 `server/Dockerfile`，挂载独立的 `third-screen-data` 卷到 `/data`；
- `restart: unless-stopped`，容器内 `TRUST_PROXY=0`；
- Compose 项目名固定为 `third-screen`（例如 `name: third-screen` 或 `docker compose -p third-screen`），避免和 `fitness-class`、`moment` 的容器/卷混在一起。

修改这份文件前先备份，并在容器外执行 `ss -lntp | grep ':8787'` 确认没有占用。

---

## 4. 日常运维

```bash
cd /opt/third-screen

docker compose -f docker-compose.phase1.yml ps          # 状态与健康检查
docker compose -f docker-compose.phase1.yml logs -f app # 服务日志（JSON 单行，已脱敏）
docker compose -f docker-compose.phase1.yml restart app # 重启服务
docker compose -f docker-compose.phase1.yml down        # 停止并删除容器（数据卷保留）
```

镜像内置健康检查：容器 `healthy` 表示 `/health` 可访问。也可以从外部检查：

```bash
curl -fsS http://127.0.0.1:8787/health
curl -fsS http://<服务器公网 IP>:8787/health   # 验证安全组与公网可达
```

返回 `status: ok` 且 `version` 与 `package.json` 一致即正常。

---

## 5. 与 `fitness-class`、`moment` 隔离

同一台服务器上已有两个服务，第三块屏必须按“只加自己的一份”来部署：

| 项 | 第三块屏 | 注意事项 |
|---|---|---|
| 目录 | `/opt/third-screen` | 不写进 `fitness-class` / `moment` 的目录 |
| Compose 项目 | `third-screen` | 用 `-p third-screen` 或文件内 `name:` 固定；不要复用它们的项目名 |
| 容器名 | `third-screen-app` 一类 | 不覆盖、不删除它们的容器 |
| 端口 | 只发布 `8787` | 不占用它们的端口，也不占用 80/443 |
| 数据卷 | `third-screen-data` | 不挂载、不清理它们的数据卷 |
| 反向代理 | 当前不启用 | 不动现有 Caddy / Nginx 配置；以后加站点时再单独加 server 块 |

日常操作约束：

- 只在 `/opt/third-screen` 目录内、带 `-f docker-compose.phase1.yml` 执行 `up / down / restart`。
- **禁止**在 `/opt` 或其他上层目录执行 `docker compose down`、`docker compose down -v`、`docker system prune -a --volumes`。
- 升级前先看内存与磁盘：`free -h`、`df -h`。同机三个服务时，构建镜像会短时占内存，尽量避开它们的高峰。
- 不修改 Docker daemon 配置、系统级防火墙与现有安全组规则，只新增 `8787` 这一条入方向规则。

---

## 6. 备份与恢复

SQLite 使用 WAL。**不要只复制 `third-screen.db` 一个文件**（可能漏掉 `-wal`）。用下面的在线备份，不停机：

```bash
cd /opt/third-screen

# 1. 在容器内做一致性备份（node:sqlite 在线 backup）
docker compose -f docker-compose.phase1.yml exec -T app node -e "
const { DatabaseSync, backup } = require('node:sqlite')
const db = new DatabaseSync('/data/third-screen.db')
backup(db, '/data/backup.db').then(() => { db.close(); console.log('backup ok') })
"

# 2. 复制到宿主机
docker compose -f docker-compose.phase1.yml cp app:/data/backup.db "./backup-$(date +%F-%H%M).db"

# 3. 清理容器内临时文件
docker compose -f docker-compose.phase1.yml exec -T app rm -f /data/backup.db
```

建议把备份放到另一台机器或对象存储；数据库里有空间令牌哈希、屏结构与公开留言，仍应按敏感数据对待。

恢复（会覆盖当前数据，先停服务）：

```bash
cd /opt/third-screen
docker compose -f docker-compose.phase1.yml stop app
docker compose -f docker-compose.phase1.yml cp ./backup-2026-12-15-1200.db app:/data/third-screen.db
docker compose -f docker-compose.phase1.yml exec -T app rm -f /data/third-screen.db-wal /data/third-screen.db-shm
docker compose -f docker-compose.phase1.yml start app
curl -fsS http://127.0.0.1:8787/health
```

> 升级/回滚代码不会回滚数据；恢复备份才会。恢复后旧令牌仍然有效（哈希不变）。

---

## 7. 端口、安全组与访问方式

### 7.1 当前：只发布 8787

- 宿主机只监听 `8787`，容器内 Node 服务默认 `8788`，由 phase1 Compose 做映射。
- 阿里云安全组入方向放行 `8787/tcp`；不需要 80/443。
- 验证顺序：`curl 127.0.0.1:8787/health` → `curl <公网 IP>:8787/health` → 浏览器打开。
- 这是**明文 HTTP**：不要在公网输入敏感信息；管理口令与 AI Key 仍只在服务器 `.env` 里。

### 7.2 尚未启用 Caddy

- 仓库里的 `docker-compose.yml` + `server/Caddyfile` 是 HTTPS 标准形态，但**当前线上没有启动 Caddy**。
- 因此现在没有域名、没有证书、没有 HTTP→HTTPS 跳转；不要按“域名 + 证书”的旧步骤操作。
- 没有 HTTPS 时，浏览器的 Service Worker / PWA 安装、Wake Lock 等安全上下文能力会受限（`localhost` 除外）；旧手机长期挂墙建议等启用 HTTPS 后再装 PWA。

### 7.3 以后要上 HTTPS

需要先准备域名并解析到本机（大陆服务器还需备案），再单独加反向代理：

1. 保持 `app` 只监听 8787，不直接暴露到公网；
2. 启动 Caddy（或现有 Nginx）反代到 `127.0.0.1:8787`；
3. `.env` 改 `TRUST_PROXY=1`，让限流按 `X-Forwarded-For` 取真实 IP；
4. 安全组再放行 80/443，验证证书与 `/health`；
5. 切换完成后才能让 Android App 填写 `https://<域名>`（App 的地址校验只接受 HTTPS）。

切换前先读仓库内 `docker-compose.yml` 与 `server/Caddyfile`，不要直接覆盖服务器上的 phase1 文件。

---

## 8. Android / 鸿蒙壳怎么连

APK 内置 `dist`，WebView 来源是 `https://localhost`，没有同源后端。

- **当前线上只有 `http://<IP>:8787`，且 App 的「高级：服务器地址」只接受 HTTPS（`localhost` / `127.0.0.1` / `::1` 回环除外），所以 APK 暂时不能直连线上 8787。** 这是当前部署形态的限制，不是配对码问题。
- 先用浏览器控制端 + 浏览器屏端验证功能；等第 7.3 节启用 HTTPS 后，再在 App 内填 `https://<域名>`，或构建时注入 `VITE_API_BASE=https://<域名> pnpm build:android:debug`。
- 启用 HTTPS 后，服务端 `.env` 需加：

```bash
CORS_ORIGINS=https://localhost,capacitor://localhost
```

- 鸿蒙 Web 壳同理：把 `dist` 打进 `rawfile` 后，用应用内「服务器地址」指向启用 HTTPS 后的域名。

---

## 9. 升级与回滚

升级：

```bash
cd /opt/third-screen
git fetch --tags
git checkout develop        # 或封版后的 v2.2.1 标签
git pull
docker compose -f docker-compose.phase1.yml up -d --build
curl -fsS http://127.0.0.1:8787/health
```

- 数据卷 `third-screen-data` 不随镜像删除；升级不会清空空间。
- 前端资源带内容哈希并长缓存；`index.html` 为 `no-cache`，升级后刷新即可拿到新版本。
- 若在浏览器里看到旧页面，先强制刷新；已安装 PWA 时可能需要关闭重开。

回滚：

```bash
cd /opt/third-screen
git checkout <上一个标签或提交>
docker compose -f docker-compose.phase1.yml up -d --build
curl -fsS http://127.0.0.1:8787/health
```

- 代码回滚不会回滚数据库；跨版本降级前先按第 6 节做备份。
- 数据库结构按“只加不改”维护；如果新版本写过旧版本不认识的字段，回滚后可能读不到新数据，以备份恢复为准。
- 回滚后 `/health` 的 `version` 回到旧值属预期。

---

## 10. 排障

| 现象 | 先查什么 |
|---|---|
| 公网 8787 打不开，服务器本机正常 | 阿里云安全组是否放行 `8787/tcp`；`docker compose -f docker-compose.phase1.yml ps` 是否 `healthy` |
| 本机 8787 也打不开 | 容器是否启动；`ss -lntp \| grep ':8787'`；端口是否被 `fitness-class` / `moment` 或其他进程占用 |
| 容器反复重启 | `logs app`；常见为 `.env` 缺失、数据目录无权限、端口冲突 |
| `/health` 正常但页面 404 | 镜像构建时 `dist` 是否生成；`PUBLIC_DIR` 是否指向 `/app/dist` |
| AI 返回 `ai_unconfigured` | `.env` 是否填齐 `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY`，改完是否 `up -d` |
| AI 返回 `ai_upstream` / `ai_timeout` | 服务器能否访问供应商地址；供应商是否限流；超时为 45 秒 |
| 加入空间提示配对码无效 | 配对码 10 分钟过期；换码会作废旧码；确认两端连的是同一 `IP:8787` |
| 屏端显示「云端已断开」 | WebSocket 是否被中间代理拦截；当前没有反代，直接检查 8787 是否稳定 |
| 浏览器提示不能安装 PWA / 常亮不生效 | 当前是 HTTP，不是安全上下文；等启用 HTTPS（第 7.3 节） |
| APK 填 `http://IP:8787` 被拒绝 | App 只接受 HTTPS；当前形态下无法直连，见第 8 节 |
| 磁盘满 / 写入失败 | `df -h`；SQLite 文件在数据卷；定期清理容器日志 |

日志是单行 JSON，`token`、`Authorization` 等字段会被替换为 `[redacted]`，可安全贴出排障。

---

## 11. 安全清单

- `.env` 权限设为 `600`，只放在服务器上；不要提交到 Git、不要发群。
- 只暴露 `8787`；不额外映射 80/443，不把容器内 8788 直接暴露到公网。
- 当前是明文 HTTP：仅用于自用与验证，不要在公网传输敏感内容；尽快按第 7.3 节切 HTTPS。
- 令牌在数据库里只存 SHA-256 哈希；每次 6 位码加入都会签发独立令牌。
- 服务端已内置：请求体上限、按 IP 限流、按空间 AI 配额、CORS 白名单、日志脱敏。
- 照片、记事本正文、语音仍只存设备本机；服务端只保存屏结构、公开留言、待办与日历等可同步内容。
- 与 `fitness-class`、`moment` 共用主机时，定期看 `docker stats`、`df -h`，避免一个服务把磁盘或内存吃满。

---

## 12. 相关文档

- [上手指南](./quick-start.md)：用户视角的安装、配对与常见问题
- [交付说明](./handover.md)：当前版本状态与已知限制
- [README](../../README.md)：本地开发命令与目录
- [v2.2.1 发布说明](../releases/v2.2.1.md)：控制端走查修复（当前版本）
- [v2.2.0 发布说明](../releases/v2.2.0.md)：国内后端与控制端 IA v2
- [DECISIONS](../DECISIONS.md)：D095「单机全栈替代 Cloudflare」的取舍
