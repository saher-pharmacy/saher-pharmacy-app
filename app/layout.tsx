import "./globals.css";
export const metadata = { title: "ساهر صيدليتي — ساهر على نواقصك وصلاحيتك", description: "متابعة نواقص وصلاحية الصيدلية، حضور ورواتب ونسب ربح" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
