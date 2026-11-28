"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  type BannerPublic,
  type SiteSettings,
} from "@/lib/settings";

/** Cuenta bancaria pública (tabla payment_methods, vista cliente). */
export type PaymentAccountPublic = {
  id: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  clabe: string;
  swift: string;
  instructions: string;
  displayOrder: number;
};

const EMPTY_ACCOUNTS: PaymentAccountPublic[] = [];
const EMPTY_BANNERS: BannerPublic[] = [];

/** Intervalo de sondeo: los cambios del panel se ven en vivo ≤ 30 s. */
const LIVE_POLL_MS = 30_000;

const AccountsContext = createContext<PaymentAccountPublic[]>(EMPTY_ACCOUNTS);
const BannersContext = createContext<BannerPublic[]>(EMPTY_BANNERS);
const SettingsContext = createContext<SiteSettings>(DEFAULT_SETTINGS);

/**
 * Proveedor de la configuración editable del sitio.
 * El layout la lee en el servidor y cualquier componente cliente puede
 * consumirla con `useSettings()`; el panel admin la refresca con
 * `useRefreshSettings()`. Además transporta las cuentas bancarias activas
 * (pagos) y los banners activos (por ventana de fechas), y SONDEA
 * /api/settings cada 30 s para que el sitio se actualice en vivo sin deploy.
 */
export function SettingsProvider({
  initial,
  initialAccounts = EMPTY_ACCOUNTS,
  initialBanners = EMPTY_BANNERS,
  children,
}: {
  initial: SiteSettings;
  initialAccounts?: PaymentAccountPublic[];
  initialBanners?: BannerPublic[];
  children: React.ReactNode;
}) {
  const [settings, setSettings] = useState<SiteSettings>(initial);
  const [accounts, setAccounts] = useState<PaymentAccountPublic[]>(initialAccounts);
  const [banners, setBanners] = useState<BannerPublic[]>(initialBanners);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.ok && json.settings) {
        const next = mergeSettings(json.settings);
        setSettings((prev) =>
          JSON.stringify(prev) === JSON.stringify(next) ? prev : next
        );
        if (Array.isArray(json.paymentAccounts)) {
          setAccounts(json.paymentAccounts as PaymentAccountPublic[]);
        }
        if (Array.isArray(json.banners)) {
          setBanners(json.banners as BannerPublic[]);
        }
      }
    } catch {
      /* silencioso: se conserva la configuración actual */
    } finally {
      inFlight.current = false;
    }
  }, []);

  /* Sondeo en vivo (30 s) — pausado cuando la pestaña está oculta. */
  useEffect(() => {
    const tick = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void refresh();
      }
    };
    const id = window.setInterval(tick, LIVE_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return (
    <SettingsContext.Provider value={settings}>
      <BannersContext.Provider value={banners}>
        <AccountsContext.Provider value={accounts}>
          <SettingsRefresher.Provider value={refresh}>
            {children}
          </SettingsRefresher.Provider>
        </AccountsContext.Provider>
      </BannersContext.Provider>
    </SettingsContext.Provider>
  );
}

/**
 * Overrides de los contextos para la VISTA PREVIA del panel admin:
 * renderiza las secciones reales del inicio con el borrador del editor,
 * sin sondeo ni cuentas bancarias.
 */
export function PreviewSettingsProvider({
  settings,
  banners = EMPTY_BANNERS,
  children,
}: {
  settings: SiteSettings;
  banners?: BannerPublic[];
  children: React.ReactNode;
}) {
  return (
    <SettingsContext.Provider value={settings}>
      <BannersContext.Provider value={banners}>
        <AccountsContext.Provider value={EMPTY_ACCOUNTS}>
          <SettingsRefresher.Provider value={async () => {}}>
            {children}
          </SettingsRefresher.Provider>
        </AccountsContext.Provider>
      </BannersContext.Provider>
    </SettingsContext.Provider>
  );
}

const SettingsRefresher = createContext<() => Promise<void>>(
  async () => {}
);

export function useSettings(): SiteSettings {
  return useContext(SettingsContext);
}

export function usePaymentAccounts(): PaymentAccountPublic[] {
  return useContext(AccountsContext);
}

export function useBanners(): BannerPublic[] {
  return useContext(BannersContext);
}

export function useRefreshSettings(): () => Promise<void> {
  return useContext(SettingsRefresher);
}
