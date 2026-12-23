# 配置说明

以下配置对应适配器 **1.0.39**，默认值来自 [src/config.ts](https://github.com/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack/blob/0037a60/src/config.ts)。连接重试由 Koishi 的 WebSocket 客户端管理，接口重试由 [retryWhen](#retries) 控制。

## 连接与鉴权 {#connection}

| 配置 | 类型与默认值 | 用途 |
| --- | --- | --- |
| `id` | 字符串，必填 | [开发设置](https://q.qq.com/qqbot/#/developer/developer-setting)中的机器人 AppID |
| `secret` | 字符串 | 获取 AccessToken 的 AppSecret |
| `type` | `private` | 按开放平台应用类型选择 `public` 或 `private`，与群聊、私聊的选择无关 |
| `protocol` | `websocket` | 可选 `websocket` 或 `webhook` |
| `endpoint` | `https://api.bot.qq.com/` | OpenAPI 根地址。覆盖时请确认服务可信 |
| `sandbox` | `false` | 将接口地址切换到沙箱环境 |
| `gatewayUrl` | 留空 | WebSocket 模式下覆盖网关地址，默认从 QQ 查询 |
| `path` | `/qq` | Webhook 模式下的回调路径 |
| `loggerinfo` | `false` | 调试日志可能包含消息内容和用户标识，排查完成后建议关闭 |

使用 Webhook 时，启用 `server` 服务，为回调配置公网 HTTPS 地址。假设对外地址为 `https://bot.example.com`，使用默认路径时在 QQ 后台填写 `https://bot.example.com/qq`。

## 事件订阅 {#intents}

`intents` 是位集，默认已包含以下三项。手动选择过事件的用户，升级后可对照检查。

| 意图位 | 事件 |
| --- | --- |
| `GROUP_AND_C2C_EVENT`（`1 << 25`） | 群消息、单聊、入群申请、角色变更、机器人权限、接收范围和主动消息开关 |
| `GROUP_MEMBER_EVENT`（`1 << 24`） | 成员加入或离开群聊 |
| `INTERACTIONS`（`1 << 26`） | 按钮、快捷菜单、消息反馈等互动 |

`manualAcknowledge` 默认为 `false`。适配器按互动 ID 去重并自动响应类型 11 和 12。启用后，插件自行调用 `bot.internal.acknowledgeInteraction(id, { code: 0 })`。反馈和未知类型仅透传。详见 [事件映射](/markdown/dev/apis#group-events)。

## 接口重试 {#retries}

### retryWhen

`number[]`，默认 `[]`。适配器只对 GET 或带有 `msg_id` 和整数 `msg_seq` 的请求，在 QQ 明确返回 `50000000–59999999` 业务错误时原样重试，最多两次。第一次约等 1 秒，第二次约等 2 秒，并加入少量随机延迟。

- 留空时允许上述范围内的全部业务码。填写列表后，只重试其中符合范围的错误。
- 发送时保留原序号。`40054005` 表示重复序号，适配器返回错误，避免换号后重复送达。
- `40011027` 单独刷新凭证一次，并发刷新会合并。网络超时无法确定是否送达，消息请求不会因此盲目重发。

### retryExpiredReplyAsActive

`boolean`，默认 `false`。开启后，群聊或单聊带 `msg_id` 的被动回复被 QQ 以 `40034005` 拒绝时，可去掉被动字段再主动发送一次。需要主动消息权限，可能消耗主动额度。此项不会延长原消息的回复窗口。

## 资料与缓存 {#profiles}

| 配置 | 默认值 | 行为 |
| --- | --- | --- |
| `userInfoApi` | 留空 | 默认使用 QQ 官方接口。配置第三方地址后，官方查询失败时会向该地址发送 `appid`、`openid`。升级时请检查原有配置 |
| `userNameCacheTTL` | `600` | 秒数，作用于用户、群和频道信息缓存，设为 `0` 禁用。群成员按群和用户隔离 |
| `fetchUserNameImmediately` | `false` | 昵称和群、频道信息过期后，默认先返回旧值并在后台更新。开启后会等待查询结果。首次查询没有旧值时会等待 |
| `disableUserNamePersist` | `false` | 设为 `true` 后关闭向已有 Koishi 用户记录写入账号昵称。群名片始终单独处理 |

## 提及与流式消息 {#stream-options}

`useMarkdownIfAt` 默认为 `true`。群里发送 `h.at(userId)` 时可切换到 Markdown。禁用后纯文本会忽略单人提及。显式的全体提及仍可能通知全群。

`autoStreamText` 是数组，默认 `[]`。可选 `private`、`group`、`guild`。例如，只在私聊和群聊启用普通消息的自动流式发送。

```json
{
  "autoStreamText": ["private", "group"]
}
```

此设置用于带有来源会话的纯文本，按普通接口的 `stream` 字段发送，需自行结束。图片、音频、视频或按钮消息走各自的发送流程。想自动结束单聊流式回复并附带建议，可直接使用 [sendPrivateStream](/markdown/dev/qq#private-stream)，无需打开该配置。

## 图片上传 {#images}

| 配置 | 默认值 | 行为 |
| --- | --- | --- |
| `preferBase64Image` | `false` | 开启后，符合阈值的小图优先用 `file_data` 上传，超限时分片上传 |
| `base64ImageMaxSize` | `5` | 开启 Base64 后可设置 0 至 5 MiB，按编码后的长度计算 |
| `preferActiveDirectImage` | `false` | 群聊或单聊仅发送一张图片时，尝试在上传时直接发出，适用于公网 URL 和符合直传阈值的 Base64 图片 |

主动直发会消耗主动消息额度。仅当平台明确拒绝主动发送且原会话仍可被动回复时，适配器才回退。超时后先检查消息是否已经送达。Markdown 内嵌图片另走 [素材管理](/markdown/dev/qq#media)。

## 指令菜单与面板

| 配置 | 默认值 | 行为 |
| --- | --- | --- |
| `privateSlash` | `false` | 开启后将 Koishi 斜杠指令同步到单聊菜单 |
| `privateMenu` | `[]` | 关闭 `privateSlash` 时生效，最多 10 项。支持发送、链接、菜单和开关，每个子菜单最多 5 项 |
| `groupSlash` | `false` | 开启后将斜杠指令同步到群聊面板 |
| `groupPanels` | `[]` | 关闭 `groupSlash` 时生效，最多 20 项。支持指令和链接，可用 `onlyAdmin` 限制为管理员操作 |

自定义列表留空时跳过对应同步。非空列表会覆盖现有配置，修改前请核对需要保留的菜单和面板。
