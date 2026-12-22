import { Bot, Dict, HTTP, makeArray } from 'koishi';
import type { MessageReferenceCache } from '../message/reference';
import { isDebugEnabled, logDebug } from '../shared/logger';

function formatRequestConfigForLog(config: HTTP.RequestConfig): HTTP.RequestConfig
{
  const data = config.data;
  if (data && typeof data === 'object' && 'file_data' in data && typeof data.file_data === 'string')
  {
    return {
      ...config,
      data: {
        ...data,
        file_data: `<base64 ${data.file_data.length} bytes>`,
      },
    };
  }
  return config;
}

interface AuthorizationBot extends Bot
{
  prepareRequestAuthorization: () => Promise<void>;
}

function hasAuthorizationHook(bot: Bot): bot is AuthorizationBot
{
  const target = bot as Bot & { prepareRequestAuthorization?: unknown; };
  return typeof target.prepareRequestAuthorization === 'function';
}

function getAuthorizationHost(bot: Bot)
{
  if (hasAuthorizationHook(bot)) return bot;
  const target = bot as Bot & { parent?: Bot; };
  if (target.parent && hasAuthorizationHook(target.parent))
  {
    return target.parent;
  }
}

export class Internal
{
  constructor(private bot: Bot & { readonly messageReferences: MessageReferenceCache }, private http: () => HTTP) { }

  /** 获取本次会话缓存的 QQ 引用标识，供插件在发送后保存。 */
  getQuoteReference(channelId: string, messageId: string): string | undefined
  {
    return this.bot.messageReferences.get(channelId, messageId);
  }

  getBot(): Bot
  {
    return this.bot;
  }

  static define(isGuild: boolean, routes: Dict<Partial<Record<HTTP.Method, string | string[]>>>, preset?: HTTP.RequestConfig)
  {
    for (const path in routes)
    {
      for (const key in routes[path])
      {
        const method = key as HTTP.Method;
        for (const name of makeArray(routes[path][method]))
        {
          (isGuild ? GuildInternal : GroupInternal).prototype[name] = async function (this: Internal, ...args: unknown[])
          {
            const raw = args.join(', ');
            const url = path.replace(/\{([^}]+)\}/g, () =>
            {
              if (!args.length) throw new Error(`too few arguments for ${path}, received ${raw}`);
              const value = args.shift();
              return String(value);
            });
            const config: HTTP.RequestConfig = { ...preset };
            if (args.length === 1)
            {
              if (method === 'GET' || method === 'DELETE')
              {
                config.params = args[0] as Dict;
              } else
              {
                config.data = args[0];
              }
            } else if (args.length === 2 && method !== 'GET' && method !== 'DELETE')
            {
              config.data = args[0];
              config.params = args[1] as Dict;
            } else if (args.length > 1)
            {
              throw new Error(`too many arguments for ${path}, received ${raw}`);
            }
            const authorizationHost = getAuthorizationHost(this.bot);
            if (authorizationHost)
            {
              await authorizationHost.prepareRequestAuthorization();
            }
            const http = this.http();
            const startTime = Date.now();
            try
            {
              if (isDebugEnabled(this.bot))
              {
                logDebug(this.bot, `${method} ${url} request: %o`, formatRequestConfigForLog(config));
              }
              const response = await http(url, { ...config, method });
              logDebug(this.bot, `${method} ${url} response (%dms): %o, trace id: %s`, Date.now() - startTime, response.data, response.headers.get('x-tps-trace-id'));
              return response.data;
            } catch (error)
            {
              if (!http.isError(error) || !error.response) throw error;
              logDebug(this.bot, `${method} ${url} response (%dms): %o, trace id: %s`, Date.now() - startTime, error.response.data, error.response.headers.get('x-tps-trace-id'));
              throw error;
            }
          };
        }
      }
    }
  }
}

export class GroupInternal extends Internal { }

export class GuildInternal extends Internal { }
