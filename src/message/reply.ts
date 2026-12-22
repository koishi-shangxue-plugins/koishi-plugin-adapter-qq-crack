import type { Universal } from 'koishi';

import { fromPrivateChannelId, isPrivateChannelId } from '../shared/channel';
import type { DispatchPayload } from '../types';

type Session = Universal.SendOptions['session'];

export const GUILD_TIMEOUT = 5 * 60_000 - 2000;
const MESSAGE_TIMEOUT = 60 * 60_000 - 2000;
const directEvents = ['INTERACTION_CREATE', 'C2C_MSG_RECEIVE', 'FRIEND_ADD'];
const groupEvents = ['INTERACTION_CREATE', 'GROUP_ADD_ROBOT', 'GROUP_BOT_RECV_SCOPE_CHANGE'];

export function canReply(session?: Pick<Session, 'platform' | 'messageId' | 'timestamp'>)
{
  const timeout = session?.platform === 'qqguild' ? GUILD_TIMEOUT : MESSAGE_TIMEOUT;
  return !!session?.messageId && Date.now() - session.timestamp < timeout;
}

export function validateTarget(session: Session | undefined, target: string)
{
  const direct = isPrivateChannelId(target);
  const source = session?.qq as DispatchPayload;
  const sameTarget = !session?.channelId || target === session.channelId;
  const crossReply = direct && !session?.isDirect && session?.userId === fromPrivateChannelId(target)
    && (source?.t === 'GROUP_AT_MESSAGE_CREATE' || source?.t === 'GROUP_MESSAGE_CREATE');
  if (!sameTarget && !crossReply && session?.platform === 'qq') throw new Error('QQ 回复目标与来源不符，请勿传入其他会话');
  if (crossReply && !canReply(session)) throw new Error('群消息私聊回复已过期或缺少消息 ID');

}

// 群内、私聊回复同一条消息时共用源会话的序号。重试复用已经生成的请求。
export function replyFields(session: Session | undefined, target: string, messageId?: string, eventId?: string, seq?: number)
{
  if (eventId && messageId) throw new Error('QQ 被动回复不能同时指定 messageId 和 eventId');
  if (eventId) return { event_id: eventId };
  const direct = isPrivateChannelId(target);
  const source = session?.qq as DispatchPayload;
  if (!messageId && canReply(session) && (!source?.t || ['GROUP_MESSAGE_CREATE', 'GROUP_AT_MESSAGE_CREATE', 'C2C_MESSAGE_CREATE'].includes(source.t)))
  {
    messageId = session.messageId;
  }
  if (messageId)
  {
    if (session && messageId === session.messageId)
    {
      seq ??= (session['seq'] || 0) + 1;
      session['seq'] = Math.max(seq, session['seq'] || 0);
    }
    return { msg_id: messageId, msg_seq: seq };
  }
  if (source?.id && (direct ? directEvents : groupEvents).includes(source.t)
    && Date.now() - session.timestamp < GUILD_TIMEOUT)
  {
    return { event_id: source.id };
  }
  return {};
}
