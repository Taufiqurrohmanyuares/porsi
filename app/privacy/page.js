import Link from "next/link";
import "../porsi.css";

export const metadata = {
  title: "Kebijakan Privasi — Porsi",
  description: "Kebijakan privasi dan pengelolaan data pengguna aplikasi Porsi.",
};

export default function PrivacyPage() {
  return (
    <div className="pf">
      <div className="pf-app">
        <header className="pf-top">
          <Link href="/" className="pf-brand" aria-label="Kembali ke Porsi">
            <img
              src="/logo.png"
              alt=""
              width={30}
              height={30}
              className="pf-logo-ic"
              aria-hidden="true"
            />
            <span className="pf-wm" aria-hidden="true">
              <span>P</span>
              <svg className="pf-wm-o" viewBox="0 0 20 20">
                <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="3" />
                <circle className="pf-lgf" cx="10" cy="10" r="3.2" />
              </svg>
              <span>R</span>
              <span>S</span>
              <span>I</span>
            </span>
          </Link>
          <Link href="/" className="pf-btn pf-btn-ghost" style={{ minHeight: 38, fontSize: 13.5 }}>
            Kembali
          </Link>
        </header>

        <main className="pf-body">
          <div className="pf-panel" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <h1 className="pf-h1">Kebijakan Privasi</h1>
              <p className="pf-sub">Terakhir diperbarui: Desember 2026</p>
            </div>

            <section>
              <h2 className="pf-h2">1. Data yang Kami Kumpulkan</h2>
              <p className="pf-sub">
                Porsi hanya mengumpulkan data yang dibutuhkan agar fitur bagi tagihan berjalan:
                nama dan alamat email akun (saat kamu mendaftar atau masuk dengan Google), serta
                daftar item, peserta, dan rincian tagihan yang kamu buat.
              </p>
            </section>

            <section>
              <h2 className="pf-h2">2. Penggunaan Kamera &amp; Foto Struk</h2>
              <p className="pf-sub">
                Izin kamera dan galeri hanya digunakan saat kamu memilih fitur Scan Struk. Foto
                struk dikirim sementara ke layanan AI (Google Gemini) untuk membaca nama item dan
                harga, dan tidak disimpan secara permanen di server kami.
              </p>
            </section>

            <section>
              <h2 className="pf-h2">3. Penyimpanan Lokal &amp; Keamanan</h2>
              <p className="pf-sub">
                Riwayat tagihan terakhir dan info rekening transfer (jika kamu isi) disimpan secara
                lokal di perangkat kamu (`localStorage`). Data sesi tagihan dan autentikasi dikelola
                melalui infrastruktur Supabase dengan enkripsi HTTPS.
              </p>
            </section>

            <section>
              <h2 className="pf-h2">4. Hak Pengguna &amp; Penghapusan Data</h2>
              <p className="pf-sub">
                Kamu dapat menghapus riwayat tagihan lokal dan info transfer kapan saja langsung dari
                aplikasi, serta keluar dari akun melalui menu Akun. Untuk permintaan penghapusan akun
                permanen, hubungi pengelola aplikasi Porsi.
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
