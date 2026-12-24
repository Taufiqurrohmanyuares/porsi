import { NextResponse } from "next/server";
import { createReceipt } from "../../lib/receiptRepository";
import {
  createRateLimiter,
  getClientIp,
  verifyBearerUser,
} from "../../lib/serverSecurity";

const checkCreateRate = createRateLimiter({
  shortWindowMs: 60 * 1000,
  shortMax: 8,
  longWindowMs: 60 * 60 * 1000,
  longMax: 40,
});

// Membuat sesi patungan baru (wajib login + rate-limited) dan mengembalikan id-nya.
export async function POST(req) {
  const { user, error: authError } = await verifyBearerUser(req);
  if (!user) {
    return NextResponse.json(
      { error: authError || "Silakan masuk terlebih dahulu.", code: "UNAUTHORIZED" },
      { status: 401 }
    );
  }

  const ip = getClientIp(req);
  const rate = checkCreateRate(`create:${user.id}:${ip}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Terlalu cepat membuat tagihan baru. Tunggu ${rate.retryAfterSec} detik.` },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
    );
  }

  try {
    const id = await createReceipt();
    return NextResponse.json({ id });
  } catch (error) {
    console.error("[POST /api/receipts]", error);
    return NextResponse.json(
      { error: "Gagal membuat sesi baru. Cek konfigurasi Supabase kamu." },
      { status: 500 }
    );
  }
}
