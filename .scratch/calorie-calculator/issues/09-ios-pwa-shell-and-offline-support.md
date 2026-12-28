# 09: iOS PWA 主屏幕体验与离线秒开支持

**What to build:** 完善面向 iPhone 日常使用的原生类 PWA 体验与离线可用性：配置完整的 Web App Manifest（`standalone` 全屏模式、应用图标与主题色）、适配 iPhone 刘海屏与底部安全区域，并引入 Service Worker 静态资源离线缓存策略（明确排除 `/api` 动态请求），确保用户将应用“添加到主屏幕”后即使在无网络环境下也能秒开浏览所有历史 **每日汇总 (Daily Summary)** 与 **餐食记录 (Meal)** 并完成离线手动记录。

**Blocked by:** 01: 端到端手动记录餐食并展示当日每日汇总

**Status:** resolved

- [x] 配置完整的 PWA Manifest 与 iOS 主屏幕元数据（`display: standalone`、应用名称、主屏幕图标、状态栏与主题色），添加到主屏幕后以无浏览器地址栏的全屏形态运行
- [x] 页面顶部导航、底部操作栏与弹窗完整适配 iOS 刘海屏与底部安全区域（safe-area insets），在移动端竖屏下无遮挡或溢出
- [x] 配置 Service Worker 缓存前端静态资源以支持离线秒开，同时明确不缓存 `/api` 动态转发请求，确保联网后的 AI 识别与连接测试始终实时到达代理层
- [x] 在离线状态下打开应用时，能顺畅浏览所有已保存的历史 **每日汇总 (Daily Summary)** 与 **餐食记录 (Meal)**，并支持手动创建空白 **识别草稿 (Recognition Draft)** 完成离线入账；尝试调用 AI 识别时给出友好的离线提示
- [x] 通过自动化测试验证离线状态下的历史浏览、手动入账流程及 AI 识别离线提示行为

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/09.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
