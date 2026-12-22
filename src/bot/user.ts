import { Session } from 'koishi';
import { QQBot } from '.';
import { isPrivateChannelId } from '../shared/channel';
import { logDebug } from '../shared/logger';

const USERNAME_CACHE_MAX_SIZE = 10_000;
const USERNAME_WRITE_DELAY = 1000;
const FAILED_FETCH_COOLDOWN_MAX_MS = 60_000;

interface CachedUserName
{
  name?: string;
  avatar?: string;
  expiresAt: number;
}

interface ResolvedUserInfo
{
  name?: string;
  avatar?: string;
}

interface PendingUserNameWrite
{
  name: string;
  dispose: () => void;
}

const userNameStores = new WeakMap<QQBot, UserNameStore>();

function normalizeUserName(value: unknown, userId: string): string | undefined
{
  if (typeof value !== 'string') return;
  const name = value.trim();
  if (!name || name === userId) return;
  return name;
}

function clearOpenIdAsName(session: Session, userId: string)
{
  const user = session.event.user;
  if (user?.name?.trim() === userId) delete user.name;

  const member = session.event.member;
  if (member?.nick?.trim() === userId) delete member.nick;
  if (member?.name?.trim() === userId) delete member.name;
  if (member?.user?.name?.trim() === userId) delete member.user.name;

  const author = (session.event as { author?: { name?: string; username?: string; }; }).author;
  if (author?.name?.trim() === userId) delete author.name;
  if (author?.username?.trim() === userId) delete author.username;
}

function ensureSessionUser(session: Session)
{
  session.event.user ||= { id: session.userId };
  session.event.user.id ||= session.userId;
  return session.event.user;
}

function applyUserInfoToSession(session: Session, userId: string, name?: string, avatar?: string)
{
  const resolvedName = normalizeUserName(name, userId);
  if (!resolvedName && !avatar) return;

  const user = ensureSessionUser(session);
  if (!user.name && resolvedName) user.name = resolvedName;
  if (!user.avatar && avatar) user.avatar = avatar;

  if (session.event.member?.user)
  {
    if (!session.event.member.user.name && resolvedName) session.event.member.user.name = resolvedName;
    if (!session.event.member.user.avatar && avatar) session.event.member.user.avatar = avatar;
  }

  const author = (session.event as { author?: { name?: string; username?: string; avatar?: string; }; }).author;
  if (author)
  {
    if (!author.name && resolvedName) author.name = resolvedName;
    if (!author.username && resolvedName) author.username = resolvedName;
    if (!author.avatar && avatar) author.avatar = avatar;
  }
}

function isSelfUser(bot: QQBot, userId: string)
{
  return userId === bot.selfId
    || userId === bot.config.id
    || userId === bot.selfOpenid
    || userId === bot.user?.id;
}

function userCacheKey(userId: string, guildId?: string)
{
  return JSON.stringify([guildId && !isPrivateChannelId(guildId) ? guildId : null, userId]);
}

class UserNameStore
{
  private readonly cache = new Map<string, CachedUserName>();
  private readonly pendingReads = new Map<string, Promise<string>>();
  private readonly pendingFetches = new Map<string, Promise<ResolvedUserInfo | undefined>>();
  private readonly pendingWrites = new Map<string, PendingUserNameWrite>();
  private readonly failedFetches = new Map<string, number>();
  private disposed = false;
  private skipMemberLookupUntil = 0;
  private readonly lookups: number[] = [];

  constructor(private readonly bot: QQBot)
  {
    // 用户名缓存和延迟写入跟随 bot 生命周期释放。
    bot.ctx.on('dispose', () => this.dispose());
  }

  private setCached(key: string, name?: string, avatar?: string)
  {
    const ttlMs = this.bot.getCacheTtlMs();
    if (this.disposed || ttlMs <= 0) return;

    avatar ||= this.cache.get(key)?.avatar;
    this.cache.delete(key);
    this.cache.set(key, { name, avatar, expiresAt: Date.now() + ttlMs });
    if (name) this.failedFetches.delete(key);
    if (this.cache.size > USERNAME_CACHE_MAX_SIZE)
    {
      this.cache.delete(this.cache.keys().next().value);
    }
  }

  private trimFailures()
  {
    const cutoff = Date.now() - Math.min(FAILED_FETCH_COOLDOWN_MAX_MS, this.bot.getCacheTtlMs());
    for (const [key, failedAt] of this.failedFetches)
    {
      if (failedAt > cutoff && this.failedFetches.size <= USERNAME_CACHE_MAX_SIZE) break;
      this.failedFetches.delete(key);
    }
  }

