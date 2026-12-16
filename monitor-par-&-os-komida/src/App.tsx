import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { FilterBar } from './components/FilterBar';
import { FindingsView } from './components/FindingsView';
import { SummaryCards } from './components/SummaryCards';
import { UploadedFileList } from './components/UploadedFileList';
import { UploadZone } from './components/UploadZone';
import type {
  BatchProgress,
  DataTransferRow,
  DetilTransaksiRow,
  FileParseError,
  FilterState,
  PendapatanMemberRow,
  ReportKind,
  SortDirection,
  SortField,
  UploadedFileRecord,
} from './types/report';
import { processUploadedFiles } from './utils/batchProcessor';
import {
  buildRecapText,
  evaluateFindingsWithCrossMatch,
  exportDataTransferExcel,
  exportToCsv,
  exportToExcel,
} from './utils/formatters';

interface FolderParseMeta {
  errors: FileParseError[];
  ignoredIrrelevantFiles: string[];
  ignoredNonPdfCount: number;
}

const EMPTY_FOLDER_META: FolderParseMeta = {
  errors: [],
  ignoredIrrelevantFiles: [],
  ignoredNonPdfCount: 0,
};

const INITIAL_PROGRESS: BatchProgress = {
  processed: 0,
  total: 0,
  currentBatch: 0,
  totalBatches: 0,
  currentFileName: '',
  isProcessing: false,
};

const INITIAL_FILTERS: FilterState = {
  search: '',
  namaStaf: 'Semua',
  noCenter: 'Semua',
  hariTanggal: 'Semua',
  status: 'Semua',
};

