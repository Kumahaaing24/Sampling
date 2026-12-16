import React from 'react';
import { Search, X } from 'lucide-react';
import type { FilterState } from '../types/report';

interface FilterBarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  stafOptions: string[];
  centerOptions: string[];
  tanggalOptions: string[];
  totalCount: number;
  filteredCount: number;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  onChange,
  stafOptions,
  centerOptions,
  tanggalOptions,
  totalCount,
  filteredCount,
}) => {
  const hasActiveFilters =
    filters.search.trim() !== '' ||
    filters.namaStaf !== 'Semua' ||
    filters.noCenter !== 'Semua' ||
    filters.hariTanggal !== 'Semua' ||
    filters.status !== 'Semua';

  const resetFilters = () => {
    onChange({
      search: '',
      namaStaf: 'Semua',
      noCenter: 'Semua',
      hariTanggal: 'Semua',
      status: 'Semua',
    });
  };

  return (
    <section
      aria-label="Filter dan Pencarian Cepat"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {/* Search Input */}
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="search-nasabah" className="block text-xs font-medium text-slate-600 mb-1.5">
            Cari Nasabah / Center
          </label>
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              id="search-nasabah"
              type="text"
              value={filters.search}
              onChange={(e) => onChange({ ...filters, search: e.target.value })}
              placeholder="Nama atau No Center..."
              className="w-full min-h-[44px] pl-9 pr-8 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => onChange({ ...filters, search: '' })}
                aria-label="Hapus pencarian"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Nama Staf Dropdown */}
        <div>
          <label htmlFor="filter-staf" className="block text-xs font-medium text-slate-600 mb-1.5">
            Nama Staf
          </label>
          <select
            id="filter-staf"
            value={filters.namaStaf}
            onChange={(e) => onChange({ ...filters, namaStaf: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
          >
            <option value="Semua">Semua Staf ({stafOptions.length})</option>
            {stafOptions.map((staf) => (
              <option key={staf} value={staf}>
                {staf}
              </option>
            ))}
          </select>
        </div>

        {/* No Center Dropdown */}
        <div>
          <label htmlFor="filter-center" className="block text-xs font-medium text-slate-600 mb-1.5">
            No Center
          </label>
          <select
            id="filter-center"
            value={filters.noCenter}
            onChange={(e) => onChange({ ...filters, noCenter: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
          >
            <option value="Semua">Semua Center ({centerOptions.length})</option>
            {centerOptions.map((ctr) => (
              <option key={ctr} value={ctr}>
                Center {ctr}
              </option>
            ))}
          </select>
        </div>

        {/* Hari / Tanggal Dropdown */}
        <div>
          <label htmlFor="filter-tanggal" className="block text-xs font-medium text-slate-600 mb-1.5">
            Hari / Tanggal
          </label>
          <select
            id="filter-tanggal"
            value={filters.hariTanggal}
            onChange={(e) => onChange({ ...filters, hariTanggal: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
          >
            <option value="Semua">Semua Tanggal ({tanggalOptions.length})</option>
            {tanggalOptions.map((tgl) => (
              <option key={tgl} value={tgl}>
                {tgl}
              </option>
            ))}
          </select>
        </div>

        {/* Status Dropdown */}
        <div>
          <label htmlFor="filter-status" className="block text-xs font-medium text-slate-600 mb-1.5">
            Status
          </label>
          <select
            id="filter-status"
            value={filters.status}
            onChange={(e) =>
              onChange({
                ...filters,
                status: e.target.value as FilterState['status'],
              })
            }
            className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
          >
            <option value="Semua">Semua Status</option>
            <option value="Naik PAR">Naik PAR</option>
            <option value="OS Berkurang">OS Berkurang</option>
          </select>
        </div>
      </div>

      {/* Filter Result Counter + Quick Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
        <span>
          Menampilkan{' '}
          <strong className="font-mono tabular-nums text-slate-900">{filteredCount}</strong> dari{' '}
          <strong className="font-mono tabular-nums text-slate-900">{totalCount}</strong> temuan
        </span>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-md transition-colors whitespace-nowrap"
          >
            Reset Filter
          </button>
        )}
      </div>
    </section>
  );
};
