# 爪爪运动会 · 抖音礼物选型

首版共接入 8 款礼物（五色仙女棒、能力药丸、魔法镜、爱的爆炸），已在 `server/douyin.js` 映射到对应内部 `giftId`。爱的爆炸按官方礼物表接入，待后台自测。其余礼物的单价和完整 ID 取自本应用「自查工具 → openAPI 自测工具 → 礼物数据」，按每件计价。

图标取自抖音开放平台[直播间礼物互动能力](https://developer.open-douyin.com/docs/resource/zh-CN/interaction/jierushuoming/hudongshuju/liwushuju)的礼物表，按名称与礼物 ID 核对。8 张 PNG 使用官方图标，存放在 `web/assets/gifts/`，由 `config.js` 统一配置。顶部礼物栏、模拟控制台和角色气泡共用；竞速栏用普通仙女棒代表五色，气泡按实际颜色显示。

休闲生效 6 款，竞速生效 7 款（3 档加速）。休闲非对应礼物可入场，竞速满员登记下轮候场。发令期间送礼登记本场，发令结束自动入场；颁奖期间送礼登记下一轮跑操。满员继续候场，不结转礼物效果。已冲线至颁奖开始前仅致谢。提示条仅列昵称、礼物和数量，角色头顶气泡展示效果。语音按普通礼物、连送、多人合并致谢，比赛关键节点优先，过时跳过。动态点名留待正式接入抖音。甜甜圈等高档礼物留作后续版本迭代，不引入随机类礼物。

| 名称 | 抖币 | 休闲效果 | 竞速效果 | 礼物 ID |
|---|---:|---|---|---|
| 仙女棒 | 1 | 优先入场，每件与本道前一人换位，止于第一排 | ×1.4 加速 1 秒 | `n1/Dg1905sj1FyoBlQBvmbaDZFBNaKuKZH6zxHkv8Lg5x2cRfrKUTb8gzMs=` |
| 紫色仙女棒 | 1 | 优先入场，每件与本道前一人换位，止于第一排 | ×1.4 加速 1 秒 | `gs+95ujNzXXSCtLTv97fWgbApTQi0sqz1BULB+7w62g+v4sFxINvxOIrXCw=` |
| 绿色仙女棒 | 1 | 优先入场，每件与本道前一人换位，止于第一排 | ×1.4 加速 1 秒 | `XHS+QR5Cv0b9ydsZZ5mLkrhPtMTTdrLsgfWNU/QX2IfUy2P6dmDaRHJT+0U=` |
| 黄色仙女棒 | 1 | 插队加入 + 骑自行车（重复触发特技） | ×1.4 加速 1 秒 | `eplFUy7i0B0fiv0Iym1MpOZa5XmUE8g/WUAyJ6Tc+UJJDpcs7pzclNOz/WM=` |
| 蓝色仙女棒 | 1 | 插队加入 + 踩滑板（重复触发特技） | ×1.4 加速 1 秒 | `4I66OIE1HKWfM7PNvAHtAgYUSNlggSEgcpo3ai8GYQXAWqjrDuH8NtjsWEQ=` |
| 能力药丸 | 10 | 插队抢领队（已是领队连任欢呼） | 可入场或候场，不加速 | `28rYzVFNyXEXFC8HI+f/WG+I7a6lfl3OyZZjUS+CVuwCgYZrPrUdytGHu0c=` |
| 魔法镜 | 19 | 插队加入 / 礼物提示条 | ×1.75 滑板冲刺 4 秒 | `fJs8HKQ0xlPRixn8JAUiL2gFRiLD9S6IFCFdvZODSnhyo9YN8q7xUuVVyZI=` |
| 爱的爆炸 | 199 | 插队加入 / 礼物提示条 | ×2 自行车冲刺 6 秒 | `gx7pmjQfhBaDOG2XkWI2peZ66YFWkCWRjZXpTqb23O/epru+sxWyTV/3Ufs=` |
| 甜甜圈 | 52 | 后续版本备选（首版未接入） | 后续版本备选（首版未接入） | `PJ0FFeaDzXUreuUBZH6Hs+b56Jh0tQjrq0bIrrlZmv13GSAL9Q1hf59fjGk=` |
| 能量电池 | 99 | 后续版本备选（首版未接入） | 后续版本备选（首版未接入） | `IkkadLfz7O/a5UR45p/OOCCG6ewAWVbsuzR/Z+v1v76CBU+mTG/wPjqdpfg=` |

## 接入约定（计划）

- 本地模拟继续由 web/js/ui.js 发出 [统一互动事件](PROTOCOL.md)。内部 giftId 保留为玩法键。
- 竞速同档累加时长，高档立即生效并保留低档礼物剩余时长，低档等高档结束后按倍率降序接续。冲线或结算即清空所有加速。
- 正式接入前完成隔离（待开发）。官方自测和直播共用 server/ 的回调处理逻辑，测试和正式推送路径、凭据及房间隔离。验签、按消息 ID 去重、映射礼物后通过 WebSocket 推送；未配置的礼物不自动套用入场效果。
- 接入时仅增加一个前端 WebSocket 适配器，沿用 interaction 事件和 gameState.js。联调与正式模式关闭 main.js 的演示观众填充。模拟重置仅限本地。
- 具体效果和连送处理见[玩法规则](GAMEPLAY.md#2-礼物互动)。
