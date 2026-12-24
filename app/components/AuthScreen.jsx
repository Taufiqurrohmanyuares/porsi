"use client";

import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabaseClient";
import "../porsi.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_SECONDS = 30;
const RESEND_COOLDOWN_SECONDS = 60;

function evaluatePassword(pw) {
  const checks = {
    len: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    num: /\d/.test(pw),
    sym: /[^A-Za-z0-9]/.test(pw),
  };
  const passed =
    (checks.len ? 1 : 0) +
    (checks.upper && checks.lower ? 1 : 0) +
    (checks.num ? 1 : 0) +
    (checks.sym ? 1 : 0);

  const valid = checks.len && checks.upper && checks.lower && checks.num;
  const label = !pw
    ? ""
    : passed <= 1
      ? "Lemah"
      : passed === 2
        ? "Cukup"
        : passed === 3
          ? "Kuat"
          : "Sangat kuat";
  const level = !pw ? 0 : passed <= 1 ? 1 : passed === 2 ? 2 : passed === 3 ? 3 : 4;
  return { checks, valid, label, level };
}

function mapAuthError(err) {
  const msg = String(err?.message || "");
  if (/invalid login credentials/i.test(msg)) {
    return "Email atau kata sandi salah. Periksa kembali lalu coba lagi.";
  }
  if (/email not confirmed/i.test(msg)) {
    return "Email belum diverifikasi. Masukkan kode verifikasi atau klik link di email kamu.";
  }
  if (/user already registered|already been registered/i.test(msg)) {
    return "Email ini sudah terdaftar. Silakan masuk saja.";
  }
  if (/password should be at least/i.test(msg)) {
    return "Kata sandi minimal 8 karakter dengan kombinasi huruf besar, kecil, dan angka.";
  }
  if (/unable to validate email|invalid email/i.test(msg)) {
    return "Format email tidak valid.";
  }
  if (/token has expired|invalid.*otp|otp.*expired/i.test(msg)) {
    return "Kode verifikasi salah atau sudah kedaluwarsa. Kirim ulang kode baru.";
  }
  if (/provider is not enabled|unsupported provider/i.test(msg)) {
    return "Login Google belum diaktifkan di pengaturan Supabase.";
  }
  if (/rate limit|too many requests|security purposes/i.test(msg)) {
    return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  }
  return msg || "Terjadi kesalahan. Coba lagi beberapa saat lagi.";
}

function IcUser() {
  return (
    <svg className="pf-ic pf-auth-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20c0-3.8 3.3-6.5 7.5-6.5s7.5 2.7 7.5 6.5" />
    </svg>
  );
}

