import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Info,
  Upload,
} from 'lucide-react';
import type { BatchProgress, FileParseError, ReportKind } from '../types/report';

interface UploadZoneProps {
  onPendapatanFilesSelected: (files: File[]) => void;
  onDetailFilesSelected: (files: File[]) => void;
  onTransferFilesSelected: (files: File[]) => void;
  pendapatanFileCount: number;
  detailFileCount: number;
  transferFileCount: number;
  activeUploadKind: ReportKind | null;
  progress: BatchProgress;
  errors: FileParseError[];
  ignoredIrrelevantFiles: string[];
  ignoredNonPdfCount: number;
  compact?: boolean;
}

async function readEntryFiles(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    return new Promise((resolve) => {
      fileEntry.file(
        (file) => resolve([file]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const collected: File[] = [];

    const readBatch = (): Promise<FileSystemEntry[]> =>
      new Promise((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });

    let batch = await readBatch();
    while (batch.length > 0) {
      for (const child of batch) {
        const childFiles = await readEntryFiles(child);
        collected.push(...childFiles);
      }
      batch = await readBatch();
    }
    return collected;
  }
  return [];
}

async function extractDroppedFiles(dataTransfer: DataTransfer): Promise<File[]> {
  const items = dataTransfer.items;
  if (items && items.length > 0 && typeof items[0].webkitGetAsEntry === 'function') {
    const entries: FileSystemEntry[] = [];
    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
    if (entries.length > 0) {
      const nestedFiles = (await Promise.all(entries.map(readEntryFiles))).flat();
      if (nestedFiles.length > 0) {
        return nestedFiles;
      }
    }
  }
  return dataTransfer.files ? Array.from(dataTransfer.files) : [];
}

export const UploadZone: React.FC<UploadZoneProps> = ({
  onPendapatanFilesSelected,
  onDetailFilesSelected,
  onTransferFilesSelected,
  pendapatanFileCount,
  detailFileCount,
  transferFileCount,
  activeUploadKind,
  progress,
  errors,
  ignoredIrrelevantFiles,
  ignoredNonPdfCount,
  compact = false,
}) => {
  const pendapatanFileRef = useRef<HTMLInputElement>(null);
  const pendapatanFolderRef = useRef<HTMLInputElement>(null);
  const detailFileRef = useRef<HTMLInputElement>(null);
  const detailFolderRef = useRef<HTMLInputElement>(null);
  const transferFileRef = useRef<HTMLInputElement>(null);
  const transferFolderRef = useRef<HTMLInputElement>(null);

  const [draggingKind, setDraggingKind] = useState<ReportKind | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);

  useEffect(() => {
    for (const ref of [pendapatanFolderRef, detailFolderRef, transferFolderRef]) {
      if (ref.current) {
        ref.current.setAttribute('webkitdirectory', '');
        ref.current.setAttribute('directory', '');
      }
    }
  }, []);

  const handleFileList = (fileList: FileList | null, kind: ReportKind) => {
    if (!fileList || fileList.length === 0 || progress.isProcessing) return;
    const filesArray = Array.from(fileList);
    if (kind === 'pendapatan') {
      onPendapatanFilesSelected(filesArray);
      if (pendapatanFileRef.current) pendapatanFileRef.current.value = '';
      if (pendapatanFolderRef.current) pendapatanFolderRef.current.value = '';
    } else if (kind === 'detil_transaksi') {
      onDetailFilesSelected(filesArray);
      if (detailFileRef.current) detailFileRef.current.value = '';
      if (detailFolderRef.current) detailFolderRef.current.value = '';
    } else {
      onTransferFilesSelected(filesArray);
      if (transferFileRef.current) transferFileRef.current.value = '';
      if (transferFolderRef.current) transferFolderRef.current.value = '';
    }
  };

  const handleDragOver = (e: React.DragEvent, kind: ReportKind) => {
    e.preventDefault();
    if (!progress.isProcessing) {
      setDraggingKind(kind);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingKind(null);
  };

  const handleDrop = async (e: React.DragEvent, kind: ReportKind) => {
    e.preventDefault();
    setDraggingKind(null);
    if (progress.isProcessing) return;

    const files = await extractDroppedFiles(e.dataTransfer);
    if (files.length === 0) return;

    if (kind === 'pendapatan') {
      onPendapatanFilesSelected(files);
    } else if (kind === 'detil_transaksi') {
      onDetailFilesSelected(files);
    } else {
      onTransferFilesSelected(files);
    }
  };

  const percentage =
    progress.total > 0 ? Math.round((progress.processed / progress.total) * 100) : 0;

  const processingLabel =
    activeUploadKind === 'detil_transaksi'
      ? 'Memproses Folder Detail'
      : activeUploadKind === 'data_transfer'
        ? 'Memproses Data Transfer'
        : 'Memproses Folder Pendapatan';

  return (
    <section
      aria-label="Unggah Folder Pendapatan, Folder Detail, dan Data Transfer"
      className="space-y-3"
    >
      {/* Hidden inputs for Folder Pendapatan */}
      <input
        ref={pendapatanFileRef}
        type="file"
        accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed"
        multiple
        className="sr-only"
        onChange={(e) => handleFileList(e.target.files, 'pendapatan')}
        aria-label="Pilih file PDF atau ZIP laporan Pendapatan"
      />
      <input
        ref={pendapatanFolderRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => handleFileList(e.target.files, 'pendapatan')}
        aria-label="Pilih Folder Pendapatan"
      />

      {/* Hidden inputs for Folder Detail */}
      <input
        ref={detailFileRef}
        type="file"
        accept=".pdf,.zip,application/pdf,application/zip,application/x-zip-compressed"
        multiple
        className="sr-only"
        onChange={(e) => handleFileList(e.target.files, 'detil_transaksi')}
        aria-label="Pilih file PDF atau ZIP laporan Detail"
      />
      <input
        ref={detailFolderRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => handleFileList(e.target.files, 'detil_transaksi')}
        aria-label="Pilih Folder Detail"
      />

      {/* Hidden inputs for Data Transfer */}
      <input
        ref={transferFileRef}
        type="file"
        accept=".xlsx,.xls,.csv,.pdf,.zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/pdf,application/zip,application/x-zip-compressed"
        multiple
        className="sr-only"
        onChange={(e) => handleFileList(e.target.files, 'data_transfer')}
        aria-label="Pilih file Excel, CSV, PDF, atau ZIP Data Transfer"
      />
      <input
        ref={transferFolderRef}
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => handleFileList(e.target.files, 'data_transfer')}
        aria-label="Pilih Folder Data Transfer"
      />

      {progress.isProcessing ? (
        <div className="bg-white border border-teal-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                {processingLabel}: {progress.processed} / {progress.total} file...
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate max-w-xl">
                Gelombang {progress.currentBatch} dari {progress.totalBatches}
                {progress.currentFileName ? ` · ${progress.currentFileName}` : ''}
              </p>
            </div>
            <span className="text-lg font-bold font-mono tabular-nums text-teal-700 shrink-0">
              {percentage}%
            </span>
          </div>

          <div
            className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden"
            role="progressbar"
            aria-valuenow={percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full bg-teal-600 transition-transform duration-150 ease-out origin-left"
              style={{ transform: `scaleX(${Math.max(0.02, percentage / 100)})` }}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Folder Pendapatan */}
          <div
            onDragOver={(e) => handleDragOver(e, 'pendapatan')}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, 'pendapatan')}
            className={`rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
              draggingKind === 'pendapatan'
                ? 'border-teal-600 bg-teal-50/70'
                : pendapatanFileCount > 0
                  ? 'border-teal-300 bg-white hover:border-teal-500'
                  : 'border-dashed border-slate-300 bg-white hover:border-teal-500'
            } ${compact ? 'p-4 sm:p-5' : 'p-5'}`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" strokeWidth={1.85} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                    1. Folder Pendapatan
                  </h2>
                  {pendapatanFileCount > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 font-mono tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" strokeWidth={2} />
                      {pendapatanFileCount} file
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-400">Belum diunggah</span>
                  )}
                </div>

                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Laporan <span className="font-medium text-slate-700">REVIEW PENDAPATAN CENTER</span>{' '}
                  (<span className="font-mono">pendapatan_...pdf</span>).
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={() => pendapatanFolderRef.current?.click()}
                className="flex-1 min-h-[44px] px-3.5 py-2 bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <FolderOpen className="w-4 h-4" strokeWidth={2} />
                {pendapatanFileCount > 0 ? 'Ganti Folder' : 'Pilih Folder'}
              </button>
              <button
                type="button"
                onClick={() => pendapatanFileRef.current?.click()}
                className="min-h-[44px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <Upload className="w-4 h-4 text-teal-700" strokeWidth={1.85} />
                PDF / ZIP
              </button>
            </div>
          </div>

          {/* Card 2: Folder Detail */}
          <div
            onDragOver={(e) => handleDragOver(e, 'detil_transaksi')}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, 'detil_transaksi')}
            className={`rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
              draggingKind === 'detil_transaksi'
                ? 'border-teal-600 bg-teal-50/70'
                : detailFileCount > 0
                  ? 'border-teal-300 bg-white hover:border-teal-500'
                  : 'border-dashed border-slate-300 bg-white hover:border-teal-500'
            } ${compact ? 'p-4 sm:p-5' : 'p-5'}`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" strokeWidth={1.85} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                    2. Folder Detail
                  </h2>
                  {detailFileCount > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 font-mono tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" strokeWidth={2} />
                      {detailFileCount} file
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-400">Opsional</span>
                  )}
                </div>

                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Laporan <span className="font-medium text-slate-700">DETIL TRANSAKSI CENTER</span>{' '}
                  (<span className="font-mono">detil_...pdf</span>).
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={() => detailFolderRef.current?.click()}
                className="flex-1 min-h-[44px] px-3.5 py-2 bg-slate-800 hover:bg-slate-900 active:scale-[0.99] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <FolderOpen className="w-4 h-4" strokeWidth={2} />
                {detailFileCount > 0 ? 'Ganti Folder' : 'Pilih Folder'}
              </button>
              <button
                type="button"
                onClick={() => detailFileRef.current?.click()}
                className="min-h-[44px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <Upload className="w-4 h-4 text-slate-600" strokeWidth={1.85} />
                PDF / ZIP
              </button>
            </div>
          </div>

          {/* Card 3: Data Transfer */}
          <div
            onDragOver={(e) => handleDragOver(e, 'data_transfer')}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, 'data_transfer')}
            className={`rounded-xl border transition-colors flex flex-col justify-between gap-4 ${
              draggingKind === 'data_transfer'
                ? 'border-teal-600 bg-teal-50/70'
                : transferFileCount > 0
                  ? 'border-teal-300 bg-white hover:border-teal-500'
                  : 'border-dashed border-slate-300 bg-white hover:border-teal-500'
            } ${compact ? 'p-4 sm:p-5' : 'p-5'}`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <ArrowRightLeft className="w-5 h-5" strokeWidth={1.85} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                    3. Data Transfer
                  </h2>
                  {transferFileCount > 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 font-mono tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" strokeWidth={2} />
                      {transferFileCount} file
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-400">Opsional</span>
                  )}
                </div>

                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  File <span className="font-medium text-slate-700">.xlsx, .xls, .csv, .pdf,</span>{' '}
                  atau <span className="font-medium text-slate-700">.zip</span> penyaring anggota transfer.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={() => transferFileRef.current?.click()}
                className="flex-1 min-h-[44px] px-3.5 py-2 bg-teal-700 hover:bg-teal-800 active:scale-[0.99] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <Upload className="w-4 h-4" strokeWidth={2} />
                {transferFileCount > 0 ? 'Ganti File Transfer' : 'Pilih Excel / CSV'}
              </button>
              <button
                type="button"
                onClick={() => transferFolderRef.current?.click()}
                className="min-h-[44px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
              >
                <FolderOpen className="w-4 h-4 text-teal-700" strokeWidth={1.85} />
                Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {ignoredIrrelevantFiles.length > 0 && (
        <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-700 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" strokeWidth={1.8} />
              <p className="font-medium">
                {ignoredIrrelevantFiles.length} file diabaikan karena tidak sesuai jenis slot unggahan (seperti file penarikan, transaksi lain, atau laporan berbeda).
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowIgnored((prev) => !prev)}
              className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              {showIgnored ? 'Tutup' : 'Lihat File'}
              {showIgnored ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showIgnored && (
            <ul className="border-t border-slate-200 pt-2 space-y-1 max-h-36 overflow-y-auto text-slate-600">
              {ignoredIrrelevantFiles.map((name, idx) => (
                <li key={`${name}-${idx}`} className="truncate">
                  {name}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(ignoredNonPdfCount > 0 || errors.length > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.8} />
              <div className="space-y-0.5">
                {ignoredNonPdfCount > 0 && (
                  <p>
                    {ignoredNonPdfCount} file dengan format tidak didukung diabaikan.
                  </p>
                )}
                {errors.length > 0 && (
                  <p className="font-medium">
                    {errors.length} file gagal diekstrak (struktur tabel/kolom tidak sesuai atau file hasil scan gambar).
                  </p>
                )}
              </div>
            </div>

            {errors.length > 0 && (
              <button
                type="button"
                onClick={() => setShowErrors((prev) => !prev)}
                className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                {showErrors ? 'Tutup Detail' : 'Lihat Detail'}
                {showErrors ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {showErrors && errors.length > 0 && (
            <ul className="border-t border-amber-200 pt-2 space-y-1 max-h-40 overflow-y-auto text-amber-800">
              {errors.map((err, idx) => (
                <li key={`${err.fileName}-${idx}`} className="flex flex-col sm:flex-row sm:gap-2">
                  <span className="font-medium shrink-0">{err.fileName}:</span>
                  <span>{err.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
