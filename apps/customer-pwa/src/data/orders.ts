export type OrderStatus =
  | 'created'
  | 'vendor_accepted'
  | 'runner_accepted'
  | 'picked_up'
  | 'en_route'
  | 'delivered'
  | 'cancelled';

export interface OrderItem {
  name: string;
  qty: number;
  unitPriceKobo: number;
  emoji: string;
}

export interface Order {
  id: string;
  ref: string;
  type: 'vendor' | 'errand' | 'diaspora';
  vendorId?: string;
  vendorName?: string;
  vendorEmoji?: string;
  items: OrderItem[];
  subtotalKobo: number;
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  totalKobo: number;
  status: OrderStatus;
  placedAt: string;
  etaMinutes?: number;
  pickupCode?: string;
  runner?: {
    name: string;
    initials: string;
    rating: number;
    trips: number;
    plate: string;
    phone: string;
  };
  dropoff: {
    label: string;
    line: string;
  };
}

export const orders: Order[] = [
  {
    id: 'ord_active_1',
    ref: 'E1029',
    type: 'vendor',
    vendorId: 'mama-ngozi',
    vendorName: 'Mama Ngozi Kitchen',
    vendorEmoji: '🍲',
    items: [
      { name: 'Jollof rice + beef', qty: 2, unitPriceKobo: 350000, emoji: '🍛' },
      { name: 'Zobo drink · 1L', qty: 1, unitPriceKobo: 120000, emoji: '🥤' },
    ],
    subtotalKobo: 820000,
    deliveryFeeKobo: 60000,
    serviceFeeKobo: 20000,
    totalKobo: 900000,
    status: 'en_route',
    placedAt: new Date(Date.now() - 22 * 60 * 1000).toISOString(),
    etaMinutes: 8,
    pickupCode: '5829',
    runner: {
      name: 'Chukwudi Okoro',
      initials: 'CO',
      rating: 4.9,
      trips: 128,
      plate: 'ANM-234-KJ',
      phone: '+234 812 555 0021',
    },
    dropoff: {
      label: 'Home',
      line: '12 Market Road · Ozzuh',
    },
  },
  {
    id: 'ord_past_1',
    ref: 'E1024',
    type: 'vendor',
    vendorId: 'the-slice',
    vendorName: 'The Slice · Umuahia',
    vendorEmoji: '🍕',
    items: [
      { name: 'Pepperoni pizza · 12"', qty: 1, unitPriceKobo: 720000, emoji: '🍕' },
      { name: 'Chicken wings · 6pcs', qty: 1, unitPriceKobo: 280000, emoji: '🍗' },
    ],
    subtotalKobo: 1000000,
    deliveryFeeKobo: 90000,
    serviceFeeKobo: 25000,
    totalKobo: 1115000,
    status: 'delivered',
    placedAt: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
    dropoff: {
      label: 'Home',
      line: '12 Market Road · Ozzuh',
    },
  },
  {
    id: 'ord_past_2',
    ref: 'E1018',
    type: 'errand',
    items: [
      { name: 'Buy 5 kg of ice from Oye', qty: 1, unitPriceKobo: 250000, emoji: '📦' },
    ],
    subtotalKobo: 250000,
    deliveryFeeKobo: 80000,
    serviceFeeKobo: 20000,
    totalKobo: 350000,
    status: 'delivered',
    placedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
    dropoff: {
      label: 'Home',
      line: '12 Market Road · Ozzuh',
    },
  },
  {
    id: 'ord_past_3',
    ref: 'E0997',
    type: 'diaspora',
    vendorId: 'oye-market',
    vendorName: 'Oye Market Express',
    vendorEmoji: '🛒',
    items: [
      { name: 'Care package · groceries', qty: 1, unitPriceKobo: 1850000, emoji: '📦' },
    ],
    subtotalKobo: 1850000,
    deliveryFeeKobo: 120000,
    serviceFeeKobo: 30000,
    totalKobo: 2000000,
    status: 'delivered',
    placedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    dropoff: {
      label: "Mama's compound",
      line: 'Nkwo Junction · Nkwelle',
    },
  },
  {
    id: 'ord_past_4',
    ref: 'E0983',
    type: 'vendor',
    vendorId: 'health-plus',
    vendorName: 'HealthPlus Pharmacy',
    vendorEmoji: '💊',
    items: [
      { name: 'Paracetamol × 2 packs', qty: 2, unitPriceKobo: 30000, emoji: '💊' },
      { name: 'Vitamin C 1000mg', qty: 1, unitPriceKobo: 80000, emoji: '🍊' },
    ],
    subtotalKobo: 140000,
    deliveryFeeKobo: 70000,
    serviceFeeKobo: 15000,
    totalKobo: 225000,
    status: 'cancelled',
    placedAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString(),
    dropoff: {
      label: 'Home',
      line: '12 Market Road · Ozzuh',
    },
  },
];

export function getOrder(id: string): Order | undefined {
  return orders.find((o) => o.id === id);
}

export const activeOrder = orders.find(
  (o) => o.status !== 'delivered' && o.status !== 'cancelled',
);
