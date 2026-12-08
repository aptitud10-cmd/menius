export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getTenant } from '@/lib/auth/get-tenant';
import { revalidatePublicMenuForRestaurant } from '@/lib/revalidate-public-menu';

const ALLOWED_PATCH_FIELDS = ['in_stock', 'stock_qty', 'low_stock_threshold', 'track_inventory'];

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const tenant = await getTenant();
    if (!tenant) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await req.json();
    const patch: Record<string, unknown> = {};
    for (const key of ALLOWED_PATCH_FIELDS) {
      if (key in body) patch[key] = body[key];
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'Sin campos válidos para actualizar' }, { status: 400 });
    }

    const supabase = await createClient();
    // Se devuelve la fila tal como quedó: el trigger trg_update_stock_status
    // puede cambiar in_stock (cantidad <= 0 → agotado; de 0 a > 0 → disponible),
    // así que lo que se mandó no es necesariamente lo que se guardó.
    const { data: product, error } = await supabase
      .from('products')
      .update(patch)
      .eq('id', params.id)
      .eq('restaurant_id', tenant.restaurantId)
      .select('id, in_stock, stock_qty, low_stock_threshold, track_inventory')
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!product) return NextResponse.json({ error: 'Producto no encontrado' }, { status: 404 });
    await revalidatePublicMenuForRestaurant(supabase, tenant.restaurantId);
    return NextResponse.json({ success: true, product });
  } catch {
    return NextResponse.json({ error: 'Error interno' }, { status: 500 });
  }
}
