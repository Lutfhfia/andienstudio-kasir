import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppConfig, SaleTransaction, WithdrawalRecord } from '../types/kasir';
import { normalizeSupabaseUrl } from '../utils/format';

export const SUPABASE_SQL_SETUP = `-- Jalankan di Supabase Dashboard > SQL Editor untuk membuka akses tabel bagi aplikasi:
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.withdrawals TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_config TO anon, authenticated;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all transactions" ON public.transactions;
CREATE POLICY "Allow all transactions" ON public.transactions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all withdrawals" ON public.withdrawals;
CREATE POLICY "Allow all withdrawals" ON public.withdrawals FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all app_config" ON public.app_config;
CREATE POLICY "Allow all app_config" ON public.app_config FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Baris awal konfigurasi jika belum ada:
INSERT INTO public.app_config (id, initial_capital, target_capital, auto_lock_salary)
VALUES (1, 86000, 300000, false)
ON CONFLICT (id) DO NOTHING;`;

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(url: string, key: string): SupabaseClient | null {
  const cleanUrl = normalizeSupabaseUrl(url);
  const cleanKey = key.trim();
  if (!cleanUrl || !cleanKey) return null;

  const cacheKey = `${cleanUrl}::${cleanKey}`;
  if (cachedClient && cachedClientKey === cacheKey) {
    return cachedClient;
  }

  cachedClient = createClient(cleanUrl, cleanKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedClientKey = cacheKey;
  return cachedClient;
}

function computeTxColumns(tx: SaleTransaction) {
  const omzet = Number(tx.omzet) || 0;
  const hpp = Number(tx.hpp) || 0;
  const fee = Number(tx.fee) || 0;
  const net_profit = omzet - hpp - fee;
  const salary_85 = net_profit > 0 ? Math.round(net_profit * 0.85) : 0;
  const warranty_15 = net_profit > 0 ? net_profit - salary_85 : 0;
  const margin_pct = omzet > 0 ? Number(((net_profit / omzet) * 100).toFixed(2)) : 0;

  return {
    id: tx.id,
    buyer_contact: tx.buyer_contact || 'Pelanggan Umum',
    product: tx.product,
    category: tx.category || 'Akun Digital',
    tx_date: tx.tx_date,
    tx_time: tx.tx_time || '00:00:00',
    duration_days: Number(tx.duration_days) || 30,
    expiry_date: tx.expiry_date || null,
    proof_done: Boolean(tx.proof_done),
    omzet,
    hpp,
    fee,
    net_profit,
    warranty_15,
    salary_85,
    margin_pct,
    channel: tx.channel || 'DANA',
    note: tx.note || '',
  };
}

export interface SupabaseStatusResult {
  connected: boolean;
  tablesReady: boolean;
  message: string;
  needsSqlSetup?: boolean;
}

export async function testSupabaseConnection(url: string, key: string): Promise<SupabaseStatusResult> {
  const client = getSupabaseClient(url, key);
  if (!client) {
    return {
      connected: false,
      tablesReady: false,
      message: 'Supabase Project URL dan Publishable Key harus diisi.',
    };
  }

  try {
    const [txRes, wdRes, cfgRes] = await Promise.all([
      client.from('transactions').select('id', { count: 'exact', head: true }),
      client.from('withdrawals').select('id', { count: 'exact', head: true }),
      client.from('app_config').select('id', { count: 'exact', head: true }),
    ]);

    const firstErr = txRes.error || wdRes.error || cfgRes.error;
    if (firstErr) {
      const errMsg = firstErr.message || '';
      const code = firstErr.code || '';
      if (
        code === '42501' ||
        errMsg.toLowerCase().includes('permission denied') ||
        errMsg.toLowerCase().includes('row-level security')
      ) {
        return {
          connected: true,
          tablesReady: false,
          needsSqlSetup: true,
          message: `Terhubung ke Supabase, tetapi akses RLS diblokir (${errMsg}). Jalankan Script SQL Kebijakan RLS di bawah pada Supabase SQL Editor.`,
        };
      }
      if (errMsg.includes('relation') || errMsg.includes('does not exist') || code === 'PGRST205') {
        return {
          connected: true,
          tablesReady: false,
          needsSqlSetup: true,
          message: `Tabel belum ditemukan (${errMsg}). Pastikan tabel transactions, withdrawals, app_config sudah dibuat.`,
        };
      }
      return {
        connected: false,
        tablesReady: false,
        message: `Gagal mengakses Supabase (${code}): ${errMsg}`,
      };
    }

    return {
      connected: true,
      tablesReady: true,
      message: `Terhubung penuh ke Supabase (${txRes.count ?? 0} transaksi, ${wdRes.count ?? 0} penarikan siap disinkronkan).`,
    };
  } catch (err) {
    return {
      connected: false,
      tablesReady: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.',
    };
  }
}

export async function fetchAllFromSupabase(url: string, key: string): Promise<{
  transactions: SaleTransaction[];
  withdrawals: WithdrawalRecord[];
  configPartial?: Partial<AppConfig>;
}> {
  const client = getSupabaseClient(url, key);
  if (!client) throw new Error('Konfigurasi Supabase belum lengkap.');

  const [txRes, wdRes, cfgRes] = await Promise.all([
    client.from('transactions').select('*').order('tx_date', { ascending: false }).order('tx_time', { ascending: false }),
    client.from('withdrawals').select('*').order('wd_date', { ascending: false }).order('wd_time', { ascending: false }),
    client.from('app_config').select('*').eq('id', 1).maybeSingle(),
  ]);

  if (txRes.error) throw new Error(`transactions: ${txRes.error.message}`);
  if (wdRes.error) throw new Error(`withdrawals: ${wdRes.error.message}`);

  const transactions: SaleTransaction[] = (txRes.data || []).map((row) => ({
    id: String(row.id),
    buyer_contact: String(row.buyer_contact ?? ''),
    product: String(row.product ?? ''),
    category: String(row.category ?? 'Akun Digital'),
    tx_date: String(row.tx_date ?? ''),
    tx_time: String(row.tx_time ?? '00:00:00'),
    duration_days: Number(row.duration_days ?? 30),
    expiry_date: String(row.expiry_date ?? row.tx_date ?? ''),
    proof_done: Boolean(row.proof_done),
    omzet: Number(row.omzet ?? 0),
    hpp: Number(row.hpp ?? 0),
    fee: Number(row.fee ?? 0),
    net_profit: row.net_profit != null ? Number(row.net_profit) : undefined,
    warranty_15: row.warranty_15 != null ? Number(row.warranty_15) : undefined,
    salary_85: row.salary_85 != null ? Number(row.salary_85) : undefined,
    margin_pct: row.margin_pct != null ? Number(row.margin_pct) : undefined,
    channel: String(row.channel ?? 'DANA'),
    note: String(row.note ?? ''),
    created_at: row.created_at ? String(row.created_at) : undefined,
    synced: true,
  }));

  const withdrawals: WithdrawalRecord[] = (wdRes.data || []).map((row) => ({
    id: String(row.id),
    wd_type: String(row.wd_type ?? 'Ambil Keuntungan (Gaji 85%)'),
    wd_date: String(row.wd_date ?? ''),
    wd_time: String(row.wd_time ?? '00:00:00'),
    amount: Number(row.amount ?? 0),
    channel: String(row.channel ?? 'DANA'),
    note: String(row.note ?? ''),
    created_at: row.created_at ? String(row.created_at) : undefined,
    synced: true,
  }));

  const configPartial: Partial<AppConfig> | undefined = cfgRes.data
    ? {
        initialCapital: Number(cfgRes.data.initial_capital ?? 86000),
        targetCapital: Number(cfgRes.data.target_capital ?? 300000),
        autoLockSalary: Boolean(cfgRes.data.auto_lock_salary ?? false),
      }
    : undefined;

  return { transactions, withdrawals, configPartial };
}

export async function upsertTransactionToSupabase(url: string, key: string, tx: SaleTransaction): Promise<void> {
  const client = getSupabaseClient(url, key);
  if (!client) throw new Error('Konfigurasi Supabase belum lengkap.');

  const { error } = await client.from('transactions').upsert(computeTxColumns(tx));
  if (error) throw new Error(error.message);
}

export async function deleteTransactionFromSupabase(url: string, key: string, id: string): Promise<void> {
  const client = getSupabaseClient(url, key);
  if (!client) return;
  const { error } = await client.from('transactions').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function upsertWithdrawalToSupabase(url: string, key: string, wd: WithdrawalRecord): Promise<void> {
  const client = getSupabaseClient(url, key);
  if (!client) throw new Error('Konfigurasi Supabase belum lengkap.');

  const { error } = await client.from('withdrawals').upsert({
    id: wd.id,
    wd_type: wd.wd_type,
    wd_date: wd.wd_date,
    wd_time: wd.wd_time || '00:00:00',
    amount: Number(wd.amount) || 0,
    channel: wd.channel || 'DANA',
    note: wd.note || '',
  });

  if (error) throw new Error(error.message);
}

export async function deleteWithdrawalFromSupabase(url: string, key: string, id: string): Promise<void> {
  const client = getSupabaseClient(url, key);
  if (!client) return;
  const { error } = await client.from('withdrawals').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function upsertConfigToSupabase(url: string, key: string, cfg: AppConfig): Promise<void> {
  const client = getSupabaseClient(url, key);
  if (!client) throw new Error('Konfigurasi Supabase belum lengkap.');

  const { error } = await client.from('app_config').upsert({
    id: 1,
    initial_capital: Number(cfg.initialCapital) || 0,
    target_capital: Number(cfg.targetCapital) || 0,
    auto_lock_salary: Boolean(cfg.autoLockSalary),
  });

  if (error) throw new Error(error.message);
}

export async function pushAllToSupabase(
  url: string,
  key: string,
  transactions: SaleTransaction[],
  withdrawals: WithdrawalRecord[],
  config: AppConfig
): Promise<void> {
  const client = getSupabaseClient(url, key);
  if (!client) throw new Error('Konfigurasi Supabase belum lengkap.');

  if (transactions.length > 0) {
    const { error } = await client
      .from('transactions')
      .upsert(transactions.map(computeTxColumns));
    if (error) throw new Error(`transactions: ${error.message}`);
  }

  if (withdrawals.length > 0) {
    const { error } = await client.from('withdrawals').upsert(
      withdrawals.map((wd) => ({
        id: wd.id,
        wd_type: wd.wd_type,
        wd_date: wd.wd_date,
        wd_time: wd.wd_time || '00:00:00',
        amount: Number(wd.amount) || 0,
        channel: wd.channel || 'DANA',
        note: wd.note || '',
      }))
    );
    if (error) throw new Error(`withdrawals: ${error.message}`);
  }

  await upsertConfigToSupabase(url, key, config);
}
