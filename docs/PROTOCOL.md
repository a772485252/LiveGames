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
- `giftId` 枚举：`heart`（仙女棒）、`rose`（紫色仙女棒）、`lollipop`（绿色仙女棒）、`pinwheel`（黄色仙女棒，自行车）、`firework`（蓝色仙女棒，滑板）、`sunglasses`（能力药丸）、`mirror`（魔法镜）、`love`（爱的爆炸）。
- `user.id` 为非空白字符串或安全整数，前台统一转为字符串。长 ID 请直接传字符串。昵称清洗换行与控制字符后截断至 12 字，缺省时显示「热心观众」，等级缺省或非正整数时默认为 1。
- `avatar` 为预留字段，可省略。首次加入时按入场顺序轮询分配配置中的动物形象。
- `count` 缺省为 1，显式传入时必须是正安全整数。非法数量、未知礼物或无效用户 ID 会使整条事件被忽略。分阶段效果与连送规则见 [玩法规则](GAMEPLAY.md#2-礼物互动)。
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
- `content` 为非空字符串，「加入」（休闲和竞速满员时登记候场，发令与颁奖时忽略）、休闲「换角色」「换装扮」「换服饰」、动物名、服饰名和「跑步」精确匹配，详见[玩法规则](GAMEPLAY.md)。其余按包含关键词匹配。优先处理「找我」，在场时高亮本人，候场时在日志中提示排位。其次处理「加油」，显示本人助威气泡，竞速时可触发加速。最后处理「跳」，让本人起跳。未上场时「加油」和「跳」不触发动作。

## 3. 点赞（已启用）与预留指令
- `like`：例如 `{"type":"like","user":{"id":"u_1001"},"count":50}`。count 为本批新增点赞数，必须是正安全整数。官方推送由服务端按消息 ID 去重，将 like_num 转为 count，不重复计算累计总量。
- 规则：休闲阶段累计个人点赞（满 10 下自动入场）与全场开赛进度。全场满 200 赞且有人在场才发令，空场保留满赞进度，首人通过弹幕、点赞或礼物入场后触发倒计时。竞速阶段有空位时同样支持满 10 赞入场，在场者按本人调用 `round.addLikes(id, count, raceElapsed)`。相邻批次相隔超过 3 秒清空余赞，每连续 10 赞加速 1 秒，批量点赞按整组累计时长。发令倒计时和颁奖不累计点赞。发令期间送礼登记本场，归零时入场；颁奖期间送礼登记下一轮休闲跑操。按用户 ID 去重保留队位，满员继续候场，不结转礼物效果。竞速满员时满 10 赞或送礼同样登记候场，颁奖后按队序进入休闲跑操。竞速中「找我」仍优先，「加油」调用 `round.cheer(id)`。所有已接入礼物都可触发入场或候场。能力药丸只在休闲阶段抢领队，竞速不加速。五色仙女棒、魔法镜和爱的爆炸在确认参赛且尚未冲线后调用 `round.addGift(id, durationSec, mult, vehicle)`，时长已含连送数量。低档礼物延后生效，当前高档结束后接续，冲线或结算时清空。所有输入沿用 interaction 事件。
- `system`：中控台指令（如暂停、强制切下一场、清空场次）。

## 4. 抖音 OpenAPI 自测
- 按[自测手册](https://developer.open-douyin.com/docs/resource/zh-CN/interaction/develop/test-tools/openAPI-tool)设置 roomID。平台预填首位 1，输入 `000000000000000001`，完整房间号为 `1000000000000000001`。可用 `server/.env` 的 `TEST_ROOM_ID` 覆盖完整号码。
- 在 `server/` 使用 Node.js 24 和 pnpm，首次执行 `pnpm install --frozen-lockfile`，再运行 `pnpm start`。若已配置推送密钥，在本地 .env 分别设置 `TEST_GIFT_SECRET`、`TEST_COMMENT_SECRET`、`TEST_LIKE_SECRET`。未配置时使用平台公开的自测默认值，仅限临时模拟数据。
- 打开 http://127.0.0.1:8788/ 加载启动时读取的离线版。自测页从空场开始，保留模拟控制台。`wsAdapter.js` 从同源 `/events` 读取逐条 JSON，仅将 gift、comment、like 派发给 interaction。
- 仅将 HTTPS 测试域名转发到 `http://127.0.0.1:8787`。若控制台只收域名，在 `server/` 用 `node --env-file-if-exists=.env index.js --domain-only` 启动，回调路径为 `/`，在预填的 https:// 后只填主机名。默认启动方式则需要在域名后附加每次启动生成的随机路径。
- 默认密钥公开，知道地址及房间号的人也能构造模拟请求。根路径模式仅用于短时自测，使用独立临时域名，结束后关闭转发。
- 选择虚拟角色，发送「加入」后用同一角色发「找我」，再送黄色仙女棒验证自行车。普通仙女棒在休闲阶段可优先入场，每件与本道前一人换位，到第一排停止，竞速阶段加速。
- 按[数据开放说明](https://developer.open-douyin.com/docs/resource/zh-CN/interaction/develop/server/live-room-scope/data-open/data-open-desc)对原始请求体验签。HEAD 返回 200，POST 接收数组。校验房间与请求头时间（允许偏差 5 分钟），用 sec_openid 识别用户，事件时间取 x-timestamp。按类型和 msg_id 在内存去重 10 分钟，最多 5 万条，重启清空。
- 403 检查房间、消息类型和时钟，401 检查推送密钥，503 表示没有游戏连接。200 表示已处理该批次，重复、无效或未映射的条目会跳过。断线不补发，未接正式直播履约上报。
- 抖音云部署：根目录 `Dockerfile` 启动 `server/cloud.js`（监听 `0.0.0.0:8000`，零外部依赖）。抖音云推送回调路径支持 `/live_data_callback` 与 `/api/live_data_callback`；游戏页面在本地打开（`web/index.html` 或 `live-demo.html`），通过 URL 参数 `?events=https://<抖音云域名>/api/events` 进行长轮询接收事件，自动以空场启动。环境变量支持 `TEST_ROOM_ID`、`TEST_GIFT_SECRET`、`TEST_COMMENT_SECRET`、`TEST_LIKE_SECRET`、`EVENTS_TOKEN`。

## 5. 前台内部事件
- 模拟面板通过 `sim:fast-forward` 快进 30 秒，通过 `sim:reset` 重置全场。两者仅供本地使用。
- `state:changed` 只携带 `{ logText }`。UI 逐条记录日志，主循环每帧读取一次快照供镜头和 HUD 共用。快照中的队列和角色为只读约定下的共享引用，不能当作历史副本保存。
