# 05: BYOK 模型配置页与一键测试连接

**What to build:** 在设置页提供 BYOK 模型服务配置与连通性验证能力，让用户在手机浏览器本地安全保存自己的 API Key、Base URL 与 Model 名称（兼容 DeepSeek、OpenAI 及其他 OpenAI 兼容多模态服务商），并支持一键“测试连接”经由 `/api` 无状态代理验证配置是否可用；在未配置 API Key 时，清晰引导用户前往设置页完成配置。

**Blocked by:** 01: 端到端手动记录餐食并展示当日每日汇总, 02: 无状态多模态大模型 /api 代理层与安全校验

**Status:** resolved

- [x] 设置页支持配置、修改与清空 BYOK 参数（API Key、Base URL、Model 名称），API Key 默认以密文方式展示并支持按需显隐切换
- [x] 保存配置后仅持久化到浏览器本地 IndexedDB，刷新页面后配置依然保留，且不向服务端持久化任何凭证
- [x] 设置页提供“测试连接”按钮，点击后通过 `/api` 无状态代理发起轻量连通性请求，并明确反馈连接成功或具体失败原因（如认证失败、地址无效、网络异常）
- [x] 当尚未配置 API Key 时，用户在首页尝试发起 AI 识别会收到清晰提示与直达设置页的引导入口，而不是抛出晦涩报错
- [x] 通过 PWA 应用层接缝测试（仅 stub `/api` 网络响应）验证 BYOK 配置持久化、连接测试成功/失败反馈及未配置 API Key 时的引导流程

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/05.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
