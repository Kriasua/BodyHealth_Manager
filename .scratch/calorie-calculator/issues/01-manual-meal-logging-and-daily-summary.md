# 01: 端到端手动记录餐食并展示当日每日汇总

**What to build:** 初始化前端 PWA 应用骨架、本地 IndexedDB 存储层与应用层测试接缝，让用户无需配置任何网络或账号即可完成第一条完整的饮食记录闭环：打开首页即可查看当日 **每日汇总 (Daily Summary)**（基于默认 **每日目标 (Daily Target)** 自动固化当日 **目标快照 (Target Snapshot)**），通过创建空白 **识别草稿 (Recognition Draft)** 手动录入一条或多条 **食物明细 (Food Item)**，选择按当前时间智能默认的 **餐次 (Meal Type)**（`早餐`、`午餐`、`晚餐`、`加餐`）并确认入账为 **餐食记录 (Meal)**，随后按 **餐次 (Meal Type)** 呈现在首页并实时更新 **每日汇总 (Daily Summary)**，刷新页面后所有数据仍从本地 IndexedDB 完整恢复。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] 首次打开应用时自动初始化默认 **每日目标 (Daily Target)**，首页清晰展示当日 **每日汇总 (Daily Summary)**，包含已摄入与剩余/超出的热量（kcal）及蛋白质、碳水化合物、脂肪（g）进度
- [x] 用户可创建空白 **识别草稿 (Recognition Draft)**，手动新增、编辑或删除 **食物明细 (Food Item)**（包含名称、估算份量及 **营养成分 (Nutrition)**），并实时预览当前草稿的总 **营养成分 (Nutrition)**
- [x] 确认入账前自动根据当前本地时间推荐一个 **餐次 (Meal Type)**，且允许用户切换为 `早餐`、`午餐`、`晚餐`、`加餐` 中的任意一项
- [x] 确认入账后将 **餐食记录 (Meal)** 与当日 **目标快照 (Target Snapshot)**（若当日尚无快照）持久化到本地 IndexedDB，首页立即按 **餐次 (Meal Type)** 展示该条记录并累加当日 **每日汇总 (Daily Summary)**
- [x] 刷新或重新打开应用后，当日 **餐食记录 (Meal)** 与 **每日汇总 (Daily Summary)** 从本地 IndexedDB 完整恢复，自然日归属严格按设备本地时区划分
- [x] 建立 PWA 应用层测试接缝（UI + 真实/内存 IndexedDB），通过自动化测试验证手动录入、入账、汇总累加与重载持久化的完整外部行为

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/01.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
