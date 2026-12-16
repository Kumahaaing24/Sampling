export type FindingStatus = 'Naik PAR' | 'OS Berkurang';

export type DetailVerificationStatus = 'Terverifikasi Detail' | 'Belum Dicek Detail';

export type ReportKind = 'pendapatan' | 'detil_transaksi' | 'data_transfer';

export interface PendapatanMemberRow {
  rowKey: string;
  fileId: string;
  fileName: string;
  noCenter: string;
  normCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
  kelompok: string;
  noId: string;
  normId: string;
  namaNasabah: string;
  normName: string;
  jenis: string;
  mgKe: number;
  mgReal: number;
  balance: number;
  dept: number;
}

export interface DetilTransaksiRow {
  fileId: string;
  fileName: string;
  noCenter: string;
  normCenter: string;
  clientId: string;
  normId: string;
  namaNasabah: string;
  normName: string;
  pencairan: number;
  dnr: number;
  cicilan: number;
  pokok: number;
}

export interface DataTransferRow {
  fileId: string;
  fileName: string;
  noCenter: string;
  normCenter: string;
  noId: string;
  normId: string;
  namaNasabah: string;
  normName: string;
  kelompok: string;
  nominalCash: number;
  nominalTf: number;
  keterangan: string;
  namaStaf: string;
}

export interface FindingItem {
  id: string;
  fileId: string;
  fileName: string;
  noCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
  kelompok: string;
  noId: string;
  namaNasabah: string;
  jenis: string;
  mgKe: number;
  mgReal: number;
  balance: number;
  dept: number;
  status: FindingStatus;
  verifikasiDetail?: DetailVerificationStatus;
  jumlahOs: number;
  keterangan: string;
}

export interface UploadedFileRecord {
  fileId: string;
  fileName: string;
  kind: ReportKind;
  noCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
  totalRowsEvaluated: number;
}

export interface ParsedPendapatanFile {
  kind: 'pendapatan';
  fileId: string;
  fileName: string;
  noCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
  members: PendapatanMemberRow[];
}

export interface ParsedDetilTransaksiFile {
  kind: 'detil_transaksi';
  fileId: string;
  fileName: string;
  noCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
  rows: DetilTransaksiRow[];
}

export interface ParsedDataTransferFile {
  kind: 'data_transfer';
  fileId: string;
  fileName: string;
  noCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
  rows: DataTransferRow[];
}

export interface FileParseError {
  fileName: string;
  reason: string;
}

export interface BatchProgress {
  processed: number;
  total: number;
  currentBatch: number;
  totalBatches: number;
  currentFileName: string;
  isProcessing: boolean;
}

export interface FilterState {
  search: string;
  namaStaf: string;
  noCenter: string;
  hariTanggal: string;
  status: 'Semua' | FindingStatus;
}

export type SortField =
  | 'namaNasabah'
  | 'noCenter'
  | 'hariTanggal'
  | 'namaStaf'
  | 'status'
  | 'jumlahOs';

export type SortDirection = 'asc' | 'desc';
