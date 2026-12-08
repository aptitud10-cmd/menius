/** Lo que /api/counter/driver-inbox le pasa al Counter (components/orders/counter/DriverInbox). */

export interface InboxAlert {
  id: string;
  driverName: string;
  orderNumber: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  createdAt: string;
}

export interface InboxHandin {
  id: string;
  driverName: string;
  amount: number;
  currency: string;
  count: number;
  handedAt: string;
}
