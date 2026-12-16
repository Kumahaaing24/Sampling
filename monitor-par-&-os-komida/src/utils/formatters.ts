import * as XLSX from 'xlsx';
import type {
  DataTransferRow,
  DetilTransaksiRow,
  FindingItem,
  PendapatanMemberRow,
} from '../types/report';

export function formatRupiah(value: number): string {
  const rounded = Math.round(value);
  return `Rp ${rounded.toLocaleString('id-ID')}`;
}

/**
 * Parse numeric financial strings from Indonesian/international PDF reports
 * into an integer Rupiah amount without thousand separators.
 */
export function parseAmount(raw: string): number {
  if (!raw) return 0;
  let cleaned = raw
    .replace(/[\u2012\u2013\u2014\u2015\u2212]/g, '-')
    .replace(/rp/gi, '')
    .replace(/\s+/g, '')
    .trim();

  if (!cleaned || cleaned === '-' || cleaned === '--') return 0;

  let isNegative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1);
  } else if (cleaned.startsWith('-')) {
    isNegative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.endsWith('-')) {
    isNegative = true;
    cleaned = cleaned.slice(0, -1);
  }

  cleaned = cleaned.replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;

  let result = 0;

  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned)) {
    const withoutThousands = cleaned.replace(/\./g, '').replace(',', '.');
    result = Math.round(parseFloat(withoutThousands));
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(cleaned)) {
    const withoutThousands = cleaned.replace(/,/g, '');
    result = Math.round(parseFloat(withoutThousands));
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    result = Math.round(parseFloat(cleaned.replace(',', '.')));
  } else if (/^\d+\.\d{1,2}$/.test(cleaned)) {
    result = Math.round(parseFloat(cleaned));
  } else {
    const digitsOnly = cleaned.replace(/[.,]/g, '');
    result = digitsOnly ? parseInt(digitsOnly, 10) : 0;
  }

  if (Number.isNaN(result) || result === 0) return 0;
  return isNegative ? -result : result;
}

export function parseStrictInt(raw: string): number | null {
  const cleaned = raw.replace(/[^\d-]/g, '').trim();
  if (!cleaned || cleaned === '-') return null;
  const val = parseInt(cleaned, 10);
  return Number.isNaN(val) ? null : val;
}

export function normalizeCenter(center: string): string {
  const digits = center.replace(/\D/g, '');
  if (!digits) return center.trim().toUpperCase();
  return digits.replace(/^0+(?=\d)/, '');
}

export function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extract trailing numeric client ID from right to left across '-' or '/' separators
 * (e.g. "AGT/332/001/003-002888" -> "2888", "000185" / "0185" / "185" -> "185").
 */
export function normalizeMemberId(rawId: string): string {
  const trimmed = String(rawId ?? '')
    .trim()
    .replace(/\.0+$/, '');
  if (!trimmed) return '';
  const segments = trimmed.split(/[-/]/);
  for (let i = segments.length - 1; i >= 0; i--) {
    const segDigits = segments[i].match(/(\d+)/);
    if (segDigits) {
      return segDigits[1].replace(/^0+(?=\d)/, '');
    }
  }
  return '';
}

/**
 * Find the largest subset of PAR-with-DEPT loans whose sum of `dept`
 * (optionally combined with any subset of non-PAR `otherDepts`) matches
 * the target transaction amount(s) from DETIL TRANSAKSI CENTER.
 */