  private async load(userId: string)
  {
    if (this.disposed || isSelfUser(this.bot, userId)) return '';

    const pending = this.pendingReads.get(userId);
    if (pending) return pending;

    const database = this.bot.ctx.get('database');
    if (!database) return '';

    const task = (async () =>
    {
      try
      {
        const user = await database.getUser(this.bot.platform, userId, ['name']);
        const name = normalizeUserName(user?.name, userId);
        if (!name || this.disposed) return '';
        return name;
      } catch (error)
      {
        this.bot.logger.warn(error);
        return '';
      }
    })().finally(() =>
    {
      this.pendingReads.delete(userId);
    });

    this.pendingReads.set(userId, task);
    return task;
  }

  schedule(userId: string, name: string, guildId?: string, avatar?: string)
  {
    const normalized = normalizeUserName(name, userId);
    if (!normalized || this.disposed || isSelfUser(this.bot, userId)) return;
    name = normalized;

    const key = userCacheKey(userId, guildId);
    this.pendingFetches.delete(key);
    this.setCached(key, name, avatar);
    if (this.bot.config.disableUserNamePersist) return;

    const database = this.bot.ctx.get('database');
    if (!database) return;

    const pending = this.pendingWrites.get(userId);
    if (pending?.name === name) return;
    pending?.dispose();

    const dispose = this.bot.ctx.setTimeout(() =>
    {
      this.pendingWrites.delete(userId);
      void this.persist(userId, name);
    }, USERNAME_WRITE_DELAY);

    this.pendingWrites.set(userId, { name, dispose });
  }

  private async persist(userId: string, name: string)
  {
    if (this.disposed) return;
    const normalized = normalizeUserName(name, userId);
    if (!normalized) return;
    name = normalized;

    const database = this.bot.ctx.get('database');
    if (!database) return;

    try
    {
      const user = await database.getUser(this.bot.platform, userId, ['name']);
      // 用户记录和绑定由统计插件创建，这里只补充已有用户的名称。
      if (!user || this.disposed || user.name === name) return;
      await database.setUser(this.bot.platform, userId, { name });
    } catch (error)
    {
      this.bot.logger.warn(error);
    }
  }

  private async queryProfile(userId: string, guildId?: string): Promise<ResolvedUserInfo | undefined>
  {
    if (guildId && !isPrivateChannelId(guildId) && Date.now() >= this.skipMemberLookupUntil)
    {
      try
      {
        const member = await this.bot.internal.getGroupMember(guildId, userId);
        const name = normalizeUserName(member.username, userId);
        if (name) return { name, avatar: member.avatar };
      } catch (error)
      {
        const data = error.response?.data;
        // 部分应用没有群成员查询权限。只暂停自动补全，显式 API 仍可调用。
        if ([40012010, 11253].includes(Number(data?.err_code ?? data?.code)))
        {
          this.skipMemberLookupUntil = Date.now() + 5 * 60_000;
        }
      }
    }

    // 事件风暴时优先投递消息，自动补全不排长队。
    const now = Date.now();
    while (this.lookups.length && this.lookups[0] <= now - 1000) this.lookups.shift();
    if (this.lookups.length >= 10) return;
    this.lookups.push(now);
    try
    {
      const info = await this.bot.internal.getUserInfo(userId);
      return { name: normalizeUserName(info.username, userId), avatar: info.avatar };
    } catch (error)
    {
      const data = error.response?.data;
      logDebug(this.bot, '[getUser] official lookup failed: %s', data?.err_code ?? data?.code);
    }

    const api = this.bot.config.userInfoApi?.trim();
    if (!api) return;
    const result = await this.bot.ctx.http.get(api, {
      params: { appid: this.bot.config.id, openid: userId },
      timeout: 5000,
    });
    if (result?.code === 1 && result.data)
    {
      return { name: normalizeUserName(result.data.nickname, userId), avatar: result.data.avatar };
    }
  }

  private async fetchUpstream(userId: string, guildId?: string): Promise<ResolvedUserInfo | undefined>
  {
    if (this.disposed || isSelfUser(this.bot, userId)) return;

    const key = userCacheKey(userId, guildId);
    this.trimFailures();
    if (this.failedFetches.has(key)) return;
    const pending = this.pendingFetches.get(key);
    if (pending) return pending;

    const task = Promise.resolve().then(async (): Promise<ResolvedUserInfo | undefined> =>
    {
      const startTime = Date.now();
      let userInfo: ResolvedUserInfo | undefined;
      try
      {
        userInfo = await this.queryProfile(userId, guildId);
      } catch (error)
      {
        this.bot.logger.warn(error);
      }
      if (this.disposed) return;
      if (this.pendingFetches.get(key) !== task) return this.cache.get(key);

      const resolvedName = normalizeUserName(userInfo?.name, userId);
      logDebug(
        this.bot,
        '[username] upstream resolved (%dms): user=%s name=%s',
        Date.now() - startTime,
        userId,
        resolvedName || '-',
      );
      if (resolvedName)
      {
        this.schedule(userId, resolvedName, guildId, userInfo?.avatar);
        return {
          name: resolvedName,
          avatar: userInfo?.avatar,
        };
      }

      if (this.bot.getCacheTtlMs() > 0)
      {
        this.failedFetches.set(key, Date.now());
        this.trimFailures();
      }
      return userInfo?.avatar ? { avatar: userInfo.avatar } : undefined;
    }).finally(() =>
    {
      if (this.pendingFetches.get(key) === task) this.pendingFetches.delete(key);
    });

    this.pendingFetches.set(key, task);
    return task;
  }

