import { Context, Session, Universal } from 'koishi';
import * as QQ from './types';
import { QQBot } from './bot';
import { GroupInternal, GuildInternal } from './internal';

export { QQ };

export * from './bot';
export * from './shared/logger';
export * from './message/encoder';
export * from './message/decode';
export * from './transport/ws';

export const name = 'adapter-qq-crack';
export const reusable = true;
export const filter = false;
export const inject = QQBot.inject;
export const Config = QQBot.Config;

export function apply(ctx: Context, config: QQBot.Config)
{
  return new QQBot(ctx, config);
}

export default {
  name,
  reusable,
  filter,
  inject,
  Config,
  apply,
};

type ParamCase<S extends string> =
  | S extends `${infer L}${infer R}`
  ? `${L extends '_' ? '-' : Lowercase<L>}${ParamCase<R>}`
  : S;

type QQEvents = {
  [T in keyof QQ.GatewayEvents as `qq/${ParamCase<T>}`]: (input: QQ.GatewayEvents[T]) => void
};

declare module '@satorijs/core' {
  interface Session
  {
    qq?: QQ.Payload & GroupInternal;
    qqguild?: QQ.Payload & GuildInternal;
    /** 与 OneBot 兼容的戳一戳目标，戳机器人自身时为 selfId。 */
    targetId?: string;
  }
}

declare module '@satorijs/protocol' {
  interface Event
  {
    author?: Universal.GuildMember & Universal.User;
  }
}

declare module 'cordis' {
  interface Events extends QQEvents
  {
    'notice'(session: Session): void;
    'notice/poke'(session: Session): void;
    'c2c-msg-receive'(session: Session): void;
    'c2c-msg-reject'(session: Session): void;
    'group-bot-recv-scope-change'(session: Session): void;
    'group-msg-receive'(session: Session): void;
    'group-msg-reject'(session: Session): void;
  }
}
