import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { isSubscriptionFinished, type SaleTransaction } from '../types/kasir';
import { formatIDR, formatShortDate, getDaysRemaining } from '../utils/format';

interface ExpiryAlertsViewProps {
  transactions: SaleTransaction[];
  onRenewOrder: (tx: SaleTransaction) => Promise<void>;
  onToggleFinished: (tx: SaleTransaction, finished: boolean) => Promise<void>;
}

export const ExpiryAlertsView: React.FC<ExpiryAlertsViewProps> = ({
  transactions,
  onRenewOrder,
  onToggleFinished,
}) => {
  const [filter, setFilter] = useState<'ATTENTION' | 'EXPIRED' | 'SOON' | 'ACTIVE' | 'FINISHED'>('ATTENTION');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [finishingId, setFinishingId] = useState<string | null>(null);

  const categorized = useMemo(() => {
    const sorted = [...transactions].sort(
      (a, b) => getDaysRemaining(a.expiry_date) - getDaysRemaining(b.expiry_date)
    );
    const finished = sorted.filter((t) => isSubscriptionFinished(t.note));
    const openOrders = sorted.filter((t) => !isSubscriptionFinished(t.note));

    const expired = openOrders.filter((t) => getDaysRemaining(t.expiry_date) < 0);
    const soon = openOrders.filter((t) => {
      const rem = getDaysRemaining(t.expiry_date);
      return rem >= 0 && rem <= 3;
    });
    const active = openOrders.filter((t) => getDaysRemaining(t.expiry_date) > 3);
    const attention = [...expired, ...soon];

    return { expired, soon, active, attention, finished };
  }, [transactions]);

  const list =
    filter === 'EXPIRED'
      ? categorized.expired
      : filter === 'SOON'
      ? categorized.soon
      : filter === 'ACTIVE'
      ? categorized.active
      : filter === 'FINISHED'
      ? categorized.finished
      : categorized.attention;

  const copyReminder = async (tx: SaleTransaction) => {
    const rem = getDaysRemaining(tx.expiry_date);
    const statusText =
      rem < 0
        ? `sudah habis / berakhir pada ${formatShortDate(tx.expiry_date)}`
        : rem === 0
        ? `berakhir hari ini (${formatShortDate(tx.expiry_date)})`
        : `akan berakhir dalam ${rem} hari (${formatShortDate(tx.expiry_date)})`;

    const renewText =
      tx.omzet > 0
        ? `${tx.duration_days} hari (${formatIDR(tx.omzet)})`
        : `${tx.duration_days} hari`;

    const logoutNotice =
      rem <= 0
        ? 'Apabila tidak diperpanjang karena masa aktifnya sudah habis, mohon bantuannya untuk segera logout dan kirimkan screenshot (SS) bukti logout dari akunnya ya Kak.'
        : 'Apabila nanti setelah masa aktifnya habis tidak diperpanjang, mohon bantuannya untuk logout dan kirimkan screenshot (SS) bukti logout dari akunnya ya Kak.';

    const msg = `Halo Kak ${tx.buyer_contact}, sekadar menginfokan dari @andienstudio_ bahwa langganan *${tx.product}* kakak ${statusText}. Jika ingin perpanjang ${renewText}, silakan balas pesan ini ya Kak. ${logoutNotice} Terima kasih!`;

    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(tx.id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleRenew = async (tx: SaleTransaction) => {
    setRenewingId(tx.id);
    try {
      await onRenewOrder(tx);
    } finally {
      setRenewingId(null);
    }
  };

  const handleToggleFinish = async (tx: SaleTransaction, finished: boolean) => {
    setFinishingId(tx.id);
    try {
      await onToggleFinished(tx, finished);
    } finally {
      setFinishingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-red-700">
            <AlertTriangle className="w-4 h-4" />
            Sudah Kadaluarsa
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {categorized.expired.length} akun
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Klik Perpanjang atau tandai Selesai jika tidak lanjut.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-700">
            <Clock className="w-4 h-4" />
            Segera Habis (H-3)
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {categorized.soon.length} akun
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Kirim pengingat WhatsApp sebelum jatuh tempo.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            Langganan Aktif
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {categorized.active.length} akun
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {categorized.finished.length > 0
              ? `${categorized.finished.length} langganan ditandai selesai.`
              : 'Masa aktif lebih dari 3 hari ke depan.'}
          </p>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl">
        <div className="p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monitor Durasi & Pengingat Pelanggan
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Salin pengingat WA, catat perpanjangan, atau klik Selesai jika pembeli tidak lanjut langganan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {[
              { id: 'ATTENTION', label: `Perlu Tindakan (${categorized.attention.length})` },
              { id: 'EXPIRED', label: `Lewat (${categorized.expired.length})` },
              { id: 'SOON', label: `H-3 (${categorized.soon.length})` },
              { id: 'ACTIVE', label: `Aktif (${categorized.active.length})` },
              { id: 'FINISHED', label: `Selesai (${categorized.finished.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {list.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              Tidak ada akun pada kategori ini
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {filter === 'FINISHED'
                ? 'Belum ada langganan yang ditandai selesai.'
                : 'Semua durasi langganan pelanggan dalam status aman.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {list.map((tx) => {
              const rem = getDaysRemaining(tx.expiry_date);
              const finished = isSubscriptionFinished(tx.note);
              return (
                <div
                  key={tx.id}
                  className="px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-slate-900">
                        {tx.product}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-700">{tx.buyer_contact}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        Exp {formatShortDate(tx.expiry_date)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {tx.duration_days} hari · {formatIDR(tx.omzet)}
                      </span>
                      {tx.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-xs">{tx.note}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {finished ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 mr-1">
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                        Selesai · Tidak lanjut
                      </span>
                    ) : rem < 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 mr-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Telat {Math.abs(rem)} hari
                      </span>
                    ) : rem <= 3 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 mr-1">
                        <Clock className="w-3.5 h-3.5" />
                        {rem === 0 ? 'Habis hari ini' : `Sisa ${rem} hari`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 mr-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Sisa {rem} hari
                      </span>
                    )}

                    {!finished && (
                      <button
                        type="button"
                        onClick={() => copyReminder(tx)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedId === tx.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Salin Pengingat WA
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRenew(tx)}
                      disabled={renewingId === tx.id}
                      className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {renewingId === tx.id ? 'Memproses...' : `Perpanjang +${tx.duration_days}h`}
                    </button>

                    {!finished ? (
                      <button
                        type="button"
                        onClick={() => handleToggleFinish(tx, true)}
                        disabled={finishingId === tx.id}
                        title="Tandai selesai karena pembeli tidak perpanjang"
                        className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
                        {finishingId === tx.id ? 'Menyimpan...' : 'Selesai'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleFinish(tx, false)}
                        disabled={finishingId === tx.id}
                        title="Kembalikan ke daftar monitor alert"
                        className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Buka Lagi
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
