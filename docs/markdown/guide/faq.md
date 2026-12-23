# 常见问题

## 常见错误码 {#errors}

建议先看日志中的数字错误码。同样是移出成员失败，对应的处理位置可能完全不同。

| 错误码 | 含义与处理 |
| --- | --- |
| `40103011` | 开放平台没有开启移除群成员权限。检查[应用侧开关](#app-permission) |
| `40103012` | 群主没有授权。检查[手机 QQ 群设置](#group-permission) |
| `40104002` | [目标是机器人或操作者自身](#invalid-target)，QQ 不允许移除。不要反复切换权限或重试 |
| `40012010` | 应用没有该接口的访问权限。群成员详情和列表需要独立权限 |
| `11253` | 检查群公告等接口是否已对当前应用开放 |
| `40184001` | 官方用户资料查询受好友关系限制，优先使用本次推送中的字段 |
| `40011027` | 凭证失效，适配器会合并并发刷新并重试一次 |
| `40034005` | 被动回复被拒绝。检查来源会话、时间和额度，再按需启用主动补发 |
| `40054005` | 消息序号重复，先检查原消息是否已送达，避免换号重发 |
| `40064009` / `40064010` | 前者表示已被其他成员撤回，后者表示本机器人已撤回，按成功处理 |
| `40111003` | 单聊流式实测缺少被动来源时收到此码。请传入仍然有效的原会话 |

## 单聊流式和普通消息的 stream 有什么区别？

[单聊专用接口](/markdown/dev/qq#private-stream)调用 `bot.internal.sendPrivateStream`，传入有效来源会话。正文生成完成后它会结束流式消息，也可自动附上建议。

[普通消息接口](/markdown/dev/apis#legacy-stream)的 `stream: true` 只附加生成状态。若自己管理结束时机，使用 `qq:rawmarkdown-without-keyboard` 等接受属性的元素，并传入含 `state: 10` 的对象。普通 `h('markdown', text)` 从子元素读取正文。

## 为什么 Windows QQ 和手机 QQ 的 Markdown 显示不一样？

这是 QQ 客户端本身的差异。
同一条原生 Markdown 消息，在不同端的渲染和复制结果可能不同，尤其是下面这些内容：

- 方括号链接
- 分隔线
- 代码块
- 蓝字按钮

如果某类消息需要跨端显示尽量一致，建议：

- 保持 Markdown 简单
- 少用复杂链接语法
- 必要时关闭 `autoStreamText`

## 为什么普通文本看起来像 Markdown？

`autoStreamText` 会把对应会话类型中的纯文本转为原生 Markdown 流式消息。想关闭时设为 `[]`，只想在私聊生效时设为 `['private']`。详见 [流式配置](/markdown/guide/config#stream-options)。

## 私聊 `channelId` 为什么是 `private:xxxx`？

这是适配器内部约定的私聊频道 ID 格式：

```text
private:{userId}
```

这样可以明确区分：

- 群聊 `channelId`
- 私聊 `channelId`

并且你可以统一调用：

- `sendMessage(channelId, ...)`
- `deleteMessage(channelId, messageId)`

适配器会在内部自动还原真实 QQ 用户 ID。

## `qq zombied connection` 是什么？

这是心跳检测发现连接已经僵死。
适配器现在会在这种情况下立即重连，而不是完全依赖默认的重试间隔。

所以看到这条日志不一定代表插件出故障，更像是一次主动的快速自恢复。

## 为什么昵称、群名片或头像有时缺失？ {#profiles}

先看 `session.event.user` 和 `session.event.member?.nick`。QQ 下发的字段可能随会话和权限变化。群名片、账号昵称和 Koishi 数据库里已有的名称各有用途，`session.username` 可能优先使用数据库名称。

- 推送中含有昵称时优先使用推送值。资料不完整时，适配器结合缓存、官方接口和已有数据库记录补全，头像最后可使用默认地址。
- 群成员详情或列表返回 `40012010` 时，显式查询会抛错。自动补全会暂停成员查询 5 分钟，避免每条消息重复请求。群主授权移除成员不会赋予应用读取成员列表的权限。
- `userInfoApi` 现在默认留空。只有显式配置第三方地址后才会向其发送 AppID 和用户 OpenID。

## 为什么群里不能回复，或者出现重复消息？

群聊和单聊消息按 60 分钟窗口判断，事件和频道消息按 5 分钟判断。检查是否传入正确的来源会话，群消息转私聊只能回复原发送者。主动消息还需要相应权限。见 [回复窗口](/markdown/dev/qq#replies) 和 [重试规则](/markdown/guide/config#retries)。

## 如何引用机器人自己发的图片？

取 `const [id] = await session.send(...)` 的第一项，确认有值后使用 `h.quote(id)`。如果业务需要长期匹配引用，发送后立即保存 `bot.internal.getQuoteReference(session.channelId, id)` 返回的引用标识。见 [菜单图示例](/markdown/dev/qq#quotes)。

## 移除群成员遇到 40103011 或 40103012 错误怎么办？

先确认机器人在当前群是管理员。应用和群主两处授权都要生效。`state.admin_permissions` 中的 `group_authorized: true` 只代表群主已经授权。

### 40103011 · 检查开放平台开关 {#app-permission}

用有权限的开发者账号登录 [QQ 开放平台管理端](https://q.qq.com/)，选中当前机器人，在群管理权限中开启“移除群成员”。若只在手机 QQ 内授权，接口仍会拒绝请求。

![错误码 40103011 会话交互提示](/images/group-manage/error-40103011-web-not-enabled.png)

![开放平台管理端开通权限](/images/group-manage/web-enable-kick-permission.png)

---

### 40103012 · 检查群主授权 {#group-permission}

请群主在手机 QQ 打开对应群的管理员设置，选中机器人，进入“设置权限”，开启“移除群成员”。不同客户端的入口可能略有差异。

![错误码 40103012 会话交互提示](/images/group-manage/error-40103012-mobile-not-authorized.png)

![手机 QQ 群主授权机器人移除成员权限](/images/group-manage/mobile-authorize-kick-switch.jpg)

### 40104002 · 目标不可移除 {#invalid-target}

QQ 的实际返回为“机器人或操作者自身不可被移除”。两处权限均开启后，测试群中移除普通成员成功，对另一个机器人的操作仍返回 `40104002`。此时应检查目标身份。

通过 `bot.kickGuildMember` 或 `bot.kickGuildMembers` 调用时，上述三个错误码会转换为带中文提示的 `SessionError`。如需在业务中确认移出结果，可监听 `guild-member-removed`，同时核对群和用户标识。

如果手机上找不到权限开关，确认操作账号是群主，并尝试使用最新版本的手机 QQ。修改权限后可调用 `bot.refreshBotGroupState(guildId)` [重新查询群状态](/markdown/dev/apis#group-state)。
