import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Raleway } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/core/theme-provider';
import { Toaster } from '@/components/ui/sonner';

const raleway = Raleway({ subsets: ['latin'], variable: '--font-sans' });

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Qube',
  description: 'Quick Unified Block Engine, game servers made easy',
};

/** viewport-fit=cover macht env(safe-area-inset-*) für die untere Leiste nutzbar. */
export const viewport: Viewport = { viewportFit: 'cover' };

/** Mobile Toasts über der unteren Navigationsleiste. */
const TOAST_MOBILE_OFFSET = { bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={raleway.variable}>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
          <Toaster mobileOffset={TOAST_MOBILE_OFFSET} />
        </ThemeProvider>
      </body>
    </html>
  );
}
