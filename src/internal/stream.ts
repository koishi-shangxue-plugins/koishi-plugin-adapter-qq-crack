import type { QQBot } from '../bot';
import type { Universal } from 'koishi';
import type { Message } from '../types';
import { GroupInternal } from './internal';
import { replyFields, validateTarget } from '../message/reply';
import { checkSuggestions } from '../message/suggestions';
import { toPrivateChannelId } from '../shared/channel';

export interface PrivateStreamOptions
{
  session: Universal.SendOptions['session'];
  contentType?: 'text' | 'markdown';
  suggestions?: string[];
}

declare module './internal' {
  interface GroupInternal
  {
    sendPrivateStream(userId: string, parts: AsyncIterable<string> | Iterable<string>, options: PrivateStreamOptions): Promise<string>;
  }
}

// 分片接口与旧版普通消息中的 stream 字段是两套协议。
const sendPart = GroupInternal.prototype.sendPrivateStreamMessage;
GroupInternal.prototype.sendPrivateStreamMessage = function (userId, data)
{
  if (data.msg_id && data.event_id) throw new Error('msg_id 和 event_id 互斥');
  if (data.index > 0 && !data.stream_msg_id) throw new Error('续片缺少 stream_msg_id');
  if (data.suggest_prompt)
  {
    if (data.input_state !== 20) throw new Error('只有最终状态 20 可发送自动建议');
    checkSuggestions(data.suggest_prompt);
  }
  return sendPart.call(this, userId, data).then((response) =>
  {
    const bot = this.getBot() as QQBot;
    bot.messageReferences.register(toPrivateChannelId(userId), response.id, response.ext_info?.ref_idx);
    return response;
  });
};

GroupInternal.prototype.sendPrivateStream = async function (userId, parts, options)
{
  const target = toPrivateChannelId(userId);
  const prompts = options.suggestions?.length
    ? checkSuggestions(options.suggestions.map(text => ({ text })))
    : undefined;
  let id: string | undefined;
  let index = 0;
  const push = async (input_state: Message.PrivateStreamRequest['input_state'], content_raw = '') =>
  {
    validateTarget(options.session, target);
    const reply = replyFields(options.session, target);
    if (!reply.msg_id && !reply.event_id) throw new Error('QQ 流式回复需要有效的消息或事件会话');
    const response = await this.sendPrivateStreamMessage(userId, {
      ...reply,
      input_mode: 'append',
      input_state,
      index,
      content_type: options.contentType ?? 'markdown',
      content_raw,
      stream_msg_id: id,
      suggest_prompt: input_state === 20 ? prompts : undefined,
    });
    id = response.id || id;
    if (!id) throw new Error('QQ 流式首片未返回消息 ID');
    index++;
  };
  for await (const part of typeof parts === 'string' ? [parts] : parts)
  {
    if (part) await push(1, part);
  }
  if (!id) throw new Error('流式消息正文不能为空');
  if (prompts) await push(11);
  await push(prompts ? 20 : 10);
  return id;
};
