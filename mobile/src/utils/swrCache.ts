// mobile/src/utils/swrCache.ts
interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();

export function getSwr<T>(key: string): T | undefined {
  return store.get(key)?.data as T | undefined;
}

export function setSwr<T>(key: string, data: T): void {
  store.set(key, { data, updatedAt: Date.now() });
}

export function isSwrFresh(key: string, maxAgeMs = 15_000): boolean {
  const entry = store.get(key);
  if (!entry) return false;
  return Date.now() - entry.updatedAt < maxAgeMs;
}