import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Amirreza Alasti | AI Engineer · Agentic Systems · LLM Agents",
  description:
    "Portfolio of Amirreza Alasti: AI Engineer focused on agentic LLM systems, M.Sc. Computer Engineering (1.0) from Leibniz University Hannover, incoming Ph.D. researcher at the L3S Research Center.",
  verification: {
    google: "HMFW3O-QOxy3BShl0tZ96OSKEqWylnbRUinncGLwA-s",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          storageKey="amirrezaalasti-theme"
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
