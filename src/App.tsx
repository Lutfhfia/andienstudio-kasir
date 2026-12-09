import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  BellRing,
  BookOpen,
  Bot,
  Database,
  LayoutDashboard,
  Menu,
  Plus,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  isCapitalTopUp,
  isSubscriptionFinished,
  setSubscriptionFinishedNote,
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
import { TargetModalBanner } from './components/TargetModalBanner';
import { FinancialAnalyticsView } from './components/FinancialAnalyticsView';

type NavTab = 'kasir' | 'transaksi' | 'analisa' | 'alerts' | 'penarikan' | 'database';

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
  const [draftTx, setDraftTx] = useState<Partial<SaleTransaction> | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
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

    const salaryWithdrawn = withdrawals
      .filter((w) => w.wd_type.toLowerCase().includes('gaji') || w.wd_type.toLowerCase().includes('keuntungan'))
      .reduce((s, w) => s + w.amount, 0);

    const warrantySpent = withdrawals
      .filter((w) => w.wd_type.toLowerCase().includes('garansi') || w.wd_type.toLowerCase().includes('refund'))
      .reduce((s, w) => s + w.amount, 0);

    const capitalAdded = withdrawals
      .filter((w) => isCapitalTopUp(w.wd_type))
      .reduce((s, w) => s + w.amount, 0);

    const businessOut = withdrawals
      .filter(
        (w) =>
          !isCapitalTopUp(w.wd_type) &&
          !w.wd_type.toLowerCase().includes('gaji') &&
          !w.wd_type.toLowerCase().includes('keuntungan') &&
          !w.wd_type.toLowerCase().includes('garansi') &&
          !w.wd_type.toLowerCase().includes('refund')
      )
      .reduce((s, w) => s + w.amount, 0);

    const workingCapital = config.initialCapital + capitalAdded + totalHpp - businessOut;
    const totalOut = withdrawals
      .filter((w) => !isCapitalTopUp(w.wd_type))
      .reduce((s, w) => s + w.amount, 0);
    const cashBalance = config.initialCapital + capitalAdded + netProfit - totalOut;

    const salaryEntitled = Math.round((Math.max(0, netProfit) * config.salaryPercentage) / 100);
    const salaryRemaining = salaryEntitled - salaryWithdrawn;

    const warrantyEntitled = Math.max(0, netProfit) - salaryEntitled;
    const warrantyRemaining = warrantyEntitled - warrantySpent;

    const alertCount = transactions.filter(
      (t) => !isSubscriptionFinished(t.note) && getDaysRemaining(t.expiry_date) <= 3
    ).length;
    const expiredCount = transactions.filter(
      (t) => !isSubscriptionFinished(t.note) && getDaysRemaining(t.expiry_date) < 0
    ).length;

    return {
      totalOmzet,
      totalHpp,
      netProfit,
      capitalAdded,
      workingCapital,
      cashBalance,
      salaryEntitled,
      salaryWithdrawn,
      salaryRemaining,
      warrantyEntitled,
      warrantySpent,
      warrantyRemaining,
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
    const cleanBaseNote = setSubscriptionFinishedNote(tx.note || '', false);

    const renewalTx: SaleTransaction = {
      ...tx,
      id: crypto.randomUUID(),
      tx_date: today,
      tx_time: getNowTimeStr(),
      expiry_date: nextExpiry,
      note: cleanBaseNote ? `${cleanBaseNote} (Perpanjangan)` : 'Perpanjangan langganan',
      created_at: new Date().toISOString(),
    };

    await handleSaveOrder(renewalTx, false);

    if (!isSubscriptionFinished(tx.note)) {
      await handleSaveOrder(
        {
          ...tx,
          note: setSubscriptionFinishedNote(tx.note || '', true),
        },
        true
      );
    }
  };

  const handleToggleFinished = async (tx: SaleTransaction, finished: boolean) => {
    const updatedTx: SaleTransaction = {
      ...tx,
      note: setSubscriptionFinishedNote(tx.note || '', finished),
    };
    await handleSaveOrder(updatedTx, true);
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
    { id: 'analisa', label: 'Analisa Keuangan', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'transaksi', label: 'Buku Transaksi', icon: <BookOpen className="w-4 h-4" />, count: transactions.length },
    { id: 'alerts', label: 'Alert Durasi', icon: <BellRing className="w-4 h-4" />, count: kpis.alertCount },
    { id: 'penarikan', label: 'Penarikan & Kas', icon: <Wallet className="w-4 h-4" /> },
    { id: 'database', label: 'Database & Pengaturan', icon: <Database className="w-4 h-4" /> },
  ];

  const tabTitles: Record<NavTab, string> = {
    kasir: 'Ringkasan & Form Order',
    analisa: 'Analisa Keuangan & Grafik',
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
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-slate-950 text-slate-200 border-r border-slate-800/80 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="w-7 h-7 shrink-0"
            >
              <rect width="28" height="28" rx="7" fill="#0F766E" />
              <path
                d="M8.5 9.5H19.5M8.5 14H16M8.5 18.5H13.5"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="19" cy="18.5" r="2" fill="#5EEAD4" />
            </svg>
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
              andienstudio
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Tutup menu"
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3.5 space-y-1">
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
                    ? 'bg-white/10 text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
                  <span className={active ? 'text-teal-400' : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  {item.label}
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono tabular-nums text-xs ${
                      active
                        ? 'text-teal-300'
                        : item.id === 'alerts'
                        ? 'text-amber-400 font-semibold'
                        : 'text-slate-500'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
          <div className="font-medium text-slate-200">{config.storeName}</div>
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

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {(activeTab === 'kasir' || activeTab === 'analisa') && (
            <TargetModalBanner
              workingCapital={kpis.workingCapital}
              targetCapital={config.targetCapital}
              initialCapital={config.initialCapital + kpis.capitalAdded}
              cashBalance={kpis.cashBalance}
              warrantyRemaining={kpis.warrantyRemaining}
              salaryPercentage={config.salaryPercentage}
              alertCount={kpis.alertCount}
              autoLockSalary={config.autoLockSalary}
              onToggleAutoLock={async (nextVal) => {
                await handleSaveConfig({ ...config, autoLockSalary: nextVal });
              }}
              onClickAlerts={() => setActiveTab('alerts')}
            />
          )}

          {activeTab === 'kasir' && (
            <>
              {/* Compact 2x2 KPI Strip (2 atas, 2 bawah) */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[11px] sm:text-xs font-medium text-slate-500">
                      Total Omzet Masuk
                    </span>
                    <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-slate-900 truncate">
                      {formatIDR(kpis.totalOmzet)}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {transactions.length} transaksi tercatat
                    </p>
                  </div>
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[11px] sm:text-xs font-medium text-indigo-700">
                      1. Wadah Bisnis (Modal)
                    </span>
                    <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-indigo-700 truncate">
                      {formatIDR(kpis.workingCapital)}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {kpis.capitalAdded > 0
                        ? `Modal awal + ${formatIDR(kpis.capitalAdded)} tambah + HPP`
                        : 'Modal awal + HPP kembali'}
                    </p>
                  </div>
                  <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[11px] sm:text-xs font-medium text-amber-700">
                      2. Sisa Cadangan ({100 - config.salaryPercentage}%)
                    </span>
                    <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-amber-700 truncate">
                      {formatIDR(kpis.warrantyRemaining)}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Akumulasi {formatIDR(kpis.warrantyEntitled)} · Terpakai {formatIDR(kpis.warrantySpent)}
                    </p>
                  </div>
                  <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[11px] sm:text-xs font-medium text-emerald-700">
                      3. Sisa Hak Gaji ({config.salaryPercentage}%)
                    </span>
                    <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-emerald-700 truncate">
                      {formatIDR(kpis.salaryRemaining)}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      Akumulasi {formatIDR(kpis.salaryEntitled)} · Diambil {formatIDR(kpis.salaryWithdrawn)}
                    </p>
                  </div>
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Banknote className="w-4 h-4" />
                  </div>
                </div>
              </div>

              {/* Order Checkout Form */}
              <OrderFormPanel
                salaryPercentage={config.salaryPercentage}
                editingTx={editingTx}
                draftTx={draftTx}
                onCancelEdit={() => setEditingTx(null)}
                onSaveOrder={handleSaveOrder}
              />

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

          {activeTab === 'analisa' && (
            <FinancialAnalyticsView
              transactions={transactions}
              withdrawals={withdrawals}
              initialCapital={config.initialCapital}
              salaryPercentage={config.salaryPercentage}
            />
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
              onToggleFinished={handleToggleFinished}
            />
          )}

          {activeTab === 'penarikan' && (
            <WithdrawalsView
              transactions={transactions}
              withdrawals={withdrawals}
              initialCapital={config.initialCapital}
              salaryPercentage={config.salaryPercentage}
              autoLockBlocked={config.autoLockSalary && kpis.workingCapital < config.targetCapital}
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

      {/* Floating AI Chat Popover */}
      {chatOpen && (
        <div className="fixed bottom-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[410px]">
          <ChatCashierPanel
            transactions={transactions}
            withdrawals={withdrawals}
            initialCapital={config.initialCapital}
            salaryPercentage={config.salaryPercentage}
            onSaveSale={(tx) => handleSaveOrder(tx, false)}
            onSaveWithdrawal={handleSaveWithdrawal}
            onPrefillOrder={(draft) => {
              setEditingTx(null);
              setDraftTx({ ...draft });
              setActiveTab('kasir');
              setChatOpen(false);
              setTimeout(() => document.getElementById('omzet')?.focus(), 50);
            }}
            onClose={() => setChatOpen(false)}
          />
        </div>
      )}

      {/* Floating AI Chat Action Icon */}
      <button
        type="button"
        onClick={() => setChatOpen((prev) => !prev)}
        aria-label={chatOpen ? 'Tutup asisten chat AI' : 'Buka asisten chat AI'}
        title="Asisten Kasir AI"
        className="fixed bottom-5 right-5 z-40 w-12 h-12 rounded-full bg-slate-950 hover:bg-teal-800 text-white shadow-lg ring-1 ring-white/15 flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
      >
        {chatOpen ? <X className="w-5 h-5" /> : <Bot className="w-5 h-5 text-teal-300" />}
      </button>
    </div>
  );
}
