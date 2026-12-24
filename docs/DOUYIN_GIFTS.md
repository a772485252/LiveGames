# 爪爪运动会 · 抖音礼物选型

以下 10 款中，首版 6 款（五色仙女棒 + 能力药丸）已在 `server/douyin.js` 映射到对应内部 `giftId`。单价和完整 ID 取自本应用「自查工具 → openAPI 自测工具 → 礼物数据」，按每件计价。

首版建议用五款 1 抖币仙女棒和 10 抖币的能力药丸，覆盖现有六种休闲互动。界面同时标注颜色和动作，方便观众区分。竞速道具及加速时长待定。

| 名称 | 抖币 | 休闲效果建议 | 礼物 ID |
|---|---:|---|---|
| 仙女棒 | 1 | 加入或续时 | `n1/Dg1905sj1FyoBlQBvmbaDZFBNaKuKZH6zxHkv8Lg5x2cRfrKUTb8gzMs=` |
| 紫色仙女棒 | 1 | 换装 | `gs+95ujNzXXSCtLTv97fWgbApTQi0sqz1BULB+7w62g+v4sFxINvxOIrXCw=` |
| 绿色仙女棒 | 1 | 换动物 | `XHS+QR5Cv0b9ydsZZ5mLkrhPtMTTdrLsgfWNU/QX2IfUy2P6dmDaRHJT+0U=` |
| 黄色仙女棒 | 1 | 切换载具 | `eplFUy7i0B0fiv0Iym1MpOZa5XmUE8g/WUAyJ6Tc+UJJDpcs7pzclNOz/WM=` |
| 蓝色仙女棒 | 1 | 本道插队 | `4I66OIE1HKWfM7PNvAHtAgYUSNlggSEgcpo3ai8GYQXAWqjrDuH8NtjsWEQ=` |
| 幸运魔方 | 1 | 备选，待确认随机效果 | `9tPFzcpEQFovisU3j3coz5tqj/qQ5LHJQJWob/X5bLbxm1s7kYLj0aGSb4k=` |
| 能力药丸 | 10 | 抢领队 | `28rYzVFNyXEXFC8HI+f/WG+I7a6lfl3OyZZjUS+CVuwCgYZrPrUdytGHu0c=` |
| 魔法镜 | 19 | 备选 | `fJs8HKQ0xlPRixn8JAUiL2gFRiLD9S6IFCFdvZODSnhyo9YN8q7xUuVVyZI=` |
| 甜甜圈 | 52 | 备选 | `PJ0FFeaDzXUreuUBZH6Hs+b56Jh0tQjrq0bIrrlZmv13GSAL9Q1hf59fjGk=` |
| 能量电池 | 99 | 备选 | `IkkadLfz7O/a5UR45p/OOCCG6ewAWVbsuzR/Z+v1v76CBU+mTG/wPjqdpfg=` |

## 接入约定（计划）

- 本地模拟继续由 web/js/ui.js 发出 [统一互动事件](PROTOCOL.md)。内部 giftId 是玩法键，礼物单价不等于当前 score。
- 官方自测和直播共用 server/ 的回调处理逻辑，测试和正式推送路径、凭据及房间隔离。验签、按消息 ID 去重、映射礼物后通过 WebSocket 推送；未配置的礼物不自动套用入场效果。
- 接入时仅增加一个前端 WebSocket 适配器，沿用 interaction 事件和 gameState.js。联调与正式模式关闭 main.js 的演示观众填充。模拟快进和重置仅限本地。
- 建议休闲与竞速共用同一批低价礼物。休闲模式保留各自效果，竞速模式统一加速倍率，按件累计时长，显示最新道具。具体时长待选型后确定。
