import type { CsvColumn } from '@/lib/csv';
import type { ReconRow } from './queries';

export const RECON_CSV_COLUMNS: readonly CsvColumn<ReconRow>[] = [
  { key: 'user_name', header: 'Wallet owner' },
  { key: 'user_phone', header: 'Phone' },
  { key: 'role', header: 'Role' },
  { key: 'balance_kobo', header: 'Stored balance (₦)', value: (r) => (r.balance_kobo ?? 0) / 100 },
  { key: 'computed_kobo', header: 'Computed (₦)', value: (r) => (r.computed_kobo ?? 0) / 100 },
  { key: 'drift_kobo', header: 'Drift (₦)', value: (r) => (r.drift_kobo ?? 0) / 100 },
  { key: 'has_drift', header: 'Drifting', value: (r) => (r.has_drift ? 'yes' : 'no') },
  { key: 'tx_count', header: 'Transactions' },
  { key: 'last_tx_at', header: 'Last transaction' },
  { key: 'last_checked_at', header: 'Last checked' },
  { key: 'wallet_id', header: 'Wallet ID' },
];
