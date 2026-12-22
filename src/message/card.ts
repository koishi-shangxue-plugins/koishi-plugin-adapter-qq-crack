import { h } from 'koishi';
import * as QQ from '../types';

export type QQCardRequest = Omit<QQ.Message.Request, 'msg_id' | 'msg_seq' | 'event_id'>;

export interface QQCardPayload
{
  request: QQCardRequest;
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord
{
  return typeof value === 'object' && value !== null;
}

function parseCardContent(value: unknown): QQ.Message.MessageCardContent | undefined
{
  if (!isRecord(value)) {
    return;
  }
  const { title, description, url, pic_url } = value;
  if (
    typeof title !== 'string'
    || typeof description !== 'string'
    || typeof url !== 'string'
    || typeof pic_url !== 'string'
  ) {
    return;
  }
  if (!title.trim() || Array.from(title).length > 50 || !description.trim() || Array.from(description).length > 200)
  {
    throw new RangeError('QQ 图文卡片标题需为 1–50 字，描述需为 1–200 字');
  }
  for (const link of [url, pic_url])
  {
    if (link.length > 1024 || !/^https:\/\//i.test(link) || !new URL(link).hostname)
      throw new TypeError('QQ 图文卡片链接与图片地址需为 HTTPS，且不超过 1024 字符');
  }
  return {
    title,
    description,
    url,
    pic_url,
  };
}

function parseCard(value: unknown): QQ.Message.MessageCard | undefined
{
  if (!isRecord(value) || value.type !== 'tuwen') {
    return;
  }
  const content = parseCardContent(value.content);
  if (!content) {
    return;
  }
  return {
    type: 'tuwen',
    content,
  };
}

function createPayload(card: QQ.Message.MessageCard): QQCardPayload
{
  return {
    request: {
      msg_type: QQ.Message.Type.CARD,
      card,
    },
  };
}

export function parseQQCardElement(element: h)
{
  const { type, attrs } = element;
  if (type !== 'qq:card') {
    return;
  }
  const source = isRecord(attrs.card)
    ? attrs.card
    : attrs.type === 'tuwen'
      ? attrs
      : undefined;
  const card = parseCard(source);
  if (!card) {
    return;
  }
  return createPayload(card);
}