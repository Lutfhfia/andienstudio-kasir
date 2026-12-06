import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  RefreshCw,
  SlidersHorizontal,
  AlertCircle,
} from 'lucide-react';
import type { AppConfig, SaleTransaction, WithdrawalRecord } from '../types/kasir';
import {
  SUPABASE_SQL_SETUP,
  testSupabaseConnection,
  type SupabaseStatusResult,
} from '../services/supabaseService';
import { normalizeSupabaseUrl } from '../utils/format';

interface DatabaseSettingsViewProps {
  config: AppConfig;
  transactions: SaleTransaction[];
  withdrawals: WithdrawalRecord[];
  onSaveConfig: (next: AppConfig) => Promise<void>;
  onPullFromSupabase: () => Promise<void>;
  onPushAllToSupabase: () => Promise<void>;
}

export const DatabaseSettingsView: React.FC<DatabaseSettingsViewProps> = ({
  config,
  transactions,
  withdrawals,
  onSaveConfig,
  onPullFromSupabase,
  onPushAllToSupabase,
}) => {
  const [form, setForm] = useState<AppConfig>(config);
  const [testing, setTesting] = useState(false);
  const [syncingAction, setSyncingAction] = useState<'pull' | 'push' | 'save' | null>(null);
  const [status, setStatus] = useState<SupabaseStatusResult | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncingAction('save');
    setActionMessage(null);
    try {
      const normalized: AppConfig = {
        ...form,
        supabaseUrl: normalizeSupabaseUrl(form.supabaseUrl),
        supabaseKey: form.supabaseKey.trim(),
        initialCapital: Number(form.initialCapital) || 0,
        targetCapital: Number(form.targetCapital) || 0,
        autoLockSalary: Boolean(form.autoLockSalary),
        salaryPercentage: Math.min(100, Math.max(0, Number(form.salaryPercentage) || 85)),
      };
      setForm(normalized);
      await onSaveConfig(normalized);
      setActionMessage('Pengaturan toko & database disimpan.');
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSyncingAction(null);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const res = await testSupabaseConnection(form.supabaseUrl, form.supabaseKey);
      setStatus(res);
    } finally {
      setTesting(false);
    }
  };

  const handlePull = async () => {
    setSyncingAction('pull');
    setActionMessage(null);
    try {
      await onSaveConfig({
        ...form,
        supabaseUrl: normalizeSupabaseUrl(form.supabaseUrl),
        supabaseKey: form.supabaseKey.trim(),
      });
      await onPullFromSupabase();
      setActionMessage('Berhasil menarik data terbaru dari Supabase.');
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal menarik data dari Supabase.');
    } finally {
      setSyncingAction(null);
    }
  };

  const handlePush = async () => {
    setSyncingAction('push');
    setActionMessage(null);
    try {
      await onSaveConfig({
        ...form,
        supabaseUrl: normalizeSupabaseUrl(form.supabaseUrl),
        supabaseKey: form.supabaseKey.trim(),
      });
      await onPushAllToSupabase();
      setActionMessage(
        `Berhasil menyinkronkan ${transactions.length} transaksi & ${withdrawals.length} penarikan ke Supabase.`
      );
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Gagal mengirim data ke Supabase.');
    } finally {
      setSyncingAction(null);
    }
  };

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SQL_SETUP);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Store & Supabase Form */}
      <form onSubmit={handleSave} className="bg-white border border-slate-200/90 rounded-xl p-6 space-y-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="pb-4 border-b border-slate-100 flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Pengaturan Toko & Koneksi Supabase
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Atur modal awal, persentase gaji, dan hubungkan Form Order langsung ke database Supabase kamu.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="cfg-store" className="block text-xs font-medium text-slate-700 mb-1.5">
              Nama Toko / Akun
            </label>
            <input
              id="cfg-store"
              type="text"
              value={form.storeName}
              onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="cfg-capital" className="block text-xs font-medium text-slate-700 mb-1.5">
              Modal Awal Kas (Rp)
            </label>
            <input
              id="cfg-capital"
              type="number"
              min={0}
              value={form.initialCapital}
              onChange={(e) => setForm({ ...form, initialCapital: Number(e.target.value) || 0 })}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="cfg-target" className="block text-xs font-medium text-slate-700 mb-1.5">
              Target Modal (Rp)
            </label>
            <input
              id="cfg-target"
              type="number"
              min={0}
              value={form.targetCapital}
              onChange={(e) => setForm({ ...form, targetCapital: Number(e.target.value) || 0 })}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="cfg-salary" className="block text-xs font-medium text-slate-700 mb-1.5">
              Persentase Gaji (%)
            </label>
            <input
              id="cfg-salary"
              type="number"
              min={0}
              max={100}
              value={form.salaryPercentage}
              onChange={(e) => setForm({ ...form, salaryPercentage: Number(e.target.value) || 0 })}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={form.autoLockSalary}
            onChange={(e) => setForm({ ...form, autoLockSalary: e.target.checked })}
            className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          Kunci penarikan gaji otomatis sebelum target modal ({form.targetCapital.toLocaleString('id-ID')}) tercapai
        </label>

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div>
            <label htmlFor="cfg-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              Supabase Project URL (tanpa /rest/v1/)
            </label>
            <input
              id="cfg-url"
              type="url"
              value={form.supabaseUrl}
              onChange={(e) => setForm({ ...form, supabaseUrl: e.target.value })}
              placeholder="https://buvtkptmflfhokrdkdpc.supabase.co"
              className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="cfg-key" className="block text-xs font-medium text-slate-700 mb-1.5">
              Supabase Publishable / Anon Key
            </label>
            <input
              id="cfg-key"
              type="text"
              value={form.supabaseKey}
              onChange={(e) => setForm({ ...form, supabaseKey: e.target.value })}
              placeholder="sb_publishable_..."
              className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.autoSyncSupabase}
              onChange={(e) => setForm({ ...form, autoSyncSupabase: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            Otomatis simpan setiap order checkout & penarikan baru ke Supabase
          </label>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={syncingAction !== null}
            className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            Simpan Pengaturan
          </button>

          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
            {testing ? 'Menguji...' : 'Test Koneksi Supabase'}
          </button>

          <button
            type="button"
            onClick={handlePull}
            disabled={syncingAction !== null}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            {syncingAction === 'pull' ? 'Menarik...' : 'Tarik Data dari Supabase'}
          </button>

          <button
            type="button"
            onClick={handlePush}
            disabled={syncingAction !== null}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {syncingAction === 'push' ? 'Mengirim...' : 'Kirim Data Lokal ke Supabase'}
          </button>
        </div>

        {status && (
          <div
            className={`flex items-start gap-2.5 text-xs rounded-lg p-3 border ${
              status.tablesReady
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : status.connected
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-red-50 text-red-800 border-red-200'
            }`}
          >
            {status.tablesReady ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{status.message}</span>
          </div>
        )}

        {actionMessage && (
          <p className="text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
            {actionMessage}
          </p>
        )}
      </form>

      {/* SQL Setup Script */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Database className="w-4 h-4 text-slate-700" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Script SQL Kebijakan Akses (RLS) Supabase
              </h3>
              <p className="text-xs text-slate-500">
                Jika muncul error permission/RLS saat menyimpan ke tabel yang sudah ada, jalankan script ini di Supabase SQL Editor.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={copySql}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedSql ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                SQL Tersalin
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Salin Script SQL
              </>
            )}
          </button>
        </div>

        <pre className="mt-4 p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
          {SUPABASE_SQL_SETUP}
        </pre>
      </section>
    </div>
  );
};
