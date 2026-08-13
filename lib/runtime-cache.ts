type MemoryEntry = {
  expiresAt: number;
  value: unknown;
};

const memoryCache = new Map<string, MemoryEntry>();

export async function getRuntimeCacheValue<T>(key: string): Promise<T | undefined> {
  const memoryEntry = memoryCache.get(key);
  if (memoryEntry && memoryEntry.expiresAt > Date.now()) {
    return memoryEntry.value as T;
  }
  if (memoryEntry) memoryCache.delete(key);

  try {
    const { getCache } = await import("@vercel/functions");
    return (await getCache({ namespace: "breakmaker" }).get(key)) as
      | T
      | undefined;
  } catch {
    return undefined;
  }
}

export async function setRuntimeCacheValue<T>(
  key: string,
  value: T,
  ttlSeconds: number,
  tags: string[] = [],
): Promise<void> {
  memoryCache.set(key, {
    expiresAt: Date.now() + ttlSeconds * 1_000,
    value,
  });

  try {
    const { getCache } = await import("@vercel/functions");
    await getCache({ namespace: "breakmaker" }).set(key, value, {
      ttl: ttlSeconds,
      tags,
      name: key,
    });
  } catch {
    // The in-process fallback keeps local development and tests deterministic.
  }
}

export async function deleteRuntimeCacheValue(key: string): Promise<void> {
  memoryCache.delete(key);
  try {
    const { getCache } = await import("@vercel/functions");
    await getCache({ namespace: "breakmaker" }).delete(key);
  } catch {
    // Cache deletion is best-effort outside Vercel.
  }
}

export function resetRuntimeCacheForTests(): void {
  memoryCache.clear();
}
