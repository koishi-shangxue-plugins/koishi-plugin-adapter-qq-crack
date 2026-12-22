import { DebugConfig, logDebug } from './logger';

interface CacheEntry<T>
{
  value: T;
  expiresAt: number;
}

export class TtlCache<T>
{
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly pending = new Map<string, Promise<T>>();
  private disposed = false;

  constructor(
    private readonly name: string,
    private readonly debugTarget: DebugConfig,
    private readonly getTtlMs: () => number,
    private readonly shouldFetchImmediately: () => boolean,
    private readonly maxSize = 2000,
  ) { }

  private setEntry(key: string, value: T, ttlMs: number)
  {
    if (this.disposed || ttlMs <= 0) return;
    this.entries.delete(key);
    this.entries.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    if (this.entries.size > this.maxSize)
    {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) this.entries.delete(oldestKey);
    }
  }

  has(key: string)
  {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt > Date.now()) return true;
    this.entries.delete(key);
    return false;
  }

  set(key: string, value: T)
  {
    this.pending.delete(key);
    this.setEntry(key, value, this.getTtlMs());
  }

  delete(key: string)
  {
    this.pending.delete(key);
    this.entries.delete(key);
  }

  clear()
  {
    this.entries.clear();
    this.pending.clear();
  }

  dispose()
  {
    this.disposed = true;
    this.clear();
  }

  private fetch(key: string, loader: () => Promise<T>): Promise<T>
  {
    const existing = this.pending.get(key);
    if (existing) return existing;

    const task = loader().then((value) =>
    {
      // 更新、删除或清空后，旧请求不能覆盖新值或清除新请求。
      if (this.pending.get(key) === task)
      {
        this.setEntry(key, value, this.getTtlMs());
      }
      return value;
    }).finally(() =>
    {
      if (this.pending.get(key) === task) this.pending.delete(key);
    });

    this.pending.set(key, task);
    return task;
  }

  async getOrLoad(key: string, loader: () => Promise<T>): Promise<T>
  {
    const ttlMs = this.getTtlMs();
    if (this.disposed || ttlMs <= 0)
    {
      logDebug(this.debugTarget, '[cache:%s] disabled (TTL=0), fetching key=%s', this.name, key);
      return this.fetch(key, loader);
    }

    const entry = this.entries.get(key);
    if (entry)
    {
      if (entry.expiresAt > Date.now())
      {
        logDebug(this.debugTarget, '[cache:%s] hit key=%s', this.name, key);
        return entry.value;
      }

      if (!this.shouldFetchImmediately())
      {
        logDebug(this.debugTarget, '[cache:%s] expired, serving stale & refreshing in background key=%s', this.name, key);
        if (!this.pending.has(key))
        {
          void this.fetch(key, loader).catch((error) =>
          {
            logDebug(this.debugTarget, '[cache:%s] background refresh failed key=%s: %o', this.name, key, error);
          });
        }
        return entry.value;
      }

      logDebug(this.debugTarget, '[cache:%s] expired, fetching upstream immediately key=%s', this.name, key);
      try
      {
        return await this.fetch(key, loader);
      } catch (error)
      {
        logDebug(this.debugTarget, '[cache:%s] immediate refresh failed, falling back to stale key=%s: %o', this.name, key, error);
        return entry.value;
      }
    }

    logDebug(this.debugTarget, '[cache:%s] miss, fetching key=%s', this.name, key);
    return this.fetch(key, loader);
  }
}
