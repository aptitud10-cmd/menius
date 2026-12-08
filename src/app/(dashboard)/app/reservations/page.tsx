import { getDashboardContext } from '@/lib/get-dashboard-context';
import { ReservationsManager, type ReservationSettings } from '@/components/dashboard/ReservationsManager';
import { resolveTimezone } from '@/lib/date-utils';
import { restaurantToday } from '@/lib/reservations/booking';

export default async function ReservationsPage() {
  const { supabase, restaurantId } = await getDashboardContext();

  // "Hoy" es el del restaurante, no el UTC del servidor: a las 8 pm de Nueva
  // York ya es mañana en UTC y las reservas de esta noche no se cargaban.
  const { data: restaurant } = await supabase
    .from('restaurants')
    .select('timezone, reservations_enabled, reservation_slot_minutes, reservation_max_party_size, reservation_open_days, reservation_open_time, reservation_close_time')
    .eq('id', restaurantId)
    .maybeSingle();

  const timezone = resolveTimezone(restaurant?.timezone as string | null | undefined);
  const today = restaurantToday(timezone);

  const { data: reservations } = await supabase
    .from('reservations')
    .select('id, customer_name, customer_phone, customer_email, party_size, reserved_date, reserved_time, notes, status, created_at')
    .eq('restaurant_id', restaurantId)
    .gte('reserved_date', today)
    .order('reserved_date', { ascending: true })
    .order('reserved_time', { ascending: true })
    .limit(200);

  const settings: ReservationSettings = {
    reservations_enabled: restaurant?.reservations_enabled === true,
    reservation_slot_minutes: restaurant?.reservation_slot_minutes ?? null,
    reservation_max_party_size: restaurant?.reservation_max_party_size ?? null,
    reservation_open_days: restaurant?.reservation_open_days ?? null,
    reservation_open_time: restaurant?.reservation_open_time ?? null,
    reservation_close_time: restaurant?.reservation_close_time ?? null,
  };

  return (
    <div>
      <ReservationsManager
        restaurantId={restaurantId}
        initialReservations={reservations ?? []}
        settings={settings}
        today={today}
      />
    </div>
  );
}
