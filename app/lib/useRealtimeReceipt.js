"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "./supabaseClient";

const PRESENCE_COLORS = [
  "#2a78d6",
  "#eb6834",
  "#1baf7a",
  "#eda100",
  "#e87ba4",
  "#6250d6",
];

function pickColor(seed) {
  let h = 0;
  for (const ch of String(seed || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PRESENCE_COLORS[h % PRESENCE_COLORS.length];
}

/**
 * Supabase Realtime collaboration hook (Broadcast + Presence) untuk 1 sesi struk.
 * - Broadcast: kirim aksi granular (<100ms) ke semua HP yang buka /r/[id]
 * - Presence: pantau siapa saja yang sedang online di tagihan yang sama (seperti Canva)
 */
export function useRealtimeReceipt({ receiptId, displayName, onRemoteOp }) {
  const [peers, setPeers] = useState([]);
  const [connected, setConnected] = useState(false);

  const clientIdRef = useRef(null);
  if (!clientIdRef.current) {
    clientIdRef.current =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `c-${Math.random().toString(36).slice(2)}`;
  }

  const channelRef = useRef(null);
  const onRemoteOpRef = useRef(onRemoteOp);
  onRemoteOpRef.current = onRemoteOp;

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;

  useEffect(() => {
    if (!receiptId || !isSupabaseConfigured) {
      setPeers([]);
      setConnected(false);
      return;
    }

    const clientId = clientIdRef.current;
    const channel = supabase.channel(`porsi:receipt:${receiptId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: clientId },
      },
    });

    channelRef.current = channel;

    const syncPeers = () => {
      const state = channel.presenceState();
      const list = [];
      for (const [key, metas] of Object.entries(state)) {
        const meta = Array.isArray(metas) ? metas[0] : metas;
        if (!meta) continue;
        list.push({
          id: key,
          name: meta.name || "Teman",
          color: meta.color || pickColor(key),
          isSelf: key === clientId,
        });
      }
      // Urutkan: diri sendiri terakhir atau pertama biar stabil
      list.sort((a, b) => (a.isSelf === b.isSelf ? a.name.localeCompare(b.name) : a.isSelf ? -1 : 1));
      setPeers(list);
    };

    channel
      .on("broadcast", { event: "op" }, ({ payload }) => {
        if (!payload || payload.senderId === clientId) return;
        onRemoteOpRef.current?.(payload);
      })
      .on("presence", { event: "sync" }, syncPeers)
      .on("presence", { event: "join" }, syncPeers)
      .on("presence", { event: "leave" }, syncPeers)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setConnected(true);
          try {
            await channel.track({
              name: displayNameRef.current || "Teman",
              color: pickColor(clientId),
              joinedAt: Date.now(),
            });
          } catch {
            // abaikan
          }
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnected(false);
        }
      });

    return () => {
      channelRef.current = null;
      setConnected(false);
      setPeers([]);
      supabase.removeChannel(channel);
    };
  }, [receiptId]);

  // Perbarui nama presence jika user baru selesai load auth
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !connected) return;
    const clientId = clientIdRef.current;
    channel
      .track({
        name: displayName || "Teman",
        color: pickColor(clientId),
        joinedAt: Date.now(),
      })
      .catch(() => {});
  }, [displayName, connected]);

  const broadcast = useCallback((type, data) => {
    const channel = channelRef.current;
    if (!channel) return;
    channel
      .send({
        type: "broadcast",
        event: "op",
        payload: {
          type,
          data,
          senderId: clientIdRef.current,
          senderName: displayNameRef.current || "Teman",
          ts: Date.now(),
        },
      })
      .catch(() => {});
  }, []);

  return { peers, connected, broadcast };
}
