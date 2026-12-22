import type { Message } from '../types';

export function checkSuggestions(items: Message.SuggestPrompt[])
{
  if (!Array.isArray(items) || !items.length || items.length > 3)
  {
    throw new RangeError('单聊自动建议需提供 1 到 3 条');
  }
  for (const item of items)
  {
    if (typeof item?.text !== 'string' || !item.text.trim() || Array.from(item.text).length > 20)
    {
      throw new RangeError('每条自动建议需提供 1 到 20 个字符');
    }
  }
  return items;
}
