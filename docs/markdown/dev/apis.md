# 通用 API

本页介绍消息模板、群管理与事件。用户资料、群转私聊、引用菜单、自动建议、流式单聊和媒体示例见 [QQ 群聊与单聊](/markdown/dev/qq)。

以下示例在插件异步回调中使用 `session` 和 `ctx`。`h` 从 `koishi` 导入。QQ 专用接口要求 `session.platform === 'qq'`，此时可用 `const bot = session.bot as QQBot`，类型由 `koishi-plugin-adapter-qq-crack` 导出。

## `markdown`

`markdown` 读取子元素，可以组合文本、内嵌图片和按钮。要用对象属性传入 `content` 或 `stream`，请选择 `qq:rawmarkdown-without-keyboard`。

### 最简单写法

```ts
await session.send(h('markdown', '# 你好\n## 这是 Markdown'))
```

### 对象写法

```ts
await session.send(h('qq:rawmarkdown-without-keyboard', {
  content: '# 你好\n## 这是 Markdown',
}))
```

### 流式首包写法

```ts
await session.send(h('qq:rawmarkdown-without-keyboard', {
  content: '# 你好\n## 这是 Markdown',
  stream: true,
}))
```

这里的 `stream: true` 是适配器内部的快捷写法，表示自动附加：

```ts
stream: {
  state: 1,
  reset: false,
}
```

注意：

- 这里只会自动进入流式状态
- 不会自动发送 `state = 10`

## `qq:rawmarkdown-without-keyboard`

该元素可以用子元素或对象指定正文，不附带键盘。

```ts
await session.send(h('qq:rawmarkdown-without-keyboard', '# 你好\n这是原生 Markdown'))
```

也支持对象写法：

```ts
await session.send(h('qq:rawmarkdown-without-keyboard', {
  content: '# 你好\n这是原生 Markdown',
  stream: true,
}))
```

## `qq:rawmarkdown`

用于发送原生 Markdown，同时允许你自己携带 `keyboard`。

```ts
await session.send(h('qq:rawmarkdown', {
  markdown: {
    content: '# 标题\n这是正文',
  },
  keyboard: {
    content: {
      rows: [
        {
          buttons: [
            {
              render_data: {
                label: '再来一次',
                style: 1,
              },
              action: {
                type: 2,
                permission: { type: 2 },
                data: '重新执行',
                enter: true,
              },
            },
          ],
        },
      ],
    },
  },
}))
```

如果你只是想传文本内容，也可以写成：

```ts
await session.send(h('qq:rawmarkdown', {
  content: '# 标题\n这是正文',
  stream: true,
}))
```

## `qq:markdown`

推荐用于“模板 Markdown”消息，也就是你已经在 QQ 官方后台申请好了 Markdown 模板 ID。

### 模板写法

```ts
await session.send(h('qq:markdown', {
  markdown: {
    custom_template_id: '你的模板ID',
    params: [
      { key: 'text1', values: ['第一个参数'] },
      { key: 'text2', values: ['第二个参数'] },
    ],
  },
  keyboard: {
    id: '你的按钮模板ID',
  },
}))
```

### 兼容快捷写法

如果你直接传字符串或 `content`，当前适配器也会把它当成原生 Markdown 内容处理。

```ts
await session.send(h('qq:markdown', '# 你好\n## 这是 Markdown'))
```

```ts
await session.send(h('qq:markdown', {
  content: '# 你好\n## 这是 Markdown',
  stream: true,
}))
```

但如果你明确在发模板消息，还是建议使用完整对象写法。

## `qq:json`

这个元素主要用于发送 QQ 按钮模板 JSON。

### 直接传模板 ID

```ts
await session.send(h('qq:json', '123456789'))
```

### 对象写法

```ts
await session.send(h('qq:json', {
  keyboard: {
    id: '123456789',
  },
}))
```

也兼容：

```ts
await session.send(h('qq:json', {
  id: '123456789',
}))
```

