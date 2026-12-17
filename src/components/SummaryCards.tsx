import React from 'react';
import { AlertCircle, FileCheck2, TrendingDown, Wallet } from 'lucide-react';
import { formatRupiah } from '../utils/formatters';

interface SummaryCardsProps {
  pendapatanFileCount: number;
  detilFileCount: number;
  transferFileCount: number;
  parBaruCount: number;
  parBaruOsTotal: number;
  osBerkurangCount: number;
  osBerkurangOsTotal: number;
  turunParCount: number;
  turunParOsTotal: number;
  sukarelaCount: number;
  sukarelaTotal: number;
  onSelectSukarelaTab?: () => void;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({
  pendapatanFileCount,
  detilFileCount,
  transferFileCount,
  parBaruCount,
  parBaruOsTotal,
  osBerkurangCount,
  osBerkurangOsTotal,
  turunParCount,
  turunParOsTotal,
  sukarelaCount,
  sukarelaTotal,
  onSelectSukarelaTab,
}) => {
  const totalFiles = pendapatanFileCount + detilFileCount + transferFileCount;
  const totalPenurunanCount = osBerkurangCount + turunParCount;
  const totalPenurunanNominal = osBerkurangOsTotal + turunParOsTotal;

  return (
    <section
      aria-label="Ringkasan Analisis"
      className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-2.5"
    >
      {/* Card 1: Total File Diproses */}
      <div className="bg-[#0F5C5C] text-white rounded-xl p-2.5 sm:p-3 flex flex-col justify-between shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] sm:text-xs font-semibold text-teal-100 leading-tight">
            Total File Diproses
          </span>
          <div className="w-6 h-6 rounded-md bg-white/15 text-teal-50 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-3.5 h-3.5" strokeWidth={1.9} />
          </div>
        </div>

        <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1.5">
          <span className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none text-white">
            {totalFiles}
          </span>
          <span className="text-[11px] sm:text-xs font-medium text-teal-100">
            laporan
          </span>
        </div>

        <div className="mt-1.5 sm:mt-2 pt-1.5 border-t border-white/15 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] font-medium text-teal-50 tabular-nums">
          <span className="whitespace-nowrap">{pendapatanFileCount} Pendapatan</span>
          <span className="whitespace-nowrap">{detilFileCount} Detail</span>
          <span className="whitespace-nowrap">{transferFileCount} Transfer</span>
        </div>
      </div>

      {/* Card 2: Sampling Tabungan (Pengambilan Simpanan Sukarela) */}
      <button
        type="button"
        onClick={onSelectSukarelaTab}
        className="text-left bg-white border border-slate-200 hover:border-teal-400 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
      >
        <div className="flex items-center justify-between gap-1.5 w-full">
          <span className="text-[11px] sm:text-xs font-bold text-teal-800 leading-tight">
            Sampling Tabungan
          </span>
          <div
            className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
              sukarelaCount > 0 ? 'bg-red-50 text-red-600' : 'bg-teal-50 text-teal-700'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" strokeWidth={2} />
          </div>
        </div>

        <div className="mt-1 sm:mt-1.5 flex items-baseline justify-between gap-1.5 w-full">
          <span className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none text-slate-900">
            {sukarelaCount}
          </span>
          <span className="text-[11px] sm:text-xs font-medium text-slate-500">nasabah</span>
        </div>

        <div className="mt-1.5 sm:mt-2 pt-1.5 border-t border-slate-100 flex flex-col gap-0.5 w-full">
          <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight">
            Total Pengambilan
          </span>
          <span
            className={`text-sm sm:text-[15px] font-extrabold tabular-nums tracking-tight whitespace-nowrap ${
              sukarelaCount > 0 ? 'text-red-700' : 'text-teal-700'
            }`}
          >
            {formatRupiah(sukarelaTotal)}
          </span>
        </div>
      </button>

      {/* Card 3: Total Kasus Naik PAR (Priority Red Semantic Highlight) */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] sm:text-xs font-bold text-red-700 leading-tight">
            Total Kasus Naik PAR
          </span>
          <div className="w-6 h-6 rounded-md bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <AlertCircle className="w-3.5 h-3.5" strokeWidth={2} />
          </div>
        </div>

        <div className="mt-1 sm:mt-1.5 flex items-baseline justify-between gap-1.5">
          <span className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none text-slate-900">
            {parBaruCount}
          </span>
          <span className="text-[11px] sm:text-xs font-medium text-slate-500">nasabah</span>
        </div>

        <div className="mt-1.5 sm:mt-2 pt-1.5 border-t border-slate-100 flex flex-col gap-0.5">
          <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight">
            Akumulasi Balance
          </span>
          <span className="text-sm sm:text-[15px] font-extrabold tabular-nums tracking-tight text-red-700 whitespace-nowrap">
            {formatRupiah(parBaruOsTotal)}
          </span>
        </div>
      </div>

      {/* Card 4: Total Penurunan PAR (OS Berkurang + Turun PAR) */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-3 flex flex-col justify-between shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] sm:text-xs font-bold text-teal-700 leading-tight">
            Total Penurunan PAR
          </span>
          <div className="w-6 h-6 rounded-md bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <TrendingDown className="w-3.5 h-3.5" strokeWidth={2} />
          </div>
        </div>

        <div className="mt-1 sm:mt-1.5 flex flex-wrap items-baseline justify-between gap-1">
          <span className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight leading-none text-slate-900">
            {totalPenurunanCount}
          </span>
          {turunParCount > 0 ? (
            <span className="text-[10px] sm:text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap">
              {osBerkurangCount} OS · {turunParCount} Turun
            </span>
          ) : (
            <span className="text-[11px] sm:text-xs font-medium text-slate-500">nasabah</span>
          )}
        </div>

        <div className="mt-1.5 sm:mt-2 pt-1.5 border-t border-slate-100 flex flex-col gap-0.5">
          <span className="text-[10px] sm:text-[11px] font-medium text-slate-500 leading-tight">
            Akumulasi Nominal
          </span>
          <span className="text-sm sm:text-[15px] font-extrabold tabular-nums tracking-tight text-teal-700 whitespace-nowrap">
            {formatRupiah(totalPenurunanNominal)}
          </span>
        </div>
      </div>
    </section>
  );
};
