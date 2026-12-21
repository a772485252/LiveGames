# 统一互动事件协议（PROTOCOL）

前台状态机不关心事件来自「本地模拟按钮」还是「真实抖音直播间」，所有输入适配器统一派发以下 JSON 结构：

## 1. 礼物事件（核心）
```json
{
  "type": "gift",
  "giftId": "heart",
  "count": 1,
  "user": {
    "id": "u_1001",
    "nickname": "小小红",
    "avatar": "",
    "level": 1
  },
  "timestamp": 1734760000000
}
```
- `giftId` 枚举：`heart`（小心心）、`rose`（玫瑰）、`lollipop`（棒棒糖）、`firework`（礼花）。
- `avatar` 可为空字符串（前台自动回退到基于用户 ID 的默认头像色/表情）。

## 2. 预留扩展事件（暂不实现，按需开启）
- `comment`：观众弹幕消息（如发特定口令触发冒泡台词）。
- `like`：观众点赞（如累计点赞加速跑操）。
- `system`：中控台指令（如暂停、强制切下一场、清空场次）。

## 3. 传输约定（Phase 3 接入 WebSocket 时使用）
- 后台 `server/` 通过 WebSocket 直接发送上述 JSON 字符串。
- 前台只需挂载 `WsAdapter` 订阅消息并调用 `eventBus.emit('interaction', payload)` 即可无缝切换。
