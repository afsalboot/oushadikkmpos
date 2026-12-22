import "./globals.css";
import localFont from "next/font/local";
import { Hanken_Grotesk } from "next/font/google";
import { Toaster } from "sonner";
import NumberInputDefaults from "@/components/NumberInputDefaults";
import ModalTooltipEnhancer from "@/components/ModalTooltipEnhancer";
import PremiumSelects from "@/components/PremiumSelects";
import DatePickerEnhancer from "@/components/DatePickerEnhancer";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import PurchaseBarcodeHost from "@/components/barcode/PurchaseBarcodeHost";

const oushadhiDisplay = localFont({
  src: "../../public/fonts/UncialAntiqua-Regular.ttf",
  weight: "400",
  variable: "--font-oushadhi",
  display: "swap",
});

const uiFont = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-ui",
  display: "swap",
});

export const viewport = { themeColor: "#0d2a1d" };

export const metadata = {
  title: "Oushadhi POS",
  description: "Point of sale and inventory management for Ayurvedic retail",
  applicationName: "Oushadhi POS",
  appleWebApp: {
    capable: true,
    title: "Oushadhi POS",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
};
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${oushadhiDisplay.variable} ${uiFont.variable}`}>
        <NumberInputDefaults />
        <ModalTooltipEnhancer />
        <PremiumSelects />
        <DatePickerEnhancer />
        <PurchaseBarcodeHost />
        <ConfirmProvider>{children}</ConfirmProvider>
        <Toaster richColors closeButton position="top-center" toastOptions={{ className: "oushadi-toast" }} />
      </body>
    </html>
  );
}
