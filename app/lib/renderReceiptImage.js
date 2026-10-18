// Menggambar baris-baris struk (lihat receiptModel.js) jadi gambar PNG
// bergaya kertas thermal: font mono, tepi bergerigi, garis putus-putus, barcode.

const FONT = `"IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, "Courier New", monospace`;
const INK = "#1C1B1F";
const MUTED = "#6B6870";
const PAPER = "#FFFEFA";
const BG = "#ECEAF6";

const W = 440; // lebar gambar (px logis)
const MARGIN = 20; // jarak kertas ke tepi gambar
const PAD = 22; // padding isi kertas
const TOOTH = 5; // tinggi gerigi
const MAX_PX = 12000; // batas tinggi canvas supaya aman di HP

const STYLES = {
  title: { size: 30, weight: 500, color: INK },
  bold: { size: 14, weight: 500, color: INK },
  muted: { size: 13, weight: 400, color: MUTED },
  head: { size: 17, weight: 500, color: INK, gapTop: 4 },
  item: { size: 14, weight: 400, color: "#3A383F", indent: 12 },
  normal: { size: 15, weight: 400, color: INK },
  total: { size: 21, weight: 500, color: INK, gapTop: 2 },
};

const fontOf = (st) => `${st.weight} ${st.size}px ${FONT}`;
const lineH = (st) => Math.round(st.size * 1.5);

async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`400 14px "IBM Plex Mono"`),
      document.fonts.load(`500 14px "IBM Plex Mono"`),
    ]);
  } catch {
    /* pakai font cadangan */
  }
}

function wrapPx(ctx, text, maxPx) {
  const fits = (s) => ctx.measureText(s).width <= maxPx;
  const lines = [];
  let cur = "";
  for (let w of String(text).trim().split(/\s+/)) {
    if (!fits(w)) {
      if (cur) { lines.push(cur); cur = ""; }
      let chunk = "";
      for (const ch of w) {
        if (fits(chunk + ch)) chunk += ch;
        else { lines.push(chunk); chunk = ch; }
      }
      w = chunk;
    }
    if (!cur) cur = w;
    else if (fits(cur + " " + w)) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

// Pass 1: hitung tinggi tiap baris (termasuk label panjang yang dipecah).
function layout(ctx, rows, innerW) {
  return rows.map((r) => {
    if (r.t === "rule") return { ...r, h: 16 };
    if (r.t === "barcode") return { ...r, h: 66 };
    const st = STYLES[r.style] || STYLES.normal;
    ctx.font = fontOf(st);
    if (r.t === "center") return { ...r, st, h: lineH(st) + (st.gapTop || 0) };
    const indent = st.indent || 0;
    const rightW = ctx.measureText(r.right).width;
    const room = Math.max(80, innerW - indent - rightW - 12);
    const lines = wrapPx(ctx, r.left, room);
    return { ...r, st, indent, lines, h: lines.length * lineH(st) + (st.gapTop || 0) };
  });
}

function paperPath(ctx, x, y, w, h) {
  const n = Math.round(w / 16) * 2; // jumlah segmen genap, ujung kiri-kanan sejajar
  const step = w / n;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i <= n; i++) ctx.lineTo(x + step * i, y + (i % 2 ? TOOTH : 0));
  ctx.lineTo(x + w, y + h);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(x + step * i, y + h - (i % 2 ? TOOTH : 0));
  ctx.closePath();
}

// Barcode dekoratif, deterministik dari nomor struk.
function drawBarcode(ctx, seed, x, y, w, h) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.fillStyle = INK;
  let cx = x;
  while (cx < x + w) {
    const bar = 1 + Math.floor(rand() * 3);
    const gap = 1 + Math.floor(rand() * 3);
    if (cx + bar > x + w) break;
    ctx.fillRect(cx, y, bar, h);
    cx += bar + gap;
  }
  const st = STYLES.muted;
  ctx.font = fontOf(st);
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(seed), x + w / 2, y + h + 12);
}

/**
 * @param rows hasil buildReceiptModel()
 * @returns {Promise<Blob>} PNG
 */
export async function renderReceiptImage(rows) {
  await ensureFonts();

  const paperX = MARGIN;
  const paperW = W - MARGIN * 2;
  const innerW = paperW - PAD * 2;

  const canvas = document.createElement("canvas");
  let ctx = canvas.getContext("2d");
  const ops = layout(ctx, rows, innerW);

  const contentH = ops.reduce((s, o) => s + o.h, 0);
  const paperH = TOOTH * 2 + PAD * 2 + contentH;
  const totalH = paperH + MARGIN * 2;
  const scale = Math.min(2, MAX_PX / totalH);

  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(totalH * scale);
  ctx = canvas.getContext("2d"); // ukuran berubah = state di-reset
  ctx.scale(scale, scale);

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, totalH);

  // Kertas + bayangan
  ctx.save();
  ctx.shadowColor = "rgba(22,20,46,0.18)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = PAPER;
  paperPath(ctx, paperX, MARGIN, paperW, paperH);
  ctx.fill();
  ctx.restore();

  const left = paperX + PAD;
  const right = left + innerW;
  let y = MARGIN + TOOTH + PAD;

  for (const o of ops) {
    if (o.t === "rule") {
      const mid = y + o.h / 2;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      if (o.style === "double") {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(left, mid - 1.5); ctx.lineTo(right, mid - 1.5);
        ctx.moveTo(left, mid + 1.5); ctx.lineTo(right, mid + 1.5);
        ctx.stroke();
      } else {
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(left, mid); ctx.lineTo(right, mid);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (o.t === "barcode") {
      drawBarcode(ctx, o.seed, left + 30, y + 10, innerW - 60, 38);
    } else if (o.t === "center") {
      ctx.font = fontOf(o.st);
      ctx.fillStyle = o.st.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const text = o.style === "title" ? o.text.split("").join(" ") : o.text;
      ctx.fillText(text, paperX + paperW / 2, y + (o.st.gapTop || 0) + lineH(o.st) / 2);
    } else if (o.t === "kv") {
      ctx.font = fontOf(o.st);
      ctx.fillStyle = o.st.color;
      ctx.textBaseline = "middle";
      const lh = lineH(o.st);
      const top = y + (o.st.gapTop || 0);
      ctx.textAlign = "left";
      o.lines.forEach((ln, i) => ctx.fillText(ln, left + o.indent, top + i * lh + lh / 2));
      ctx.textAlign = "right";
      ctx.fillText(o.right, right, top + lh / 2);
    }
    y += o.h;
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar"))), "image/png")
  );
}