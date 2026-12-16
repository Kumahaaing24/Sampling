import React from 'react';
import { AlertCircle, FileCheck2, TrendingDown } from 'lucide-react';
import { formatRupiah } from '../utils/formatters';

interface SummaryCardsProps {
  pendapatanFileCount: number;
  detilFileCount: number;
  transferFileCount: number;
  parBaruCount: number;
  parBaruOsTotal: number;
  osBerkurangCount: number;
  osBerkurangOsTotal: number;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({
  pendapatanFileCount,
  detilFileCount,
  transferFileCount,
  parBaruCount,
  parBaruOsTotal,
  osBerkurangCount,
  osBerkurangOsTotal,
}) => {
  const totalFiles = pendapatanFileCount + detilFileCount + transferFileCount;

  return (
    <section aria-label="Ringkasan Analisis" className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* Card 1: Total File Diproses */}
      <div className="bg-teal-700 text-white rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-teal-100">Total File Diproses</span>
          <FileCheck2 className="w-5 h-5 text-teal-200 shrink-0" strokeWidth={1.75} />
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          <span className="text-3xl font-bold font-mono tabular-nums tracking-tight text-white">
            {totalFiles}
          </span>
          <span className="text-xs font-medium text-teal-100">
            laporan valid
          </span>
        </div>

        <p className="mt-2 text-xs text-teal-100 font-mono tabular-nums">
          {pendapatanFileCount} Pendapatan · {detilFileCount} Detail · {transferFileCount} Transfer
        </p>
      </div>

      {/* Card 2: Total Kasus Naik PAR (Priority Red Semantic Highlight) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-red-700">Total Kasus Naik PAR</span>
          <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <AlertCircle className="w-4 h-4" strokeWidth={2} />
          </div>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {parBaruCount}
          </span>
          <span className="text-xs text-slate-500">nasabah</span>
        </div>

        <div className="mt-2 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">Akumulasi Balance</span>
          <span className="text-sm font-semibold font-mono tabular-nums text-red-700">
            {formatRupiah(parBaruOsTotal)}
          </span>
        </div>
      </div>

      {/* Card 3: Total Kasus OS Berkurang (Teal Semantic Highlight) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-teal-700">Total Kasus OS Berkurang</span>
          <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <TrendingDown className="w-4 h-4" strokeWidth={2} />
          </div>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
            {osBerkurangCount}
          </span>
          <span className="text-xs text-slate-500">nasabah</span>
        </div>

        <div className="mt-2 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">Akumulasi Dept</span>
          <span className="text-sm font-semibold font-mono tabular-nums text-teal-700">
            {formatRupiah(osBerkurangOsTotal)}
          </span>
        </div>
      </div>
    </section>
  );
};
