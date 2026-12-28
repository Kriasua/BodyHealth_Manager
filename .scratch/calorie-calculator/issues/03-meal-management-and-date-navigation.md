# 03: 餐食记录详情查看、编辑、删除与历史日期切换

**What to build:** 让用户能够自由回溯任意自然日的饮食记录，并对已入账的 **餐食记录 (Meal)** 进行完整的查看、修改与删除：在首页通过日期切换器浏览历史日期的 **每日汇总 (Daily Summary)** 与按 **餐次 (Meal Type)** 分组的 **餐食记录 (Meal)**，点击任意记录查看完整 **食物明细 (Food Item)**，支持修改 **餐次 (Meal Type)**、记录日期时间或增删改 **食物明细 (Food Item)**，以及带二次确认的删除操作，所有变更实时同步更新本地 IndexedDB 与对应自然日的 **每日汇总 (Daily Summary)**。

**Blocked by:** 01: 端到端手动记录餐食并展示当日每日汇总

**Status:** resolved

- [x] 首页提供日期切换器（前一天、后一天及日期选择），切换后展示对应自然日的 **每日汇总 (Daily Summary)** 与按 **餐次 (Meal Type)** 分组的 **餐食记录 (Meal)** 列表
- [x] 点击某条已入账的 **餐食记录 (Meal)** 可查看其记录时间、**餐次 (Meal Type)**、完整 **食物明细 (Food Item)** 列表、总 **营养成分 (Nutrition)** 及缩略图（若有）
- [x] 支持编辑已入账的 **餐食记录 (Meal)**：可修改 **餐次 (Meal Type)**、记录日期与时间（支持补录或调整到其他自然日），以及增删改其中的 **食物明细 (Food Item)**
- [x] 保存编辑后自动重算该条 **餐食记录 (Meal)** 的总 **营养成分 (Nutrition)**，并同步更新原日期与目标日期（若跨日）的 **每日汇总 (Daily Summary)** 与本地 IndexedDB
- [x] 支持删除已入账的 **餐食记录 (Meal)**，删除前提供二次确认；确认后立即从本地 IndexedDB 移除并从对应自然日的 **每日汇总 (Daily Summary)** 中扣除其 **营养成分 (Nutrition)**
- [x] 通过 PWA 应用层接缝测试验证历史日期切换、详情查看、编辑保存（含跨日调整）与确认删除的端到端持久化行为

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/03.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
