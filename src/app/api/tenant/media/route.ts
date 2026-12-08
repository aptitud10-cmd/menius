export const dynamic = 'force-dynamic';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { NextRequest, NextResponse } from 'next/server';
import { getTenant } from '@/lib/auth/get-tenant';

/** Quién usa una foto: un plato, la opción de un plato, o el logo/portada de una tienda. */
interface PhotoUsage {
  kind: 'product' | 'option' | 'logo' | 'cover';
  name: string;
}

const PAGE = 1000;

/**
 * Clave de una foto dentro del bucket: `<userId>/<base>` sin el sufijo de
 * tamaño, así `x__lg.jpg`, `x__md.webp` y `x__sm.webp` cuentan como la MISMA
 * foto (se borran juntas). Un archivo sin sufijo es su propia clave.
 */
function photoKey(path: string): string {
  return path.replace(/__(lg|md|sm)\.(jpg|webp)$/, '');
}

/** De una URL pública (o /render/image/) saca la ruta dentro de product-images. */
function pathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = '/product-images/';
  const i = url.indexOf(marker);
  if (i === -1) return null;
  const raw = url.slice(i + marker.length).split(/[?#]/)[0];
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Todo lo que en la base apunta a fotos de la carpeta `<userId>/`, en TODAS las
 * tiendas del dueño (la carpeta es por usuario, no por tienda): platos, opciones
 * de platos (modifier_options.image_url) y logo/portada de la tienda.
 * Devuelve clave de foto → quién la usa. Lanza si alguna consulta falla: sin
 * saberlo, no se borra nada.
 */
async function findPhotoUsages(userId: string): Promise<Map<string, PhotoUsage[]>> {
  const admin = createAdminClient();
  const folder = `%/product-images/${userId}/%`;
  const usages = new Map<string, PhotoUsage[]>();
  const add = (url: string | null | undefined, usage: PhotoUsage) => {
    const path = pathFromUrl(url);
    if (!path || !path.startsWith(`${userId}/`)) return;
    const key = photoKey(path);
    const list = usages.get(key) ?? [];
    list.push(usage);
    usages.set(key, list);
  };

  const { data: restaurants, error: rErr } = await admin
    .from('restaurants')
    .select('id, name, logo_url, cover_image_url')
    .eq('owner_user_id', userId);
  if (rErr) throw rErr;
  const owned = (restaurants ?? []) as { id: string; name: string; logo_url: string | null; cover_image_url: string | null }[];
  if (owned.length === 0) return usages;
  const ids = owned.map(r => r.id);

  for (const r of owned) {
    add(r.logo_url, { kind: 'logo', name: r.name });
    add(r.cover_image_url, { kind: 'cover', name: r.name });
  }

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('products')
      .select('id, name, image_url')
      .in('restaurant_id', ids)
      .like('image_url', folder)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as { id: string; name: string; image_url: string | null }[];
    for (const p of rows) add(p.image_url, { kind: 'product', name: p.name });
    if (rows.length < PAGE) break;
  }

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('modifier_options')
      .select('id, name, image_url, modifier_groups!inner(products!inner(name, restaurant_id))')
      .like('image_url', folder)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as {
      id: string;
      name: string;
      image_url: string | null;
      modifier_groups: { products: { name: string; restaurant_id: string } | null } | null;
    }[];
    for (const o of rows) {
      const product = o.modifier_groups?.products;
      // Solo opciones de platos de las tiendas del dueño.
      if (!product || !ids.includes(product.restaurant_id)) continue;
      add(o.image_url, { kind: 'option', name: `${product.name} (${o.name})` });
    }
    if (rows.length < PAGE) break;
  }

  return usages;
}

export async function GET() {
  try {
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const supabase = await createClient();
    // storage.list() devuelve como mucho 100 por defecto: se pagina hasta el final.
    const files: { id: string | null; name: string; created_at: string | null; metadata: Record<string, unknown> | null }[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabase.storage
        .from('product-images')
        .list(tenant.userId, { limit: PAGE, offset, sortBy: { column: 'created_at', order: 'desc' } });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      const page = data ?? [];
      files.push(...page);
      if (page.length < PAGE) break;
    }

    // "En uso" es informativo: si la consulta falla, la galería se muestra igual
    // (el DELETE vuelve a comprobarlo y ahí sí se niega).
    let usages = new Map<string, PhotoUsage[]>();
    try {
      usages = await findPhotoUsages(tenant.userId);
    } catch {
      /* sin marca "En uso" */
    }

    const images = files
      .filter(f => !f.id?.startsWith('.') && f.name !== '.emptyFolderPlaceholder')
      // Las versiones chica e intermedia (`__sm.webp`, `__md.webp`) son gemelas
      // de `__lg.jpg`: las pide el menú, pero en la galería serían la MISMA foto
      // repetida.
      .filter(f => !f.name.endsWith('__sm.webp') && !f.name.endsWith('__md.webp'))
      .map(f => {
        const path = `${tenant.userId}/${f.name}`;
        const { data } = supabase.storage.from('product-images').getPublicUrl(path);
        const meta = f.metadata ?? {};
        return {
          name: f.name,
          path,
          url: data.publicUrl,
          size: typeof meta.size === 'number' ? meta.size : 0,
          contentType: typeof meta.mimetype === 'string' ? meta.mimetype : 'image/unknown',
          createdAt: f.created_at,
          usedBy: usages.get(photoKey(path)) ?? [],
        };
      });

    return NextResponse.json({ images });
  } catch {
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const { path: filePath } = await request.json();
    if (!filePath || typeof filePath !== 'string') {
      return NextResponse.json({ error: 'Ruta de archivo requerida' }, { status: 400 });
    }

    if (!filePath.startsWith(`${tenant.userId}/`)) {
      return NextResponse.json({ error: 'Acceso denegado' }, { status: 403 });
    }

    // Una foto que usa un plato, una opción o el logo/portada NO se borra: el
    // plato quedaría con la imagen rota en la tienda.
    let usedBy: PhotoUsage[];
    try {
      usedBy = (await findPhotoUsages(tenant.userId)).get(photoKey(filePath)) ?? [];
    } catch {
      return NextResponse.json({ error: 'No se pudo comprobar si la foto está en uso' }, { status: 500 });
    }
    if (usedBy.length > 0) {
      return NextResponse.json({ error: 'in_use', usedBy }, { status: 409 });
    }

    const supabase = await createClient();
    // Borrar la grande borra también sus gemelas chica e intermedia (ver product-image-upload.ts).
    const paths = filePath.endsWith('__lg.jpg')
      ? [filePath, filePath.replace(/__lg\.jpg$/, '__sm.webp'), filePath.replace(/__lg\.jpg$/, '__md.webp')]
      : [filePath];
    const { error } = await supabase.storage
      .from('product-images')
      .remove(paths);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