## `qq:ark24`

用于发送 QQ 官方 ARK 24 模板，也就是文本 + 缩略图模板。

```ts
await session.send(h('qq:ark24', {
  desc: '描述文本',
  prompt: '提示文本',
  title: '标题',
  metaDesc: '详情描述',
  img: 'https://example.com/cover.jpg',
  link: 'https://example.com',
  subTitle: '来源',
}))
```

如果你要包装 `mqqapi://` 地址，也可以这样写：

```ts
await session.send(h('qq:ark24', {
  desc: '半屏打开网页',
  prompt: '点击打开',
  title: '半屏网页测试',
  metaDesc: '通过 ARK24 打开半屏网页',
  img: 'https://example.com/cover.jpg',
  link: 'mqqapi://openhalfscreenweb/?height=1920&url=https%3A%2F%2Fexample.com',
  subTitle: 'adapter-qq-crack',
}))
```

字段说明：

- `desc`：描述文本
- `prompt`：提示文本
- `title`：标题
- `metaDesc`：详情描述
- `img`：缩略图链接
- `link`：点击后的跳转链接
- `subTitle`：来源文本

## `qq:ark23`

用于发送 QQ 官方 ARK 23 模板，也就是链接 + 文本列表模板。

```ts
await session.send(h('qq:ark23', {
  desc: '任务状态',
  prompt: '状态通知',
  list: [
    { desc: '需求标题：UI 问题解决' },
    { desc: '当前状态：体验中' },
    { desc: '已评审', link: 'https://example.com/review' },
    { desc: '开发中', link: 'https://example.com/dev' },
  ],
}))
```

字段说明：

- `desc`：描述文本
- `prompt`：提示文本
- `list`：列表数组
- `list[].desc`：列表文字
- `list[].link`：可选，存在时显示为链接

## `qq:ark37`

用于发送 QQ 官方 ARK 37 模板，也就是大图模板。

```ts
await session.send(h('qq:ark37', {
  prompt: '通知提醒',
  metaTitle: '标题',
  metaSubTitle: '子标题',
  metaCover: 'https://example.com/cover.jpg',
  metaUrl: 'https://example.com',
}))
```

字段说明：

- `prompt`：提示文本
- `metaTitle`：标题
- `metaSubTitle`：子标题
- `metaCover`：大图链接
- `metaUrl`：跳转链接

## `qq:ark`

如果上面三个封装模板不够用，也可以直接传原始 `ark` 结构。

```ts
await session.send(h('qq:ark', {
  template_id: 24,
  kv: [
    { key: '#DESC#', value: '描述文本' },
    { key: '#PROMPT#', value: '提示文本' },
    { key: '#TITLE#', value: '标题' },
    { key: '#METADESC#', value: '详情描述' },
    { key: '#IMG#', value: 'https://example.com/cover.jpg' },
    { key: '#LINK#', value: 'https://example.com' },
    { key: '#SUBTITLE#', value: '来源' },
  ],
}))
```

如果你的数据本身就是完整的 `ark` 对象，也可以这样传：

```ts
await session.send(h('qq:ark', {
  ark: {
    template_id: 37,
    kv: [
      { key: '#PROMPT#', value: '通知提醒' },
      { key: '#METATITLE#', value: '标题' },
      { key: '#METASUBTITLE#', value: '子标题' },
      { key: '#METACOVER#', value: 'https://example.com/cover.jpg' },
      { key: '#METAURL#', value: 'https://example.com' },
    ],
  },
}))
```

<a id="legacy-stream"></a>

## `stream` 的两种写法

