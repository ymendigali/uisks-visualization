// Small in-memory cache for heavy reads. Catalog data only changes when an Excel import
// runs, so whole-table reads are kept for a few minutes instead of re-reading thousands of
// rows on every request. Concurrent calls for the same key share one in-flight promise.
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();
  private readonly inFlight = new Map<string, Promise<T>>();

  constructor(private readonly ttlMs: number, private readonly maxEntries = 200) {}

  async get(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const pending = this.inFlight.get(key);
    if (pending) {
      return pending;
    }
    const promise = load()
      .then((value) => {
        if (this.entries.size >= this.maxEntries) {
          this.entries.delete(this.entries.keys().next().value as string);
        }
        this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
        return value;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, promise);
    return promise;
  }

  clear(): void {
    this.entries.clear();
  }
}

// How long catalog reads stay cached (imports become visible within this time).
export const CATALOG_CACHE_TTL_MS = Number(process.env.CATALOG_CACHE_TTL_MS ?? 5 * 60_000);
