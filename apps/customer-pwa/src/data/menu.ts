export interface MenuItem {
  id: string;
  vendorId: string;
  name: string;
  description: string;
  priceKobo: number;
  emoji: string;
  bgGradient: string;
  section: string;
  isPopular?: boolean;
  isSpicy?: boolean;
  isNew?: boolean;
  available: boolean;
}

export const menuItems: MenuItem[] = [
  // Mama Ngozi Kitchen
  {
    id: 'mn-1',
    vendorId: 'mama-ngozi',
    name: 'Jollof rice + beef',
    description: 'Smoky party jollof with peppered beef and plantain',
    priceKobo: 350000,
    emoji: '🍛',
    bgGradient: 'from-orange-300 to-orange-500',
    section: 'Mains',
    isPopular: true,
    available: true,
  },
  {
    id: 'mn-2',
    vendorId: 'mama-ngozi',
    name: 'Egusi soup + pounded yam',
    description: 'Melon-seed stew with assorted meat',
    priceKobo: 400000,
    emoji: '🍲',
    bgGradient: 'from-lime-400 to-emerald-600',
    section: 'Mains',
    isPopular: true,
    available: true,
  },
  {
    id: 'mn-3',
    vendorId: 'mama-ngozi',
    name: 'Ofe Nsala',
    description: 'White soup with catfish and Utazi',
    priceKobo: 380000,
    emoji: '🥣',
    bgGradient: 'from-white to-cream-200',
    section: 'Mains',
    available: true,
  },
  {
    id: 'mn-4',
    vendorId: 'mama-ngozi',
    name: 'Peppered snail',
    description: 'Flame-grilled with atarodo',
    priceKobo: 500000,
    emoji: '🐌',
    bgGradient: 'from-amber-400 to-red-600',
    section: 'Sides',
    isSpicy: true,
    available: true,
  },
  {
    id: 'mn-5',
    vendorId: 'mama-ngozi',
    name: 'Zobo drink · 1L',
    description: 'Chilled hibiscus with pineapple + ginger',
    priceKobo: 120000,
    emoji: '🥤',
    bgGradient: 'from-red-400 to-rose-600',
    section: 'Drinks',
    available: true,
  },
  {
    id: 'mn-6',
    vendorId: 'mama-ngozi',
    name: 'Chapman · 500ml',
    description: 'House blend',
    priceKobo: 100000,
    emoji: '🍹',
    bgGradient: 'from-red-400 to-orange-500',
    section: 'Drinks',
    available: false,
  },
  // Oye Market Express
  {
    id: 'om-1',
    vendorId: 'oye-market',
    name: 'Garri · 1 paint',
    description: 'Ijebu-style, freshly milled',
    priceKobo: 180000,
    emoji: '🍚',
    bgGradient: 'from-yellow-200 to-amber-400',
    section: 'Staples',
    isPopular: true,
    available: true,
  },
  {
    id: 'om-2',
    vendorId: 'oye-market',
    name: 'Egusi · 1 custard',
    description: 'De-shelled, ready to grind',
    priceKobo: 220000,
    emoji: '🥜',
    bgGradient: 'from-yellow-300 to-orange-500',
    section: 'Staples',
    available: true,
  },
  {
    id: 'om-3',
    vendorId: 'oye-market',
    name: 'Palm oil · 1 bottle',
    description: 'Locally pressed, unfiltered',
    priceKobo: 250000,
    emoji: '🫗',
    bgGradient: 'from-red-400 to-orange-600',
    section: 'Staples',
    available: true,
  },
  {
    id: 'om-4',
    vendorId: 'oye-market',
    name: 'Fresh tomatoes · basket',
    description: 'Ripe roma, best for stew',
    priceKobo: 350000,
    emoji: '🍅',
    bgGradient: 'from-red-400 to-red-600',
    section: 'Produce',
    isPopular: true,
    available: true,
  },
  {
    id: 'om-5',
    vendorId: 'oye-market',
    name: 'Yam tubers · pack of 3',
    description: 'Puna yam, harvest fresh',
    priceKobo: 900000,
    emoji: '🥔',
    bgGradient: 'from-amber-300 to-yellow-600',
    section: 'Produce',
    available: true,
  },
  // Chidi Suya Spot
  {
    id: 'cs-1',
    vendorId: 'chidi-suya',
    name: 'Beef suya wrap',
    description: 'Kilishi-style, yaji spice, onions + tomato',
    priceKobo: 250000,
    emoji: '🌯',
    bgGradient: 'from-red-400 to-orange-700',
    section: 'Grills',
    isPopular: true,
    isSpicy: true,
    available: true,
  },
  {
    id: 'cs-2',
    vendorId: 'chidi-suya',
    name: 'Chicken kebab',
    description: '3 skewers with grilled pepper',
    priceKobo: 300000,
    emoji: '🍗',
    bgGradient: 'from-amber-400 to-red-600',
    section: 'Grills',
    available: true,
  },
  {
    id: 'cs-3',
    vendorId: 'chidi-suya',
    name: 'Peppered gizzard',
    description: 'Fried + tossed in atarodo',
    priceKobo: 220000,
    emoji: '🌶️',
    bgGradient: 'from-red-500 to-rose-700',
    section: 'Sides',
    isNew: true,
    isSpicy: true,
    available: true,
  },
  // HealthPlus Pharmacy
  {
    id: 'hp-1',
    vendorId: 'health-plus',
    name: 'Paracetamol · 500mg × 20',
    description: 'For fever + headaches',
    priceKobo: 30000,
    emoji: '💊',
    bgGradient: 'from-red-300 to-rose-500',
    section: 'OTC',
    isPopular: true,
    available: true,
  },
  {
    id: 'hp-2',
    vendorId: 'health-plus',
    name: 'Vitamin C · 1000mg × 30',
    description: 'Effervescent tablets',
    priceKobo: 80000,
    emoji: '🍊',
    bgGradient: 'from-orange-300 to-orange-500',
    section: 'Wellness',
    available: true,
  },
  {
    id: 'hp-3',
    vendorId: 'health-plus',
    name: 'Baby formula · Nan 1',
    description: '400g tin, sealed',
    priceKobo: 850000,
    emoji: '🍼',
    bgGradient: 'from-sky-200 to-sky-500',
    section: 'Baby care',
    available: true,
  },
];

export function menuFor(vendorId: string): MenuItem[] {
  return menuItems.filter((m) => m.vendorId === vendorId);
}

export function menuById(id: string): MenuItem | undefined {
  return menuItems.find((m) => m.id === id);
}
