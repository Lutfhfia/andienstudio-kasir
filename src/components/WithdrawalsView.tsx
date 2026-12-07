import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  PlusCircle,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CAPITAL_TOPUP_TYPE,
  PAYMENT_CHANNELS,
  WITHDRAWAL_TYPES,
  isCapitalTopUp,
  type SaleTransaction,
  type WithdrawalRecord,
} from '../types/kasir';
import {
  formatIDR,
  formatShortDate,
  getNowTimeStr,
  getTodayDateStr,
} from '../utils/format';

interface WithdrawalsViewProps {
  transactions: SaleTransaction[];
  withdrawals: WithdrawalRecord[];
  initialCapital: number;
  salaryPercentage: number;
  autoLockBlocked?: boolean;
  onSaveWithdrawal: (wd: WithdrawalRecord) => Promise<void>;
  onDeleteWithdrawal: (id: string) => Promise<void>;
}

type CashActionMode = 'withdraw' | 'topup';

export const WithdrawalsView: React.FC<WithdrawalsViewProps> = ({
  transactions,
  withdrawals,
  initialCapital,
  salaryPercentage,
  autoLockBlocked = false,
  onSaveWithdrawal,
  onDeleteWithdrawal,
}) => {
  const [mode, setMode] = useState<CashActionMode>('withdraw');
  const [wdType, setWdType] = useState<string>(WITHDRAWAL_TYPES[0]);
  const [wdDate, setWdDate] = useState(getTodayDateStr());
  const [amount, setAmount] = useState('');
  const [channel, setChannel] = useState('QRIS');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const summary = useMemo(() => {
    const totalOmzet = transactions.reduce((s, t) => s + t.omzet, 0);
    const totalHpp = transactions.reduce((s, t) => s + t.hpp, 0);
    const totalFee = transactions.reduce((s, t) => s + t.fee, 0);
    const netProfit = totalOmzet - totalHpp - totalFee;

    const salaryEntitled = Math.round((Math.max(0, netProfit) * salaryPercentage) / 100);
    const reserveEntitled = Math.max(0, netProfit) - salaryEntitled;

    const salaryWithdrawn = withdrawals
      .filter((w) => w.wd_type.toLowerCase().includes('gaji') || w.wd_type.toLowerCase().includes('keuntungan'))
      .reduce((s, w) => s + w.amount, 0);

    const warrantySpent = withdrawals
      .filter((w) => w.wd_type.toLowerCase().includes('garansi') || w.wd_type.toLowerCase().includes('refund'))
      .reduce((s, w) => s + w.amount, 0);

    const capitalTopUps = withdrawals.filter((w) => isCapitalTopUp(w.wd_type));
    const capitalAdded = capitalTopUps.reduce((s, w) => s + w.amount, 0);

    const outflowRecords = withdrawals.filter((w) => !isCapitalTopUp(w.wd_type));
    const totalOut = outflowRecords.reduce((s, w) => s + w.amount, 0);
    const cashBalance = initialCapital + capitalAdded + netProfit - totalOut;

    const channelMap = new Map<string, { inflow: number; outflow: number }>();
    if (initialCapital > 0) {
      channelMap.set('QRIS', { inflow: initialCapital, outflow: 0 });
    }
    for (const tx of transactions) {
      const ch = tx.channel || 'QRIS';
      const prev = channelMap.get(ch) || { inflow: 0, outflow: 0 };
      prev.inflow += tx.omzet - tx.hpp - tx.fee;
      channelMap.set(ch, prev);
    }
    for (const wd of withdrawals) {
      const ch = wd.channel || 'QRIS';
      const prev = channelMap.get(ch) || { inflow: 0, outflow: 0 };
      if (isCapitalTopUp(wd.wd_type)) {
        prev.inflow += wd.amount;
      } else {
        prev.outflow += wd.amount;
      }
      channelMap.set(ch, prev);
    }

    const channelBreakdown = Array.from(channelMap.entries()).map(([name, val]) => ({
      name,
      inflow: val.inflow,
      outflow: val.outflow,
      net: val.inflow - val.outflow,
    }));

    return {
      totalOmzet,
      netProfit,
      capitalAdded,
      capitalInCount: capitalTopUps.length,
      outflowCount: outflowRecords.length,
      salaryEntitled,
      salaryWithdrawn,
      salaryRemaining: salaryEntitled - salaryWithdrawn,
      reserveEntitled,
      warrantySpent,
      reserveRemaining: reserveEntitled - warrantySpent,
      totalOut,
      cashBalance,
      channelBreakdown,
    };
  }, [transactions, withdrawals, initialCapital, salaryPercentage]);

  const isSalaryWd =
    mode === 'withdraw' &&
    (wdType.toLowerCase().includes('gaji') || wdType.toLowerCase().includes('keuntungan'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoLockBlocked && isSalaryWd) {
      setFeedback('Mode Kunci Gaji aktif: penarikan gaji ditahan sampai target modal aman tercapai.');
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setFeedback(
        mode === 'topup' ? 'Nominal tambah modal harus lebih dari 0.' : 'Nominal penarikan harus lebih dari 0.'
      );
      return;
    }

    const finalType = mode === 'topup' ? CAPITAL_TOPUP_TYPE : wdType;

    setSaving(true);
    setFeedback(null);
    try {
      await onSaveWithdrawal({
        id: crypto.randomUUID(),
        wd_type: finalType,
        wd_date: wdDate || getTodayDateStr(),
        wd_time: getNowTimeStr(),
        amount: numAmount,
        channel,
        note: note.trim(),
        created_at: new Date().toISOString(),
      });
      setAmount('');
      setNote('');
      setFeedback(
        mode === 'topup'
          ? `Tambah modal ${formatIDR(numAmount)} berhasil masuk ke kas.`
          : 'Catatan penarikan berhasil disimpan.'
      );
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : mode === 'topup'
          ? 'Gagal menyimpan tambah modal.'
          : 'Gagal menyimpan penarikan.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Financial Split Overview (2 atas, 2 bawah) */}
      <div className="grid grid-cols-2 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">Saldo Kas Bersih</span>
            <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-slate-900 truncate">
              {formatIDR(summary.cashBalance)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              Modal {formatIDR(initialCapital + summary.capitalAdded)} + Laba - Keluar
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">
              Sisa Hak Gaji ({salaryPercentage}%)
            </span>
            <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-emerald-700 truncate">
              {formatIDR(summary.salaryRemaining)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              Ditarik {formatIDR(summary.salaryWithdrawn)} dari {formatIDR(summary.salaryEntitled)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Banknote className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">
              Dana Cadangan ({100 - salaryPercentage}%)
            </span>
            <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-slate-900 truncate">
              {formatIDR(summary.reserveRemaining)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              Klaim garansi {formatIDR(summary.warrantySpent)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">Total Penarikan</span>
            <div className="mt-1 text-base sm:text-xl font-bold font-mono tabular-nums text-red-700 truncate">
              {formatIDR(summary.totalOut)}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {summary.capitalInCount > 0
                ? `${summary.outflowCount} penarikan · +${formatIDR(summary.capitalAdded)} modal`
                : `${summary.outflowCount} catatan penarikan`}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
            <ArrowDownLeft className="w-4 h-4" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Mutasi Kas: Penarikan / Tambah Modal */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex p-1 bg-slate-100 rounded-lg mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('withdraw');
                setFeedback(null);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'withdraw'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Catat Penarikan
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('topup');
                setFeedback(null);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 h-8 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'topup'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Tambah Modal (+Kas)
            </button>
          </div>

          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              {mode === 'topup' ? 'Tambah Modal Usaha ke Kas' : 'Catat Penarikan / Klaim Garansi'}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {mode === 'topup'
                ? 'Suntik modal tambahan ke wadah bisnis dan saldo kas channel pilihan.'
                : `Catat ambil gaji ${salaryPercentage}%, refund garansi, atau restock modal.`}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'withdraw' && (
              <div>
                <label htmlFor="wd-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Jenis Penarikan
                </label>
                <select
                  id="wd-type"
                  value={wdType}
                  onChange={(e) => setWdType(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                >
                  {WITHDRAWAL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="wd-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal
                </label>
                <input
                  id="wd-date"
                  type="date"
                  value={wdDate}
                  onChange={(e) => setWdDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                />
              </div>

              <div>
                <label htmlFor="wd-channel" className="block text-xs font-medium text-slate-700 mb-1.5">
                  {mode === 'topup' ? 'Masuk ke Channel' : 'Channel Dana'}
                </label>
                <select
                  id="wd-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                >
                  {PAYMENT_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="wd-amount" className="text-xs font-medium text-slate-700">
                  {mode === 'topup' ? 'Nominal Tambah Modal (Rp) *' : 'Nominal (Rp) *'}
                </label>
                {mode === 'withdraw' && summary.salaryRemaining > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setWdType(WITHDRAWAL_TYPES[0]);
                      setAmount(String(summary.salaryRemaining));
                    }}
                    className="text-[11px] font-medium text-teal-700 hover:underline cursor-pointer"
                  >
                    Tarik seluruh sisa gaji ({formatIDR(summary.salaryRemaining)})
                  </button>
                )}
              </div>
              <input
                id="wd-amount"
                type="number"
                min={1}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={mode === 'topup' ? '100000' : '250000'}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <div>
              <label htmlFor="wd-note" className="block text-xs font-medium text-slate-700 mb-1.5">
                Keterangan
              </label>
              <input
                id="wd-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  mode === 'topup'
                    ? 'Contoh: Tambah modal restock akun atau suntikan dana pribadi'
                    : 'Contoh: Gaji mingguan @andienstudio_ atau refund akun bermasalah'
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className={`w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-semibold text-white disabled:opacity-60 rounded-lg transition-colors cursor-pointer ${
                mode === 'topup'
                  ? 'bg-teal-700 hover:bg-teal-800'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {mode === 'topup' ? (
                <ArrowUpRight className="w-4 h-4" />
              ) : (
                <ArrowDownLeft className="w-4 h-4" />
              )}
              {saving
                ? 'Menyimpan...'
                : mode === 'topup'
                ? 'Tambah Modal ke Kas'
                : 'Catat Penarikan'}
            </button>

            {feedback && (
              <p className="text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                {feedback}
              </p>
            )}
          </form>
        </section>

        {/* Riwayat Mutasi Kas + Channel */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl">
            <div className="p-6 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat Penarikan & Tambah Modal
              </h2>
            </div>

            {withdrawals.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">
                  Belum ada catatan mutasi kas
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Gunakan formulir di sebelah kiri untuk mencatat penarikan gaji, klaim garansi, atau tambah modal.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {withdrawals.map((wd) => {
                  const isTopUp = isCapitalTopUp(wd.wd_type);
                  return (
                    <div
                      key={wd.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {wd.wd_type}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {formatShortDate(wd.wd_date)} · {wd.channel}
                          {wd.note ? ` · ${wd.note}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            isTopUp ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {isTopUp ? '+' : '-'}
                          {formatIDR(wd.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteWithdrawal(wd.id)}
                          aria-label="Hapus catatan kas"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {summary.channelBreakdown.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl">
              <div className="p-6 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">
                  Arus Kas per Channel Pembayaran
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pl-6 pr-3">Channel</th>
                      <th className="py-2.5 px-3 text-right">Kas Masuk (Bersih + Modal)</th>
                      <th className="py-2.5 px-3 text-right">Penarikan</th>
                      <th className="py-2.5 pl-3 pr-6 text-right">Saldo Channel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.channelBreakdown.map((ch) => (
                      <tr key={ch.name}>
                        <td className="py-2.5 pl-6 pr-3 font-medium text-slate-900">{ch.name}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatIDR(ch.inflow)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">
                          {formatIDR(ch.outflow)}
                        </td>
                        <td className="py-2.5 pl-3 pr-6 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatIDR(ch.net)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
