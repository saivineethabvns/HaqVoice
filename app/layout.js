import "./globals.css";
import { LangProvider } from "./lang";
import { WorkerProvider } from "./worker";
import { AssistProvider } from "./assist";
import { Header, Footer, BottomNav } from "./header";
import { VoiceNav } from "./voicenav";

export const metadata = {
  title: "HaqVoice — voice wage record",
  description: "Voice-first, two-sided wage record for daily-wage workers (Hindi, Telugu, English)",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#142344" };

export default function RootLayout({ children }) {
  return (
    <html lang="hi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Noto+Sans+Telugu:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>
        <LangProvider>
          <WorkerProvider>
            <AssistProvider>
              <Header />
              <main>{children}</main>
              <Footer />
              <BottomNav />
              <VoiceNav />
            </AssistProvider>
          </WorkerProvider>
        </LangProvider>
      </body>
    </html>
  );
}
