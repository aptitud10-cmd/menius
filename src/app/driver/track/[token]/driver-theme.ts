'use client';

/**
 * Colores de la página del repartidor (mismo sistema que la app MENIUS Driver):
 * mapa a pantalla completa + hoja inferior. De noche (después de la puesta de
 * sol donde está el restaurante) pasa sola a oscuro, como la app: de noche una
 * pantalla blanca encandila en la moto.
 */

import { createContext, useContext, useEffect, useState } from 'react';

export type Palette = {
  night: boolean;
  page: string; sheet: string; ink: string; sub: string; faint: string; k: string;
  line: string; border: string; tile: string; grab: string; soft: string;
  chip: string; chipInk: string;
  noteBg: string; noteFg: string;
  cashBg: string; cashFg: string;
  paidBg: string; paidFg: string;
  green: string; greenInk: string;
  blue: string; blueGlow: string;
  red: string; redSoft: string;
  amberBg: string; amberFg: string;
  infoBg: string; infoFg: string;
  slideBg: string; slideFg: string; thumbBg: string; thumbFg: string;
  offBg: string; offFg: string; offThumb: string;
  dim: string; shadow: string;
};

const DAY: Palette = {
  night: false,
  page: '#E6E9E6', sheet: '#FFFFFF', ink: '#111816', sub: '#55605C', faint: '#7A8580', k: '#6B7671',
  line: '#E7EBE9', border: '#E1E6E3', tile: '#F1F3F2', grab: '#D5DBD8', soft: '#F4F6F5',
  chip: '#FFFFFF', chipInk: '#111816',
  noteBg: '#FFF8E6', noteFg: '#6B4A00',
  cashBg: '#FFF1E0', cashFg: '#B54708',
  paidBg: '#E3F8F3', paidFg: '#047A67',
  green: '#05C8A7', greenInk: '#04241E',
  blue: '#1D4ED8', blueGlow: 'rgba(29,78,216,.35)',
  red: '#B42318', redSoft: '#FDECEA',
  amberBg: '#FFF4E0', amberFg: '#7A4A0B',
  infoBg: '#EEF3FF', infoFg: '#1E3A8A',
  slideBg: '#111816', slideFg: '#FFFFFF', thumbBg: '#FFFFFF', thumbFg: '#111816',
  offBg: '#E7EBE9', offFg: '#7A8580', offThumb: '#C9D1CD',
  dim: 'rgba(14,20,18,.5)', shadow: '0 -6px 24px rgba(17,24,22,.12)',
};

const NIGHT: Palette = {
  night: true,
  page: '#0E1412', sheet: '#151C19', ink: '#F3F6F4', sub: '#9AA6A1', faint: '#86928D', k: '#9AA6A1',
  line: '#26302C', border: '#2E3833', tile: '#1F2825', grab: '#2E3833', soft: '#1C2522',
  chip: '#151C19', chipInk: '#F3F6F4',
  noteBg: '#2A2414', noteFg: '#F2D27A',
  cashBg: '#3A2412', cashFg: '#FFB86B',
  paidBg: '#0F2E28', paidFg: '#5EE0C4',
  green: '#05C8A7', greenInk: '#04241E',
  blue: '#3B82F6', blueGlow: 'rgba(59,130,246,.35)',
  red: '#F87171', redSoft: '#3A1A1A',
  amberBg: '#3A2A12', amberFg: '#F5C26B',
  infoBg: '#16213A', infoFg: '#A5C0FF',
  slideBg: '#F3F6F4', slideFg: '#0E1412', thumbBg: '#0E1412', thumbFg: '#F3F6F4',
  offBg: '#1F2825', offFg: '#86928D', offThumb: '#2E3833',
  dim: 'rgba(0,0,0,.55)', shadow: '0 -6px 24px rgba(0,0,0,.4)',
};

export const palette = (night: boolean): Palette => (night ? NIGHT : DAY);

const ThemeCtx = createContext<Palette>(DAY);
export const DriverThemeProvider = ThemeCtx.Provider;
export const useP = () => useContext(ThemeCtx);

/** Altura del sol en grados (fórmula corta de la NOAA, error < 1°: sobra). */
export function sunElevation(lat: number, lng: number, date: Date): number {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86_400_000 - 10_957.5; // días desde J2000
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  const h = (gmst * 15 + lng) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(h)) / rad;
}

/**
 * ¿Es de noche donde está el restaurante? Sin coordenadas, por la hora del
 * teléfono (19 a 6). `?theme=night|day` lo fuerza (pruebas y capturas).
 */
export function useNight(lat: number | null | undefined, lng: number | null | undefined): boolean {
  const [night, setNight] = useState(false);
  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get('theme');
    const calc = () => {
      if (forced === 'night') return true;
      if (forced === 'day') return false;
      const now = new Date();
      if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) return sunElevation(lat, lng, now) < -2;
      const h = now.getHours();
      return h >= 19 || h < 6;
    };
    setNight(calc());
    const id = setInterval(() => setNight(calc()), 5 * 60_000);
    return () => clearInterval(id);
  }, [lat, lng]);
  return night;
}
