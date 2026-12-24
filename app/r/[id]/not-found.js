import Link from "next/link";
import "../../porsi.css";

export const metadata = {
  title: "Tagihan tidak ditemukan — Porsi",
};

export default function ReceiptNotFound() {
  return (
    <div className="pf">
      <div className="pf-app">
        <header className="pf-top">
          <Link href="/" className="pf-brand" aria-label="Porsi">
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
        </header>

        <main className="pf-nf">
          <div className="pf-nf-ic" aria-hidden="true">
            <svg
              className="pf-ic"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
              <path d="M9 8h6M9 12h6" />
            </svg>
          </div>
          <h1 className="pf-h1">Tagihan tidak ditemukan</h1>
          <p>
            Link ini mungkin salah ketik, atau sesinya sudah dihapus. Mulai tagihan baru saja.
          </p>
          <Link href="/" className="pf-btn pf-btn-primary">
            Buat tagihan baru
          </Link>
        </main>
      </div>
    </div>
  );
}