function matchLoansToDetilAmounts(
  parLoans: PendapatanMemberRow[],
  otherDepts: number[],
  matchedDetils: DetilTransaksiRow[]
): PendapatanMemberRow[] | null {
  const totalPokok = matchedDetils.reduce((acc, d) => acc + d.pokok, 0);
  const totalCicilan = matchedDetils.reduce((acc, d) => acc + d.cicilan, 0);
  const singlePokoks = matchedDetils.map((d) => d.pokok).filter((v) => v > 0);
  const singleCicilans = matchedDetils.map((d) => d.cicilan).filter((v) => v > 0);

  // Build candidate sums of non-PAR loans on the same customer
  const otherSums = new Set<number>([0]);
  const cappedOther = otherDepts.slice(0, 6);
  for (const val of cappedOther) {
    for (const existing of Array.from(otherSums)) {
      otherSums.add(existing + val);
    }
  }

  const checkAgainstTargets = (targets: number[]): PendapatanMemberRow[] | null => {
    const validTargets = targets.filter((t) => t > 0);
    if (validTargets.length === 0) return null;

    const n = Math.min(parLoans.length, 10);
    let bestSubset: PendapatanMemberRow[] | null = null;
    let bestTotalDept = -1;

    const totalMasks = 1 << n;
    for (let mask = 1; mask < totalMasks; mask++) {
      const subset: PendapatanMemberRow[] = [];
      let subsetDept = 0;
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) {
          subset.push(parLoans[i]);
          subsetDept += parLoans[i].dept;
        }
      }

      let matched = false;
      for (const target of validTargets) {
        for (const other of otherSums) {
          if (Math.abs(subsetDept + other - target) <= 1) {
            matched = true;
            break;
          }
        }
        if (matched) break;
      }

      if (matched) {
        if (
          !bestSubset ||
          subset.length > bestSubset.length ||
          (subset.length === bestSubset.length && subsetDept > bestTotalDept)
        ) {
          bestSubset = subset;
          bestTotalDept = subsetDept;
        }
      }
    }

    return bestSubset;
  };

  // Priority 1: Match against total/row Pokok
  const pokokMatch = checkAgainstTargets([totalPokok, ...singlePokoks]);
  if (pokokMatch) return pokokMatch;

  // Priority 2: Match against total/row Cicilan
  const cicilanMatch = checkAgainstTargets([totalCicilan, ...singleCicilans]);
  if (cicilanMatch) return cicilanMatch;

  return null;
}

/**
 * Evaluate findings by cross-matching REVIEW PENDAPATAN CENTER member rows
 * (grouped per customer to support multi-loan rows) with DETIL TRANSAKSI CENTER
 * rows using No Center + Nama + ID.
 */
