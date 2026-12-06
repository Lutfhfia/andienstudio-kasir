import React, { useState, useEffect } from 'react';
import { Check, Cpu, Layers, PenTool, Plus, RotateCcw, ShoppingBag, Tv } from 'lucide-react';
import {
  PAYMENT_CHANNELS,
  PRODUCT_CATEGORIES,
  PRODUCT_PRESETS,
  type ProductPreset,
  type SaleTransaction,
} from '../types/kasir';
import {
  addDaysToDate,
  formatIDR,
  getNowTimeStr,
  getTodayDateStr,
} from '../utils/format';

interface OrderFormPanelProps {
  salaryPercentage: number;
  editingTx: SaleTransaction | null;
  draftTx?: Partial<SaleTransaction> | null;
  onCancelEdit: () => void;
  onSaveOrder: (tx: SaleTransaction, isEdit: boolean) => Promise<void>;
  isSyncing?: boolean;
}

export const OrderFormPanel: React.FC<OrderFormPanelProps> = ({
  salaryPercentage,
  editingTx,
  draftTx,
  onCancelEdit,
  onSaveOrder,
  isSyncing = false,
}) => {
  const [buyerContact, setBuyerContact] = useState('');
  const [product, setProduct] = useState('');
  const [category, setCategory] = useState('Akun Digital');
  const [txDate, setTxDate] = useState(getTodayDateStr());
  const [txTime, setTxTime] = useState(getNowTimeStr());
  const [durationDays, setDurationDays] = useState(30);
  const [expiryDate, setExpiryDate] = useState(addDaysToDate(getTodayDateStr(), 30));
  const [expiryManual, setExpiryManual] = useState(false);
  const [omzet, setOmzet] = useState('');
  const [hpp, setHpp] = useState('');
  const [fee, setFee] = useState('0');
  const [channel, setChannel] = useState('QRIS');
  const [note, setNote] = useState('');
  const [proofDone, setProofDone] = useState(false);
  const [monitorOnly, setMonitorOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (editingTx) {
      setBuyerContact(editingTx.buyer_contact);
      setProduct(editingTx.product);
      setCategory(editingTx.category);
      setTxDate(editingTx.tx_date);
      setTxTime(editingTx.tx_time);
      setDurationDays(editingTx.duration_days);
      setExpiryDate(editingTx.expiry_date);
      setExpiryManual(true);
      setOmzet(String(editingTx.omzet));
      setHpp(String(editingTx.hpp));
      setFee(String(editingTx.fee));
      setChannel(editingTx.channel);
      setNote(editingTx.note);
      setProofDone(Boolean(editingTx.proof_done));
    }
  }, [editingTx]);

  useEffect(() => {
    if (draftTx && !editingTx) {
      if (draftTx.buyer_contact !== undefined) setBuyerContact(draftTx.buyer_contact);
      if (draftTx.product !== undefined) setProduct(draftTx.product);
      if (draftTx.category !== undefined) setCategory(draftTx.category);
      if (draftTx.tx_date) setTxDate(draftTx.tx_date);
      if (draftTx.duration_days) {
        setDurationDays(draftTx.duration_days);
        setExpiryManual(false);
      }
      if (draftTx.omzet !== undefined) setOmzet(draftTx.omzet > 0 ? String(draftTx.omzet) : '');
      if (draftTx.hpp !== undefined) setHpp(draftTx.hpp > 0 ? String(draftTx.hpp) : '');
      if (draftTx.fee !== undefined) setFee(String(draftTx.fee));
      if (draftTx.channel) setChannel(draftTx.channel);
      if (draftTx.note !== undefined) setNote(draftTx.note);
    }
  }, [draftTx, editingTx]);

  useEffect(() => {
    if (!expiryManual) {
      setExpiryDate(addDaysToDate(txDate, durationDays));
    }
  }, [txDate, durationDays, expiryManual]);

  const applyPreset = (preset: ProductPreset) => {
    setProduct(preset.name);
    setCategory(preset.category);
    setDurationDays(preset.duration_days);
    setExpiryManual(false);
    setExpiryDate(addDaysToDate(txDate, preset.duration_days));
    setOmzet(String(preset.omzet));
    setHpp(String(preset.hpp));
    setFee('0');
  };

  const resetForm = () => {
    const today = getTodayDateStr();
    setBuyerContact('');
    setProduct('');
    setCategory('Akun Digital');
    setTxDate(today);
    setTxTime(getNowTimeStr());
    setDurationDays(30);
    setExpiryDate(addDaysToDate(today, 30));
    setExpiryManual(false);
    setOmzet('');
    setHpp('');
    setFee('0');
    setChannel('QRIS');
    setNote('');
    setProofDone(false);
    setMonitorOnly(false);
    if (editingTx) onCancelEdit();
  };

  const numOmzet = monitorOnly ? 0 : Number(omzet) || 0;
  const numHpp = monitorOnly ? 0 : Number(hpp) || 0;
  const numFee = monitorOnly ? 0 : Number(fee) || 0;
  const netProfit = numOmzet - numHpp - numFee;
  const salaryShare = netProfit > 0 ? Math.round((netProfit * salaryPercentage) / 100) : 0;
  const reserveShare = netProfit > 0 ? netProfit - salaryShare : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product.trim()) {
      setFeedback('Nama produk wajib diisi.');
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    const payload: SaleTransaction = {
      id: editingTx ? editingTx.id : crypto.randomUUID(),
      buyer_contact: buyerContact.trim() || 'Pelanggan Umum',
      product: product.trim(),
      category,
      tx_date: txDate || getTodayDateStr(),
      tx_time: editingTx ? txTime : getNowTimeStr(),
      duration_days: Math.max(1, Number(durationDays) || 30),
      expiry_date: expiryDate || addDaysToDate(txDate, durationDays),
      proof_done: proofDone,
      omzet: numOmzet,
      hpp: numHpp,
      fee: numFee,
      channel,
      note: note.trim() || (monitorOnly ? 'Pantau durasi / garansi' : ''),
      created_at: editingTx?.created_at || new Date().toISOString(),
    };

    try {
      await onSaveOrder(payload, Boolean(editingTx));
      setFeedback(editingTx ? 'Perubahan transaksi disimpan.' : 'Order berhasil dicatat ke kasir.');
      resetForm();
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menyimpan order.');
    } finally {
      setSubmitting(false);
    }
  };

  const getCategoryIcon = (cat: string) => {
    if (cat === 'Streaming') return <Tv className="w-3.5 h-3.5 shrink-0 opacity-75" />;
    if (cat === 'Aplikasi Edit') return <PenTool className="w-3.5 h-3.5 shrink-0 opacity-75" />;
    if (cat === 'AI Tools') return <Cpu className="w-3.5 h-3.5 shrink-0 opacity-75" />;
    return <Layers className="w-3.5 h-3.5 shrink-0 opacity-75" />;
  };

  return (
    <section className="bg-white border border-slate-200/90 rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 mt-0.5">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {editingTx ? 'Edit Transaksi Penjualan' : 'Form Order & Checkout Kasir'}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Catat pesanan baru dan hitung masa aktif langganan otomatis.
            </p>
          </div>
        </div>
        {editingTx ? (
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Batal Edit
          </button>
        ) : (
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* Quick Product Presets */}
      <div className="mt-4">
        <span className="block text-xs font-medium text-slate-500 mb-2">
          Pilih Paket Cepat
        </span>
        <div className="flex flex-wrap gap-1.5">
          {PRODUCT_PRESETS.map((preset) => {
            const active = product === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-teal-50 border-teal-600 text-teal-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                {getCategoryIcon(preset.category)}
                <span>{preset.name}</span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatIDR(preset.omzet)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="buyer-contact" className="block text-xs font-medium text-slate-700 mb-1.5">
              Pembeli / No. WhatsApp
            </label>
            <input
              id="buyer-contact"
              type="text"
              value={buyerContact}
              onChange={(e) => setBuyerContact(e.target.value)}
              placeholder="Contoh: Kak Rina · 08123456789"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="product-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nama Produk / Paket *
            </label>
            <input
              id="product-name"
              type="text"
              required
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              placeholder="Contoh: Netflix 1P1U Private"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="category" className="block text-xs font-medium text-slate-700 mb-1.5">
              Kategori
            </label>
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tanggal Order
            </label>
            <input
              id="tx-date"
              type="date"
              value={txDate}
              onChange={(e) => {
                setTxDate(e.target.value);
                setExpiryManual(false);
              }}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="channel" className="block text-xs font-medium text-slate-700 mb-1.5">
              Metode Pembayaran
            </label>
            <select
              id="channel"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="duration-days" className="text-xs font-medium text-slate-700">
                Durasi Aktif (Hari)
              </label>
              <div className="flex items-center gap-1">
                {[7, 30, 90, 180, 365].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDurationDays(d);
                      setExpiryManual(false);
                    }}
                    className={`px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                      durationDays === d
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {d}h
                  </button>
                ))}
              </div>
            </div>
            <input
              id="duration-days"
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => {
                setDurationDays(Number(e.target.value) || 1);
                setExpiryManual(false);
              }}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="expiry-date" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tanggal Habis Durasi
            </label>
            <input
              id="expiry-date"
              type="date"
              value={expiryDate}
              onChange={(e) => {
                setExpiryDate(e.target.value);
                setExpiryManual(true);
              }}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>
        </div>

        {/* Toggle Pantau Durasi / Garansi Saja */}
        <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
          <div>
            <div className="text-xs font-semibold text-slate-800">
              Catat untuk Pantau Durasi &amp; Alert Garansi Saja (Rp 0)
            </div>
            <div className="text-[11px] text-slate-500">
              Cocok untuk order lama yang lupa harga jual &amp; modalnya—tidak memengaruhi saldo kas atau omzet.
            </div>
          </div>
          <input
            type="checkbox"
            checked={monitorOnly}
            onChange={(e) => setMonitorOnly(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600 shrink-0"
          />
        </label>

        {!monitorOnly && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="omzet" className="block text-xs font-medium text-slate-700 mb-1.5">
                Harga Jual / Omzet (Rp)
              </label>
              <input
                id="omzet"
                type="number"
                min={0}
                value={omzet}
                onChange={(e) => setOmzet(e.target.value)}
                placeholder="35000 (atau 0)"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <div>
              <label htmlFor="hpp" className="block text-xs font-medium text-slate-700 mb-1.5">
                Modal / HPP (Rp)
              </label>
              <input
                id="hpp"
                type="number"
                min={0}
                value={hpp}
                onChange={(e) => setHpp(e.target.value)}
                placeholder="18000 (atau 0)"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <div>
              <label htmlFor="fee" className="block text-xs font-medium text-slate-700 mb-1.5">
                Biaya Admin / Fee (Rp)
              </label>
              <input
                id="fee"
                type="number"
                min={0}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                placeholder="0"
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label htmlFor="order-note" className="block text-xs font-medium text-slate-700 mb-1.5">
              Catatan Akun / Keterangan Garansi
            </label>
            <input
              id="order-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Email akun andien12@gmail.com · Profile 2"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <label className="flex items-center gap-2.5 h-10 px-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={proofDone}
              onChange={(e) => setProofDone(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            Bukti / Akun sudah dikirim ke pembeli
          </label>
        </div>

        {/* Live Profit Breakdown Strip */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div>
              <span className="text-slate-500 block">Laba Bersih</span>
              <span
                className={`font-mono tabular-nums text-sm font-semibold ${
                  netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {formatIDR(netProfit)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Hak Gaji ({salaryPercentage}%)</span>
              <span className="font-mono tabular-nums text-sm font-medium text-slate-900">
                {formatIDR(salaryShare)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Cadangan ({100 - salaryPercentage}%)</span>
              <span className="font-mono tabular-nums text-sm font-medium text-slate-700">
                {formatIDR(reserveShare)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || isSyncing}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {editingTx ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {submitting ? 'Menyimpan...' : editingTx ? 'Simpan Perubahan' : 'Checkout & Simpan Order'}
          </button>
        </div>

        {feedback && (
          <p className="text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
            {feedback}
          </p>
        )}
      </form>
    </section>
  );
};
