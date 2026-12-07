import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Percent,
  PieChart,
  QrCode,
  Repeat,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { isCapitalTopUp, type SaleTransaction, type WithdrawalRecord } from '../types/kasir';
import { formatIDR, formatShortDate } from '../utils/format';

interface FinancialAnalyticsViewProps {
  transactions: SaleTransaction[];
  withdrawals: WithdrawalRecord[];
  initialCapital: number;
  salaryPercentage: number;
}

const CHANNEL_COLORS = [
  '#0F766E', // Teal
  '#4F46E5', // Indigo
  '#0EA5E9', // Sky
  '#D97706', // Amber
  '#10B981', // Emerald
  '#64748B', // Slate
];

export const FinancialAnalyticsView: React.FC<FinancialAnalyticsViewProps> = ({
  transactions,
  withdrawals,
  initialCapital,
  salaryPercentage,
}) => {
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  const analytics = useMemo(() => {
    const totalOmzet = transactions.reduce((s, t) => s + t.omzet, 0);
    const totalHpp = transactions.reduce((s, t) => s + t.hpp, 0);
    const totalFee = transactions.reduce((s, t) => s + t.fee, 0);
    const netProfit = totalOmzet - totalHpp - totalFee;

    const capitalAdded = withdrawals
      .filter((w) => isCapitalTopUp(w.wd_type))
      .reduce((s, w) => s + w.amount, 0);
    const totalOut = withdrawals
      .filter((w) => !isCapitalTopUp(w.wd_type))
      .reduce((s, w) => s + w.amount, 0);

    const cashBalance = initialCapital + capitalAdded + netProfit - totalOut;

    const salaryEntitled = Math.round((Math.max(0, netProfit) * salaryPercentage) / 100);
    const warrantyEntitled = Math.max(0, netProfit) - salaryEntitled;
    const warrantySpent = withdrawals
      .filter(
        (w) =>
          w.wd_type.toLowerCase().includes('garansi') ||
          w.wd_type.toLowerCase().includes('refund')
      )
      .reduce((s, w) => s + w.amount, 0);
    const warrantyRemaining = warrantyEntitled - warrantySpent;
    const freeCashBalance = cashBalance - Math.max(0, warrantyRemaining);

    const avgMarginPct = totalOmzet > 0 ? (netProfit / totalOmzet) * 100 : 0;
    const paidCount = transactions.filter((t) => t.omzet > 0).length;
    const avgProfitPerTx = paidCount > 0 ? netProfit / paidCount : 0;
    const totalBaseCapital = initialCapital + capitalAdded;
    const capitalTurnover = totalBaseCapital > 0 ? totalOmzet / totalBaseCapital : 0;

    // Group by tx_date for trend chart (last 8 active dates sorted ascending)
    const dateMap = new Map<string, { date: string; omzet: number; hpp: number; profit: number }>();
    for (const tx of transactions) {
      const key = tx.tx_date || 'Unknown';
      const entry = dateMap.get(key) || { date: key, omzet: 0, hpp: 0, profit: 0 };
      entry.omzet += tx.omzet;
      entry.hpp += tx.hpp + tx.fee;
      entry.profit += tx.omzet - tx.hpp - tx.fee;
      dateMap.set(key, entry);
    }
    const dailyTrend = Array.from(dateMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-8);

    const maxDailyVal = Math.max(
      10000,
      ...dailyTrend.flatMap((d) => [d.omzet, d.hpp, Math.max(0, d.profit)])
    );

    // Real cash balance per channel (starts with initialCapital in QRIS + net cash from sales + capital topups - withdrawals)
    const chMap = new Map<string, number>();
    if (initialCapital > 0) {
      chMap.set('QRIS', initialCapital);
    }
    for (const tx of transactions) {
      const ch = tx.channel || 'QRIS';
      const netCash = tx.omzet - tx.hpp - tx.fee;
      chMap.set(ch, (chMap.get(ch) || 0) + netCash);
    }
    for (const wd of withdrawals) {
      const ch = wd.channel || 'QRIS';
      const delta = isCapitalTopUp(wd.wd_type) ? wd.amount : -wd.amount;
      chMap.set(ch, (chMap.get(ch) || 0) + delta);
    }

    const channelList = Array.from(chMap.entries())
      .map(([name, balance]) => ({ name, balance }))
      .sort((a, b) => b.balance - a.balance);

    const qrisBalance = chMap.get('QRIS') ?? 0;

    const positiveChannelTotal = channelList.reduce(
      (s, c) => s + Math.max(0, c.balance),
      0
    );

    // Top products by net profit
    const prodMap = new Map<
      string,
      { product: string; count: number; omzet: number; profit: number }
    >();
    for (const tx of transactions) {
      const key = tx.product || 'Produk Digital';
      const entry = prodMap.get(key) || { product: key, count: 0, omzet: 0, profit: 0 };
      entry.count += 1;
      entry.omzet += tx.omzet;
      entry.profit += tx.omzet - tx.hpp - tx.fee;
      prodMap.set(key, entry);
    }
    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 6);

    return {
      totalOmzet,
      netProfit,
      cashBalance,
      qrisBalance,
      warrantyEntitled,
      warrantySpent,
      warrantyRemaining,
      freeCashBalance,
      avgMarginPct,
      avgProfitPerTx,
      capitalTurnover,
      dailyTrend,
      maxDailyVal,
      channelList,
      positiveChannelTotal,
      topProducts,
    };
  }, [transactions, withdrawals, initialCapital, salaryPercentage]);

  const hoveredItem = analytics.dailyTrend.find((d) => d.date === hoveredDate) || null;

  // Build SVG Donut segments
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulativeFraction = 0;
  const donutSegments = analytics.channelList
    .filter((c) => c.balance > 0)
    .map((c, idx) => {
      const fraction =
        analytics.positiveChannelTotal > 0 ? c.balance / analytics.positiveChannelTotal : 0;
      const strokeDasharray = `${fraction * circumference} ${circumference}`;
      const strokeDashoffset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        ...c,
        color: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
        strokeDasharray,
        strokeDashoffset,
        pct: fraction * 100,
      };
    });

  return (
    <div className="space-y-6">
      {/* Posisi Saldo Riil & Cadangan (2 atas, 2 bawah) */}
      <div className="grid grid-cols-2 gap-3.5">
        <div className="bg-white border border-teal-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-teal-800">
              Saldo QRIS Saat Ini (Dengan Cadangan)
            </span>
            <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums text-teal-700 truncate">
              {formatIDR(analytics.qrisBalance)}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 truncate">
              Uang yang harus ada di dompet QRIS sekarang
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <QrCode className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">
              Total Saldo Kas Bisnis (Semua Kanal)
            </span>
            <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 truncate">
              {formatIDR(analytics.cashBalance)}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 truncate">
              Modal + Tambah Modal + Laba - Penarikan
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-amber-700">
              Dana Cadangan Garansi ({100 - salaryPercentage}%)
            </span>
            <div className="mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums text-amber-700 truncate">
              {formatIDR(analytics.warrantyRemaining)}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 truncate">
              Wajib mengendap · Terpakai {formatIDR(analytics.warrantySpent)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">
              Kas Bebas di Luar Cadangan
            </span>
            <div
              className={`mt-1 text-lg sm:text-2xl font-bold font-mono tabular-nums truncate ${
                analytics.freeCashBalance >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatIDR(analytics.freeCashBalance)}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 truncate">
              {analytics.freeCashBalance >= 0
                ? 'Saldo kas aman setelah sisihkan cadangan'
                : 'Saldo kas kurang untuk menutup cadangan'}
            </p>
          </div>
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              analytics.freeCashBalance >= 0
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-red-50 text-red-700'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* 3 Ratio Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-500">Rata-Rata Margin Bersih</span>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-teal-700">
              {analytics.avgMarginPct.toFixed(1)}%
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Target sehat bisnis digital: 25% – 40%+
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Percent className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-500">Rata-Rata Laba / Transaksi</span>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {formatIDR(analytics.avgProfitPerTx)}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Keuntungan bersih rata-rata per order
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-medium text-slate-500">Rasio Perputaran Modal</span>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {analytics.capitalTurnover.toFixed(2)}x
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Total omzet dibanding modal awal {formatIDR(initialCapital)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Repeat className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Grouped Bar Chart: Tren Omzet vs Modal (HPP) vs Laba Bersih */}
        <section className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Tren Omzet vs Modal (HPP) vs Laba Bersih
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perbandingan harian hingga 8 tanggal transaksi terakhir.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" />
                Omzet
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" />
                Modal/HPP
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                Laba Bersih
              </span>
            </div>
          </div>

          {analytics.dailyTrend.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-16 text-sm text-slate-500">
              Belum ada data transaksi untuk menampilkan grafik tren.
            </div>
          ) : (
            <div className="mt-5 flex-1 flex flex-col justify-between">
              {/* Hover Summary Strip */}
              <div className="h-6 mb-2 text-xs text-slate-600 flex items-center justify-end font-mono tabular-nums">
                {hoveredItem ? (
                  <span>
                    {formatShortDate(hoveredItem.date)} · Omzet{' '}
                    <strong className="text-indigo-700">{formatIDR(hoveredItem.omzet)}</strong> · HPP{' '}
                    <strong className="text-slate-700">{formatIDR(hoveredItem.hpp)}</strong> · Laba{' '}
                    <strong className="text-emerald-700">{formatIDR(hoveredItem.profit)}</strong>
                  </span>
                ) : (
                  <span className="text-slate-400 font-sans">
                    Arahkan kursor ke batang tanggal untuk detail nominal
                  </span>
                )}
              </div>

              <div className="w-full overflow-x-auto">
                <div className="min-w-[460px] h-56 flex items-end gap-3 pt-4 pb-2 border-b border-slate-200 relative">
                  {/* Horizontal Grid Guides */}
                  {[0.25, 0.5, 0.75, 1].map((ratio) => (
                    <div
                      key={ratio}
                      className="absolute left-0 right-0 border-t border-dashed border-slate-100 pointer-events-none"
                      style={{ bottom: `${ratio * 100}%` }}
                    />
                  ))}

                  {analytics.dailyTrend.map((day) => {
                    const omzetH = Math.max(2, (day.omzet / analytics.maxDailyVal) * 100);
                    const hppH = Math.max(2, (day.hpp / analytics.maxDailyVal) * 100);
                    const profitH = Math.max(2, (Math.max(0, day.profit) / analytics.maxDailyVal) * 100);
                    const active = hoveredDate === day.date;

                    return (
                      <div
                        key={day.date}
                        onMouseEnter={() => setHoveredDate(day.date)}
                        onMouseLeave={() => setHoveredDate(null)}
                        className={`flex-1 h-full flex flex-col justify-end items-center rounded-t-lg px-1 transition-colors cursor-pointer ${
                          active ? 'bg-slate-50' : ''
                        }`}
                      >
                        <div className="w-full max-w-[64px] h-full flex items-end justify-center gap-1">
                          <div
                            className="flex-1 bg-indigo-600 rounded-t-sm transition-all duration-200"
                            style={{ height: `${omzetH}%` }}
                            title={`Omzet: ${formatIDR(day.omzet)}`}
                          />
                          <div
                            className="flex-1 bg-slate-400 rounded-t-sm transition-all duration-200"
                            style={{ height: `${hppH}%` }}
                            title={`HPP: ${formatIDR(day.hpp)}`}
                          />
                          <div
                            className="flex-1 bg-emerald-500 rounded-t-sm transition-all duration-200"
                            style={{ height: `${profitH}%` }}
                            title={`Laba: ${formatIDR(day.profit)}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* X-Axis Labels */}
                <div className="min-w-[460px] flex gap-3 pt-2">
                  {analytics.dailyTrend.map((day) => (
                    <div
                      key={day.date}
                      className="flex-1 text-center text-[11px] font-mono tabular-nums text-slate-500 truncate"
                    >
                      {day.date.slice(5)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Donut Chart: Distribusi Saldo Riil per Kanal */}
        <section className="lg:col-span-4 bg-white border border-slate-200/90 rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <PieChart className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Distribusi Saldo per Kanal
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Saldo kas riil di tiap metode bayar saat ini.
              </p>
            </div>
          </div>

          {analytics.channelList.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-12 text-sm text-slate-500">
              Belum ada saldo kanal tercatat.
            </div>
          ) : (
            <div className="mt-5 flex-1 flex flex-col items-center justify-between gap-5">
              <div className="relative w-40 h-40 flex items-center justify-center">
                <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                  <circle
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="18"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.name}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={seg.strokeDasharray}
                      strokeDashoffset={seg.strokeDashoffset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[11px] text-slate-500">Saldo Kas</span>
                  <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                    {formatIDR(analytics.cashBalance)}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-2 text-xs">
                <div className="divide-y divide-slate-100">
                  {analytics.channelList.map((ch, idx) => (
                    <div key={ch.name} className="py-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-slate-700 font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{
                            backgroundColor: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
                          }}
                        />
                        {ch.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatIDR(ch.balance)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2.5 border-t border-slate-200 space-y-1 text-[11px] text-slate-600">
                  <div className="flex items-center justify-between">
                    <span>Termasuk Cadangan ({100 - salaryPercentage}%)</span>
                    <span className="font-mono tabular-nums font-semibold text-amber-700">
                      {formatIDR(analytics.warrantyRemaining)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Sisa Kas Bebas</span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        analytics.freeCashBalance >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatIDR(analytics.freeCashBalance)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Top Products Performance Table */}
      {analytics.topProducts.length > 0 && (
        <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="p-5 border-b border-slate-100">
            <h3 className="font-display text-base font-bold text-slate-900">
              Performa Produk Terlaris
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Urutan produk berdasarkan kontribusi laba bersih tertinggi.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-6 pr-3">Produk</th>
                  <th className="py-2.5 px-3 text-right">Order</th>
                  <th className="py-2.5 px-3 text-right">Total Omzet</th>
                  <th className="py-2.5 px-3 text-right">Laba Bersih</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.topProducts.map((p) => {
                  const margin = p.omzet > 0 ? (p.profit / p.omzet) * 100 : 0;
                  return (
                    <tr key={p.product} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-6 pr-3 font-medium text-slate-900">{p.product}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {p.count}x
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {formatIDR(p.omzet)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatIDR(p.profit)}
                      </td>
                      <td className="py-2.5 pl-3 pr-6 text-right font-mono tabular-nums text-teal-700">
                        {margin.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