export function evaluateFindingsWithCrossMatch(
  pendapatanMembers: PendapatanMemberRow[],
  detilRows: DetilTransaksiRow[],
  transferRows: DataTransferRow[],
  existingNotes: Record<string, string>
): FindingItem[] {
  // Build multi-tier lookup maps for DETIL TRANSAKSI CENTER:
  // 1) Center + ID + Nama
  // 2) Center + ID (6-digit trailing ID)
  // 3) Center + Nama
  // 4) ID + Nama (handles cases where Client ID middle segment like 009 differs from current Center 147)
  const detilByCenterIdName = new Map<string, DetilTransaksiRow[]>();
  const detilByCenterId = new Map<string, DetilTransaksiRow[]>();
  const detilByIdName = new Map<string, DetilTransaksiRow[]>();
  const detilByCenterName = new Map<string, DetilTransaksiRow[]>();
  const detilCenters = new Set<string>();

  const pushToMap = <T>(map: Map<string, T[]>, key: string, row: T) => {
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  };

  for (const d of detilRows) {
    detilCenters.add(d.normCenter);
    if (d.normId && d.normName) {
      pushToMap(detilByCenterIdName, `${d.normCenter}::${d.normId}::${d.normName}`, d);
      pushToMap(detilByIdName, `${d.normId}::${d.normName}`, d);
    }
    if (d.normId) {
      pushToMap(detilByCenterId, `${d.normCenter}::${d.normId}`, d);
    }
    if (d.normName) {
      pushToMap(detilByCenterName, `${d.normCenter}::${d.normName}`, d);
    }
  }

  // Build multi-tier lookup maps for Data Transfer (Center, ID, and Nama)
  const transferByCenterIdName = new Map<string, DataTransferRow[]>();
  const transferByCenterId = new Map<string, DataTransferRow[]>();
  const transferByCenterName = new Map<string, DataTransferRow[]>();
  const transferByIdName = new Map<string, DataTransferRow[]>();
  const transferNoCenterById = new Map<string, DataTransferRow[]>();
  const transferNoCenterByName = new Map<string, DataTransferRow[]>();

  for (const t of transferRows) {
    if (t.normCenter) {
      if (t.normId && t.normName) {
        pushToMap(transferByCenterIdName, `${t.normCenter}::${t.normId}::${t.normName}`, t);
      }
      if (t.normId) {
        pushToMap(transferByCenterId, `${t.normCenter}::${t.normId}`, t);
      }
      if (t.normName) {
        pushToMap(transferByCenterName, `${t.normCenter}::${t.normName}`, t);
      }
    } else {
      if (t.normId) {
        pushToMap(transferNoCenterById, t.normId, t);
      }
      if (t.normName) {
        pushToMap(transferNoCenterByName, t.normName, t);
      }
    }
    if (t.normId && t.normName) {
      pushToMap(transferByIdName, `${t.normId}::${t.normName}`, t);
    }
  }

  // Group Pendapatan rows per member within each file so multi-loan customers are evaluated cohesively
  const memberGroups = new Map<string, PendapatanMemberRow[]>();
  for (const m of pendapatanMembers) {
    const groupKey = `${m.fileId}::${m.normCenter}::${m.normId || m.normName}::${m.normName}`;
    const group = memberGroups.get(groupKey);
    if (group) {
      group.push(m);
    } else {
      memberGroups.set(groupKey, [m]);
    }
  }

  const findings: FindingItem[] = [];

  for (const memberLoans of memberGroups.values()) {
    const primary = memberLoans[0];
    const centerIdNameHits =
      primary.normId && primary.normName
        ? detilByCenterIdName.get(`${primary.normCenter}::${primary.normId}::${primary.normName}`)
        : undefined;
    const centerIdHits = primary.normId
      ? detilByCenterId.get(`${primary.normCenter}::${primary.normId}`)
      : undefined;
    const centerNameHits = primary.normName
      ? detilByCenterName.get(`${primary.normCenter}::${primary.normName}`)
      : undefined;
    const idNameHits =
      primary.normId && primary.normName
        ? detilByIdName.get(`${primary.normId}::${primary.normName}`)
        : undefined;

    let matchedDetils: DetilTransaksiRow[] | undefined;
    if (centerIdNameHits && centerIdNameHits.length > 0) {
      // Include any same-center, same-name rows whose ID was blank or matches
      const extraSamePerson = (centerNameHits || []).filter(
        (d) => (!d.normId || d.normId === primary.normId) && !centerIdNameHits.includes(d)
      );
      matchedDetils =
        extraSamePerson.length > 0 ? [...centerIdNameHits, ...extraSamePerson] : centerIdNameHits;
    } else if (centerIdHits && centerIdHits.length > 0) {
      matchedDetils = centerIdHits;
    } else if (centerNameHits && centerNameHits.length > 0) {
      matchedDetils = centerNameHits;
    } else if (idNameHits && idNameHits.length > 0) {
      matchedDetils = idNameHits;
    }
    const hasDetilForCenter = detilCenters.has(primary.normCenter);

    // Match against Data Transfer using Center + ID + Nama
    const matchedTransfers =
      (primary.normId && primary.normName
        ? transferByCenterIdName.get(`${primary.normCenter}::${primary.normId}::${primary.normName}`)
        : undefined) ??
      (primary.normId ? transferByCenterId.get(`${primary.normCenter}::${primary.normId}`) : undefined) ??
      (primary.normName
        ? transferByCenterName.get(`${primary.normCenter}::${primary.normName}`)
        : undefined) ??
      (primary.normId && primary.normName
        ? transferByIdName.get(`${primary.normId}::${primary.normName}`)
        : undefined) ??
      (primary.normId ? transferNoCenterById.get(primary.normId) : undefined) ??
      (primary.normName ? transferNoCenterByName.get(primary.normName) : undefined);

    const hasTransferMatch = Boolean(matchedTransfers && matchedTransfers.length > 0);

    // 1. Evaluate Naik PAR with 2-column Detil Transaksi filter (Cicilan & Pencairan ONLY)
    //    AND Data Transfer exclusion:
    // - Ada nominal di Cicilan/Pencairan pada Detil Transaksi -> bukan Naik PAR
    // - Ditemukan pada Data Transfer -> bukan Naik PAR
    // - Tidak ada di Detil Transaksi (Cicilan==0 & Pencairan==0) dan tidak ada di Data Transfer -> Naik PAR
    for (const m of memberLoans) {
      if (m.mgKe - m.mgReal === 1 && m.dept === 0 && m.balance > 0) {
        if (matchedDetils && matchedDetils.length > 0) {
          const hasCicilanOrPencairan = matchedDetils.some(
            (d) => d.cicilan !== 0 || d.pencairan !== 0
          );
          if (hasCicilanOrPencairan || hasTransferMatch) {
            continue;
          }
          findings.push({
            id: m.rowKey,
            fileId: m.fileId,
            fileName: m.fileName,
            noCenter: m.noCenter,
            namaCenter: m.namaCenter,
            hariTanggal: m.hariTanggal,
            namaStaf: m.namaStaf,
            kelompok: m.kelompok,
            noId: m.noId,
            namaNasabah: m.namaNasabah,
            jenis: m.jenis,
            mgKe: m.mgKe,
            mgReal: m.mgReal,
            balance: m.balance,
            dept: m.dept,
            status: 'Naik PAR',
            verifikasiDetail: 'Terverifikasi Detail',
            jumlahOs: m.balance,
            keterangan: existingNotes[m.rowKey] ?? '',
          });
        } else {
          if (hasTransferMatch) {
            continue;
          }
          findings.push({
            id: m.rowKey,
            fileId: m.fileId,
            fileName: m.fileName,
            noCenter: m.noCenter,
            namaCenter: m.namaCenter,
            hariTanggal: m.hariTanggal,
            namaStaf: m.namaStaf,
            kelompok: m.kelompok,
            noId: m.noId,
            namaNasabah: m.namaNasabah,
            jenis: m.jenis,
            mgKe: m.mgKe,
            mgReal: m.mgReal,
            balance: m.balance,
            dept: m.dept,
            status: 'Naik PAR',
            verifikasiDetail: 'Belum Dicek Detail',
            jumlahOs: m.balance,
            keterangan: existingNotes[m.rowKey] ?? '',
          });
        }
      }
    }

    // 2. Evaluate OS Berkurang (already PAR: Ke - Real > 1, and LOANS -> DEPT > 0)
    const parDeptLoans = memberLoans.filter((m) => m.mgKe - m.mgReal > 1 && m.dept > 0);
    if (parDeptLoans.length === 0) continue;

    const otherDepts = memberLoans
      .filter((m) => !(m.mgKe - m.mgReal > 1 && m.dept > 0) && m.dept > 0)
      .map((m) => m.dept);

    let verifiedLoans: PendapatanMemberRow[] = parDeptLoans;

    if (matchedDetils && matchedDetils.length > 0 && parDeptLoans.length > 1) {
      const hasAnyDetilTx = matchedDetils.some(
        (d) => d.pencairan !== 0 || d.dnr !== 0 || d.cicilan !== 0 || d.pokok !== 0
      );

      if (!hasAnyDetilTx) {
        verifiedLoans = [];
      } else {
        const subset = matchLoansToDetilAmounts(parDeptLoans, otherDepts, matchedDetils);
        if (subset && subset.length > 0) {
          verifiedLoans = subset;
        } else {
          // Fallback: keep loans whose DEPT fits within total Pokok/Cicilan recorded
          const maxDetilAmt = Math.max(
            matchedDetils.reduce((a, d) => a + d.pokok, 0),
            matchedDetils.reduce((a, d) => a + d.cicilan, 0)
          );
          const fitting = parDeptLoans.filter((l) => l.dept <= maxDetilAmt + 1);
          verifiedLoans = fitting.length > 0 ? fitting : parDeptLoans;
        }
      }
    } else if (hasDetilForCenter && parDeptLoans.length > 1) {
      verifiedLoans = parDeptLoans;
    }

    if (verifiedLoans.length === 1) {
      const loan = verifiedLoans[0];
      findings.push({
        id: loan.rowKey,
        fileId: loan.fileId,
        fileName: loan.fileName,
        noCenter: loan.noCenter,
        namaCenter: loan.namaCenter,
        hariTanggal: loan.hariTanggal,
        namaStaf: loan.namaStaf,
        kelompok: loan.kelompok,
        noId: loan.noId,
        namaNasabah: loan.namaNasabah,
        jenis: loan.jenis,
        mgKe: loan.mgKe,
        mgReal: loan.mgReal,
        balance: loan.balance,
        dept: loan.dept,
        status: 'OS Berkurang',
        jumlahOs: loan.dept,
        keterangan: existingNotes[loan.rowKey] ?? '',
      });
    } else if (verifiedLoans.length > 1) {
      // Sum DEPT across all qualifying PAR loans for this multi-loan customer
      const first = verifiedLoans[0];
      const totalDept = verifiedLoans.reduce((sum, l) => sum + l.dept, 0);
      const totalBalance = verifiedLoans.reduce((sum, l) => sum + l.balance, 0);
      const combinedJenis = Array.from(
        new Set(verifiedLoans.map((l) => l.jenis).filter(Boolean))
      ).join(' + ');
      const worstGapLoan = verifiedLoans.reduce((best, cur) =>
        cur.mgKe - cur.mgReal > best.mgKe - best.mgReal ? cur : best
      );
      const consolidatedId = `${first.fileId}-os-${first.normCenter}-${first.normId || first.normName}`;

      findings.push({
        id: consolidatedId,
        fileId: first.fileId,
        fileName: first.fileName,
        noCenter: first.noCenter,
        namaCenter: first.namaCenter,
        hariTanggal: first.hariTanggal,
        namaStaf: first.namaStaf,
        kelompok: first.kelompok,
        noId: first.noId,
        namaNasabah: first.namaNasabah,
        jenis: combinedJenis,
        mgKe: worstGapLoan.mgKe,
        mgReal: worstGapLoan.mgReal,
        balance: totalBalance,
        dept: totalDept,
        status: 'OS Berkurang',
        jumlahOs: totalDept,
        keterangan: existingNotes[consolidatedId] ?? '',
      });
    }
  }

  return findings;
}

