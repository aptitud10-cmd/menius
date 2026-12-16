'use client';

// Pago dentro de la tienda (tanda 4, opción B). Un solo módulo para el checkout
// y para la hoja de reintento del seguimiento:
// - Apple Pay: la hoja de Apple Pay de stripe.paymentRequest (la que cobró en
//   prod antes de la tanda 4) con el botón que dibuja el propio iPhone/Mac
//   (-apple-pay-button de WebKit). Se decide al instante con canMakePayment():
//   no espera a que el botón de Stripe aparezca (en Chrome del iPhone no aparecía).
// - Google Pay / Link: Express Checkout Element de Stripe (el botón clásico de
//   Stripe ya no existe en Stripe.js `endive`). El botón lo dibujan Google y Stripe.
// - Tarjeta: Payment Element de Stripe con los colores de la tienda. La tarjeta
//   va directo de un iframe de Stripe a Stripe; MENIUS nunca la ve.
// - Intent diferido: los campos se muestran antes de que exista el cobro; al
//   pagar se crea el pedido (si hace falta), /api/payments/intent da el cobro
//   y stripe.confirmPayment lo confirma (3D Secure en una ventana de Stripe
//   encima de la tienda).
// Dos grupos de Elements (uno para cada cosa): así `elements.submit()` del
// botón de Google Pay no valida los campos de tarjeta vacíos, ni al revés.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
// /pure: Stripe.js (1.2 MB) se descarga solo cuando se llama a loadStripe, es
// decir cuando hay que cobrar. Importado de '@stripe/stripe-js' a secas, el
// solo import lo inyectaba en cada página que trae este módulo (el seguimiento
// de un pedido ya pagado lo bajaba igual).
import { loadStripe } from '@stripe/stripe-js/pure';
import type {
  Appearance,
  PaymentRequest,
  Stripe,
  StripeElements,
  StripeElementsOptionsMode,
  StripeExpressCheckoutElement,
  StripePaymentElement,
} from '@stripe/stripe-js';
import { CreditCard, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IN_STORE_PAYMENT_METHOD_TYPES } from '@/lib/payments/in-store';
import styles from './stripe-pay.module.css';

export type WalletKind = 'applePay' | 'googlePay' | 'link';
export type PayChoice = 'wallet' | 'card';

/** Lo que devuelve quien arranca el cobro (crear pedido + /api/payments/intent). */
export type PayStart =
  | { kind: 'secret'; clientSecret: string; returnUrl: string; amountCents?: number }
  | { kind: 'paid' }
  | { kind: 'redirect'; url: string }
  | { kind: 'error'; message: string };

export type CardPayResult = { ok: true } | { ok: false; message: string } | { ok: 'redirect' };

/** Verde MENIUS (globals.css --color-brand-500) cuando la tienda no eligió color. */
export const MENIUS_ACCENT = '#05c8a7';

// Un Stripe.js por cuenta de restaurante (direct charges): el cobro vive en esa
// cuenta y Apple Pay solo aparece si el dominio está registrado en ella.
const stripeByAccount = new Map<string, Promise<Stripe | null>>();
function stripeFor(account: string): Promise<Stripe | null> | null {
  const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!pk || !account) return null;
  let p = stripeByAccount.get(account);
  if (!p) {
    p = loadStripe(pk, { stripeAccount: account });
    p.catch(() => {});
    stripeByAccount.set(account, p);
  }
  return p;
}

/** Campos de Stripe con el look de la tienda: grises claros, esquinas de 12 px y el color elegido. */
function appearanceFor(accent: string): Appearance {
  return {
    theme: 'stripe',
    variables: {
      colorPrimary: accent,
      colorBackground: '#ffffff',
      colorText: '#111114',
      colorTextSecondary: '#6b6b74',
      colorTextPlaceholder: '#9a9aa2',
      colorDanger: '#c4321b',
      // La letra del sistema (SF en iPhone): Inter no se puede cargar dentro
      // del iframe de Stripe sin abrir la CSP a otro dominio.
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      // 16 px: con menos, iOS hace zoom al tocar el campo.
      fontSizeBase: '16px',
      borderRadius: '12px',
      spacingUnit: '4px',
    },
    rules: {
      '.Input': { backgroundColor: '#f5f5f8', border: '1px solid #f5f5f8', boxShadow: 'none', padding: '13px 14px' },
      '.Input:focus': { borderColor: accent, boxShadow: `0 0 0 1px ${accent}` },
      '.Input--invalid': { borderColor: '#c4321b', boxShadow: '0 0 0 1px #c4321b', color: '#111114' },
      '.Label': { color: '#4f4f57', fontSize: '13px', fontWeight: '500' },
      '.Error': { fontSize: '13px' },
    },
  };
}

