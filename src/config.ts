import { Schema } from 'koishi';
import { WsClient } from './transport/ws';
import * as QQ from './types';
import { HttpServer } from './transport/http';

type IntentKey = keyof typeof QQ.Intents;

const defaultIntentKeys = [
  'GUILDS',
  'GROUP_MEMBER_EVENT',
  'GUILD_MEMBERS',
  'GUILD_MESSAGE_REACTIONS',
  'DIRECT_MESSAGES',
  'OPEN_FORUMS_EVENT',
  'AUDIO_OR_LIVE_CHANNEL_MEMBER',
  'GROUP_AND_C2C_EVENT',
  'INTERACTIONS',
  'MESSAGE_AUDIT',
  'AUDIO_ACTION',
  'PUBLIC_GUILD_MESSAGES',
] as const satisfies readonly IntentKey[];

const defaultIntents = defaultIntentKeys.reduce((value, intent) => value | QQ.Intents[intent], 0);

export interface BaseConfig extends QQ.Options
{
  intents?: number;
  retryWhen: number[];
  retryExpiredReplyAsActive: boolean;
  manualAcknowledge: boolean;
  loggerinfo: boolean;
  /** 按会话类型启用流式纯文本消息 */
  autoStreamText: QQ.AutoStreamText[];
  useMarkdownIfAt: boolean;
  disableUserNamePersist: boolean;
  userNameCacheTTL: number;
  fetchUserNameImmediately: boolean;
  preferBase64Image: boolean;
  base64ImageMaxSize?: number;
  preferActiveDirectImage: boolean;
  userInfoApi?: string;
  protocol: 'websocket' | 'webhook';
  path?: string;
  gatewayUrl?: string;
  privateSlash?: boolean;
  privateMenu?: QQ.MenuItemConfig[];
  groupSlash?: boolean;
  groupPanels?: QQ.PanelItemConfig[];
}

export type Config = BaseConfig & (HttpServer.Options | WsClient.Options);

function privateMenuItemSchema()
{
  const name = Schema.string().description('按钮名称，最多 10 个字符，一个中文汉字按 2 个字符计算。').required();
  return Schema.intersect([
    Schema.object({
      name,
      type: Schema.union([
        Schema.const('send_message').description('发送'),
        Schema.const('link').description('链接'),
        Schema.const('menu').description('菜单'),
        Schema.const('switch').description('开关'),
      ]).description('按钮类型。').default('send_message'),
    }),
    Schema.union([
      Schema.object({
        type: Schema.const('send_message'),
        value: Schema.string().description('用户点击后自动填入聊天输入框的内容。').default(''),
      }),
      Schema.object({
        type: Schema.const('link').required(),
        value: Schema.string().role('link').description('跳转链接，必须以 https:// 开头。').default(''),
      }),
      Schema.object({
        type: Schema.const('switch').required(),
        value: Schema.string().description('开关唯一标识。').default(''),
        switchDefault: Schema.boolean().description('默认是否打开。').default(false),
      }),
      Schema.object({
        type: Schema.const('menu').required(),
        subMenuItems: Schema.array(Schema.object({
          name: Schema.string().description('子按钮名称。').required(),
          type: Schema.union([
            Schema.const('send_message').description('发送'),
            Schema.const('link').description('链接'),
          ]).description('子按钮类型。').default('send_message'),
          value: Schema.string().description('发送内容或跳转链接。').default(''),
        })).max(5).role('table').default([]).description('子菜单项。'),
      }),
    ]),
  ]);
}

function groupPanelItemSchema()
{
  const name = Schema.string().description('指令文本，最多 14 个字符，约 7 个中文汉字。').required();
  const description = Schema.string().description('指令描述，最多 30 个字符，约 15 个中文汉字。').default('');
  const onlyAdmin = Schema.boolean().description('是否仅群管理员可点击。').default(false);
  return Schema.intersect([
    Schema.object({
      name,
      description,
      type: Schema.union([
        Schema.const('command').description('指令'),
        Schema.const('link').description('链接'),
      ]).description('面板元素类型。').default('command'),
    }),
    Schema.union([
      Schema.object({
        type: Schema.const('command'),
        onlyAdmin,
      }),
      Schema.object({
        type: Schema.const('link').required(),
        value: Schema.string().role('link').description('跳转链接，必须以 https:// 开头。').default(''),
        onlyAdmin,
      }),
    ]),
  ]);
}

