import React, { useState } from 'react';
import { Send, CheckCircle2, AlertCircle, Bot, X } from 'lucide-react';
import {
  isCapitalTopUp,
  isSubscriptionFinished,
  type ParsedChatResponse,
  type SaleTransaction,
  type WithdrawalRecord,
} from '../types/kasir';
import {
  addDaysToDate,
  formatIDR,
  getDaysRemaining,
  getNowTimeStr,
  getTodayDateStr,
} from '../utils/format';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  parsed?: ParsedChatResponse;
  saved?: boolean;
  error?: boolean;
}

interface ChatCashierPanelProps {
  transactions: SaleTransaction[];
  withdrawals: WithdrawalRecord[];
  initialCapital: number;
  salaryPercentage: number;
  onSaveSale: (tx: SaleTransaction) => Promise<void>;
  onSaveWithdrawal: (wd: WithdrawalRecord) => Promise<void>;
  onPrefillOrder?: (draft: Partial<SaleTransaction>) => void;
  onClose?: () => void;
}

const SAMPLE_PROMPTS = [
  'Jual Netflix 1P1U 30 hari ke Kak Rina 08123456789 harga 35rb modal 18rb bayar QRIS',
  'Tarik gaji 85% sebesar 250rb ke DANA',
  'Cek saldo kas dan akun yang mau habis durasinya',
];

