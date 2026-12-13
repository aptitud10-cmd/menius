'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Users, Plus, Trash2, Loader2, Bike, Phone, ToggleLeft, ToggleRight, Smartphone, X, Check, Pencil, Tablet } from 'lucide-react';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { useToast } from '@/components/dashboard/DashToast';
import type { DashboardTranslations } from '@/lib/dashboard-translations';
import { PAIRING_ALPHABET, PAIRING_CODE_LENGTH } from '@/lib/device-pairing-alphabet';
import { TipsPayoutSection } from '@/components/dashboard/TipsPayoutSection';

interface Driver {
  id: string;
  name: string;
  phone: string;
  is_active: boolean;
}

/** Vincula la app nativa del repartidor con el código que muestra la app (mismo gesto que la tablet del Counter). */
function DriverLinkModal({ driver, t, onClose }: { driver: Driver; t: DashboardTranslations; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "error" | "done">("idle");
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const complete = code.length === PAIRING_CODE_LENGTH;

  const clean = (raw: string) => {
    let out = "";
    for (const ch of raw.toUpperCase()) {
      if (PAIRING_ALPHABET.includes(ch)) out += ch;
      if (out.length === PAIRING_CODE_LENGTH) break;
    }
    return out;
  };

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!complete || state === "sending") return;
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/tenant/drivers/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: driver.id, code }),
      });
      if (res.ok) { setState("done"); return; }
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      setError(d.error === "code_not_found" || d.error === "invalid_code" ? t.drivers_linkCodeNotFound : t.drivers_linkError);
      setState("error");
    } catch {
      setError(t.drivers_linkError);
      setState("error");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
      style={{ paddingTop: "max(1rem, env(safe-area-inset-top))", paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="driver-link-title"
    >
      <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <h3 id="driver-link-title" className="text-base font-bold text-gray-900">
            {t.drivers_linkTitle} {driver.name}
          </h3>
          <button onClick={onClose} aria-label={t.drivers_linkDone} className="p-2 -m-2 text-gray-400 hover:text-gray-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {state === "done" ? (
          <div className="text-center py-4" role="status">
            <div className="w-12 h-12 mx-auto rounded-full bg-emerald-100 flex items-center justify-center">
              <Check className="w-6 h-6 text-emerald-600" strokeWidth={3} />
            </div>
            <p className="mt-3 text-sm text-gray-700"><span className="font-semibold text-gray-900">{driver.name}</span> {t.drivers_linkSuccess}</p>
            <button onClick={onClose} className="mt-5 w-full py-3 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 transition text-sm">
              {t.drivers_linkDone}
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <ol className="space-y-1.5 text-sm text-gray-700 list-decimal pl-5">
              <li>{t.drivers_linkStep1}</li>
              <li>{t.drivers_linkStep2}</li>
            </ol>

            {/* Un input real (teclado, pegar, autocompletar) debajo de seis casillas pintadas. */}
            <label className="relative mt-4 flex justify-center gap-2" onClick={() => inputRef.current?.focus()}>
              <input
                ref={inputRef}
                className="absolute inset-0 opacity-0 text-base"
                value={code}
                onChange={e => { setCode(clean(e.target.value)); if (state === "error") setState("idle"); }}
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="one-time-code"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                aria-label={t.drivers_linkCodeLabel}
                maxLength={12}
              />
              {Array.from({ length: PAIRING_CODE_LENGTH }).map((_, i) => (
                <span
                  key={i}
                  className={`w-10 h-12 rounded-xl border-2 flex items-center justify-center text-2xl font-bold text-gray-900 font-display ${
                    state === "error" ? "border-red-300 bg-red-50" : i === code.length ? "border-emerald-500 bg-white" : "border-gray-200 bg-gray-50"
                  } ${i === 2 ? "mr-2" : ""}`}
                >
                  {code[i] ?? ""}
                </span>
              ))}
            </label>

            {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
            <p className="mt-3 text-xs text-gray-500">{t.drivers_linkHint}</p>

            <button
              type="submit"
              disabled={!complete || state === "sending"}
              className="mt-4 w-full py-3 flex items-center justify-center gap-2 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 transition text-sm disabled:opacity-40"
            >
              {state === "sending" && <Loader2 className="w-4 h-4 animate-spin" />}
              {t.drivers_linkSubmit}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// Mismos topes que valida /api/tenant/drivers (POST: 400 si se pasan).
const DRIVER_NAME_MAX = 100;
const DRIVER_PHONE_MAX = 30;

function DriversSection({ t }: { t: DashboardTranslations }) {
  const { error: toastError } = useToast();
  const [linking, setLinking] = useState<Driver | null>(null);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');

  const fetch_ = useCallback(async () => {
    setLoading(true);
    const res = await fetch('/api/tenant/drivers');
    const data = await res.json();
    setDrivers(data.drivers ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetch_(); }, [fetch_]);

  // Si el alta falla, el formulario queda abierto con lo escrito y se avisa
  // (antes se cerraba siempre y el repartidor no aparecía, sin ningún aviso).
  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/tenant/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone }),
      });
      if (!res.ok) {
        toastError(t.drivers_addError);
        return;
      }
      setName(''); setPhone(''); setShowForm(false);
      fetch_();
    } catch {
      toastError(t.drivers_addError);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (d: Driver) => {
    await fetch('/api/tenant/drivers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: d.id, is_active: !d.is_active }),
    });
    fetch_();
  };

  const startEdit = (d: Driver) => {
    setEditId(d.id); setEditName(d.name); setEditPhone(d.phone ?? '');
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editId || !editName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/tenant/drivers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editId, name: editName, phone: editPhone }),
      });
      if (!res.ok) {
        toastError(t.drivers_saveError);
        return;
      }
      setEditId(null);
      fetch_();
    } catch {
      toastError(t.drivers_saveError);
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: string) => {
    if (!confirm(t.drivers_deleteConfirm)) return;
    await fetch('/api/tenant/drivers', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    fetch_();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <Bike className="w-7 h-7 text-emerald-500 shrink-0" />
          <h1 className="dash-heading">{t.drivers_title}</h1>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 transition text-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          {t.drivers_add}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleAdd} className="bg-white border border-gray-200 rounded-xl p-4 mb-4 flex gap-3 flex-wrap items-end">
          <div>
            <label className="block text-xs text-gray-500 mb-1">{t.drivers_name}</label>
            <input value={name} onChange={e => setName(e.target.value)} required maxLength={DRIVER_NAME_MAX}
              className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" placeholder="John Doe" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">{t.drivers_phone}</label>
            <input value={phone} onChange={e => setPhone(e.target.value)} maxLength={DRIVER_PHONE_MAX} type="tel"
              className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" placeholder="+1 555 123 4567" />
          </div>
          <button type="submit" disabled={saving}
            className="flex items-center gap-1 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">
            {saving && <Loader2 className="w-3 h-3 animate-spin" />}
            {t.drivers_save}
          </button>
          <button type="button" onClick={() => setShowForm(false)} className="px-3 py-2 bg-gray-100 text-gray-500 rounded-lg text-sm">{t.drivers_cancel}</button>
        </form>
      )}

      {loading ? (
        <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : drivers.length === 0 ? (
        <div className="text-center py-10 text-gray-500">
          <Bike className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm">{t.drivers_noDrivers}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {drivers.map(d => editId === d.id ? (
            <form key={d.id} onSubmit={saveEdit} className="bg-white border border-emerald-300 rounded-xl p-3 flex gap-3 flex-wrap items-end">
              <div>
                <label className="block text-xs text-gray-500 mb-1">{t.drivers_name}</label>
                <input value={editName} onChange={e => setEditName(e.target.value)} required maxLength={DRIVER_NAME_MAX} autoFocus
                  className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" placeholder="John Doe" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">{t.drivers_phone}</label>
                <input value={editPhone} onChange={e => setEditPhone(e.target.value)} maxLength={DRIVER_PHONE_MAX}
                  className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm" placeholder="+1 555 123 4567" />
              </div>
              <button type="submit" disabled={saving}
                className="flex items-center gap-1 px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold disabled:opacity-50">
                {saving && <Loader2 className="w-3 h-3 animate-spin" />}
                {t.drivers_save}
              </button>
              <button type="button" onClick={() => setEditId(null)} className="px-3 py-2 bg-gray-100 text-gray-500 rounded-lg text-sm">{t.drivers_cancel}</button>
            </form>
          ) : (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 bg-white border border-gray-200 rounded-xl p-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-700 font-bold text-sm">
                  {d.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="font-medium text-gray-900 text-sm">{d.name}</p>
                  {d.phone && (
                    <div className="flex items-center gap-1 text-gray-500 text-xs">
                      <Phone className="w-3 h-3" />{d.phone}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {d.is_active && (
                  <button
                    onClick={() => setLinking(d)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    {t.drivers_linkApp}
                  </button>
                )}
                <span className={`text-xs font-medium ${d.is_active ? 'text-emerald-600' : 'text-gray-400'}`}>
                  {d.is_active ? t.drivers_active : t.drivers_inactive}
                </span>
                <button onClick={() => toggle(d)} className="p-1 hover:bg-gray-100 rounded-lg transition">
                  {d.is_active ? <ToggleRight className="w-5 h-5 text-emerald-500" /> : <ToggleLeft className="w-5 h-5 text-gray-400" />}
                </button>
                <button onClick={() => startEdit(d)} aria-label={t.drivers_edit} title={t.drivers_edit} className="p-1 hover:bg-gray-100 text-gray-400 hover:text-gray-700 rounded-lg transition">
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => del(d.id)} className="p-1 hover:bg-red-50 text-gray-400 hover:text-red-400 rounded-lg transition">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {linking && <DriverLinkModal driver={linking} t={t} onClose={() => setLinking(null)} />}
    </div>
  );
}

/**
 * Equipo: las cuentas para empleados todavía no existen. "Invitar miembro" solo
 * guardaba una fila en staff_members que nadie leía (sin correo, sin acceso, sin
 * roles aplicados), así que se reemplazó por este aviso. La API y la tabla se
 * quedan (api/ai/chat las lee). Lo que sí funciona en esta página son los
 * repartidores.
 */
export default function StaffContent() {
  const { t, locale } = useDashboardLocale();

  return (
    <div className="space-y-6 pb-10">
      <DriversSection t={t} />

      <TipsPayoutSection locale={locale} />

      <section
        aria-labelledby="team-soon-title"
        className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-gray-100 text-gray-500 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="team-soon-title" className="text-base font-bold text-gray-900">{t.staff_soonTitle}</h2>
              <span className="text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                {t.staff_soonBadge}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-gray-600">{t.staff_soonDesc}</p>
            <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-gray-50 border border-gray-100 p-3">
              <Tablet className="w-4 h-4 text-gray-500 mt-0.5 shrink-0" />
              <p className="text-sm text-gray-700">{t.staff_soonToday}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