export const Config: Schema<Config> = Schema.intersect([
  Schema.object({
    id: Schema.string().description('机器人ID（AppID）。').required(),
    secret: Schema.string().description('机器人密钥（secret）。').role('secret'),
    type: Schema.union(['public', 'private'] as const).description('机器人类型。').default('private'),
    intents: Schema.bitset(QQ.Intents).description('需要订阅的机器人事件。').default(defaultIntents),
    retryWhen: Schema.array(Number).description('只读请求和带去重键的被动消息遇到 5xxxxxxx 服务端错误时最多重试两次。留空允许该范围全部错误，填写后仅重试其中指定的错误码。').default([]),
    retryExpiredReplyAsActive: Schema.boolean().default(false).description('群聊和私聊被动回复过期时，尝试主动发送一次。需要主动消息权限。'),
    protocol: Schema.union(['websocket', 'webhook']).description('选择要使用的协议。').default('websocket'),
  }),
  Schema.union([
    Schema.intersect([
      Schema.object({
        protocol: Schema.const('websocket').required(false),
      }),
      WsClient.Options,
      Schema.object({}),
    ]),
    Schema.intersect([
      Schema.object({
        protocol: Schema.const('webhook').required(false),
      }),
      HttpServer.Options,
      Schema.object({}),
    ]),
  ]),
  Schema.object({
    sandbox: Schema.boolean().description('是否开启沙箱模式。').default(false),
    endpoint: Schema.string().role('link').description('要连接的服务器地址。').default('https://api.bot.qq.com/'),
    manualAcknowledge: Schema.boolean().description('手动响应回调消息。').default(false),
    gatewayUrl: Schema.string().role('link').description('覆盖 WebSocket 地址。'),
    userInfoApi: Schema.string().role('link').description('可选的第三方昵称查询地址。留空仅使用 QQ 官方接口。填写后，官方查询失败时会向此地址发送 AppID 和 OpenID。'),
  }).description('进阶设置'),
  Schema.intersect([
    Schema.object({
      privateSlash: Schema.boolean().default(false).description('是否在私聊页面注册斜杠指令（koishi指令）。关闭后 可以通过配置项自定义指令菜单。'),
    }).description('私聊指令菜单'),
    Schema.union([
      Schema.object({
        privateSlash: Schema.const(false),
        privateMenu: Schema.array(privateMenuItemSchema()).max(10).default([]).description('单聊自定义菜单；配置非空时会完全覆盖现有菜单。'),
      }),
      Schema.object({
        privateSlash: Schema.const(true).required(),
      }),
    ]),
  ]),
  Schema.intersect([
    Schema.object({
      groupSlash: Schema.boolean().default(false).description('是否在群聊页面注册斜杠指令（koishi指令）。关闭后 可以通过配置项自定义指令菜单。'),
    }).description('群聊指令菜单'),
    Schema.union([
      Schema.object({
        groupSlash: Schema.const(false),
        groupPanels: Schema.array(groupPanelItemSchema()).max(20).default([]).description('群聊指令面板；配置非空时会完全覆盖现有面板。'),
      }),
      Schema.object({
        groupSlash: Schema.const(true).required(),
      }),
    ]),
  ]),
  Schema.intersect([
    Schema.object({
      preferBase64Image: Schema.boolean().default(false).description('优先使用 Base64（file_data 字段）发送图片，超过体积阈值后回退分片上传。开启此选项可能可以减少小图的回复延迟。'),
    }).description('图片发送优化'),
    Schema.union([
      Schema.object({
        preferBase64Image: Schema.const(true).required(),
        base64ImageMaxSize: Schema.number().min(0).max(5).default(5).description('允许使用 Base64（file_data）发送的最大 Base64 体积（MB），超过该体积后自动回退分片上传（官方单次直传上限约为 5 MB）。'),
      }),
      Schema.object({
        preferBase64Image: Schema.const(false),
      }),
    ]),
    Schema.object({
      preferActiveDirectImage: Schema.boolean().default(false).description('群聊和单聊仅在整条消息为单张图片时尝试主动直发（占用主动消息次数）。支持公网 URL 和符合 Base64 直传阈值的图片。QQ 明确拒绝主动发送且可被动回复时，改为被动发送。'),
    }),
  ]),
  Schema.object({
    autoStreamText: Schema.array(Schema.union([
      Schema.const('private').description('私聊'),
      Schema.const('group').description('群聊'),
      Schema.const('guild').description('频道'),
    ])).role('checkbox').description('选择使用原生 Markdown 流式发送纯文本消息的会话类型。').default([]),
    useMarkdownIfAt: Schema.boolean().description('群聊提及单个用户时使用 Markdown。禁用时纯文本忽略单人提及，全体提及仍按显式元素发送。').default(true),
    userNameCacheTTL: Schema.number().min(0).default(600).description('内存缓存过期时间（秒），同时作用于用户名与群/频道信息（getGuild / getChannel）；设为 0 表示禁用缓存（始终向上游获取）。'),
    fetchUserNameImmediately: Schema.boolean().default(false).description('是否在缓存到期后立即同步向上游获取最新信息（作用于用户名及 getGuild / getChannel）。开启后可能会短暂阻塞消息，导致消息接收产生延迟；关闭时缓存过期会先使用旧缓存并在后台异步更新（全新记录仍会先查询后写入缓存）。'),
    loggerinfo: Schema.boolean().default(false).description('调试模式').experimental(),
    disableUserNamePersist: Schema.boolean().default(false).description('禁用将消息中的用户名更新到已有用户记录（调试用）。').experimental(),
  }).description('高级设置'),
] as const);
