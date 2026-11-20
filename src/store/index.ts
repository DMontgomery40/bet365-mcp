// Small key-value store for quotes, idempotency keys, confirmations and the development ledger.
// Serverless functions don't share memory, so production (and any shared dev deploy) uses Redis
// over its REST API (Upstash / Vercel KV). Memory is for local runs and tests.
export interface Store {
  get<T>(key: string): Promise<T | null>
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>
  /** Set only if absent. Returns false if the key already existed: the basis of idempotency. */
  setIfAbsent(key: string, value: unknown, ttlSeconds?: number): Promise<boolean>
  del(key: string): Promise<void>
  /** Delete only if the value still equals `value` (lock release). */
  delIfEquals(key: string, value: string): Promise<void>
  /** Append to a capped list (newest first). */
  push(key: string, value: unknown, max?: number): Promise<void>
  list<T>(key: string, limit?: number): Promise<T[]>
}

class MemoryStore implements Store {
  private data = new Map<string, { value: unknown; until: number }>()
  private live(key: string) {
    const hit = this.data.get(key)
    if (hit && hit.until && Date.now() > hit.until) this.data.delete(key)
    return this.data.get(key)
  }
  async get<T>(key: string) {
    return (structuredClone(this.live(key)?.value) as T) ?? null
  }
  async set(key: string, value: unknown, ttl?: number) {
    this.data.set(key, { value: structuredClone(value), until: ttl ? Date.now() + ttl * 1000 : 0 })
  }
  async setIfAbsent(key: string, value: unknown, ttl?: number) {
    if (this.live(key)) return false
    await this.set(key, value, ttl)
    return true
  }
  async del(key: string) {
    this.data.delete(key)
  }
  async delIfEquals(key: string, value: string) {
    if (this.live(key)?.value === value) this.data.delete(key)
  }
  async push(key: string, value: unknown, max = 500) {
    const list = ((this.live(key)?.value as unknown[]) ?? []).slice(0, max - 1)
    this.data.set(key, { value: [structuredClone(value), ...list], until: 0 })
  }
  async list<T>(key: string, limit = 50) {
    return structuredClone(((this.live(key)?.value as T[]) ?? []).slice(0, limit))
  }
}

class RedisRestStore implements Store {
  constructor(private url: string, private token: string, private prefix = 'b365mcp:') {}
  private async cmd<T>(...args: (string | number)[]): Promise<T> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) throw new Error(`store ${args[0]} failed: ${res.status}`)
    const body = (await res.json()) as { result: T; error?: string }
    if (body.error) throw new Error(`store ${args[0]}: ${body.error}`)
    return body.result
  }
  private k = (key: string) => this.prefix + key
  async get<T>(key: string) {
    const raw = await this.cmd<string | null>('GET', this.k(key))
    return raw == null ? null : (JSON.parse(raw) as T)
  }
  async set(key: string, value: unknown, ttl?: number) {
    await this.cmd('SET', this.k(key), JSON.stringify(value), ...(ttl ? ['EX', ttl] : []))
  }
  async setIfAbsent(key: string, value: unknown, ttl?: number) {
    const r = await this.cmd<string | null>('SET', this.k(key), JSON.stringify(value), 'NX', ...(ttl ? ['EX', ttl] : []))
    return r === 'OK'
  }
  async del(key: string) {
    await this.cmd('DEL', this.k(key))
  }
  async delIfEquals(key: string, value: string) {
    await this.cmd('EVAL', "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, this.k(key), JSON.stringify(value))
  }
  async push(key: string, value: unknown, max = 500) {
    await this.cmd('LPUSH', this.k(key), JSON.stringify(value))
    await this.cmd('LTRIM', this.k(key), 0, max - 1)
  }
  async list<T>(key: string, limit = 50) {
    const raw = await this.cmd<string[]>('LRANGE', this.k(key), 0, limit - 1)
    return raw.map((r) => JSON.parse(r) as T)
  }
}

let store: Store | null = null

export function getStore(): Store {
  if (store) return store
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  store = url && token ? new RedisRestStore(url, token) : new MemoryStore()
  return store
}

export const storeKind = () => (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL ? 'redis' : 'memory')

/** Tests use a fresh in-memory store. */
export function useMemoryStore() {
  store = new MemoryStore()
  return store
}

/**
 * Run `fn` holding a short lock on `key`, so concurrent requests for one customer (two approvals
 * at once, a retry racing the original) can't both pass a check and both write.
 */
export async function withLock<T>(key: string, fn: () => Promise<T>, ttlSeconds = 15): Promise<T> {
  const store = getStore()
  const lock = `lock:${key}`
  const owner = crypto.randomUUID()
  for (let i = 0; i < 50; i++) {
    if (await store.setIfAbsent(lock, owner, ttlSeconds)) {
      try {
        return await fn()
      } finally {
        await store.delIfEquals(lock, owner) // never release a lock someone else now holds
      }
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('busy: try again')
}
