export default function manifest() {
  return {
    id: "/",
    name: "Porsi — Bagi Tagihan",
    short_name: "Porsi",
    description: "Foto struk, tandai pesanan, bagi tagihan otomatis sesuai porsi.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F0EFFA",
    theme_color: "#16142E",
    lang: "id",
    categories: ["finance", "utilities", "food"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
