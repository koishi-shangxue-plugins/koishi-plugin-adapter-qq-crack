# koishi-plugin-adapter-qq-crack

[![npm](https://img.shields.io/npm/v/koishi-plugin-adapter-qq-crack?style=flat-square)](https://www.npmjs.com/package/koishi-plugin-adapter-qq-crack)

适用于 Koishi 的 QQ 适配器插件，重点面向 QQ 原生消息能力和私聊场景，提供更直接的组件转发与消息兼容支持。

---

有什么想要的功能自己来pr喵

---

## 主要特性

- 仅使用 AccessToken 鉴权，不再保留旧的固定 Token 模式
- 支持 `qq:json`、`qq:markdown`、`qq:rawmarkdown`、`qq:rawmarkdown-without-keyboard`
- 支持 `qq:ark`、`qq:ark24`、`qq:ark23`、`qq:ark37`
- 支持 `qq:button` 直接走 QQ 原生按钮
- 兼容 `h('markdown', ...)` 直接发送 QQ 原生 Markdown
- 兼容 `h('button', ...)` 直接发送 QQ 原生按钮
- 支持 `private:${userId}` 私聊频道 ID 方案
- 支持将 WebSocket 消息中的用户名写回 Koishi 数据库，并回填到 `session.username`
- 心跳僵死时会立即重连，尽量缩短断开时间
- 支持文件上传，富媒体文件类型选择 `type=4`
- 支持私聊引用消息

## 近期新增

- 群组基础信息：`bot.getGuild(guildId)`、`bot.getChannel(channelId)`、`bot.getChannelList(guildId)`
- 机器人群内状态：`bot.refreshBotGroupState(guildId)`，手动请求并写入 `bot.user.role`
- 群成员禁言：`bot.muteGuildMember(guildId, userId, duration)`，单位为毫秒，传 `0` 解除禁言
- 入群申请事件：`guild-member-request`，可通过 `session.bot.handleGuildMemberRequest(messageId, approve, comment?)` 同意或拒绝
- 群消息接收事件：`group-msg-receive`、`group-msg-reject`
- 新增内部 API：入群申请列表与审批、群禁言设置、入群自动审批策略与白名单管理
- 配置意图位更新为 `GROUP_AND_C2C_EVENT`，覆盖入群申请与群消息接收相关事件

## 图片发送与信息缓存

- `preferBase64Image` 默认关闭。开启后，小图通过 `file_data` 上传，`base64ImageMaxSize` 按 Base64 编码后的大小计算，范围为 0 至 5 MiB，默认 5 MiB。超出阈值时使用分片上传。
- `preferActiveDirectImage` 默认关闭。开启后，群聊和单聊中的单张纯图片可在上传时直接发送，消耗主动消息次数。适用于公网 URL 和符合直传阈值的 Base64 图片。QQ 明确返回无主动权限或发送超频，且仍可被动回复时，适配器改用被动回复。超时后请先确认消息是否送达。
- `userNameCacheTTL` 默认为 600 秒，设为 0 可禁用缓存。群成员按群和用户分别缓存，私聊单独缓存。`bot.getGuild()` 和 `bot.getChannel()` 共用群信息缓存，`bot.internal.getGroupInfo()` 可直接查询最新群信息。
- `fetchUserNameImmediately` 默认关闭。缓存过期时先返回已有数据并在后台刷新。开启后会等待刷新完成。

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

    if (!text) {
      /*
[蓝字按钮](mqqapi://aio/inlinecmd?command=消息 md&enter=false&reply=false)
[点我私聊](https://ti.qq.com/new_open_qq/index.html?appid=64&url=mqqapi%3A%2F%2Fqqrobotaio%2Fopen%3Fuin%3D2854197108)
      */
      await session.send(h('markdown', {
        content: `
https://ti.qq.com/new_open_qq/index.html?appid=64&url=mqqapi%3A%2F%2Fqqrobotaio%2Fopen%3Fuin%3D2854197108
`,
        stream: true,
      }))
    } else {
      await session.send(h('markdown', text))
    }
  })
```

#### Markdown 内联图片

在 QQ 群聊或私聊中，可以将含 base64 数据 URI 的图片元素放进 Markdown。适配器通过 [QQ 素材管理](https://bot.q.qq.com/wiki/develop/api-v2/server-inter/message/material-management.html) 上传图片，并把带宽高的素材引用插入原位置。

```ts
await session.send(h('markdown', [
  h.text('生成结果\n\n'),
  h.image(dataUri),
]))
```

素材接口支持不超过 10 MiB 的 PNG、JPEG、GIF 和 WebP。QQ 返回素材配额已满时，适配器仅回收自己上传、且已结束发送流程的临时素材，优先回收最早的一张。每个机器人仅在内存中记录最近上传的 100 个已结束发送流程的素材 ID。重启后记录清空，配额已满且没有可回收记录时，上传返回原配额错误。QQ 会转存已发送消息中的图片。

#### 发送后引用菜单

```ts
const [menuId] = await session.send(h.image(menuBuffer, 'image/png'))
if (!menuId) return
await session.send([h.quote(menuId), h.text('请引用菜单图，发送对应的序号。')])
```

QQ 适配器的 `bot.internal.getQuoteReference(channelId, messageId)` 可在发送后同步查询 QQ 引用标识。需要长期识别菜单的插件应立即保存返回值和普通消息 ID，用户回复时用 `session.quote?.id` 匹配两者。缓存按机器人和会话隔离，有效期 2 分钟，每个机器人最多保存 2048 条。缺少映射时返回 `undefined`。

普通发送的 `send` 事件在 `session.event._data` 中提供 QQ 原始发送回执。需要审核的消息通过后，该字段为 `{ response, audit }`，分别保留初始回执和审核通过事件。

群聊和私聊的 `retryExpiredReplyAsActive` 默认关闭。启用后，携带 `msg_id` 的发送收到 QQ 错误码 `40034005` 时可主动补发一次。序号去重及 `retryWhen` 配置的原样重试优先，各策略共用一次重试机会。
