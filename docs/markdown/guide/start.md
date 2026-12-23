# 快速开始

## 接入 QQ

1. 在 [QQ 开放平台](https://q.qq.com/) 创建机器人，准备 AppID、AppSecret，并核对机器人类型。可参考 [QQ 官方机器人开发接入说明](https://forum.koishi.xyz/t/topic/11083)。
2. 在 Koishi 插件市场搜索 `adapter-qq-crack`，安装后确认 [依赖服务](/markdown/guide/optional-services) 已就绪。
3. 在控制台填写 `id`、`secret`、`type`。把 AppSecret 保留在本地配置或密钥管理服务中，避免将其写进插件源码和日志。
4. 默认使用 WebSocket。使用 Webhook 时，先配置可从公网访问的 HTTPS 回调地址，详见 [连接配置](/markdown/guide/config#connection)。
5. 启用插件后，在测试群 @机器人，或在私聊中发送已注册的指令。

## 用一条指令验证

在已有 Koishi 插件的 `apply` 中注册以下指令。发送 `看看我的资料`，群里优先展示本群名片，私聊展示账号昵称。`h.text` 会将昵称作为普通文本输出。

```ts
import { Context, h } from 'koishi'

export function apply(ctx: Context) {
  ctx.platform('qq').command('看看我的资料').action(({ session }) => {
    if (!session) return
    const { user, member } = session.event
    const name = member?.nick || user?.name || '昵称暂不可用'
    return h.text(`你好，${name}。头像${user?.avatar ? '可用' : '未提供'}。`)
  })
}
```

若能收到回复，但没有群名片或角色，先检查原始推送是否包含对应字段。若完全没有回复，检查 [事件订阅](/markdown/guide/config#intents) 与 QQ 侧接收范围。接下来可尝试 [引用菜单图](/markdown/dev/qq#quotes) 或 [普通消息与模板](/markdown/dev/apis)。
