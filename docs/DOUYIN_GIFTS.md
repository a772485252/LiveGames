# 爪爪运动会 · 抖音礼物选型

首版共接入 7 款礼物（五色仙女棒、能力药丸、魔法镜），已在 `server/douyin.js` 映射到对应内部 `giftId`。单价和完整 ID 取自本应用「自查工具 → openAPI 自测工具 → 礼物数据」，按每件计价。

休闲生效 3 款，竞速生效 7 款（3 档加速）。非对应阶段或已冲线时暂以文字致谢（高价礼物与连送后续补语音播报，待实现）。甜甜圈等高档礼物留作后续版本迭代，不引入随机类礼物。

| 名称 | 抖币 | 休闲效果 | 竞速效果 | 礼物 ID |
|---|---:|---|---|---|
| 仙女棒 | 1 | 插队加入 / 文字致谢 | ×1.5 加速 2 秒 | `n1/Dg1905sj1FyoBlQBvmbaDZFBNaKuKZH6zxHkv8Lg5x2cRfrKUTb8gzMs=` |
| 紫色仙女棒 | 1 | 插队加入 / 文字致谢 | ×1.5 加速 2 秒 | `gs+95ujNzXXSCtLTv97fWgbApTQi0sqz1BULB+7w62g+v4sFxINvxOIrXCw=` |
| 绿色仙女棒 | 1 | 插队加入 / 文字致谢 | ×1.5 加速 2 秒 | `XHS+QR5Cv0b9ydsZZ5mLkrhPtMTTdrLsgfWNU/QX2IfUy2P6dmDaRHJT+0U=` |
| 黄色仙女棒 | 1 | 插队加入 + 骑自行车（重复触发特技） | ×1.5 加速 2 秒 | `eplFUy7i0B0fiv0Iym1MpOZa5XmUE8g/WUAyJ6Tc+UJJDpcs7pzclNOz/WM=` |
| 蓝色仙女棒 | 1 | 插队加入 + 踩滑板（重复触发特技） | ×1.5 加速 2 秒 | `4I66OIE1HKWfM7PNvAHtAgYUSNlggSEgcpo3ai8GYQXAWqjrDuH8NtjsWEQ=` |
| 能力药丸 | 10 | 插队抢领队（已是领队连任欢呼） | ×1.75 滑板冲刺 3 秒 | `28rYzVFNyXEXFC8HI+f/WG+I7a6lfl3OyZZjUS+CVuwCgYZrPrUdytGHu0c=` |
| 魔法镜 | 19 | 插队加入 / 文字致谢（待补语音播报） | ×2.2 自行车冲刺 3 秒 | `fJs8HKQ0xlPRixn8JAUiL2gFRiLD9S6IFCFdvZODSnhyo9YN8q7xUuVVyZI=` |
| 甜甜圈 | 52 | 后续版本备选（首版未接入） | 后续版本备选（首版未接入） | `PJ0FFeaDzXUreuUBZH6Hs+b56Jh0tQjrq0bIrrlZmv13GSAL9Q1hf59fjGk=` |
| 能量电池 | 99 | 后续版本备选（首版未接入） | 后续版本备选（首版未接入） | `IkkadLfz7O/a5UR45p/OOCCG6ewAWVbsuzR/Z+v1v76CBU+mTG/wPjqdpfg=` |

## 接入约定（计划）

- 本地模拟继续由 web/js/ui.js 发出 [统一互动事件](PROTOCOL.md)。内部 giftId 保留为玩法键。
- 官方自测和直播共用 server/ 的回调处理逻辑，测试和正式推送路径、凭据及房间隔离。验签、按消息 ID 去重、映射礼物后通过 WebSocket 推送；未配置的礼物不自动套用入场效果。
- 接入时仅增加一个前端 WebSocket 适配器，沿用 interaction 事件和 gameState.js。联调与正式模式关闭 main.js 的演示观众填充。模拟快进和重置仅限本地。
- 具体效果和连送处理见[玩法规则](GAMEPLAY.md#2-礼物互动)。
