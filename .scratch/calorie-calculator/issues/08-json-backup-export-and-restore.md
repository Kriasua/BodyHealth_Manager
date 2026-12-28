# 08: 一键 JSON 备份导出与校验恢复

**What to build:** 为纯本地 IndexedDB 存储提供可靠的换机迁移与防丢兜底能力：用户可在设置与数据管理页一键导出带版本号的完整 JSON 备份（包含 **每日目标 (Daily Target)**、**目标快照 (Target Snapshot)** 与 **餐食记录 (Meal)**，默认不含敏感 API Key），并可选择本地 JSON 备份文件执行严格 Schema 校验后按用户选择的冲突策略（合并或覆盖）事务级恢复到本地，同时清晰提示卸载 iOS 主屏幕 PWA 图标会清空本地数据的风险。

**Blocked by:** 04: 每日目标设置与历史目标快照保真

**Status:** resolved

- [x] 设置与数据管理页提供“导出 JSON 备份”按钮，生成的备份文件包含 `schemaVersion`、`exportedAt`、`dailyTarget`、`targetSnapshots` 与 `meals`，且默认不包含用户敏感的 API Key
- [x] 提供“导入 JSON 备份”入口，读取用户选择的文件后先执行完整 Schema 与数据结构校验；文件损坏或格式不合法时拒绝写入、给出明确错误提示，且现有本地 IndexedDB 数据保持原样不受污染
- [x] 校验通过后，向用户展示备份摘要（如包含的 **餐食记录 (Meal)** 条数与日期范围）并让用户选择导入方式（覆盖现有数据，或按 ID 合并），在单次事务内完成 IndexedDB 恢复并刷新界面展示
- [x] 在设置与备份页清晰提示用户：卸载 iOS 主屏幕 PWA 图标会清空本地数据，建议定期导出 JSON 备份
- [x] 通过 PWA 应用层接缝测试验证 JSON 导出不含 API Key、非法文件导入拦截不破坏原数据、以及覆盖/合并导入后完整恢复 **餐食记录 (Meal)**、**每日目标 (Daily Target)** 与 **目标快照 (Target Snapshot)**

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/08.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
