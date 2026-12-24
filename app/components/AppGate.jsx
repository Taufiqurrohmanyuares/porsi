"use client";

import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabaseClient";
import SplashScreen from "./SplashScreen";
import AuthScreen from "./AuthScreen";
import PatunginApp from "./PatunginApp";

const SPLASH_MIN_MS = 1650;
const SPLASH_FADE_MS = 280;

function readOAuthParams() {
  if (typeof window === "undefined") {
    return { code: null, hasTokens: false, isRecovery: false, oauthError: "" };
  }
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const code = search.get("code");
  const hasTokens = Boolean(hash.get("access_token"));
  const isRecovery =
    search.get("type") === "recovery" || hash.get("type") === "recovery";
  const errDesc =
    search.get("error_description") ||
    hash.get("error_description") ||
    search.get("error") ||
    hash.get("error") ||
    "";
  const oauthError = errDesc
    ? /access_denied/i.test(errDesc)
      ? "Login Google dibatalkan."
      : `Login Google gagal: ${errDesc.replace(/\+/g, " ")}`
    : "";

  return { code, hasTokens, isRecovery, oauthError };
}

export default function AppGate() {
  const [phase, setPhase] = useState("splash"); // "splash" | "auth" | "app"
  const [authMode, setAuthMode] = useState("login"); // "login" | "recovery"
  const [authError, setAuthError] = useState("");
  const [exiting, setExiting] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    let active = true;
    const { code, hasTokens, isRecovery, oauthError } = readOAuthParams();
    const isOAuthReturn = Boolean(code || hasTokens || oauthError);

    // Kalau baru balik dari redirect Google OAuth, percepat splash biar responsif.
    const minDelay = new Promise((r) =>
      setTimeout(r, isOAuthReturn ? 400 : SPLASH_MIN_MS)
    );

    const sessionCheck = (async () => {
      if (!isSupabaseConfigured) return null;
      try {
        if (code) {
          // detectSessionInUrl sudah memproses PKCE, tapi kita pastikan sesi siap
          const { data: existing } = await supabase.auth.getSession();
          if (existing?.session?.user) {
            window.history.replaceState(null, "", "/");
            return existing.session.user;
          }
          const { data: exchanged } = await supabase.auth.exchangeCodeForSession(code);
          window.history.replaceState(null, "", "/");
          return exchanged?.session?.user ?? null;
        }

        const { data } = await supabase.auth.getSession();
        if (hasTokens || oauthError) {
          window.history.replaceState(null, "", "/");
        }
        return data?.session?.user ?? null;
      } catch {
        if (code || hasTokens || oauthError) {
          window.history.replaceState(null, "", "/");
        }
        return null;
      }
    })();

    Promise.all([minDelay, sessionCheck]).then(([, currentUser]) => {
      if (!active) return;
      setUser(currentUser);
      if (oauthError && !currentUser) setAuthError(oauthError);
      setExiting(true);
      setTimeout(() => {
        if (!active) return;
        if (isRecovery) {
          setAuthMode("recovery");
          setPhase("auth");
        } else {
          setPhase(currentUser ? "app" : "auth");
        }
        setExiting(false);
      }, SPLASH_FADE_MS);
    });

    if (!isSupabaseConfigured) return () => { active = false; };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("recovery");
        setPhase("auth");
        return;
      }
      if (event === "SIGNED_OUT") {
        setUser(null);
        setAuthMode("login");
        setPhase("auth");
        return;
      }
      if (event === "SIGNED_IN" && session?.user) {
        setUser(session.user);
        setAuthError("");
        setPhase((prev) => (prev === "auth" ? "app" : prev));
        return;
      }
      setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  if (phase === "splash") {
    return <SplashScreen exiting={exiting} />;
  }

  if (phase === "auth") {
    return (
      <AuthScreen
        initialMode={authMode}
        initialError={authError}
        onSuccess={(signedInUser) => {
          setUser(signedInUser);
          setAuthError("");
          setAuthMode("login");
          setPhase("app");
        }}
      />
    );
  }

  return (
    <PatunginApp
      receiptId={null}
      initialState={null}
      initialUser={user}
      onOpenAuth={() => {
        setAuthMode("login");
        setPhase("auth");
      }}
      onSignedOut={() => {
        setUser(null);
        setAuthMode("login");
        setPhase("auth");
      }}
    />
  );
}
