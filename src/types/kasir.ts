export type PaymentChannel =
  | 'DANA'
  | 'QRIS'
  | 'BCA'
  | 'BRI'
  | 'SeaBank'
  | 'GoPay'
  | 'OVO'
  | 'ShopeePay'
  | 'Cash';

export type ProductCategory =
  | 'Akun Digital'
  | 'Streaming'
  | 'Aplikasi Edit'
  | 'AI Tools'
  | 'Jasa Digital';

export type WithdrawalType =
  | 'Ambil Keuntungan (Gaji 85%)'
  | 'Klaim Garansi / Refund'
  | 'Modal Restock Akun'
  | 'Operasional / Lainnya'
  | 'Tambah Modal (Kas Masuk)';

export interface SaleTransaction {
  id: string;
  buyer_contact: string;
  product: string;
  category: ProductCategory | string;
  tx_date: string; // YYYY-MM-DD
  tx_time: string; // HH:mm:ss
  duration_days: number;
  expiry_date: string; // YYYY-MM-DD
  proof_done?: boolean;
  omzet: number;
  hpp: number;
  fee: number;
  net_profit?: number;
  warranty_15?: number;
  salary_85?: number;
  margin_pct?: number;
  channel: PaymentChannel | string;
  note: string;
  created_at?: string;
  synced?: boolean;
}

export interface WithdrawalRecord {
  id: string;
  wd_type: WithdrawalType | string;
  wd_date: string; // YYYY-MM-DD
  wd_time: string; // HH:mm:ss
  amount: number;
  channel: PaymentChannel | string;
  note: string;
  created_at?: string;
  synced?: boolean;
}

export interface AppConfig {
  storeName: string;
  initialCapital: number;
  targetCapital: number;
  autoLockSalary: boolean;
  salaryPercentage: number;
  supabaseUrl: string;
  supabaseKey: string;
  autoSyncSupabase: boolean;
}

export interface ParsedChatResponse {
  intent: 'sale' | 'withdrawal' | 'query' | 'clarification';
  replyMessage: string;
  sale: {
    buyer_contact: string;
    product: string;
    category: string;
    tx_date: string;
    tx_time: string;
    duration_days: number;
    expiry_date: string | null;
    omzet: number;
    hpp: number;
    fee: number;
    channel: string;
    note: string;
  };
  withdrawal: {
    wd_type: string;
    wd_date: string;
    wd_time: string;
    amount: number;
    channel: string;
    note: string;
  };
  query: {
    topic: 'balance' | 'alerts' | 'sales_summary' | 'withdrawals' | 'general';
  };
}

export interface ProductPreset {
  name: string;
  category: ProductCategory;
  duration_days: number;
  omzet: number;
  hpp: number;
}

export const PRODUCT_PRESETS: ProductPreset[] = [
  { name: 'Netflix 1P1U Private', category: 'Streaming', duration_days: 30, omzet: 35000, hpp: 18000 },
  { name: 'Netflix Sharing 1P2U', category: 'Streaming', duration_days: 30, omzet: 22000, hpp: 10000 },
  { name: 'Canva Pro Invite', category: 'Aplikasi Edit', duration_days: 30, omzet: 15000, hpp: 3000 },
  { name: 'CapCut Pro Private', category: 'Aplikasi Edit', duration_days: 30, omzet: 28000, hpp: 14000 },
  { name: 'Spotify Premium FamPlan', category: 'Streaming', duration_days: 30, omzet: 18000, hpp: 8000 },
  { name: 'ChatGPT Plus Sharing', category: 'AI Tools', duration_days: 30, omzet: 45000, hpp: 25000 },
  { name: 'YouTube Premium Fam', category: 'Streaming', duration_days: 30, omzet: 14000, hpp: 5000 },
  { name: 'Viu Premium Private', category: 'Streaming', duration_days: 365, omzet: 25000, hpp: 8000 },
];

export const PAYMENT_CHANNELS: PaymentChannel[] = [
  'QRIS',
  'DANA',
  'BCA',
  'BRI',
  'SeaBank',
  'GoPay',
  'OVO',
  'ShopeePay',
  'Cash',
];

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Akun Digital',
  'Streaming',
  'Aplikasi Edit',
  'AI Tools',
  'Jasa Digital',
];

export const WITHDRAWAL_TYPES: WithdrawalType[] = [
  'Ambil Keuntungan (Gaji 85%)',
  'Klaim Garansi / Refund',
  'Modal Restock Akun',
  'Operasional / Lainnya',
];

export const CAPITAL_TOPUP_TYPE: WithdrawalType = 'Tambah Modal (Kas Masuk)';

export function isCapitalTopUp(wdType: string): boolean {
  const lower = (wdType || '').toLowerCase();
  return lower.includes('tambah modal') || lower.includes('kas masuk') || lower.includes('top up modal');
}

export const SUBSCRIPTION_FINISHED_TAG = '[Selesai]';

export function isSubscriptionFinished(note?: string): boolean {
  return (note || '').toLowerCase().includes('[selesai]');
}

export function setSubscriptionFinishedNote(note: string, finished: boolean): string {
  const cleaned = (note || '')
    .replace(/\s*·?\s*\[Selesai\]/gi, '')
    .trim();
  if (!finished) return cleaned;
  return cleaned ? `${cleaned} · ${SUBSCRIPTION_FINISHED_TAG}` : SUBSCRIPTION_FINISHED_TAG;
}
