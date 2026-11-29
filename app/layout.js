import "./globals.css";
import { LangProvider } from "./lang";
import { Header, Footer } from "./header";

export const metadata = {
  title: "HaqVoice — voice wage ledger",
  description: "Voice-first, two-sided wage ledger for daily-wage workers (Hindi, Telugu, English)",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#14213d" };

export default function RootLayout({ children }) {
  return (
    <html lang="hi">
      <body>
        <LangProvider>
          <Header />
          <main>{children}</main>
          <Footer />
        </LangProvider>
      </body>
    </html>
  );
}
