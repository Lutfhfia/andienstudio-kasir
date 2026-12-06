import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  Database,
  LayoutDashboard,
  Menu,
  Plus,
  Wallet,
  X,
} from 'lucide-react';
import {
  type AppConfig,
  type SaleTransaction,
  type WithdrawalRecord,
} from './types/kasir';
import {
  addDaysToDate,
  formatIDR,
  getDaysRemaining,
  getNowTimeStr,
  getTodayDateStr,
} from './utils/format';
import {
  deleteTransactionFromSupabase,
  deleteWithdrawalFromSupabase,
  fetchAllFromSupabase,
  pushAllToSupabase,
  testSupabaseConnection,
  upsertConfigToSupabase,
  upsertTransactionToSupabase,
  upsertWithdrawalToSupabase,
} from './services/supabaseService';
import { OrderFormPanel } from './components/OrderFormPanel';
import { ChatCashierPanel } from './components/ChatCashierPanel';
import { TransactionsTable } from './components/TransactionsTable';
import { ExpiryAlertsView } from './components/ExpiryAlertsView';
import { WithdrawalsView } from './components/WithdrawalsView';
import { DatabaseSettingsView } from './components/DatabaseSettingsView';

type NavTab = 'kasir' | 'transaksi' | 'alerts' | 'penarikan' | 'database';

const STORAGE_KEYS = {
  TX: 'andienstudio_kasir_transactions_v1',
  WD: 'andienstudio_kasir_withdrawals_v1',
  CFG: 'andienstudio_kasir_config_v1',
};

