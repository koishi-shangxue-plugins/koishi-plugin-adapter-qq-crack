interface ReferenceEntry
{
  channelId: string;
  messageId: string;
  referenceId: string;
  createdAt: number;
}

const REFERENCE_CACHE_LIMIT = 2048;
const REFERENCE_CACHE_TTL = 2 * 60 * 1000;

export function isReferenceId(messageId: string)
{
  return messageId.startsWith('REFIDX_');
}

export class MessageReferenceCache
{
  private entries = new Map<string, ReferenceEntry>();

  private trim()
  {
    const cutoff = Date.now() - REFERENCE_CACHE_TTL;
    for (const [key, entry] of this.entries)
    {
      if (entry.createdAt >= cutoff && this.entries.size <= REFERENCE_CACHE_LIMIT) break;
      this.entries.delete(key);
    }
  }

  register(channelId: string, messageId?: string, referenceId?: string)
  {
    if (!channelId || !messageId || !referenceId || isReferenceId(messageId)) return;
    const key = JSON.stringify([channelId, messageId]);
    this.entries.delete(key);
    this.entries.set(key, { channelId, messageId, referenceId, createdAt: Date.now() });
    this.trim();
  }

  get(channelId: string, messageId: string): string | undefined
  {
    this.trim();
    return this.entries.get(JSON.stringify([channelId, messageId]))?.referenceId;
  }

  resolveMessageId(channelId: string, referenceId?: string)
  {
    if (!referenceId || !isReferenceId(referenceId)) return referenceId;
    this.trim();
    let messageId: string | undefined;
    for (const entry of this.entries.values())
    {
      if (entry.channelId === channelId && entry.referenceId === referenceId) messageId = entry.messageId;
    }
    return messageId;
  }
}

export function extractReferenceFromExt(value: string | undefined)
{
  if (!value) return;
  if (isReferenceId(value)) return value;
  const capture = /^msg_idx=(REFIDX_.+)$/.exec(value);
  return capture?.[1];
}

export function extractQuotedReferenceFromExt(value: string | undefined)
{
  if (!value) return;
  const capture = /^ref_msg_idx=(REFIDX_.+)$/.exec(value);
  return capture?.[1];
}
