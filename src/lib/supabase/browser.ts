import { createBrowserClient } from '@supabase/ssr';

let client: ReturnType<typeof createBrowserClient> | null = null;

export function getSupabaseBrowser() {
  if (client) return client;

  client = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );

  return client;
}

/**
 * Llamar ANTES de suscribirse a `postgres_changes` de tablas con RLS (orders).
 *
 * Al cargar la página el canal se abría antes de que la sesión terminara de
 * leerse, y la suscripción nacía con el rol `anon`: Realtime guarda el rol con
 * el que se creó y no lo cambia cuando la sesión llega después. Con `anon` el
 * restaurante no puede ver sus pedidos → el canal en vivo nunca entregaba nada
 * (además fallaba con "permission denied for table restaurants") y los pedidos
 * llegaban solo por el sondeo de 30 s (Pedro 2026-12-02: "tarda casi 10 s").
 */
export async function authRealtime(supabase: ReturnType<typeof getSupabaseBrowser> = getSupabaseBrowser()): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) await supabase.realtime.setAuth(token);
  } catch {
    // Sin sesión legible: se suscribe igual; el sondeo sigue cubriendo.
  }
}