const DEFAULT_CONFIG: AppConfig = {
  storeName: '@andienstudio_',
  initialCapital: 86000,
  targetCapital: 300000,
  autoLockSalary: false,
  salaryPercentage: 85,
  supabaseUrl: 'https://buvtkptmflfhokrdkdpc.supabase.co',
  supabaseKey: 'sb_publishable_JQv_FGl9bArnF4Bs220lMQ_am7ayf9L',
  autoSyncSupabase: true,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('kasir');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [config, setConfig] = useState<AppConfig>(() => ({
    ...DEFAULT_CONFIG,
    ...loadJson<Partial<AppConfig>>(STORAGE_KEYS.CFG, {}),
  }));
  const [transactions, setTransactions] = useState<SaleTransaction[]>(() =>
    loadJson<SaleTransaction[]>(STORAGE_KEYS.TX, [])
  );
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>(() =>
    loadJson<WithdrawalRecord[]>(STORAGE_KEYS.WD, [])
  );

  const [editingTx, setEditingTx] = useState<SaleTransaction | null>(null);
  const [loadingDb, setLoadingDb] = useState(false);
  const [dbReady, setDbReady] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Persist locally on every change
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.TX, JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.WD, JSON.stringify(withdrawals));
  }, [withdrawals]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.CFG, JSON.stringify(config));
  }, [config]);

  const pullFromSupabase = useCallback(async (cfg: AppConfig) => {
    if (!cfg.supabaseUrl || !cfg.supabaseKey) return;
    setLoadingDb(true);
    try {
      const status = await testSupabaseConnection(cfg.supabaseUrl, cfg.supabaseKey);
      setDbReady(status.tablesReady);
      if (status.tablesReady) {
        const remote = await fetchAllFromSupabase(cfg.supabaseUrl, cfg.supabaseKey);
        if (remote.transactions.length > 0 || remote.withdrawals.length > 0) {
          setTransactions(remote.transactions);
          setWithdrawals(remote.withdrawals);
        }
        if (remote.configPartial) {
          setConfig((prev) => ({ ...prev, ...remote.configPartial }));
        }
      }
    } catch {
      setDbReady(false);
    } finally {
      setLoadingDb(false);
    }
  }, []);

  useEffect(() => {
    if (config.autoSyncSupabase && config.supabaseUrl && config.supabaseKey) {
      pullFromSupabase(config);
    }
    // Run initial sync once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kpis = useMemo(() => {
    const totalOmzet = transactions.reduce((s, t) => s + t.omzet, 0);
    const totalHpp = transactions.reduce((s, t) => s + t.hpp, 0);
    const totalFee = transactions.reduce((s, t) => s + t.fee, 0);
    const netProfit = totalOmzet - totalHpp - totalFee;

    const totalOut = withdrawals.reduce((s, w) => s + w.amount, 0);
    const cashBalance = config.initialCapital + netProfit - totalOut;

    const salaryEntitled = Math.round((Math.max(0, netProfit) * config.salaryPercentage) / 100);
    const salaryWithdrawn = withdrawals
      .filter((w) => w.wd_type.toLowerCase().includes('gaji') || w.wd_type.toLowerCase().includes('keuntungan'))
      .reduce((s, w) => s + w.amount, 0);
    const salaryRemaining = salaryEntitled - salaryWithdrawn;

    const alertCount = transactions.filter((t) => getDaysRemaining(t.expiry_date) <= 3).length;
    const expiredCount = transactions.filter((t) => getDaysRemaining(t.expiry_date) < 0).length;

    return {
      totalOmzet,
      netProfit,
      cashBalance,
      salaryRemaining,
      alertCount,
      expiredCount,
    };
  }, [transactions, withdrawals, config.initialCapital, config.salaryPercentage]);

  const handleSaveOrder = async (tx: SaleTransaction, isEdit = false) => {
    setTransactions((prev) => {
      if (isEdit) {
        return prev.map((item) => (item.id === tx.id ? tx : item));
      }
      return [tx, ...prev];
    });
    if (isEdit) setEditingTx(null);

    if (config.autoSyncSupabase && config.supabaseUrl && config.supabaseKey) {
      try {
        await upsertTransactionToSupabase(config.supabaseUrl, config.supabaseKey, tx);
        setDbReady(true);
        setSyncNotice(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal sinkron ke Supabase.';
        setSyncNotice(`Tersimpan lokal (Supabase belum siap: ${msg})`);
      }
    }
  };

  const handleDeleteOrder = async (id: string) => {
    setTransactions((prev) => prev.filter((item) => item.id !== id));
    if (config.autoSyncSupabase && config.supabaseUrl && config.supabaseKey) {
      try {
        await deleteTransactionFromSupabase(config.supabaseUrl, config.supabaseKey, id);
      } catch {
        // Ignore if table not ready
      }
    }
  };

  const handleRenewOrder = async (tx: SaleTransaction) => {
    const today = getTodayDateStr();
    const baseDate = getDaysRemaining(tx.expiry_date) > 0 ? tx.expiry_date : today;
    const nextExpiry = addDaysToDate(baseDate, tx.duration_days);

    const renewalTx: SaleTransaction = {
      ...tx,
      id: crypto.randomUUID(),
      tx_date: today,
      tx_time: getNowTimeStr(),
      expiry_date: nextExpiry,
      note: tx.note ? `${tx.note} (Perpanjangan)` : 'Perpanjangan langganan',
      created_at: new Date().toISOString(),
    };

    await handleSaveOrder(renewalTx, false);
  };

  const handleSaveWithdrawal = async (wd: WithdrawalRecord) => {
    setWithdrawals((prev) => [wd, ...prev]);
    if (config.autoSyncSupabase && config.supabaseUrl && config.supabaseKey) {
      try {
        await upsertWithdrawalToSupabase(config.supabaseUrl, config.supabaseKey, wd);
        setDbReady(true);
        setSyncNotice(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal sinkron ke Supabase.';
        setSyncNotice(`Tersimpan lokal (Supabase belum siap: ${msg})`);
      }
    }
  };

  const handleDeleteWithdrawal = async (id: string) => {
    setWithdrawals((prev) => prev.filter((item) => item.id !== id));
    if (config.autoSyncSupabase && config.supabaseUrl && config.supabaseKey) {
      try {
        await deleteWithdrawalFromSupabase(config.supabaseUrl, config.supabaseKey, id);
      } catch {
        // Ignore if table not ready
      }
    }
  };

  const handleSaveConfig = async (nextCfg: AppConfig) => {
    setConfig(nextCfg);
    if (nextCfg.supabaseUrl && nextCfg.supabaseKey) {
      try {
        await upsertConfigToSupabase(nextCfg.supabaseUrl, nextCfg.supabaseKey, nextCfg);
        setDbReady(true);
      } catch {
        // Config saved locally even if remote table isn't created yet
      }
    }
  };

  const handleSeedSample = () => {
    const today = getTodayDateStr();
    const samples: SaleTransaction[] = [
      {
        id: crypto.randomUUID(),
        buyer_contact: 'Kak Rina · 081234567890',
        product: 'Netflix 1P1U Private',
        category: 'Streaming',
        tx_date: today,
        tx_time: '09:15:00',
        duration_days: 30,
        expiry_date: addDaysToDate(today, 30),
        omzet: 35000,
        hpp: 18000,
        fee: 0,
        channel: 'QRIS',
        note: 'Profile 1 · PIN 1909',
      },
      {
        id: crypto.randomUUID(),
        buyer_contact: 'Kak Dimas · @dimas.art',
        product: 'Canva Pro Invite',
        category: 'Aplikasi Edit',
        tx_date: addDaysToDate(today, -28),
        tx_time: '14:20:00',
        duration_days: 30,
        expiry_date: addDaysToDate(today, 2),
        omzet: 15000,
        hpp: 3000,
        fee: 0,
        channel: 'DANA',
        note: 'Email dimas.art@gmail.com',
      },
      {
        id: crypto.randomUUID(),
        buyer_contact: 'Kak Nadia · 085711223344',
        product: 'ChatGPT Plus Sharing',
        category: 'AI Tools',
        tx_date: addDaysToDate(today, -32),
        tx_time: '19:40:00',
        duration_days: 30,
        expiry_date: addDaysToDate(today, -2),
        omzet: 45000,
        hpp: 25000,
        fee: 500,
        channel: 'BCA',
        note: 'Garansi penuh',
      },
    ];
    setTransactions(samples);
  };

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'kasir', label: 'Kasir & Order', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'transaksi', label: 'Buku Transaksi', icon: <BookOpen className="w-4 h-4" />, count: transactions.length },
    { id: 'alerts', label: 'Alert Durasi', icon: <BellRing className="w-4 h-4" />, count: kpis.alertCount },
    { id: 'penarikan', label: 'Penarikan & Kas', icon: <Wallet className="w-4 h-4" /> },
    { id: 'database', label: 'Database & Pengaturan', icon: <Database className="w-4 h-4" /> },
  ];

  const tabTitles: Record<NavTab, string> = {
    kasir: 'Ringkasan & Form Order',
    transaksi: 'Buku Transaksi',
    alerts: 'Monitor Durasi & Alert',
    penarikan: 'Penarikan & Arus Kas',
    database: 'Database Supabase & Pengaturan',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-100">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            andienstudio-kasir
          </span>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Tutup menu"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  {item.icon}
                  {item.label}
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono tabular-nums text-xs ${
                      active
                        ? 'text-slate-300'
                        : item.id === 'alerts'
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-800">{config.storeName}</div>
          <div>
            {dbReady
              ? 'Supabase terhubung'
              : 'Mode lokal · Siap hubungkan DB'}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary CTA on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 whitespace-nowrap">{config.storeName}</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {tabTitles[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingTx(null);
                setActiveTab('kasir');
              }}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Order Baru
            </button>
          </div>
        </header>

        {/* Sync Warning Banner if auto-sync fails due to missing tables */}
        {syncNotice && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>{syncNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('database')}
              className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Buka Setup SQL
            </button>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {activeTab === 'kasir' && (
            <>
              {/* 4-Column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500">Saldo Kas Bersih</span>
                  <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {formatIDR(kpis.cashBalance)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Modal + laba bersih - penarikan
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500">Total Omzet</span>
                  <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {formatIDR(kpis.totalOmzet)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Laba bersih {formatIDR(kpis.netProfit)}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <span className="text-xs font-medium text-slate-500">
                    Sisa Hak Gaji ({config.salaryPercentage}%)
                  </span>
                  <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
                    {formatIDR(kpis.salaryRemaining)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Siap ditarik kapan saja
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('alerts')}
                  className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-500">Alert Durasi Akun</span>
                  <div
                    className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                      kpis.expiredCount > 0
                        ? 'text-red-700'
                        : kpis.alertCount > 0
                        ? 'text-amber-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {kpis.alertCount} akun
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {kpis.expiredCount > 0
                      ? `${kpis.expiredCount} kadaluarsa · Perlu follow-up`
                      : kpis.alertCount > 0
                      ? 'Jatuh tempo <= 3 hari lagi'
                      : 'Semua langganan aman'}
                  </p>
                </button>
              </div>

              {/* Primary Workspace Split: Order Checkout Form + AI Chat Cashier */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7">
                  <OrderFormPanel
                    salaryPercentage={config.salaryPercentage}
                    editingTx={editingTx}
                    onCancelEdit={() => setEditingTx(null)}
                    onSaveOrder={handleSaveOrder}
                  />
                </div>
                <div className="lg:col-span-5">
                  <ChatCashierPanel
                    transactions={transactions}
                    withdrawals={withdrawals}
                    initialCapital={config.initialCapital}
                    salaryPercentage={config.salaryPercentage}
                    onSaveSale={(tx) => handleSaveOrder(tx, false)}
                    onSaveWithdrawal={handleSaveWithdrawal}
                  />
                </div>
              </div>

              {/* Recent Transactions Table */}
              <TransactionsTable
                transactions={transactions.slice(0, 8)}
                loading={loadingDb}
                onEdit={(tx) => setEditingTx(tx)}
                onDelete={handleDeleteOrder}
                onToggleProof={(tx) => handleSaveOrder({ ...tx, proof_done: !tx.proof_done }, true)}
                onGoToOrder={() => {
                  const el = document.getElementById('buyer-contact');
                  el?.focus();
                }}
                onSeedSample={handleSeedSample}
              />
            </>
          )}

          {activeTab === 'transaksi' && (
            <TransactionsTable
              transactions={transactions}
              loading={loadingDb}
              onEdit={(tx) => {
                setEditingTx(tx);
                setActiveTab('kasir');
              }}
              onDelete={handleDeleteOrder}
              onToggleProof={(tx) => handleSaveOrder({ ...tx, proof_done: !tx.proof_done }, true)}
              onGoToOrder={() => setActiveTab('kasir')}
              onSeedSample={handleSeedSample}
            />
          )}

          {activeTab === 'alerts' && (
            <ExpiryAlertsView
              transactions={transactions}
              onRenewOrder={handleRenewOrder}
            />
          )}

          {activeTab === 'penarikan' && (
            <WithdrawalsView
              transactions={transactions}
              withdrawals={withdrawals}
              initialCapital={config.initialCapital}
              salaryPercentage={config.salaryPercentage}
              onSaveWithdrawal={handleSaveWithdrawal}
              onDeleteWithdrawal={handleDeleteWithdrawal}
            />
          )}

          {activeTab === 'database' && (
            <DatabaseSettingsView
              config={config}
              transactions={transactions}
              withdrawals={withdrawals}
              onSaveConfig={handleSaveConfig}
              onPullFromSupabase={() => pullFromSupabase(config)}
              onPushAllToSupabase={async () => {
                await pushAllToSupabase(
                  config.supabaseUrl,
                  config.supabaseKey,
                  transactions,
                  withdrawals,
                  config
                );
                setDbReady(true);
                setSyncNotice(null);
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
