## 项目名称

> 请介绍一下你的项目吧

- 面向产品保修登记与管理的全栈系统，包含用户端自助登记与查询、以及管理后台（保修记录管理、角色权限管理、审批工作流）。

## 运行条件

> 列出运行该项目所必须的条件和相关依赖

- Python 3.10+
- Node.js 18+（当前使用 22）
- MySQL 8.0+
- 后端依赖见 backend/requirements.txt，前端依赖见 frontend/package.json

## 运行说明

> 说明如何运行和使用你的项目，建议给出具体的步骤说明

- 后端：进入 backend，创建虚拟环境并安装依赖，复制 `backend/.env.example` 为 `backend/.env` 并填写 `DATABASE_URL`、`SECRET_KEY`、`CORS_ORIGINS` 等，运行 `uvicorn app.main:app --host 0.0.0.0 --port 8000`（日志轮转与可选 Sentry 在应用启动时自动配置，无需额外参数）
- 前端（开发模式）：进入 frontend，执行 `npm install` 后 `npm run dev`
- 构建部署：在 frontend 执行 `npm run build`，产物输出到 frontend/dist，由后端启动后自动托管并接管前端路由（SPA 回退）
- 健康检查：`GET /api/health` 返回 200，可用于部署探活
- 默认管理员账号：`admin`。密码由 seed 决定——开发环境（`ENVIRONMENT=development` 且未设置 `SEED_ADMIN_PASSWORD`）回退为 `admin123`；生产环境若未设置 `SEED_ADMIN_PASSWORD` 将生成一次性随机强口令并打印。**生产务必通过 `SEED_ADMIN_PASSWORD` 显式设置强口令，并在首次登录后立即修改**
- 反代 / 生产启动：经 nginx 反代时，后端需加 `--proxy-headers --forwarded-allow-ips=*`，以透传真实客户端 IP（限流与审计日志依赖此信息）

## 功能特性

> 系统提供的主要能力

- 保修登记与查询：用户端自助提交保修、查看与搜索本人已提交的保修记录（支持姓名 / 邮箱 / SN / 产品 / 平台 / 电话的模糊搜索）；管理员在后台管理保修记录
- 审计日志：分「管理员操作日志」与「用户操作日志」两栏，严格记录登录、保修提交、审批、改密、账号注销等关键操作
- 账号自助注销：用户经「密码验证 + 确认勾选」双重门禁注销账号，关联的保修记录会匿名化保留（PII 脱敏、解除用户关联），并立即使所有会话失效
- 审批工作流：管理端的写操作（角色 / 权限 / 管理员）进入 pending 状态，仅 super_admin 审批通过后落地，并在列表中展示具体审批时间
- 管理员密码安全：每位管理员仅能修改自身密码（需校验当前密码、旧 token 失效、留审计）；super_admin 不可修改其他管理员密码
- 注册增强：注册时收集姓名与电话；已登录用户提交保修时，姓名 / 邮箱 / 电话以占位符形式预填本人信息（未填写则后端兜底填充）
- 限流防护：登录、注册、公开提交、找回 / 重置密码、邮箱验证等 7 个端点接入速率限制，缓解暴力破解与刷接口

## 测试说明

> 如果有测试相关内容需要说明，请填写在这里

- 开发期冒烟与流程验证脚本（如后端 `_*.py`、前端 `_*.cjs`）均为手动执行的开发工具，已被 `.gitignore` 忽略，不属于运行时依赖
- 关键流程（注册 → 提交 → 审批 → 注销、管理员改密、用户搜索）均已通过进程内 TestClient E2E 验证

## 技术架构

> 使用的技术框架或系统架构图等相关说明，请填写在这里