  private async resolveInfo(userId: string, guildId?: string): Promise<ResolvedUserInfo>
  {
    const key = userCacheKey(userId, guildId);
    const cacheEnabled = this.bot.getCacheTtlMs() > 0;
    const cached = cacheEnabled ? this.cache.get(key) : undefined;
    if (cached?.name && cached.expiresAt > Date.now()) return cached;

    if (cached?.name && !this.bot.shouldFetchCacheImmediately())
    {
      void this.fetchUpstream(userId, guildId).catch(error => this.bot.logger.warn(error));
      return cached;
    }

    // Koishi 用户表只有全局名称。首次查询优先获取当前会话的昵称，失败才使用数据库兜底。
    const upstream = await this.fetchUpstream(userId, guildId);
    if (upstream?.name) return upstream;
    const name = cached?.name || await this.load(userId) || undefined;
    return { name, avatar: upstream?.avatar || cached?.avatar };
  }

  async patchSession(session: Session)
  {
    const userId = session.userId;
    if (!userId || isSelfUser(this.bot, userId)) return;
    clearOpenIdAsName(session, userId);

    const guildId = session.isDirect ? undefined : session.guildId;
    const avatar = session.event.user?.avatar || this.cache.get(userCacheKey(userId, guildId))?.avatar;
    const fallback = session.platform === 'qq' ? `https://q.qlogo.cn/qqapp/${this.bot.config.id}/${userId}/640` : undefined;
    const directName = normalizeUserName(session.event.user?.name, userId);
    if (directName)
    {
      this.schedule(userId, directName, guildId, avatar);
      applyUserInfoToSession(session, userId, directName, avatar || fallback);
      return;
    }
    const info = await this.resolveInfo(userId, guildId);
    if (session.event.user?.avatar) this.setCached(userCacheKey(userId, guildId), info.name, session.event.user.avatar);
    applyUserInfoToSession(session, userId, info.name, avatar || info.avatar || fallback);
  }

  async resolveUser(userId: string, guildId?: string): Promise<{ id: string; name?: string; avatar: string; }>
  {
    const defaultAvatar = `https://q.qlogo.cn/qqapp/${this.bot.config.id}/${userId}/640`;
    if (!userId || isSelfUser(this.bot, userId))
    {
      return {
        id: userId,
        name: this.bot.user?.name,
        avatar: this.bot.user?.avatar || defaultAvatar,
      };
    }

    const info = await this.resolveInfo(userId, guildId);
    return {
      id: userId,
      ...(info.name ? { name: info.name } : {}),
      avatar: info.avatar || defaultAvatar,
    };
  }

  invalidate(userId?: string, guildId?: string)
  {
    const matches = (key: string) =>
    {
      const [group, user] = JSON.parse(key);
      return (!userId || user === userId) && (!guildId || group === guildId);
    };
    for (const store of [this.cache, this.failedFetches, this.pendingFetches])
    {
      for (const key of store.keys()) if (matches(key)) store.delete(key);
    }
  }

  private dispose()
  {
    if (this.disposed) return;
    this.disposed = true;
    for (const pending of this.pendingWrites.values()) pending.dispose();
    this.pendingWrites.clear();
    this.pendingReads.clear();
    this.pendingFetches.clear();
    this.failedFetches.clear();
    this.cache.clear();
    userNameStores.delete(this.bot);
  }
}

function getUserNameStore(bot: QQBot)
{
  let store = userNameStores.get(bot);
  if (!store)
  {
    store = new UserNameStore(bot);
    userNameStores.set(bot, store);
  }
  return store;
}

export function invalidateUsers(bot: QQBot, userId?: string, guildId?: string)
{
  userNameStores.get(bot)?.invalidate(userId, guildId);
}

export function scheduleUserNameUpdate(bot: QQBot, userId: string, name: string, guildId?: string)
{
  getUserNameStore(bot).schedule(userId, name, guildId);
}

export async function patchSessionUserName(bot: QQBot, session: Session)
{
  await getUserNameStore(bot).patchSession(session);
}

export async function resolveCachedUser(bot: QQBot, userId: string, guildId?: string)
{
  return getUserNameStore(bot).resolveUser(userId, guildId);
}
