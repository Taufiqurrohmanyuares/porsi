import "./globals.css";
import PwaRegister from "./components/PwaRegister";

export const metadata = {
  title: "Porsi — Bagi tagihan sesuai porsi",
  description:
    "Foto struk, tandai siapa pesan apa, dan Porsi hitung siapa bayar berapa, lengkap dengan pajak, service, dan diskon.",
  applicationName: "Porsi",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Porsi",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#F0EFFA",
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=DM+Mono:wght@400;500&family=IBM+Plex+Mono:wght@400;500&family=Outfit:wght@500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