- 后端：FastAPI + SQLAlchemy 2.0 + MySQL(pymysql) + JWT(python-jose) + bcrypt，单进程同时提供 API 与托管前端静态资源
- 前端：React 18 + Vite + Ant Design 5 + zustand + axios + Tailwind CSS，支持多语言（en / zh / fr / ru）
- 权限：RBAC（super_admin / viewer）；管理端写操作统一进入审批工作流，仅 super_admin 批准后落地
- 安全基线：CORS 显式白名单（凭据模式不允许 `*`）、密钥 / 数据库配置为必填且无弱默认值、审计全覆盖

## 安全与权限要点

> 上线与日常运维需关注的安全配置

- 密钥与配置：`.env` 已被 `.gitignore` 忽略，切勿提交；`SECRET_KEY` 与 `DATABASE_URL` 为必填，`database.py` 会对弱密钥启动报错
- 跨域：生产 `CORS_ORIGINS` 仅放行真实域名（如 `https://warranty.yourdomain.com`），移除 localhost
- 忘记密码 / 邮箱验证：生产 `DEV_RETURN_RESET_TOKEN=False` 下不返回重置令牌，需接入 SMTP 才能实际发送（当前未接入）
- 限流与审计 IP：代码层已内置 `ProxyHeadersMiddleware`（仅信任来自 127.0.0.1 / ::1 的转发头），反向代理下真实客户端 IP 与 scheme 自动透传，限流与审计 IP 不再失真；uvicorn 启动可省略 `--proxy-headers`，保留亦无害

## 日志、监控与可观测性

> 生产环境如何记录日志、追踪错误与加固响应头

- **日志轮转**：`backend/app/logging_config.py` 通过 `RotatingFileHandler` 实现按大小轮转（默认 `logs/app.log`，达到 10 MB 滚动、保留 10 个备份），同时输出到控制台（便于 systemd journal / 容器采集）。日志配置在 FastAPI 的 **lifespan 启动钩子**中应用——晚于 uvicorn 默认日志初始化，因此 uvicorn 的 access / error 日志也会被我们的轮转 handler 接管，不会无限增长。正常 `uvicorn app.main:app ...` 启动即可，无需 `--log-config`（该 uvicorn 版本的 `--log-config` 仅支持 INI 格式，不认本 `.py` 模块）。
- **可调参数（环境变量）**：`LOGS_DIR`、`LOG_FILE_NAME`、`LOG_MAX_BYTES`、`LOG_BACKUP_COUNT`、`LOG_LEVEL`。
- **错误监控（Sentry，可选）**：仅在 `.env` 设置 `SENTRY_DSN` 时启用，未安装 `sentry-sdk` 或未配置则完全跳过、不影响运行。集成 FastAPI / Starlette，自动捕获未处理异常；`send_default_pii=False`，性能采样 `SENTRY_TRACES_SAMPLE_RATE` 默认 0。启用需自行 `pip install sentry-sdk`（见 `requirements.txt` 注释）。
- **安全响应头（nginx）**：`deploy/nginx.conf.example` 已包含 HSTS、CSP、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy`；`/assets/` 路径配置 `Cache-Control: public, max-age=31536000, immutable`（带 `always`）。

## 生产部署

> 推荐的最小可行生产部署方式

- 形态：单台 VM + nginx（TLS 终止）+ uvicorn（systemd，绑定 127.0.0.1:8000，并加 `--proxy-headers`）同源部署；日志轮转与可选 Sentry 在应用启动时自动生效，无需额外参数
- 反代与 TLS 配置参考 `deploy/nginx.conf.example`：80→443 强制跳转、TLS 1.2/1.3、HSTS、CSP 等安全响应头、gzip、反代 `/api` 与 `/`
- HTTPS 必做：密码与 JWT 必须走 HTTPS；证书推荐 Let's Encrypt（certbot），并配置自动续期（90 天有效期）
- 初始化：导入 `backend/migrations/init.sql`（或依赖启动自动建表），运行 `python seed.py` 初始化管理员，随即修改 `admin` 密码
- 部署后冒烟：`/api/health`、管理员登录、提交保修、用户搜索、审批时间列

## 协作者

> 高效的协作会激发无尽的创造力，将他们的名字记录在这里吧
