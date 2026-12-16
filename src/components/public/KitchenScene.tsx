'use client';

/**
 * Escena de cocina del seguimiento estilo ticket (abg5, aprobado por Pedro 2026-12-08).
 * Va entre la franja negra de la hora y el ticket. Una escena por estado real:
 * espera → línea cocinando → empacando → listo (lámpara / mostrador) → recogido |
 * en camino (e-bike) → en la puerta → entregado.
 *
 * Movimiento: al abrir la página (el cliente casi siempre entra desde un link: antes
 * veía el último cuadro quieto y "la animación no funcionaba") y en cada cambio real
 * de estado (.enter). El HTML del servidor trae la escena oculta (.boot) para que no
 * se vea el cuadro final y luego salte al inicio de la animación.
 * prefers-reduced-motion = siempre el cuadro final.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Anton, Permanent_Marker } from 'next/font/google';
import { drawScene, type DrawInput } from './kitchenSceneDraw';
import { PACKAGING_DEFAULT, planScene, type KitchenSceneId, type SceneItem, type TrackerPackaging } from '@/lib/kitchen-scene';
import s from './KitchenScene.module.css';

const anton = Anton({ subsets: ['latin'], weight: '400', display: 'swap', preload: false, variable: '--ks-anton' });
const marker = Permanent_Marker({ subsets: ['latin'], weight: '400', display: 'swap', preload: false, variable: '--ks-marker' });

export interface KitchenSceneProps {
  scene: KitchenSceneId;
  delivery: boolean;
  items: SceneItem[];
  /** store-overrides `trackerPackaging`; sin override = kraft con el nombre. */
  packaging?: TrackerPackaging;
  restaurantName: string;
  logoUrl?: string | null;
  customerName: string | null;
  /** Número corto ("042"). */
  orderNum: string;
  en: boolean;
  /** Horas reales ya formateadas ("8:04"); undefined = no se muestra hora. */
  acceptedAt?: string;
  readyAt?: string;
  /** Pickup sin toque de "Listo": hora en que DEBERÍA estar (aceptó + minutos de preparación). */
  dueAt?: string;
  pickedAt?: string;
  driverName: string | null;
  houseNumber: string | null;
  /** Visita #10 (cliente que repite): todo más corto y sin confeti. Gancho listo, apagado en esta fase. */
  calm?: boolean;
  /** Seguimiento en una pantalla: sin entrada (cada estado aparece ya armado, sin confeti) y en la
   *  cocina un solo bucle lento (la espátula voltea algo cada 10 s) + el vapor. En camino va directo al mapa. */
  still?: boolean;
  /** Mapa en vivo (solo 'curb' con GPS): la bici arranca y el mapa ocupa este mismo cuadro (abg5). */
  map?: ReactNode;
}

