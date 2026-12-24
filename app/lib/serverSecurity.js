import { createClient } from "@supabase/supabase-js";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export function getClientIp(req) {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return req.headers.get("x-real-ip")?.trim() || "local";
}

/**
 * Verifies a Supabase JWT from `Authorization: Bearer <token>`.
 * Uses a fresh stateless Supabase client (no persisted session) so server
 * requests never leak auth state between users.
 */
export async function verifyBearerUser(req) {
  const authHeader = req.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return { user: null, error: "Sesi login diperlukan." };

  const token = match[1].trim();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return { user: null, error: "Konfigurasi autentikasi server belum lengkap." };
  }

  try {
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) {
      return { user: null, error: "Sesi login tidak valid atau sudah berakhir. Silakan masuk ulang." };
    }
    return { user: data.user, error: null };
  } catch {
    return { user: null, error: "Gagal memverifikasi sesi login." };
  }
}

/**
 * Creates an in-memory sliding-window rate limiter with LRU cap.
 */
export function createRateLimiter({
  shortWindowMs,
  shortMax,
  longWindowMs,
  longMax,
  maxKeys = 2000,
}) {
  const hits = new Map();

  return function check(key) {
    const now = Date.now();
    const prev = hits.get(key) || [];
    const recentLong = prev.filter((ts) => now - ts < longWindowMs);
    const recentShort = recentLong.filter((ts) => now - ts < shortWindowMs);

    if (recentShort.length >= shortMax) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((recentShort[0] + shortWindowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSec };
    }
    if (recentLong.length >= longMax) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((recentLong[0] + longWindowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSec };
    }

    recentLong.push(now);
    if (hits.size >= maxKeys && !hits.has(key)) {
      const oldest = hits.keys().next().value;
      if (oldest) hits.delete(oldest);
    }
    hits.set(key, recentLong);
    return { allowed: true, retryAfterSec: 0 };
  };
}
