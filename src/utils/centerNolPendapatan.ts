import type {
  CenterNolPendapatanItem,
  PendapatanMemberRow,
  PendapatanSavingsRow,
  UploadedFileRecord,
} from '../types/report';
import { formatCompactHariTanggal, normalizeCenter } from './formatters';

const INDONESIAN_DAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

const DAY_NAME_MAP: Record<string, string> = {
  minggu: 'Minggu',
  ahad: 'Minggu',
  senin: 'Senin',
  selasa: 'Selasa',
  rabu: 'Rabu',
  kamis: 'Kamis',
  jumat: 'Jumat',
  "jum'at": 'Jumat',
  sabtu: 'Sabtu',
  sunday: 'Minggu',
  monday: 'Senin',
  tuesday: 'Selasa',
  wednesday: 'Rabu',
  thursday: 'Kamis',
  friday: 'Jumat',
  saturday: 'Sabtu',
};

const MONTH_NAME_TO_INDEX: Record<string, number> = {
  januari: 0,
  january: 0,
  jan: 0,
  februari: 1,
  february: 1,
  pebruari: 1,
  feb: 1,
  peb: 1,
  maret: 2,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  mei: 4,
  may: 4,
  juni: 5,
  june: 5,
  jun: 5,
  juli: 6,
  july: 6,
  jul: 6,
  agustus: 7,
  august: 7,
  agu: 7,
  agt: 7,
  aug: 7,
  september: 8,
  sep: 8,
  oktober: 9,
  october: 9,
  okt: 9,
  oct: 9,
  november: 10,
  nopember: 10,
  nov: 10,
  nop: 10,
  desember: 11,
  december: 11,
  des: 11,
  dec: 11,
};

/**
 * Extract Indonesian day name ("Hari Minggon", e.g. "Kamis") from Hari/Tanggal metadata.
 */
export function extractHariMinggon(rawHariTanggal: string): string {
  const trimmed = (rawHariTanggal || '').trim();
  if (!trimmed || trimmed === '-') return '-';

  // 1. Direct match for Indonesian or English day names inside string
  const explicitDayMatch = trimmed.match(
    /\b(Minggu|Ahad|Senin|Selasa|Rabu|Kamis|Jum'?at|Sabtu|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i
  );
  if (explicitDayMatch) {
    const normalized = DAY_NAME_MAP[explicitDayMatch[1].toLowerCase()];
    if (normalized) return normalized;
  }

  // 2. Fallback: compute day of week from parsed date (DD Bulan YYYY, DD/MM/YYYY, YYYY-MM-DD)
  const textDateMatch = trimmed.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{2,4})/);
  if (textDateMatch) {
    const day = parseInt(textDateMatch[1], 10);
    const monthIdx = MONTH_NAME_TO_INDEX[textDateMatch[2].toLowerCase()];
    const rawYear = textDateMatch[3];
    const year = parseInt(rawYear.length === 2 ? `20${rawYear}` : rawYear, 10);
    if (monthIdx !== undefined && !Number.isNaN(day) && !Number.isNaN(year)) {
      const date = new Date(year, monthIdx, day);
      if (!Number.isNaN(date.getTime())) {
        return INDONESIAN_DAYS[date.getDay()];
      }
    }
  }

  const dmyMatch = trimmed.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthIdx = parseInt(dmyMatch[2], 10) - 1;
    const rawYear = dmyMatch[3];
    const year = parseInt(rawYear.length === 2 ? `20${rawYear}` : rawYear, 10);
    if (monthIdx >= 0 && monthIdx < 12 && !Number.isNaN(day) && !Number.isNaN(year)) {
      const date = new Date(year, monthIdx, day);
      if (!Number.isNaN(date.getTime())) {
        return INDONESIAN_DAYS[date.getDay()];
      }
    }
  }

  const ymdMatch = trimmed.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const monthIdx = parseInt(ymdMatch[2], 10) - 1;
    const day = parseInt(ymdMatch[3], 10);
    if (monthIdx >= 0 && monthIdx < 12 && !Number.isNaN(day) && !Number.isNaN(year)) {
      const date = new Date(year, monthIdx, day);
      if (!Number.isNaN(date.getTime())) {
        return INDONESIAN_DAYS[date.getDay()];
      }
    }
  }

  const compact = formatCompactHariTanggal(trimmed);
  return compact.hari || '-';
}

interface CenterBucket {
  key: string;
  fileId: string;
  fileName: string;
  noCenter: string;
  namaCenter: string;
  namaStaf: string;
  hariTanggal: string;
  uniqueMembers: Set<string>;
  hasAnyPositiveDept: boolean;
}

function isUsableValue(val?: string): boolean {
  const trimmed = (val || '').trim();
  return Boolean(trimmed && trimmed !== '-' && trimmed !== 'Tidak Terdeteksi');
}

/**
 * Evaluate "Center Nol Pendapatan" purely from REVIEW PENDAPATAN CENTER files.
 * A center qualifies if it has at least 1 recorded member AND EVERY member/loan row
 * in that center has DEPT === 0 across ALL 4 components:
 *   1. LOANS -> DEPT
 *   2. SIMPANAN WAJIB -> DEPT
 *   3. SIMPANAN SUKARELA -> DEPT
 *   4. SIMPANAN HARI RAYA -> DEPT
 */
