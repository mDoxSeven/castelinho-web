import type { Metadata } from "next";
import "./globals.css";
import "./brand.css";
import "./customer.css";
import './chat.css';
import './menu-photos.css';

export const metadata: Metadata = {
  title: "Castelinho Pizzaria | Peça do seu jeito",
  description: "Conheça o cardápio da Pizzaria Castelinho. Monte sua pizza, escolha suas bebidas e acompanhe seu pedido.",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
