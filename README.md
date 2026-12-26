# koishi-plugin-adapter-qq-crack

[![npm](https://img.shields.io/npm/v/koishi-plugin-adapter-qq-crack?style=flat-square)](https://www.npmjs.com/package/koishi-plugin-adapter-qq-crack)

在 Koishi 中接入 QQ 官方机器人，处理群聊、单聊和频道消息。适配器把 QQ 下发的用户资料、群名片和角色映射到 Satori 字段，并通过 `qq:*` 元素和 `bot.internal` 方法提供群公告、群权限、自动建议和流式回复等 QQ 专用能力。

[在线文档](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/) · [快速开始](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/guide/start.html) · [配置说明](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/guide/config.html) · [通用 API](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/dev/apis.html) · [常见问题](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/guide/faq.html)

欢迎在 [Issues](https://github.com/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack/issues) 反馈问题，也欢迎提交 PR 喵。

## 主要特性

- **接入**　使用 AppID 和 AppSecret 获取 AccessToken，支持 WebSocket 与 Webhook。群聊和单聊使用 `qq`，频道使用 `qqguild`。
- **收发消息**　支持原生 Markdown、模板、按钮、Ark、图文卡片、富媒体和引用回复。私聊频道 ID 使用 `private:${userId}`。
- **消息元素**　可直接使用 `markdown`、`button`，也支持 `qq:json`、`qq:markdown`、`qq:rawmarkdown`、`qq:rawmarkdown-without-keyboard`、`qq:button` 和 `qq:ark` 系列。
- **用户与群管理**　支持群资料、成员查询、禁言、移出成员、入群审批和自动审批策略。具体能力取决于应用权限与群主授权。
- **群操作**　通过 `bot.muteGuildMember(guildId, userId, duration)` 禁言，时长单位为毫秒，传 `0` 解除。监听 `guild-member-request` 后可用 `bot.handleGuildMemberRequest(messageId, approve, comment?)` 审批入群申请。
- **插件开发**　优先使用 `session.event` 和 Satori 标准方法。需要 QQ 专有字段时读取 `session.qq?.d`，或监听 `qq/*` 下的具体事件。

## 近期新增 · 1.0.39

**群聊和私聊戳一戳**　QQ 的 `message_type: 104` 按 OneBot 的习惯派发为 `notice`，`session.subtype` 为 `poke`，也兼容 `notice/poke` 监听器。展示文案不会触发普通消息指令。使用 `bot-poke` 时请关闭原生回戳（`pokeBack.enabled`），详见[监听戳一戳](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/dev/apis.html#group-poke)。

群聊和单聊都可以从 `session.elements` 读取当前消息的附件，从 `session.quote?.elements` 读取被引用的附件。

- **视频**　`video/mp4` 等 `video/*` 和旧版 `video` 均解析为 `video` 元素，地址在 `attrs.src`。
- **语音**　`audio.attrs.src` 保留原始地址。QQ 下发时，可从 `attrs.wavUrl` 读取 WAV 地址，从 `attrs.asr` 读取识别参考文本。详见[接收语音和视频](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/dev/qq.html#incoming-media)。

## 1.0.38 更新

| 场景 | 变化 |
| --- | --- |
| 用户资料 | 优先使用推送的头像、账号昵称和机器人标记，群名片单独保存在 `session.event.member?.nick`。新增官方用户查询与群成员分页。 |
| 群管理 | 支持分页查询群公告，接收角色、权限、主动消息开关和接收范围变化。新增 `40104002` 提示，禁止移除机器人或操作者自身。 |
| 消息回复 | 群聊和单聊的消息回复窗口延长至 60 分钟。支持从群内私聊回复原发送者、群内单人及全体提及，修正撤回路由和重试去重。 |
| 私聊交互 | 新增 `qq:suggest` 自动建议和 `bot.internal.sendPrivateStream()`，支持引用流式回复。 |
| 媒体 | 群聊可直接上传 MP3、WAV。补齐图片素材管理、分片上传参数和图文卡片校验。 |

**升级提醒**　用 `const state = await bot.internal.getCachedBotGroupState(guildId)` 查询当前群身份，再读取 `state.member_role`，适配器不再写入全局 `bot.user.role`。`userInfoApi` 默认留空。`retryWhen` 现在只筛选可安全重试的服务端错误码，详见[配置说明](https://koishi-shangxue-plugins.github.io/koishi-plugin-adapter-qq-crack/markdown/guide/config.html)。

## 图片发送与信息缓存

- `preferBase64Image` 默认关闭。开启后，小图通过 `file_data` 上传，`base64ImageMaxSize` 按 Base64 编码后的大小计算，范围为 0 至 5 MiB，默认 5 MiB。超出阈值时使用分片上传。
- `preferActiveDirectImage` 默认关闭。开启后，群聊和单聊中的单张纯图片可在上传时直接发送，消耗主动消息次数。适用于公网 URL 和符合直传阈值的 Base64 图片。QQ 明确返回无主动权限或发送超频，且仍可被动回复时，适配器改用被动回复。超时后请先确认消息是否送达。
- `userNameCacheTTL` 默认为 600 秒，设为 0 可禁用缓存。群成员按群和用户分别缓存，私聊单独缓存。`bot.getGuild()` 和 `bot.getChannel()` 共用群信息缓存，`bot.internal.getGroupInfo()` 可直接查询最新群信息。
- `fetchUserNameImmediately` 默认关闭。缓存过期时先返回已有数据并在后台刷新。开启后会等待刷新完成。

## QQ 群聊与单聊

下面的 `bot` 指本适配器的 `QQBot` 实例，示例使用 `import { h } from 'koishi'`。频道机器人 `qqguild` 使用独立的成员、消息和撤回接口。

### 用户和群成员

| 需要的数据 | 读取方式 |
| --- | --- |
| 账号昵称、头像、机器人标记 | `session.event.user?.name`、`avatar`、`isBot` |
| 当前群的名片和角色 | `session.event.member?.nick`、`session.event.member?.roles` |
| 主动查询 | `await bot.getUser(userId)` 或 `await bot.getUser(userId, guildId)` |
| 好友资料及主动消息开关 | `await bot.internal.getUserInfo(userId)` 返回 QQ 原始字段，保留 `allow_proactive_msg: false` |
| 成员、成员分页 | `await bot.getGuildMember(guildId, userId)`、`await bot.getGuildMemberList(guildId, next)`，结果中的 `next` 用于请求下一页 |
| 原始消息 | `session.qq?.d`，其中的跨应用标识不改变 Satori 的用户 ID 或群 ID |

完整的消息推送直接提供用户资料。缺失昵称时按场景查询 QQ，群成员查询需要应用权限，单聊资料查询受好友关系限制。显式查询成员或列表遇到 `40012010` 时会抛出错误。自动补全会暂停群成员查询五分钟。群名片只用于当前会话。要禁用全局昵称写入，可开启 `disableUserNamePersist`。

`userInfoApi` 现在默认留空。配置第三方地址后，QQ 查询失败时会向该地址发送 AppID 和用户 OpenID。升级时可检查已有配置，移除不再使用的地址。

### 群公告和群权限

```ts
const page = await bot.internal.getGroupAnnouncements(guildId, { limit: 10 })
if (page.next_cursor) {
  const nextPage = await bot.internal.getGroupAnnouncements(guildId, {
    cursor: page.next_cursor, limit: 10,
  })
}
const state = await bot.internal.getCachedBotGroupState(guildId)
const canRecall = state.admin_permissions?.some(
  item => item.permission === 'recall_others_message' && item.group_authorized,
)
```

公告每页最多 50 条。群权限按机器人和群分别缓存，收到状态变化后，下次读取会重新查询完整状态。请从 `state.member_role` 读取当前群身份。

移除群成员时，`40103011` 表示应用侧开关未开启，`40103012` 表示群主未授权，`40104002` 表示目标是机器人或操作者自身，QQ 不允许移除。

WebSocket 与 Webhook 共用解码逻辑。`ctx.on('qq/…', data => …)` 接收原始事件的 `d`。订阅 `GROUP_AND_C2C_EVENT` 可收到以下群事件。

| 原始事件名 | 适配行为 |
| --- | --- |
| `qq/group-member-role-change` | 触发 `guild-member-updated`，保留操作者、角色及时间 |
| `qq/group-bot-recv-scope-change` | 触发 `group-bot-recv-scope-change`，保留三种接收范围 |
| `qq/group-bot-proactive-msg-change` | 通过原始事件查看主动消息开关和前值 |
| `qq/group-bot-permission-change` | 通过原始事件查看多项权限变化 |

订阅互动事件后，按钮与快捷菜单默认按互动 ID 去重并自动回执，启用 `manualAcknowledge` 可改为手动处理。反馈和未知类型仅通过 `qq/interaction-create` 透传。

### 回复、提及和流式消息

群和私聊消息的被动回复窗口为 60 分钟，事件回复与频道消息按 5 分钟处理，均预留 2 秒。群消息可向原发送者私聊回复，需要满足平台好友条件。传入同一来源会话时，群内和私聊共用消息序号，额度由 QQ 校验。

```ts
// 收到群消息后，私聊回复原发送者
await bot.sendPrivateMessage(session.userId, '已收到你的请求。', undefined, { session })

// 以下两个例子用于有效的私聊会话
await session.send(h('qq:suggest', { prompts: ['下一页', '返回'], markdown: true }, '请选择操作'))
const id = await bot.internal.sendPrivateStream(session.userId, ['第一段', '第二段'], {
  session, contentType: 'markdown', suggestions: ['继续'],
})
const ref = bot.internal.getQuoteReference(session.channelId, id)
```

建议最多 3 条，每条 1 至 20 个字符。流式发送支持异步可迭代对象，返回消息 ID。手动控制分片可调用 `bot.internal.sendPrivateStreamMessage`。带建议时使用状态 1 → 11 → 20，仅最后一片附带建议。不带建议时使用 1 → 10。原有 `autoStreamText` 配置仍走原普通消息协议。

群内 `h.at(userId)` 可通过 Markdown 提及单人。`h('at', { type: 'all' })` 会实际通知全群，需管理员身份和群授权，并消耗全体提及额度。

### 媒体

- 群聊允许原样上传 MP3 和 WAV。单聊保留 SILK 编码路径。
- `qq:card` 的图文卡片标题限 1 至 50 字，描述限 1 至 200 字，链接和图片均需 HTTPS，长度各不超过 1024。
- `bot.internal` 提供 `prepareMediaImage`、`completeMediaImage`、`getMediaImages({ cursor })` 和 `deleteMediaImage(imageId)`。素材列表只用于查询，自动回收范围限于当前进程中由该机器人上传并已结束发送的临时素材。

## 使用示例

### 原生按钮

```ts
command
  .subcommand('.按钮2')
  .action(async ({ session }) => {
    if (!session) return

    await session.send(h('qq:button', {
      render_data: {
        label: '再来一次',
        style: 2,
      },
      action: {
        type: 2,
        permission: {
          type: 2,
        },
        data: '消息 按钮2',
        enter: true,
      },
    }))
  })

command
  .subcommand('.按钮')
  .action(async ({ session }) => {
    if (!session) return

    await session.send([
      h('markdown', '# 你好'),
      h('button', {
        text: '消息 按钮',
      }),
    ])
  })
```

### Ark 消息

```ts
command
  .subcommand('.ark24')
  .action(async ({ session }) => {
    if (!session) return

    const msg = h('qq:ark24', {
      desc: '描述文本',
      prompt: '提示文本',
      title: '标题',
      metaDesc: '详情描述',
      img: 'https://forum.koishi.xyz/uploads/default/original/1X/72b32c99d52e391ce7dfc08d7fff86bd50ae1d03.png',
      link: 'mqqapi://openhalfscreenweb/?height=1920&url=https://forum.koishi.xyz/latest',
      subTitle: '来源',
    })

    await session.send(msg)
  })
```

### Markdown 消息

```ts
command
  .subcommand('.md [text:text]')
  .action(async ({ session }, text) => {
    if (!session) return
    await session.send(h('markdown', text || '# 你好'))
  })
```

普通 `markdown` 读取子元素。需要通过属性指定 `content` 或 `stream` 时，使用 `qq:rawmarkdown-without-keyboard`。

### Markdown 内联图片

在 QQ 群聊或私聊中，可以将含 base64 数据 URI 的图片元素放进 Markdown。适配器通过 [QQ 素材管理](https://bot.q.qq.com/wiki/develop/api-v2/server-inter/message/material-management.html) 上传图片，并把带宽高的素材引用插入原位置。

```ts
await session.send(h('markdown', [
  h.text('生成结果\n\n'),
  h.image(dataUri),
]))
```

素材接口支持不超过 10 MiB 的 PNG、JPEG、GIF 和 WebP。QQ 返回素材配额已满时，适配器仅回收自己上传、且已结束发送流程的临时素材，优先回收最早的一张。每个机器人仅在内存中记录最近上传的 100 个已结束发送流程的素材 ID。重启后记录清空，配额已满且没有可回收记录时，上传返回原配额错误。QQ 会转存已发送消息中的图片。

### 发送后引用菜单

```ts
const [menuId] = await session.send(h.image(menuBuffer, 'image/png'))
if (!menuId) return
await session.send([h.quote(menuId), h.text('请引用菜单图，发送对应的序号。')])
```

QQ 适配器的 `bot.internal.getQuoteReference(channelId, messageId)` 可在发送后同步查询 QQ 引用标识。需要长期识别菜单的插件应立即保存返回值和普通消息 ID，用户回复时用 `session.quote?.id` 匹配两者。缓存按机器人和会话隔离，有效期 2 分钟，每个机器人最多保存 2048 条。缺少映射时返回 `undefined`。

普通发送的 `send` 事件在 `session.event._data` 中提供 QQ 原始发送回执。需要审核的消息通过后，该字段为 `{ response, audit }`，分别保留初始回执和审核通过事件。

### 回复失败与重试

群聊和私聊的 `retryExpiredReplyAsActive` 默认关闭。启用后，携带 `msg_id` 的发送收到 QQ 错误码 `40034005` 时可主动补发一次。收到 `40054005` 时保留原序号并返回错误。对 GET 和带 `msg_id`、`msg_seq` 的请求，QQ 明确返回八位 5 开头的业务错误码时最多原样重试两次。`retryWhen` 留空时涵盖该范围，填写后只重试范围内指定的错误码。凭证错误 `40011027` 单独刷新一次。