const KITCHEN_FAMILY: ReadonlySet<KitchenSceneId> = new Set<KitchenSceneId>(['wait', 'kitchen', 'plating', 'up', 'home']);

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function KitchenScene(props: KitchenSceneProps) {
  const { scene, delivery, items, restaurantName, en, calm = false, still: quiet = false } = props;
  // Primer render (servidor + hidratación): escena oculta y sin animar; al montar arranca la llegada.
  const [shown, setShown] = useState<{ scene: KitchenSceneId; enter: boolean; confetti: boolean }>({ scene, enter: false, confetti: false });
  const [boot, setBoot] = useState(true);
  // Salida en bici (abg5 c4): park = estacionada · go = arranca hacia la derecha · map = el mapa ocupa el cuadro.
  const hasMap = scene === 'curb' && props.map != null;
  // En una pantalla (quiet) el mapa está desde el primer cuadro: la bici no llega a verse.
  const [ride, setRide] = useState<'park' | 'go' | 'map'>(hasMap && quiet ? 'map' : 'park');
  // En una pantalla, al cambiar de estado la escena vieja (quieta) queda encima y se desvanece en
  // 350 ms sobre la nueva: fundido, sin corte seco ni paso por oscuro. Con el mapa a la vista no:
  // la foto sería la bici estacionada, no el mapa que estaban mirando.
  const [ghost, setGhost] = useState<{ scene: KitchenSceneId; id: number } | null>(null);
  // Del mapa a la puerta: el mapa (que ya no llega por props) se queda montado y se apaga con su
  // propio fundido en vez de desaparecer de golpe. La caja conserva su key para no rearmarlo.
  const lastMap = useRef<ReactNode>(null);
  useEffect(() => { if (hasMap) lastMap.current = props.map; });
  const [mapOut, setMapOut] = useState<{ node: ReactNode; id: number } | null>(null);
  const [viewKey, setViewKey] = useState<string>(scene);
  if (shown.scene !== scene) {
    // Cambio de estado mientras lo miran: se ve la transición (la comida a la bolsa, la bici que sale).
    // En una pantalla, la cocina no tiene entrada (piezas que caen = parpadeo): ahí manda el bucle.
    const play = !prefersReducedMotion() && !(quiet && scene === 'kitchen');
    const fromMap = shown.scene === 'curb' && ride === 'map';
    const fade = quiet && !prefersReducedMotion() && !fromMap;
    // eslint-disable-next-line react-hooks/refs -- solo se lee en el cambio de estado, para soltar el mapa con fundido
    const keepMap = quiet && !prefersReducedMotion() && fromMap && !hasMap ? lastMap.current : null;
    setGhost(fade ? { scene: shown.scene, id: (ghost?.id ?? 0) + 1 } : null);
    setMapOut(keepMap ? { node: keepMap, id: (mapOut?.id ?? 0) + 1 } : null);
    setViewKey(keepMap ? viewKey : scene);
    setShown({ scene, enter: play, confetti: play && !quiet && !calm && scene === 'handed' });
    setRide(hasMap && !play ? 'map' : 'park');
  }
  useEffect(() => {
    if (!mapOut) return;
    const t = setTimeout(() => setMapOut(null), 700);
    return () => clearTimeout(t);
  }, [mapOut]);
  const k = calm ? 0.45 : 1;
  const enteredAt = useRef(0);
  useEffect(() => { enteredAt.current = Date.now(); }, [scene]);
  // Al abrir la página: la llegada del estado actual (antes del primer pintado del cliente).
  // Con GPS en camino: la bolsa entra en la caja, la bici sale y aparece el mapa.
  useLayoutEffect(() => {
    enteredAt.current = Date.now();
    if (!prefersReducedMotion() && !quiet) setShown({ scene, enter: true, confetti: !calm && scene === 'handed' });
    setBoot(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hasMap || ride !== 'park') return;
    // Sin movimiento (reduced motion): el mapa directo. Recién llegada a 'curb': primero la bolsa
    // cae en la caja, se cierra la tapa y se prende el faro (~2,3 s), después arranca.
    // Al abrir en una pantalla (sin entrada) el mapa va directo; si el estado cambió en vivo, primero sale la bici.
    const still = prefersReducedMotion() || !shown.enter;
    const wait = still ? 0 : Math.max(0, enteredAt.current + 2300 * k - Date.now());
    const t = setTimeout(() => setRide(still ? 'map' : 'go'), wait);
    return () => clearTimeout(t);
  }, [hasMap, ride, shown.enter, k]);
  useEffect(() => {
    if (ride !== 'go') return;
    const t = setTimeout(() => setRide('map'), 1100 * k);
    return () => clearTimeout(t);
  }, [ride, k]);
  // Si el GPS se pierde, la bici vuelve a verse estacionada (nunca una calle vacía).
  const rideNow = hasMap ? ride : 'park';

  const name = (props.customerName ?? '').trim().split(/\s+/)[0]?.slice(0, 12) ?? '';
  const label = name.toUpperCase();
  const itemsSig = items.map((it) => `${Math.max(1, Math.floor(Number(it.qty) || 1))}×${it.name}|${it.category ?? ''}`).join('\n');
  const pk = props.packaging ?? PACKAGING_DEFAULT;
  // Logo impreso en la bolsa: si no carga, se imprime el nombre del restaurante (como abg5).
  const wantLogo = pk.print === 'logo' && props.logoUrl ? props.logoUrl : null;
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  useEffect(() => {
    if (!wantLogo) return;
    let live = true;
    const img = new window.Image();
    img.onerror = () => { if (live) setFailedLogo(wantLogo); };
    img.src = wantLogo;
    return () => { live = false; img.onerror = null; };
  }, [wantLogo]);
  const logoUrl = props.logoUrl && props.logoUrl !== failedLogo ? props.logoUrl : null;
  const sig = [scene, delivery ? 1 : 0, itemsSig, pk.bag, pk.print, pk.containers, restaurantName, logoUrl ?? '', label, props.orderNum,
    props.pickedAt ?? '', props.houseNumber ?? '', en ? 1 : 0, shown.confetti && shown.scene === scene ? 1 : 0].join('\u0001');
  const svg = useMemo(() => {
    const input: DrawInput = {
      scene, delivery, plan: planScene(items), pk, restaurantName, logoUrl, label, num: props.orderNum,
      pickedTime: props.pickedAt ?? null, houseNumber: props.houseNumber, en, confetti: shown.confetti && shown.scene === scene,
    };
    return drawScene(input);
    // `sig` lleva todo lo que cambia el dibujo (items llega como arreglo nuevo en cada render del seguimiento).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const ghostSvg = useMemo(() => (ghost ? drawScene({
    scene: ghost.scene, delivery, plan: planScene(items), pk, restaurantName, logoUrl, label, num: props.orderNum,
    pickedTime: props.pickedAt ?? null, houseNumber: props.houseNumber, en, confetti: false,
  }) : ''), [ghost]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ghost) return;
    const t = setTimeout(() => setGhost(null), 450);
    return () => clearTimeout(t);
  }, [ghost]);
  // Si la caja cambió de tamaño con el estado (p. ej. "Entregado": se va el recuadro negro y la escena
  // crece), la copia vieja se apaga en SU caja de antes: sin eso la puerta "saltaba" al empezar el fundido.
  const viewEl = useRef<HTMLDivElement | null>(null);
  const ghostEl = useRef<HTMLDivElement | null>(null);
  const lastBox = useRef<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const g = ghostEl.current, v = viewEl.current, old = lastBox.current;
    if (!ghost || !g || !v || !old) return;
    const r = v.getBoundingClientRect();
    if (Math.abs(r.top - old.top) < 2 && Math.abs(r.height - old.height) < 2) return;
    g.style.setProperty('top', `${(old.top - r.top).toFixed(1)}px`, 'important');
    g.style.setProperty('bottom', 'auto', 'important');
    g.style.setProperty('height', `${old.height.toFixed(1)}px`, 'important');
    // Lo que quede fuera de la caja nueva no se pinta (si no, tapa el botón de abajo).
    const top = old.top - r.top, below = top + old.height - r.height;
    g.style.clipPath = `inset(${Math.max(0, -top).toFixed(1)}px 0 ${Math.max(0, below).toFixed(1)}px 0)`;
    // Con la caja de otro tamaño, dos dibujos cruzados se ven desalineados (dos puertas, dos bolsas):
    // en vez de cruzarlos, primero se apaga el viejo y después entra el nuevo.
    if (typeof g.animate !== 'function') return;
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    v.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 200, easing: 'ease-out', fill: 'backwards' });
  }, [ghost]);
  useLayoutEffect(() => {
    const v = viewEl.current;
    if (!quiet || !v) return;
    const r = v.getBoundingClientRect();
    lastBox.current = { top: r.top, height: r.height };
  });

  const n = items.reduce((a, it) => a + Math.max(1, Math.floor(Number(it.qty) || 1)), 0);
  const plan = useMemo(() => planScene(items), [itemsSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const driver = props.driverName;
  const at = (t: string | undefined, pre: string) => (t ? `${pre}${t}` : '');
  const tape = ((): string => {
    switch (scene) {
      case 'wait': return en ? 'Waiting for the kitchen' : 'Esperando a la cocina';
      case 'kitchen': return plan.primary === 'griddle'
        ? (en ? `On the griddle${at(props.acceptedAt, ' since ')}` : `En la plancha${at(props.acceptedAt, ' desde las ')}`)
        : plan.primary === 'drinks' || plan.primary === 'bar'
          ? (en ? `At the counter${at(props.acceptedAt, ' since ')}` : `En la barra${at(props.acceptedAt, ' desde las ')}`)
          : (en ? `On the line${at(props.acceptedAt, ' since ')}` : `En la cocina${at(props.acceptedAt, ' desde las ')}`);
      case 'plating': return plan.drinksOnly
        ? (en ? `Lids on, into the carrier · ${n} ${n === 1 ? 'drink' : 'drinks'}` : `Tapando tus bebidas · ${n} ${n === 1 ? 'bebida' : 'bebidas'}`)
        : (en ? `Boxing it up to go · ${n} ${n === 1 ? 'item' : 'items'}` : `Empacando para llevar · ${n} ${n === 1 ? 'plato' : 'platos'}`);
      case 'up': return delivery
        // Neutro: en Buccaneer "Listo" llega cuando el repartidor escanea la bolsa (ya la tiene en la mano).
        ? (en ? `Ready${at(props.readyAt, ' ')} · heading out shortly` : `Listo${at(props.readyAt, ' ')} · sale en un momento`)
        : !props.readyAt && props.dueAt
          ? (en ? `Should be up · ${props.dueAt}` : `Debería estar listo · ${props.dueAt}`)
          : plan.drinksOnly
            ? (en ? `Order up${at(props.readyAt, ' ')} · on the counter` : `Listo${at(props.readyAt, ' ')} · en el mostrador`)
            : (en ? `Order up${at(props.readyAt, ' ')} · under the heat lamp` : `Listo${at(props.readyAt, ' ')} · bajo la lámpara`);
      case 'home': return en ? `Picked up${at(props.pickedAt, ' ')} · enjoy${name ? `, ${name}` : ''}` : `Recogido${at(props.pickedAt, ' ')} · buen provecho${name ? `, ${name}` : ''}`;
      default: return '';
    }
  })();
  const R = restaurantName;
  const tag = label || `#${props.orderNum}`;
  const aria = ((): string => {
    switch (scene) {
      case 'wait': return en ? 'Drawing of the kitchen line with the lights low: the griddle is still off.' : 'Dibujo de la línea de cocina con las luces bajas: la plancha todavía está apagada.';
      case 'kitchen': return en ? 'Drawing of the kitchen line: your order is being made.' : 'Dibujo de la línea de cocina: tu pedido se está preparando.';
      case 'plating': return plan.drinksOnly
        ? (en ? 'Drawing: your drinks get their lids and go into a cardboard cup carrier.' : 'Dibujo: tus bebidas reciben su tapa y van a un portavasos de cartón.')
        : (en ? `Drawing: your order is boxed up to go and labeled ${tag}. The bag waits open next to it.` : `Dibujo: tu pedido está en sus envases para llevar, con la etiqueta ${tag}. La bolsa espera abierta al lado.`);
      case 'up': return plan.drinksOnly
        ? (en ? `Drawing: your drinks wait in a cup carrier with a sticker that says ${tag}${delivery ? ', on the front counter for the driver' : ''}.` : `Dibujo: tus bebidas esperan en un portavasos con una etiqueta que dice ${tag}${delivery ? ', en el mostrador para el repartidor' : ''}.`)
        : delivery
        ? (en ? `Drawing: your bag, with a ticket that says ${tag}, waits on the front counter next to a DELIVERY PICK-UP sign.` : `Dibujo: tu bolsa, con un ticket que dice ${tag}, espera en el mostrador junto al letrero de los repartidores.`)
        : !props.readyAt && props.dueAt
          ? (en ? `Drawing: by now your order should be bagged, with a ticket that says ${tag}, under the heat lamp.` : `Dibujo: a esta hora tu pedido ya debería estar embolsado, con un ticket que dice ${tag}, bajo la lámpara de calor.`)
          : (en ? `Drawing: your order is bagged, with a ticket that says ${tag}, under the heat lamp.` : `Dibujo: tu pedido está embolsado, con un ticket que dice ${tag}, bajo la lámpara de calor.`);
      case 'home': return en ? `Drawing: the pass is empty and the heat lamp is off. Your ticket stub is on the spike, stamped PICKED UP${at(props.pickedAt, ' ')}.` : `Dibujo: el pase está vacío y la lámpara apagada. Tu talón está en el pincho, sellado RECOGIDO${at(props.pickedAt, ' ')}.`;
      case 'curb': return en ? `Drawing: ${driver ?? 'the driver'} rides an e-bike with your order from ${R}.` : `Dibujo: ${driver ?? 'el repartidor'} sale de ${R} en bicicleta eléctrica con tu pedido.`;
      case 'door': return en ? 'Drawing of your front door: the doorbell rings and the bag with your name is on the doormat.' : 'Dibujo de tu puerta: suena el timbre y la bolsa con tu nombre está en el tapete.';
      case 'handed': return en ? 'Drawing of your front door: the bag with your name is on the doormat.' : 'Dibujo de tu puerta: la bolsa con tu nombre está en el tapete.';
    }
  })();

  const enter = shown.enter && shown.scene === scene;
  const kitchenFamily = KITCHEN_FAMILY.has(scene);
  // En una pantalla (quiet) no hay entrada: el HTML del servidor ya es el cuadro final, no hace falta ocultarlo.
  const cls = [s.view, boot && !quiet ? s.boot : '', enter ? s.enter : '', rideNow !== 'park' ? s.go : '', rideNow === 'go' ? s.going : '', calm ? s.calm : '', quiet ? s.still : '', anton.variable, marker.variable].filter(Boolean).join(' ');
  const view = (
    // key = escena: un estado nuevo monta el dibujo de nuevo, así las animaciones de llegada arrancan desde cero.
    // role="img" va en el dibujo, no en la caja entera: el mapa en vivo (con sus
    // controles enfocables) es hermano del dibujo, y dentro de un role="img" el
    // lector de pantalla no lo ve aunque el teclado sí llegue (axe nested-interactive).
    <div key={viewKey} ref={viewEl} className={cls} data-scene={scene} data-flow={delivery ? 'delivery' : 'pickup'}>
      <div className={s.passIn} role="img" aria-label={aria}>
        {kitchenFamily && <div className={s.housing}><i className={s.strip} /></div>}
        <svg className={s.scene} viewBox="0 0 716 472" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: svg }} />
        {kitchenFamily && (
          <>
            <div className={`${s.layer} ${s.warm}`} />
            <div className={`${s.layer} ${s.glowB}`} />
            {tape && !quiet && <div className={s.shelf}><span className={s.tape}>{tape}</span></div>}
          </>
        )}
      </div>
      {/* Montado desde el principio (carga mientras la bici sale), visible al terminar la salida. */}
      {hasMap ? <div className={s.map} data-on={rideNow === 'map' ? '' : undefined}>{props.map}</div>
        : mapOut ? <div className={s.map} aria-hidden="true">{mapOut.node}</div> : null}
    </div>
  );
  if (!ghost) return view;
  const ghostKitchen = KITCHEN_FAMILY.has(ghost.scene);
  return (
    <>
      {view}
      {/* Mismo cuadro que la escena (el contenedor de una pantalla pone cada hijo encima, inset 0). */}
      <div key={`ghost-${ghost.id}`} ref={ghostEl} className={[s.view, s.still, s.ghost, calm ? s.calm : ''].filter(Boolean).join(' ')} data-scene={ghost.scene} data-flow={delivery ? 'delivery' : 'pickup'} aria-hidden="true">
        <div className={s.passIn}>
          {ghostKitchen && <div className={s.housing}><i className={s.strip} /></div>}
          <svg className={s.scene} viewBox="0 0 716 472" preserveAspectRatio="xMidYMid slice" focusable="false" dangerouslySetInnerHTML={{ __html: ghostSvg }} />
          {ghostKitchen && (<><div className={`${s.layer} ${s.warm}`} /><div className={`${s.layer} ${s.glowB}`} /></>)}
        </div>
      </div>
    </>
  );
}
