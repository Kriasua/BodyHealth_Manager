# 04: 每日目标设置与历史目标快照保真

**What to build:** 提供设置页中的 **每日目标 (Daily Target)** 管理能力，让用户按自身减脂、维持或增肌需求随时调整每日热量（kcal）及蛋白质、碳水化合物、脂肪（g）目标值，同时严格保障历史保真：修改 **每日目标 (Daily Target)** 仅同步更新今日的 **目标快照 (Target Snapshot)** 与未来新日期，绝不改变过去自然日已固化的 **目标快照 (Target Snapshot)** 及历史 **每日汇总 (Daily Summary)** 的达标状态。

**Blocked by:** 01: 端到端手动记录餐食并展示当日每日汇总

**Status:** resolved

- [x] 设置页支持查看与修改当前生效的 **每日目标 (Daily Target)**（热量 kcal、蛋白质 g、碳水化合物 g、脂肪 g），并对非法输入（负数、非数字、空值）给出明确校验提示
- [x] 保存新的 **每日目标 (Daily Target)** 后，持久化到本地 IndexedDB 并立即更新今日首页 **每日汇总 (Daily Summary)** 的剩余/超出进度
- [x] 某自然日首次入账 **餐食记录 (Meal)** 时，若该日尚无 **目标快照 (Target Snapshot)**，则自动复制当前 **每日目标 (Daily Target)** 并固化保存
- [x] 修改 **每日目标 (Daily Target)** 时，仅同步更新“今天”的 **目标快照 (Target Snapshot)**，过去任意自然日已固化的 **目标快照 (Target Snapshot)** 保持原值不变
- [x] 切换到历史自然日查看 **每日汇总 (Daily Summary)** 时，始终基于该日固化的 **目标快照 (Target Snapshot)** 计算达标进度，不受最新 **每日目标 (Daily Target)** 影响
- [x] 通过 PWA 应用层接缝测试验证目标修改后“今日更新、历史快照不变”的完整外部行为

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/04.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
