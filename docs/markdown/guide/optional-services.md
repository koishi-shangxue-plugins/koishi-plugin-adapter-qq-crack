# 依赖与可选服务

## 启动所需服务

| Koishi 服务 | 用途 |
| --- | --- |
| `http` | 获取 AccessToken，调用 QQ 接口并读取媒体文件 |
| `logger` | 输出连接、发送与权限错误 |
| `database` | 读取和更新已有用户的账号昵称。即使关闭昵称写入，适配器依然声明该依赖。 |

## Webhook

使用 `protocol: webhook` 时需要 `server` 提供 HTTP 路由。默认监听路径是 `/qq`，还需要向 QQ 提供可访问的 HTTPS 地址。使用 WebSocket 时无需配置回调路径。

## 语音编码

| 输入 | 处理方式 |
| --- | --- |
| QQ 群中的 MP3 或 WAV | 识别文件头后直接分片上传，保留原始格式 |
| 群聊或单聊中的 SILK | 直接上传 |
| 其他音频，包括单聊中的 MP3 和 WAV | 优先使用 `ntsilk` 转码。没有该服务时使用 `silk`。 |

使用 `silk` 时，可直接编码支持采样率的 WAV。其余格式还需要 `ffmpeg` 先转成 24 kHz 单声道 PCM。如果日志出现 `missing ntsilk/silk service`，先检查编码服务是否在当前插件所在作用域启用。

## 图片素材

普通图片可走 URL、Base64 或分片上传。Markdown 内嵌图片使用 QQ 素材管理接口。临时素材的回收记录只保存在内存中，重启后清空。详见 [图片配置](/markdown/guide/config#images) 和 [媒体示例](/markdown/dev/qq#media)。
