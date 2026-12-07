import React from 'react';
import { Lock, ShieldAlert, Target, Unlock } from 'lucide-react';
import { formatIDR } from '../utils/format';

interface TargetModalBannerProps {
  workingCapital: number;
  targetCapital: number;
  initialCapital: number;
  cashBalance: number;
  warrantyRemaining: number;
  salaryPercentage: number;
  alertCount: number;
  autoLockSalary: boolean;
  onToggleAutoLock: (nextValue: boolean) => Promise<void>;
  onClickAlerts: () => void;
}

export const TargetModalBanner: React.FC<TargetModalBannerProps> = ({
  workingCapital,
  targetCapital,
  initialCapital,
  cashBalance,
  warrantyRemaining,
  salaryPercentage,
  alertCount,
  autoLockSalary,
  onToggleAutoLock,
  onClickAlerts,
}) => {
  const safeTarget = Math.max(1, targetCapital);
  const progressPct = Math.min(100, Math.max(0, (workingCapital / safeTarget) * 100));
  const remaining = Math.max(0, targetCapital - workingCapital);
  const targetReached = workingCapital >= targetCapital;
  const freeCashOutsideReserve = cashBalance - Math.max(0, warrantyRemaining);

  return (
    <section className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span
              className={`font-semibold ${
                targetReached ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {targetReached ? 'Target Modal Tercapai' : 'Fase Pemulihan Modal'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Target Aman:{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                {formatIDR(targetCapital)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onClickAlerts}
              className={`inline-flex items-center gap-1 font-medium hover:underline cursor-pointer ${
                alertCount > 0 ? 'text-red-700' : 'text-slate-600'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Alert Durasi: {alertCount}
            </button>
          </div>

          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 mt-1 flex items-center gap-2">
            <Target className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              Pantau Target Modal Kerja {formatIDR(targetCapital)} &amp; Saldo Riil
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Modal awal {formatIDR(initialCapital)} ditambah pengembalian HPP dari setiap penjualan.
          </p>
        </div>

        {/* Mode Kunci Gaji Toggle */}
        <button
          type="button"
          onClick={() => onToggleAutoLock(!autoLockSalary)}
          role="switch"
          aria-checked={autoLockSalary}
          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors shrink-0 cursor-pointer ${
            autoLockSalary
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {autoLockSalary ? (
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
            ) : (
              <Unlock className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <div>
              <div className="text-xs font-semibold">Mode Kunci Gaji</div>
              <div className="text-[11px] opacity-80">
                {autoLockSalary
                  ? 'Aktif (tahan gaji sebelum modal aman)'
                  : 'Nonaktif (langsung bebas tarik gaji)'}
              </div>
            </div>
          </div>

          <span
            className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${
              autoLockSalary ? 'bg-amber-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                autoLockSalary ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Progress Bar */}
      <div className="mt-4 pt-3.5 border-t border-slate-100">
        <div className="flex items-center justify-between gap-4 text-xs mb-1.5">
          <span className="text-slate-600">
            Modal Kerja Saat Ini:{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {formatIDR(workingCapital)}
            </strong>
          </span>
          <span className="font-mono tabular-nums font-semibold text-teal-800">
            {progressPct.toFixed(1)}% dari {formatIDR(targetCapital)}
          </span>
        </div>

        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              targetReached
                ? 'bg-emerald-600'
                : 'bg-gradient-to-r from-teal-700 to-emerald-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-slate-500">
          <span>
            {targetReached
              ? 'Target modal kerja aman sudah terpenuhi.'
              : `Kurang ${formatIDR(remaining)} lagi untuk mencapai target modal aman.`}
          </span>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-slate-600">
              Saldo Kas Riil:{' '}
              <strong className="font-mono tabular-nums text-teal-800">
                {formatIDR(cashBalance)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-600">
              Cadangan {100 - salaryPercentage}%:{' '}
              <strong className="font-mono tabular-nums text-amber-700">
                {formatIDR(warrantyRemaining)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-600">
              Kas Bebas:{' '}
              <strong
                className={`font-mono tabular-nums ${
                  freeCashOutsideReserve >= 0 ? 'text-slate-900' : 'text-red-700'
                }`}
              >
                {formatIDR(freeCashOutsideReserve)}
              </strong>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
