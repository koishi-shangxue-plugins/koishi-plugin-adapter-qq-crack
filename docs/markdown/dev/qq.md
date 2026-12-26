# QQ 群聊与单聊

本页适用于 `koishi-plugin-adapter-qq-crack@1.0.39` 的 `qq` 平台。优先使用 Satori 的 `session.event`、`session.send` 和 `bot` 方法。QQ 特有的群权限、素材和流式消息接口位于 `bot.internal`。频道 `qqguild` 有独立的消息与成员接口。

## 读取用户资料 {#profiles}

要显示用户在当前群的名字，优先取 `member.nick`，再回退到 `user.name`。如果只需要展示资料，先读当前推送可以省去一次网络请求。

```ts
import { h, type Session } from 'koishi'
import type { QQBot } from 'koishi-plugin-adapter-qq-crack'

export async function showProfile(session: Session) {
  if (session.platform !== 'qq') return
  const { user, member } = session.event
  const displayName = member?.nick || user?.name || '未提供昵称'
  const bot = session.bot as QQBot
  const avatar = user?.avatar || (await bot.getUser(session.userId, session.guildId)).avatar
  await session.send([h.text(displayName), ...(avatar ? [h.image(avatar)] : [])])
}
```

| QQ 推送 | 在 Koishi 中读取 | 使用建议 |
| --- | --- | --- |
| `author.id` | `session.userId` | 缺失时，群内取 `member_openid`，单聊取 `user_openid` |
| `author.username`、`avatar`、`bot` | `session.event.user` 的 `name`、`avatar`、`isBot` | 优先使用官方头像，缺失时可回退到缓存或默认头像地址。`false` 明确表示普通账号 |
| `author.member_nickname` | `session.event.member?.nick` | 群名片与账号昵称分开，避免覆盖其他群中的显示名 |
| `author.member_role` | `session.event.member?.roles` | 从每个角色的 `id` 读取 `member`、`admin` 或 `owner` |
| `mentions` | `session.elements` 中的 `at` 元素 | 显示名优先使用群名片。缺少提及记录时，不把正文中任意类似标签的文本解析为提及 |
| `union_openid`、`union_group_openid` | `session.qq?.d` 中对应的原始字段 | 保留原始跨应用标识，不改变 Koishi 用户或群绑定 |

### 主动查询和分页

下文片段运行在异步处理函数中，`session` 是当前 QQ 会话，`bot` 为上例中的 `QQBot` 实例。下表列出返回值的区别。

| 调用 | 返回内容 |
| --- | --- |
| `bot.getUser(userId, guildId?)` | 标准用户对象。传入群 ID 可以使用对应的群成员资料缓存 |
| `bot.internal.getUserInfo(userId)` | 官方用户资料，含可选的 `username`、`avatar`、`union_openid` 和 `allow_proactive_msg`。主动消息权限应区分 `false` 与未提供 |
| `bot.getGuildMember(guildId, userId)` | 群成员的 `user`、`nick`、`roles` 和毫秒时间戳 `joinedAt`，实际字段取决于 QQ 响应 |
| `bot.getGuildMemberList(guildId, next?)` | 标准分页结果 `{ data, next }`，下一页传入 `next` |
| `bot.internal.getGroupMember(guildId, userId)`、`getGroupMembers(guildId, { cursor })` | QQ 原始成员或分页数据，保留 `next_cursor` |

```ts
if (session.guildId && !session.isDirect) {
  const page = await bot.getGuildMemberList(session.guildId)
  const names = page.data.map(m => m.nick || m.user?.name).filter(Boolean)
  if (page.next) {
    const nextPage = await bot.getGuildMemberList(session.guildId, page.next)
    // 继续处理 nextPage.data
  }
}
```