export default function App() {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileRecord[]>([]);
  const [pendapatanMembers, setPendapatanMembers] = useState<PendapatanMemberRow[]>([]);
  const [detilRows, setDetilRows] = useState<DetilTransaksiRow[]>([]);
  const [transferRows, setTransferRows] = useState<DataTransferRow[]>([]);
  const [manualNotes, setManualNotes] = useState<Record<string, string>>({});
  const [checkedTransfers, setCheckedTransfers] = useState<Record<string, boolean>>({});

  const [folderMeta, setFolderMeta] = useState<Record<ReportKind, FolderParseMeta>>({
    pendapatan: EMPTY_FOLDER_META,
    detil_transaksi: EMPTY_FOLDER_META,
    data_transfer: EMPTY_FOLDER_META,
  });
  const [activeUploadKind, setActiveUploadKind] = useState<ReportKind | null>(null);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  const [progress, setProgress] = useState<BatchProgress>(INITIAL_PROGRESS);
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [sortField, setSortField] = useState<SortField>('noCenter');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [copied, setCopied] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleResetData = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setUploadedFiles([]);
    setPendapatanMembers([]);
    setDetilRows([]);
    setTransferRows([]);
    setManualNotes({});
    setCheckedTransfers({});
    setFolderMeta({
      pendapatan: EMPTY_FOLDER_META,
      detil_transaksi: EMPTY_FOLDER_META,
      data_transfer: EMPTY_FOLDER_META,
    });
    setActiveUploadKind(null);
    setHasAnalyzed(false);
    setProgress(INITIAL_PROGRESS);
    setFilters(INITIAL_FILTERS);
    setCopied(false);
  }, []);

  const handleDeleteFile = useCallback((fileId: string) => {
    setUploadedFiles((prev) => {
      const nextFiles = prev.filter((f) => f.fileId !== fileId);
      if (nextFiles.length === 0) {
        setHasAnalyzed(false);
        setFilters(INITIAL_FILTERS);
      }
      return nextFiles;
    });
    setPendapatanMembers((prev) => prev.filter((m) => m.fileId !== fileId));
    setDetilRows((prev) => prev.filter((d) => d.fileId !== fileId));
    setTransferRows((prev) => prev.filter((t) => t.fileId !== fileId));
    setManualNotes((prev) => {
      const next: Record<string, string> = {};
      for (const [key, val] of Object.entries(prev)) {
        if (!key.startsWith(`${fileId}-`)) {
          next[key] = val;
        }
      }
      return next;
    });
    setCheckedTransfers((prev) => {
      const next: Record<string, boolean> = {};
      for (const [key, val] of Object.entries(prev)) {
        if (!key.startsWith(`${fileId}-`)) {
          next[key] = val;
        }
      }
      return next;
    });
    setCopied(false);
  }, []);

  const handleFilesSelectedForKind = useCallback(
    async (files: File[], kind: ReportKind) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setActiveUploadKind(kind);
      setCopied(false);
      setFolderMeta((prev) => ({
        ...prev,
        [kind]: EMPTY_FOLDER_META,
      }));

      const result = await processUploadedFiles(
        files,
        (prog) => setProgress(prog),
        controller.signal,
        kind
      );

      if (controller.signal.aborted) return;

      setUploadedFiles((prev) => [
        ...prev.filter((f) => f.kind !== kind),
        ...result.uploadedFiles,
      ]);

      if (kind === 'pendapatan') {
        setPendapatanMembers(result.pendapatanMembers);
        setManualNotes({});
        setCheckedTransfers({});
        setFilters(INITIAL_FILTERS);
      } else if (kind === 'detil_transaksi') {
        setDetilRows(result.detilRows);
      } else {
        setTransferRows(result.transferRows);
      }

      setFolderMeta((prev) => ({
        ...prev,
        [kind]: {
          errors: result.errors,
          ignoredIrrelevantFiles: result.ignoredIrrelevantFiles,
          ignoredNonPdfCount: result.ignoredNonPdfCount,
        },
      }));

      setActiveUploadKind(null);
      setHasAnalyzed(true);
    },
    []
  );

  const handlePendapatanFilesSelected = useCallback(
    (files: File[]) => handleFilesSelectedForKind(files, 'pendapatan'),
    [handleFilesSelectedForKind]
  );

  const handleDetailFilesSelected = useCallback(
    (files: File[]) => handleFilesSelectedForKind(files, 'detil_transaksi'),
    [handleFilesSelectedForKind]
  );

  const handleTransferFilesSelected = useCallback(
    (files: File[]) => handleFilesSelectedForKind(files, 'data_transfer'),
    [handleFilesSelectedForKind]
  );

  const handleUpdateKeterangan = useCallback((id: string, value: string) => {
    setManualNotes((prev) => ({
      ...prev,
      [id]: value,
    }));
  }, []);

  const handleToggleTransfer = useCallback((id: string) => {
    setCheckedTransfers((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  const handleSortChange = useCallback(
    (field: SortField) => {
      if (sortField === field) {
        setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortField(field);
        setSortDirection(field === 'jumlahOs' ? 'desc' : 'asc');
      }
    },
    [sortField]
  );

  // Merge folder-level notices cleanly
  const combinedErrors = useMemo(
    () => [
      ...folderMeta.pendapatan.errors,
      ...folderMeta.detil_transaksi.errors,
      ...folderMeta.data_transfer.errors,
    ],
    [folderMeta]
  );

  const combinedIgnoredIrrelevant = useMemo(
    () => [
      ...folderMeta.pendapatan.ignoredIrrelevantFiles,
      ...folderMeta.detil_transaksi.ignoredIrrelevantFiles,
      ...folderMeta.data_transfer.ignoredIrrelevantFiles,
    ],
    [folderMeta]
  );

  const combinedIgnoredNonPdfCount =
    folderMeta.pendapatan.ignoredNonPdfCount +
    folderMeta.detil_transaksi.ignoredNonPdfCount +
    folderMeta.data_transfer.ignoredNonPdfCount;

  // Dynamically cross-match Pendapatan + Detil Transaksi + Data Transfer into findings
  const findings = useMemo(
    () =>
      evaluateFindingsWithCrossMatch(
        pendapatanMembers,
        detilRows,
        transferRows,
        manualNotes
      ),
    [pendapatanMembers, detilRows, transferRows, manualNotes]
  );

  const fileCounts = useMemo(() => {
    let pendapatan = 0;
    let detil = 0;
    let transfer = 0;
    for (const f of uploadedFiles) {
      if (f.kind === 'pendapatan') pendapatan += 1;
      else if (f.kind === 'detil_transaksi') detil += 1;
      else transfer += 1;
    }
    return { pendapatan, detil, transfer };
  }, [uploadedFiles]);

  // Derive unique dropdown options
  const stafOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (f.namaStaf) set.add(f.namaStaf);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [findings]);

  const centerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (f.noCenter) set.add(f.noCenter);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [findings]);

  const tanggalOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (f.hariTanggal) set.add(f.hariTanggal);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [findings]);

  // Overall Summary Metrics (exclude checked Transfer rows from Naik PAR totals)
  const summaryStats = useMemo(() => {
    let parBaruCount = 0;
    let parBaruOsTotal = 0;
    let osBerkurangCount = 0;
    let osBerkurangOsTotal = 0;

    for (const item of findings) {
      if (item.status === 'Naik PAR') {
        if (!checkedTransfers[item.id]) {
          parBaruCount += 1;
          parBaruOsTotal += item.jumlahOs;
        }
      } else {
        osBerkurangCount += 1;
        osBerkurangOsTotal += item.jumlahOs;
      }
    }

    return {
      parBaruCount,
      parBaruOsTotal,
      osBerkurangCount,
      osBerkurangOsTotal,
    };
  }, [findings, checkedTransfers]);

  // Filtered and Sorted Findings
  const filteredFindings = useMemo(() => {
    const query = filters.search.trim().toLowerCase();

    const filtered = findings.filter((item) => {
      if (filters.namaStaf !== 'Semua' && item.namaStaf !== filters.namaStaf) {
        return false;
      }
      if (filters.noCenter !== 'Semua' && item.noCenter !== filters.noCenter) {
        return false;
      }
      if (filters.hariTanggal !== 'Semua' && item.hariTanggal !== filters.hariTanggal) {
        return false;
      }
      if (filters.status !== 'Semua' && item.status !== filters.status) {
        return false;
      }
      if (query) {
        const matchName = item.namaNasabah.toLowerCase().includes(query);
        const matchCenter = item.noCenter.toLowerCase().includes(query);
        const matchId = item.noId.toLowerCase().includes(query);
        if (!matchName && !matchCenter && !matchId) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'jumlahOs':
          cmp = a.jumlahOs - b.jumlahOs;
          break;
        case 'noCenter':
          cmp = a.noCenter.localeCompare(b.noCenter, 'id', { numeric: true });
          break;
        case 'namaNasabah':
          cmp = a.namaNasabah.localeCompare(b.namaNasabah, 'id');
          break;
        case 'hariTanggal':
          cmp = a.hariTanggal.localeCompare(b.hariTanggal, 'id');
          break;
        case 'namaStaf':
          cmp = a.namaStaf.localeCompare(b.namaStaf, 'id');
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status, 'id');
          break;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [findings, filters, sortField, sortDirection]);

  const checkedTransferCount = useMemo(
    () => findings.reduce((count, item) => count + (checkedTransfers[item.id] ? 1 : 0), 0),
    [findings, checkedTransfers]
  );

  const activeRecapCount = useMemo(
    () => filteredFindings.filter((item) => !checkedTransfers[item.id]).length,
    [filteredFindings, checkedTransfers]
  );

  const handleCopyRecap = async () => {
    if (filteredFindings.length === 0) return;
    const text = buildRecapText(filteredFindings, checkedTransfers);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const hasAnySessionState =
    hasAnalyzed ||
    uploadedFiles.length > 0 ||
    combinedErrors.length > 0 ||
    combinedIgnoredIrrelevant.length > 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" strokeWidth={2} />
            </div>
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate">
              Monitor PAR &amp; OS KOMIDA
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(hasAnySessionState || progress.isProcessing) && (
              <button
                type="button"
                onClick={handleResetData}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
                Hapus Semua / Reset
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
        {/* Three-Slot Upload / Progress Area */}
        <UploadZone
          onPendapatanFilesSelected={handlePendapatanFilesSelected}
          onDetailFilesSelected={handleDetailFilesSelected}
          onTransferFilesSelected={handleTransferFilesSelected}
          pendapatanFileCount={fileCounts.pendapatan}
          detailFileCount={fileCounts.detil}
          transferFileCount={fileCounts.transfer}
          activeUploadKind={activeUploadKind}
          progress={progress}
          errors={combinedErrors}
          ignoredIrrelevantFiles={combinedIgnoredIrrelevant}
          ignoredNonPdfCount={combinedIgnoredNonPdfCount}
          compact={hasAnySessionState}
        />

        {/* Post-Analysis Results */}
        {!progress.isProcessing && uploadedFiles.length > 0 && (
          <>
            <SummaryCards
              pendapatanFileCount={fileCounts.pendapatan}
              detilFileCount={fileCounts.detil}
              transferFileCount={fileCounts.transfer}
              parBaruCount={summaryStats.parBaruCount}
              parBaruOsTotal={summaryStats.parBaruOsTotal}
              osBerkurangCount={summaryStats.osBerkurangCount}
              osBerkurangOsTotal={summaryStats.osBerkurangOsTotal}
            />

            <UploadedFileList
              files={uploadedFiles}
              onDeleteFile={handleDeleteFile}
              onResetAll={handleResetData}
            />

            {fileCounts.pendapatan === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                  Data Pembanding Sudah Terbaca ({fileCounts.detil} Detail · {fileCounts.transfer} Transfer)
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-lg mx-auto">
                  Silakan unggah <span className="font-semibold text-slate-700">Folder Pendapatan</span> di atas untuk memproses deteksi Naik PAR dan OS Berkurang serta validasi silang otomatis.
                </p>
              </div>
            ) : (
              <>
                {findings.length > 0 && (
                  <>
                    <FilterBar
                      filters={filters}
                      onChange={setFilters}
                      stafOptions={stafOptions}
                      centerOptions={centerOptions}
                      tanggalOptions={tanggalOptions}
                      totalCount={findings.length}
                      filteredCount={filteredFindings.length}
                    />

                    {/* Copy & Export Toolbar */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <h2 className="text-sm font-semibold text-slate-800">
                        Daftar Temuan Nasabah
                      </h2>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={filteredFindings.length === 0}
                          onClick={handleCopyRecap}
                          className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-teal-600 text-teal-700 bg-white hover:bg-teal-50 disabled:opacity-40 disabled:pointer-events-none transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          {copied ? (
                            <>
                              <Check className="w-4 h-4 text-teal-700" strokeWidth={2} />
                              Tersalin ke Clipboard
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" strokeWidth={1.85} />
                              Salin Rekap Teks ({activeRecapCount})
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={checkedTransferCount === 0 && transferRows.length === 0}
                          onClick={() =>
                            exportDataTransferExcel(findings, checkedTransfers, transferRows)
                          }
                          className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-teal-700 bg-teal-50 hover:bg-teal-100 text-teal-800 disabled:opacity-40 disabled:pointer-events-none transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <ArrowRightLeft className="w-4 h-4" strokeWidth={1.85} />
                          Download Data Transfer (.xlsx)
                        </button>

                        <button
                          type="button"
                          disabled={findings.length === 0}
                          onClick={() => exportToExcel(findings, checkedTransfers)}
                          className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-40 disabled:pointer-events-none transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                        >
                          <FileSpreadsheet className="w-4 h-4" strokeWidth={1.85} />
                          Ekspor Excel (.xlsx)
                        </button>

                        <button
                          type="button"
                          disabled={findings.length === 0}
                          onClick={() => exportToCsv(findings, checkedTransfers)}
                          className="min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          CSV
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <FindingsView
                  items={filteredFindings}
                  totalFindingsCount={findings.length}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  onSortChange={handleSortChange}
                  onUpdateKeterangan={handleUpdateKeterangan}
                  checkedTransfers={checkedTransfers}
                  onToggleTransfer={handleToggleTransfer}
                />
              </>
            )}
          </>
        )}

        {/* Case when uploaded files were all ignored */}
        {hasAnalyzed && !progress.isProcessing && uploadedFiles.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              Tidak Ada Laporan yang Terbaca
            </h2>
            <p className="text-sm text-slate-500 mt-1 max-w-lg mx-auto">
              Pastikan file di Folder Pendapatan berisi Review Pendapatan Center, Folder Detail berisi Detil Transaksi Center, dan Data Transfer memiliki kolom Nama Anggota / ID / Center.
            </p>
          </div>
        )}

        {/* Initial Empty State Guidance */}
        {!hasAnalyzed && !progress.isProcessing && uploadedFiles.length === 0 && (
          <section
            aria-label="Panduan Aturan Deteksi"
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
          >
            <h2 className="text-sm font-semibold text-slate-900">
              Alur Validasi Silang &amp; Aturan Deteksi Laporan KOMIDA
            </h2>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs sm:text-sm text-slate-600">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 space-y-1">
                <p className="font-semibold text-slate-900">
                  1. Pendapatan, Detail &amp; Data Transfer
                </p>
                <p>
                  Unggah <span className="font-semibold">Folder Pendapatan</span>,{' '}
                  <span className="font-semibold">Folder Detail</span>, dan{' '}
                  <span className="font-semibold">Data Transfer</span> (Excel/CSV/PDF/ZIP). Pencocokan otomatis menyelaraskan No Center, ID akhir, dan Nama Nasabah.
                </p>
              </div>
              <div className="p-4 rounded-lg bg-red-50/60 border border-red-100 space-y-1">
                <p className="font-semibold text-red-700">2. Deteksi Naik PAR</p>
                <p>
                  Posisi <span className="font-mono font-medium">Ke - Real = 1</span> dengan{' '}
                  <span className="font-mono font-medium">LOANS DEPT = 0</span>. Jika ada nominal di{' '}
                  <span className="font-semibold">Cicilan/Pencairan</span> Detail atau anggota tercatat di{' '}
                  <span className="font-semibold">Data Transfer</span>, otomatis tersaring dari Naik PAR.
                </p>
              </div>
              <div className="p-4 rounded-lg bg-teal-50/70 border border-teal-100 space-y-1">
                <p className="font-semibold text-teal-700">3. Deteksi OS Berkurang</p>
                <p>
                  Posisi sudah PAR (<span className="font-mono font-medium">Ke &gt; Real + 1</span>) dan{' '}
                  <span className="font-mono font-medium">LOANS DEPT &gt; 0</span>. Mendukung multi-pinjaman serta ekspor rekap teks siap kirim.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
