'use client';

import { useSyncExternalStore } from 'react';

/**
 * Puente con la app MENIUS de clientes (Expo, repo menius-mobile-app).
 *
 * La app muestra menius.app dentro de un WebView y se identifica de dos formas:
 *  - agrega "MeniusApp/<versión>" al user agent (desde la primera petición);
 *  - inyecta window.__MENIUS_NATIVE__ antes de cargar la página.
 * Dentro de la app, la web esconde lo que la app ya hace mejor (web push,
 * Apple Wallet, "instalar") y le avisa a la app el restaurante y cada pedido
 * para que los guarde y se suscriba a los avisos nativos.
 */

declare global {
  interface Window {
    __MENIUS_NATIVE__?: { platform?: string; version?: string };
    ReactNativeWebView?: { postMessage: (data: string) => void };
  }
}

export function inMeniusApp(): boolean {
  if (typeof window === 'undefined') return false;
  return /\bMeniusApp\//.test(navigator.userAgent) || !!window.__MENIUS_NATIVE__;
}

const noSubscribe = () => () => {};

/** true dentro de la app. En el servidor siempre false (sin parpadeo de hidratación). */
export function useInMeniusApp(): boolean {
  return useSyncExternalStore(noSubscribe, inMeniusApp, () => false);
}

export type MeniusAppMessage =
  | {
      type: 'restaurant_info';
      restaurantId: string;
      slug: string;
      name: string;
      logoUrl: string | null;
      brandColor: string | null;
      /** Portada y dirección: la app las muestra en su Inicio (desde 2026-12-23). */
      coverUrl: string | null;
      address: string | null;
    }
  | {
      type: 'order';
      orderId: string;
      restaurantId: string;
      orderNumber: string;
      slug: string;
      restaurantName: string;
      status: string;
      /** Llave del cliente: la app la necesita para suscribirse y para reabrir el seguimiento. */
      t: string;
      createdAt: string | null;
      total: number | null;
      currency: string;
    };

export function postToMeniusApp(msg: MeniusAppMessage): void {
  if (typeof window === 'undefined' || !window.ReactNativeWebView) return;
  try {
    window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  } catch {
    // La app no está escuchando: nada que hacer.
  }
}