function texts(locale: 'es' | 'en') {
  const en = locale === 'en';
  return {
    failed: en ? "The payment didn't go through. Try again or use another card." : 'El pago no se completó. Inténtalo de nuevo o usa otra tarjeta.',
    network: en ? 'Connection error. Check your internet and try again.' : 'Error de conexión. Revisa tu internet e inténtalo de nuevo.',
    totalChanged: (total: string) =>
      en ? `Your total is now ${total}. Tap the button again to pay it.` : `Tu total ahora es ${total}. Vuelve a tocar el botón para pagarlo.`,
  };
}

export interface StripePayOptions {
  /** false = no carga nada (efectivo, Colombia, respaldo con página de Stripe). */
  enabled: boolean;
  stripeAccount: string;
  /** País de la cuenta Stripe (US, MX…): Apple Pay lo exige. */
  country: string;
  /** Total en unidades (12.99). */
  amount: number;
  currency: string;
  /** Color de la tienda (hex). */
  accent: string;
  locale: 'es' | 'en';
  /** Nombre en la hoja de Apple/Google Pay. */
  label: string;
  /** Antes de abrir Apple/Google Pay (≤1 s, síncrono): false = no se abre. */
  canStartWallet: () => boolean;
  /** Crea el pedido si hace falta y pide el cobro al servidor. */
  start: (payerEmail: string | null) => Promise<PayStart>;
  /** Cobro con Apple/Google Pay/Link hecho. */
  onWalletPaid: () => void;
  onWalletError: (message: string) => void;
  /** La hoja de Apple/Google Pay está abierta o cobrando. */
  onWalletBusy?: (busy: boolean) => void;
}

export interface StripePay {
  /** Ya se sabe si hay Apple Pay / Google Pay / Link en este dispositivo. */
  detected: boolean;
  wallet: WalletKind | null;
  choice: PayChoice;
  setChoice: (c: PayChoice) => void;
  /** Los campos de tarjeta ya se dibujaron. */
  cardReady: boolean;
  /** Stripe.js no cargó (bloqueado, sin red): se ofrece la página de Stripe. */
  failed: boolean;
  cardRef: (node: HTMLElement | null) => void;
  walletRef: (node: HTMLElement | null) => void;
  /** Hay un botón de wallet probándose (montado e invisible) hasta que Stripe confirme que se dibuja. */
  walletMount: boolean;
  /** Apple Pay va por la hoja de paymentRequest (botón dibujado por WebKit). */
  walletSheet: boolean;
  /** Abre la hoja de Apple Pay. Llamar directo desde el toque. */
  openWalletSheet: () => void;
  /** Líneas del panel ?diag=pay (vacío si no se pidió). */
  diag: string[];
  /** Valida la tarjeta, arranca el cobro y lo confirma (3D Secure incluido). */
  payWithCard: (billing?: { name?: string; email?: string; phone?: string }) => Promise<CardPayResult>;
}