本节使用普通消息接口。单聊里如需自动收尾或附带建议，请看 [sendPrivateStream](/markdown/dev/qq#private-stream)。

当前推荐统一写成 `stream`。

### `stream: true`

这是适配器内部的布尔快捷开关：

```ts
await session.send(h('qq:rawmarkdown-without-keyboard', {
  content: '正在生成中',
  stream: true,
}))
```

作用：

- 自动附加 `state = 1`
- 方便快速进入流式状态

### `stream: { ... }`

这是 QQ 官方原始流式对象：

```ts
await session.send(h('qq:rawmarkdown-without-keyboard', {
  content: '完整消息',
  stream: {
    state: 10,
    id: streamId,
    index: 1,
    reset: true,
  },
}))
```

如果你自己显式传了对象形式的 `stream`，它的优先级更高。

## 自动纯文本流式

`autoStreamText` 按会话类型选择，默认空数组。以下配置只为群聊和单聊启用普通消息的自动流式发送。

```json
{
  "autoStreamText": ["private", "group"]
}
```

带来源会话的纯文本会转为 Markdown，附加 `state = 1`。同一会话的续片复用消息 ID 并递增序号。带附件、按钮或复杂元素的消息仍使用原有发送路径。详见[配置说明](/markdown/guide/config#stream-options)。

## 注意事项

### 1. 原生 Markdown 是 QQ 客户端自己的渲染

不同客户端对同一条 Markdown 的表现可能不同，尤其是：

- Windows QQ
- 手机 QQ

### 2. 蓝字按钮本质是 Markdown 链接

例如：

```md
[蓝字按钮](mqqapi://aio/inlinecmd?command=帮助&enter=false&reply=false)
```

### 3. 自动流式不会自动结束

如果你用了 `stream: true`，适配器只会帮你发首包。结束流式这一步仍然需要你自己决定时机，并显式发送 `state = 10`。

## 群组信息

### `bot.getGuild(guildId)`

获取群基础信息，返回 `Universal.Guild`。这里的 `guildId` 就是群事件里的 `group_openid`，也是 `session.guildId`。

```ts
const guild = await bot.getGuild(session.guildId)
console.log(guild.name)
```

### `bot.getChannel(channelId)`

获取频道信息，返回 `Universal.Channel`。QQ 群的 `channelId` 与 `guildId` 相同；私聊频道会识别 `private:userId` 格式并转去调用 `getUser`。

```ts
const channel = await bot.getChannel(session.channelId)
console.log(channel.name, channel.type)
```

### `bot.getChannelList(guildId)`

群场景下返回当前群对应的频道信息。

```ts
const { data } = await bot.getChannelList(session.guildId)
```

<a id="group-state"></a>

## 机器人群内状态

### `bot.refreshBotGroupState(guildId)`

调用此方法会主动刷新当前群的缓存并返回状态。1.0.38 起应读取返回值的 `member_role`，不再通过全局 `bot.user.role` 取群身份。不同群的权限分别保存。

```ts
const state = await bot.internal.getCachedBotGroupState(session.guildId)
const authorized = state.admin_permissions?.some(
  item => item.permission === 'remove_member' && item.group_authorized,
)
console.log(state.member_role, state.recv_msg_setting, authorized)
```

| 调用 | 何时使用 |
| --- | --- |
| `bot.internal.getCachedBotGroupState(guildId)` | 日常查询，复用缓存。角色、权限、主动开关或接收范围变化后，下次读取会拉取完整状态 |
| `bot.refreshBotGroupState(guildId)` | 需要立即刷新缓存并使用最新返回值 |
| `bot.internal.getBotGroupState(guildId)` | 直接查 QQ 原始接口，跳过缓存 |

`allow_proactive_msg` 控制主动消息。`admin_permissions` 中的权限名包括 `remove_member`、`recall_others_message`、`at_all_members`。`group_authorized` 只表示群主授权，仍需检查开放平台应用权限。`bot.internal.getGroupInfo(guildId)` 可查询群基础信息及可选的 `union_group_openid`、`owner_openid`、`owner_union_openid`。

## 查询群公告 {#announcements}

`bot.internal.getGroupAnnouncements(guildId, { cursor, limit })` 默认每页 10 条，最多 50 条。第一次省略 `cursor`，只有在 `next_cursor` 有值时才继续。

```ts
const page = await bot.internal.getGroupAnnouncements(session.guildId, { limit: 10 })
for (const item of page.announces) {
  // type 可以区分入群须知和普通公告
  console.log(item.type, item.pinned, item.publisher_name, item.images?.length)
}
if (page.next_cursor) {
  const more = await bot.internal.getGroupAnnouncements(session.guildId, {
    cursor: page.next_cursor, limit: 10,
  })
  // 末页的 more.announces 也可能为空
}
```

出现 `11253` 时检查应用的接口权限。群公告查询与频道公告创建、删除是不同接口。

## 群成员禁言

### `bot.muteGuildMember(guildId, userId, duration, reason?)`

禁言时间单位是毫秒，传入 `0` 表示解除禁言。该能力要求机器人具有群管理员权限。

```ts
// 禁言 30 秒
await bot.muteGuildMember(session.guildId, session.userId, 30_000)

// 解除禁言
await bot.muteGuildMember(session.guildId, session.userId, 0)
```

### 内部查询与设置

```ts
// 查询当前群禁言状态
const setting = await bot.internal.getRestrictChatSetting(groupOpenid)

// 直接设置成员禁言
await bot.internal.setRestrictChatSetting(groupOpenid, {
  members: [{
    op: 'add',
    member_openid: userId,
    mute_expire_at: new Date(Date.now() + 30_000).toISOString(),
  }],
})
```

`op` 支持：

- `add`：增加禁言
- `update`：更新禁言到期时间
- `del`：解除禁言

## 移出群成员

请先验证指令发起者的管理权限和目标成员身份。以下示例中的 `targetId` 是已核对的普通成员 OpenID。

### `bot.kickGuildMember(guildId, userId)`

移出指定群成员。

```ts
await bot.kickGuildMember(session.guildId, targetId)
```

### `bot.kickGuildMembers(guildId, userIds)`

批量移出群成员。腾讯平台单次 API 上限为 20 人，适配器内部已内置自动分批切片处理机制，调用方直接传入完整成员列表即可。

```ts
await bot.kickGuildMembers(session.guildId, ['openid_1', 'openid_2'])
```

### 内部批量接口调用

```ts
await bot.internal.batchRemoveGroupMembers(groupOpenid, {
  member_openids: [memberOpenid],
})
```

> **成功效果示意**：
> 
> ![成功移出群成员与系统通知](/images/group-manage/kick-success.png)

::: tip 权限提示
机器人需要群管理员身份、开放平台开关和群主授权。`40103011` 和 `40103012` 分别对应应用侧和群主侧开关。`40104002` 表示目标为机器人或操作者自身。见 [移出群成员排查](/markdown/guide/faq#errors)。
:::

## 入群申请

### 监听入群申请

`GROUP_JOIN_REQUEST` 会被适配成 Koishi 事件 `guild-member-request`。

```ts
ctx.on('guild-member-request', async (session) => {
  console.log(session.guildId)
  console.log(session.userId)
  console.log(session.messageId)
})
```

事件字段对应关系：

- `session.guildId`：`group_openid`
- `session.userId`：`member_openid`
- `session.messageId`：`join_request_id`
- `session.content`：验证信息文本

### 自动同意

```ts
ctx.on('guild-member-request', async (session) => {
  await session.bot.handleGuildMemberRequest(session.messageId, true)
})
```

### 拒绝申请

```ts
await session.bot.handleGuildMemberRequest(session.messageId, false, '拒绝原因')
```

### 获取入群申请列表

```ts
const { list, next_cursor } = await bot.internal.getJoinRequestList(groupOpenid, {
  cursor: '',
  limit: 20,
})
```

### 直接审批

```ts
// 同意
await bot.internal.approveJoinRequest(groupOpenid, memberOpenid, {
  op: 'approve',
  join_request_id,
})

// 拒绝并拉黑
await bot.internal.approveJoinRequest(groupOpenid, memberOpenid, {
  op: 'decline',
  join_request_id,
  reject_reason: '不符合入群要求',
  add_to_member_blacklist: true,
})
```

<a id="group-events"></a>

## 群消息接收事件

订阅 `GROUP_AND_C2C_EVENT` 后，使用 `group-bot-recv-scope-change` 监听三种接收范围。旧的 `group-msg-receive` 和 `group-msg-reject` 仅用于兼容旧事件。

```ts
ctx.on('qq/group-bot-recv-scope-change', data => {
  console.log(data.previous_recv_msg_setting, data.recv_msg_setting)
})
```

`all` 表示接收全部消息，`only_mention` 表示仅接收提及，`mention_and_context` 表示提及及相关上下文。接收范围与能否主动发消息分别由两个字段控制。

### 标准事件与原始事件

WebSocket 和 Webhook 使用相同的事件映射。`ctx.on('qq/…', handler)` 的参数是原始 `d`。适配后的会话通过 `session.qq` 保留完整事件，`session.qq?.d` 对应原始数据。处理同一业务时只选一个入口，以免重复执行。

| 原始事件 | 适配行为 |
| --- | --- |
| `qq/group-member-role-change` | 派发 `guild-member-updated`。可读 `session.operatorId`、`session.event.member?.roles` 与毫秒时间戳。前后角色保存在 `previous_member_role`、`member_role` |
| `qq/group-bot-recv-scope-change` | 派发 `group-bot-recv-scope-change`，保留前后接收范围 |
| `qq/group-bot-proactive-msg-change` | 通过原始事件读取 `previous_allow_proactive_msg` 和 `allow_proactive_msg` |
| `qq/group-bot-permission-change` | 通过原始事件读取 `changes` 数组中的 `permission` 和 `enabled`，同一事件可能含多项变化 |
| `qq/c2c-msg-receive`、`qq/c2c-msg-reject` | 分别派发 `c2c-msg-receive`、`c2c-msg-reject`，表示用户开启或关闭单聊主动消息 |
| `qq/group-member-add`、`qq/group-member-remove` | 分别派发 `guild-member-added`、`guild-member-removed`。这两项需订阅 `GROUP_MEMBER_EVENT` |

### 监听群聊和私聊戳一戳 {#group-poke}

从 1.0.39 起，适配器按 OneBot 的约定派发戳一戳通知。监听 `notice`，再检查 `session.subtype`。也可以直接监听 `notice/poke`，两种写法选一种，避免重复响应。

```ts
ctx.on('notice', session => {
  if (session.platform !== 'qq' || session.subtype !== 'poke') return
  if (session.targetId !== session.selfId) return
  // session.userId 是发起人。可按用户设置冷却时间，避免连续回复。
  if (session.isDirect) return session.send('收到你的戳一戳啦')
})
```

QQ 在[群聊](https://bot.q.qq.com/wiki/develop/api-v2/autogen/event/group_message_create.html)和[单聊](https://bot.q.qq.com/wiki/develop/api-v2/autogen/event/c2c_message_create.html)推送的 `d` 中下发 `message_type: 104` 和 `nudge`。适配器处理 `GROUP_MESSAGE_CREATE`、`GROUP_AT_MESSAGE_CREATE` 和 `C2C_MESSAGE_CREATE`。平台未必会推送群内其他成员之间的动作。

| QQ 字段 | 适配结果 |
| --- | --- |
| `nudge.from` | 发起人，读取 `session.userId`、`session.event.user` 和 `session.event.member?.nick` |
| `nudge.to` | 目标，读取 `session.targetId`。私聊收件人、群聊中标有 `is_you` 或 OpenID 匹配当前机器人的目标均映射为 `session.selfId` |
| `group_openid`、`id` | 群 ID 同时写入 `session.guildId` 和 `session.channelId`。私聊只有 `private:` 开头的频道 ID。消息 ID 写入 `session.messageId` |
| `nudge.action`、`content` | 动作名称和展示文案保留在原始数据中，不写入普通消息正文 |

直接监听 `qq/group-message-create`、`qq/group-at-message-create` 或 `qq/c2c-message-create` 的插件仍会收到原始数据。自行解析指令、统计发言或转发时，请先跳过 `data.message_type === 104`，避免把昵称或动作文案当成用户输入。通知缺少必要的身份字段时，只保留原始事件。普通文字包含「戳一戳」不会变成通知。

#### 对接现有插件

仅戳一戳会话提供只读的 `session.onebot` 通知字段，包括 `user_id`、`target_id`、`self_id` 和群聊的 `group_id`。这些 ID 均为字符串，请勿转成数字。会话平台仍为 `qq`，使用 `ctx.platform('onebot')` 的插件需要自行放行 `qq`。

使用 [bot-poke](https://github.com/Star-Hikari/bot-poke/blob/master/src/index.ts#L113) 时，请关闭「戳回去」并保留至少一种普通回复。QQ 官方的[群聊发送](https://bot.q.qq.com/wiki/develop/api-v2/autogen/api/v2_groups_group_openid_messages.post.html)和[私聊发送](https://bot.q.qq.com/wiki/develop/api-v2/autogen/api/v2_users_user_openid_messages.post.html)接口目前均未列出原生戳一戳。适配器不提供 NapCat 的 `send_poke`、`group_poke` 或 `friend_poke`。

### 互动回调

订阅 `INTERACTIONS` 后，可用 `qq/interaction-create` 读取互动类型和 `data.resolved`。默认按 ID 自动回执，手动模式见 [manualAcknowledge](/markdown/guide/config#intents)。

| 类型 | 默认处理 |
| --- | --- |
| 11 按钮 | 自动回执。存在 `button_id` 时派发 `interaction/button` |
| 12 快捷菜单 | 自动回执，保留原始回调，不自动执行命令 |
| 13 消息反馈 | 只透传。建议点击可见 `feedback_opt: 'PROMPTCLICK'`，实际指令按用户消息处理 |
| 未知类型 | 只透传，不发送自动回执 |

```ts
ctx.on('qq/interaction-create', event => {
  if (event.type === 13 && event.data?.resolved?.feedback_opt === 'PROMPTCLICK') {
    // 这里只统计建议点击，具体业务留给消息处理器
  }
})
```

## 入群自动审批策略

### 查询策略列表

```ts
const { strategies, next_cursor } = await bot.internal.getJoinApprovalStrategyList({
  cursor: '',
  limit: 20,
})
```

### 创建策略

```ts
await bot.internal.createJoinApprovalStrategy({
  group_openids: [groupOpenid],
  is_enable: 'on',
  expire_at: '',
})
```

也可以使用 QQ 群号：

```ts
await bot.internal.createJoinApprovalStrategy({
  group_ids: ['123456789'],
})
```

### 修改策略

```ts
// 关闭策略
await bot.internal.modifyJoinApprovalStrategy(strategyId, {
  is_enable: 'off',
})

// 新增关联群
await bot.internal.modifyJoinApprovalStrategy(strategyId, {
  group_action: {
    op: 'add',
    group_openids: [groupOpenid],
  },
})
```

### 删除策略

```ts
await bot.internal.deleteJoinApprovalStrategy(strategyId)
```

### 执行策略

对策略关联的全部群发起全量扫描，自动审批命中白名单的入群申请。

```ts
await bot.internal.executeJoinApprovalStrategy(strategyId)
```

### 修改白名单

```ts
await bot.internal.modifyJoinApprovalStrategyWhitelist(strategyId, {
  op: 'add',
  whitelist_users: ['1234567', '1234568'],
})
```

`op` 支持 `add` 和 `del`。
