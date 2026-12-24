export default function manifest() {
  return {
    name: "Porsi — Bagi Tagihan",
    short_name: "Porsi",
    description: "Foto struk, tandai pesanan, bagi tagihan otomatis sesuai porsi.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F0EFFA",
    theme_color: "#F0EFFA",
    lang: "id",
    icons: [
      {
        src: "/logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
    ],
  };
}
