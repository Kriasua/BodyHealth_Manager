# 0001. 使用 Serverless 转发代理调用多模态大模型 API

Status: accepted

由于 iOS PWA 调用相机和“添加到主屏幕”要求 HTTPS，且 DeepSeek 官方接口（`api.deepseek.com`）不支持浏览器端直接跨域请求（CORS），本项目采用 **Cloudflare Pages + Pages Functions** 一体化托管前端 PWA 与极简 `/api` 转发层，而不采用纯静态页面直连或自建后端服务器。

## Consequences

- 零服务器购买与运维成本，单仓库即可部署前端与代理接口。
- 代理层保持无状态，仅负责转发 OpenAI 兼容协议的请求并消除 CORS 限制。
