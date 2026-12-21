import { Session } from 'koishi';
import { QQBot } from './bot';
import { BaseConfig } from './config';
import { logDebug } from './logger';

const DEFAULT_USERNAME_CACHE_TTL_SEC = 600;
const USERNAME_CACHE_MAX_SIZE = 10_000;
const USERNAME_WRITE_DELAY = 1000;
const FAILED_FETCH_COOLDOWN_MAX_MS = 60_000;

interface CachedUserName
{
  name: string;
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

class UserNameStore
{
  private readonly cache = new Map<string, CachedUserName>();
  private readonly pendingReads = new Map<string, Promise<string>>();
  private readonly pendingFetches = new Map<string, Promise<ResolvedUserInfo | undefined>>();
  private readonly pendingWrites = new Map<string, PendingUserNameWrite>();
  private readonly failedFetches = new Map<string, number>();
  private disposed = false;

  constructor(private readonly bot: QQBot)
  {
    // 用户名缓存和延迟写入跟随 bot 生命周期释放。
    bot.ctx.on('dispose', () => this.dispose());
  }

  private getCacheTtlMs()
  {
    const raw = (this.bot.config as BaseConfig).userNameCacheTTL;
    const seconds = typeof raw === 'number' && Number.isFinite(raw)
      ? Math.max(0, raw)
      : DEFAULT_USERNAME_CACHE_TTL_SEC;
    return seconds * 1000;
  }

  private shouldFetchImmediately()
  {
    return Boolean((this.bot.config as BaseConfig).fetchUserNameImmediately);
  }

  private isPersistDisabled()
  {
    return Boolean((this.bot.config as BaseConfig).disableUserNamePersist);
  }

  private getCacheEntry(userId: string)
  {
    const cached = this.cache.get(userId);
    if (!cached) return;
    const name = normalizeUserName(cached.name, userId);
    if (!name)
    {
      this.cache.delete(userId);
      return;
    }
    return {
      name,
      avatar: cached.avatar,
      expired: cached.expiresAt <= Date.now(),
    };
  }

