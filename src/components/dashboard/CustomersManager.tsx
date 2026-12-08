'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Search, Phone, Mail, MapPin, Tag, ChevronDown, Users, TrendingUp, Clock, FileDown, QrCode } from 'lucide-react';
import { formatPrice } from '@/lib/utils';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';
import { clearCustomerIncidents } from '@/lib/actions/restaurant';
import { customerFlagLabel, type OrderIncident } from '@/lib/customer-incidents';
import { isSystemCustomerTag, OPT_IN_TAG, UNSUBSCRIBED_TAG } from '@/lib/marketing/lifecycle';

/** Etiquetas que el dueño puede ver y editar (sin las de consentimiento). */
const ownerTags = (tags: string[] | null | undefined) => (tags ?? []).filter(t => !isSystemCustomerTag(t));

interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  total_orders: number;
  total_spent: number;
  last_order_at: string | null;
  notes: string;
  tags: string[];
  created_at: string;
  /** customer-incidents: pedidos que no recibió o no pagó (0 = sin marca). */
  incident_count?: number;
  last_incident?: OrderIncident | null;
  last_incident_at?: string | null;
}

interface Props {
  restaurantId: string;
  currency: string;
}

type SortKey = 'last_order_at' | 'total_spent' | 'total_orders' | 'name';

