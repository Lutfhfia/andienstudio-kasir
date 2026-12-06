import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, Banknote, ShieldCheck, Trash2, Wallet } from 'lucide-react';
import {
  PAYMENT_CHANNELS,
  WITHDRAWAL_TYPES,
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

export const WithdrawalsView: React.FC<WithdrawalsViewProps> = ({
  transactions,
  withdrawals,
  initialCapital,
  salaryPercentage,
  autoLockBlocked = false,
  onSaveWithdrawal,
  onDeleteWithdrawal,
}) => {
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

    const totalOut = withdrawals.reduce((s, w) => s + w.amount, 0);
    const cashBalance = initialCapital + netProfit - totalOut;

    const channelMap = new Map<string, { inflow: number; outflow: number }>();
    for (const tx of transactions) {
      const prev = channelMap.get(tx.channel) || { inflow: 0, outflow: 0 };
      prev.inflow += tx.omzet - tx.fee;
      channelMap.set(tx.channel, prev);
    }
    for (const wd of withdrawals) {
      const prev = channelMap.get(wd.channel) || { inflow: 0, outflow: 0 };
      prev.outflow += wd.amount;
      channelMap.set(wd.channel, prev);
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
    wdType.toLowerCase().includes('gaji') || wdType.toLowerCase().includes('keuntungan');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoLockBlocked && isSalaryWd) {
      setFeedback('Mode Kunci Gaji aktif: penarikan gaji ditahan sampai target modal aman tercapai.');
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setFeedback('Nominal penarikan harus lebih dari 0.');
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await onSaveWithdrawal({
        id: crypto.randomUUID(),
        wd_type: wdType,
        wd_date: wdDate || getTodayDateStr(),
        wd_time: getNowTimeStr(),
        amount: numAmount,
        channel,
        note: note.trim(),
        created_at: new Date().toISOString(),
      });
      setAmount('');
      setNote('');
      setFeedback('Catatan penarikan berhasil disimpan.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan penarikan.');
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
              Modal {formatIDR(initialCapital)} + Laba - Keluar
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
              {withdrawals.length} catatan penarikan
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
            <ArrowDownLeft className="w-4 h-4" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Penarikan */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Catat Penarikan / Klaim Garansi
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Catat ambil gaji {salaryPercentage}%, refund garansi, atau restock modal.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                  Channel Dana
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
                  Nominal (Rp) *
                </label>
                {summary.salaryRemaining > 0 && (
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
                placeholder="250000"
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
                placeholder="Contoh: Gaji mingguan @andienstudio_ atau refund akun bermasalah"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <ArrowDownLeft className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Catat Penarikan'}
            </button>

            {feedback && (
              <p className="text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                {feedback}
              </p>
            )}
          </form>
        </section>

        {/* Riwayat Penarikan + Channel */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl">
            <div className="p-6 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat Penarikan & Pengeluaran
              </h2>
            </div>

            {withdrawals.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-900">
                  Belum ada catatan penarikan
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Gunakan formulir di sebelah kiri saat mengambil keuntungan gaji atau mencatat klaim garansi.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {withdrawals.map((wd) => (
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
                      <span className="font-mono tabular-nums text-sm font-semibold text-red-700">
                        -{formatIDR(wd.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteWithdrawal(wd.id)}
                        aria-label="Hapus penarikan"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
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
                      <th className="py-2.5 px-3 text-right">Masuk (Omzet - Fee)</th>
                      <th className="py-2.5 px-3 text-right">Penarikan</th>
                      <th className="py-2.5 pl-3 pr-6 text-right">Selisih Kas</th>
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
