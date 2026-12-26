import type { QQBot } from '../bot';
import type { DispatchPayload } from '../types';
import { adaptSession } from '../message/decode';

export async function dispatchQQEvent(bot: QQBot, input: DispatchPayload)
{
  // 先执行解码的同步部分（含群状态失效），原始事件无需等待资料查询。
  const pending = input.t === 'READY' || input.t === 'RESUMED' ? undefined : adaptSession(bot, input);
  bot.dispatch(bot.session({
    type: 'internal',
    _type: 'qq/' + input.t.toLowerCase().replace(/_/g, '-'),
    _data: input.d,
  }));
  const session = await pending;
  if (!session) return;
  bot.dispatch(session);
  // 部分 Koishi 插件监听旧版分层事件名。复用同一个会话，避免重复派发 internal/session。
  if (session.type === 'notice' && session.subtype === 'poke' && bot.ctx.lifecycle.isActive)
    bot.ctx.emit(session, 'notice/poke', session);
}
