# 07: 识别草稿份量比例缩放与自然语言 AI 重算

**What to build:** 增强 **识别草稿 (Recognition Draft)** 入账前的纠偏与微调体验，让用户在面对“只吃了一半”、“加量”或 AI 估算偏差时无需逐项手动算账：支持对整份草稿或单条 **食物明细 (Food Item)** 进行快捷/自定义份量倍率缩放并自动重算 **营养成分 (Nutrition)**，支持输入自然语言纠偏指令携带当前草稿上下文让 AI 重新估算更新，并在放弃已编辑草稿时提供防误触确认。

**Blocked by:** 06: 拍照/相册/文字 AI 识别生成识别草稿并入账

**Status:** resolved

- [x] 在 **识别草稿 (Recognition Draft)** 中支持针对整份草稿或单条 **食物明细 (Food Item)** 选择快捷倍率（如 0.5x、0.75x、1.5x）或输入自定义倍率，自动按比例重算 **营养成分 (Nutrition)**（热量取整 kcal，三大宏量营养素保留一位小数 g）并实时刷新草稿总计
- [x] 在 **识别草稿 (Recognition Draft)** 中提供自然语言 AI 重算输入区（如“把鸡腿换成去皮鸡胸肉”或“汤没喝”），提交时携带当前草稿的 **食物明细 (Food Item)** 上下文与纠偏指令经 `/api` 代理请求 AI 重新估算
- [x] AI 重算期间展示可取消的加载态；若重算失败，保留重算前的 **识别草稿 (Recognition Draft)** 与纠偏文本不丢失，允许用户重试或继续手动编辑
- [x] 当用户试图关闭或放弃包含未入账内容的 **识别草稿 (Recognition Draft)** 时，给出轻量防误触确认提示，确认后才安全清空返回
- [x] 通过 PWA 应用层接缝测试（仅 stub `/api` 网络响应）验证整单/单项份量缩放精度、AI 重算更新与失败回退以及放弃草稿确认流程

## Comments

- Resolved on integration branch `feat/calorie-calculator` (report: `docs/ticket-reports/07.md`, code review fixes: `docs/ticket-reports/code-review-fixes.md`).
