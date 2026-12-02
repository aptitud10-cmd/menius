'use server';

import { url } from '@/lib/site-url';
import { redirect } from 'next/navigation';
import { headers, cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimitAsync, getClientIPFromHeaders } from '@/lib/rate-limit';
import { verifyTurnstile } from '@/lib/turnstile';
import type { SignupInput, LoginInput } from '@/lib/validations';
import { safeNextPath } from '@/lib/safe-next';

/**
 * Uses the shared resolver — this file used to carry its own copy that read the
 * FIRST x-forwarded-for entry (client-controllable), so any attacker sending a
 * random XFF per request landed in a different bucket and the auth rate limits
 * below never triggered.
 */
async function getIPFromHeaders(): Promise<string> {
  return getClientIPFromHeaders(await headers());
}

// Same source as the (auth) layout: the menius_locale cookie ('en' or Spanish).
const AUTH_TEXT = {
  es: {
    tooManyAttempts: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
    captchaFailed: 'No pudimos verificar que eres una persona. Recarga la página e inténtalo de nuevo.',
    authError: 'No pudimos iniciar tu sesión. Inténtalo de nuevo.',
  },
  en: {
    tooManyAttempts: 'Too many attempts. Wait a few minutes and try again.',
    captchaFailed: "We couldn't verify you're human. Reload the page and try again.",
    authError: "We couldn't sign you in. Please try again.",
  },
} as const;

async function authText() {
  const cookieStore = await cookies();
  return cookieStore.get('menius_locale')?.value === 'en' ? AUTH_TEXT.en : AUTH_TEXT.es;
}

export async function signup(data: SignupInput & { turnstileToken?: string }) {
  const ip = await getIPFromHeaders();
  const { allowed } = await checkRateLimitAsync(`signup:${ip}`, { limit: 5, windowSec: 300 });
  if (!allowed) return { error: (await authText()).tooManyAttempts };

  const humanVerified = await verifyTurnstile(data.turnstileToken);
  if (!humanVerified) return { error: (await authText()).captchaFailed };

  const supabase = await createClient();

  const { data: signupData, error } = await supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      data: { full_name: data.full_name ?? '' },
    },
  });

  if (error) return { error: error.message };

  if (signupData?.user && !signupData.session) {
    return { success: 'confirm_email' };
  }

  redirect('/onboarding/create-restaurant');
}

export async function login(data: LoginInput & { turnstileToken?: string; next?: string }) {
  const ip = await getIPFromHeaders();
  const { allowed } = await checkRateLimitAsync(`login:${ip}`, { limit: 10, windowSec: 300 });
  if (!allowed) return { error: (await authText()).tooManyAttempts };

  const humanVerified = await verifyTurnstile(data.turnstileToken);
  if (!humanVerified) return { error: (await authText()).captchaFailed };

  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email: data.email,
    password: data.password,
  });

  if (error) return { error: error.message };

  // Check if user has a restaurant
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: (await authText()).authError };

  const { data: profile } = await supabase
    .from('profiles')
    .select('default_restaurant_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!profile) {
    redirect('/onboarding/create-restaurant');
  }

  if (profile.default_restaurant_id) {
    redirect(safeNextPath(data.next) ?? '/app');
  }
  redirect('/onboarding/create-restaurant');
}

export async function requestPasswordReset(email: string, turnstileToken?: string) {
  const ip = await getIPFromHeaders();
  const { allowed } = await checkRateLimitAsync(`reset:${ip}`, { limit: 3, windowSec: 300 });
  if (!allowed) return { error: (await authText()).tooManyAttempts };

  const humanVerified = await verifyTurnstile(turnstileToken);
  if (!humanVerified) return { error: (await authText()).captchaFailed };

  const supabase = await createClient();

  // Always succeed — never reveal whether an email is registered.
  // `type=recovery` va en el redirect porque con PKCE Supabase vuelve al
  // callback solo con ?code= (sin type): sin esto el callback no ponía la
  // cookie menius_pwd_recovery y updatePassword() rechazaba el cambio.
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: url('/auth/callback?next=/reset-password&type=recovery'),
  });

  return { success: true };
}

export async function updatePassword(newPassword: string) {
  if (!newPassword || newPassword.length < 8) {
    return { error: 'La contraseña debe tener al menos 8 caracteres' };
  }

  // Require the one-shot recovery cookie set by the email-link callback. Without
  // it, an already-logged-in user (e.g. on a shared device) could change the
  // password without knowing the current one. Recovery via email is unaffected.
  const cookieStore = await cookies();
  if (cookieStore.get('menius_pwd_recovery')?.value !== '1') {
    return { error: 'Enlace de recuperación inválido o expirado. Solicita uno nuevo.' };
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.updateUser({ password: newPassword });

  if (error) return { error: error.message };

  // Consume the cookie — single use.
  cookieStore.set({ name: 'menius_pwd_recovery', value: '', maxAge: 0, path: '/' });
  return { success: true };
}

export async function logout() {
  const supabase = await createClient();
  // Solo esta sesión. El default ('global') revoca TODAS las sesiones del
  // usuario, incluidas las tablets del mostrador vinculadas con código: el
  // dueño cerraba sesión en su computadora y el Counter dejaba de recibir pedidos.
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}
