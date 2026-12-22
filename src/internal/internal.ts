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
  refreshAuthorization?: (previous: string) => Promise<void>;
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

export function getErrorCode(error: { response?: { data?: unknown; }; })
{
  const data = error?.response?.data as { err_code?: number; code?: number; };
  const code = Number(data?.err_code ?? data?.code);
  return Number.isFinite(code) ? code : undefined;
}

// 只在服务端明确拒绝时重放请求。对发送操作必须已有可复用的去重键。
function canReplay(method: string, data: unknown)
{
  if (method === 'GET') return true;
  const body = data as { msg_id?: string; msg_seq?: number; };
  return !!body?.msg_id && Number.isInteger(body.msg_seq);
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
              return encodeURIComponent(String(value));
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
            let refreshed = false;
            let retries = 0;
            while (true)
            {
              const previous = http.config.headers?.Authorization as string;
              try
              {
                if (isDebugEnabled(this.bot))
                {
                  logDebug(this.bot, `${method} ${url} request: %o`, formatRequestConfigForLog(config));
                }
                const response = await http(url, { ...config, method });
                logDebug(this.bot, `${method} ${url} response (%dms): %o, trace id: %s`, Date.now() - startTime, url.startsWith('/v2/media-images') ? '[media]' : response.data, response.headers.get('x-tps-trace-id'));
                return response.data;
              } catch (error)
              {
                if (!http.isError(error) || !error.response) throw error;
                const code = getErrorCode(error);
                const trace = error.response.headers.get('x-tps-trace-id') || error.response.data?.trace_id;
                logDebug(this.bot, `${method} ${url} failed (%dms), code: %s, trace id: %s`, Date.now() - startTime, code, trace);
                if (code === 40011027 && !refreshed && authorizationHost?.refreshAuthorization)
                {
                  refreshed = true;
                  await authorizationHost.refreshAuthorization(previous);
                  continue;
                }
                if (!(code >= 50000000 && code <= 59999999) || !canReplay(method, config.data)) throw error;
                const allowed = authorizationHost?.config.retryWhen as number[] | undefined;
                if (allowed?.length && !allowed.includes(code)) throw error;
                if (retries >= 2) throw error;
                const delay = 1000 * 2 ** retries++ + Math.floor(Math.random() * 250);
                await new Promise(resolve => setTimeout(resolve, delay));
              }
            }
          };
        }
      }
    }
  }
}

export class GroupInternal extends Internal { }

export class GuildInternal extends Internal { }