export function useStripePay(o: StripePayOptions): StripePay {
  const [detected, setDetected] = useState(false);
  const [wallet, setWallet] = useState<WalletKind | null>(null);
  // Wallet que dice el navegador (paymentRequest) pero que el botón oficial
  // todavía no confirmó: se monta invisible y solo pasa a `wallet` si se dibuja.
  const [walletCandidate, setWalletCandidate] = useState<WalletKind | null>(null);
  const [walletSheet, setWalletSheet] = useState(false);
  const [choice, setChoice] = useState<PayChoice>('card');
  const [cardReady, setCardReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cardNode, setCardNode] = useState<HTMLElement | null>(null);
  const [walletNode, setWalletNode] = useState<HTMLElement | null>(null);
  const [generation, setGeneration] = useState(0);
  // ?diag=pay: muestra en pantalla qué contestan el teléfono y Stripe sobre
  // Apple Pay / Google Pay / Link (para revisarlo en un teléfono real). Solo
  // sí/no y eventos: ningún dato del cliente.
  const [diagLines, setDiagLines] = useState<string[]>([]);

  const stripeRef = useRef<Stripe | null>(null);
  const cardEls = useRef<StripeElements | null>(null);
  const walletEls = useRef<StripeElements | null>(null);
  const pe = useRef<StripePaymentElement | null>(null);
  const ece = useRef<StripeExpressCheckoutElement | null>(null);
  // Hoja de Apple Pay y el monto que muestra.
  const prRef = useRef<PaymentRequest | null>(null);
  // prCentsRef = el total que muestra la hoja; prTargetRef = el que debería
  // mostrar. Solo se igualan cuando update() funciona (con la hoja abierta falla).
  const prCentsRef = useRef(0);
  const prTargetRef = useRef(0);
  // Hay un cobro de Apple Pay en curso (desde que el cliente autorizó en la hoja).
  const prChargingRef = useRef(false);
  const syncSheet = useCallback(() => {
    const sheet = prRef.current;
    if (!sheet || prCentsRef.current === prTargetRef.current) return;
    try {
      sheet.update({ total: { label: cb.current.label, amount: prTargetRef.current } });
      prCentsRef.current = prTargetRef.current;
    } catch { /* hoja abierta: se reintenta al cerrar o al volver a abrir */ }
  }, []);

  const cb = useRef(o);
  cb.current = o;
  // Mínimo de Stripe en USD: 50 centavos. Elements no acepta 0 (carrito vacío).
  const cents = Math.max(50, Math.round(o.amount * 100));
  const centsRef = useRef(cents);
  centsRef.current = cents;
  // Monto que tiene ahora el botón de Google Pay/Link (el que ve el cliente en la hoja).
  const walletCentsRef = useRef(cents);

  const currency = (o.currency || 'usd').toLowerCase();

  useEffect(() => {
    if (!o.enabled || !o.stripeAccount) return;
    const promise = stripeFor(o.stripeAccount);
    if (!promise) {
      setFailed(true);
      return;
    }
    let off = false;
    let stopWalletTimer = () => {};
    const diagOn = new URLSearchParams(window.location.search).get('diag') === 'pay';
    const t0 = performance.now();
    const diag = (m: string) => {
      if (!diagOn || off) return;
      const line = `${((performance.now() - t0) / 1000).toFixed(1)}s ${m}`;
      setDiagLines((l) => [...l, line]);
    };
    diag(navigator.userAgent);
    const setBusy = (b: boolean) => cb.current.onWalletBusy?.(b);

    promise
      .then(async (s) => {
        if (off) return;
        if (!s) {
          setFailed(true);
          return;
        }
        stripeRef.current = s;
        const base: StripeElementsOptionsMode = {
          mode: 'payment',
          amount: centsRef.current,
          currency,
          allowedPaymentMethodTypes: [...IN_STORE_PAYMENT_METHOD_TYPES],
          appearance: appearanceFor(cb.current.accent),
          locale: cb.current.locale,
        };

        const cardGroup = s.elements(base);
        const paymentEl = cardGroup.create('payment', {
          layout: { type: 'tabs' },
          // Apple/Google Pay y Link van en su propio botón (abajo), no acá.
          wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
          terms: { card: 'never' },
        });
        paymentEl.on('ready', () => { if (!off) setCardReady(true); });
        // Si el cliente ya empezó con la tarjeta, Apple/Google Pay no le cambia la elección.
        let cardTouched = false;
        paymentEl.on('focus', () => { cardTouched = true; });
        paymentEl.on('loaderror', () => { if (!off) setFailed(true); });
        cardEls.current = cardGroup;
        pe.current = paymentEl;

        // Un solo botón rápido: Apple Pay o Google Pay; si no hay ninguno, Link.
        let kind: WalletKind | null = null;
        let pr: PaymentRequest | null = null;
        // El total con que nace la hoja: el de la página puede cambiar mientras
        // canMakePayment() espera (llega la cotización del servidor).
        const sheetCents = centsRef.current;
        try {
          pr = s.paymentRequest({
            country: (cb.current.country || 'US').toUpperCase(),
            currency,
            total: { label: cb.current.label, amount: sheetCents },
            // Recibo y avisos: si el cliente no escribió su email, el de Apple Pay.
            requestPayerEmail: true,
          });
          const r = await pr.canMakePayment();
          diag(`paymentRequest: ${JSON.stringify(r)}`);
          kind = r?.applePay ? 'applePay' : r?.googlePay ? 'googlePay' : r?.link ? 'link' : null;
        } catch (e) {
          diag(`paymentRequest error: ${e instanceof Error ? e.message : String(e)}`);
          kind = null;
        }
        if (off) return;

        // Apple Pay: la hoja de Apple Pay, el mismo flujo que cobró en prod antes
        // de la tanda 4. Sale ya, sin pasar por el botón de Stripe.
        if (kind === 'applePay' && pr) {
          const sheet = pr;
          prRef.current = sheet;
          prCentsRef.current = sheetCents;
          prTargetRef.current = centsRef.current;
          syncSheet();
          // Cerrar la hoja sin pagar no toca "ocupado": solo se marca cuando el
          // cliente autoriza (paymentmethod). Así, si Apple corta la sesión sin
          // avisar `cancel` (falla la validación, sin red), nada queda trabado.
          // Si Apple la cierra a mitad de un cobro, el cobro sigue mandando.
          sheet.on('cancel', () => {
            if (off || prChargingRef.current) return;
            syncSheet();
          });
          sheet.on('paymentmethod', async (ev) => {
            if (off || prChargingRef.current) {
              ev.complete('fail');
              return;
            }
            prChargingRef.current = true;
            setBusy(true);
            const t = texts(cb.current.locale);
            const fail = (msg: string) => {
              setBusy(false);
              cb.current.onWalletError(msg);
            };
            try {
              const st = await cb.current.start(ev.payerEmail ?? null);
              if (st.kind === 'paid') {
                // Ya estaba cobrado: no se cobra otra vez.
                ev.complete('success');
                setBusy(false);
                cb.current.onWalletPaid();
                return;
              }
              if (st.kind === 'error') {
                ev.complete('fail');
                fail(st.message);
                return;
              }
              if (st.kind === 'redirect') {
                ev.complete('fail');
                window.location.href = st.url;
                return;
              }
              // Mismo criterio que el botón de Stripe: no se cobra un total
              // distinto del que el cliente autorizó en la hoja.
              if (st.amountCents && st.amountCents !== prCentsRef.current) {
                ev.complete('fail');
                prTargetRef.current = st.amountCents;
                syncSheet();
                fail(t.totalChanged(new Intl.NumberFormat(cb.current.locale === 'en' ? 'en-US' : 'es-MX', { style: 'currency', currency: currency.toUpperCase() }).format(st.amountCents / 100)));
                return;
              }
              const { error, paymentIntent } = await s.confirmCardPayment(
                st.clientSecret,
                { payment_method: ev.paymentMethod.id },
                { handleActions: false },
              );
              if (error) {
                ev.complete('fail');
                fail(error.message ?? t.failed);
                return;
              }
              // La hoja se cierra antes de que pueda salir 3D Secure.
              ev.complete('success');
              if (paymentIntent?.status === 'requires_action') {
                const { error: actionError } = await s.confirmCardPayment(st.clientSecret);
                if (actionError) {
                  fail(actionError.message ?? t.failed);
                  return;
                }
              }
              setBusy(false);
              cb.current.onWalletPaid();
            } catch {
              try { ev.complete('fail'); } catch { /* la hoja ya cerró */ }
              fail(t.network);
            } finally {
              prChargingRef.current = false;
            }
          });
          setWallet('applePay');
          setWalletSheet(true);
          if (!cardTouched) setChoice('wallet');
        }

        // Google Pay / Link: el botón oficial de Stripe (ECE). Fuera de Apple se
        // prueba SIEMPRE Google Pay, aunque paymentRequest diga que no: en Chrome
        // de Android ese detector viejo puede decir que no con una tarjeta en
        // Google Wallet. El botón se monta invisible y solo sale si Stripe
        // confirma que se dibuja (o se descarta a los 8 s).
        const eceKind: WalletKind | null = kind === 'applePay' ? null : (kind ?? 'googlePay');
        if (eceKind) {
          const walletGroup = s.elements(base);
          walletCentsRef.current = base.amount ?? centsRef.current;
          const fast = eceKind === 'link'
            ? { applePay: 'never' as const, googlePay: 'never' as const, link: 'auto' as const }
            // 'always' si el teléfono ya confirmó Google Pay (con 'auto' Stripe
            // a veces lo esconde); si no, 'auto': que Stripe decida.
            : { applePay: 'never' as const, googlePay: kind === 'googlePay' ? 'always' as const : 'auto' as const, link: 'never' as const };
          const express = walletGroup.create('expressCheckout', {
            paymentMethods: { ...fast, amazonPay: 'never', paypal: 'never', klarna: 'never' },
            buttonType: { googlePay: 'plain' },
            buttonTheme: { googlePay: 'black' },
            buttonHeight: 52,
            // Sin overflow: 'never': junto con maxRows: 1 el botón de Stripe no
            // carga ni avisa nada (sin ready ni loaderror) y Google Pay/Link
            // nunca salían. Con un solo wallet activo no hay menú que esconder.
            layout: { maxColumns: 1, maxRows: 1 },
            // Recibo y avisos: si el cliente no escribió su email, el del wallet.
            emailRequired: true,
          });
          // La opción aparece cuando el botón confirma que ESE wallet se
          // muestra; si no confirma (o no responde en 8 s), queda tarjeta.
          const confirmKind = eceKind;
          let settled = false;
          const notShown = () => setWalletCandidate(null);
          const giveUp = window.setTimeout(() => {
            settled = true;
            diag('ece: 8 s sin confirmar → tarjeta');
            if (!off) notShown();
          }, 8000);
          stopWalletTimer = () => window.clearTimeout(giveUp);
          const shown = () => {
            if (off || settled) return;
            settled = true;
            window.clearTimeout(giveUp);
            diag(`ece: se muestra ${confirmKind}`);
            setWalletCandidate(null);
            setWallet(confirmKind);
            // Google Pay viene elegido; Link no (no todos lo tienen).
            if (!cardTouched && confirmKind !== 'link') setChoice('wallet');
          };
          // Stripe anuncia los botones un rato DESPUÉS de montarse: `ready`
          // puede llegar sin el wallet y avisarlo luego este evento. Solo el
          // plazo de 8 s (o un error de carga) lo da por perdido.
          express.on('ready', (ev) => {
            const avail = ev.availablePaymentMethods as Partial<Record<WalletKind, boolean>> | undefined;
            diag(`ece ready: ${JSON.stringify(avail ?? null)}`);
            if (avail?.[confirmKind]) shown();
          });
          express.on('availablepaymentmethodschange', (ev) => {
            const pm = ev.paymentMethods as Partial<Record<WalletKind, { available: boolean }>> | undefined;
            diag(`ece change: ${JSON.stringify(pm ?? null)}`);
            if (pm?.[confirmKind]?.available) shown();
          });
          express.on('loaderror', (ev) => {
            diag(`ece loaderror: ${ev.error?.type ?? ''} ${ev.error?.message ?? ''}`);
            if (off || settled) return;
            settled = true;
            window.clearTimeout(giveUp);
            notShown();
          });
          express.on('click', (ev) => {
            // Tiene que responder en menos de 1 s: solo validación local.
            if (!cb.current.canStartWallet()) {
              ev.reject();
              return;
            }
            setBusy(true);
            ev.resolve();
          });
          express.on('cancel', () => setBusy(false));
          express.on('confirm', async (ev) => {
            const t = texts(cb.current.locale);
            const fail = (msg: string) => {
              setBusy(false);
              cb.current.onWalletError(msg);
            };
            try {
              const { error: submitError } = await walletGroup.submit();
              if (submitError) {
                ev.paymentFailed({ reason: 'fail' });
                fail(submitError.message ?? t.failed);
                return;
              }
              const st = await cb.current.start(ev.billingDetails?.email ?? null);
              if (st.kind === 'paid') {
                // Ya estaba cobrado: se cierra la hoja de Google Pay/Link
                // (sin cobrar otra vez) y la tienda sigue como pagado.
                try { ev.paymentFailed({ reason: 'fail' }); } catch { /* la hoja ya cerró */ }
                setBusy(false);
                cb.current.onWalletPaid();
                return;
              }
              if (st.kind === 'error') {
                ev.paymentFailed({ reason: 'fail' });
                fail(st.message);
                return;
              }
              if (st.kind === 'redirect') {
                ev.paymentFailed({ reason: 'fail' });
                window.location.href = st.url;
                return;
              }
              // El cliente autorizó en la hoja el total que veía; si el del
              // servidor es otro (envío o impuesto recalculado, el restaurante
              // cambió el pedido) no se cobra uno distinto: se ajusta el botón
              // al total real y se le pide que vuelva a tocarlo.
              if (st.amountCents && st.amountCents !== walletCentsRef.current) {
                ev.paymentFailed({ reason: 'fail' });
                walletCentsRef.current = st.amountCents;
                await walletGroup.update({ amount: st.amountCents }).catch(() => {});
                fail(t.totalChanged(new Intl.NumberFormat(cb.current.locale === 'en' ? 'en-US' : 'es-MX', { style: 'currency', currency: currency.toUpperCase() }).format(st.amountCents / 100)));
                return;
              }
              const { error } = await s.confirmPayment({
                elements: walletGroup,
                clientSecret: st.clientSecret,
                confirmParams: { return_url: st.returnUrl },
                redirect: 'if_required',
              });
              if (error) {
                fail(error.message ?? t.failed);
                return;
              }
              setBusy(false);
              cb.current.onWalletPaid();
            } catch {
              try { ev.paymentFailed({ reason: 'fail' }); } catch { /* la hoja ya cerró */ }
              fail(t.network);
            }
          });
          walletEls.current = walletGroup;
          ece.current = express;
        }

        setWalletCandidate(eceKind);
        setDetected(true);
        setGeneration((g) => g + 1);
      })
      .catch(() => {
        if (!off) setFailed(true);
      });

    return () => {
      off = true;
      try { pe.current?.destroy(); } catch { /* ya destruido */ }
      try { ece.current?.destroy(); } catch { /* ya destruido */ }
      pe.current = null;
      ece.current = null;
      cardEls.current = null;
      walletEls.current = null;
      try {
        if (prRef.current?.isShowing()) prRef.current.abort();
        prRef.current?.off('cancel');
        prRef.current?.off('paymentmethod');
      } catch { /* ya cerrada o sin listeners */ }
      prRef.current = null;
      prChargingRef.current = false;
      setCardReady(false);
      stopWalletTimer();
      setDetected(false);
      setWallet(null);
      setWalletCandidate(null);
      setWalletSheet(false);
    };
    // El monto se actualiza aparte (elements.update), sin rearmar nada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.enabled, o.stripeAccount, currency]);

  // Montar/desmontar en los contenedores que estén en pantalla (el botón de
  // abajo cambia de lugar entre celular y computadora).
  useEffect(() => {
    const el = pe.current;
    if (!el || !cardNode) return;
    // Cada montaje dibuja el iframe de nuevo (la hoja del seguimiento se
    // desmonta al cerrar): "Pagar" espera a que esté listo otra vez.
    setCardReady(false);
    const ready = () => setCardReady(true);
    el.once('ready', ready);
    el.mount(cardNode);
    return () => {
      el.off('ready', ready);
      try { el.unmount(); } catch { /* destruido */ }
    };
  }, [cardNode, generation]);
  useEffect(() => {
    const el = ece.current;
    if (!el || !walletNode) return;
    el.mount(walletNode);
    return () => { try { el.unmount(); } catch { /* destruido */ } };
  }, [walletNode, generation]);

  // El total cambia (propina, cupón): Apple Pay muestra el monto, tiene que ser el de ahora.
  useEffect(() => {
    void cardEls.current?.update({ amount: cents }).catch(() => {});
    if (walletEls.current) {
      walletCentsRef.current = cents;
      void walletEls.current.update({ amount: cents }).catch(() => {});
    }
    if (prRef.current) {
      prTargetRef.current = cents;
      syncSheet();
    }
  }, [cents, generation]);

  // Apple Pay: show() tiene que salir del mismo toque (gesto del usuario).
  const openWalletSheet = useCallback(() => {
    const sheet = prRef.current;
    // Doble toque o cobro en curso: no se abre otra hoja.
    if (!sheet || sheet.isShowing() || prChargingRef.current || !cb.current.canStartWallet()) return;
    // La hoja tiene que abrir con el total que se va a cobrar.
    syncSheet();
    if (prCentsRef.current !== prTargetRef.current) {
      cb.current.onWalletError(texts(cb.current.locale).failed);
      return;
    }
    // Nada asíncrono antes de show(): Apple exige que salga del mismo toque.
    try {
      sheet.show();
    } catch {
      cb.current.onWalletError(texts(cb.current.locale).failed);
    }
  }, [syncSheet]);

  const payWithCard = useCallback(async (billing?: { name?: string; email?: string; phone?: string }): Promise<CardPayResult> => {
    const t = texts(cb.current.locale);
    const s = stripeRef.current;
    const group = cardEls.current;
    if (!s || !group) return { ok: false, message: t.failed };
    try {
      // Primero la tarjeta: con un número mal escrito no se crea el pedido.
      const { error: submitError } = await group.submit();
      if (submitError) return { ok: false, message: submitError.message ?? t.failed };
      const st = await cb.current.start(null);
      if (st.kind === 'paid') return { ok: true };
      if (st.kind === 'error') return { ok: false, message: st.message };
      if (st.kind === 'redirect') {
        window.location.href = st.url;
        return { ok: 'redirect' };
      }
      if (st.amountCents && st.amountCents !== centsRef.current) {
        await group.update({ amount: st.amountCents });
      }
      const details = Object.fromEntries(
        Object.entries(billing ?? {}).filter(([, v]) => typeof v === 'string' && v.trim() !== ''),
      ) as { name?: string; email?: string; phone?: string };
      const { error } = await s.confirmPayment({
        elements: group,
        clientSecret: st.clientSecret,
        confirmParams: {
          return_url: st.returnUrl,
          ...(Object.keys(details).length ? { payment_method_data: { billing_details: details } } : {}),
        },
        redirect: 'if_required',
      });
      if (error) return { ok: false, message: error.message ?? t.failed };
      return { ok: true };
    } catch {
      return { ok: false, message: t.network };
    }
  }, []);

  return {
    detected,
    wallet,
    choice,
    setChoice,
    cardReady,
    failed,
    cardRef: setCardNode,
    walletRef: setWalletNode,
    walletMount: walletCandidate !== null,
    walletSheet,
    openWalletSheet,
    payWithCard,
    diag: diagLines,
  };
}

const WALLET_NAME: Record<WalletKind, string> = { applePay: 'Apple Pay', googlePay: 'Google Pay', link: 'Link' };

/** Marca de la fila del wallet: el mismo ícono para los tres. El logo de cada
 *  marca va solo en su botón oficial (el carácter del logo de Apple sale como
 *  un cuadro en el iPhone: no se usa). */
function WalletMark() {
  return (
    <span className="h-[26px] w-10 rounded-md bg-[#f5f5f8] text-[#4f4f57] grid place-items-center" aria-hidden="true">
      <Wallet className="w-4 h-4" />
    </span>
  );
}

function Radio({ on }: { on: boolean }) {
  return (
    <span
      className={cn('w-[18px] h-[18px] rounded-full shrink-0 transition-[border] duration-150', on ? 'border-[5.5px] border-brand-500' : 'border-[1.5px] border-[#b9b9c2]')}
      aria-hidden="true"
    />
  );
}

/**
 * "Pay with": Apple Pay / Google Pay / Link (si hay) y Tarjeta. Con tarjeta
 * se abren los campos de Stripe. Si el dispositivo no tiene wallet, van los
 * campos de tarjeta directo, sin elegir nada.
 */
export function PayMethodPicker({
  pay,
  locale,
  cardBrands,
  className,
}: {
  pay: StripePay;
  locale: 'es' | 'en';
  cardBrands?: string;
  className?: string;
}) {
  const en = locale === 'en';
  const showRows = pay.detected && !!pay.wallet;
  const cardOpen = !showRows || pay.choice === 'card';
  const row = (value: PayChoice, mark: ReactNode, title: string, sub?: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={pay.choice === value}
      onClick={() => pay.setChoice(value)}
      className="w-full grid grid-cols-[18px_40px_1fr] items-center gap-2.5 px-1 py-2.5 min-h-[52px] text-left rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <Radio on={pay.choice === value} />
      {mark}
      <span className="min-w-0">
        <b className="block text-[15px] font-semibold text-[#111114]">{title}</b>
        {sub && <span className="block text-[12.5px] text-[#6b6b74] truncate">{sub}</span>}
      </span>
    </button>
  );
  return (
    <div className={className}>
      {showRows && (
        <>
          <p className="px-1 pt-1 pb-1 text-[12px] font-semibold uppercase tracking-[0.04em] text-[#6b6b74]">{en ? 'Pay with' : 'Pagar con'}</p>
          <div role="radiogroup" aria-label={en ? 'Pay with' : 'Pagar con'} className="divide-y divide-black/[0.07]">
            {row('wallet', <WalletMark />, WALLET_NAME[pay.wallet!])}
            {row(
              'card',
              <span className="h-[26px] w-10 rounded-md bg-[#f5f5f8] text-[#4f4f57] grid place-items-center" aria-hidden="true"><CreditCard className="w-4 h-4" /></span>,
              en ? 'Card' : 'Tarjeta',
              pay.choice === 'card' ? undefined : cardBrands ?? 'Visa, Mastercard, Amex, Discover',
            )}
          </div>
        </>
      )}
      {/* Los campos quedan montados aunque se elija el wallet: volver a
          "Tarjeta" no los recarga ni borra lo escrito. */}
      <div className={cn(!cardOpen && 'hidden', showRows && 'pt-1')}>
        {!pay.cardReady && !pay.failed && (
          <div className="grid gap-2.5 py-1" aria-hidden="true">
            <div className="h-[48px] rounded-xl bg-[#f5f5f8] animate-pulse" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="h-[48px] rounded-xl bg-[#f5f5f8] animate-pulse" />
              <div className="h-[48px] rounded-xl bg-[#f5f5f8] animate-pulse" />
            </div>
          </div>
        )}
        <div ref={pay.cardRef} className={cn(!pay.cardReady && 'h-0 overflow-hidden')} />
      </div>
      {pay.diag.length > 0 && (
        <pre className="mt-3 p-2.5 rounded-lg bg-[#f5f5f8] text-[11px] leading-snug whitespace-pre-wrap break-all text-[#4f4f57]">{pay.diag.join('\n')}</pre>
      )}
    </div>
  );
}

/**
 * Botón oficial de Apple Pay / Google Pay / Link con el total encima (el botón
 * de Apple no lleva monto). El de Google Pay/Link queda montado aunque se
 * elija tarjeta (invisible), para que volver al wallet no lo haga parpadear;
 * el de Apple Pay es un botón nuestro con el estilo de WebKit y no lo necesita.
 */
export function WalletPayButton({
  pay,
  visible,
  totalLabel,
  busy,
}: {
  pay: StripePay;
  visible: boolean;
  totalLabel: ReactNode;
  busy?: boolean;
}) {
  if (!pay.wallet && !pay.walletMount) return null;
  if (pay.walletSheet) {
    if (!visible) return null;
    // Botón oficial de Apple Pay dibujado por WebKit (Safari y Chrome en
    // iPhone/Mac). Donde ese estilo no existiera, solo el texto "Apple Pay":
    // nada de logos hechos por nosotros.
    return (
      <div className={cn(busy && 'opacity-60 pointer-events-none')}>
        <div className="flex items-baseline justify-between px-0.5 pb-2 text-[15px] tabular-nums">{totalLabel}</div>
        <button type="button" onClick={pay.openWalletSheet} disabled={busy} aria-label="Apple Pay" className={styles.applePay}>
          <span aria-hidden="true">Apple Pay</span>
        </button>
      </div>
    );
  }
  return (
    <div className={cn('relative', !visible && 'h-0')}>
      <div
        inert={!visible || undefined}
        aria-hidden={!visible || undefined}
        className={cn(!visible && 'absolute inset-x-0 top-0 opacity-0 pointer-events-none', busy && 'opacity-60 pointer-events-none')}
      >
        {visible && <div className="flex items-baseline justify-between px-0.5 pb-2 text-[15px] tabular-nums">{totalLabel}</div>}
        <div ref={pay.walletRef} className="min-h-[52px]" />
      </div>
    </div>
  );
}
