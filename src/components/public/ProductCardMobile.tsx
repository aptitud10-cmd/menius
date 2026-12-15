'use client';

import { memo, useState, useCallback, useLayoutEffect, useRef } from 'react';
import { wasImageSeen, markImageSeen } from '@/lib/seen-images';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Plus, Check, UtensilsCrossed, Heart, Ban } from 'lucide-react';
import { cn } from '@/lib/utils';
import { showsPopularityBadge } from '@/lib/social-proof';
import { SHOW_FAVORITES } from '@/lib/menu-ui';
import { DietBadges } from './DietBadges';
import { useFavoritesStore } from '@/store/favoritesStore';
import { useCartStore } from '@/store/cartStore';
import { tName, tDesc } from '@/lib/i18n';
import { getBlurUrl, supabaseLoader } from '@/lib/image-loader';
import { getTranslations } from '@/lib/translations';
import { useStoreConfig } from '@/lib/store-config-context';
import type { ProductCardProps } from './ProductCard';

export const ProductCardMobile = memo(function ProductCardMobile({
  product,
  restaurantId,
  onSelect,
  onQuickAdd,
  fmtPrice,
  soldOutLabel,
  locale = 'es',
  defaultLocale = 'es',
  priority = false,
  wide = false,
}: ProductCardProps) {
  const t = getTranslations(locale);
  // Out of its hours (Oatmeal after 11 AM) the dish says when it's served
  // instead of "Sold out" — see MenuShell's filteredProducts.
  const labelSoldOut = product.unavailable_note ?? soldOutLabel ?? t.soldOut;

  const hasVariants = (product.variants?.length ?? 0) > 0;
  const hasExtras = (product.extras?.length ?? 0) > 0;
  const hasModifierGroups = (product.modifier_groups?.length ?? 0) > 0;
  // has_modifiers is set server-side when products are slimmed; fall back to array checks
  const hasModifiers = product.has_modifiers ?? (hasVariants || hasExtras || hasModifierGroups);
  const outOfStock = product.in_stock === false;

  // dine_in_only products (e.g. alcohol) can't be ordered for pickup/delivery.
  // Only surface the badge when the order isn't dine-in — at a table it's just noise.
  const tableName = useCartStore((s) => s.tableName);
  const selectedOrderType = useCartStore((s) => s.selectedOrderType);
  const isDineIn = tableName != null || selectedOrderType === 'dine_in';
  const showDineInOnly = product.dine_in_only === true && !isDineIn;

  // Tienda con fotos de fondo oscuro: la espera es de ese color, sin esqueleto
  // claro ni difuminado gris (ver photoBackdrop en lib/store-overrides).
  const { photoBackdrop } = useStoreConfig();
  const [imgError, setImgError] = useState(false);
  // Foto ya vista en esta pestaña (o ya en la caché al montar): sin esqueleto
  // ni fundido. Al rearmarse la lista cada foto volvía a fundirse = destello.
  const [imgLoaded, setImgLoaded] = useState(() => wasImageSeen(product.image_url));
  const imgRef = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const img = imgRef.current;
    if (!imgLoaded && img?.complete && img.naturalWidth > 0) {
      markImageSeen(product.image_url);
      setImgLoaded(true);
    }
  }, [imgLoaded, product.image_url]);
  const [justAdded, setJustAdded] = useState(false);
  // Si el transform de Supabase falla, servimos el original sin transformar antes
  // de rendirnos y mostrar el ícono: una foto pesada es mejor que ninguna foto.
  const [skipTransform, setSkipTransform] = useState(false);

  const displayName = tName(product, locale, defaultLocale);
  const showImage = product.image_url && !imgError;
  const imgAlt = displayName;

  const isFav = useFavoritesStore((s) => s.isFav(restaurantId, product.id));
  const toggleFav = useFavoritesStore((s) => s.toggle);

  const cartQty = useCartStore((s) =>
    s.items.reduce((sum, i) => i.product.id === product.id ? sum + i.qty : sum, 0)
  );

  const haptic = () => { try { navigator?.vibrate?.([25, 15, 10]); } catch {} };

  const handleCardClick = useCallback(() => {
    if (outOfStock) return;
    onSelect(product);
  }, [outOfStock, onSelect, product]);

  const handleAddClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (outOfStock) return;
    if (hasModifiers) {
      onSelect(product);
    } else {
      haptic();
      onQuickAdd(product);
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1200);
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      window.dispatchEvent(new CustomEvent('menu:cart-fly', {
        detail: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
      }));
    }
  }, [outOfStock, hasModifiers, onSelect, onQuickAdd, product]);

  return (
    <article
      onClick={outOfStock ? undefined : handleCardClick}
      className={cn(
        // h-full: fills the grid cell so every card in a row ends at the same
        // line and the price/+ row (mt-auto below) lines up across the row.
        'relative h-full flex flex-col bg-white rounded-2xl overflow-hidden',
        // El badge (⭐ #1 / 🔥 Top 3) ya comunica la popularidad. Repetirla en el
        // borde de CADA card de la sección hacía que el ámbar compitiera con la
        // foto —que es lo que vende— y perdiera valor de señal. Solo el #1
        // conserva una marca, y sutil.
        'border border-ink-100 shadow-[0_2px_12px_rgba(20,15,10,0.07)]',
        // Sin active:opacity: se prendía al apoyar el dedo para deslizar y las
        // tarjetas parpadeaban durante el scroll en el iPhone (2026-12-14).
        outOfStock ? 'opacity-60' : 'cursor-pointer'
      )}
    >

      {/* Image */}
      <div
        className={cn('relative w-full bg-ink-100 shrink-0 overflow-hidden', wide ? 'aspect-video md:aspect-square' : 'aspect-square')}
        style={showImage && photoBackdrop ? { backgroundColor: photoBackdrop } : undefined}
      >

        {showImage ? (
          <>
            {/* Priority (above-the-fold) images paint as soon as the browser has
                them: hiding them until React's onLoad ties the LCP to hydration. */}
            {!imgLoaded && !priority && !photoBackdrop && <div className="absolute inset-0 skeleton" />}
            <Image
              src={product.image_url}
              alt={imgAlt}
              fill
              sizes={wide ? '(max-width: 768px) 92vw, 33vw' : '(max-width: 640px) 46vw, (max-width: 1024px) 33vw, 25vw'}
              priority={priority}
              loading={priority ? undefined : 'lazy'}
              loader={!skipTransform && product.image_url.includes('.supabase.co/storage/') ? supabaseLoader : undefined}
              placeholder={!photoBackdrop && getBlurUrl(product.image_url) ? 'blur' : undefined}
              blurDataURL={photoBackdrop ? undefined : getBlurUrl(product.image_url)}
              className={cn('object-cover transition-opacity duration-150', imgLoaded || priority ? 'opacity-100' : 'opacity-0', outOfStock && 'grayscale')}
              data-early-reveal=""
              ref={imgRef}
              onLoad={() => {
                markImageSeen(product.image_url);
                setImgLoaded(true);
              }}
              onError={() => (skipTransform ? setImgError(true) : setSkipTransform(true))}
            />
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-linear-to-br from-ink-50 to-ink-100">
            <UtensilsCrossed className="w-9 h-9 text-ink-300" aria-hidden="true" />
          </div>
        )}

        {outOfStock && (
          <div className="absolute inset-0 bg-white/50 flex items-center justify-center">
            <span className="px-2.5 py-1 rounded-full bg-black/60 text-white text-xs font-bold">
              {labelSoldOut}
            </span>
          </div>
        )}
        {!outOfStock && (() => {
          const rank = showsPopularityBadge(product) ? product.popularity_rank : null;
          if (rank === 1) return <span className="absolute top-2 left-2 text-[12px] font-semibold px-2 py-1 rounded-full leading-none bg-white/95 text-ink-950 shadow-xs">{t.popularityTop1}</span>;
          if (rank != null && rank <= 3) return <span className="absolute top-2 left-2 text-[12px] font-semibold px-2 py-1 rounded-full leading-none bg-white/95 text-ink-950 shadow-xs">Top {rank}</span>;
          if (product.is_new) return <span className="absolute top-2 left-2 text-[12px] font-semibold px-2 py-1 rounded-full leading-none bg-white/95 text-ink-950 shadow-xs">{t.productNew}</span>;
          return null;
        })()}
        {!outOfStock && showDineInOnly && (
          <span className="absolute bottom-2 right-2 inline-flex items-center text-[12px] font-semibold px-2 py-1 rounded-full leading-none bg-white/95 text-ink-950 shadow-xs">
            {t.dineInOnlyBadge}
          </span>
        )}

        {!outOfStock && cartQty > 0 && (
          <motion.span
            key={cartQty}
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="absolute bottom-2 left-2 min-w-[24px] h-[24px] px-1.5 rounded-full bg-brand-500 text-brand-ink text-xs font-extrabold flex items-center justify-center shadow-md tabular-nums leading-none"
          >
            {cartQty}
          </motion.span>
        )}

        {/* 44px touch target wrapping the visible 28px circle */}
        {SHOW_FAVORITES && <button
          onClick={(e) => { e.stopPropagation(); haptic(); toggleFav(restaurantId, product.id); }}
          className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center z-10"
          aria-label={isFav ? t.removeFromFavorites : t.addToFavorites}
          aria-pressed={isFav}
        >
          <span className="w-7 h-7 rounded-full bg-white/85 backdrop-blur-xs flex items-center justify-center shadow-xs">
            <Heart className={cn('w-3.5 h-3.5 transition-colors', isFav ? 'fill-red-500 text-red-500' : 'text-ink-400')} />
          </span>
        </button>}
      </div>

      {/* Content */}
      <div className="p-3 flex flex-col flex-1">
        <h3 className={cn('font-bold text-[15px] line-clamp-2 leading-snug', outOfStock ? 'text-ink-400' : 'text-ink-950')}>
          {displayName}
        </h3>
        {tDesc(product, locale, defaultLocale) && !outOfStock && (
          <p className="text-[14px] text-ink-600 line-clamp-2 mt-0.5 leading-snug">
            {tDesc(product, locale, defaultLocale)}
          </p>
        )}
        <DietBadges tags={product.dietary_tags} locale={locale} className="mt-1.5" />
        <div className="flex items-center justify-between mt-auto pt-2.5">
          <div className="flex flex-col leading-none">
            <span className={cn('text-[17px] font-black tabular-nums leading-none', outOfStock ? 'text-ink-300 line-through' : 'text-ink-950')}>
              {fmtPrice(Number(product.price))}
              {hasModifiers && !outOfStock ? '+' : ''}
            </span>
            {!outOfStock && product.compare_at_price != null && Number(product.compare_at_price) > Number(product.price) && (
              <span className="text-[12px] text-ink-600 line-through tabular-nums leading-none mt-1">
                {fmtPrice(Number(product.compare_at_price))}
              </span>
            )}
          </div>
          {outOfStock ? (
            <div className="w-9 h-9 rounded-full bg-ink-100 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4 text-ink-300" />
            </div>
          ) : (
            /* 44px touch target wrapping the visible 36px circle */
            <button
              onClick={handleAddClick}
              aria-label={justAdded ? t.addedToCart : (hasModifiers ? t.ariaCustomize(displayName) : t.ariaAdd(displayName))}
              className="relative z-10 w-11 h-11 flex items-center justify-center shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-brand-500"
            >
              <span
                className={cn(
                  'w-9 h-9 rounded-full flex items-center justify-center transition-colors duration-300 shadow-md pointer-events-none',
                  justAdded ? 'bg-brand-500 text-brand-ink scale-110' : 'bg-brand-500 text-brand-ink hover:bg-brand-press'
                )}
              >
                {justAdded ? <Check className="w-4 h-4" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
              </span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
});