  private setCached(userId: string, name: string, avatar?: string)
  {
    const ttlMs = this.getCacheTtlMs();
    if (this.disposed || ttlMs <= 0) return;

    this.cache.delete(userId);
    this.cache.set(userId, {
      name,
      avatar,
      expiresAt: Date.now() + ttlMs,
    });
    this.failedFetches.delete(userId);

    if (this.cache.size > USERNAME_CACHE_MAX_SIZE)
    {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
  }

  private isInFailureCooldown(userId: string, ttlMs: number)
  {
    if (ttlMs <= 0) return false;
    const failedAt = this.failedFetches.get(userId);
    if (failedAt === undefined) return false;
    const cooldown = Math.min(FAILED_FETCH_COOLDOWN_MAX_MS, ttlMs);
    if (Date.now() - failedAt < cooldown) return true;
    this.failedFetches.delete(userId);
    return false;
  }

  async load(userId: string)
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
        this.setCached(userId, name);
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

  schedule(userId: string, name: string, avatar?: string)
  {
    const normalized = normalizeUserName(name, userId);
    if (!normalized || this.disposed || isSelfUser(this.bot, userId)) return;
    name = normalized;

    this.setCached(userId, name, avatar);
    if (this.isPersistDisabled()) return;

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

  private async fetchUpstream(userId: string, guildId?: string): Promise<ResolvedUserInfo | undefined>
  {
    if (this.disposed || isSelfUser(this.bot, userId)) return;

    const pending = this.pendingFetches.get(userId);
    if (pending) return pending;

    const task = (async (): Promise<ResolvedUserInfo | undefined> =>
    {
      const startTime = Date.now();
      let userInfo: ResolvedUserInfo | undefined;
      try
      {
        userInfo = await this.bot.getUser(userId, guildId);
      } catch (error)
      {
        this.bot.logger.warn(error);
      }
      if (this.disposed) return;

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
        this.schedule(userId, resolvedName, userInfo?.avatar);
        return {
          name: resolvedName,
          avatar: userInfo?.avatar,
        };
      }

      if (this.getCacheTtlMs() > 0)
      {
        this.failedFetches.set(userId, Date.now());
      }
      return userInfo?.avatar ? { avatar: userInfo.avatar } : undefined;
    })().finally(() =>
    {
      this.pendingFetches.delete(userId);
    });

    this.pendingFetches.set(userId, task);
    return task;
  }

  private refreshInBackground(userId: string, guildId?: string)
  {
    const ttlMs = this.getCacheTtlMs();
    if (this.disposed || this.pendingFetches.has(userId) || this.isInFailureCooldown(userId, ttlMs))
    {
      return;
    }
    void this.fetchUpstream(userId, guildId).catch((error) =>
    {
      this.bot.logger.warn(error);
    });
  }

  async patchSession(session: Session)
  {
    const userId = session.userId;
    if (!userId || isSelfUser(this.bot, userId)) return;
    clearOpenIdAsName(session, userId);

    const directName = normalizeUserName(session.event.user?.name, userId);
    if (directName)
    {
      applyUserInfoToSession(session, userId, directName);
      this.schedule(userId, directName);
      return;
    }

    const ttlMs = this.getCacheTtlMs();
    const fetchImmediately = this.shouldFetchImmediately();

    // TTL = 0 表示禁用缓存，始终直接向上游获取用户名。
    if (ttlMs <= 0)
    {
      logDebug(this.bot, '[username] cache disabled (TTL=0), fetching upstream: user=%s', userId);
      const upstream = await this.fetchUpstream(userId, session.guildId);
      if (upstream?.name)
      {
        applyUserInfoToSession(session, userId, upstream.name, upstream.avatar);
        return;
      }
      if (upstream?.avatar)
      {
        applyUserInfoToSession(session, userId, undefined, upstream.avatar);
      }
      const storedName = await this.load(userId);
      if (storedName) applyUserInfoToSession(session, userId, storedName);
      return;
    }

    const cached = this.getCacheEntry(userId);
    if (cached)
    {
      if (!cached.expired)
      {
        logDebug(this.bot, '[username] cache hit: user=%s name=%s', userId, cached.name);
        applyUserInfoToSession(session, userId, cached.name, cached.avatar);
        return;
      }

      if (!fetchImmediately)
      {
        // 缓存过期时先返回旧缓存避免阻塞，并在后台异步更新。
        logDebug(this.bot, '[username] cache expired, serving stale & refreshing in background: user=%s name=%s', userId, cached.name);
        applyUserInfoToSession(session, userId, cached.name, cached.avatar);
        this.refreshInBackground(userId, session.guildId);
        return;
      }

      // 立即获取开启时，缓存过期后同步向上游获取，失败再回退旧缓存。
      logDebug(this.bot, '[username] cache expired, fetching upstream immediately: user=%s', userId);
      const upstream = await this.fetchUpstream(userId, session.guildId);
      if (upstream?.name)
      {
        applyUserInfoToSession(session, userId, upstream.name, upstream.avatar);
        return;
      }
      applyUserInfoToSession(session, userId, cached.name, upstream?.avatar || cached.avatar);
      return;
    }

    // 内存缓存未命中：关闭立即获取时先查本地数据库（老用户秒回并后台刷新），全新用户再同步查上游。
    if (!fetchImmediately)
    {
      const storedName = await this.load(userId);
      if (storedName)
      {
        logDebug(this.bot, '[username] db hit, serving & refreshing in background: user=%s name=%s', userId, storedName);
        applyUserInfoToSession(session, userId, storedName);
        this.refreshInBackground(userId, session.guildId);
        return;
      }

      if (!this.isInFailureCooldown(userId, ttlMs))
      {
        logDebug(this.bot, '[username] cache/db miss (new user), fetching upstream: user=%s', userId);
        const upstream = await this.fetchUpstream(userId, session.guildId);
        if (upstream)
        {
          applyUserInfoToSession(session, userId, upstream.name, upstream.avatar);
        }
      }
      return;
    }

    // 立即获取开启且内存未命中：同步向上游获取，失败再回退本地数据库。
    logDebug(this.bot, '[username] cache miss, fetching upstream immediately: user=%s', userId);
    const upstream = await this.fetchUpstream(userId, session.guildId);
    if (upstream?.name)
    {
      applyUserInfoToSession(session, userId, upstream.name, upstream.avatar);
      return;
    }
    if (upstream?.avatar)
    {
      applyUserInfoToSession(session, userId, undefined, upstream.avatar);
    }
    const storedName = await this.load(userId);
    if (storedName) applyUserInfoToSession(session, userId, storedName);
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

    const ttlMs = this.getCacheTtlMs();
    const fetchImmediately = this.shouldFetchImmediately();

    if (ttlMs <= 0)
    {
      const upstream = await this.fetchUpstream(userId, guildId);
      const name = upstream?.name || await this.load(userId) || undefined;
      return {
        id: userId,
        ...(name ? { name } : {}),
        avatar: upstream?.avatar || defaultAvatar,
      };
    }

    const cached = this.getCacheEntry(userId);
    if (cached)
    {
      if (!cached.expired)
      {
        logDebug(this.bot, '[username] cache hit (resolveUser): user=%s name=%s', userId, cached.name);
        return {
          id: userId,
          name: cached.name,
          avatar: cached.avatar || defaultAvatar,
        };
      }

      if (!fetchImmediately)
      {
        logDebug(this.bot, '[username] cache expired (resolveUser), serving stale & refreshing: user=%s name=%s', userId, cached.name);
        this.refreshInBackground(userId, guildId);
        return {
          id: userId,
          name: cached.name,
          avatar: cached.avatar || defaultAvatar,
        };
      }

      const upstream = await this.fetchUpstream(userId, guildId);
      return {
        id: userId,
        name: upstream?.name || cached.name,
        avatar: upstream?.avatar || cached.avatar || defaultAvatar,
      };
    }

    if (!fetchImmediately)
    {
      const storedName = await this.load(userId);
      if (storedName)
      {
        logDebug(this.bot, '[username] db hit (resolveUser), serving & refreshing: user=%s name=%s', userId, storedName);
        this.refreshInBackground(userId, guildId);
        return {
          id: userId,
          name: storedName,
          avatar: defaultAvatar,
        };
      }
    }

    const upstream = await this.fetchUpstream(userId, guildId);
    const name = upstream?.name || await this.load(userId) || undefined;
    return {
      id: userId,
      ...(name ? { name } : {}),
      avatar: upstream?.avatar || defaultAvatar,
    };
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

export function scheduleUserNameUpdate(bot: QQBot, userId: string, name: string)
{
  getUserNameStore(bot).schedule(userId, name);
}

export async function patchSessionUserName(bot: QQBot, session: Session)
{
  await getUserNameStore(bot).patchSession(session);
}

export async function resolveCachedUser(bot: QQBot, userId: string, guildId?: string)
{
  return getUserNameStore(bot).resolveUser(userId, guildId);
}
