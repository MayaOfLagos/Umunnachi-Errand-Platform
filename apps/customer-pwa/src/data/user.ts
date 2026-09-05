export const user = {
  id: 'usr_nzube_okeke',
  name: 'Nzube Okeke',
  phone: '+234 803 555 0104',
  email: 'nzube@example.com',
  avatarBg: 'from-orange-400 to-orange-600',
  location: {
    label: 'Ozzuh Village',
    sub: 'Umunnachi, Anambra',
  },
  memberSince: '2024-06-14',
  ordersCompleted: 24,
  referralCode: 'NZUBE2027',
} as const;

export const notificationsCount = 3;

export const addresses = [
  {
    id: 'addr_1',
    label: 'Home',
    line1: '12 Market Road',
    line2: "Behind St. Patrick's Church",
    village: 'Ozzuh Village',
    isDefault: true,
  },
  {
    id: 'addr_2',
    label: "Mama's compound",
    line1: 'Nkwo Junction',
    line2: 'Opposite Golden Guinea',
    village: 'Nkwelle Village',
    isDefault: false,
  },
] as const;
