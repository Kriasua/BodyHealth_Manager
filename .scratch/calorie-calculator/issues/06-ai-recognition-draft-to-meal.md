# 06: 拍照/相册/文字 AI 识别生成识别草稿并入账

**What to build:** 打通核心的多模态 AI 识别到入账闭环：用户可在首页直接拍照、从系统相册选图或输入纯文字/图文混合补充说明发起 AI 分析；前端自动完成图片双档压缩（适中分辨率提交 AI 识别 + 小体积压缩缩略图用于本地存档），经 `/api` 无状态代理调用 BYOK 模型，展示可取消的加载态与保留输入的错误重试，将模型返回的结构化结果解析为包含 **食物明细 (Food Item)** 与可选缩略图的 **识别草稿 (Recognition Draft)**，用户微调或直接确认后即可入账为 **餐食记录 (Meal)**。

**Blocked by:** 05: BYOK 模型配置页与一键测试连接

**Status:** resolved

- [x] 用户可通过相机拍照、系统相册选图、纯文字描述或“图片 + 文字补充说明”发起 AI 识别
- [x] 选定图片后前端自动进行两档压缩：用于 AI 提交的压缩图体积受控于代理层请求体上限，用于入账存档的缩略图保持轻量化以节省 IndexedDB 空间
- [x] 识别请求进行中展示明确加载状态并支持取消本次请求；请求失败（网络中断、上游报错、超时或返回 JSON 无法解析）时展示清晰错误提示，且保留已选图片与文字以便直接重试
- [x] 解析模型输出时兼容纯 JSON 与 Markdown 代码块包裹的 JSON，校验并映射为包含多条 **食物明细 (Food Item)**（名称、估算份量、**营养成分 (Nutrition)**）的 **识别草稿 (Recognition Draft)**
- [x] 用户可在生成的 **识别草稿 (Recognition Draft)** 中选择/修改 **餐次 (Meal Type)** 与日期时间、手动增删改 **食物明细 (Food Item)** 并确认入账为 **餐食记录 (Meal)**（拍照记录可选附带压缩缩略图），首页立即更新 **每日汇总 (Daily Summary)**
- [x] 通过 PWA 应用层接缝测试（仅 stub `/api` 网络响应）覆盖图文/纯文字识别成功、Markdown 包裹 JSON 解析、取消请求、失败保留输入重试及确认入账全流程

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/06.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
