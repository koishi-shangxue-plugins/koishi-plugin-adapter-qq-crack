# koishi-plugin-adapter-qq-crack

|                                                                 NPM Version                                                                 |                                                                   Downloads                                                                    |                                           Platform                                           |                                                                                                 License                                                                                                 |
| :-----------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [![npm version](https://img.shields.io/npm/v/koishi-plugin-adapter-qq-crack)](https://www.npmjs.com/package/koishi-plugin-adapter-qq-crack) | [![npm downloads](https://img.shields.io/npm/dt/koishi-plugin-adapter-qq-crack)](https://www.npmjs.com/package/koishi-plugin-adapter-qq-crack) | [![platform](https://img.shields.io/badge/platform-Koishi-blueviolet)](https://koishi.chat/) | [![license](https://img.shields.io/github/license/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack)](https://github.com/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack/blob/main/LICENSE) |

在 Koishi 中接入 QQ 官方机器人。群聊和单聊使用 `qq` 平台，频道使用 `qqguild`。适配器支持 WebSocket 和 Webhook，两种接入方式共用消息解码逻辑。

[快速开始](/markdown/guide/start) · [配置说明](/markdown/guide/config) · [QQ 群聊与单聊](/markdown/dev/qq) · [通用 API](/markdown/dev/apis) · [常见问题](/markdown/guide/faq)

## 1.0.39 更新指南

| 我想做什么 | 从这里开始 |
| --- | --- |
| 判断谁戳了机器人，避免展示文字触发指令 | [监听群聊和私聊戳一戳](/markdown/dev/apis#group-poke) |
| 读取当前或引用消息中的语音、识别文本和视频 | [接收语音和视频](/markdown/dev/qq#incoming-media) |
| 读取头像、群名片和成员角色 | [Satori 用户字段和官方资料查询](/markdown/dev/qq#profiles) |
| 在群里提及用户，或私聊回复群消息 | [回复窗口与提及](/markdown/dev/qq#replies) |
| 发菜单图再引用，获取引用标识 | [引用已发送的消息](/markdown/dev/qq#quotes) |
| 在私聊中边生成边发送，附带可点击的建议 | [单聊建议和流式回复](/markdown/dev/qq#private-stream) |
| 发送图文卡片、Markdown 图片和群语音 | [卡片与媒体](/markdown/dev/qq#media) |
| 查询群公告和权限，监听管理员及接收范围变化 | [群公告与群状态](/markdown/dev/apis#group-state) · [群和单聊事件](/markdown/dev/apis#group-events) |
| 排查移出成员、资料查询或回复失败 | [错误码和处理方式](/markdown/guide/faq#errors) |

## 从旧版升级

1. 按群读取 `state.member_role`。同一个机器人在不同群的身份可能不同，`bot.user.role` 已停止更新。
2. 检查 `userInfoApi`。默认只使用 QQ 官方资料接口，保留第三方地址会在官方查询失败时向其发送 AppID 和用户 OpenID。
3. 检查 [重试规则](/markdown/guide/config#retries) 和 [自动流式配置](/markdown/guide/config#stream-options)。`autoStreamText` 按会话类型选择，单聊流式专用接口可以独立调用。

## 仓库与反馈

- GitHub 仓库：[koishi-plugin-adapter-qq-crack](https://github.com/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack)
- 问题反馈：[Issues](https://github.com/koishi-shangxue-plugins/koishi-plugin-adapter-qq-crack/issues)
