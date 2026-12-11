'use client';

import { useSyncExternalStore } from 'react';
import { inMeniusApp } from '@/lib/native-app';

/**
 * "Add to Apple Wallet" bajo la franja de la hora (maqueta aprobada 2026-12-08).
 * Solo en iPhone/iPad sin web push (Safari fuera de la pantalla de inicio),
 * que es justo donde "Notify me" no aparece. La tarjeta se actualiza sola y
 * avisa en la pantalla de bloqueo, sin instalar nada.
 *
 * El dibujo del botón es el oficial de Apple (no se redibuja: lo exigen sus guías).
 */
const noSubscribe = () => () => {};

function walletSupported(): boolean {
  if (process.env.NEXT_PUBLIC_WALLET_PASSES !== '1') return false;
  // Dentro de la app MENIUS (que tampoco tiene PushManager) los avisos son nativos.
  if (inMeniusApp()) return false;
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return iOS && !('PushManager' in window);
}

export function AddToAppleWallet({ orderNumber, restaurantId, token, en, color }: {
  orderNumber: string;
  restaurantId: string;
  token: string;
  en: boolean;
  /** Color del texto de al lado. */
  color: string;
}) {
  // Se decide en el cliente (en el servidor no hay navegador): nada en SSR, sin parpadeo de hidratación.
  const show = useSyncExternalStore(noSubscribe, walletSupported, () => false);

  if (!show) return null;
  const href = `/api/wallet/pass?order=${encodeURIComponent(orderNumber)}&restaurant=${restaurantId}&t=${encodeURIComponent(token)}`;
  return (
    <div className="mt-4 flex items-center gap-3.5">
      <a href={href} className="shrink-0 inline-block rounded-[9px] active:opacity-80" aria-label={en ? 'Add to Apple Wallet' : 'Añadir a Apple Wallet'}>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG oficial de Apple, sin optimizar */}
        <img src={en ? '/wallet/add-to-apple-wallet-en.svg' : '/wallet/add-to-apple-wallet-es.svg'} alt="" width={139} height={44} className="block h-[44px] w-auto" />
      </a>
      <span className="text-[13.5px] leading-[1.35]" style={{ color }}>
        {en ? 'Updates on your lock screen. No app needed.' : 'Se actualiza en tu pantalla de bloqueo. Sin instalar nada.'}
      </span>
    </div>
  );
}