成员详情和列表需要单独的应用权限。`40012010` 表示没有接口访问权限，不能把这次查询当作空列表。好友关系也会影响官方用户资料查询。详见 [排查资料缺失](/markdown/guide/faq#profiles)。

## 被动回复和提及 {#replies}

| 来源 | 自动使用的标识 | 适配器判断窗口 |
| --- | --- | --- |
| QQ 群消息与单聊消息 | `msg_id` | 60 分钟 |
| QQ 频道消息 | `msg_id` | 5 分钟 |
| 支持被动回复的事件 | 外层 `event_id` | 5 分钟 |

适配器会预留 2 秒。`msg_id` 和 `event_id` 互斥。群事件支持 `GROUP_ADD_ROBOT`、`GROUP_BOT_RECV_SCOPE_CHANGE` 和 `INTERACTION_CREATE`。单聊事件支持 `FRIEND_ADD`、`C2C_MSG_RECEIVE` 和 `INTERACTION_CREATE`。富媒体不会携带 `event_id`。

### 从群消息私聊回复原发送者

```ts
if (session.platform === 'qq' && !session.isDirect && session.guildId) {
  await bot.sendPrivateMessage(session.userId, '已收到你的点歌请求。', undefined, { session })
}
```

第四个参数传原始群会话。只能向原发送者回复，需要满足平台好友条件。群内与私聊回复共用来源消息的序号和额度。适配器不会在群回复失败后自动改投私聊。

### 提及与撤回

群内可用 `await session.send([h.at(session.userId), h.text(' 已收到')])` 提及单人，默认通过 Markdown 发送。`h('at', { type: 'all' })` 会实际通知全群，需要管理员权限、群授权及可用额度。不要把普通用户输入直接拼成 QQ 控制标签。

撤回时用 `await bot.deleteMessage(channelId, messageId)`。传入消息所在的频道 ID，群聊用群 OpenID，单聊用 `private:用户OpenID`。群消息撤回失败后不会转到私聊接口。`40064010` 视为本机器人已完成撤回，`40064009` 表示其他成员已撤回。

## 引用已发送的消息 {#quotes}

`session.send()` 返回消息 ID 数组。要引用刚发出的菜单图，取第一条 ID 传给 `h.quote` 即可。下面的函数接收已经生成好的 PNG 图片。

```ts
import { h, type Session } from 'koishi'
import type { QQBot } from 'koishi-plugin-adapter-qq-crack'

export async function sendMenu(session: Session, png: Buffer) {
  if (session.platform !== 'qq') return
  const bot = session.bot as QQBot
  const [menuId] = await session.send(h.image(png, 'image/png'))
  if (!menuId) return
  const ref = bot.internal.getQuoteReference(session.channelId, menuId)
  await session.send([h.quote(menuId), h.text('请引用菜单图，发送歌曲序号。')])
  return { menuId, ref }
}
```

需要稍后识别用户回复时，按机器人、会话和用户保存返回的两个标识。收到回复后，先确认 `session.quote?.id` 有值，再与 `menuId` 或 `ref` 比较。QQ 回执缺少 `ext_info.ref_idx` 时 `ref` 可能为空。引用映射仅在内存保留 2 分钟，每个机器人最多 2048 条。无需监听 `send` 事件来取得引用标识。

## 单聊建议和流式回复 {#private-stream}

### 给一条消息附加建议

```ts
if (session.isDirect) {
  await session.send(h('qq:suggest', {
    prompts: ['下一页', '返回菜单'],
    markdown: true,
  }, '请选择下一步'))
}
```

省略 `markdown` 时发送文本。每条单聊文本或 Markdown 最多附带 3 条建议，每条为 1 至 20 个字符，不能只包含空白。点击建议后，实测收到 `PROMPTCLICK` 反馈和一条用户消息。业务指令只处理用户消息，避免执行两次。

### 分片生成并自动结束

```ts
import type { Session } from 'koishi'
import type { QQBot } from 'koishi-plugin-adapter-qq-crack'

export async function streamAnswer(session: Session, chunks: AsyncIterable<string>) {
  if (session.platform !== 'qq' || !session.isDirect) return
  const bot = session.bot as QQBot
  const id = await bot.internal.sendPrivateStream(session.userId, chunks, {
    session,
    contentType: 'markdown',
    suggestions: ['继续', '换个例子'],
  })
  return { id, ref: bot.internal.getQuoteReference(session.channelId, id) }
}
```

`chunks` 也可以是字符串数组。每次只传新增内容，至少有一段非空正文。`contentType` 可选 `text` 或 `markdown`，默认使用后者。专用接口需要有效来源会话，返回单个消息 ID。无需开启 `autoStreamText`。

手动控制时调用 `bot.internal.sendPrivateStreamMessage(userId, data)`，对应 `POST /v2/users/{user_openid}/stream_messages`。`index` 从 0 递增，后续分片用上一片返回的 `id` 填写 `stream_msg_id`。追加正文可使用 `input_mode: 'append'` 和 `content_raw`。

| 是否附带建议 | `input_state` 顺序 | 结束规则 |
| --- | --- | --- |
| 否 | 1 → 10 | 正文可多次使用 1，最后发 10 |
| 是 | 1 → 11 → 20 | 跳过 10，仅在 20 附带 `suggest_prompt: [{ text: '继续' }]` |

使用普通消息中的 `stream` 属性时，按[普通消息流式写法](/markdown/dev/apis#legacy-stream)处理。两套接口的状态和字段不能混用。

## 卡片与媒体 {#media}

### 接收语音和视频 {#incoming-media}

从 1.0.39 起，群聊和单聊共用同一套附件解析。当前消息读 `session.elements`，被引用的消息读 `session.quote?.elements`。例如，用户引用一条语音发来「转文字」时，可以这样取出附件。

```ts
const quoted = session.quote?.elements ?? []
const audio = quoted.find(e => e.type === 'audio')
  ?? session.elements.find(e => e.type === 'audio')
const video = quoted.find(e => e.type === 'video')
  ?? session.elements.find(e => e.type === 'video')

const audioUrl = audio?.attrs.wavUrl ?? audio?.attrs.src
const transcript = audio?.attrs.asr
const videoUrl = video?.attrs.src
```

示例优先选引用里的同类附件。只想处理引用时，去掉两处 `?? session.elements.find(...)`。实测私聊引用视频时，QQ 有时只提供引用标识，客户端能看到缩略图，机器人却没有收到视频地址。此时仍能读取 `session.quote?.id`，需要视频文件的插件可以提示用户直接重发视频。

| QQ 附件字段 | 元素属性 | 说明 |
| --- | --- | --- |
| `url` | `attrs.src` | 原始地址。`voice` 对应 `audio`，`video/mp4` 等 `video/*` 以及旧版 `video` 对应 `video`。 |
| `voice_wav_url` | `audio.attrs.wavUrl` | QQ 提供的 WAV 地址，可选。原始语音可能是 SILK，不能只按文件扩展名判断编码。 |
| `asr_refer_text` | `audio.attrs.asr` | QQ 提供的语音识别参考文本，可选，适配器不会自动将其追加为正文。 |
| `filename`、`size` | `audio.attrs.filename`、`audio.attrs.size` | 语音文件名和字节数，按下发情况提供。大小为 `0` 时也会保留。 |

`wavUrl` 和 `asr` 是 QQ 扩展属性。`session.content` 和 `session.quote?.content` 序列化时会包含元素属性。只匹配用户输入的文字时，请读取 `text` 元素，避免正则表达式误匹配识别文本。媒体地址可能带有临时凭据，请避免将完整地址写入日志。

### 图文卡片

将下面的两个 URL 换成已获平台允许的页面和图片地址。标题为 1 至 50 字，描述为 1 至 200 字，两个链接均使用 HTTPS，长度各不超过 1024 个字符。

```ts
await session.send(h('qq:card', {
  type: 'tuwen',
  content: {
    title: '本周歌单',
    description: '查看完整歌单和投稿方式',
    url: 'https://example.com/playlist',
    pic_url: 'https://example.com/cover.png',
  },
}))
```

### Markdown 内嵌图片

```ts
await session.send(h('markdown', [
  h.text('本周歌单\n'),
  h.image(png, 'image/png'),
]))
```

`png` 是图片 Buffer。支持不超过 10 MiB 的 PNG、JPEG、GIF、WebP。适配器上传图片并写入带宽高的素材引用。素材配额已满时，只会尝试回收当前进程内该机器人已上传且已结束发送流程的临时素材。每个机器人最多记录 100 项，重启后清空。没有可回收素材时返回原错误。

| `bot.internal` 方法 | 用途 |
| --- | --- |
| `prepareMediaImage({ file_name, file_size, content_type, md5, sha1 })` | 获取上传 ID 和预签名地址。向预签名地址 PUT 原始字节，使用声明的 Content-Type，不附带机器人凭证 |
| `completeMediaImage({ upload_id, md5 })` | 使用 PUT 响应中去掉引号的 ETag 完成上传，取得 `image_id` 和素材 URL |
| `getMediaImages({ cursor })` | 首次查询可省略参数，后续传入 `next_cursor`。`total` 可能为字符串 |
| `deleteMediaImage(imageId)` | 删除指定素材。分页查询不会自动扩大回收范围 |

### 发送群语音

群聊识别 MP3 和 WAV 文件头后可直接分片上传。单聊语音使用 SILK，其他格式的转码服务见[依赖与可选服务](/markdown/guide/optional-services)。
