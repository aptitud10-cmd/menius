export const dynamic = 'force-dynamic';

/**
 * GET /api/tenant/orders/last-orders?ids=<uuid>,<uuid>
 * "La última vez pidió…" para el aviso de pedido nuevo del Counter (etapa 2).
 * Ruta y no server action: las server actions del cliente van en fila, y esta
 * consulta no debe demorar el "Aceptar" que se toca justo después.
 */
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenant } from '@/lib/auth/get-tenant';
import { createLogger } from '@/lib/logger';
import { queryCustomerLastOrders } from '@/lib/orders/customer-last-order-query';

const logger = createLogger('last-orders');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('ids') ?? '';
  const ids = [...new Set(raw.split(',').map((x) => x.trim()).filter((x) => UUID.test(x)))].slice(0, 10);
  if (ids.length === 0) return NextResponse.json({ error: 'invalid' }, { status: 400 });

  // Tablet sin PIN incluida: solo nombres de platos y fecha del mismo restaurante.
  const tenant = await getTenant({ allowDevice: true });
  if (!tenant) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  try {
    const lastOrders = await queryCustomerLastOrders(createAdminClient(), tenant.restaurantId, ids);
    return NextResponse.json({ lastOrders }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    logger.error('last orders failed', { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: 'read_failed' }, { status: 500 });
  }
}
