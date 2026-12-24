// Model struk: satu sumber data untuk versi gambar (canvas) dan versi teks (WhatsApp).
// Murni JS, tanpa akses DOM, jadi gampang dites.

const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const rp = (n) => `Rp ${num(n)}`;
const pad2 = (n) => String(n).padStart(2, "0");

export function formatStamp(d = new Date()) {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// Nomor struk pendek dari id sesi (uuid) biar kelihatan kayak nomor transaksi.
export function receiptNumber(receiptId) {
  const s = String(receiptId || "").replace(/[^a-z0-9]/gi, "").slice(0, 6).toUpperCase();
  return s || "------";
}

/**
 * Baris-baris struk. Tipe baris:
 *  center  { text, style }          teks di tengah
 *  rule    { style: dash|double }   garis pemisah
 *  kv      { left, right, style }   kiri-kanan (label + nominal)
 *  barcode { seed }                 dekorasi, hanya dipakai di gambar
 */
export function buildReceiptModel({
  breakdown,
  sumLines,
  grandTotal,
  splitMode,
  receiptId,
  payment = null,
  date = new Date(),
}) {
  const no = receiptNumber(receiptId);
  const rows = [
    { t: "center", text: "PORSI", style: "title" },
    { t: "center", text: "Patungan makan bareng", style: "muted" },
    { t: "rule", style: "double" },
    { t: "kv", left: formatStamp(date), right: `No. ${no}`, style: "muted" },
    { t: "kv", left: splitMode === "equal" ? "Dibagi rata" : "Sesuai pesanan", right: `${breakdown.length} orang`, style: "muted" },
    { t: "rule", style: "dash" },
  ];

  breakdown.forEach((b, i) => {
    rows.push({ t: "kv", left: String(b.name).toUpperCase(), right: rp(b.total), style: "head" });
    b.lines.forEach((l) =>
      rows.push({
        t: "kv",
        left: l.label,
        right: l.kind === "disc" ? `-${num(l.amount)}` : num(l.amount),
        style: "item",
      })
    );
    if (i < breakdown.length - 1) rows.push({ t: "rule", style: "dash" });
  });

  rows.push({ t: "rule", style: "double" });
  sumLines.forEach((l) => rows.push({ t: "kv", left: l.label, right: l.value, style: "normal" }));
  rows.push({ t: "kv", left: "TOTAL STRUK", right: rp(grandTotal), style: "total" });
  rows.push({ t: "rule", style: "double" });

  const method = payment?.method?.trim() || "";
  const account = payment?.account?.trim() || "";
  const holder = payment?.holder?.trim() || "";
  if (method || account || holder) {
    rows.push({ t: "center", text: "TRANSFER KE", style: "bold" });
    if (method && account) {
      rows.push({ t: "kv", left: method, right: account, style: "normal" });
    } else if (account) {
      rows.push({ t: "center", text: account, style: "normal" });
    } else if (method) {
      rows.push({ t: "center", text: method, style: "normal" });
    }
    if (holder) {
      rows.push({ t: "center", text: `a.n. ${holder}`, style: "muted" });
    }
    rows.push({ t: "rule", style: "dash" });
  }

  rows.push({ t: "center", text: "*** TERIMA KASIH ***", style: "bold" });
  rows.push({ t: "center", text: "Dihitung pakai Porsi", style: "muted" });
  rows.push({ t: "barcode", seed: no });
  return rows;
}

// ---------- Versi teks (monospace di WhatsApp lewat ```...```) ----------

function wrapChars(text, max) {
  const lines = [];
  let cur = "";
  for (let w of String(text).trim().split(/\s+/)) {
    while (w.length > max) {
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(w.slice(0, max));
      w = w.slice(max);
    }
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= max) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export function receiptToText(rows, width = 32) {
  const out = [];
  for (const r of rows) {
    if (r.t === "rule") {
      out.push((r.style === "double" ? "=" : "-").repeat(width));
    } else if (r.t === "center") {
      const text = r.style === "title" ? r.text.split("").join(" ") : r.text;
      out.push(" ".repeat(Math.max(0, Math.floor((width - text.length) / 2))) + text);
    } else if (r.t === "kv") {
      const left = r.left.replace(/`/g, "'"); // backtick akan merusak blok monospace WA
      const indent = r.style === "item" ? 1 : 0;
      const room = Math.max(6, width - indent - r.right.length - 1);
      const lines = wrapChars(left, room);
      const gap = Math.max(1, width - indent - lines[0].length - r.right.length);
      out.push(" ".repeat(indent) + lines[0] + " ".repeat(gap) + r.right);
      lines.slice(1).forEach((l) => out.push(" ".repeat(indent + 1) + l));
    }
  }
  return out.join("\n");
}

// Bungkus supaya tampil monospace saat ditempel / dikirim ke WhatsApp.
export const asWhatsAppMono = (text) => "```\n" + text + "\n```";