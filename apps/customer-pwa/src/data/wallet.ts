export type TxType = 'fund' | 'spend' | 'tip' | 'refund' | 'referral';

export interface Transaction {
  id: string;
  type: TxType;
  title: string;
  subtitle: string;
  amountKobo: number; // positive
  at: string;
  status: 'completed' | 'pending' | 'failed';
}

export const wallet = {
  balanceKobo: 845000,
  spentThisMonthKobo: 1230000,
  tipsPaidKobo: 120000,
  errandsThisMonth: 18,
};

export const transactions: Transaction[] = [
  {
    id: 'tx_1',
    type: 'spend',
    title: 'Mama Ngozi Kitchen',
    subtitle: 'Order #E1029',
    amountKobo: 900000,
    at: new Date(Date.now() - 22 * 60 * 1000).toISOString(),
    status: 'pending',
  },
  {
    id: 'tx_2',
    type: 'fund',
    title: 'Wallet top-up',
    subtitle: 'Paystack · GTBank',
    amountKobo: 2000000,
    at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_3',
    type: 'tip',
    title: 'Tip to Chukwudi',
    subtitle: 'Order #E1024',
    amountKobo: 20000,
    at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_4',
    type: 'spend',
    title: 'The Slice · Umuahia',
    subtitle: 'Order #E1024',
    amountKobo: 1115000,
    at: new Date(Date.now() - 27 * 60 * 60 * 1000).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_5',
    type: 'referral',
    title: 'Referral bonus',
    subtitle: 'Amaka Okeke joined',
    amountKobo: 50000,
    at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_6',
    type: 'spend',
    title: 'Errand · buy ice',
    subtitle: 'Order #E1018',
    amountKobo: 350000,
    at: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
    status: 'completed',
  },
  {
    id: 'tx_7',
    type: 'refund',
    title: 'Refund · HealthPlus',
    subtitle: 'Order #E0983 cancelled',
    amountKobo: 225000,
    at: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString(),
    status: 'completed',
  },
];

export const savedPaymentMethods = [
  { id: 'pm_1', kind: 'card', label: 'GTBank Visa', last4: '4291', default: true },
  { id: 'pm_2', kind: 'opay', label: 'Opay Wallet', last4: '0104', default: false },
] as const;
