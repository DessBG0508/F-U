"use client";

/**
 * AUDITORÍA A5 — ThemeProvider montado (next-themes).
 * Los tokens `.dark` de globals.css (A4) ahora son alcanzables; el tema
 * por defecto es LIGHT (diseño de marca F&U) sin toggle de usuario aún.
 */
import { ThemeProvider as NextThemesProvider } from "next-themes";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
