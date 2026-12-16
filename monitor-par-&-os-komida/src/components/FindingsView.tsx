import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  TrendingDown,
} from 'lucide-react';
import type { FindingItem, SortDirection, SortField } from '../types/report';
import { formatRupiah } from '../utils/formatters';

interface FindingsViewProps {
  items: FindingItem[];
  totalFindingsCount: number;
  sortField: SortField;
  sortDirection: SortDirection;
  onSortChange: (field: SortField) => void;
  onUpdateKeterangan: (id: string, value: string) => void;
  checkedTransfers: Record<string, boolean>;
  onToggleTransfer: (id: string) => void;
}

const PAGE_SIZE = 50;

export const FindingsView: React.FC<FindingsViewProps> = ({
  items,
  totalFindingsCount,
  sortField,
  sortDirection,
  onSortChange,
  onUpdateKeterangan,
  checkedTransfers,
  onToggleTransfer,
}) => {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return items.slice(start, start + PAGE_SIZE);
  }, [items, safePage]);

  React.useEffect(() => {
    setPage(1);
  }, [items.length, sortField, sortDirection]);

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-teal-700" strokeWidth={2} />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-teal-700" strokeWidth={2} />
    );
  };

  if (totalFindingsCount === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto mb-3">
          <CheckCircle2 className="w-5 h-5" strokeWidth={1.75} />
        </div>
        <h3 className="text-base font-semibold text-slate-900">
          Tidak Ada Kasus Naik PAR atau OS Berkurang
        </h3>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Tidak ditemukan nasabah yang memenuhi kriteria Naik PAR maupun OS Berkurang pada laporan yang diproses.
        </p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <h3 className="text-base font-semibold text-slate-900">
          Tidak Ada Data yang Cocok dengan Filter
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          Ubah kata kunci pencarian atau pilih opsi filter lain untuk menampilkan temuan.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Daftar Hasil Deteksi" className="space-y-4">
      {/* Desktop High-Density Data Table */}
      <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSortChange('namaNasabah')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900"
                  >
                    Nama Nasabah
                    {renderSortIcon('namaNasabah')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSortChange('noCenter')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900"
                  >
                    No Center
                    {renderSortIcon('noCenter')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSortChange('hariTanggal')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900"
                  >
                    Hari / Tanggal
                    {renderSortIcon('hariTanggal')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSortChange('namaStaf')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900"
                  >
                    Nama Staf
                    {renderSortIcon('namaStaf')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSortChange('status')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900"
                  >
                    Status
                    {renderSortIcon('status')}
                  </button>
                </th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onSortChange('jumlahOs')}
                    className="inline-flex items-center justify-end gap-1.5 hover:text-slate-900 ml-auto"
                  >
                    Jumlah OS
                    {renderSortIcon('jumlahOs')}
                  </button>
                </th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Transfer</th>
                <th className="py-3 px-4 whitespace-nowrap min-w-[220px]">
                  Keterangan Manual
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedItems.map((item) => {
                const isNaikPar = item.status === 'Naik PAR';
                const isTransferChecked = Boolean(checkedTransfers[item.id]);
                return (
                  <tr
                    key={item.id}
                    className={`transition-colors ${
                      isTransferChecked
                        ? 'bg-teal-50/40 hover:bg-teal-50/70'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 px-4 align-middle">
                      <div className="font-medium text-slate-900">{item.namaNasabah}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {item.noId ? `ID ${item.noId} · ` : ''}
                        {item.jenis ? `${item.jenis} · ` : ''}
                        MG {item.mgKe} / {item.mgReal}
                        {item.kelompok && item.kelompok !== '-' ? ` · ${item.kelompok}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap">
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {item.noCenter}
                      </span>
                    </td>
                    <td className="py-3 px-3 align-middle text-slate-700 whitespace-nowrap">
                      {item.hariTanggal}
                    </td>
                    <td className="py-3 px-3 align-middle text-slate-800 whitespace-nowrap">
                      {item.namaStaf}
                    </td>
                    <td className="py-3 px-3 align-middle whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                          isNaikPar
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-teal-50 text-teal-700 border-teal-200'
                        }`}
                      >
                        {isNaikPar ? (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        )}
                        {item.status}
                      </span>
                      {item.verifikasiDetail && (
                        <div
                          className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${
                            item.verifikasiDetail === 'Terverifikasi Detail'
                              ? 'text-teal-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {item.verifikasiDetail === 'Terverifikasi Detail' ? (
                            <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                          ) : (
                            <Clock className="w-3 h-3 shrink-0" strokeWidth={2} />
                          )}
                          <span>{item.verifikasiDetail}</span>
                        </div>
                      )}
                      {isTransferChecked && (
                        <div className="mt-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                            <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                            Terverifikasi Transfer
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          isNaikPar && !isTransferChecked ? 'text-red-700' : 'text-teal-700'
                        }`}
                      >
                        {formatRupiah(item.jumlahOs)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 align-middle text-center whitespace-nowrap">
                      <label className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] cursor-pointer rounded-lg hover:bg-teal-50/70 transition-colors">
                        <input
                          type="checkbox"
                          checked={isTransferChecked}
                          onChange={() => onToggleTransfer(item.id)}
                          aria-label={`Tandai Transfer untuk ${item.namaNasabah}`}
                          className="w-4 h-4 rounded border-slate-300 text-teal-600 accent-teal-600 focus:ring-2 focus:ring-teal-600/20 cursor-pointer"
                        />
                      </label>
                    </td>
                    <td className="py-2.5 px-4 align-middle">
                      <input
                        type="text"
                        value={item.keterangan}
                        onChange={(e) => onUpdateKeterangan(item.id, e.target.value)}
                        placeholder="Catatan tindak lanjut..."
                        aria-label={`Keterangan manual untuk ${item.namaNasabah}`}
                        className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Touch-Friendly Card List */}
      <div className="md:hidden space-y-3">
        {paginatedItems.map((item) => {
          const isNaikPar = item.status === 'Naik PAR';
          const isTransferChecked = Boolean(checkedTransfers[item.id]);
          return (
            <article
              key={item.id}
              className={`border rounded-xl p-4 space-y-3 transition-colors ${
                isTransferChecked
                  ? 'bg-teal-50/40 border-teal-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 break-words">
                    {item.namaNasabah}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    {item.noId && (
                      <>
                        <span className="font-mono tabular-nums">{item.noId}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span className="font-mono tabular-nums font-medium text-slate-700">
                      Center {item.noCenter}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.namaStaf}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      MG {item.mgKe}/{item.mgReal}
                    </span>
                    {item.jenis && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-medium text-slate-700">{item.jenis}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border whitespace-nowrap ${
                      isNaikPar
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-teal-50 text-teal-700 border-teal-200'
                    }`}
                  >
                    {isNaikPar ? (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                    )}
                    {item.status}
                  </span>
                  {item.verifikasiDetail && (
                    <span
                      className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${
                        item.verifikasiDetail === 'Terverifikasi Detail'
                          ? 'text-teal-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {item.verifikasiDetail === 'Terverifikasi Detail' ? (
                        <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                      ) : (
                        <Clock className="w-3 h-3 shrink-0" strokeWidth={2} />
                      )}
                      {item.verifikasiDetail}
                    </span>
                  )}
                  {isTransferChecked && (
                    <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200">
                      <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                      Terverifikasi Transfer
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
                <span className="text-xs text-slate-500 truncate">{item.hariTanggal}</span>
                <span
                  className={`text-sm font-bold font-mono tabular-nums shrink-0 ${
                    isNaikPar && !isTransferChecked ? 'text-red-700' : 'text-teal-700'
                  }`}
                >
                  {formatRupiah(item.jumlahOs)}
                </span>
              </div>

              <label className="flex items-center justify-between gap-3 min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/80 hover:bg-teal-50/50 cursor-pointer transition-colors">
                <span className="text-xs font-semibold text-slate-700">
                  Verifikasi Transfer
                </span>
                <input
                  type="checkbox"
                  checked={isTransferChecked}
                  onChange={() => onToggleTransfer(item.id)}
                  className="w-4 h-4 rounded border-slate-300 text-teal-600 accent-teal-600 cursor-pointer"
                />
              </label>

              <div>
                <label
                  htmlFor={`ket-${item.id}`}
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Keterangan Manual
                </label>
                <input
                  id={`ket-${item.id}`}
                  type="text"
                  value={item.keterangan}
                  onChange={(e) => onUpdateKeterangan(item.id, e.target.value)}
                  placeholder="Tulis catatan tindak lanjut..."
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 transition-colors"
                />
              </div>
            </article>
          );
        })}
      </div>

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Halaman {safePage} dari {totalPages} ({items.length} baris)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[40px] px-3 py-1.5 border border-slate-200 rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[40px] px-3 py-1.5 border border-slate-200 rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
            >
              Berikutnya
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
