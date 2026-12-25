"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { calculateSplit } from "../lib/calculateSplit";
import { compressToDataUrl } from "../lib/compressImage";
import { buildReceiptModel, receiptToText, asWhatsAppMono } from "../lib/receiptModel";
import { renderReceiptImage } from "../lib/renderReceiptImage";
import {
  loadRecentReceipts,
  upsertRecentReceipt,
  removeRecentReceipt,
} from "../lib/recentReceipts";
import { supabase, isSupabaseConfigured } from "../lib/supabaseClient";
import { useRealtimeReceipt } from "../lib/useRealtimeReceipt";
import "../porsi.css";

// ==========================================
// Helper kecil
// ==========================================

const cx = (...names) =>
  names
    .filter(Boolean)
    .flatMap((n) => String(n).split(" "))
    .map((n) => `pf-${n}`)
    .join(" ");

const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const rp = (n) => `Rp ${num(n)}`;

const PALETTE = [
  "#2a78d6",
  "#eb6834",
  "#1baf7a",
  "#eda100",
  "#e87ba4",
  "#008300",
  "#6250d6",
  "#e34948",
];

function luminance(hex) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function textOn(hex) {
  const L = luminance(hex);
  const white = 1.05 / (L + 0.05);
  const dark = (L + 0.05) / (luminance("#16142E") + 0.05);
  return white >= dark ? "#FFFFFF" : "#16142E";
}

const personColor = (index) => PALETTE[index % PALETTE.length];

function titleCase(s) {
  const t = String(s).trim().replace(/\s+/g, " ");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

function nameCase(s) {
  return String(s)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^|\s)\S/g, (m) => m.toUpperCase());
}

function resolveAmount(mode, value, subtotal) {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  return mode === "amount" ? safe : subtotal * (safe / 100);
}

const pctText = (v) => String(v).replace(".", ",");

function focusId(id) {
  setTimeout(() => {
    try {
      document.getElementById(id)?.focus();
    } catch {
      // abaikan
    }
  }, 30);
}

function initials(name) {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function formatRelativeTime(ts) {
  if (!ts) return "";
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Baru saja";
  if (min < 60) return `${min} mnt lalu`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} jam lalu`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} hari lalu`;
  const d = new Date(ts);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
}

function initialAssignmentsMap(initialState) {
  const map = {};
  (initialState?.items ?? []).forEach((item) => {
    map[item.id] = new Set();
  });
  (initialState?.assignments ?? []).forEach(({ itemId, participantId }) => {
    if (!map[itemId]) map[itemId] = new Set();
    map[itemId].add(participantId);
  });
  return map;
}

const STEPS = [
  { n: 1, key: "items", label: "Struk" },
  { n: 2, key: "assign", label: "Peserta" },
  { n: 3, key: "summary", label: "Hasil" },
];

const MAX_IMAGE_MB = 25;
const SCAN_LABELS = [
  "Mendeteksi baris item",
  "Membaca nama dan harga",
  "Merapikan daftar item",
];

const PAYMENT_STORAGE_KEY = "porsi.paymentInfo.v1";
const RECENT_PEOPLE_KEY = "porsi.recentPeople.v1";
const PAYMENT_PRESETS = [
  "BCA",
  "Mandiri",
  "BRI",
  "BNI",
  "SeaBank",
  "GoPay",
  "OVO",
  "DANA",
  "ShopeePay",
];

// ==========================================
// Ikon
// ==========================================

