# 02: 无状态多模态大模型 /api 代理层与安全校验

**What to build:** 实现托管在 Cloudflare Pages Functions 上的极简无状态 `/api` 转发代理，消除浏览器端直接请求大模型官方接口（如 DeepSeek）时的 CORS 限制，同时严格遵循 BYOK 与无状态原则：服务端不保存任何 API Key 或饮食数据，仅在校验安全规则后将前端传入的 OpenAI 兼容请求无状态转发至目标 HTTPS 端点并透传响应。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] 代理端点仅接受 `POST` 请求及 `OPTIONS` CORS 预检请求，对 `GET`、`PUT`、`DELETE` 等其他方法一律返回 `405`
- [x] 强制校验请求中的目标 Base URL 必须为合法的 `https://` 端点，拒绝 `http://`、非法 URL、回环地址（如 localhost / 127.0.0.1）及私网/内网主机名并返回 `400`
- [x] 校验必填参数（目标 Base URL、API Key、OpenAI 兼容请求负载）完整性，缺失或格式非法时返回 `400`
- [x] 校验请求体大小上限（如 4 MB），超限请求直接返回 `413` 而不转发给上游
- [x] 合法请求携带客户端传入的 API Key（Bearer Authorization）与请求负载无状态转发至上游 Chat Completions 接口，正确附加 CORS 响应头并透传上游成功响应或裁剪后的上游错误信息
- [x] 服务端全程无状态，不持久化、不缓存、不在日志中打印用户 API Key 或请求内容
- [x] 建立 Pages Function HTTP 接缝测试（仅 stub 上游 `fetch`），覆盖方法拦截、URL 安全校验、请求体超限、正常透传及上游异常错误透传

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/02.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
