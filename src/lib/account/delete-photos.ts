import type { SupabaseClient } from '@supabase/supabase-js';
import { SHARED_ANCHOR_URLS } from '@/lib/seed-style-anchors';

const PAGE = 1000;
const REMOVE_BATCH = 500;

/** Fotos de esta cuenta que otras tiendas usan de referencia (seed-style-anchors): se quedan. */
const SHARED_PATHS = new Set(SHARED_ANCHOR_URLS.map((u) => u.split('/product-images/')[1]));

/** Todas las carpetas de `product-images` donde se guardan fotos de un dueño y sus restaurantes. */
export function accountPhotoFolders(userId: string, restaurantIds: string[]): string[] {
  return [
    userId,
    ...restaurantIds.flatMap((id) => [
      `ai/${id}`, `opt/${id}`, `anchors/${id}`, `admin-regen/${id}`, `ai-enhance/r-${id}`, `ai-generate/r-${id}`,
    ]),
  ];
}

/** Pedidos con foto de entrega. Se leen ANTES de borrar el restaurante: después ya no existen. */
export async function ordersWithPhoto(db: SupabaseClient, restaurantIds: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from('orders')
      .select('id')
      .in('restaurant_id', restaurantIds)
      .not('delivery_photo_url', 'is', null)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    ids.push(...data.map((o) => o.id as string));
    if (data.length < PAGE) return ids;
  }
}

async function listFiles(db: SupabaseClient, bucket: string, folder: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage
      .from(bucket)
      .list(folder, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`${bucket}/${folder}: ${error.message}`);
    for (const f of data) {
      const path = `${folder}/${f.name}`;
      // Una subcarpeta viene sin id.
      if (f.id === null) files.push(...(await listFiles(db, bucket, path)));
      else files.push(path);
    }
    if (data.length < PAGE) return files;
  }
}

async function removeFolders(db: SupabaseClient, bucket: string, folders: string[]): Promise<number> {
  const files: string[] = [];
  for (let i = 0; i < folders.length; i += 10) {
    const lists = await Promise.all(folders.slice(i, i + 10).map((f) => listFiles(db, bucket, f)));
    files.push(...lists.flat());
  }
  const own = bucket === 'product-images' ? files.filter((f) => !SHARED_PATHS.has(f)) : files;
  for (let i = 0; i < own.length; i += REMOVE_BATCH) {
    const { error } = await db.storage.from(bucket).remove(own.slice(i, i + REMOVE_BATCH));
    if (error) throw new Error(`${bucket}: ${error.message}`);
  }
  return own.length;
}

/** Borra las fotos del menú y las de entrega. Lanza si algo no se pudo borrar. */
export async function deleteAccountPhotos(
  db: SupabaseClient,
  a: { userId: string; restaurantIds: string[]; orderIds: string[] },
): Promise<number> {
  const results = await Promise.allSettled([
    removeFolders(db, 'product-images', accountPhotoFolders(a.userId, a.restaurantIds)),
    removeFolders(db, 'order-photos', a.orderIds.map((id) => `delivery/${id}`)),
  ]);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) throw failed.reason;
  return results.reduce((n, r) => n + (r.status === 'fulfilled' ? r.value : 0), 0);
}
