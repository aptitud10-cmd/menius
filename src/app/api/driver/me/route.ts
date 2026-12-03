/**
 * GET /api/driver/me
 * Devuelve el perfil del driver autenticado por JWT de Supabase.
 * Usado por la app nativa para saber qué driver es el usuario logueado.
 */
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createClientFromToken, createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDriverAuthUser } from "@/lib/auth/driver-auth";
import { createLogger } from "@/lib/logger";
import { captureError } from "@/lib/error-reporting";

const logger = createLogger("api/driver/me");

export async function GET(req: NextRequest) {
  // Leer usuario desde el JWT (header Bearer en la app, cookie en web)
  const user = await getDriverAuthUser(req);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Construir cliente autenticado con el JWT del driver (respeta RLS)
  const authHeader =
    req.headers.get("authorization") ?? req.headers.get("Authorization");
  const bearer = authHeader?.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : null;
  const supabase = bearer
    ? createClientFromToken(bearer)
    : await createClient();

  // Buscar el driver vinculado al usuario autenticado
  const { data: driver, error: dbError } = await supabase
    .from("drivers")
    .select("id, restaurant_id, name, phone, phone_e164, is_active")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (dbError) {
    logger.error("Error al buscar driver por auth_user_id", {
      userId: user.id,
      message: dbError.message,
    });
    captureError(dbError, { route: "GET /api/driver/me", userId: user.id });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }

  if (!driver) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }

  if (!driver.is_active) {
    return NextResponse.json(
      { error: "Driver account is inactive" },
      { status: 403 },
    );
  }

  // Nombre del restaurante para el inicio de la app. Admin client: el driver no
  // tiene política de lectura sobre restaurants; solo se lee SU restaurante.
  const { data: restaurant } = await createAdminClient()
    .from("restaurants")
    .select("name")
    .eq("id", driver.restaurant_id)
    .maybeSingle();

  return NextResponse.json({
    driverId: driver.id,
    restaurantId: driver.restaurant_id,
    restaurantName: (restaurant?.name as string | undefined) ?? null,
    name: driver.name,
    // phone_e164 es la fuente de verdad del login OTP; phone (legacy POS) de fallback.
    phone: driver.phone_e164 ?? driver.phone ?? null,
  });
}
