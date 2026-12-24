const STORAGE_KEY = "porsi.recentReceipts.v1";
const MAX_RECENT = 12;

export function loadRecentReceipts() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertRecentReceipt(entry) {
  if (typeof window === "undefined" || !entry?.id) return [];
  try {
    const prev = loadRecentReceipts().filter((r) => r.id !== entry.id);
    const next = [
      {
        id: entry.id,
        itemCount: entry.itemCount ?? 0,
        participantCount: entry.participantCount ?? 0,
        grandTotal: entry.grandTotal ?? 0,
        preview: entry.preview || "",
        updatedAt: Date.now(),
      },
      ...prev,
    ].slice(0, MAX_RECENT);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function removeRecentReceipt(id) {
  if (typeof window === "undefined" || !id) return [];
  try {
    const next = loadRecentReceipts().filter((r) => r.id !== id);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
