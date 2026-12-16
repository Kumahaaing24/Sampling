import React, { useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Trash2,
} from 'lucide-react';
import type { UploadedFileRecord } from '../types/report';

interface UploadedFileListProps {
  files: UploadedFileRecord[];
  onDeleteFile: (fileId: string) => void;
  onResetAll: () => void;
}

export const UploadedFileList: React.FC<UploadedFileListProps> = ({
  files,
  onDeleteFile,
  onResetAll,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);

  if (files.length === 0) return null;

  const pendapatanCount = files.filter((f) => f.kind === 'pendapatan').length;
  const detailCount = files.filter((f) => f.kind === 'detil_transaksi').length;
  const transferCount = files.filter((f) => f.kind === 'data_transfer').length;

  return (
    <section
      aria-label="Daftar File Masuk"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="inline-flex items-center gap-2 text-left text-sm font-semibold text-slate-900 hover:text-teal-700 transition-colors"
        >
          <span>
            Daftar File Terbaca ({pendapatanCount} Pendapatan · {detailCount} Detail · {transferCount} Transfer)
          </span>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        <button
          type="button"
          onClick={onResetAll}
          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.85} />
          Hapus Semua / Reset
        </button>
      </div>

      {isExpanded && (
        <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
          {files.map((file) => {
            const isPendapatan = file.kind === 'pendapatan';
            const isTransfer = file.kind === 'data_transfer';

            return (
              <li
                key={file.fileId}
                className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {isPendapatan ? (
                    <FileText
                      className="w-4 h-4 text-teal-600 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                  ) : isTransfer ? (
                    <ArrowRightLeft
                      className="w-4 h-4 text-teal-700 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <FileSpreadsheet
                      className="w-4 h-4 text-slate-500 shrink-0 mt-0.5"
                      strokeWidth={1.75}
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                      {file.fileName}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span
                        className={`font-semibold ${
                          isPendapatan
                            ? 'text-teal-700'
                            : isTransfer
                              ? 'text-teal-800'
                              : 'text-slate-700'
                        }`}
                      >
                        {isPendapatan
                          ? 'Review Pendapatan'
                          : isTransfer
                            ? 'Data Transfer'
                            : 'Detil Transaksi'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        Center {file.noCenter}
                      </span>
                      {file.namaStaf && file.namaStaf !== '-' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{file.namaStaf}</span>
                        </>
                      )}
                      {file.hariTanggal && file.hariTanggal !== '-' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{file.hariTanggal}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {file.totalRowsEvaluated} baris
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteFile(file.fileId)}
                  aria-label={`Hapus file ${file.fileName}`}
                  className="min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.85} />
                  Hapus
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