/**
 * Build a clean WhatsApp/message-ready recap following the exact PENURUNAN PAR & PENAMBAHAN PAR BARU format.
 * Rows with checkedTransfers[id] === true are excluded from active recap totals and line items.
 */
export function buildRecapText(
  items: FindingItem[],
  checkedTransfers: Record<string, boolean> = {}
): string {
  if (items.length === 0) return '';

  const penurunanItems = items.filter(
    (item) => item.status === 'OS Berkurang' && !checkedTransfers[item.id]
  );
  const naikParItems = items.filter(
    (item) => item.status === 'Naik PAR' && !checkedTransfers[item.id]
  );

  const totalPenurunanOs = penurunanItems.reduce((sum, item) => sum + item.jumlahOs, 0);
  const totalNaikParOs = naikParItems.reduce((sum, item) => sum + item.jumlahOs, 0);

  const formatRecapRow = (row: FindingItem, idx: number): string => {
    const staf =
      row.namaStaf && row.namaStaf !== 'Tidak Terdeteksi' && row.namaStaf !== '-'
        ? ` ${row.namaStaf}`
        : '';
    const ket = row.keterangan.trim();
    const ketSuffix = ket ? ` - (${ket})` : '';
    return `${idx + 1}. ${row.namaNasabah}${staf} — ${formatRupiah(row.jumlahOs)}${ketSuffix}`;
  };

  const lines: string[] = [];

  lines.push('PENURUNAN PAR');
  lines.push(`TOTAL = ${penurunanItems.length} AGT`);
  lines.push(`NOMINAL : ${formatRupiah(totalPenurunanOs)}`);
  penurunanItems.forEach((row, idx) => {
    lines.push(formatRecapRow(row, idx));
  });

  lines.push('');

  lines.push('PENAMBAHAN PAR BARU');
  lines.push(`TOTAL = ${naikParItems.length} AGT`);
  lines.push(`OUTSTANDING : ${formatRupiah(totalNaikParOs)}`);
  naikParItems.forEach((row, idx) => {
    lines.push(formatRecapRow(row, idx));
  });

  return lines.join('\n').trim();
}

