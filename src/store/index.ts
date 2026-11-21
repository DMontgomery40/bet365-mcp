// Small key-value store for quotes, idempotency keys, confirmations and the development ledger.
// Serverless functions don't share memory, so production (and any shared dev deploy) uses Redis
// over an approved Redis REST API. Memory is for local runs and tests.
export interface Store {
  get<T>(key: string): Promise<T | null>
  set(key: string, value: unknown, ttlSeconds?: number): Promise<void>
  /** Set only if absent. Returns false if the key already existed: the basis of idempotency. */
  setIfAbsent(key: string, value: unknown, ttlSeconds?: number): Promise<boolean>
  del(key: string): Promise<void>
  /** Delete only if the value still equals `value` (lock release). */
  delIfEquals(key: string, value: string): Promise<void>
  /** Reset the expiry only if the value still equals `value` (lock renewal). False: it no longer does. */
  extendIfEquals(key: string, value: string, ttlSeconds: number): Promise<boolean>
  /** Add one and return the new count. Creating the key sets its expiry; a count never outlives it. */
  incr(key: string, ttlSeconds: number): Promise<number>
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
  async extendIfEquals(key: string, value: string, ttl: number) {
    const hit = this.live(key)
    if (hit?.value !== value) return false
    hit.until = Date.now() + ttl * 1000
    return true
  }
  async incr(key: string, ttl: number) {
    const hit = this.live(key)
    const count = ((hit?.value as number) ?? 0) + 1
    this.data.set(key, { value: count, until: hit?.until || Date.now() + ttl * 1000 })
    return count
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
  // One script, so the comparison and the new expiry happen as one step: Redis runs a script whole,
  // with no other command in between, so a lock that changed hands is never extended for its new owner.
  async extendIfEquals(key: string, value: string, ttl: number) {
    const r = await this.cmd<number>('EVAL', "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('EXPIRE', KEYS[1], ARGV[2]) else return 0 end", 1, this.k(key), JSON.stringify(value), Math.ceil(ttl))
    return r === 1
  }
  // INCR and EXPIRE in one script, for the same reason: as two requests, a failure between them would
  // leave a counter with no expiry, counting against the customer for ever. The script also gives an
  // expiry to a counter it finds without one (TTL -1), so even a key written some other way cannot last.
  async incr(key: string, ttl: number) {
    return this.cmd<number>('EVAL', "local n = redis.call('INCR', KEYS[1]) if redis.call('TTL', KEYS[1]) < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n", 1, this.k(key), Math.ceil(ttl))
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
let warnedMemory = false

export function getStore(): Store {
  // Production on the in-memory store keeps working (a load balancer may be reading /api/health),
  // but says so once in the log. With real accounts /api/health also fails (see `configProblems`).
  if (!warnedMemory && memoryStoreInProduction()) {
    warnedMemory = true
    console.warn(`[bet365-mcp] ${MEMORY_STORE_WARNING}`)
  }
  if (store) return store
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  store = url && token ? new RedisRestStore(url, token) : new MemoryStore()
  return store
}

// Redis only when both the URL and the token are set, as `getStore` decides.
export const storeKind = () =>
  (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN) ? 'redis' : 'memory'

/** A production deployment with no shared store: everything above lives in one instance's memory. */
export const memoryStoreInProduction = () => process.env.NODE_ENV === 'production' && storeKind() === 'memory'
export const MEMORY_STORE_WARNING =
  'No shared store is configured (KV_REST_API_URL and KV_REST_API_TOKEN), so quotes, approvals, idempotency keys and limits are kept in memory: they are lost on restart and not shared between instances.'

/** Tests use a fresh in-memory store. */
export function useMemoryStore() {
  store = new MemoryStore()
  return store
}

/**
 * Run `fn` holding a short lock on `key`, so concurrent requests for one customer (two approvals
 * at once, a retry racing the original) can't both pass a check and both write.
 *
 * The lock expires after `ttlSeconds` so a holder that dies can't keep it, and is renewed every
 * third of that while `fn` runs, so slow work doesn't lose it while still believing it holds it.
 */
export async function withLock<T>(key: string, fn: () => Promise<T>, ttlSeconds = 15): Promise<T> {
  const store = getStore()
  const lock = `lock:${key}`
  const owner = crypto.randomUUID()
  for (let i = 0; i < 50; i++) {
    if (await store.setIfAbsent(lock, owner, ttlSeconds)) {
      let done = false
      let timer: ReturnType<typeof setTimeout> | undefined
      // Each renewal is scheduled when the last one has answered, so a slow store never has two in flight.
      const renew = () => {
        timer = setTimeout(async () => {
          try {
            if (!(await store.extendIfEquals(lock, owner, ttlSeconds))) {
              // Gone (expired, or released after `fn` settled). Stop renewing; `fn` carries on, and
              // the check it made under the lock may no longer hold, which is worth knowing loudly.
              if (!done) console.error(`[bet365-mcp] lost the lock ${lock} while still working under it`)
              return
            }
          } catch (e) {
            console.error(`[bet365-mcp] could not renew the lock ${lock}`, e)
          }
          if (!done) renew()
        }, (ttlSeconds * 1000) / 3)
      }
      renew()
      try {
        return await fn()
      } finally {
        done = true
        clearTimeout(timer)
        await store.delIfEquals(lock, owner) // never release a lock someone else now holds
      }
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('busy: try again')
}
