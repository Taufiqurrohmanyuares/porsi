import { NextResponse } from "next/server";
import { getReceiptState, saveReceiptState } from "../../../lib/receiptRepository";
import { createRateLimiter, getClientIp, isValidUuid } from "../../../lib/serverSecurity";

const MAX_ITEMS = 150;
const MAX_PARTICIPANTS = 50;
const MAX_PRICE = 1_000_000_000;

const checkSaveRate = createRateLimiter({
  shortWindowMs: 60 * 1000,
  shortMax: 60,
  longWindowMs: 60 * 60 * 1000,
  longMax: 600,
});

export async function GET(request, { params }) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "ID sesi tidak valid." }, { status: 400 });
  }
  try {
    const state = await getReceiptState(id);
    if (!state) {
      return NextResponse.json({ error: "Sesi tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json(state);
  } catch (error) {
    console.error(`[GET /api/receipts/${id}]`, error);
    return NextResponse.json(
      { error: "Gagal memuat sesi. Cek konfigurasi Supabase kamu." },
      { status: 500 }
    );
  }
}

function validatePayload(body) {
  if (!body || typeof body !== "object") return "Payload kosong atau bukan objek.";
  const {
    items,
    participants,
    assignments,
    splitMode,
    taxMode,
    taxValue,
    serviceMode,
    serviceValue,
    discountMode,
    discountAmount,
  } = body;

  if (splitMode !== "itemized" && splitMode !== "equal") {
    return 'splitMode harus "itemized" atau "equal".';
  }

  if (!Array.isArray(items)) return "items harus berupa array.";
  if (!Array.isArray(participants)) return "participants harus berupa array.";
  if (!Array.isArray(assignments)) return "assignments harus berupa array.";
  if (items.length > MAX_ITEMS) return `Jumlah item maksimal ${MAX_ITEMS}.`;
  if (participants.length > MAX_PARTICIPANTS) {
    return `Jumlah peserta maksimal ${MAX_PARTICIPANTS}.`;
  }

  for (const item of items) {
    if (!isValidUuid(item?.id)) return "Setiap item butuh id UUID yang valid.";
    if (typeof item.name !== "string" || !item.name.trim() || item.name.trim().length > 80) {
      return "Setiap item butuh nama (maks 80 karakter).";
    }
    if (
      typeof item.price !== "number" ||
      !Number.isFinite(item.price) ||
      item.price <= 0 ||
      item.price > MAX_PRICE
    ) {
      return `Harga item "${item.name}" tidak valid.`;
    }
  }
  for (const p of participants) {
    if (!isValidUuid(p?.id)) return "Setiap peserta butuh id UUID yang valid.";
    if (typeof p.name !== "string" || !p.name.trim() || p.name.trim().length > 40) {
      return "Setiap peserta butuh nama (maks 40 karakter).";
    }
  }
  const itemIds = new Set(items.map((i) => i.id));
  const participantIds = new Set(participants.map((p) => p.id));
  for (const a of assignments) {
    if (!itemIds.has(a?.itemId)) return `assignment mengacu ke item yang tidak ada.`;
    if (!participantIds.has(a?.participantId)) {
      return `assignment mengacu ke peserta yang tidak ada.`;
    }
  }

  for (const [modeLabel, mode, valueLabel, value] of [
    ["taxMode", taxMode, "taxValue", taxValue],
    ["serviceMode", serviceMode, "serviceValue", serviceValue],
    ["discountMode", discountMode, "discountAmount", discountAmount],
  ]) {
    if (mode !== "percent" && mode !== "amount") {
      return `${modeLabel} harus "percent" atau "amount".`;
    }
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > MAX_PRICE
    ) {
      return `${valueLabel} harus angka >= 0.`;
    }
    if (mode === "percent" && value > 100) {
      return `${valueLabel} gak boleh lebih dari 100 kalau modenya persen.`;
    }
  }

  return null;
}

export async function PUT(request, { params }) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "ID sesi tidak valid." }, { status: 400 });
  }

  const rate = checkSaveRate(`save:${getClientIp(request)}`);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Terlalu banyak permintaan simpan. Coba sesaat lagi." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body request bukan JSON valid." }, { status: 400 });
  }

  const validationError = validatePayload(body);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  try {
    await saveReceiptState(id, body);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(`[PUT /api/receipts/${id}]`, error);
    return NextResponse.json(
      { error: "Gagal menyimpan sesi. Cek konfigurasi Supabase kamu." },
      { status: 500 }
    );
  }
}
