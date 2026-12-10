'use client';

import { useState, useTransition, useRef, useCallback, useMemo, useEffect } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, Save, Loader2, Check, Camera, Trash2, X,
  ImagePlus, Eye, EyeOff, PackageCheck, PackageX, Languages, Sparkles, Link2, ExternalLink, Anchor,
  Boxes,
} from 'lucide-react';
import { createProduct, updateProduct, deleteProduct } from '@/lib/actions/restaurant';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/dashboard/DashToast';
import type { Product, Category, DietaryTag, ContentTranslation, ModifierGroup } from '@/types';
import { getTranslations } from '@/lib/translations';
import { DIETARY_TAGS } from '@/lib/dietary-tags';
import { getLocaleFlag, getLocaleLabel } from '@/lib/i18n';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { ModifierGroupsEditor } from './ModifierGroupsEditor';
import { MediaPicker } from './MediaPicker';
import { CustomizationSheet } from '@/components/public/CustomizationSheet';
import { StoreConfigProvider } from '@/lib/store-config-context';
import { getStoreOverrides } from '@/lib/store-overrides';
import { PairingsEditor } from './PairingsEditor';
import { UpgradePromptModal } from '@/components/dashboard/UpgradePromptModal';

interface KDSStation {
  id: string;
  name: string;
  color: string;
}

interface Props {
  product: Product | null;
  categories: Category[];
  currency: string;
  defaultLocale?: string;
  availableLocales?: string[];
  slug?: string;
  allProducts?: Product[];
  restaurantId?: string;
  kdsStations?: KDSStation[];
  /** Restaurant IANA zone: the preview greys out options by LOCAL hours (Grits 5:30–11 AM). */
  timeZone?: string | null;
}

