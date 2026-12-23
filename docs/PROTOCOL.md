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
- `giftId` 枚举：`heart`（小心心）、`rose`（玫瑰）、`lollipop`（棒棒糖）、`pinwheel`（小风车，按件数循环换载具）、`firework`（礼花）、`sunglasses`（墨镜）。
- `user.id` 为非空白字符串或安全整数，前台统一转为字符串。长 ID 请直接传字符串。昵称缺省时显示「热心观众」，等级缺省或非正整数时默认为 1。
- `avatar` 为预留字段，可省略。首次加入时随机分配配置中的动物形象。
- `count` 缺省为 1，显式传入时必须是正安全整数。非法数量、未知礼物或无效用户 ID 会使整条事件被忽略。连送计分与动作次数见 [玩法规则](GAMEPLAY.md#2-礼物互动)。
- `timestamp` 为毫秒时间戳，当前按前台收到事件的顺序处理，不按时间戳回溯计时。

## 2. 弹幕互动事件（已启用）
```json
{
  "type": "comment",
  "content": "找我",
  "user": {
    "id": "u_1001",
    "nickname": "小小红",
    "avatar": "",
    "level": 1
  },
  "timestamp": 1734760000000
}
```
- `content` 为非空字符串，按包含关键词匹配。优先处理「找我」，在场时高亮本人，候场时在日志中提示排位。「跳」或「加油」让本人起跳，未上场时随机选择一名在场角色响应。

## 3. 预留扩展事件（暂不实现，按需开启）
- `like`：观众点赞（如累计点赞加速跑操）。
- `system`：中控台指令（如暂停、强制切下一场、清空场次）。

## 4. 传输约定（Phase 3 接入 WebSocket 时使用）
- 后台 `server/` 通过 WebSocket 直接发送上述 JSON 字符串。
- `WsAdapter` 解析消息后统一调用 `LiveApp.eventBus.emit('interaction', payload)`。仅转发礼物和弹幕，不将外部字段用作总线事件名。

## 5. 前台内部事件
- 模拟面板通过 `sim:fast-forward` 快进 30 秒，通过 `sim:reset` 重置全场。两者仅供本地使用。
- `state:changed` 只携带 `{ logText }`。UI 逐条记录日志，主循环每帧读取一次快照供镜头和 HUD 共用。快照中的队列和角色为只读约定下的共享引用，不能当作历史副本保存。
