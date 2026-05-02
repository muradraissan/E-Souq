// In-memory refresh-token blocklist. Persisted store comes in Stage 8 (Redis).
// Logout adds the token's jti here; refresh checks before issuing new tokens.

interface BlockEntry {
  expiresAt: number; // epoch ms
}

const blocked = new Map<string, BlockEntry>();

function purge(): void {
  const now = Date.now();
  for (const [jti, entry] of blocked) {
    if (entry.expiresAt <= now) blocked.delete(jti);
  }
}

export function blockJti(jti: string, ttlSeconds: number): void {
  purge();
  blocked.set(jti, { expiresAt: Date.now() + ttlSeconds * 1000 });
}

export function isJtiBlocked(jti: string): boolean {
  purge();
  return blocked.has(jti);
}

export function __resetBlocklistForTests(): void {
  blocked.clear();
}