function makeIcon(paths, defaultWidth = 2) {
  function Icon({ strokeWidth = defaultWidth, className = "", style }) {
    return (
      <svg
        className={cx("ic", className)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        style={style}
      >
        {paths}
      </svg>
    );
  }
  return Icon;
}

const IcCheck = makeIcon(<path d="m5 12.5 4.5 4.5L19 7.5" />);
const IcLink = makeIcon(
  <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
);
const IcCamera = makeIcon(
  <>
    <path d="M4 8a2 2 0 0 1 2-2h1.5l1.2-1.8A1 1 0 0 1 9.5 4h5a1 1 0 0 1 .8.2L16.5 6H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z" />
    <circle cx="12" cy="12.5" r="3.5" />
  </>
);
const IcAlert = makeIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5v.01" />
  </>
);
const IcInfo = makeIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.5v.01" />
  </>
);
const IcClose = makeIcon(<path d="M6 6l12 12M18 6 6 18" />, 2.2);
const IcPencil = makeIcon(<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4" />);
const IcTrash = makeIcon(
  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
);
const IcChev = makeIcon(<path d="m6 9 6 6 6-6" />, 2.2);
const IcReceipt = makeIcon(
  <>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
    <path d="M9 8h6M9 12h6" />
  </>,
  1.8
);
const IcUsers = makeIcon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2.1.7 3.5 2.6 3.5 5.6" />
  </>
);
const IcImage = makeIcon(
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" />
  </>
);
const IcSend = makeIcon(<path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" />);
const IcCopy = makeIcon(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </>
);
const IcBack = makeIcon(<path d="m15 6-6 6 6 6" />, 2.2);
const IcArrow = makeIcon(<path d="M5 12h14M13 6l6 6-6 6" />, 2.2);
const IcReset = makeIcon(
  <>
    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
  </>,
  2.2
);
const IcHistory = makeIcon(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v4.5l3 2" />
  </>,
  1.9
);
const IcPlus = makeIcon(<path d="M12 5v14M5 12h14" />, 2.3);
const IcUser = makeIcon(
  <>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5" />
  </>,
  1.9
);
const IcDownload = makeIcon(
  <>
    <path d="M12 3v12m0 0-4-4m4 4 4-4" />
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </>,
  2
);
const IcLogout = makeIcon(
  <>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="M16 17l5-5-5-5M21 12H9" />
  </>,
  2
);

function Logo() {
  return (
    <>
      <img
        src="/logo.png"
        alt=""
        width={30}
        height={30}
        className={cx("logo-ic")}
        aria-hidden="true"
      />
      <span className={cx("wm")} aria-hidden="true">
        <span>P</span>
        <svg className={cx("wm-o")} viewBox="0 0 20 20">
          <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="3" />
          <circle className={cx("lgf")} cx="10" cy="10" r="3.2" />
        </svg>
        <span>R</span>
        <span>S</span>
        <span>I</span>
      </span>
    </>
  );
}

// ==========================================
// Kolom isian pajak / service / diskon
// ==========================================

function formatFee(mode, value) {
  if (!(value > 0)) return "";
  return mode === "amount" ? num(value) : pctText(value);
}

function parseFee(mode, text) {
  if (mode === "amount") return parseInt(text.replace(/\D/g, "") || "0", 10);
  const v = parseFloat(text.replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function FeeInput({ id, mode, value, label, onChange }) {
  const [text, setText] = useState(() => formatFee(mode, value));

  useEffect(() => {
    setText((prev) => (parseFee(mode, prev) === value ? prev : formatFee(mode, value)));
  }, [mode, value]);

  function handleChange(e) {
    const raw = e.target.value;
    let next;
    if (mode === "amount") {
      const digits = raw.replace(/\D/g, "").slice(0, 9);
      next = digits ? num(parseInt(digits, 10)) : "";
    } else {
      next = raw.replace(/[^0-9.,]/g, "").slice(0, 5);
      if (parseFee("percent", next) > 100) next = "100";
    }
    setText(next);
    onChange(parseFee(mode, next));
  }

  return (
    <div className={cx("field")}>
      {mode === "amount" && <span className={cx("aff")}>Rp</span>}
      <input
        id={id}
        type="text"
        inputMode={mode === "amount" ? "numeric" : "decimal"}
        autoComplete="off"
        placeholder="0"
        aria-label={label}
        value={text}
        onChange={handleChange}
      />
      {mode === "percent" && <span className={cx("aff")}>%</span>}
    </div>
  );
}

function FeeRow({ def, onMode, onValue }) {
  const isPct = def.mode === "percent";
  return (
    <div className={cx("fee")}>
      <div className={cx("fee-h")}>
        <span className={cx("fee-l")}>
          <b>{def.label}</b>
          <small>{def.hint}</small>
        </span>
        <span className={cx("seg")} role="group" aria-label={`Satuan ${def.label}`}>
          <button
            type="button"
            className={cx(isPct && "on")}
            aria-pressed={isPct}
            onClick={() => onMode("percent")}
          >
            %
          </button>
          <button
            type="button"
            className={cx(!isPct && "on")}
            aria-pressed={!isPct}
            onClick={() => onMode("amount")}
          >
            Rp
          </button>
        </span>
      </div>
      <div className={cx("fee-row")}>
        <FeeInput
          id={`fee-${def.key}`}
          mode={def.mode}
          value={def.value}
          label={`${def.label} ${isPct ? "dalam persen" : "dalam rupiah"}`}
          onChange={onValue}
        />
        <span className={cx("fee-amt")}>
          {def.amount > 0 ? `${def.isDiscount ? "-" : ""}${rp(def.amount)}` : "Rp 0"}
        </span>
      </div>
      {def.presets.length > 0 && (
        <div className={cx("presets")}>
          {def.presets.map((p) => {
            const on = isPct && def.value === p.value;
            return (
              <button
                key={p.label}
                type="button"
                className={cx("pre", on && "on")}
                aria-pressed={on}
                onClick={() => {
                  onMode("percent");
                  onValue(p.value);
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==========================================
// Komponen utama
// ==========================================

export default function PatunginApp({
  receiptId: initialReceiptId,
  initialState,
  initialUser = null,
  onOpenAuth,
  onSignedOut,
}) {
  const [authUser, setAuthUser] = useState(initialUser);
  const [accountOpen, setAccountOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [activeReceiptId, setActiveReceiptId] = useState(initialReceiptId || null);
  const [screen, setScreen] = useState("items");

  const [items, setItems] = useState(initialState?.items ?? []);
  const [participants, setParticipants] = useState(initialState?.participants ?? []);
  const [assignments, setAssignments] = useState(() => initialAssignmentsMap(initialState));
  const [splitMode, setSplitMode] = useState(initialState?.splitMode ?? "itemized");

  const [taxMode, setTaxMode] = useState(initialState?.taxMode ?? "percent");
  const [taxValue, setTaxValue] = useState(
    initialState?.taxValue ?? initialState?.taxPercent ?? 0
  );
  const [serviceMode, setServiceMode] = useState(initialState?.serviceMode ?? "percent");
  const [serviceValue, setServiceValue] = useState(
    initialState?.serviceValue ?? initialState?.servicePercent ?? 0
  );
  const [discountMode, setDiscountMode] = useState(initialState?.discountMode ?? "amount");
  const [discountAmount, setDiscountAmount] = useState(initialState?.discountAmount ?? 0);

  // Form item
  const [itemName, setItemName] = useState("");
  const [itemPrice, setItemPrice] = useState("");
  const [itemQty, setItemQty] = useState(1);
  const [itemError, setItemError] = useState("");
  const [editId, setEditId] = useState(null);

  // Form peserta & saran cepat
  const [personName, setPersonName] = useState("");
  const [personError, setPersonError] = useState("");
  const [recentPeople, setRecentPeople] = useState([]);

  // Status lunas per peserta (disimpan lokal per tagihan)
  const [paidIds, setPaidIds] = useState(() => new Set());
  const [liveNotice, setLiveNotice] = useState("");

  // UI & bottom sheets
  const [feesOpen, setFeesOpen] = useState(false);
  const [openRows, setOpenRows] = useState({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState("");
  const [receiptSheetOpen, setReceiptSheetOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [recentList, setRecentList] = useState([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [scanBanner, setScanBanner] = useState(false);
  const [scannedIds, setScannedIds] = useState(() => new Set());
  const [toast, setToast] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [copyingLink, setCopyingLink] = useState(false);

  // Info transfer (disimpan di perangkat agar cukup isi sekali)
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payment, setPayment] = useState({ method: "", account: "", holder: "" });

  // Scan struk
  const [scan, setScan] = useState(null); // null | "choose" | "busy"
  const [scanStep, setScanStep] = useState(0);
  const [scanError, setScanError] = useState("");
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const contentRef = useRef(null);

  const timers = useRef({});
  const undoRef = useRef(null);
  useEffect(() => {
    const t = timers.current;
    return () => Object.values(t).forEach((id) => clearTimeout(id));
  }, []);

  // Load recent receipts & saved payment info from localStorage on mount
  useEffect(() => {
    setRecentList(loadRecentReceipts());
    if (!initialUser && isSupabaseConfigured) {
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data?.session?.user) setAuthUser(data.session.user);
        })
        .catch(() => {});
    }
    try {
      const rawPeople = window.localStorage.getItem(RECENT_PEOPLE_KEY);
      if (rawPeople) {
        const parsed = JSON.parse(rawPeople);
        if (Array.isArray(parsed)) setRecentPeople(parsed.filter((x) => typeof x === "string"));
      }
    } catch {
      // abaikan
    }
    try {
      const raw = window.localStorage.getItem(PAYMENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          setPayment({
            method: String(parsed.method || ""),
            account: String(parsed.account || ""),
            holder: String(parsed.holder || ""),
          });
        }
      }
    } catch {
      // abaikan
    }
  }, []);

  const updatePayment = useCallback((patch) => {
    setPayment((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(PAYMENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // abaikan
      }
      return next;
    });
  }, []);

  // Muat status lunas untuk tagihan aktif
  useEffect(() => {
    if (typeof window === "undefined" || !activeReceiptId) return;
    try {
      const raw = window.localStorage.getItem(`porsi.paid.${activeReceiptId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setPaidIds(new Set(parsed));
      }
    } catch {
      // abaikan
    }
  }, [activeReceiptId]);

  const togglePaid = useCallback((participantId) => {
    setPaidIds((prev) => {
      const next = new Set(prev);
      const nextPaid = !next.has(participantId);
      if (nextPaid) next.add(participantId);
      else next.delete(participantId);
      broadcastRef.current?.("toggle_paid", { participantId, paid: nextPaid });
      if (typeof window !== "undefined" && activeReceiptIdRef.current) {
        try {
          window.localStorage.setItem(
            `porsi.paid.${activeReceiptIdRef.current}`,
            JSON.stringify([...next])
          );
        } catch {
          // abaikan
        }
      }
      return next;
    });
  }, []);

  const rememberPerson = useCallback((name) => {
    setRecentPeople((prev) => {
      const next = [name, ...prev.filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(
        0,
        12
      );
      try {
        window.localStorage.setItem(RECENT_PEOPLE_KEY, JSON.stringify(next));
      } catch {
        // abaikan
      }
      return next;
    });
  }, []);

  const forgetPerson = useCallback((name) => {
    setRecentPeople((prev) => {
      const next = prev.filter((n) => n.toLowerCase() !== name.toLowerCase());
      try {
        window.localStorage.setItem(RECENT_PEOPLE_KEY, JSON.stringify(next));
      } catch {
        // abaikan
      }
      return next;
    });
  }, []);

  const clearRecentPeople = useCallback(() => {
    setRecentPeople([]);
    try {
      window.localStorage.removeItem(RECENT_PEOPLE_KEY);
    } catch {
      // abaikan
    }
  }, []);

  const userDisplayName =
    authUser?.user_metadata?.full_name ||
    authUser?.user_metadata?.name ||
    authUser?.email?.split("@")[0] ||
    "";

  // ---------- Realtime Collaboration (Canva-style Broadcast + Presence) ----------
  const broadcastRef = useRef(null);

  const flashLiveNotice = useCallback((text) => {
    clearTimeout(timers.current.live);
    setLiveNotice(text);
    timers.current.live = setTimeout(() => setLiveNotice(""), 2400);
  }, []);

  const handleRemoteOp = useCallback(
    ({ type, data, senderName }) => {
      const who = senderName || "Teman";
      skipNextSaveRef.current = true;

      switch (type) {
        case "toggle_assignment": {
          const { itemId, participantId, checked } = data || {};
          if (!itemId || !participantId) return;
          setAssignments((prev) => {
            const set = new Set(prev[itemId] || []);
            if (checked) set.add(participantId);
            else set.delete(participantId);
            return { ...prev, [itemId]: set };
          });
          flashLiveNotice(`${who} menandai pesanan`);
          break;
        }
        case "set_item_assignees": {
          const { itemId, participantIds } = data || {};
          if (!itemId || !Array.isArray(participantIds)) return;
          setAssignments((prev) => ({ ...prev, [itemId]: new Set(participantIds) }));
          flashLiveNotice(`${who} memperbarui pesanan`);
          break;
        }
        case "assign_rest": {
          const { itemIds, participantIds } = data || {};
          if (!Array.isArray(itemIds) || !Array.isArray(participantIds)) return;
          setAssignments((prev) => {
            const next = { ...prev };
            itemIds.forEach((id) => {
              next[id] = new Set(participantIds);
            });
            return next;
          });
          flashLiveNotice(`${who} menandai item sisa`);
          break;
        }
        case "add_item": {
          const { item, assignees } = data || {};
          if (!item?.id) return;
          setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item]));
          setAssignments((prev) => ({
            ...prev,
            [item.id]: new Set(Array.isArray(assignees) ? assignees : []),
          }));
          flashLiveNotice(`${who} menambah ${item.name}`);
          break;
        }
        case "add_items_batch": {
          const batch = data?.items;
          if (!Array.isArray(batch) || !batch.length) return;
          setItems((prev) => {
            const ids = new Set(prev.map((i) => i.id));
            return [...prev, ...batch.filter((i) => i?.id && !ids.has(i.id))];
          });
          setAssignments((prev) => {
            const next = { ...prev };
            batch.forEach((i) => {
              if (i?.id && !next[i.id]) next[i.id] = new Set();
            });
            return next;
          });
          flashLiveNotice(`${who} memindai ${batch.length} item`);
          break;
        }
        case "update_item": {
          const { item } = data || {};
          if (!item?.id) return;
          setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, ...item } : it)));
          flashLiveNotice(`${who} mengubah ${item.name}`);
          break;
        }
        case "remove_item": {
          const { itemId } = data || {};
          if (!itemId) return;
          setItems((prev) => prev.filter((it) => it.id !== itemId));
          setAssignments((prev) => {
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
          flashLiveNotice(`${who} menghapus 1 item`);
          break;
        }
        case "add_participant": {
          const { participant } = data || {};
          if (!participant?.id) return;
          setParticipants((prev) =>
            prev.some((p) => p.id === participant.id) ? prev : [...prev, participant]
          );
          flashLiveNotice(`${who} menambah ${participant.name}`);
          break;
        }
        case "remove_participant": {
          const { participantId } = data || {};
          if (!participantId) return;
          setParticipants((prev) => prev.filter((p) => p.id !== participantId));
          setAssignments((prev) => {
            const next = {};
            for (const [itemId, set] of Object.entries(prev)) {
              const s = new Set(set);
              s.delete(participantId);
              next[itemId] = s;
            }
            return next;
          });
          flashLiveNotice(`${who} mengeluarkan peserta`);
          break;
        }
        case "set_fee": {
          const { key, mode, value } = data || {};
          if (key === "tax") {
            if (mode) setTaxMode(mode);
            if (typeof value === "number") setTaxValue(value);
          } else if (key === "svc") {
            if (mode) setServiceMode(mode);
            if (typeof value === "number") setServiceValue(value);
          } else if (key === "disc") {
            if (mode) setDiscountMode(mode);
            if (typeof value === "number") setDiscountAmount(value);
          }
          flashLiveNotice(`${who} mengubah biaya tambahan`);
          break;
        }
        case "set_split_mode": {
          if (data?.splitMode === "itemized" || data?.splitMode === "equal") {
            setSplitMode(data.splitMode);
            flashLiveNotice(`${who} mengubah cara bagi`);
          }
          break;
        }
        case "toggle_paid": {
          const { participantId, paid } = data || {};
          if (!participantId) return;
          setPaidIds((prev) => {
            const next = new Set(prev);
            if (paid) next.add(participantId);
            else next.delete(participantId);
            return next;
          });
          flashLiveNotice(`${who} memperbarui status bayar`);
          break;
        }
        default:
          break;
      }
    },
    [flashLiveNotice]
  );

  const { peers, broadcast } = useRealtimeReceipt({
    receiptId: activeReceiptId,
    displayName: userDisplayName || "Teman",
    onRemoteOp: handleRemoteOp,
  });
  broadcastRef.current = broadcast;

  const showToast = useCallback((msg, actionLabel, undo) => {
    clearTimeout(timers.current.toast);
    undoRef.current = undo || null;
    setToast({ msg, action: actionLabel || "" });
    timers.current.toast = setTimeout(() => setToast(null), 4800);
  }, []);

  // Helper: ambil header Authorization Bearer dari sesi Supabase aktif
  const getAuthHeaders = useCallback(async (extra = {}) => {
    const headers = { ...extra };
    if (isSupabaseConfigured) {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        // abaikan
      }
    }
    return headers;
  }, []);

  // ---------- Lazy session creation ----------
  const activeReceiptIdRef = useRef(activeReceiptId);
  activeReceiptIdRef.current = activeReceiptId;
  const creatingPromiseRef = useRef(null);

  const ensureReceiptId = useCallback(async () => {
    if (activeReceiptIdRef.current) return activeReceiptIdRef.current;
    if (creatingPromiseRef.current) return creatingPromiseRef.current;

    creatingPromiseRef.current = (async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/receipts", { method: "POST", headers });
      const body = await res.json();
      if (!res.ok || !body?.id) {
        throw new Error(body?.error || "Gagal membuat sesi baru.");
      }
      const newId = body.id;
      activeReceiptIdRef.current = newId;
      setActiveReceiptId(newId);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/r/${newId}`);
      }
      return newId;
    })();

    try {
      return await creatingPromiseRef.current;
    } finally {
      creatingPromiseRef.current = null;
    }
  }, [getAuthHeaders]);

  // ---------- Perhitungan ----------
  const { results, grandTotal } = useMemo(
    () =>
      calculateSplit({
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
      }),
    [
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
    ]
  );

  // ---------- Auto-save to Supabase (debounced, lazy-create on first edit) ----------
  const [saveStatus, setSaveStatus] = useState(initialReceiptId ? "saved" : "idle");
  const isFirstRender = useRef(true);
  const skipNextSaveRef = useRef(false);
  const abortControllerRef = useRef(null);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const hasAnyContent =
      items.length > 0 ||
      participants.length > 0 ||
      taxValue > 0 ||
      serviceValue > 0 ||
      discountAmount > 0;

    if (!activeReceiptIdRef.current && !hasAnyContent) {
      return;
    }

    setSaveStatus("saving");

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    const timeout = setTimeout(async () => {
      const payload = {
        items: items.map(({ id, name, price }) => ({ id, name, price })),
        participants: participants.map(({ id, name }) => ({ id, name })),
        assignments: Object.entries(assignments).flatMap(([itemId, set]) =>
          [...set].map((participantId) => ({ itemId, participantId }))
        ),
        taxMode,
        taxValue,
        serviceMode,
        serviceValue,
        discountMode,
        discountAmount,
        splitMode,
      };

      try {
        const id = await ensureReceiptId();
        const res = await fetch(`/api/receipts/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: abortControllerRef.current.signal,
        });
        if (!res.ok) throw new Error("save failed");
        setSaveStatus("saved");
        setRecentList(
          upsertRecentReceipt({
            id,
            itemCount: items.length,
            participantCount: participants.length,
            grandTotal,
            preview: items
              .slice(0, 2)
              .map((i) => i.name)
              .join(", "),
          })
        );
      } catch (err) {
        if (err.name !== "AbortError") {
          setSaveStatus("error");
          console.error("Gagal menyimpan data:", err);
        }
      }
    }, 650);

    return () => clearTimeout(timeout);
  }, [
    items,
    participants,
    assignments,
    taxMode,
    taxValue,
    serviceMode,
    serviceValue,
    discountMode,
    discountAmount,
    splitMode,
    grandTotal,
    ensureReceiptId,
  ]);

  // Also record initial loaded /r/[id] into recent list
  useEffect(() => {
    if (!initialReceiptId) return;
    setRecentList(
      upsertRecentReceipt({
        id: initialReceiptId,
        itemCount: initialState?.items?.length ?? 0,
        participantCount: initialState?.participants?.length ?? 0,
        grandTotal,
        preview: (initialState?.items ?? [])
          .slice(0, 2)
          .map((i) => i.name)
          .join(", "),
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReceiptId]);

  const subtotal = useMemo(() => items.reduce((sum, i) => sum + i.price, 0), [items]);

  const fee = useMemo(() => {
    const rawTax = resolveAmount(taxMode, taxValue, subtotal);
    const rawSvc = resolveAmount(serviceMode, serviceValue, subtotal);
    const rawDisc = Math.min(
      resolveAmount(discountMode, discountAmount, subtotal),
      subtotal + rawTax + rawSvc
    );
    let tax = Math.round(rawTax);
    let svc = Math.round(rawSvc);
    let disc = Math.round(rawDisc);
    const adj = grandTotal - (Math.round(subtotal) + tax + svc - disc);
    if (adj) {
      if (tax > 0) tax += adj;
      else if (svc > 0) svc += adj;
      else if (disc > 0) disc -= adj;
    }
    return { rawTax, rawSvc, rawDisc, tax, svc, disc };
  }, [
    taxMode,
    taxValue,
    serviceMode,
    serviceValue,
    discountMode,
    discountAmount,
    subtotal,
    grandTotal,
  ]);

  const subtotalR = Math.round(subtotal);

  const sumLines = useMemo(() => {
    const lines = [{ label: "Subtotal", value: rp(subtotalR), cls: "" }];
    if (fee.tax > 0)
      lines.push({
        label: `Pajak${taxMode === "percent" ? ` ${pctText(taxValue)}%` : ""}`,
        value: rp(fee.tax),
        cls: "",
      });
    if (fee.svc > 0)
      lines.push({
        label: `Service${serviceMode === "percent" ? ` ${pctText(serviceValue)}%` : ""}`,
        value: rp(fee.svc),
        cls: "",
      });
    if (fee.disc > 0)
      lines.push({
        label: `Diskon${discountMode === "percent" ? ` ${pctText(discountAmount)}%` : ""}`,
        value: `-${rp(fee.disc)}`,
        cls: "minus",
      });
    return lines;
  }, [
    subtotalR,
    fee,
    taxMode,
    taxValue,
    serviceMode,
    serviceValue,
    discountMode,
    discountAmount,
  ]);

  const unassigned = items.filter(
    (it) => !assignments[it.id] || assignments[it.id].size === 0
  );
  const nUn = unassigned.length;
  const ready2 = participants.length >= 2 && (splitMode === "equal" || nUn === 0);
  const hasItems = items.length > 0;

  // Rincian per orang (layar hasil)
  const breakdown = useMemo(
    () =>
      results.map((r, idx) => {
        const lines = [];
        let itemCount = 0;
        if (splitMode === "equal") {
          lines.push({
            kind: "item",
            label: "Bagian rata dari subtotal",
            amount: Math.round(r.raw),
          });
        } else {
          items.forEach((it) => {
            const ids = [...(assignments[it.id] || [])];
            if (!ids.includes(r.id)) return;
            itemCount += 1;
            lines.push({
              kind: "item",
              label: it.name + (ids.length > 1 ? ` (dibagi ${ids.length})` : ""),
              amount: Math.round(it.price / ids.length),
            });
          });
        }
        const prop = subtotal > 0 ? r.raw / subtotal : 0;
        const tax = Math.round(prop * fee.rawTax);
        const svc = Math.round(prop * fee.rawSvc);
        const disc = Math.round(prop * fee.rawDisc);
        if (tax > 0) lines.push({ kind: "tax", label: "Pajak", amount: tax });
        if (svc > 0) lines.push({ kind: "svc", label: "Service", amount: svc });
        if (disc > 0) lines.push({ kind: "disc", label: "Diskon", amount: disc });

        const signed = (l) => (l.kind === "disc" ? -l.amount : l.amount);
        const diff = r.rounded - lines.reduce((s, l) => s + signed(l), 0);
        if (diff !== 0 && lines.length) {
          const target =
            [...lines]
              .filter((l) => l.kind === "item")
              .sort((a, b) => b.amount - a.amount)[0] || lines[0];
          target.amount += target.kind === "disc" ? -diff : diff;
        }

        const color = personColor(idx);
        return {
          id: r.id,
          name: r.name,
          color,
          textColor: textOn(color),
          total: r.rounded,
          sub: splitMode === "equal" ? "Bagi rata" : `${itemCount} item`,
          lines,
        };
      }),
    [results, items, assignments, splitMode, subtotal, fee]
  );

  const donutBg = useMemo(() => {
    if (!breakdown.length || grandTotal <= 0) return "#DCD9EE";
    let acc = 0;
    const stops = [];
    breakdown.forEach((b) => {
      const end = acc + (b.total / grandTotal) * 100;
      const gap = Math.max(acc, end - 0.7);
      stops.push(`${b.color} ${acc.toFixed(2)}% ${gap.toFixed(2)}%`);
      stops.push(`#FFFFFF ${gap.toFixed(2)}% ${end.toFixed(2)}%`);
      acc = end;
    });
    return `conic-gradient(${stops.join(", ")})`;
  }, [breakdown, grandTotal]);

  const activePayment = useMemo(() => {
    const method = payment.method.trim();
    const account = payment.account.trim();
    const holder = payment.holder.trim();
    return method || account || holder ? { method, account, holder } : null;
  }, [payment]);

  const paymentSummary = useMemo(() => {
    if (!activePayment) return "Opsional · ikut tercetak di struk & WA";
    return [
      activePayment.method,
      activePayment.account,
      activePayment.holder ? `a.n. ${activePayment.holder}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }, [activePayment]);

  const summaryText = useMemo(
    () =>
      receiptToText(
        buildReceiptModel({
          breakdown,
          sumLines,
          grandTotal,
          splitMode,
          receiptId: activeReceiptId,
          payment: activePayment,
        })
      ),
    [breakdown, sumLines, grandTotal, splitMode, activeReceiptId, activePayment]
  );
  const waText = useMemo(() => asWhatsAppMono(summaryText), [summaryText]);

  // Render pratinjau gambar struk thermal saat dibuka di langkah Hasil
  useEffect(() => {
    if (!previewOpen || screen !== "summary") return;
    let active = true;
    let url = "";
    const rows = buildReceiptModel({
      breakdown,
      sumLines,
      grandTotal,
      splitMode,
      receiptId: activeReceiptId,
      payment: activePayment,
    });
    renderReceiptImage(rows)
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setReceiptPreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [previewOpen, screen, breakdown, sumLines, grandTotal, splitMode, activeReceiptId, activePayment]);

  // ---------- Navigasi ----------
  function goStep(n) {
    if (n === 2 && !hasItems) return;
    if (n === 3 && !(hasItems && ready2)) return;
    setScreen(STEPS[n - 1].key);
    setConfirmReset(false);
  }

  const stepIndex = STEPS.find((s) => s.key === screen).n;

  const firstScreen = useRef(true);
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: "instant" });
    }
    window.scrollTo(0, 0);
    document.getElementById("step-title")?.focus({ preventScroll: true });
  }, [screen]);

  // ---------- Item ----------
  function submitItem(e) {
    e.preventDefault();
    const baseName = titleCase(itemName);
    const unitPrice = parseInt(itemPrice || "0", 10);
    const qty = Math.max(1, Math.min(99, itemQty || 1));
    if (!baseName) {
      setItemError("Isi nama item dulu.");
      focusId("f-name");
      return;
    }
    if (!unitPrice) {
      setItemError("Isi harga, minimal Rp 1.");
      focusId("f-price");
      return;
    }
    const name = !editId && qty > 1 ? `${qty}x ${baseName}` : baseName;
    const price = !editId ? unitPrice * qty : unitPrice;

    if (editId) {
      const updated = { id: editId, name, price };
      setItems((prev) =>
        prev.map((it) => (it.id === editId ? { ...it, name, price } : it))
      );
      setScannedIds((prev) => {
        const next = new Set(prev);
        next.delete(editId);
        return next;
      });
      broadcast("update_item", { item: updated });
    } else {
      const id = crypto.randomUUID();
      const created = { id, name, price };
      setItems((prev) => [...prev, created]);
      setAssignments((prev) => ({ ...prev, [id]: new Set() }));
      broadcast("add_item", { item: created, assignees: [] });
    }
    setItemName("");
    setItemPrice("");
    setItemQty(1);
    setItemError("");
    setEditId(null);
    focusId("f-name");
  }

  function editItem(id) {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    setEditId(id);
    setItemName(it.name);
    setItemPrice(String(Math.round(it.price)));
    setItemQty(1);
    setItemError("");
    setTimeout(() => {
      const el = document.getElementById("f-name");
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.focus({ preventScroll: true });
      }
    }, 30);
  }

  function cancelEdit() {
    setEditId(null);
    setItemName("");
    setItemPrice("");
    setItemQty(1);
    setItemError("");
  }

  function removeItem(id) {
    const idx = items.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const removed = items[idx];
    const removedAssign = assignments[id];
    setItems((prev) => prev.filter((x) => x.id !== id));
    setAssignments((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (editId === id) cancelEdit();
    broadcast("remove_item", { itemId: id });
    showToast(`"${removed.name}" dihapus.`, "Urungkan", () => {
      setItems((prev) => {
        const list = prev.slice();
        list.splice(Math.min(idx, list.length), 0, removed);
        return list;
      });
      setAssignments((prev) => ({ ...prev, [id]: removedAssign || new Set() }));
      broadcast("add_item", { item: removed, assignees: [...(removedAssign || [])] });
    });
  }

  // ---------- Pajak, service, diskon ----------
  const feeSetters = {
    tax: { mode: taxMode, setMode: setTaxMode, value: taxValue, setValue: setTaxValue },
    svc: {
      mode: serviceMode,
      setMode: setServiceMode,
      value: serviceValue,
      setValue: setServiceValue,
    },
    disc: {
      mode: discountMode,
      setMode: setDiscountMode,
      value: discountAmount,
      setValue: setDiscountAmount,
    },
  };

  function changeFeeMode(key, mode) {
    const f = feeSetters[key];
    if (f.mode === mode) return;
    f.setMode(mode);
    f.setValue(0);
    broadcast("set_fee", { key, mode, value: 0 });
  }

  function changeFeeValue(key, value) {
    const f = feeSetters[key];
    f.setValue(value);
    broadcast("set_fee", { key, mode: f.mode, value });
  }

  function changeSplitMode(nextMode) {
    setSplitMode(nextMode);
    broadcast("set_split_mode", { splitMode: nextMode });
  }

  const feeDefs = [
    {
      key: "tax",
      label: "Pajak",
      hint: "PB1 atau PPN, dihitung dari subtotal",
      mode: taxMode,
      value: taxValue,
      amount: fee.tax,
      presets: [
        { label: "10%", value: 10 },
        { label: "11%", value: 11 },
      ],
    },
    {
      key: "svc",
      label: "Service charge",
      hint: "Dihitung dari subtotal",
      mode: serviceMode,
      value: serviceValue,
      amount: fee.svc,
      presets: [
        { label: "5%", value: 5 },
        { label: "7,5%", value: 7.5 },
      ],
    },
    {
      key: "disc",
      label: "Diskon",
      hint: "Dipotong dari total setelah pajak dan service",
      mode: discountMode,
      value: discountAmount,
      amount: fee.disc,
      isDiscount: true,
      presets: [],
    },
  ];

  const feeParts = [];
  if (fee.tax > 0)
    feeParts.push(`Pajak ${taxMode === "percent" ? `${pctText(taxValue)}%` : rp(fee.tax)}`);
  if (fee.svc > 0)
    feeParts.push(
      `Service ${serviceMode === "percent" ? `${pctText(serviceValue)}%` : rp(fee.svc)}`
    );
  if (fee.disc > 0)
    feeParts.push(
      `Diskon ${discountMode === "percent" ? `${pctText(discountAmount)}%` : rp(fee.disc)}`
    );
  const feesSummary = feeParts.length
    ? feeParts.join(" · ")
    : "Belum diisi. Ketuk untuk tambah.";

  // ---------- Peserta & penandaan ----------
  function addPersonByName(rawName) {
    const name = nameCase(rawName);
    if (!name) {
      setPersonError("Isi nama peserta dulu.");
      focusId("p-name");
      return false;
    }
    if (participants.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      setPersonError(`Nama "${name}" sudah ada. Tambahkan inisial, misal "${name} B".`);
      focusId("p-name");
      return false;
    }
    const created = { id: crypto.randomUUID(), name };
    setParticipants((prev) => [...prev, created]);
    rememberPerson(name);
    setPersonError("");
    broadcast("add_participant", { participant: created });
    return true;
  }

  function submitPerson(e) {
    e.preventDefault();
    if (addPersonByName(personName)) {
      setPersonName("");
      focusId("p-name");
    }
  }

  function removeParticipant(id) {
    const idx = participants.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const person = participants[idx];
    const prevAssignments = assignments;
    setParticipants((prev) => prev.filter((p) => p.id !== id));
    setAssignments((prev) => {
      const next = {};
      for (const [itemId, set] of Object.entries(prev)) {
        const newSet = new Set(set);
        newSet.delete(id);
        next[itemId] = newSet;
      }
      return next;
    });
    broadcast("remove_participant", { participantId: id });
    showToast(`${person.name} dikeluarkan.`, "Urungkan", () => {
      setParticipants((prev) => {
        const list = prev.slice();
        list.splice(Math.min(idx, list.length), 0, person);
        return list;
      });
      setAssignments((prev) => {
        const next = { ...prev };
        Object.entries(prevAssignments).forEach(([itemId, set]) => {
          if (set.has(id) && next[itemId]) next[itemId] = new Set([...next[itemId], id]);
        });
        return next;
      });
      broadcast("add_participant", { participant: person });
    });
  }

  function toggleAssignment(itemId, participantId) {
    const curSet = assignments[itemId] || new Set();
    const nextChecked = !curSet.has(participantId);
    setAssignments((prev) => {
      const set = new Set(prev[itemId] || []);
      if (nextChecked) set.add(participantId);
      else set.delete(participantId);
      return { ...prev, [itemId]: set };
    });
    broadcast("toggle_assignment", { itemId, participantId, checked: nextChecked });
  }

  function toggleAll(itemId) {
    const cur = assignments[itemId] || new Set();
    const all = participants.length > 0 && participants.every((p) => cur.has(p.id));
    const nextIds = all ? [] : participants.map((p) => p.id);
    setAssignments((prev) => ({ ...prev, [itemId]: new Set(nextIds) }));
    broadcast("set_item_assignees", { itemId, participantIds: nextIds });
  }

  function assignRest() {
    const everyone = participants.map((p) => p.id);
    const targetIds = unassigned.map((it) => it.id);
    const count = targetIds.length;
    setAssignments((prev) => {
      const next = { ...prev };
      targetIds.forEach((id) => {
        next[id] = new Set(everyone);
      });
      return next;
    });
    broadcast("assign_rest", { itemIds: targetIds, participantIds: everyone });
    showToast(`${count} item ditandai untuk semua orang.`);
  }

  // ---------- Scan struk ----------
  function openScan() {
    setScanError("");
    setScan("choose");
    focusId("scan-primary");
  }

  function closeScan() {
    clearTimeout(timers.current.s1);
    clearTimeout(timers.current.s2);
    setScan(null);
  }

  async function handleScanFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
      setScanError(
        `Ukuran foto kegedean (maks ${MAX_IMAGE_MB}MB). Coba foto ulang atau kompres dulu.`
      );
      setScan("choose");
      return;
    }

    setScanError("");
    setScan("busy");
    setScanStep(0);
    timers.current.s1 = setTimeout(() => setScanStep((s) => Math.max(s, 1)), 800);
    timers.current.s2 = setTimeout(() => setScanStep((s) => Math.max(s, 2)), 1600);

    try {
      const imageBase64 = await compressToDataUrl(file);
      const headers = await getAuthHeaders({ "Content-Type": "application/json" });

      const res = await fetch("/api/receipts/scan", {
        method: "POST",
        headers,
        body: JSON.stringify({ imageBase64 }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Gagal memindai struk.");
      }

      const { data } = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("AI tidak menemukan item pesanan di struk ini.");
      }

      const newItems = data.map((item) => ({
        id: crypto.randomUUID(),
        name: item.name || "Item Tidak Terbaca",
        price: Number(item.price) || 0,
      }));

      setItems((prev) => [...prev, ...newItems]);
      setAssignments((prev) => {
        const next = { ...prev };
        newItems.forEach((i) => (next[i.id] = new Set()));
        return next;
      });
      setScannedIds((prev) => new Set([...prev, ...newItems.map((i) => i.id)]));
      broadcast("add_items_batch", { items: newItems });

      clearTimeout(timers.current.s1);
      clearTimeout(timers.current.s2);
      setScanStep(3);
      timers.current.s3 = setTimeout(() => {
        setScan(null);
        setScanBanner(true);
        showToast(`${newItems.length} item terbaca. Periksa lagi sebelum lanjut.`);
      }, 450);
    } catch (err) {
      clearTimeout(timers.current.s1);
      clearTimeout(timers.current.s2);
      setScanError(err.message || "Koneksi gagal, coba lagi.");
      setScan("choose");
    }
  }

  // ---------- Hasil & Sesi ----------
  async function copySummary() {
    try {
      await navigator.clipboard.writeText(waText);
      showToast("Struk disalin. Tinggal tempel di chat.");
    } catch {
      setPreviewOpen(true);
      showToast("Browser menolak akses salin. Salin manual dari pratinjau.");
    }
  }

  async function downloadReceiptImage() {
    if (sharing) return;
    setSharing(true);
    try {
      const rows = buildReceiptModel({
        breakdown,
        sumLines,
        grandTotal,
        splitMode,
        receiptId: activeReceiptId,
        payment: activePayment,
      });
      const blob = await renderReceiptImage(rows);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "struk-porsi.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Gambar struk diunduh. Tinggal kirim ke WhatsApp.");
    } catch {
      showToast("Gagal mengunduh gambar struk.");
    } finally {
      setSharing(false);
    }
  }

  async function shareReceipt() {
    if (sharing) return;
    setSharing(true);
    try {
      const rows = buildReceiptModel({
        breakdown,
        sumLines,
        grandTotal,
        splitMode,
        receiptId: activeReceiptId,
        payment: activePayment,
      });
      const blob = await renderReceiptImage(rows);
      const file = new File([blob], "struk-porsi.png", { type: "image/png" });

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Struk patungan" });
        return;
      }
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        showToast("Gambar struk disalin. Tempel di chat WhatsApp.");
      } catch {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast("Gambar struk diunduh. Lampirkan di chat WhatsApp.");
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      console.error("Gagal membagikan struk:", err);
      showToast("Gagal membuat gambar struk. Coba kirim sebagai teks.");
    } finally {
      setSharing(false);
    }
  }

  async function copyAccount() {
    if (!activePayment?.account) return;
    try {
      await navigator.clipboard.writeText(activePayment.account);
      showToast(`Nomor ${activePayment.method || "rekening"} disalin.`);
    } catch {
      showToast("Gagal menyalin nomor rekening.");
    }
  }

  async function copyLink() {
    if (typeof window === "undefined" || copyingLink) return;
    setCopyingLink(true);
    try {
      const id = await ensureReceiptId();
      const url = `${window.location.origin}/r/${id}`;
      await navigator.clipboard?.writeText(url);
      showToast("Link tagihan disalin. Teman bisa buka untuk ikut menandai.");
    } catch (err) {
      showToast(err.message || "Gagal menyalin link tagihan.");
    } finally {
      setCopyingLink(false);
    }
  }

  function resetToFreshBill() {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    skipNextSaveRef.current = true;
    activeReceiptIdRef.current = null;
    setActiveReceiptId(null);
    setScreen("items");
    setItems([]);
    setParticipants([]);
    setAssignments({});
    setSplitMode("itemized");
    setTaxMode("percent");
    setTaxValue(0);
    setServiceMode("percent");
    setServiceValue(0);
    setDiscountMode("amount");
    setDiscountAmount(0);
    setItemName("");
    setItemPrice("");
    setItemQty(1);
    setItemError("");
    setEditId(null);
    setPersonName("");
    setPersonError("");
    setPaidIds(new Set());
    setFeesOpen(false);
    setOpenRows({});
    setPreviewOpen(false);
    setScanBanner(false);
    setScannedIds(new Set());
    setConfirmReset(false);
    setHistoryOpen(false);
    setReceiptSheetOpen(false);
    setSaveStatus("idle");
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/");
    }
    showToast("Tagihan baru siap diisi.");
  }

  function startNewReceipt() {
    if (!confirmReset) {
      setConfirmReset(true);
      clearTimeout(timers.current.reset);
      timers.current.reset = setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    resetToFreshBill();
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
      setAuthUser(null);
      setAccountOpen(false);
      if (onSignedOut) {
        onSignedOut();
      } else if (typeof window !== "undefined") {
        window.location.assign("/");
      }
    } catch {
      showToast("Gagal keluar dari akun, coba lagi.");
    } finally {
      setSigningOut(false);
    }
  }

  function handleOpenAuth() {
    setAccountOpen(false);
    if (onOpenAuth) {
      onOpenAuth();
    } else if (typeof window !== "undefined") {
      window.location.assign("/");
    }
  }

  const userAvatarUrl =
    authUser?.user_metadata?.avatar_url ||
    authUser?.user_metadata?.picture ||
    "";

  function handleDeleteHistory(e, id) {
    e.stopPropagation();
    e.preventDefault();
    setRecentList(removeRecentReceipt(id));
  }

  // ---------- Turunan tampilan ----------
  const personIndex = (id) => participants.findIndex((p) => p.id === id);

  const barState =
    screen === "items"
      ? {
          hint: hasItems ? "" : "Tambah minimal 1 item",
          caption: `${items.length} item · Lihat struk`,
          disabled: !hasItems,
          cta: "Peserta",
          next: () => goStep(2),
        }
      : (() => {
          const reason =
            participants.length < 2
              ? participants.length === 0
                ? "Tambah min. 2 peserta"
                : "Tambah 1 peserta lagi"
              : splitMode === "itemized" && nUn > 0
                ? `Tandai ${nUn} item lagi`
                : "";
          return {
            hint: reason,
            caption: `${participants.length} orang · Lihat struk`,
            disabled: !!reason,
            cta: "Lihat hasil",
            next: () => goStep(3),
          };
        })();

  const peopleHint =
    participants.length === 0
      ? "Tambahkan minimal 2 orang."
      : participants.length === 1
        ? "Tambahkan 1 orang lagi."
        : `${participants.length} peserta siap dibagi`;
  const peopleHintCls =
    participants.length >= 2 ? "ok" : participants.length === 1 ? "warn" : "";

  const nAssigned = items.length - nUn;
  const assignPct = items.length ? Math.round((nAssigned / items.length) * 100) : 0;
  const perEqual = participants.length ? Math.round(grandTotal / participants.length) : 0;

  const saveLabel =
    saveStatus === "saving"
      ? "Menyimpan"
      : saveStatus === "error"
        ? "Gagal simpan"
        : saveStatus === "saved"
          ? "Tersimpan"
          : "Draft";

  const paidCount = breakdown.filter((b) => paidIds.has(b.id)).length;
  const allPaid = breakdown.length > 0 && paidCount === breakdown.length;

  const myFirstName = nameCase((userDisplayName || "").split(" ")[0] || "").slice(0, 16);
  const quickSuggestions = useMemo(() => {
    const existing = new Set(participants.map((p) => p.name.toLowerCase()));
    const list = [];
    if (authUser && myFirstName && !existing.has(myFirstName.toLowerCase())) {
      list.push({ name: myFirstName, isMe: true });
    }
    for (const r of recentPeople) {
      if (list.length >= 6) break;
      const low = r.toLowerCase();
      if (existing.has(low) || list.some((x) => x.name.toLowerCase() === low)) continue;
      list.push({ name: r, isMe: false });
    }
    return list;
  }, [authUser, myFirstName, participants, recentPeople]);

  const parsedUnitPrice = parseInt(itemPrice || "0", 10);
  const addButtonLabel = editId
    ? "Simpan perubahan"
    : itemQty > 1 && parsedUnitPrice > 0
      ? `+ Tambah (${itemQty} × ${rp(parsedUnitPrice)} = ${rp(parsedUnitPrice * itemQty)})`
      : "+ Tambah item";

  // ==========================================
  // Render (Mobile App Shell)
  // ==========================================
  return (
    <div className="pf">
      <div className={cx("app")}>
        {/* Input file untuk scan */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleScanFile}
          style={{ display: "none" }}
          tabIndex={-1}
          aria-hidden="true"
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          onChange={handleScanFile}
          style={{ display: "none" }}
          tabIndex={-1}
          aria-hidden="true"
        />

        {/* Top App Bar (bersih & lega di HP) */}
        <header className={cx("top")}>
          <button
            type="button"
            className={cx("brand")}
            onClick={() => goStep(1)}
            aria-label="Porsi, ke langkah pertama"
          >
            <Logo />
            <span
              className={cx(
                "save-dot",
                "brand-dot",
                saveStatus === "saving" && "busy",
                saveStatus === "error" && "bad",
                saveStatus === "idle" && "idle"
              )}
              role="status"
              aria-label={saveLabel}
              title={saveLabel}
            />
          </button>

          <div className={cx("top-actions")}>
            {peers.length > 1 && (
              <button
                type="button"
                className={cx("live-pill")}
                onClick={() =>
                  showToast(
                    `Sedang edit bareng: ${peers
                      .map((p) => (p.isSelf ? `${p.name} (Kamu)` : p.name))
                      .join(", ")}`
                  )
                }
                aria-label={`${peers.length} orang sedang mengedit tagihan ini`}
                title="Sedang edit bareng secara live"
              >
                <span className={cx("live-avs")} aria-hidden="true">
                  {peers.slice(0, 3).map((p) => (
                    <span
                      key={p.id}
                      className={cx("live-av")}
                      style={{ background: p.color, color: textOn(p.color) }}
                    >
                      {initials(p.name)}
                    </span>
                  ))}
                </span>
                <span className={cx("live-cnt")}>{peers.length} live</span>
              </button>
            )}

            <button
              type="button"
              className={cx("top-ic")}
              onClick={() => setHistoryOpen(true)}
              aria-label="Riwayat tagihan"
              title="Riwayat"
            >
              <IcHistory />
            </button>

            <button
              type="button"
              className={cx("top-ic", authUser && "top-user")}
              onClick={() => setAccountOpen(true)}
              aria-label={authUser ? `Akun ${userDisplayName}` : "Masuk atau daftar"}
              title={authUser ? userDisplayName : "Akun"}
            >
              {authUser ? (
                userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt=""
                    className={cx("top-av-img")}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className={cx("top-av")}>{initials(userDisplayName)}</span>
                )
              ) : (
                <IcUser />
              )}
            </button>
          </div>
        </header>

        {/* Subtle live collaboration activity banner */}
        {liveNotice && (
          <div className={cx("live-bar")} role="status" aria-live="polite">
            <span className={cx("live-dot")} aria-hidden="true" />
            <span>{liveNotice}</span>
          </div>
        )}

        {/* Segmented Stepper */}
        <nav className={cx("stepper")} aria-label="Langkah">
          <ol>
            {STEPS.map((st) => {
              const cur = stepIndex === st.n;
              const done = stepIndex > st.n;
              const can =
                st.n === 1 ||
                (st.n === 2 && hasItems) ||
                (st.n === 3 && hasItems && ready2);
              return (
                <li key={st.n} className={cx("stp", cur && "cur", done && "done")}>
                  <button
                    type="button"
                    onClick={() => goStep(st.n)}
                    disabled={!can}
                    aria-current={cur ? "step" : undefined}
                  >
                    <span className={cx("dot")}>
                      {done ? <IcCheck strokeWidth={3} /> : st.n}
                    </span>
                    <span>{st.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Responsive Workspace: Main column + Desktop live receipt rail */}
        <div className={cx("workspace")}>
          <div className={cx("col-main")}>
            {/* Scrollable Screen Body */}
            <main className={cx("body")} ref={contentRef}>
          <div className={cx("screen")} key={screen}>
            {/* ================= LANGKAH 1: STRUK ================= */}
            {screen === "items" && (
              <>
                <div className={cx("head-block")}>
                  <h1 id="step-title" className={cx("h1")} tabIndex={-1}>
                    Isi daftar pesanan
                  </h1>
                  <p className={cx("sub")}>
                    Foto struk biar otomatis terbaca, atau ketik manual di bawah.
                  </p>
                </div>

                <button type="button" className={cx("scan")} onClick={openScan}>
                  <span className={cx("scan-ic")} aria-hidden="true">
                    <IcCamera />
                  </span>
                  <span className={cx("scan-tx")}>
                    <b>Scan foto struk</b>
                    <span>AI otomatis baca item &amp; harga</span>
                  </span>
                  <span className={cx("scan-go")} aria-hidden="true">
                    <IcArrow />
                  </span>
                </button>

                <div className={cx("or")}>atau ketik manual</div>

                <form className={cx("panel")} onSubmit={submitItem} noValidate>
                  <div className={cx("add-grid")}>
                    <div className={cx("g-name")}>
                      <label className={cx("lbl")} htmlFor="f-name">
                        Nama item
                      </label>
                      <div className={cx("field")}>
                        <input
                          id="f-name"
                          type="text"
                          autoComplete="off"
                          maxLength={40}
                          placeholder="Contoh: Nasi goreng"
                          value={itemName}
                          onChange={(e) => {
                            setItemName(e.target.value);
                            setItemError("");
                          }}
                        />
                      </div>
                    </div>
                    <div className={cx("g-price-qty")}>
                      <div className={cx("g-price")}>
                        <label className={cx("lbl")} htmlFor="f-price">
                          {editId ? "Harga total" : itemQty > 1 ? "Harga satuan" : "Harga"}
                        </label>
                        <div className={cx("field")}>
                          <span className={cx("aff")}>Rp</span>
                          <input
                            id="f-price"
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="0"
                            value={itemPrice ? num(parseInt(itemPrice, 10)) : ""}
                            onChange={(e) => {
                              setItemPrice(e.target.value.replace(/\D/g, "").slice(0, 9));
                              setItemError("");
                            }}
                          />
                        </div>
                      </div>
                      {!editId && (
                        <div className={cx("g-qty")}>
                          <span className={cx("lbl")}>Jumlah</span>
                          <div className={cx("qty-box")} role="group" aria-label="Jumlah item">
                            <button
                              type="button"
                              aria-label="Kurangi jumlah"
                              disabled={itemQty <= 1}
                              onClick={() => setItemQty((q) => Math.max(1, q - 1))}
                            >
                              −
                            </button>
                            <span>{itemQty}</span>
                            <button
                              type="button"
                              aria-label="Tambah jumlah"
                              disabled={itemQty >= 99}
                              onClick={() => setItemQty((q) => Math.min(99, q + 1))}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  {itemError && (
                    <p className={cx("err")} role="alert">
                      <IcAlert />
                      {itemError}
                    </p>
                  )}
                  <div className={cx("add-actions")}>
                    <button type="submit" className={cx("btn", "btn-secondary")}>
                      {addButtonLabel}
                    </button>
                    {editId && (
                      <button
                        type="button"
                        className={cx("btn", "btn-ghost")}
                        onClick={cancelEdit}
                      >
                        Batal
                      </button>
                    )}
                  </div>
                </form>

                {scanBanner && (
                  <div className={cx("note")}>
                    <IcInfo />
                    <p>
                      <b>Cek hasil scan.</b> Ketuk ikon pensil kalau ada nama atau harga yang
                      perlu dikoreksi.
                    </p>
                    <button
                      type="button"
                      className={cx("icon-btn")}
                      aria-label="Tutup catatan"
                      onClick={() => setScanBanner(false)}
                    >
                      <IcClose />
                    </button>
                  </div>
                )}

                {hasItems ? (
                  <div className={cx("section")}>
                    <div className={cx("h-row")}>
                      <h2 className={cx("h2")}>Daftar item</h2>
                      <span className={cx("cnt")}>{items.length} item</span>
                    </div>
                    <ul className={cx("items")} aria-label="Daftar item">
                      {items.map((it) => (
                        <li key={it.id} className={cx("it", editId === it.id && "editing")}>
                          <div className={cx("it-info")}>
                            <span className={cx("it-n")}>
                              {it.name}
                              {scannedIds.has(it.id) && (
                                <span className={cx("tag")}>Scan</span>
                              )}
                            </span>
                            <span className={cx("it-a")}>{rp(it.price)}</span>
                          </div>
                          <div className={cx("it-act")}>
                            <button
                              type="button"
                              className={cx("icon-btn")}
                              aria-label={`Ubah ${it.name}`}
                              onClick={() => editItem(it.id)}
                            >
                              <IcPencil />
                            </button>
                            <button
                              type="button"
                              className={cx("icon-btn", "del")}
                              aria-label={`Hapus ${it.name}`}
                              onClick={() => removeItem(it.id)}
                            >
                              <IcTrash />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className={cx("empty")}>
                    <IcReceipt />
                    <b>Belum ada item</b>
                    <p>Scan foto struk atau ketik pesanan pertama di atas.</p>
                  </div>
                )}

                <div className={cx("fees")}>
                  <button
                    type="button"
                    className={cx("fees-h")}
                    aria-expanded={feesOpen}
                    onClick={() => setFeesOpen((o) => !o)}
                  >
                    <span className={cx("fees-t")}>
                      <b>Pajak, service &amp; diskon</b>
                      <span>{feesSummary}</span>
                    </span>
                    <span className={cx("chev", feesOpen && "open")}>
                      <IcChev />
                    </span>
                  </button>
                  {feesOpen && (
                    <div>
                      {feeDefs.map((def) => (
                        <FeeRow
                          key={def.key}
                          def={def}
                          onMode={(m) => changeFeeMode(def.key, m)}
                          onValue={(v) => changeFeeValue(def.key, v)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ================= LANGKAH 2: PESERTA ================= */}
            {screen === "assign" && (
              <>
                <div className={cx("head-block")}>
                  <h1 id="step-title" className={cx("h1")} tabIndex={-1}>
                    Siapa saja yang ikut?
                  </h1>
                  <p className={cx("sub")}>
                    Tambahkan nama teman, lalu tandai siapa memesan apa.
                  </p>
                </div>

                <section className={cx("panel")} aria-labelledby="h-peserta">
                  <div className={cx("h-row")} style={{ marginBottom: 10 }}>
                    <h2 className={cx("h2")} id="h-peserta">
                      Peserta
                    </h2>
                    <button
                      type="button"
                      className={cx("inline-pill")}
                      onClick={copyLink}
                      disabled={copyingLink}
                    >
                      <IcLink />
                      Undang via link
                    </button>
                  </div>
                  <form className={cx("padd")} onSubmit={submitPerson} noValidate>
                    <label className={cx("sr")} htmlFor="p-name">
                      Nama peserta
                    </label>
                    <div className={cx("field")}>
                      <input
                        id="p-name"
                        type="text"
                        autoComplete="off"
                        maxLength={16}
                        placeholder="Nama teman, misal Sari"
                        value={personName}
                        onChange={(e) => {
                          setPersonName(e.target.value);
                          setPersonError("");
                        }}
                      />
                    </div>
                    <button type="submit" className={cx("btn", "btn-secondary", "sm-btn")}>
                      Tambah
                    </button>
                  </form>
                  {quickSuggestions.length > 0 && (
                    <div className={cx("quick-wrap")}>
                      <div className={cx("quick-people")} aria-label="Saran peserta cepat">
                        {quickSuggestions.map((s) => (
                          <span key={s.name} className={cx("qchip-wrap", s.isMe && "me")}>
                            <button
                              type="button"
                              className={cx("qchip-add")}
                              onClick={() => addPersonByName(s.name)}
                            >
                              + {s.isMe ? `${s.name} (Saya)` : s.name}
                            </button>
                            {!s.isMe && (
                              <button
                                type="button"
                                className={cx("qchip-del")}
                                aria-label={`Hapus saran ${s.name}`}
                                onClick={() => forgetPerson(s.name)}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                      {recentPeople.length > 0 && (
                        <button
                          type="button"
                          className={cx("quick-clear")}
                          onClick={clearRecentPeople}
                        >
                          Hapus semua saran nama
                        </button>
                      )}
                    </div>
                  )}
                  {personError && (
                    <p className={cx("err")} role="alert">
                      <IcAlert />
                      {personError}
                    </p>
                  )}
                  {participants.length > 0 && (
                    <ul className={cx("chips")} aria-label="Daftar peserta">
                      {participants.map((p, i) => (
                        <li key={p.id} className={cx("pchip")}>
                          <span
                            className={cx("av")}
                            style={{
                              "--c": personColor(i),
                              "--t": textOn(personColor(i)),
                            }}
                            aria-hidden="true"
                          >
                            {initials(p.name)}
                          </span>
                          {p.name}
                          <button
                            type="button"
                            className={cx("icon-btn")}
                            aria-label={`Keluarkan ${p.name}`}
                            onClick={() => removeParticipant(p.id)}
                          >
                            <IcClose style={{ width: 15, height: 15 }} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className={cx("hint", peopleHintCls)} aria-live="polite">
                    {peopleHint}
                  </p>
                </section>

                <section className={cx("blk")} aria-labelledby="h-cara">
                  <h2 className={cx("h2")} id="h-cara" style={{ marginBottom: 10 }}>
                    Cara bagi tagihan
                  </h2>
                  <div className={cx("modes")} role="radiogroup" aria-labelledby="h-cara">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={splitMode === "itemized"}
                      className={cx("mode", splitMode === "itemized" && "on")}
                      onClick={() => changeSplitMode("itemized")}
                    >
                      <b>Sesuai pesanan</b>
                      <span>Bayar item masing-masing</span>
                      <span className={cx("ck")} aria-hidden="true">
                        <IcCheck strokeWidth={3.2} />
                      </span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={splitMode === "equal"}
                      className={cx("mode", splitMode === "equal" && "on")}
                      onClick={() => changeSplitMode("equal")}
                    >
                      <b>Bagi rata</b>
                      <span>Total dibagi sama rata</span>
                      <span className={cx("ck")} aria-hidden="true">
                        <IcCheck strokeWidth={3.2} />
                      </span>
                    </button>
                  </div>
                </section>

                {splitMode === "itemized" && (
                  <section className={cx("blk")} aria-labelledby="h-siapa">
                    <div className={cx("h-row")}>
                      <h2 className={cx("h2")} id="h-siapa">
                        Siapa pesan apa?
                      </h2>
                      <span className={cx("cnt")}>
                        {nAssigned}/{items.length} ditandai
                      </span>
                    </div>
                    <div className={cx("prog")} aria-hidden="true">
                      <span style={{ width: `${assignPct}%` }} />
                    </div>
                    <ul className={cx("acs")}>
                      {items.map((it) => {
                        const ids = [...(assignments[it.id] || [])].filter(
                          (id) => personIndex(id) >= 0
                        );
                        const k = ids.length;
                        const allOn =
                          participants.length > 0 &&
                          participants.every((p) => ids.includes(p.id));
                        const firstName =
                          k === 1 ? participants[personIndex(ids[0])].name : "";
                        const caption =
                          k === 0
                            ? "Belum ada yang dipilih"
                            : k === 1
                              ? `${firstName} bayar sendiri`
                              : `Dibagi ${k} orang · ${it.price % k ? "~" : ""}${rp(
                                  Math.round(it.price / k)
                                )}/org`;
                        return (
                          <li key={it.id} className={cx("ac", k === 0 && "bad")}>
                            <div className={cx("ac-h")}>
                              <span className={cx("ac-n")}>{it.name}</span>
                              <span className={cx("ac-a")}>{rp(it.price)}</span>
                            </div>
                            {participants.length === 0 ? (
                              <p className={cx("ac-none")}>
                                Tambahkan peserta dulu di atas.
                              </p>
                            ) : (
                              <div
                                className={cx("pcs")}
                                role="group"
                                aria-label={`Siapa memesan ${it.name}`}
                              >
                                <button
                                  type="button"
                                  className={cx("pc2", "all", allOn && "on")}
                                  aria-pressed={allOn}
                                  onClick={() => toggleAll(it.id)}
                                >
                                  <IcUsers />
                                  Semua
                                </button>
                                {participants.map((p, i) => {
                                  const on = ids.includes(p.id);
                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      className={cx("pc2", on && "on")}
                                      style={{
                                        "--c": personColor(i),
                                        "--t": textOn(personColor(i)),
                                      }}
                                      aria-pressed={on}
                                      onClick={() => toggleAssignment(it.id, p.id)}
                                    >
                                      <span
                                        className={cx("av")}
                                        style={{ width: 24, height: 24, fontSize: 11 }}
                                        aria-hidden="true"
                                      >
                                        {initials(p.name)}
                                      </span>
                                      {p.name}
                                      <IcCheck className="ck" strokeWidth={3.2} />
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            <p className={cx("ac-cap", k === 0 && "warn")}>{caption}</p>
                          </li>
                        );
                      })}
                    </ul>
                    {participants.length >= 2 && nUn > 0 && (
                      <div style={{ marginTop: 12 }}>
                        <button type="button" className={cx("linkbtn")} onClick={assignRest}>
                          Tandai {nUn} item sisanya untuk semua orang
                        </button>
                      </div>
                    )}
                  </section>
                )}

                {splitMode === "equal" && (
                  <section className={cx("eq")} aria-live="polite">
                    <p>
                      {participants.length >= 2
                        ? `${rp(grandTotal)} dibagi rata ke ${participants.length} orang`
                        : `Total struk ${rp(grandTotal)}`}
                    </p>
                    <b>{participants.length >= 2 ? `± ${rp(perEqual)}` : "Belum ada peserta"}</b>
                    <p>
                      {participants.length >= 2
                        ? "per orang. Selisih pembulatan dibagi adil supaya totalnya pas."
                        : "Tambahkan minimal 2 orang untuk melihat porsi masing-masing."}
                    </p>
                  </section>
                )}
              </>
            )}

            {/* ================= LANGKAH 3: HASIL ================= */}
            {screen === "summary" && (
              <>
                <div className={cx("head-block")}>
                  <h1 id="step-title" className={cx("h1")} tabIndex={-1}>
                    Ringkasan tagihan
                  </h1>
                  <p className={cx("sub")}>
                    {splitMode === "equal"
                      ? "Total struk dibagi rata ke semua peserta."
                      : "Pajak, service, dan diskon sudah dibagi sesuai porsi masing-masing."}
                  </p>
                </div>

                <div className={cx("res-card")}>
                  <div
                    className={cx("donut")}
                    style={{ background: donutBg }}
                    aria-hidden="true"
                  >
                    <span className={cx("donut-c")}>
                      <small>Total struk</small>
                      <b>{rp(grandTotal)}</b>
                    </span>
                  </div>
                  <div className={cx("res-meta")}>
                    <span className={cx("big")}>Dibagi {participants.length} orang</span>
                    <span className={cx("okline")}>
                      <IcCheck strokeWidth={3} />
                      Semua porsi pas dengan total
                    </span>
                  </div>
                </div>

                <div className={cx("paid-bar")}>
                  <span className={cx("h2")}>Status pembayaran</span>
                  <span className={cx("paid-pill", allPaid && "all")}>
                    {allPaid ? "Lunas semua ✓" : `${paidCount}/${breakdown.length} lunas`}
                  </span>
                </div>

                <ul className={cx("plist")} aria-label="Porsi tiap orang">
                  {breakdown.map((b) => {
                    const open = !!openRows[b.id];
                    const isPaid = paidIds.has(b.id);
                    return (
                      <li key={b.id} className={cx("pitem", isPaid && "is-paid")}>
                        <div className={cx("prow-wrap")}>
                          <button
                            type="button"
                            className={cx("prow")}
                            aria-expanded={open}
                            onClick={() => setOpenRows((o) => ({ ...o, [b.id]: !o[b.id] }))}
                          >
                            <span
                              className={cx("av", "lg")}
                              style={{ "--c": b.color, "--t": b.textColor }}
                              aria-hidden="true"
                            >
                              {initials(b.name)}
                            </span>
                            <span className={cx("pn")}>
                              <b>{b.name}</b>
                              <small>{b.sub}</small>
                            </span>
                            <span className={cx("pamt")}>{rp(b.total)}</span>
                            <span className={cx("chev", open && "open")}>
                              <IcChev />
                            </span>
                          </button>
                          <button
                            type="button"
                            className={cx("paid-btn", isPaid && "on")}
                            aria-pressed={isPaid}
                            onClick={() => togglePaid(b.id)}
                          >
                            {isPaid ? "Lunas ✓" : "Belum"}
                          </button>
                        </div>
                        {open && (
                          <div className={cx("pdet")}>
                            {b.lines.map((l, i) => (
                              <div key={i} className={cx("dl", l.kind === "disc" && "minus")}>
                                <span>{l.label}</span>
                                <span>
                                  {l.kind === "disc" ? `-${rp(l.amount)}` : rp(l.amount)}
                                </span>
                              </div>
                            ))}
                            <div className={cx("dl", "sum-l")}>
                              <span>Total {b.name}</span>
                              <span>{rp(b.total)}</span>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                <div className={cx("tot-card")}>
                  <div className={cx("sum")}>
                    {sumLines.map((l) => (
                      <div key={l.label} className={cx(l.cls)}>
                        <span>{l.label}</span>
                        <span>{l.value}</span>
                      </div>
                    ))}
                  </div>
                  <div className={cx("tot")}>
                    <b>Total struk</b>
                    <span>{rp(grandTotal)}</span>
                  </div>
                </div>

                {/* Info Transfer (opsional, tersimpan lokal) */}
                <div className={cx("fees", "pay-box")}>
                  <button
                    type="button"
                    className={cx("fees-h")}
                    aria-expanded={paymentOpen}
                    onClick={() => setPaymentOpen((o) => !o)}
                  >
                    <span className={cx("fees-t")}>
                      <b>Info transfer</b>
                      <span>{paymentSummary}</span>
                    </span>
                    <span className={cx("chev", paymentOpen && "open")}>
                      <IcChev />
                    </span>
                  </button>
                  {paymentOpen && (
                    <div className={cx("pay-body")}>
                      <div className={cx("presets")} style={{ marginTop: 0, marginBottom: 12 }}>
                        {PAYMENT_PRESETS.map((bank) => {
                          const on = payment.method.trim().toLowerCase() === bank.toLowerCase();
                          return (
                            <button
                              key={bank}
                              type="button"
                              className={cx("pre", on && "on")}
                              aria-pressed={on}
                              onClick={() => updatePayment({ method: on ? "" : bank })}
                            >
                              {bank}
                            </button>
                          );
                        })}
                      </div>
                      <div className={cx("pay-grid")}>
                        <div>
                          <label className={cx("lbl")} htmlFor="pay-method">
                            Bank / E-Wallet
                          </label>
                          <div className={cx("field")}>
                            <input
                              id="pay-method"
                              type="text"
                              autoComplete="off"
                              maxLength={24}
                              placeholder="Misal: BCA / GoPay"
                              value={payment.method}
                              onChange={(e) => updatePayment({ method: e.target.value })}
                            />
                          </div>
                        </div>
                        <div>
                          <label className={cx("lbl")} htmlFor="pay-account">
                            No. Rekening / HP
                          </label>
                          <div className={cx("field")}>
                            <input
                              id="pay-account"
                              type="text"
                              inputMode="tel"
                              autoComplete="off"
                              maxLength={30}
                              placeholder="Misal: 1234567890"
                              value={payment.account}
                              onChange={(e) => updatePayment({ account: e.target.value })}
                            />
                          </div>
                        </div>
                        <div className={cx("pay-full")}>
                          <label className={cx("lbl")} htmlFor="pay-holder">
                            Atas nama
                          </label>
                          <div className={cx("field")}>
                            <input
                              id="pay-holder"
                              type="text"
                              autoComplete="off"
                              maxLength={32}
                              placeholder="Misal: Budi Santoso"
                              value={payment.holder}
                              onChange={(e) => updatePayment({ holder: e.target.value })}
                            />
                          </div>
                        </div>
                      </div>
                      <div className={cx("pay-foot")}>
                        <small>Tersimpan di perangkat ini untuk tagihan berikutnya.</small>
                        {activePayment && (
                          <div className={cx("pay-acts")}>
                            {activePayment.account && (
                              <button
                                type="button"
                                className={cx("linkbtn")}
                                onClick={copyAccount}
                              >
                                Salin nomor
                              </button>
                            )}
                            <button
                              type="button"
                              className={cx("linkbtn", "pay-clear")}
                              onClick={() => updatePayment({ method: "", account: "", holder: "" })}
                            >
                              Hapus
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className={cx("share-alt")}>
                  <a
                    className={cx("btn", "btn-secondary")}
                    href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Kirim teks WA
                  </a>
                  <button
                    type="button"
                    className={cx("btn", "btn-secondary")}
                    onClick={downloadReceiptImage}
                    disabled={sharing}
                  >
                    <IcDownload />
                    Simpan PNG
                  </button>
                </div>

                <div className={cx("preview-row")}>
                  <button
                    type="button"
                    className={cx("linkbtn")}
                    aria-expanded={previewOpen}
                    onClick={() => setPreviewOpen((o) => !o)}
                  >
                    {previewOpen ? "Sembunyikan pratinjau" : "Lihat pratinjau struk"}
                  </button>
                  <button type="button" className={cx("linkbtn", "muted")} onClick={copySummary}>
                    <IcCopy />
                    Salin teks
                  </button>
                  <button type="button" className={cx("linkbtn", "muted")} onClick={copyLink}>
                    <IcLink />
                    Salin link
                  </button>
                </div>
                {previewOpen && (
                  <div className={cx("rc-preview")}>
                    {receiptPreviewUrl ? (
                      <img
                        src={receiptPreviewUrl}
                        alt="Pratinjau gambar struk Porsi"
                        className={cx("rc-preview-img")}
                      />
                    ) : (
                      <pre className={cx("msg")}>{summaryText}</pre>
                    )}
                  </div>
                )}

                <div className={cx("foot-actions")}>
                  <button
                    type="button"
                    className={cx("btn", "btn-ghost")}
                    onClick={() => goStep(2)}
                  >
                    <IcBack />
                    Ubah pesanan
                  </button>
                  <button
                    type="button"
                    className={cx("btn", "btn-ghost", confirmReset && "danger")}
                    onClick={startNewReceipt}
                  >
                    <IcReset />
                    {confirmReset ? "Ketuk lagi untuk baru" : "Tagihan baru"}
                  </button>
                </div>
              </>
            )}
          </div>
        </main>

        {/* Sticky Bottom Bar (Thumb-zone navigation) */}
        <footer className={cx("bar", screen === "assign" && "has-back")}>
          {screen !== "summary" ? (
            <>
              {screen === "assign" && (
                <button
                  type="button"
                  className={cx("btn", "btn-ghost", "bar-back")}
                  aria-label="Kembali ke langkah sebelumnya"
                  onClick={() => goStep(1)}
                >
                  <IcBack />
                </button>
              )}
              <button
                type="button"
                className={cx("bar-txt")}
                onClick={() => hasItems && setReceiptSheetOpen(true)}
                aria-label="Buka rincian struk"
              >
                {barState.hint ? (
                  <span className={cx("bar-hint")}>
                    <IcAlert />
                    {barState.hint}
                  </span>
                ) : (
                  <>
                    <span className={cx("bar-cap")}>{barState.caption}</span>
                    <span className={cx("bar-val")}>{rp(grandTotal)}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className={cx("btn", "btn-primary", "bar-cta")}
                disabled={barState.disabled}
                onClick={barState.next}
              >
                {barState.cta}
                <IcArrow />
              </button>
            </>
          ) : (
            <button
              type="button"
              className={cx("btn", "btn-primary", "bar-full")}
              onClick={shareReceipt}
              disabled={sharing}
            >
              <IcSend />
              {sharing ? "Menyiapkan gambar struk..." : "Bagikan struk ke WhatsApp"}
            </button>
          )}
        </footer>
          </div>

          {/* Live Receipt Rail (desktop >= 960px) */}
          <aside className={cx("rail")} aria-label="Rincian struk">
            <div className={cx("rc", "rc-rail")}>
              <div className={cx("rc-head")}>
                <b>Struk</b>
                <span>{hasItems ? `${items.length} item` : "Kosong"}</span>
              </div>
              {hasItems ? (
                <ul className={cx("rc-list")}>
                  {items.map((it) => (
                    <li key={it.id}>
                      <span className={cx("rc-n")}>{it.name}</span>
                      <span className={cx("rc-a")}>{num(it.price)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cx("rc-empty")}>
                  Item yang kamu tambahkan muncul di sini secara langsung.
                </p>
              )}
              <div className={cx("sum")}>
                {sumLines.map((l) => (
                  <div key={l.label} className={cx(l.cls)}>
                    <span>{l.label}</span>
                    <span>{l.value}</span>
                  </div>
                ))}
              </div>
              <div className={cx("tot")}>
                <b>Total</b>
                <span>{rp(grandTotal)}</span>
              </div>
            </div>
          </aside>
        </div>

        {/* Toast */}
        {toast && (
          <div className={cx("toast")} role="status">
            <span>{toast.msg}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  const undo = undoRef.current;
                  undoRef.current = null;
                  setToast(null);
                  if (undo) undo();
                }}
              >
                {toast.action}
              </button>
            )}
          </div>
        )}

        {/* Bottom Sheet: Rincian Struk */}
        {receiptSheetOpen && (
          <div
            className={cx("scrim")}
            onClick={(e) => {
              if (e.target === e.currentTarget) setReceiptSheetOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setReceiptSheetOpen(false);
            }}
          >
            <div
              className={cx("sheet")}
              role="dialog"
              aria-modal="true"
              aria-labelledby="rc-sheet-title"
            >
              <div className={cx("handle")} aria-hidden="true" />
              <div className={cx("sheet-hd")}>
                <h2 id="rc-sheet-title">Rincian struk</h2>
                <button
                  type="button"
                  className={cx("icon-btn")}
                  aria-label="Tutup rincian struk"
                  onClick={() => setReceiptSheetOpen(false)}
                >
                  <IcClose />
                </button>
              </div>
              <div className={cx("rc")}>
                <div className={cx("rc-head")}>
                  <b>Struk</b>
                  <span>{hasItems ? `${items.length} item` : "Kosong"}</span>
                </div>
                {hasItems ? (
                  <ul className={cx("rc-list")}>
                    {items.map((it) => (
                      <li key={it.id}>
                        <span className={cx("rc-n")}>{it.name}</span>
                        <span className={cx("rc-a")}>{num(it.price)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={cx("rc-empty")}>
                    Belum ada item. Tambah item dulu untuk melihat pratinjau struk.
                  </p>
                )}
                <div className={cx("sum")}>
                  {sumLines.map((l) => (
                    <div key={l.label} className={cx(l.cls)}>
                      <span>{l.label}</span>
                      <span>{l.value}</span>
                    </div>
                  ))}
                </div>
                <div className={cx("tot")}>
                  <b>Total</b>
                  <span>{rp(grandTotal)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Sheet: Riwayat Tagihan */}
        {historyOpen && (
          <div
            className={cx("scrim")}
            onClick={(e) => {
              if (e.target === e.currentTarget) setHistoryOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setHistoryOpen(false);
            }}
          >
            <div
              className={cx("sheet")}
              role="dialog"
              aria-modal="true"
              aria-labelledby="hist-title"
            >
              <div className={cx("handle")} aria-hidden="true" />
              <div className={cx("sheet-hd")}>
                <h2 id="hist-title">Tagihan terakhir</h2>
                <button
                  type="button"
                  className={cx("icon-btn")}
                  aria-label="Tutup riwayat"
                  onClick={() => setHistoryOpen(false)}
                >
                  <IcClose />
                </button>
              </div>

              <button
                type="button"
                className={cx("btn", "btn-primary", "hist-new")}
                onClick={resetToFreshBill}
              >
                <IcPlus />
                Buat tagihan baru
              </button>

              {recentList.length > 0 ? (
                <ul className={cx("hist-list")}>
                  {recentList.map((r) => {
                    const isCurrent = r.id === activeReceiptId;
                    return (
                      <li key={r.id} className={cx("hist-item", isCurrent && "cur")}>
                        <a
                          href={`/r/${r.id}`}
                          className={cx("hist-link")}
                          onClick={() => setHistoryOpen(false)}
                        >
                          <div className={cx("hist-main")}>
                            <b>
                              {r.preview || "Tagihan tanpa nama"}
                              {isCurrent && <span className={cx("tag")}>Aktif</span>}
                            </b>
                            <span>
                              {r.itemCount} item · {r.participantCount} orang ·{" "}
                              {formatRelativeTime(r.updatedAt)}
                            </span>
                          </div>
                          <span className={cx("hist-amt")}>{rp(r.grandTotal)}</span>
                        </a>
                        <button
                          type="button"
                          className={cx("icon-btn", "del")}
                          aria-label="Hapus dari riwayat"
                          onClick={(e) => handleDeleteHistory(e, r.id)}
                        >
                          <IcTrash />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={cx("hist-empty")}>
                  Belum ada riwayat tagihan di perangkat ini.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Bottom Sheet: Akun */}
        {accountOpen && (
          <div
            className={cx("scrim")}
            onClick={(e) => {
              if (e.target === e.currentTarget) setAccountOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setAccountOpen(false);
            }}
          >
            <div
              className={cx("sheet")}
              role="dialog"
              aria-modal="true"
              aria-labelledby="acc-title"
            >
              <div className={cx("handle")} aria-hidden="true" />
              <div className={cx("sheet-hd")}>
                <h2 id="acc-title">Akun</h2>
                <button
                  type="button"
                  className={cx("icon-btn")}
                  aria-label="Tutup menu akun"
                  onClick={() => setAccountOpen(false)}
                >
                  <IcClose />
                </button>
              </div>

              {authUser ? (
                <div className={cx("acc-box")}>
                  <div className={cx("acc-row")}>
                    {userAvatarUrl ? (
                      <img
                        src={userAvatarUrl}
                        alt=""
                        className={cx("acc-av-img")}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className={cx("acc-av")} aria-hidden="true">
                        {initials(userDisplayName)}
                      </span>
                    )}
                    <div className={cx("acc-meta")}>
                      <b>{userDisplayName}</b>
                      <span>{authUser.email}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={cx("btn", "btn-secondary", "acc-logout")}
                    onClick={handleSignOut}
                    disabled={signingOut}
                  >
                    <IcLogout />
                    {signingOut ? "Keluar..." : "Keluar dari akun"}
                  </button>
                  <a href="/privacy" className={cx("linkbtn")} style={{ alignSelf: "center" }}>
                    Kebijakan Privasi
                  </a>
                </div>
              ) : (
                <div className={cx("acc-box")}>
                  <p className={cx("acc-guest")}>
                    Kamu sedang memakai Porsi sebagai tamu. Masuk atau daftar untuk
                    mengelola akunmu.
                  </p>
                  <button
                    type="button"
                    className={cx("btn", "btn-primary", "acc-login")}
                    onClick={handleOpenAuth}
                  >
                    Masuk / Daftar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom Sheet: Scan Struk */}
        {scan && (
          <div
            className={cx("scrim")}
            onClick={(e) => {
              if (e.target === e.currentTarget && scan === "choose") closeScan();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && scan === "choose") closeScan();
            }}
          >
            <div
              className={cx("sheet")}
              role="dialog"
              aria-modal="true"
              aria-labelledby="scan-title"
            >
              <div className={cx("handle")} aria-hidden="true" />
              {scan === "choose" && (
                <>
                  <h2 id="scan-title">Scan foto struk</h2>
                  <p>Pastikan seluruh struk terlihat jelas dan tidak buram.</p>
                  <div className={cx("vf")} aria-hidden="true">
                    <span className={cx("corner", "tl")} />
                    <span className={cx("corner", "tr")} />
                    <span className={cx("corner", "bl")} />
                    <span className={cx("corner", "br")} />
                    <div className={cx("bar-l", "l")} />
                    <div className={cx("bar-l", "m")} />
                    <div className={cx("bar-l", "l")} />
                    <div className={cx("bar-l", "s")} />
                  </div>
                  {scanError && (
                    <p className={cx("err", "scan-err")} role="alert">
                      <IcAlert />
                      {scanError}
                    </p>
                  )}
                  <div className={cx("sheet-act")}>
                    <button
                      type="button"
                      id="scan-primary"
                      className={cx("btn", "btn-primary")}
                      onClick={() => cameraRef.current?.click()}
                    >
                      <IcCamera />
                      Ambil foto
                    </button>
                    <button
                      type="button"
                      className={cx("btn", "btn-secondary")}
                      onClick={() => galleryRef.current?.click()}
                    >
                      <IcImage />
                      Pilih dari galeri
                    </button>
                    <button
                      type="button"
                      className={cx("btn", "btn-ghost")}
                      onClick={closeScan}
                    >
                      Batal
                    </button>
                  </div>
                  <small>
                    Foto dikirim ke layanan AI untuk dibaca. Hasilnya bisa kamu koreksi.
                  </small>
                </>
              )}
              {scan === "busy" && (
                <>
                  <h2 id="scan-title">Membaca struk…</h2>
                  <p>Sebentar ya, jangan tutup halaman ini.</p>
                  <div className={cx("vf")} aria-hidden="true">
                    <span className={cx("corner", "tl")} />
                    <span className={cx("corner", "tr")} />
                    <span className={cx("corner", "bl")} />
                    <span className={cx("corner", "br")} />
                    <div className={cx("bar-l", "l")} />
                    <div className={cx("bar-l", "m")} />
                    <div className={cx("bar-l", "l")} />
                    <div className={cx("bar-l", "s")} />
                    <span className={cx("beam")} />
                  </div>
                  <ul className={cx("pg")} aria-live="polite">
                    {SCAN_LABELS.map((label, i) => {
                      const done = scanStep > i;
                      return (
                        <li
                          key={label}
                          className={cx(done ? "done" : scanStep === i ? "now" : "")}
                        >
                          <span className={cx("st")}>
                            {done && <IcCheck strokeWidth={4} />}
                          </span>
                          {label}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