export function CustomersManager({ currency }: Props) {
  const { t, locale } = useDashboardLocale();
  const en = locale === 'en';
  const [clearing, setClearing] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('last_order_at');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [editTags, setEditTags] = useState('');
  const [saving, setSaving] = useState(false);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [allTags, setAllTags] = useState<string[]>([]);

  const limit = 30;

  // Fetch distinct tags once on mount
  useEffect(() => {
    fetch('/api/tenant/customers?alltags=1')
      .then(r => r.json())
      .then(d => setAllTags(d.tags ?? []))
      .catch(() => {});
  }, []);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search,
        sort: sortBy,
        order: sortBy === 'name' ? 'asc' : 'desc',
        page: String(page),
        limit: String(limit),
      });
      if (filterTag) params.set('tag', filterTag);
      const res = await fetch(`/api/tenant/customers?${params}`);
      const data = await res.json();
      setCustomers(data.customers ?? []);
      setTotal(data.total ?? 0);
    } catch {
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [search, sortBy, page, filterTag]);

  useEffect(() => {
    const timeout = setTimeout(fetchCustomers, search ? 300 : 0);
    return () => clearTimeout(timeout);
  }, [fetchCustomers, search]);

  const selected = customers.find(c => c.id === selectedId);

  const openDetail = (c: Customer) => {
    setSelectedId(c.id);
    setEditNotes(c.notes || '');
    setEditTags(ownerTags(c.tags).join(', '));
  };

  const saveNotes = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      await fetch('/api/tenant/customers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedId,
          notes: editNotes,
          // Las de consentimiento las conserva la API; acá nunca viajan.
          tags: editTags.split(',').map(t => t.trim()).filter(t => t && !isSystemCustomerTag(t)),
        }),
      });
      fetchCustomers();
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  };

  const unflag = async (id: string) => {
    setClearing(true);
    try {
      const res = await clearCustomerIncidents(id);
      if (!('error' in res)) fetchCustomers();
    } finally {
      setClearing(false);
    }
  };

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const totalPages = Math.ceil(total / limit);

  const topSpender = customers.length > 0
    ? customers.reduce((a, b) => a.total_spent > b.total_spent ? a : b)
    : null;
  const avgSpend = customers.length > 0
    ? customers.reduce((s, c) => s + c.total_spent, 0) / customers.length
    : 0;

  return (
    <div className="space-y-6">
      <h1 className="dash-heading">{t.nav_customers}</h1>
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-gray-500 text-xs mb-1">
            <Users className="w-3.5 h-3.5" /> {t.customers_total}
          </div>
          <p className="text-xl font-bold text-gray-900">{total}</p>
        </div>
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-gray-500 text-xs mb-1">
            <TrendingUp className="w-3.5 h-3.5" /> {t.customers_avgSpend}
          </div>
          <p className="text-xl font-bold text-gray-900">{formatPrice(avgSpend, currency, locale)}</p>
        </div>
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-gray-500 text-xs mb-1">
            <TrendingUp className="w-3.5 h-3.5" /> {t.customers_topCustomer}
          </div>
          <p className="text-sm font-semibold text-gray-900 truncate">{topSpender?.name || '—'}</p>
          <p className="text-xs text-gray-500">{topSpender ? formatPrice(topSpender.total_spent, currency, locale) : ''}</p>
        </div>
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-gray-500 text-xs mb-1">
            <Clock className="w-3.5 h-3.5" /> {t.customers_lastOrder}
          </div>
          <p className="text-sm font-semibold text-gray-900">
            {customers[0]?.last_order_at ? formatDate(customers[0].last_order_at) : '—'}
          </p>
        </div>
      </div>

      {/* Search + Sort */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
          <input
            type="text"
            placeholder={t.customers_searchPlaceholder}
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm text-gray-900 placeholder-gray-500 focus:outline-hidden focus:ring-1 focus:ring-emerald-500/30"
          />
        </div>
        {/* Orden + CSV en una fila: en el teléfono el select ocupa el ancho que
            queda; desde sm vuelve a su ancho natural al lado del buscador. */}
        <div className="flex gap-3">
          <div className="relative flex-1 min-w-0 sm:flex-none">
            <select
              value={sortBy}
              onChange={e => { setSortBy(e.target.value as SortKey); setPage(1); }}
              className="w-full sm:w-auto appearance-none bg-white border border-gray-200 rounded-xl px-4 py-2.5 pr-10 text-sm text-gray-700 focus:outline-hidden focus:ring-1 focus:ring-emerald-500/30"
            >
              <option value="last_order_at">{t.customers_sortLastOrder}</option>
              <option value="total_spent">{t.customers_sortMostSpent}</option>
              <option value="total_orders">{t.customers_sortMostOrders}</option>
              <option value="name">{t.customers_sortNameAZ}</option>
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
          </div>
          <button
            onClick={() => {
              import('@/lib/export-csv').then(({ downloadCSV }) => {
                // Encabezados y fechas en el idioma del panel.
                const rows = customers.map(c => {
                  const lastOrder = c.last_order_at
                    ? new Date(c.last_order_at).toLocaleDateString(en ? 'en-US' : 'es-MX')
                    : '';
                  const tags = (c.tags || []).join('; ');
                  return en
                    ? {
                        name: c.name || '',
                        email: c.email || '',
                        phone: c.phone || '',
                        address: c.address || '',
                        orders: c.total_orders,
                        total_spent: c.total_spent,
                        last_order: lastOrder,
                        tags,
                        notes: c.notes || '',
                      }
                    : {
                        nombre: c.name || '',
                        email: c.email || '',
                        telefono: c.phone || '',
                        direccion: c.address || '',
                        ordenes: c.total_orders,
                        total_gastado: c.total_spent,
                        ultima_orden: lastOrder,
                        etiquetas: tags,
                        notas: c.notes || '',
                      };
                });
                downloadCSV(rows, `${en ? 'customers' : 'clientes'}-${new Date().toISOString().slice(0, 10)}`);
              });
            }}
            className="shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-700 font-medium hover:bg-gray-50 transition-colors"
          >
            <FileDown className="w-4 h-4" />
            CSV
          </button>
        </div>
      </div>

      {/* Tag filter chips */}
      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => { setFilterTag(null); setPage(1); }}
            className={`px-3 py-1 text-xs rounded-full border font-medium transition-colors ${filterTag === null ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-emerald-400 hover:text-emerald-600'}`}
          >
            {t.customers_all}
          </button>
          {allTags.filter(tag => !isSystemCustomerTag(tag)).map(tag => (
            <button
              key={tag}
              onClick={() => { setFilterTag(filterTag === tag ? null : tag); setPage(1); }}
              className={`px-3 py-1 text-xs rounded-full border font-medium transition-colors ${filterTag === tag ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-emerald-400 hover:text-emerald-600'}`}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="bg-gray-50 border border-gray-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : customers.length === 0 ? (
          <div className="text-center py-20">
            <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-700 font-semibold text-sm mb-1">
              {search ? t.customers_noResults : t.customers_empty}
            </p>
            {!search && (
              <Link
                href="/app/tables"
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-xl hover:bg-emerald-700 transition-colors"
              >
                <QrCode className="w-4 h-4" />
                {t.nav_tables ?? 'Ver QR de mesas'}
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-medium">{t.customers_customerCol}</th>
                  <th className="text-left px-4 py-3 font-medium hidden md:table-cell">{t.customers_contactCol}</th>
                  <th className="text-right px-4 py-3 font-medium">{t.customers_ordersCol}</th>
                  <th className="text-right px-4 py-3 font-medium">{t.customers_totalSpentCol}</th>
                  <th className="text-right px-4 py-3 font-medium hidden sm:table-cell">{t.customers_lastOrderCol}</th>
                  <th className="text-right px-4 py-3 font-medium hidden lg:table-cell">{t.customers_tagsCol}</th>
                </tr>
              </thead>
              <tbody>
                {customers.map(c => (
                  <tr
                    key={c.id}
                    onClick={() => openDetail(c)}
                    className={`border-b border-gray-200 hover:bg-gray-50 cursor-pointer transition-colors ${selectedId === c.id ? 'bg-emerald-50' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <p className="text-gray-900 font-medium truncate max-w-[200px]">
                        {(c.incident_count ?? 0) > 0 && (
                          <span className="mr-1.5 inline-block px-1.5 py-0.5 text-[10px] font-bold rounded-sm bg-red-50 text-red-600 border border-red-200 align-middle">
                            ⚠ {c.incident_count}
                          </span>
                        )}
                        {c.name || t.customers_noName}
                      </p>
                      {c.address && <p className="text-gray-600 text-xs truncate max-w-[200px]">{c.address}</p>}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <div className="space-y-0.5">
                        {c.phone && (
                          <div className="flex items-center gap-1.5 text-gray-400 text-xs">
                            <Phone className="w-3 h-3" /> {c.phone}
                          </div>
                        )}
                        {c.email && (
                          <div className="flex items-center gap-1.5 text-gray-400 text-xs">
                            <Mail className="w-3 h-3" /> {c.email}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-gray-900">{c.total_orders}</td>
                    <td className="px-4 py-3 text-right text-emerald-400 font-medium">{formatPrice(c.total_spent, currency, locale)}</td>
                    <td className="px-4 py-3 text-right text-gray-500 text-xs hidden sm:table-cell">{formatDate(c.last_order_at)}</td>
                    <td className="px-4 py-3 text-right hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1 justify-end">
                        {ownerTags(c.tags).slice(0, 3).map(t => (
                          <span key={t} className="px-2 py-0.5 text-[10px] rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
                            {t}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
            <p className="text-xs text-gray-500">{total} {t.customers_paginationLabel}</p>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="px-3 py-1.5 text-xs rounded-lg bg-gray-50 border border-gray-200 text-gray-600 disabled:opacity-30 hover:bg-gray-100 transition-colors"
              >
                {t.customers_previous}
              </button>
              <span className="px-3 py-1.5 text-xs text-gray-500">{page} / {totalPages}</span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(p => p + 1)}
                className="px-3 py-1.5 text-xs rounded-lg bg-gray-50 border border-gray-200 text-gray-600 disabled:opacity-30 hover:bg-gray-100 transition-colors"
              >
                {t.customers_next}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Panel */}
      {selected && (
        <div className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{selected.name || t.customers_noName}</h3>
              <p className="text-xs text-gray-500">{t.customers_customerSince} {formatDate(selected.created_at)}</p>
            </div>
            <button
              onClick={() => setSelectedId(null)}
              className="text-gray-600 hover:text-gray-900 transition-colors text-sm"
            >
              {t.customers_close}
            </button>
          </div>

          {(selected.incident_count ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="flex-1 min-w-[200px] text-sm font-semibold text-red-700">
                ⚠ {customerFlagLabel(
                  {
                    incident_count: selected.incident_count ?? 0,
                    last_incident: selected.last_incident ?? null,
                    last_incident_at: selected.last_incident_at ?? null,
                  },
                  en,
                )}
                <span className="block text-xs font-normal text-red-600 mt-0.5">
                  {en
                    ? 'Their next orders show an alert in the Counter. With card payments on, they must pay online.'
                    : 'Sus próximos pedidos llegan al Counter con una alerta. Si cobras con tarjeta, tiene que pagar online.'}
                </span>
              </p>
              <button
                onClick={() => unflag(selected.id)}
                disabled={clearing}
                className="px-3 py-2 rounded-lg text-sm font-semibold bg-white border border-red-200 text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                {en ? 'Remove flag' : 'Quitar marca'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-[10px] text-gray-600 uppercase tracking-wider mb-1">{t.customers_ordersLabel}</p>
              <p className="text-gray-900 font-semibold">{selected.total_orders}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-600 uppercase tracking-wider mb-1">{t.customers_totalSpent}</p>
              <p className="text-emerald-600 font-semibold">{formatPrice(selected.total_spent, currency, locale)}</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-600 uppercase tracking-wider mb-1">{t.customers_avgTicket}</p>
              <p className="text-gray-900 font-semibold">
                {selected.total_orders > 0
                  ? formatPrice(selected.total_spent / selected.total_orders, currency, locale)
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-gray-600 uppercase tracking-wider mb-1">{t.customers_lastOrderCol}</p>
              <p className="text-gray-900 text-sm">{formatDate(selected.last_order_at)}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {selected.phone && (
              <a
                href={`tel:${selected.phone}`}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 text-sm hover:bg-blue-500/20 transition-colors"
              >
                <Phone className="w-4 h-4" /> {t.customers_call}
              </a>
            )}
            {selected.email && (
              <a
                href={`mailto:${selected.email}`}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-400 text-sm hover:bg-violet-500/20 transition-colors"
              >
                <Mail className="w-4 h-4" /> Email
              </a>
            )}
          </div>

          {selected.address && (
            <div className="flex items-start gap-2 text-sm text-gray-400">
              <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{selected.address}</span>
            </div>
          )}

          {/* Consentimiento de marketing: solo lectura (lo decide el cliente). */}
          {(selected.tags ?? []).some(isSystemCustomerTag) && (
            <div className="flex flex-wrap items-center gap-2">
              {(selected.tags ?? []).includes(UNSUBSCRIBED_TAG) ? (
                <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                  {t.customers_marketingUnsubscribed}
                </span>
              ) : (selected.tags ?? []).includes(OPT_IN_TAG) ? (
                <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {t.customers_marketingOptIn}
                </span>
              ) : null}
              <span className="text-xs text-gray-400">{t.customers_marketingConsentHint}</span>
            </div>
          )}

          <div>
            <label className="text-xs text-gray-500 font-medium flex items-center gap-1.5 mb-2">
              <Tag className="w-3.5 h-3.5" /> {t.customers_tagsLabel}
            </label>
            <input
              type="text"
              value={editTags}
              onChange={e => setEditTags(e.target.value)}
              placeholder={t.customers_tagsPlaceholder}
              className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-900 placeholder-gray-500 focus:outline-hidden focus:ring-1 focus:ring-emerald-500/30"
            />
          </div>

          <div>
            <label className="text-xs text-gray-500 font-medium mb-2 block">{t.customers_internalNotes}</label>
            <textarea
              value={editNotes}
              onChange={e => setEditNotes(e.target.value)}
              rows={3}
              placeholder={t.customers_notesPlaceholder}
              className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-900 placeholder-gray-500 focus:outline-hidden focus:ring-1 focus:ring-emerald-500/30 resize-none"
            />
          </div>

          <button
            onClick={saveNotes}
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition-colors disabled:opacity-50"
          >
            {saving ? t.customers_saving : t.customers_saveNotesTags}
          </button>
        </div>
      )}
    </div>
  );
}