export function evaluateCenterNolPendapatan(
  uploadedFiles: UploadedFileRecord[],
  pendapatanMembers: PendapatanMemberRow[],
  pendapatanSavings: PendapatanSavingsRow[]
): CenterNolPendapatanItem[] {
  const buckets = new Map<string, CenterBucket>();

  const getOrCreateBucket = (
    fileId: string,
    fileName: string,
    noCenter: string,
    namaCenter: string,
    namaStaf: string,
    hariTanggal: string
  ): CenterBucket => {
    const normCenter = normalizeCenter(noCenter || '-');
    const key = `${fileId}::${normCenter}`;
    const existing = buckets.get(key);
    if (existing) {
      if (!isUsableValue(existing.namaStaf) && isUsableValue(namaStaf)) {
        existing.namaStaf = namaStaf.trim();
      }
      if (!isUsableValue(existing.hariTanggal) && isUsableValue(hariTanggal)) {
        existing.hariTanggal = hariTanggal.trim();
      }
      if (!isUsableValue(existing.namaCenter) && isUsableValue(namaCenter)) {
        existing.namaCenter = namaCenter.trim();
      }
      if ((!existing.noCenter || existing.noCenter === '-') && noCenter && noCenter !== '-') {
        existing.noCenter = noCenter.trim();
      }
      return existing;
    }

    const bucket: CenterBucket = {
      key,
      fileId,
      fileName,
      noCenter: (noCenter || '-').trim(),
      namaCenter: (namaCenter || '').trim(),
      namaStaf: (namaStaf || '').trim(),
      hariTanggal: (hariTanggal || '').trim(),
      uniqueMembers: new Set<string>(),
      hasAnyPositiveDept: false,
    };
    buckets.set(key, bucket);
    return bucket;
  };

  // Seed metadata from uploaded Pendapatan file records
  const pendapatanFileMeta = new Map<string, UploadedFileRecord>();
  for (const file of uploadedFiles) {
    if (file.kind === 'pendapatan') {
      pendapatanFileMeta.set(file.fileId, file);
    }
  }

  // Evaluate all savings rows (contains every member + all 4 DEPT components)
  for (const row of pendapatanSavings) {
    const fileMeta = pendapatanFileMeta.get(row.fileId);
    const bucket = getOrCreateBucket(
      row.fileId,
      row.fileName,
      row.noCenter || fileMeta?.noCenter || '-',
      row.namaCenter || fileMeta?.namaCenter || '',
      row.namaStaf || fileMeta?.namaStaf || '',
      row.hariTanggal || fileMeta?.hariTanggal || ''
    );

    const memberKey = row.normId
      ? `ID::${row.normId}`
      : row.normName
        ? `NAME::${row.normName}`
        : `ROW::${row.rowKey}`;
    bucket.uniqueMembers.add(memberKey);

    if (
      Math.max(0, row.loansDept || 0) > 0 ||
      Math.max(0, row.wajibDept || 0) > 0 ||
      Math.max(0, row.sukarelaDept || 0) > 0 ||
      Math.max(0, row.hariRayaDept || 0) > 0
    ) {
      bucket.hasAnyPositiveDept = true;
    }
  }

  // Cross-check every individual loan row to ensure NO loan DEPT > 0 slips through
  for (const row of pendapatanMembers) {
    const fileMeta = pendapatanFileMeta.get(row.fileId);
    const bucket = getOrCreateBucket(
      row.fileId,
      row.fileName,
      row.noCenter || fileMeta?.noCenter || '-',
      row.namaCenter || fileMeta?.namaCenter || '',
      row.namaStaf || fileMeta?.namaStaf || '',
      row.hariTanggal || fileMeta?.hariTanggal || ''
    );

    const memberKey = row.normId
      ? `ID::${row.normId}`
      : row.normName
        ? `NAME::${row.normName}`
        : `ROW::${row.rowKey}`;
    bucket.uniqueMembers.add(memberKey);

    if (Math.max(0, row.dept || 0) > 0) {
      bucket.hasAnyPositiveDept = true;
    }
  }

  const results: CenterNolPendapatanItem[] = [];

  for (const bucket of buckets.values()) {
    if (bucket.uniqueMembers.size === 0) continue;
    if (bucket.hasAnyPositiveDept) continue;

    results.push({
      id: `ctr-nol-${bucket.key}`,
      fileId: bucket.fileId,
      fileName: bucket.fileName,
      namaStaf: isUsableValue(bucket.namaStaf) ? bucket.namaStaf : '-',
      jumlahAnggota: bucket.uniqueMembers.size,
      noCenter: bucket.noCenter,
      namaCenter: bucket.namaCenter,
      hariMinggon: extractHariMinggon(bucket.hariTanggal),
      hariTanggal: bucket.hariTanggal,
    });
  }

  return results.sort((a, b) =>
    a.noCenter.localeCompare(b.noCenter, 'id', { numeric: true })
  );
}

export function buildCenterNolRecapText(items: CenterNolPendapatanItem[]): string {
  if (items.length === 0) return '';

  const totalAnggota = items.reduce((sum, item) => sum + item.jumlahAnggota, 0);
  const lines: string[] = [
    'CENTER NOL PENDAPATAN',
    `TOTAL = ${items.length} CENTER (${totalAnggota} AGT)`,
  ];

  items.forEach((item, idx) => {
    const cleanCenter = (item.noCenter || '-')
      .trim()
      .replace(/^(?:CTR|CENTER)\s+/i, '');
    const hariUpper =
      item.hariMinggon && item.hariMinggon !== '-'
        ? item.hariMinggon.trim().toUpperCase()
        : '';
    const cleanStaf = isUsableValue(item.namaStaf)
      ? item.namaStaf.trim().toUpperCase()
      : '';
    const parts = [
      `CTR ${cleanCenter}`,
      `${item.jumlahAnggota} AGT`,
      hariUpper,
      cleanStaf,
    ].filter(Boolean);
    lines.push(`${idx + 1}. ${parts.join(' - ')}`);
  });

  return lines.join('\n').trim();
}