export const ChatCashierPanel: React.FC<ChatCashierPanelProps> = ({
  transactions,
  withdrawals,
  initialCapital,
  salaryPercentage,
  onSaveSale,
  onSaveWithdrawal,
  onPrefillOrder,
  onClose,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ketik catatan penjualan, penarikan gaji/garansi, atau tanya saldo & alert durasi dalam bahasa sehari-hari.',
    },
  ]);

  const buildQueryAnswer = (topic: ParsedChatResponse['query']['topic']): string => {
    const totalOmzet = transactions.reduce((s, t) => s + t.omzet, 0);
    const totalHpp = transactions.reduce((s, t) => s + t.hpp, 0);
    const totalFee = transactions.reduce((s, t) => s + t.fee, 0);
    const netProfit = totalOmzet - totalHpp - totalFee;
    const totalSalaryEntitled = Math.round((Math.max(0, netProfit) * salaryPercentage) / 100);
    const salaryWithdrawn = withdrawals
      .filter((w) => w.wd_type.toLowerCase().includes('gaji') || w.wd_type.toLowerCase().includes('keuntungan'))
      .reduce((s, w) => s + w.amount, 0);
    const capitalAdded = withdrawals
      .filter((w) => isCapitalTopUp(w.wd_type))
      .reduce((s, w) => s + w.amount, 0);
    const totalWithdrawals = withdrawals
      .filter((w) => !isCapitalTopUp(w.wd_type))
      .reduce((s, w) => s + w.amount, 0);
    const cashBalance = initialCapital + capitalAdded + netProfit - totalWithdrawals;

    const expired = transactions.filter(
      (t) => !isSubscriptionFinished(t.note) && getDaysRemaining(t.expiry_date) < 0
    );
    const expiringSoon = transactions.filter((t) => {
      if (isSubscriptionFinished(t.note)) return false;
      const rem = getDaysRemaining(t.expiry_date);
      return rem >= 0 && rem <= 3;
    });

    if (topic === 'alerts') {
      if (expired.length === 0 && expiringSoon.length === 0) {
        return `Semua ${transactions.length} langganan aktif masih aman (> 3 hari tersisa).`;
      }
      const lines: string[] = [];
      if (expired.length > 0) {
        lines.push(`Kadaluarsa (${expired.length}): ${expired.slice(0, 3).map((e) => `${e.product} - ${e.buyer_contact}`).join(', ')}`);
      }
      if (expiringSoon.length > 0) {
        lines.push(`H-3 Segera Habis (${expiringSoon.length}): ${expiringSoon.slice(0, 3).map((e) => `${e.product} (${getDaysRemaining(e.expiry_date)}h lagi)`).join(', ')}`);
      }
      return lines.join(' · ');
    }

    if (topic === 'withdrawals') {
      return `Total penarikan tercatat: ${formatIDR(totalWithdrawals)} (${withdrawals.length} catatan). Sisa hak gaji ${salaryPercentage}% yang belum diambil: ${formatIDR(Math.max(0, totalSalaryEntitled - salaryWithdrawn))}.`;
    }

    return `Saldo kas saat ini ${formatIDR(cashBalance)} · Total Omzet ${formatIDR(totalOmzet)} · Laba Bersih ${formatIDR(netProfit)} · Sisa Gaji ${salaryPercentage}%: ${formatIDR(Math.max(0, totalSalaryEntitled - salaryWithdrawn))} · Alert Durasi: ${expired.length} lewat, ${expiringSoon.length} H-3.`;
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!promptText) setInput('');
    setLoading(true);

    try {
      const callApi = () =>
        fetch('/api/parse-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            currentDate: getTodayDateStr(),
            currentTime: getNowTimeStr(),
          }),
        });

      let res = await callApi();
      if (res.status === 404 || res.status === 502 || res.status === 503) {
        await new Promise((r) => setTimeout(r, 1200));
        res = await callApi();
      }

      const rawText = await res.text();
      let data: unknown;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 404
            ? 'Endpoint /api/parse-chat belum aktif (404). Jika deploy di Vercel, pastikan folder api/parse-chat.ts ikut ter-deploy dan GEMINI_API_KEY sudah diisi di Environment Variables Vercel.'
            : `Server asisten sedang sibuk (HTTP ${res.status}). Silakan coba kirim ulang.`
        );
      }

      if (!res.ok) {
        const errObj = data as { error?: string };
        throw new Error(errObj?.error || 'Gagal memproses pesan kasir.');
      }

      const parsed = data as ParsedChatResponse;
      let replyText = parsed.replyMessage;

      if (parsed.intent === 'query') {
        replyText = buildQueryAnswer(parsed.query.topic);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: replyText,
          parsed,
          saved: false,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi asisten kasir.',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmSave = async (msgId: string, parsed: ParsedChatResponse) => {
    if (parsed.intent === 'sale') {
      const s = parsed.sale;
      const txDate = s.tx_date || getTodayDateStr();
      const dur = s.duration_days > 0 ? s.duration_days : 30;
      const newTx: SaleTransaction = {
        id: crypto.randomUUID(),
        buyer_contact: s.buyer_contact || 'Pelanggan Umum',
        product: s.product || 'Produk Digital',
        category: s.category || 'Akun Digital',
        tx_date: txDate,
        tx_time: s.tx_time || getNowTimeStr(),
        duration_days: dur,
        expiry_date: s.expiry_date || addDaysToDate(txDate, dur),
        omzet: Number(s.omzet) || 0,
        hpp: Number(s.hpp) || 0,
        fee: Number(s.fee) || 0,
        channel: s.channel || 'QRIS',
        note: s.note || '',
        created_at: new Date().toISOString(),
      };
      await onSaveSale(newTx);
    } else if (parsed.intent === 'withdrawal') {
      const w = parsed.withdrawal;
      const newWd: WithdrawalRecord = {
        id: crypto.randomUUID(),
        wd_type: w.wd_type || 'Ambil Keuntungan (Gaji 85%)',
        wd_date: w.wd_date || getTodayDateStr(),
        wd_time: w.wd_time || getNowTimeStr(),
        amount: Number(w.amount) || 0,
        channel: w.channel || 'QRIS',
        note: w.note || '',
        created_at: new Date().toISOString(),
      };
      await onSaveWithdrawal(newWd);
    }

    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, saved: true } : m))
    );
  };

  return (
    <section className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 flex flex-col h-full max-h-[75vh] shadow-2xl">
      <div className="pb-3 border-b border-slate-100 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-950 text-teal-300 flex items-center justify-center shrink-0 mt-0.5">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Asisten Kasir Pintar
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ekstraksi chat order, penarikan, atau cek saldo real-time.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup asisten chat"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto py-3 space-y-3 min-h-[220px] max-h-[380px]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-slate-900 text-white'
                  : m.error
                  ? 'bg-red-50 text-red-800 border border-red-200'
                  : 'bg-slate-50 text-slate-800 border border-slate-200'
              }`}
            >
              {m.error && (
                <span className="inline-flex items-center gap-1.5 font-medium mr-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                </span>
              )}
              <span>{m.text}</span>

              {/* Parsed Action Preview */}
              {m.parsed &&
                (m.parsed.intent === 'sale' ||
                  m.parsed.intent === 'withdrawal' ||
                  (m.parsed.intent === 'clarification' &&
                    Boolean(m.parsed.sale?.product || m.parsed.sale?.buyer_contact))) && (
                  <div className="mt-3 pt-3 border-t border-slate-200 space-y-2 text-xs">
                    {m.parsed.intent === 'withdrawal' ? (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-700">
                        <span>Jenis: <strong className="text-slate-900">{m.parsed.withdrawal.wd_type}</strong></span>
                        <span>
                          Nominal:{' '}
                          <strong
                            className={`font-mono tabular-nums ${
                              isCapitalTopUp(m.parsed.withdrawal.wd_type)
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            {isCapitalTopUp(m.parsed.withdrawal.wd_type) ? '+' : ''}
                            {formatIDR(m.parsed.withdrawal.amount)}
                          </strong>
                        </span>
                        <span>Channel: <strong>{m.parsed.withdrawal.channel}</strong></span>
                        <span>Tanggal: <strong className="font-mono tabular-nums">{m.parsed.withdrawal.wd_date}</strong></span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-slate-700">
                        <span>Produk: <strong className="text-slate-900">{m.parsed.sale.product || '-'}</strong></span>
                        <span>Pembeli: <strong className="text-slate-900">{m.parsed.sale.buyer_contact || '-'}</strong></span>
                        <span>Omzet: <strong className="font-mono tabular-nums text-emerald-700">{formatIDR(m.parsed.sale.omzet)}</strong></span>
                        <span>HPP: <strong className="font-mono tabular-nums">{formatIDR(m.parsed.sale.hpp)}</strong></span>
                        <span>Durasi: <strong className="font-mono tabular-nums">{m.parsed.sale.duration_days} hari</strong></span>
                        <span>Channel: <strong>{m.parsed.sale.channel}</strong></span>
                      </div>
                    )}

                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      {m.parsed.intent !== 'clarification' && (
                        m.saved ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Tersimpan ke buku kas
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleConfirmSave(m.id, m.parsed!)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors cursor-pointer"
                          >
                            Simpan ke Buku Kas
                          </button>
                        )
                      )}

                      {onPrefillOrder && m.parsed.intent !== 'withdrawal' && !m.saved && (
                        <button
                          type="button"
                          onClick={() =>
                            onPrefillOrder({
                              buyer_contact: m.parsed!.sale.buyer_contact,
                              product: m.parsed!.sale.product,
                              category: m.parsed!.sale.category,
                              tx_date: m.parsed!.sale.tx_date || getTodayDateStr(),
                              duration_days: m.parsed!.sale.duration_days || 30,
                              omzet: m.parsed!.sale.omzet || 0,
                              hpp: m.parsed!.sale.hpp || 0,
                              fee: m.parsed!.sale.fee || 0,
                              channel: m.parsed!.sale.channel || 'QRIS',
                              note: m.parsed!.sale.note || '',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          Isi ke Form Order
                        </button>
                      )}
                    </div>
                  </div>
                )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-start">
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-500">
              Memproses catatan kasir...
            </div>
          </div>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="pt-3 border-t border-slate-100">
        <div className="flex flex-wrap gap-1.5 mb-3">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => handleSend(sample)}
              disabled={loading}
              className="text-left text-[11px] text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md px-2.5 py-1 transition-colors truncate max-w-full cursor-pointer"
            >
              {sample}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ketik order / penarikan / tanya saldo..."
            className="flex-1 h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Kirim pesan"
            className="inline-flex items-center justify-center h-10 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