function IcMail() {
  return (
    <svg className="pf-ic pf-auth-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function IcLock() {
  return (
    <svg className="pf-ic pf-auth-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="9.5" rx="2.5" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </svg>
  );
}

function IcShield() {
  return (
    <svg className="pf-ic pf-auth-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function IcEye({ off = false }) {
  return off ? (
    <svg className="pf-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.9 10.9 0 0 1 12 20C6.5 20 2.5 15.5 1.5 12a18.5 18.5 0 0 1 5.06-6.94M9.9 4.24A10.6 10.6 0 0 1 12 4c5.5 0 9.5 4.5 10.5 8a18.5 18.5 0 0 1-3.16 4.78M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="M2 2l20 20" />
    </svg>
  ) : (
    <svg className="pf-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 12S5.5 4 12 4s10.5 8 10.5 8-4 8-10.5 8S1.5 12 1.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function IcGoogle() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z" />
    </svg>
  );
}

export default function AuthScreen({ initialMode = "login", initialError = "", onSuccess }) {
  // "login" | "register" | "forgot" | "verify" | "recovery"
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [showPw, setShowPw] = useState(false);

  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [error, setError] = useState(initialError);
  const [info, setInfo] = useState("");

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const id = setTimeout(() => setLockoutSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [lockoutSec]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  const pwStrength = evaluatePassword(password);

  function switchMode(next) {
    setMode(next);
    setError("");
    setInfo("");
    setOtpCode("");
  }

  async function handleResendVerification() {
    if (resending || resendCooldown > 0 || !email.trim()) return;
    setResending(true);
    setError("");
    setInfo("");
    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email: email.trim().toLowerCase(),
        options: {
          emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (resendErr) throw resendErr;
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setInfo("Email verifikasi baru sudah dikirim. Cek inbox atau folder spam kamu.");
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setResending(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");

    if (!isSupabaseConfigured) {
      setError("Supabase belum dikonfigurasi di server.");
      return;
    }

    if (mode === "login" && lockoutSec > 0) {
      setError(`Terlalu banyak percobaan gagal. Tunggu ${lockoutSec} detik.`);
      return;
    }

    // Mode 1: Update password setelah klik link reset
    if (mode === "recovery") {
      if (!pwStrength.valid) {
        setError("Kata sandi harus min. 8 karakter dengan huruf besar, huruf kecil, dan angka.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Konfirmasi kata sandi tidak cocok.");
        return;
      }
      setLoading(true);
      try {
        const { data, error: updErr } = await supabase.auth.updateUser({ password });
        if (updErr) throw updErr;
        if (data?.user) {
          onSuccess?.(data.user);
        } else {
          setInfo("Kata sandi berhasil diperbarui. Silakan masuk.");
          switchMode("login");
        }
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError("Masukkan alamat email yang valid.");
      return;
    }

    // Mode 2: Verifikasi OTP 6 digit setelah daftar
    if (mode === "verify") {
      const token = otpCode.replace(/\D/g, "");
      if (token.length < 6) {
        setError("Masukkan kode verifikasi 6 digit dari email kamu.");
        return;
      }
      setLoading(true);
      try {
        const { data, error: otpErr } = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token,
          type: "signup",
        });
        if (otpErr) throw otpErr;
        if (data?.user) {
          onSuccess?.(data.user);
        }
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    // Mode 3: Kirim link reset kata sandi
    if (mode === "forgot") {
      setLoading(true);
      try {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        });
        if (resetErr) throw resetErr;
        setInfo("Link reset kata sandi sudah dikirim ke email kamu. Cek inbox atau spam.");
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError("Isi kata sandi dulu.");
      return;
    }

    // Mode 4: Daftar akun baru
    if (mode === "register") {
      if (fullName.trim().length < 2) {
        setError("Isi nama lengkap minimal 2 karakter.");
        return;
      }
      if (!pwStrength.valid) {
        setError("Kata sandi harus min. 8 karakter dengan huruf besar, huruf kecil, dan angka.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Konfirmasi kata sandi tidak cocok.");
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInErr) {
          if (/email not confirmed/i.test(String(signInErr.message))) {
            setMode("verify");
            setInfo("Akunmu belum diverifikasi. Cek email untuk link atau kode 6 digit.");
            return;
          }
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          if (nextFails >= MAX_LOGIN_FAILS) {
            setLockoutSec(LOCKOUT_SECONDS);
            setFailedAttempts(0);
          }
          throw signInErr;
        }
        setFailedAttempts(0);
        if (data?.user) {
          onSuccess?.(data.user);
        }
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo:
              typeof window !== "undefined" ? window.location.origin : undefined,
          },
        });
        if (signUpErr) throw signUpErr;

        if (data?.session && data?.user) {
          onSuccess?.(data.user);
        } else {
          setMode("verify");
          setResendCooldown(RESEND_COOLDOWN_SECONDS);
          setPassword("");
          setConfirmPassword("");
          setInfo(
            "Email verifikasi sudah dikirim! Klik tautan di email kamu atau masukkan kode 6 digit di bawah."
          );
        }
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    if (oauthLoading) return;
    setError("");
    setInfo("");
    if (!isSupabaseConfigured) {
      setError("Supabase belum dikonfigurasi di server.");
      return;
    }
    setOauthLoading(true);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(mapAuthError(err));
      setOauthLoading(false);
    }
  }

  const showBack = mode === "forgot" || mode === "verify";

  const title =
    mode === "login"
      ? "Selamat datang"
      : mode === "register"
        ? "Buat akun baru"
        : mode === "verify"
          ? "Verifikasi email"
          : mode === "recovery"
            ? "Kata sandi baru"
            : "Reset kata sandi";

  const subtitle =
    mode === "login"
      ? "Masuk untuk lanjut bagi tagihan"
      : mode === "register"
        ? "Daftar gratis dan aman dengan verifikasi email"
        : mode === "verify"
          ? `Kami mengirim tautan & kode ke ${email || "email kamu"}`
          : mode === "recovery"
            ? "Buat kata sandi baru yang kuat untuk akunmu"
            : "Masukkan email akunmu untuk kirim link reset";

  return (
    <div className="pf pf-auth-page">
      <div className="pf-auth-shell">
        {/* Solid Brand Hero Panel */}
        <div className="pf-auth-hero">
          {showBack && (
            <button
              type="button"
              className="pf-auth-back"
              onClick={() => switchMode("login")}
              aria-label="Kembali ke halaman masuk"
            >
              <svg className="pf-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </button>
          )}

          <div className="pf-auth-hero-in">
            <div className="pf-auth-badge">
              <img
                src="/logo.png"
                alt="Logo Porsi"
                width={54}
                height={54}
                className="pf-auth-logo"
              />
            </div>

            <span className="pf-wm pf-auth-wm" aria-label="Porsi">
              <span>P</span>
              <svg className="pf-wm-o" viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="3" />
                <circle fill="#FFB14A" cx="10" cy="10" r="3.4" />
              </svg>
              <span>R</span>
              <span>S</span>
              <span>I</span>
            </span>

            <p className="pf-auth-brand-tag">Makan bareng. Bayar sesuai porsi.</p>
          </div>

          <svg
            className="pf-auth-wave"
            viewBox="0 0 400 44"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0,18 C95,48 275,-6 400,22 L400,44 L0,44 Z" fill="#FFFFFF" />
          </svg>
        </div>

        {/* Clean White Form Area */}
        <div className="pf-auth-body">
          <div className="pf-auth-head">
            <h1 className="pf-auth-title">{title}</h1>
            <p className="pf-auth-sub">{subtitle}</p>
          </div>

          <form className="pf-auth-form" onSubmit={handleSubmit} noValidate>
            {mode === "register" && (
              <div className="pf-auth-field">
                <IcUser />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  maxLength={40}
                  placeholder="Nama lengkap"
                  aria-label="Nama lengkap"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    setError("");
                  }}
                />
              </div>
            )}

            {mode !== "recovery" && (
              <div className="pf-auth-field">
                <IcMail />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Alamat email"
                  aria-label="Alamat email"
                  value={email}
                  readOnly={mode === "verify"}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                  }}
                />
              </div>
            )}

            {mode === "verify" && (
              <div className="pf-auth-field">
                <IcShield />
                <input
                  id="auth-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  placeholder="Kode verifikasi 6 digit"
                  aria-label="Kode verifikasi 6 digit"
                  value={otpCode}
                  onChange={(e) => {
                    setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 8));
                    setError("");
                  }}
                />
              </div>
            )}

            {(mode === "login" || mode === "register" || mode === "recovery") && (
              <div className="pf-auth-field">
                <IcLock />
                <input
                  id="auth-pw"
                  type={showPw ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder={
                    mode === "login"
                      ? "Kata sandi"
                      : mode === "recovery"
                        ? "Kata sandi baru (min. 8 karakter)"
                        : "Kata sandi (min. 8 karakter)"
                  }
                  aria-label="Kata sandi"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                />
                <button
                  type="button"
                  className="pf-pw-eye"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                >
                  <IcEye off={showPw} />
                </button>
              </div>
            )}

            {(mode === "register" || mode === "recovery") && password.length > 0 && (
              <div className="pf-pw-meter" aria-live="polite">
                <div className="pf-pw-bars">
                  {[1, 2, 3, 4].map((step) => (
                    <span
                      key={step}
                      className={
                        pwStrength.level >= step ? `pf-lv-${pwStrength.level}` : ""
                      }
                    />
                  ))}
                </div>
                <div className="pf-pw-meta">
                  <span>Kekuatan: <b>{pwStrength.label}</b></span>
                  <div className="pf-pw-rules">
                    <span className={pwStrength.checks.len ? "pf-ok" : ""}>8+ huruf</span>
                    <span className={pwStrength.checks.upper && pwStrength.checks.lower ? "pf-ok" : ""}>
                      Aa
                    </span>
                    <span className={pwStrength.checks.num ? "pf-ok" : ""}>123</span>
                  </div>
                </div>
              </div>
            )}

            {(mode === "register" || mode === "recovery") && (
              <div className="pf-auth-field">
                <IcLock />
                <input
                  id="auth-pw2"
                  type={showPw ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Konfirmasi kata sandi"
                  aria-label="Konfirmasi kata sandi"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError("");
                  }}
                />
              </div>
            )}

            {mode === "login" && (
              <div className="pf-auth-forgot-row">
                <button
                  type="button"
                  className="pf-auth-forgot"
                  onClick={() => switchMode("forgot")}
                >
                  Lupa kata sandi?
                </button>
              </div>
            )}

            {error && (
              <p className="pf-auth-alert pf-bad" role="alert">
                {error}
              </p>
            )}

            {info && (
              <p className="pf-auth-alert pf-ok" role="status">
                {info}
              </p>
            )}

            <button
              type="submit"
              className="pf-auth-cta"
              disabled={loading || (mode === "login" && lockoutSec > 0)}
            >
              {mode === "login" && lockoutSec > 0
                ? `Tunggu ${lockoutSec} detik...`
                : loading
                  ? "Memproses..."
                  : mode === "login"
                    ? "Masuk"
                    : mode === "register"
                      ? "Daftar"
                      : mode === "verify"
                        ? "Verifikasi & Masuk"
                        : mode === "recovery"
                          ? "Simpan kata sandi baru"
                          : "Kirim link reset"}
            </button>
          </form>

          {mode === "verify" && (
            <div className="pf-verify-actions">
              <button
                type="button"
                className="pf-auth-forgot"
                onClick={handleResendVerification}
                disabled={resending || resendCooldown > 0}
              >
                {resending
                  ? "Mengirim ulang..."
                  : resendCooldown > 0
                    ? `Kirim ulang email (${resendCooldown}d)`
                    : "Kirim ulang email verifikasi"}
              </button>
            </div>
          )}

          {(mode === "login" || mode === "register") && (
            <>
              <div className="pf-auth-div">
                <span>atau lanjutkan dengan</span>
              </div>

              <button
                type="button"
                className="pf-auth-social pf-auth-social-full"
                onClick={handleGoogle}
                disabled={oauthLoading}
              >
                <IcGoogle />
                <span>{oauthLoading ? "Menghubungkan..." : "Lanjutkan dengan Google"}</span>
              </button>
            </>
          )}

          {mode !== "recovery" && (
            <p className="pf-auth-foot">
              {mode === "login" ? (
                <>
                  Belum punya akun?{" "}
                  <button type="button" onClick={() => switchMode("register")}>
                    Daftar
                  </button>
                </>
              ) : (
                <>
                  Sudah punya akun?{" "}
                  <button type="button" onClick={() => switchMode("login")}>
                    Masuk
                  </button>
                </>
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
