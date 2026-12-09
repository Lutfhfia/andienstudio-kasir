import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Plus,
  ReceiptText,
  Search,
  Trash2,
} from 'lucide-react';
import { isSubscriptionFinished, PAYMENT_CHANNELS, type SaleTransaction } from '../types/kasir';
import { formatIDR, formatShortDate, getDaysRemaining } from '../utils/format';

interface TransactionsTableProps {
  transactions: SaleTransaction[];
  loading: boolean;
  onEdit: (tx: SaleTransaction) => void;
  onDelete: (id: string) => Promise<void>;
  onToggleProof?: (tx: SaleTransaction) => Promise<void>;
  onGoToOrder: () => void;
  onSeedSample?: () => void;
}

export const TransactionsTable: React.FC<TransactionsTableProps> = ({
  transactions,
  loading,
  onEdit,
  onDelete,
  onToggleProof,
  onGoToOrder,
  onSeedSample,
}) => {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SOON' | 'EXPIRED'>('ALL');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      const rem = getDaysRemaining(tx.expiry_date);
      if (statusFilter === 'EXPIRED' && rem >= 0) return false;
      if (statusFilter === 'SOON' && (rem < 0 || rem > 3)) return false;
      if (statusFilter === 'ACTIVE' && rem <= 3) return false;
      if (channelFilter !== 'ALL' && tx.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        tx.product.toLowerCase().includes(q) ||
        tx.buyer_contact.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q)
      );
    });
  }, [transactions, search, channelFilter, statusFilter]);

  const exportCsv = () => {
    const headers = [
      'Tanggal',
      'Waktu',
      'Pembeli',
      'Produk',
      'Kategori',
      'Durasi (Hari)',
      'Jatuh Tempo',
      'Omzet',
      'HPP',
      'Fee',
      'Laba Bersih',
      'Channel',
      'Catatan',
    ];
    const rows = filtered.map((t) => [
      t.tx_date,
      t.tx_time,
      `"${t.buyer_contact.replace(/"/g, '""')}"`,
      `"${t.product.replace(/"/g, '""')}"`,
      `"${t.category.replace(/"/g, '""')}"`,
      t.duration_days,
      t.expiry_date,
      t.omzet,
      t.hpp,
      t.fee,
      t.omzet - t.hpp - t.fee,
      t.channel,
      `"${t.note.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `andienstudio-transaksi-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDelete(id);
    } finally {
      setDeletingId(null);
    }
  };

  const renderStatus = (expiryDate: string, note?: string) => {
    if (isSubscriptionFinished(note)) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-slate-500" />
          Selesai
        </span>
      );
    }
    const rem = getDaysRemaining(expiryDate);
    if (rem < 0) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Telat {Math.abs(rem)}h
        </span>
      );
    }
    if (rem <= 3) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          {rem === 0 ? 'Habis hari ini' : `Sisa ${rem}h`}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Aktif · {rem}h
      </span>
    );
  };

  return (
    <section className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
            <ReceiptText className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Buku Transaksi Penjualan
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Menampilkan {filtered.length} dari {transactions.length} transaksi tercatat.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari pembeli, produk, catatan..."
              className="h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 w-56"
            />
          </div>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            aria-label="Filter channel pembayaran"
            className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
          >
            <option value="ALL">Semua Channel</option>
            {PAYMENT_CHANNELS.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'ALL', label: 'Semua' },
              { id: 'ACTIVE', label: 'Aktif' },
              { id: 'SOON', label: 'H-3' },
              { id: 'EXPIRED', label: 'Lewat' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-6 space-y-3">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            {transactions.length === 0
              ? 'Belum ada transaksi penjualan tercatat'
              : 'Tidak ada transaksi yang cocok dengan filter'}
          </p>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {transactions.length === 0
              ? 'Catat order pertama dari Form Order & Checkout atau gunakan data contoh untuk mencoba dashboard.'
              : 'Ubah kata kunci pencarian atau pilih filter channel yang berbeda.'}
          </p>
          {transactions.length === 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onGoToOrder}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Order Pertama
              </button>
              {onSeedSample && (
                <button
                  type="button"
                  onClick={onSeedSample}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Isi Contoh Transaksi
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-3 whitespace-nowrap">Tanggal & Channel</th>
                <th className="py-3 px-3 whitespace-nowrap">Pembeli</th>
                <th className="py-3 px-3 whitespace-nowrap">Produk & Catatan</th>
                <th className="py-3 px-3 whitespace-nowrap">Status Durasi</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Omzet</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">HPP + Fee</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Laba Bersih</th>
                <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((tx) => {
                const net = tx.omzet - tx.hpp - tx.fee;
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 pl-6 pr-3 align-top">
                      <div className="font-mono tabular-nums text-xs text-slate-900">
                        {formatShortDate(tx.tx_date)}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {tx.channel} · {tx.tx_time.slice(0, 5)}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="font-medium text-slate-900 max-w-[180px] truncate">
                        {tx.buyer_contact || 'Pelanggan Umum'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {tx.category}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      <div className="font-medium text-slate-900 max-w-[220px] truncate">
                        {tx.product}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 max-w-[240px] truncate">
                        {tx.duration_days} hari · Exp {formatShortDate(tx.expiry_date)}
                        {tx.note ? ` · ${tx.note}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top">
                      {renderStatus(tx.expiry_date, tx.note)}
                    </td>
                    <td className="py-3 px-3 text-right align-top font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatIDR(tx.omzet)}
                    </td>
                    <td className="py-3 px-3 text-right align-top font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatIDR(tx.hpp + tx.fee)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right align-top font-mono tabular-nums font-medium whitespace-nowrap ${
                        net >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {formatIDR(net)}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {onToggleProof && (
                          <button
                            type="button"
                            onClick={() => onToggleProof(tx)}
                            title={tx.proof_done ? 'Bukti terkirim' : 'Tandai bukti terkirim'}
                            aria-label={`Tandai bukti ${tx.product}`}
                            className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                              tx.proof_done
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {tx.proof_done ? 'Terkirim' : 'Kirim Bukti'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEdit(tx)}
                          title="Edit transaksi"
                          aria-label={`Edit ${tx.product}`}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(tx.id)}
                          disabled={deletingId === tx.id}
                          title="Hapus transaksi"
                          aria-label={`Hapus ${tx.product}`}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
