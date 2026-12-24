"use client";

import { useEffect } from "react";

export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Abaikan jika browser memblokir service worker (mis. mode incognito tertentu)
    });
  }, []);

  return null;
}