export function exportToExcel(
  items: FindingItem[],
  checkedTransfers: Record<string, boolean> = {},
  filePrefix = 'Rekap_PAR_OS_KOMIDA'
): void {
  const rows = items.map((item, index) => ({
    No: index + 1,
    'ID Nasabah': item.noId || '-',
    'Nama Nasabah': item.namaNasabah,
    'Jenis Pinjaman': item.jenis || '-',
    'No Center': item.noCenter,
    'Nama Center': item.namaCenter || '-',
    'Hari / Tanggal': item.hariTanggal,
    'Nama Staf': item.namaStaf,
    'MG Ke': item.mgKe,
    'MG Real': item.mgReal,
    Status: item.status,
    'Verifikasi Detail': item.verifikasiDetail || '-',
    'Verifikasi Transfer': checkedTransfers[item.id] ? 'Terverifikasi Transfer' : '-',
    'Jumlah OS (Rp)': item.jumlahOs,
    'Balance Pinjaman (Rp)': item.balance,
    'Dept Pokok (Rp)': item.dept,
    'Keterangan Manual': item.keterangan.trim(),
    'Nama File PDF': item.fileName,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 26 },
    { wch: 14 },
    { wch: 11 },
    { wch: 20 },
    { wch: 24 },
    { wch: 18 },
    { wch: 8 },
    { wch: 8 },
    { wch: 14 },
    { wch: 20 },
    { wch: 22 },
    { wch: 18 },
    { wch: 20 },
    { wch: 16 },
    { wch: 30 },
    { wch: 28 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Temuan PAR & OS');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${filePrefix}_${dateStamp}.xlsx`);
}

export function exportToCsv(
  items: FindingItem[],
  checkedTransfers: Record<string, boolean> = {},
  filePrefix = 'Rekap_PAR_OS_KOMIDA'
): void {
  const headers = [
    'No',
    'ID Nasabah',
    'Nama Nasabah',
    'Jenis Pinjaman',
    'No Center',
    'Nama Center',
    'Hari / Tanggal',
    'Nama Staf',
    'MG Ke',
    'MG Real',
    'Status',
    'Verifikasi Detail',
    'Verifikasi Transfer',
    'Jumlah OS',
    'Balance Pinjaman',
    'Dept Pokok',
    'Keterangan Manual',
    'Nama File PDF',
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.map(escapeCsv).join(',')];
  items.forEach((item, index) => {
    lines.push(
      [
        index + 1,
        item.noId || '-',
        item.namaNasabah,
        item.jenis || '-',
        item.noCenter,
        item.namaCenter || '-',
        item.hariTanggal,
        item.namaStaf,
        item.mgKe,
        item.mgReal,
        item.status,
        item.verifikasiDetail || '-',
        checkedTransfers[item.id] ? 'Terverifikasi Transfer' : '-',
        item.jumlahOs,
        item.balance,
        item.dept,
        item.keterangan.trim(),
        item.fileName,
      ]
        .map(escapeCsv)
        .join(',')
    );
  });

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filePrefix}_${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function cleanKelompokValue(rawKelompok: string): string {
  const trimmed = (rawKelompok || '').trim();
  if (!trimmed || trimmed === '-') return '';
  return trimmed.replace(/^KELOMPOK\s*[-–:]?\s*/i, '').trim();
}

/**
 * Export Data Transfer Excel file matching the exact DATA TRANSFER.xlsx column layout
 * so the downloaded file can be directly re-uploaded into the Data Transfer slot.
 * Merges any previously uploaded Data Transfer rows with newly checked Transfer rows,
 * deduplicating by normalized Center + right-to-left normalized ID.
 */
export function exportDataTransferExcel(
  items: FindingItem[],
  checkedTransfers: Record<string, boolean>,
  existingTransferRows: DataTransferRow[],
  filePrefix = 'DATA_TRANSFER'
): void {
  const headers = [
    'Nama Anggota',
    'ID',
    'Center',
    'Kelompok',
    'Nominal Cash',
    'Nominal TF',
    'Keterangan',
    'Staff',
  ];

  type TransferExportRow = {
    'Nama Anggota': string;
    ID: string;
    Center: string;
    Kelompok: string;
    'Nominal Cash': number;
    'Nominal TF': number;
    Keterangan: string;
    Staff: string;
  };

  const rows: TransferExportRow[] = [];
  const seenKeys = new Set<string>();

  const buildDedupKey = (center: string, id: string, name: string): string => {
    const nc = center && center !== '-' ? normalizeCenter(center) : '';
    const nid = normalizeMemberId(id);
    if (nid) return `${nc}::ID::${nid}`;
    return `${nc}::NAME::${normalizeName(name)}`;
  };

  for (const t of existingTransferRows) {
    const key = buildDedupKey(t.noCenter, t.noId, t.namaNasabah);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    rows.push({
      'Nama Anggota': t.namaNasabah,
      ID: t.noId || '',
      Center: t.noCenter && t.noCenter !== '-' ? t.noCenter : '',
      Kelompok: cleanKelompokValue(t.kelompok),
      'Nominal Cash': t.nominalCash,
      'Nominal TF': t.nominalTf,
      Keterangan: t.keterangan.trim() || 'TRANSFER',
      Staff: t.namaStaf && t.namaStaf !== '-' && t.namaStaf !== 'Tidak Terdeteksi' ? t.namaStaf : '',
    });
  }

  for (const item of items) {
    if (!checkedTransfers[item.id]) continue;
    const key = buildDedupKey(item.noCenter, item.noId, item.namaNasabah);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    rows.push({
      'Nama Anggota': item.namaNasabah,
      ID: item.noId || '',
      Center: item.noCenter && item.noCenter !== '-' ? item.noCenter : '',
      Kelompok: cleanKelompokValue(item.kelompok),
      'Nominal Cash': 0,
      'Nominal TF': item.jumlahOs,
      Keterangan: item.keterangan.trim() || 'TRANSFER',
      Staff:
        item.namaStaf && item.namaStaf !== '-' && item.namaStaf !== 'Tidak Terdeteksi'
          ? item.namaStaf
          : '',
    });
  }

  const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
  worksheet['!cols'] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 10 },
    { wch: 11 },
    { wch: 15 },
    { wch: 15 },
    { wch: 26 },
    { wch: 20 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Transfer');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${filePrefix}_${dateStamp}.xlsx`);
}