export function ProductEditor({
  product,
  categories,
  currency,
  defaultLocale = 'es',
  availableLocales = ['es'],
  slug,
  allProducts = [],
  restaurantId,
  kdsStations = [],
  timeZone = null,
}: Props) {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { t, locale: dashLocale } = useDashboardLocale();
  const isEditing = !!product;
  const hasMultiLang = availableLocales.length > 1;

  const [form, setForm] = useState({
    name: product?.name ?? '',
    description: product?.description ?? '',
    price: product ? String(product.price) : '',
    // A new dish defaults to the first visible category; hidden ones are
    // listed too so dishes inside them can still be edited.
    category_id: product?.category_id ?? (categories.find(c => c.is_active !== false) ?? categories[0])?.id ?? '',
    is_active: product?.is_active ?? true,
    in_stock: product?.in_stock ?? true,
    is_featured: product?.is_featured ?? false,
    is_new: product?.is_new ?? false,
    dine_in_only: product?.dine_in_only ?? false,
    hide_image: (product as any)?.hide_image ?? false,
    prep_time_minutes: product?.prep_time_minutes ? String(product.prep_time_minutes) : '',
    // "HH:MM" local; '' = always available (Oatmeal 5:30–11 AM).
    available_from: (product?.available_from ?? '').slice(0, 5),
    available_until: (product?.available_until ?? '').slice(0, 5),
    cost_price: (product as any)?.cost_price != null ? String((product as any).cost_price) : '',
    compare_at_price: (product as any)?.compare_at_price != null ? String((product as any).compare_at_price) : '',
    dietary_tags: (product?.dietary_tags ?? []) as DietaryTag[],
    station_id: (product as any)?.station_id ?? '',
    track_inventory: (product as any)?.track_inventory ?? false,
    stock_qty: (product as any)?.stock_qty != null ? String((product as any).stock_qty) : '',
    low_stock_threshold:
      (product as any)?.low_stock_threshold != null
        ? String((product as any).low_stock_threshold)
        : '5',
  });

  const [translations, setTranslations] = useState<Record<string, ContentTranslation>>(
    product?.translations ?? {},
  );

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(product?.image_url || null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [upgradeModal, setUpgradeModal] = useState<{ open: boolean; reason?: string; suggestedPlan?: 'pro' }>({ open: false });
  const [isPending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryUrl, setGalleryUrl] = useState<string | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlValue, setUrlValue] = useState('');

  const [liveGroups, setLiveGroups] = useState<ModifierGroup[]>(product?.modifier_groups ?? []);
  const [showPreview, setShowPreview] = useState(false);
  const [showLiveLink, setShowLiveLink] = useState(false);

  // Style anchor state
  const [anchorUrl, setAnchorUrl] = useState<string | null>(null);
  const [anchorSaving, setAnchorSaving] = useState(false);
  const [lastGeneratedUrl, setLastGeneratedUrl] = useState<string | null>(null);
  const anchorsCache = useRef<Map<string, string>>(new Map());
  const anchorsCacheLoaded = useRef(false);

  const selectedCategory = categories.find(c => c.id === form.category_id);

  // Load all anchors once and cache them; resolve by category name
  const loadAnchor = useCallback(async (categoryName: string | undefined) => {
    if (!categoryName) { setAnchorUrl(null); return; }
    try {
      if (!anchorsCacheLoaded.current) {
        const res = await fetch('/api/ai/anchors');
        if (res.ok) {
          const data = await res.json();
          anchorsCache.current = new Map(
            (data.anchors ?? []).map((a: { category_name: string; anchor_url: string }) => [a.category_name, a.anchor_url])
          );
          anchorsCacheLoaded.current = true;
        }
      }
      setAnchorUrl(anchorsCache.current.get(categoryName) ?? null);
    } catch {
      // non-blocking
    }
  }, []);

  const handleSetAnchor = useCallback(async () => {
    if (!lastGeneratedUrl || !selectedCategory?.name) return;
    setAnchorSaving(true);
    try {
      const res = await fetch('/api/ai/anchors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_name: selectedCategory.name,
          anchor_url: lastGeneratedUrl,
          style: 'professional',
        }),
      });
      if (res.ok) {
        anchorsCache.current.set(selectedCategory.name, lastGeneratedUrl);
        setAnchorUrl(lastGeneratedUrl);
        toastSuccess(dashLocale === 'en'
          ? `Reference set for "${selectedCategory.name}"`
          : `Referencia definida para "${selectedCategory.name}"`);
      } else {
        // A rejected anchor is worth explaining: the reason names the defect
        // that would otherwise have been copied onto every dish in the category.
        const data = await res.json().catch(() => null);
        toastError(data?.error ?? (dashLocale === 'en'
          ? 'Could not save reference'
          : 'No se pudo guardar la referencia'));
      }
    } catch {
      toastError(dashLocale === 'en' ? 'Could not save reference' : 'No se pudo guardar la referencia');
    } finally {
      setAnchorSaving(false);
    }
  }, [lastGeneratedUrl, selectedCategory?.name, dashLocale, toastSuccess, toastError]);

  const handleRemoveAnchor = useCallback(async () => {
    if (!selectedCategory?.name) return;
    try {
      const res = await fetch(`/api/ai/anchors?category=${encodeURIComponent(selectedCategory.name)}`, { method: 'DELETE' });
      if (res.ok) {
        anchorsCache.current.delete(selectedCategory.name);
        setAnchorUrl(null);
        toastSuccess(dashLocale === 'en' ? 'Reference removed' : 'Referencia eliminada');
      }
    } catch {
      // non-blocking
    }
  }, [selectedCategory?.name, dashLocale, toastSuccess]);

  const liveProduct = useMemo<Product>(() => ({
    ...(product ?? {
      id: '__preview__',
      name: '',
      description: '',
      price: 0,
      is_active: true,
      in_stock: true,
      is_featured: false,
      is_new: false,
      dine_in_only: false,
      category_id: '',
      restaurant_id: '',
      sort_order: 0,
    }),
    name: form.name || (product?.name ?? ''),
    description: form.description || (product?.description ?? ''),
    price: parseFloat(form.price) || Number(product?.price ?? 0),
    image_url: imagePreview ?? product?.image_url ?? null,
    hide_image: form.hide_image,
    modifier_groups: liveGroups,
  } as Product), [product, form.name, form.description, form.price, imagePreview, form.hide_image, liveGroups]);

  const previewLocale = (defaultLocale?.startsWith('en') ? 'en' : 'es') as 'en' | 'es';
  const previewT = useMemo(() => getTranslations(previewLocale), [previewLocale]);
  const fmtPreviewPrice = useCallback((n: number) => {
    const sym = currency === 'EUR' ? '€' : '$';
    return `${sym}${n.toFixed(2)}`;
  }, [currency]);

  const busy = uploading || isPending || aiGenerating;

  // Load anchor whenever category changes
  useEffect(() => {
    loadAnchor(selectedCategory?.name);
  }, [selectedCategory?.name, loadAnchor]);

  const handleAIGenerate = useCallback(async () => {
    if (!form.name.trim()) { setError(t.editor_nameRequired); return; }
    setAiGenerating(true);
    setLastGeneratedUrl(null);
    setError('');
    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: form.name,
          description: form.description,
          category: selectedCategory?.name,
          // Pass style anchor so kontext can maintain visual consistency across the category
          ...(anchorUrl ? { style_anchor: anchorUrl } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t.editor_errorGeneratingImage);
      setGalleryUrl(data.url);
      setImagePreview(data.url);
      setLastGeneratedUrl(data.url);
      setImageFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      setError(err instanceof Error ? err.message : t.editor_errorGeneratingImage);
    } finally {
      setAiGenerating(false);
    }
  }, [form.name, form.description, selectedCategory?.name, anchorUrl, t]);

  const handleUrlSubmit = useCallback(() => {
    const url = urlValue.trim();
    if (!url) return;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      setError(t.editor_invalidURL);
      return;
    }
    // Only allow http/https URLs to prevent javascript: or data: injection
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      setError(t.editor_invalidURL);
      return;
    }
    setGalleryUrl(url);
    setImagePreview(url);
    setImageFile(null);
    setUrlValue('');
    setShowUrlInput(false);
    if (fileRef.current) fileRef.current.value = '';
  }, [urlValue, t]);

  const handleGallerySelect = useCallback((url: string) => {
    setGalleryUrl(url);
    setImagePreview(url);
    setImageFile(null);
    if (fileRef.current) fileRef.current.value = '';
  }, []);

  const handleImageSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError(t.editor_onlyImages); return; }
    if (file.size > 5 * 1024 * 1024) { setError(t.editor_maxFileSize); return; }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setGalleryUrl(null);
    setError('');
  }, [t]);

  const uploadImage = async (): Promise<string | null> => {
    if (!imageFile) return null;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', imageFile);
      const res = await fetch('/api/tenant/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      return data.url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.editor_errorUploadingImage);
      return null;
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) { setError(t.editor_nameRequired); return; }
    if (!form.category_id) { setError(t.editor_selectCategory); return; }
    const price = parseFloat(form.price);
    if (isNaN(price) || price < 0) { setError(t.editor_priceInvalid); return; }

    let imageUrl: string | null = galleryUrl;
    if (!imageUrl && imageFile) {
      imageUrl = await uploadImage();
      if (imageUrl === null && imageFile) return;
    }

    startTransition(async () => {
      try {
        const prepTime = form.prep_time_minutes ? parseInt(form.prep_time_minutes, 10) : null;
        const costPrice = form.cost_price !== '' ? parseFloat(form.cost_price) : null;
        const compareAtPrice = form.compare_at_price !== '' ? parseFloat(form.compare_at_price) : null;
        // Stock fields only mean anything while tracking is on. Turning tracking
        // off leaves stock_qty untouched rather than nulling it, so switching it
        // back on later restores the count the owner had entered.
        const stockQty = form.stock_qty !== '' ? parseInt(form.stock_qty, 10) : null;
        const lowStock = form.low_stock_threshold !== '' ? parseInt(form.low_stock_threshold, 10) : null;
        const inventory = {
          track_inventory: form.track_inventory,
          stock_qty: stockQty != null && !isNaN(stockQty) && stockQty >= 0 ? stockQty : null,
          low_stock_threshold:
            lowStock != null && !isNaN(lowStock) && lowStock > 0 ? lowStock : 5,
        };
        if (isEditing && product) {
          const data: Record<string, unknown> = {
            name: form.name,
            description: form.description,
            price,
            category_id: form.category_id,
            is_active: form.is_active,
            in_stock: form.in_stock,
            is_featured: form.is_featured,
            is_new: form.is_new,
            dine_in_only: form.dine_in_only,
            hide_image: form.hide_image,
            prep_time_minutes: !isNaN(prepTime as number) && prepTime !== null && prepTime > 0 ? prepTime : null,
            available_from: form.available_from || null,
            available_until: form.available_until || null,
            cost_price: costPrice != null && !isNaN(costPrice) && costPrice >= 0 ? costPrice : null,
            compare_at_price: compareAtPrice != null && !isNaN(compareAtPrice) && compareAtPrice > 0 ? compareAtPrice : null,
            dietary_tags: form.dietary_tags,
            translations: Object.keys(translations).length > 0 ? translations : null,
            station_id: form.station_id || null,
            ...inventory,
          };
          if (imageUrl) data.image_url = imageUrl;
          const res = await updateProduct(product.id, data);
          if (res.error) { setError(res.error); toastError(res.error); return; }
          setSaved(true);
          setShowLiveLink(true);
          toastSuccess(t.editor_productUpdated);
          setTimeout(() => { setSaved(false); router.refresh(); }, 1200);
        } else {
          const res = await createProduct({
            name: form.name,
            description: form.description,
            price,
            category_id: form.category_id,
            is_active: form.is_active,
            is_new: form.is_new,
            dine_in_only: form.dine_in_only,
            hide_image: form.hide_image,
            prep_time_minutes: !isNaN(prepTime as number) && prepTime !== null && prepTime > 0 ? prepTime : null,
            available_from: form.available_from || null,
            available_until: form.available_until || null,
            cost_price: costPrice != null && !isNaN(costPrice) && costPrice >= 0 ? costPrice : null,
            compare_at_price: compareAtPrice != null && !isNaN(compareAtPrice) && compareAtPrice > 0 ? compareAtPrice : null,
            dietary_tags: form.dietary_tags,
            ...(form.station_id ? { station_id: form.station_id } : {}),
            ...(form.track_inventory ? inventory : {}),
            ...(imageUrl ? { image_url: imageUrl } : {}),
          } as any);
          if (res.error) {
            if ((res as any).limitReached) {
              setUpgradeModal({ open: true, reason: res.error, suggestedPlan: 'pro' });
              return;
            }
            setError(res.error); toastError(res.error); return;
          }
          setSaved(true);
          toastSuccess(t.editor_productCreated);
          setTimeout(() => router.push('/app/menu/products'), 1200);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t.editor_unexpectedError);
      }
    });
  };

  const handleDelete = () => {
    if (!product || !confirm(t.editor_deleteConfirm)) return;
    startTransition(async () => {
      try {
        const res = await deleteProduct(product.id);
        if (res?.error) { setError(res.error); return; }
        router.push('/app/menu/products');
      } catch (err) {
        setError(err instanceof Error ? err.message : t.editor_errorDeleting);
      }
    });
  };

  const toggleTag = (tag: DietaryTag) => {
    setForm(prev => ({
      ...prev,
      dietary_tags: prev.dietary_tags.includes(tag)
        ? prev.dietary_tags.filter(dt => dt !== tag)
        : [...prev.dietary_tags, tag],
    }));
  };

  const removeImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setGalleryUrl(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="min-h-[calc(100vh-64px)]">
      {/* Sticky header. En mobile ancla DEBAJO del header de la app (sticky top-0
          h-14 z-30) → top-14; si no, el botón Guardar quedaba tapado al scrollear.
          En desktop la app usa sidebar lateral, así que top-0 es correcto. */}
      <div className="sticky top-14 md:top-0 z-30 bg-white border-b border-gray-200 px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => router.push('/app/menu/products')}
              className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-gray-900 truncate">
                {isEditing ? form.name || product.name : t.editor_newProduct}
              </h1>
              <p className="text-xs text-gray-500">
                {isEditing ? t.editor_editProduct : t.editor_create}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isEditing && (
              <button
                onClick={handleDelete}
                disabled={busy}
                className="dash-btn-secondary text-red-600 hover:bg-red-50 hover:border-red-200"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">{t.general_delete}</span>
              </button>
            )}
            <button
              onClick={() => router.push('/app/menu/products')}
              className="dash-btn-secondary"
            >
              {t.general_cancel}
            </button>
            {isEditing && (
              slug ? (
                <a
                  href={`/r/${slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'flex items-center gap-1.5 transition-all',
                    showLiveLink
                      ? 'dash-btn-primary bg-emerald-500 hover:bg-emerald-600 animate-pulse'
                      : 'dash-btn-secondary',
                  )}
                  title={dashLocale === 'en' ? 'View live menu' : 'Ver menú en vivo'}
                  onClick={() => setShowLiveLink(false)}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span className="hidden sm:inline">
                    {showLiveLink
                      ? (dashLocale === 'en' ? 'View live' : 'Ver en vivo')
                      : (dashLocale === 'en' ? 'View menu' : 'Ver menú')}
                  </span>
                </a>
              ) : (
                <button
                  disabled
                  className="dash-btn-secondary opacity-40 cursor-not-allowed"
                  title={dashLocale === 'en' ? 'Menu URL not configured' : 'URL del menú no configurada'}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span className="hidden sm:inline">
                    {dashLocale === 'en' ? 'View menu' : 'Ver menú'}
                  </span>
                </button>
              )
            )}
            <button
              onClick={handleSubmit}
              disabled={busy}
              className={cn('dash-btn-primary', saved && 'bg-emerald-600')}
            >
              {uploading ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> {t.editor_uploading}</>
              ) : isPending ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> {t.editor_saving}</>
              ) : saved ? (
                <><Check className="w-4 h-4" /> {t.editor_saved}</>
              ) : (
                <><Save className="w-4 h-4" /> {isEditing ? t.editor_save : t.editor_create}</>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 mt-4">
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl flex items-center justify-between text-sm">
            <span>{error}</span>
            <button onClick={() => setError('')} className="p-1 hover:bg-red-100 rounded-sm">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left column: Main info */}
          <div className="lg:col-span-2 space-y-6">

            {/* Basic info card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.editor_basicInfo}</h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t.editor_name}</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                    placeholder={t.editor_namePlaceholder}
                    className="dash-input"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t.editor_description}</label>
                  <textarea
                    value={form.description}
                    onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
                    placeholder={t.editor_descPlaceholder}
                    rows={4}
                    className="dash-input resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Image card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.editor_image}</h2>

              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleImageSelect}
                className="hidden"
              />

              {imagePreview ? (
                // tabIndex: en táctil (sin hover desde Tailwind 4) tocar la foto la
                // enfoca y muestra los botones; con teclado también se ven.
                <div className="relative group" tabIndex={0}>
                  <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-gray-100">
                    <Image
                      src={imagePreview}
                      alt="Preview"
                      fill
                      className="object-cover"
                      unoptimized={imagePreview.startsWith('blob:')}
                    />
                  </div>
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity rounded-lg flex items-center justify-center gap-2 flex-wrap p-2">
                    <button
                      onClick={() => fileRef.current?.click()}
                      className="px-3 py-2 bg-white rounded-lg text-sm font-medium hover:bg-gray-100 transition-colors"
                    >
                      <Camera className="w-4 h-4 inline mr-1" /> {t.editor_changeImage}
                    </button>
                    <button
                      onClick={() => setGalleryOpen(true)}
                      className="px-3 py-2 bg-white rounded-lg text-sm font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
                    >
                      <ImagePlus className="w-4 h-4 inline mr-1" /> {t.editor_fromGallery}
                    </button>
                    <button
                      onClick={handleAIGenerate}
                      disabled={aiGenerating}
                      className="px-3 py-2 bg-white rounded-lg text-sm font-medium text-purple-700 hover:bg-purple-50 transition-colors disabled:opacity-50"
                    >
                      {aiGenerating ? <Loader2 className="w-4 h-4 inline mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 inline mr-1" />} {t.editor_aiLabel}
                    </button>
                    <button
                      onClick={removeImage}
                      className="px-3 py-2 bg-white rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4 inline mr-1" /> {t.editor_removeImage}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="w-full aspect-video border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center gap-3">
                  <ImagePlus className="w-8 h-8 text-gray-400" />
                  <div className="flex items-center gap-2 flex-wrap justify-center">
                    <button
                      onClick={() => fileRef.current?.click()}
                      className="px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      {t.editor_uploadImage}
                    </button>
                    <button
                      onClick={() => setGalleryOpen(true)}
                      className="px-3 py-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                    >
                      {t.editor_fromGallery}
                    </button>
                    <button
                      onClick={handleAIGenerate}
                      disabled={aiGenerating}
                      className="px-3 py-1.5 text-sm font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors disabled:opacity-50"
                    >
                      {aiGenerating ? <><Loader2 className="w-3.5 h-3.5 inline mr-1 animate-spin" /> {t.editor_generatingAI}</> : <><Sparkles className="w-3.5 h-3.5 inline mr-1" /> {t.editor_generateAI}</>}
                    </button>
                    <button
                      onClick={() => setShowUrlInput(true)}
                      className="px-3 py-1.5 text-sm font-medium text-gray-600 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100 transition-colors"
                    >
                      <Link2 className="w-3.5 h-3.5 inline mr-1" /> {t.editor_fromURL}
                    </button>
                  </div>
                  {showUrlInput && (
                    <div className="flex items-center gap-2 w-full max-w-md px-4">
                      <input
                        type="url"
                        value={urlValue}
                        onChange={e => setUrlValue(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleUrlSubmit(); if (e.key === 'Escape') setShowUrlInput(false); }}
                        placeholder={t.editor_pasteURL}
                        className="dash-input flex-1 text-sm"
                        autoFocus
                      />
                      <button onClick={handleUrlSubmit} className="px-3 py-1.5 text-sm font-medium bg-emerald-500 text-white rounded-lg hover:bg-emerald-600">
                        OK
                      </button>
                      <button onClick={() => { setShowUrlInput(false); setUrlValue(''); }} className="p-1.5 text-gray-400 hover:text-gray-600">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  <span className="text-xs text-gray-400">{t.editor_fileFormats}</span>
                </div>
              )}

              {/* Display choice. Sits with the image, not with the badges above,
                  because it answers "what do we do with the photo" — and it is
                  the only way to list an item as a row while keeping the file. */}
              <div className="mt-3 pt-3 border-t border-gray-100">
                {imagePreview ? (
                  <label className="flex items-start justify-between gap-3 cursor-pointer">
                    <span className="min-w-0">
                      <span className="block text-sm text-gray-700">{t.editor_hideImage}</span>
                      <span className="block text-xs text-gray-400 mt-0.5 leading-snug">
                        {t.editor_hideImageHint}
                      </span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.hide_image}
                      onClick={() => setForm(prev => ({ ...prev, hide_image: !prev.hide_image }))}
                      className={cn(
                        'relative w-11 h-6 rounded-full transition-colors shrink-0 mt-0.5',
                        form.hide_image ? 'bg-emerald-500' : 'bg-gray-300',
                      )}
                    >
                      <span className={cn(
                        'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                        form.hide_image && 'translate-x-5',
                      )} />
                    </button>
                  </label>
                ) : (
                  <p className="text-xs text-gray-400 leading-snug">
                    {t.editor_hideImageNoPhoto}
                  </p>
                )}
              </div>

              {/* Anchor controls — shown after AI generation */}
              {selectedCategory?.name && (lastGeneratedUrl || anchorUrl) && (
                <div className="mt-3 pt-3 border-t border-gray-100">
                  {anchorUrl ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md overflow-hidden shrink-0">
                          <Image src={anchorUrl} alt="anchor" width={24} height={24} className="w-full h-full object-cover" unoptimized />
                        </div>
                        <span className="text-xs text-emerald-700 font-medium flex items-center gap-1">
                          <Anchor className="w-3 h-3" />
                          {dashLocale === 'en'
                            ? `Style reference active for "${selectedCategory.name}"`
                            : `Referencia de estilo activa para "${selectedCategory.name}"`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {lastGeneratedUrl && lastGeneratedUrl !== anchorUrl && (
                          <button
                            onClick={handleSetAnchor}
                            disabled={anchorSaving}
                            className="px-2 py-1 text-[11px] font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-md hover:bg-purple-100 transition-colors disabled:opacity-50"
                          >
                            {anchorSaving ? <Loader2 className="w-3 h-3 animate-spin inline" /> : dashLocale === 'en' ? 'Update reference' : 'Actualizar referencia'}
                          </button>
                        )}
                        <button
                          onClick={handleRemoveAnchor}
                          className="px-2 py-1 text-[11px] font-medium text-red-600 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 transition-colors"
                        >
                          {dashLocale === 'en' ? 'Remove' : 'Eliminar'}
                        </button>
                      </div>
                    </div>
                  ) : lastGeneratedUrl ? (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-gray-500">
                        {dashLocale === 'en'
                          ? `Set this image as the visual style reference for all "${selectedCategory.name}" products?`
                          : `¿Usar esta imagen como referencia de estilo para todos los productos de "${selectedCategory.name}"?`}
                      </p>
                      <button
                        onClick={handleSetAnchor}
                        disabled={anchorSaving}
                        className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors disabled:opacity-50"
                      >
                        {anchorSaving
                          ? <Loader2 className="w-3 h-3 animate-spin" />
                          : <Anchor className="w-3 h-3" />}
                        {dashLocale === 'en' ? 'Set as reference' : 'Definir como referencia'}
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Modifier Groups */}
            {isEditing && product && (
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold text-gray-900">{t.editor_modifierGroups}</h2>
                  <button
                    onClick={() => setShowPreview(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {dashLocale === 'en' ? 'Preview' : 'Vista previa'}
                  </button>
                </div>
                <ModifierGroupsEditor
                  productId={product.id}
                  groups={product.modifier_groups ?? []}
                  currency={currency}
                  onUpdate={setLiveGroups}
                  translatableLocales={availableLocales.filter(l => l !== defaultLocale)}
                />
              </div>
            )}

            {/* Translations */}
            {hasMultiLang && (
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <h2 className="text-sm font-semibold text-gray-900 mb-4">
                  <Languages className="w-4 h-4 inline mr-1.5" />
                  {t.editor_translations}
                </h2>
                <div className="space-y-4">
                  {availableLocales
                    .filter(l => l !== defaultLocale)
                    .map(locale => (
                      <div key={locale} className="p-4 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-2 mb-3">
                          <span className="text-lg">{getLocaleFlag(locale)}</span>
                          <span className="text-sm font-medium text-gray-700">{getLocaleLabel(locale)}</span>
                        </div>
                        <div className="space-y-3">
                          <input
                            value={translations[locale]?.name ?? ''}
                            onChange={e =>
                              setTranslations(prev => ({
                                ...prev,
                                [locale]: { ...prev[locale], name: e.target.value },
                              }))
                            }
                            placeholder={form.name || t.editor_translatedNamePlaceholder}
                            className="dash-input"
                          />
                          <textarea
                            value={translations[locale]?.description ?? ''}
                            onChange={e =>
                              setTranslations(prev => ({
                                ...prev,
                                [locale]: { ...prev[locale], description: e.target.value },
                              }))
                            }
                            placeholder={form.description || t.editor_translatedDescPlaceholder}
                            rows={2}
                            className="dash-input resize-none"
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Right column: Metadata */}
          <div className="space-y-6">

            {/* Status card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.products_status}</h2>
              <div className="space-y-3">
                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="flex items-center gap-2 text-sm text-gray-700">
                    {form.is_active ? <Eye className="w-4 h-4 text-emerald-600" /> : <EyeOff className="w-4 h-4 text-gray-400" />}
                    {t.editor_visibleInMenu}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.is_active}
                    onClick={() => setForm(prev => ({ ...prev, is_active: !prev.is_active }))}
                    className={cn(
                      'relative w-11 h-6 rounded-full transition-colors',
                      form.is_active ? 'bg-emerald-500' : 'bg-gray-300',
                    )}
                  >
                    <span className={cn(
                      'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                      form.is_active && 'translate-x-5',
                    )} />
                  </button>
                </label>

                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="flex items-center gap-2 text-sm text-gray-700">
                    {form.in_stock ? <PackageCheck className="w-4 h-4 text-emerald-600" /> : <PackageX className="w-4 h-4 text-red-500" />}
                    {t.editor_inStockLabel}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.in_stock}
                    onClick={() => setForm(prev => ({ ...prev, in_stock: !prev.in_stock }))}
                    className={cn(
                      'relative w-11 h-6 rounded-full transition-colors',
                      form.in_stock ? 'bg-emerald-500' : 'bg-gray-300',
                    )}
                  >
                    <span className={cn(
                      'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                      form.in_stock && 'translate-x-5',
                    )} />
                  </button>
                </label>

                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="flex items-center gap-2 text-sm text-gray-700">
                    <span className="text-base">🔥</span>
                    {t.editor_featured}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.is_featured}
                    onClick={() => setForm(prev => ({ ...prev, is_featured: !prev.is_featured }))}
                    className={cn(
                      'relative w-11 h-6 rounded-full transition-colors',
                      form.is_featured ? 'bg-orange-500' : 'bg-gray-300',
                    )}
                  >
                    <span className={cn(
                      'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                      form.is_featured && 'translate-x-5',
                    )} />
                  </button>
                </label>

                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="flex items-center gap-2 text-sm text-gray-700">
                    <span className="text-base">🆕</span>
                    {t.editor_isNew}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.is_new}
                    onClick={() => setForm(prev => ({ ...prev, is_new: !prev.is_new }))}
                    className={cn(
                      'relative w-11 h-6 rounded-full transition-colors',
                      form.is_new ? 'bg-blue-500' : 'bg-gray-300',
                    )}
                  >
                    <span className={cn(
                      'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                      form.is_new && 'translate-x-5',
                    )} />
                  </button>
                </label>

                <label className="flex items-center justify-between cursor-pointer group">
                  <span className="flex items-center gap-2 text-sm text-gray-700">
                    <span className="text-base">🍷</span>
                    {t.editor_dineInOnly}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.dine_in_only}
                    onClick={() => setForm(prev => ({ ...prev, dine_in_only: !prev.dine_in_only }))}
                    className={cn(
                      'relative w-11 h-6 rounded-full transition-colors',
                      form.dine_in_only ? 'bg-amber-500' : 'bg-gray-300',
                    )}
                  >
                    <span className={cn(
                      'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                      form.dine_in_only && 'translate-x-5',
                    )} />
                  </button>
                </label>
              </div>
            </div>

            {/* Pricing card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.editor_price}</h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1.5">
                    {dashLocale === 'en' ? 'Sale price' : 'Precio de venta'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium">
                      {currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.price}
                      onChange={e => setForm(prev => ({ ...prev, price: e.target.value }))}
                      placeholder="0.00"
                      className="dash-input text-lg font-semibold"
                      style={{ paddingLeft: '2rem' }}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1.5">
                    {dashLocale === 'en' ? 'Cost price (optional)' : 'Costo del producto (opcional)'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium">
                      {currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.cost_price}
                      onChange={e => setForm(prev => ({ ...prev, cost_price: e.target.value }))}
                      placeholder="0.00"
                      className="dash-input"
                      style={{ paddingLeft: '2rem' }}
                    />
                  </div>
                  {form.cost_price !== '' && parseFloat(form.price) > 0 && parseFloat(form.cost_price) >= 0 && (
                    <p className="text-xs text-gray-500 mt-1.5">
                      {dashLocale === 'en' ? 'Margin: ' : 'Margen: '}
                      <span className={
                        ((parseFloat(form.price) - parseFloat(form.cost_price)) / parseFloat(form.price)) * 100 >= 60
                          ? 'text-emerald-600 font-semibold'
                          : ((parseFloat(form.price) - parseFloat(form.cost_price)) / parseFloat(form.price)) * 100 >= 30
                            ? 'text-amber-500 font-semibold'
                            : 'text-red-500 font-semibold'
                      }>
                        {(((parseFloat(form.price) - parseFloat(form.cost_price)) / parseFloat(form.price)) * 100).toFixed(1)}%
                      </span>
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1.5">
                    {dashLocale === 'en' ? 'Compare-at price (optional — shows as strikethrough)' : 'Precio anterior (opcional — se muestra tachado)'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium">
                      {currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.compare_at_price}
                      onChange={e => setForm(prev => ({ ...prev, compare_at_price: e.target.value }))}
                      placeholder="0.00"
                      className="dash-input"
                      style={{ paddingLeft: '2rem' }}
                    />
                  </div>
                  {form.compare_at_price !== '' && parseFloat(form.compare_at_price) > 0 && parseFloat(form.price) > 0 && parseFloat(form.compare_at_price) > parseFloat(form.price) && (
                    <p className="text-xs text-emerald-600 font-semibold mt-1.5">
                      {dashLocale === 'en' ? 'Discount: ' : 'Descuento: '}
                      {Math.round((1 - parseFloat(form.price) / parseFloat(form.compare_at_price)) * 100)}% off
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Inventory card — the counts already existed on `products` and
                had their own /app/menu/inventory screen, but a dish's stock is
                decided while creating the dish, not on a separate page. */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.editor_inventory}</h2>

              <label className="flex items-center justify-between cursor-pointer group">
                <span className="flex items-center gap-2 text-sm text-gray-700">
                  <Boxes className={cn('w-4 h-4', form.track_inventory ? 'text-emerald-600' : 'text-gray-400')} />
                  {t.editor_trackInventory}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.track_inventory}
                  onClick={() => setForm(prev => ({ ...prev, track_inventory: !prev.track_inventory }))}
                  className={cn(
                    'relative w-11 h-6 rounded-full transition-colors shrink-0',
                    form.track_inventory ? 'bg-emerald-500' : 'bg-gray-300',
                  )}
                >
                  <span className={cn(
                    'absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform shadow-xs',
                    form.track_inventory && 'translate-x-5',
                  )} />
                </button>
              </label>
              <p className="text-xs text-gray-500 mt-1.5">{t.editor_trackInventoryHint}</p>

              {form.track_inventory && (
                <div className="mt-4 space-y-3">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1.5">{t.editor_stockQty}</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.stock_qty}
                      onChange={e => setForm(prev => ({ ...prev, stock_qty: e.target.value }))}
                      placeholder="0"
                      className="dash-input"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1.5">{t.editor_lowStockThreshold}</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.low_stock_threshold}
                      onChange={e => setForm(prev => ({ ...prev, low_stock_threshold: e.target.value }))}
                      placeholder="5"
                      className="dash-input"
                    />
                    <p className="text-xs text-gray-400 mt-1">{t.editor_lowStockHint}</p>
                  </div>
                  {form.stock_qty !== '' &&
                    parseInt(form.stock_qty, 10) > 0 &&
                    parseInt(form.stock_qty, 10) <= (parseInt(form.low_stock_threshold, 10) || 5) && (
                      <p className="text-xs font-semibold text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        {t.editor_stockWarning}
                      </p>
                    )}
                </div>
              )}
            </div>

            {/* Prep time card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-1">
                {dashLocale === 'en' ? 'Prep time (min)' : 'Tiempo de preparación (min)'}
              </h2>
              <p className="text-xs text-gray-500 mb-3">
                {dashLocale === 'en'
                  ? 'Used to suggest the ETA when accepting orders in Counter'
                  : 'Se usa para sugerir el tiempo estimado al aceptar órdenes en el Counter'}
              </p>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="120"
                  step="1"
                  value={form.prep_time_minutes}
                  onChange={e => setForm(prev => ({ ...prev, prep_time_minutes: e.target.value }))}
                  placeholder={dashLocale === 'en' ? 'e.g. 15' : 'Ej: 15'}
                  className="dash-input"
                />
              </div>
            </div>

            {/* Hours card — a dish served only part of the day (Oatmeal
                5:30–11 AM). Out of hours the menu greys it out with its hours
                and /api/orders refuses it. Local restaurant time. */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                <span>
                  <span className="block text-sm font-semibold text-gray-900">
                    {dashLocale === 'en' ? 'Only at certain hours' : 'Solo en un horario'}
                  </span>
                  <span className="block text-xs text-gray-500 mt-1">
                    {dashLocale === 'en'
                      ? 'Outside these hours the dish shows greyed out with its hours and cannot be ordered'
                      : 'Fuera de este horario el plato se ve gris con su horario y no se puede pedir'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={!!(form.available_from || form.available_until)}
                  onChange={e =>
                    setForm(prev =>
                      e.target.checked
                        ? { ...prev, available_from: '05:30', available_until: '11:00' }
                        : { ...prev, available_from: '', available_until: '' },
                    )
                  }
                  className="w-4 h-4 rounded-sm border-gray-300 text-emerald-500 focus:ring-emerald-400 shrink-0"
                />
              </label>
              {(form.available_from || form.available_until) && (
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="time"
                    value={form.available_from}
                    onChange={e => setForm(prev => ({ ...prev, available_from: e.target.value }))}
                    aria-label={dashLocale === 'en' ? 'From' : 'Desde'}
                    className="dash-input"
                  />
                  <span className="text-xs text-gray-400">{dashLocale === 'en' ? 'to' : 'a'}</span>
                  <input
                    type="time"
                    value={form.available_until}
                    onChange={e => setForm(prev => ({ ...prev, available_until: e.target.value }))}
                    aria-label={dashLocale === 'en' ? 'Until' : 'Hasta'}
                    className="dash-input"
                  />
                </div>
              )}
            </div>

            {/* Category card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.editor_category}</h2>
              <select
                value={form.category_id}
                onChange={e => setForm(prev => ({ ...prev, category_id: e.target.value }))}
                className="dash-input"
              >
                {categories.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.is_active === false ? ` (${dashLocale === 'en' ? 'hidden' : 'oculta'})` : ''}
                  </option>
                ))}
              </select>
              {selectedCategory && (
                <p className="mt-2 text-xs text-gray-500">
                  {t.editor_categoryNote.replace('{name}', selectedCategory.name)}
                </p>
              )}
              {selectedCategory?.is_active === false && (
                <p className="mt-2 text-xs font-medium text-amber-700">
                  {dashLocale === 'en'
                    ? 'This category is hidden: the dish is not shown in the store until you show the category.'
                    : 'Esta categoría está oculta: el plato no se ve en la tienda hasta que muestres la categoría.'}
                </p>
              )}
            </div>

            {/* Dietary tags card */}
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h2 className="text-sm font-semibold text-gray-900 mb-4">{t.editor_dietaryTags}</h2>
              <div className="flex flex-wrap gap-2">
                {DIETARY_TAGS.map(tag => {
                  const active = form.dietary_tags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id)}
                      className={cn(
                        'px-3 py-1.5 rounded-full text-xs font-medium border transition-all',
                        active
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300',
                      )}
                    >
                      {tag.emoji} {dashLocale === 'en' ? tag.labelEn : tag.labelEs}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* KDS Station card */}
            {kdsStations.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <h2 className="text-sm font-semibold text-gray-900 mb-1">
                  {dashLocale === 'en' ? '🍳 KDS Station' : '🍳 Estación KDS'}
                </h2>
                <p className="text-xs text-gray-500 mb-3">
                  {dashLocale === 'en'
                    ? 'Assign this product to a kitchen station'
                    : 'Asignar este producto a una estación de cocina'}
                </p>
                <select
                  value={form.station_id}
                  onChange={e => setForm(prev => ({ ...prev, station_id: e.target.value }))}
                  className="dash-input"
                >
                  <option value="">{dashLocale === 'en' ? 'No station (all)' : 'Sin estación (todas)'}</option>
                  {kdsStations.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Pairings card — only for existing products */}
            {isEditing && product && restaurantId && allProducts.length > 0 && (
              <PairingsEditor
                productId={product.id}
                restaurantId={restaurantId}
                allProducts={allProducts}
              />
            )}
          </div>
        </div>
      </div>

      <MediaPicker
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        onSelect={handleGallerySelect}
      />

      {/* La ficha de la tienda lee su diseño (ficha POS, cuadritos, notas) del
          StoreConfigProvider que pone MenuShell. Sin él caía al diseño viejo. */}
      {showPreview && (
        <StoreConfigProvider value={getStoreOverrides(slug ?? '')}>
        <CustomizationSheet
          product={liveProduct}
          editIndex={null}
          onClose={() => setShowPreview(false)}
          fmtPrice={fmtPreviewPrice}
          t={previewT}
          locale={previewLocale}
          defaultLocale={defaultLocale}
          timeZone={timeZone}
          isPreview
        />
        </StoreConfigProvider>
      )}

      <UpgradePromptModal
        open={upgradeModal.open}
        onClose={() => setUpgradeModal({ open: false })}
        reason={upgradeModal.reason}
        suggestedPlan={upgradeModal.suggestedPlan}
      />
    </div>
  );
}
