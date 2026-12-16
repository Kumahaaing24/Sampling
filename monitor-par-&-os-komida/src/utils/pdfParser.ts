import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  DetilTransaksiRow,
  ParsedDetilTransaksiFile,
  ParsedPendapatanFile,
  PendapatanMemberRow,
  ReportKind,
} from '../types/report';
import {
  normalizeCenter,
  normalizeMemberId,
  normalizeName,
  parseAmount,
  parseStrictInt,
} from './formatters';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfToken {
  text: string;
  x: number;
  xEnd: number;
  y: number;
  height: number;
}

interface PdfRow {
  y: number;
  tokens: PdfToken[];
  fullText: string;
}

interface ColumnInterval {
  key: string;
  xStart: number;
  xEnd: number;
  center: number;
}

interface HeaderCol {
  label: string;
  upper: string;
  x: number;
  xEnd: number;
  y: number;
  center: number;
}

interface PendapatanLayout {
  id: ColumnInterval | null;
  nasabah: ColumnInterval;
  ke: ColumnInterval;
  real: ColumnInterval;
  jenis: ColumnInterval | null;
  balance: ColumnInterval;
  dept: ColumnInterval;
  headerBottomY: number;
}

interface DetilTransaksiLayout {
  center: ColumnInterval | null;
  clientId: ColumnInterval;
  nama: ColumnInterval;
  pencairan: ColumnInterval;
  dnr: ColumnInterval | null;
  cicilan: ColumnInterval;
  pokok: ColumnInterval | null;
  headerBottomY: number;
}

export class IrrelevantPdfError extends Error {
  constructor(
    message = 'File bukan laporan Review Pendapatan Center maupun Detil Transaksi Center.'
  ) {
    super(message);
    this.name = 'IrrelevantPdfError';
  }
}

function splitSpacedItem(
  str: string,
  x: number,
  width: number,
  y: number,
  height: number
): PdfToken[] {
  const normalized = str.replace(/\u00a0/g, ' ');
  if (!/\S/.test(normalized)) return [];

  // Split single-space combined Client ID + Nama tokens (e.g. "AGT/332/002/003-001480 YESTI MAWAR WATI")
  const clientNameSingleSpace = normalized
    .trim()
    .match(/^((?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*-\s*\d{4,8})\s+([A-Za-z].*)$/i);
  if (clientNameSingleSpace && !/\S\s{2,}\S/.test(normalized)) {
    const trimmed = normalized.trim();
    const totalLen = Math.max(normalized.length, 1);
    const leadingSpaces = normalized.length - normalized.trimStart().length;
    const estWidth = Math.max(width || 0, trimmed.length * 3.2);
    const startX = x + (leadingSpaces / totalLen) * estWidth;
    const idLen = clientNameSingleSpace[1].length;
    const nameOffset = trimmed.indexOf(clientNameSingleSpace[2], idLen);
    const idWidth = (idLen / Math.max(trimmed.length, 1)) * estWidth;
    const nameStartX = startX + (nameOffset / Math.max(trimmed.length, 1)) * estWidth;
    const nameWidth =
      (clientNameSingleSpace[2].length / Math.max(trimmed.length, 1)) * estWidth;

    return [
      {
        text: clientNameSingleSpace[1].trim(),
        x: startX,
        xEnd: startX + Math.max(idWidth, 2),
        y,
        height,
      },
      {
        text: clientNameSingleSpace[2].trim(),
        x: nameStartX,
        xEnd: nameStartX + Math.max(nameWidth, 2),
        y,
        height,
      },
    ];
  }

  if (!/\S\s{2,}\S/.test(normalized)) {
    const trimmed = normalized.trim();
    const totalLen = Math.max(normalized.length, 1);
    const leadingSpaces = normalized.length - normalized.trimStart().length;
    const estWidth = Math.max(width || 0, trimmed.length * 3.2);
    const startX = x + (leadingSpaces / totalLen) * estWidth;
    const tokWidth = (trimmed.length / totalLen) * estWidth;
    return [
      {
        text: trimmed,
        x: startX,
        xEnd: startX + Math.max(tokWidth, 2),
        y,
        height,
      },
    ];
  }

  const tokens: PdfToken[] = [];
  const totalLen = Math.max(normalized.length, 1);
  const fullWidth = Math.max(width || 0, normalized.length * 3.2);
  const regex = /\S+(?: \S+)*/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalized)) !== null) {
    const chunk = match[0];
    const startRatio = match.index / totalLen;
    const endRatio = (match.index + chunk.length) / totalLen;
    const tokX = x + startRatio * fullWidth;
    const tokXEnd = x + endRatio * fullWidth;
    tokens.push({
      text: chunk,
      x: tokX,
      xEnd: Math.max(tokXEnd, tokX + 2),
      y,
      height,
    });
  }

  return tokens;
}

function mergeKerningTokens(tokens: PdfToken[], maxGap = 1.2): PdfToken[] {
  if (tokens.length === 0) return [];
  const merged: PdfToken[] = [{ ...tokens[0] }];
  const clientIdEndPattern = /(?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*-\s*\d{4,8}$/i;
  const completeNumPattern = /^[-(]?[\d.,]+\)?-?$/;

  for (let i = 1; i < tokens.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = tokens[i];
    const gap = curr.x - prev.xEnd;

    // Never fuse a Client ID token with an alphabetic Name token, or two adjacent numeric/dash columns
    const prevIsClientId = clientIdEndPattern.test(prev.text) || /^\d{2,5}-\d{4,8}$/.test(prev.text);
    const currStartsAlpha = /^[A-Za-z]/.test(curr.text);
    if (prevIsClientId && currStartsAlpha && gap > 0.2) {
      merged.push({ ...curr });
      continue;
    }

    const prevIsCompleteNum = completeNumPattern.test(prev.text) || prev.text === '-';
    const currIsNumOrDash = /^[-(]?\d|^-$/.test(curr.text);
    if (
      prevIsCompleteNum &&
      currIsNumOrDash &&
      gap > 0.45 &&
      !(prev.text === '-' && /^\d/.test(curr.text) && gap <= 0.8)
    ) {
      merged.push({ ...curr });
      continue;
    }

    if (gap <= maxGap) {
      prev.text = gap <= 0.7 ? `${prev.text}${curr.text}` : `${prev.text} ${curr.text}`;
      prev.xEnd = Math.max(prev.xEnd, curr.xEnd);
      prev.height = Math.max(prev.height, curr.height);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function groupItemsIntoRows(
  rawItems: Array<{ str: string; transform: number[]; width: number; height: number }>
): PdfRow[] {
  const tokens: PdfToken[] = [];

  for (const item of rawItems) {
    const x = item.transform[4];
    const y = item.transform[5];
    const width = item.width || 0;
    const height = Math.abs(item.height || item.transform[3] || 9);
    const split = splitSpacedItem(item.str, x, width, y, height);
    tokens.push(...split);
  }

  tokens.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 1.8) return b.y - a.y;
    return a.x - b.x;
  });

  // Strict fixed-anchor Y clustering (no moving-average centroid drift)
  const clusters: Array<{ anchorY: number; minY: number; maxY: number; tokens: PdfToken[] }> = [];
  for (const token of tokens) {
    const last = clusters[clusters.length - 1];
    const tolerance = Math.min(2.6, Math.max(1.8, token.height * 0.28));
    if (
      last &&
      Math.abs(last.anchorY - token.y) <= tolerance &&
      Math.max(last.maxY, token.y) - Math.min(last.minY, token.y) <= 2.9
    ) {
      last.tokens.push(token);
      last.minY = Math.min(last.minY, token.y);
      last.maxY = Math.max(last.maxY, token.y);
    } else {
      clusters.push({
        anchorY: token.y,
        minY: token.y,
        maxY: token.y,
        tokens: [token],
      });
    }
  }

  return clusters.map((cluster) => {
    const sortedTokens = mergeKerningTokens(
      cluster.tokens.slice().sort((a, b) => a.x - b.x),
      1.1
    );
    const fullText = sortedTokens.map((t) => t.text).join(' ').replace(/\s+/g, ' ').trim();
    return {
      y: cluster.anchorY,
      tokens: sortedTokens,
      fullText,
    };
  });
}

/**
 * Extract No Center fallback from filenames like:
 * - pendapatan_332_011397_2026_065_2026-12-14.pdf -> 065
 * - detil_332_011397_2023_002_2026-12-14.pdf -> 002 (never 2023 or 2026 or 332)
 */
function extractCenterFromFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, '');

  // Split by underscore ONLY so hyphenated date "2026-12-14" stays intact as a single trailing token
  const parts = base.split('_').filter(Boolean);
  if (parts.length >= 3 && /^(?:pendapatan|detil|detail)/i.test(parts[0])) {
    const lastPart = parts[parts.length - 1];
    const secondLast = parts[parts.length - 2];

    if (
      /\d{4}[-]\d{2}[-]\d{2}|\d{8}|\d{2}[-]\d{2}[-]\d{4}/.test(lastPart) &&
      /^\d{1,5}$/.test(secondLast) &&
      !/^(?:19|20)\d{2}$/.test(secondLast)
    ) {
      return secondLast;
    }

    // Also look for <tahun>_<noCenter>_<tanggal>
    for (let i = 1; i < parts.length - 1; i++) {
      if (/^(?:19|20)\d{2}$/.test(parts[i]) && /^\d{1,5}$/.test(parts[i + 1])) {
        if (!/^(?:19|20)\d{2}$/.test(parts[i + 1])) {
          return parts[i + 1];
        }
      }
    }
  }

  const explicitCtr = base.match(/(?:center|ctr)[_\-\s]*(\d{1,5})/i);
  if (explicitCtr) return explicitCtr[1];

  return '-';
}

function extractHeaderMetadata(
  allPagesRows: PdfRow[][],
  fileName: string
): {
  noCenter: string;
  namaCenter: string;
  hariTanggal: string;
  namaStaf: string;
} {
  let noCenter = '';
  let namaCenter = '';
  let hariTanggal = '';
  let namaStaf = '';

  const firstPageRows = allPagesRows[0] || [];
  const headerRows = firstPageRows.slice(0, Math.min(firstPageRows.length, 50));

  // Include footer rows from page 1 and last page (Detil Transaksi often puts center/officer in header or footer)
  const footerRows: PdfRow[] = [];
  if (firstPageRows.length > 0) {
    footerRows.push(...firstPageRows.slice(Math.max(0, firstPageRows.length - 15)));
  }
  if (allPagesRows.length > 1) {
    const lastPage = allPagesRows[allPagesRows.length - 1];
    footerRows.push(...lastPage.slice(Math.max(0, lastPage.length - 15)));
  }

  const headerAndFooterRows = [...headerRows, ...footerRows];

  // Pass 1: Explicit labeled fields ("Center :", "Hari/Tanggal :", "Loan Officer :")
  for (const row of headerAndFooterRows) {
    const line = row.fullText;

    if (!noCenter) {
      const explicitCenter = line.match(
        /\b(?:No\.?\s*)?Center\s*:\s*(\d{1,5})(?:\s*[-–]\s*([A-Za-z0-9\s.'\/()]+?))?(?=\s+(?:Hari|Tanggal|Loan\s*Officer|Cabang|Branch|Jam|Waktu|Hal|Page)\s*:|$)/i
      );
      if (explicitCenter && explicitCenter[1]) {
        noCenter = explicitCenter[1].trim();
        if (explicitCenter[2]) {
          namaCenter = explicitCenter[2].replace(/^[-–\s]+|[-–\s]+$/g, '').trim();
        }
      }
    }

    if (!hariTanggal) {
      const dateMatch = line.match(
        /Hari\s*\/?\s*Tanggal\s*:\s*(.+?)(?=\s+(?:Loan\s*Officer|Jam|Waktu|Center|Hal|Page|Cabang|Branch)\s*:|$)/i
      );
      if (dateMatch && dateMatch[1]) {
        hariTanggal = dateMatch[1].replace(/\s+/g, ' ').trim();
      } else {
        const altDateMatch = line.match(
          /\bTanggal\s*:\s*(.+?)(?=\s+(?:Loan\s*Officer|Jam|Waktu|Center|Hal|Page|Cabang|Branch)\s*:|$)/i
        );
        if (altDateMatch && altDateMatch[1]) {
          hariTanggal = altDateMatch[1].replace(/\s+/g, ' ').trim();
        }
      }
    }

    if (!namaStaf) {
      const loMatch = line.match(
        /Loan\s*Officer\s*:\s*(.+?)(?=\s+(?:Hari\s*\/?\s*Tanggal|Tanggal|Jam|Waktu|Center|Hal|Page|Cabang|Branch)\s*:|$)/i
      );
      if (loMatch && loMatch[1]) {
        const rawLo = loMatch[1].trim();
        const withoutCode = rawLo.replace(
          /^(?:\S*\d\S*(?:\s*\/\s*\S*\d\S*)?)(?:\s*[-–:]\s*|\s+)/,
          ''
        );
        const cleaned = withoutCode
          .replace(/^[-–:\s]+|[-–:\s]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        namaStaf = cleaned || rawLo.replace(/^[-–:\s]+|[-–:\s]+$/g, '').trim();
      }
    }
  }

  // Pass 2A: Compound header/footer lines used in DETIL TRANSAKSI CENTER
  // Priority: match officer-bearing lines BEFORE generic "NNN - TEXT" lines so "332 - BATULICIN" never shadows "147 - 014169/2026 - Dahlia - BATULICIN"
  if (!noCenter) {
    for (const row of headerAndFooterRows) {
      const line = row.fullText;
      if (/^KELOMPOK\s*[-–:]/i.test(line)) continue;
      if (/[A-Z]{2,5}\/\d+\/\d+\/\d+\s*-\s*\d+/i.test(line)) continue;

      // Pattern A: "<cabang 332> - <officerID 014169/2026> - <center 147>"
      const branchOfficerCenter = line.match(
        /\b\d{2,4}\s*[-–]\s*\d{4,8}\s*\/\s*\d{4}\s*[-–]\s*(\d{1,5})\b/
      );
      if (branchOfficerCenter && branchOfficerCenter[1]) {
        noCenter = branchOfficerCenter[1].trim();
        break;
      }

      // Pattern B: "<center 147> - <officerID 014169/2026> - <nama staf> - <cabang>"
      const centerOfficerBranch = line.match(
        /\b(\d{1,5})\s*[-–]\s*\d{4,8}\s*\/\s*\d{4}\b(?:\s*[-–]\s*([A-Za-z][A-Za-z\s.']+?))?(?=\s*[-–]\s*[A-Z]+|$)/
      );
      if (centerOfficerBranch && centerOfficerBranch[1]) {
        noCenter = centerOfficerBranch[1].trim();
        if (!namaStaf && centerOfficerBranch[2]) {
          namaStaf = centerOfficerBranch[2].replace(/^[-–:\s]+|[-–:\s]+$/g, '').trim();
        }
        break;
      }
    }
  }

  // Pass 2B: Standalone "147 - DATAR LAGA JAYA" (ignoring Cabang/Koperasi/Title lines)
  const fileParts = fileName.replace(/\.pdf$/i, '').split('_').filter(Boolean);
  const fileBranchCode =
    fileParts.length >= 4 && /^(?:pendapatan|detil|detail)/i.test(fileParts[0]) && /^\d{2,4}$/.test(fileParts[1])
      ? fileParts[1].replace(/^0+(?=\d)/, '')
      : '';

  if (!noCenter) {
    for (const row of headerAndFooterRows) {
      const line = row.fullText;
      if (/^KELOMPOK\s*[-–:]/i.test(line)) continue;
      if (/[A-Z]{2,5}\/\d+\/\d+\/\d+\s*-\s*\d+/i.test(line)) continue;
      if (
        /\b(Cabang|Branch|Loan\s*Officer|Hari\s*\/?\s*Tanggal|Tanggal|REVIEW\s+PENDAPATAN|DETIL\s+TRANSAKSI|DETAIL\s+TRANSAKSI|KOPERASI|KOMIDA|MITRA\s+DHUAFA)\b/i.test(
          line
        )
      ) {
        continue;
      }
      const standaloneCenter = line.match(/\b(\d{1,5})\s*[-–]\s*([A-Z][A-Z0-9\s.'\/()]{1,40})\b/);
      if (standaloneCenter && standaloneCenter[1]) {
        const candidateCenter = standaloneCenter[1].trim();
        const candidateNorm = candidateCenter.replace(/^0+(?=\d)/, '');
        const candidateName = standaloneCenter[2].trim();
        if (
          !/^\d{1,4}$/.test(candidateName) &&
          !/^CABANG\b/i.test(candidateName) &&
          (!fileBranchCode || candidateNorm !== fileBranchCode)
        ) {
          noCenter = candidateCenter;
          namaCenter = candidateName;
          break;
        }
      }
    }
  }

  // Pass 3: Filename fallback (ignoring years like 2023/2026)
  if (!noCenter || noCenter === '-') {
    noCenter = extractCenterFromFileName(fileName);
  }

  if (!hariTanggal) hariTanggal = 'Tidak Terdeteksi';
  if (!namaStaf) namaStaf = 'Tidak Terdeteksi';

  return { noCenter, namaCenter, hariTanggal, namaStaf };
}

function findDataGutterBoundary(
  leftCol: HeaderCol,
  rightCol: HeaderCol,
  dataRows: PdfRow[],
  textColPattern = /NASABAH|NAMA|CLIENT/
): number {
  const headerMid = (leftCol.xEnd + rightCol.x) / 2;
  const searchMin = Math.min(leftCol.x, headerMid - 20);
  const searchMax = Math.max(rightCol.xEnd, headerMid + 20);

  const intervals: Array<{ start: number; end: number }> = [];
  for (const row of dataRows) {
    const upper = row.fullText.toUpperCase();
    if (
      /^(KELOMPOK|TOTAL|SUB\s*TOTAL|JUMLAH|GRAND\s+TOTAL)/.test(upper) ||
      /TOTAL\s+CENTER/.test(upper)
    ) {
      continue;
    }
    for (const tok of row.tokens) {
      if (tok.xEnd >= searchMin && tok.x <= searchMax) {
        intervals.push({ start: tok.x, end: tok.xEnd });
      }
    }
  }

  if (intervals.length === 0) return headerMid;

  intervals.sort((a, b) => a.start - b.start);

  const isTextLeftCol = textColPattern.test(leftCol.upper);
  const mergeGap = isTextLeftCol ? 3.5 : 0.8;
  const minGutterWidth = isTextLeftCol ? 3.5 : 1.5;

  const occupied: Array<{ start: number; end: number }> = [];
  for (const iv of intervals) {
    const prev = occupied[occupied.length - 1];
    if (prev && iv.start <= prev.end + mergeGap) {
      prev.end = Math.max(prev.end, iv.end);
    } else {
      occupied.push({ ...iv });
    }
  }

  if (occupied.length < 2) {
    const only = occupied[0];
    if (only) {
      const onlyCenter = (only.start + only.end) / 2;
      const closerToRight =
        Math.abs(onlyCenter - rightCol.center) < Math.abs(onlyCenter - leftCol.center);
      if (closerToRight && only.start > leftCol.x) {
        return Math.max(leftCol.x - 4, Math.min(only.start - 1.5, rightCol.x - 1));
      }
      if (!closerToRight && only.end < rightCol.xEnd) {
        return Math.min(rightCol.xEnd + 4, Math.max(only.end + 1.5, leftCol.xEnd + 1));
      }
    }
    return headerMid;
  }

  let bestGapMid = headerMid;
  let bestScore = -Infinity;

  for (let i = 0; i < occupied.length - 1; i++) {
    const gapStart = occupied[i].end;
    const gapEnd = occupied[i + 1].start;
    const gapWidth = gapEnd - gapStart;
    if (gapWidth < minGutterWidth) continue;

    const gapMid = !isTextLeftCol && gapWidth > 14
      ? gapStart + gapWidth * 0.34
      : (gapStart + gapEnd) / 2;
    if (gapMid <= leftCol.x - 8 || gapMid >= rightCol.xEnd + 8) continue;

    const distPenalty = Math.abs(gapMid - headerMid) * 0.35;
    const score = gapWidth - distPenalty;
    if (score > bestScore) {
      bestScore = score;
      bestGapMid = gapMid;
    }
  }

  return bestGapMid;
}

function splitBandTokensToWordCols(bandRows: PdfRow[]): HeaderCol[] {
  const bandTokens: PdfToken[] = [];
  for (const r of bandRows) {
    const merged = mergeKerningTokens(r.tokens, 2.4);
    bandTokens.push(...merged);
  }

  const wordTokens: HeaderCol[] = [];
  for (const t of bandTokens) {
    const parts = t.text.split(/\s+/).filter(Boolean);
    if (parts.length <= 1) {
      wordTokens.push({
        label: t.text,
        upper: t.text.toUpperCase(),
        x: t.x,
        xEnd: t.xEnd,
        y: t.y,
        center: (t.x + t.xEnd) / 2,
      });
    } else {
      const totalChars = Math.max(t.text.length, 1);
      const totalWidth = Math.max(t.xEnd - t.x, totalChars * 3.2);
      let cursor = 0;
      for (const part of parts) {
        const idx = t.text.indexOf(part, cursor);
        const px = t.x + (idx / totalChars) * totalWidth;
        const pxEnd = t.x + ((idx + part.length) / totalChars) * totalWidth;
        wordTokens.push({
          label: part,
          upper: part.toUpperCase(),
          x: px,
          xEnd: Math.max(pxEnd, px + 2),
          y: t.y,
          center: (px + Math.max(pxEnd, px + 2)) / 2,
        });
        cursor = idx + part.length;
      }
    }
  }
  return wordTokens;
}

function deduplicateStackedHeaders(rawLeafCols: HeaderCol[]): HeaderCol[] {
  const leafCols: HeaderCol[] = [];
  for (const col of rawLeafCols) {
    const stackedMatch = leafCols.find((existing) => {
      if (Math.abs(existing.y - col.y) <= 4) return false;
      const horizOverlap = Math.min(existing.xEnd, col.xEnd) - Math.max(existing.x, col.x);
      return horizOverlap >= -3 && Math.abs(existing.center - col.center) < 12;
    });
    if (stackedMatch) {
      stackedMatch.x = Math.min(stackedMatch.x, col.x);
      stackedMatch.xEnd = Math.max(stackedMatch.xEnd, col.xEnd);
      stackedMatch.center = (stackedMatch.x + stackedMatch.xEnd) / 2;
      if (!stackedMatch.upper.includes(col.upper)) {
        stackedMatch.upper = `${stackedMatch.upper} ${col.upper}`;
        stackedMatch.label = `${stackedMatch.label} ${col.label}`;
      }
    } else {
      leafCols.push({ ...col });
    }
  }
  leafCols.sort((a, b) => a.x - b.x);
  return leafCols;
}

function getTextInColumn(tokens: PdfToken[], col: ColumnInterval, align: 'left' | 'right'): string {
  const matched = tokens.filter((t) => {
    const center = (t.x + t.xEnd) / 2;
    if (align === 'left') {
      return (
        (t.x >= col.xStart - 2 && t.x < col.xEnd) ||
        (center >= col.xStart && center < col.xEnd)
      );
    }
    return center >= col.xStart && center < col.xEnd;
  });

  if (matched.length === 0) return '';
  return matched
    .sort((a, b) => a.x - b.x)
    .map((t) => t.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ============================================================================
 * PART 1: REVIEW PENDAPATAN CENTER PARSER (Dual-Mode + Multi-Pinjaman)
 * ============================================================================ */

function detectPendapatanLayout(rows: PdfRow[]): PendapatanLayout | null {
  let bestAnchorIdx = -1;
  let bestAnchorScore = 0;

  for (let i = 0; i < rows.length; i++) {
    const rowY = rows[i].y;
    if (/^\s*(?:\d{1,3}\s+)?\d{5,8}\s+[A-Z]/.test(rows[i].fullText.toUpperCase())) {
      continue;
    }

    const nearbyText = rows
      .filter((r) => Math.abs(r.y - rowY) <= 55)
      .map((r) => r.fullText.toUpperCase())
      .join(' ');

    let score = 0;
    if (/\bNASABAH\b/.test(nearbyText)) score += 2;
    if (/\bKE\b/.test(nearbyText)) score += 2;
    if (/\bREAL\b/.test(nearbyText)) score += 2;
    if (/\bLOANS?\b/.test(nearbyText)) score += 2;
    if (/\bBAL(ANCE)?\b/.test(nearbyText)) score += 2;
    if (/\bDEPT\b/.test(nearbyText)) score += 2;
    if (/\bAMOUNT\b/.test(nearbyText)) score += 1;
    if (/\bJENIS\b/.test(nearbyText)) score += 1;

    if (score > bestAnchorScore) {
      bestAnchorScore = score;
      bestAnchorIdx = i;
    }
  }

  if (bestAnchorIdx === -1 || bestAnchorScore < 6) return null;

  const anchorY = rows[bestAnchorIdx].y;
  const bandRows = rows.filter((r) => Math.abs(r.y - anchorY) <= 34);
  const filteredBandRows = bandRows.filter((r) => {
    const u = r.fullText.toUpperCase();
    if (/^KELOMPOK\s*[-–:]/.test(u)) return false;
    if (/^(?:\d{1,3}\s+)?\d{5,8}\s+[A-Z]/.test(u)) return false;
    if (
      /(?:CABANG|CENTER|HARI\s*\/?\s*TANGGAL|LOAN\s*OFFICER|HALAMAN|PAGE)\s*:/i.test(u) ||
      /REVIEW\s+PENDAPATAN|KOPERASI\s+MITRA\s+DHUAFA/i.test(u)
    ) {
      return false;
    }
    return true;
  });

  if (filteredBandRows.length === 0) return null;

  const headerBottomY = Math.min(...filteredBandRows.map((r) => r.y));
  const dataSampleRows = rows.filter((r) => r.y < headerBottomY - 2).slice(0, 35);
  const rawWordTokens = splitBandTokensToWordCols(filteredBandRows);

  // Merge "NO" + "ID" on the same row so "NO ID" stays a single column header
  const wordTokens: HeaderCol[] = [];
  const sortedBandWords = rawWordTokens
    .slice()
    .sort((a, b) => (Math.abs(a.y - b.y) <= 3 ? a.x - b.x : b.y - a.y));
  for (let i = 0; i < sortedBandWords.length; i++) {
    const curr = sortedBandWords[i];
    const next = sortedBandWords[i + 1];
    if (
      /^NO\.?$/.test(curr.upper) &&
      next &&
      /^ID\.?$/.test(next.upper) &&
      Math.abs(curr.y - next.y) <= 3 &&
      next.x - curr.xEnd < 14
    ) {
      const x = Math.min(curr.x, next.x);
      const xEnd = Math.max(curr.xEnd, next.xEnd);
      wordTokens.push({
        label: `${curr.label} ${next.label}`,
        upper: 'NO ID',
        x,
        xEnd,
        y: curr.y,
        center: (x + xEnd) / 2,
      });
      i += 1;
    } else {
      wordTokens.push(curr);
    }
  }

  const isParentGroupWord = (u: string) =>
    /^(MG|LOANS?|SIMPANAN|SIMP\.?|SAVINGS?|TABUNGAN|WAJIB|SUKARELA|PENSIUN|HARI|RAYA|QURBAN|PENDIDIKAN)$/.test(
      u
    );

  const loansParent = wordTokens.find((t) => /^LOANS?$/.test(t.upper));
  const simpananParent = wordTokens
    .filter((t) => /^(SIMPANAN|SIMP\.?|SAVINGS?|TABUNGAN|WAJIB|SUKARELA|PENSIUN)$/.test(t.upper))
    .sort((a, b) => a.x - b.x)[0];

  const rawLeafCols = wordTokens
    .filter((t) => !isParentGroupWord(t.upper))
    .sort((a, b) => a.x - b.x);

  const leafCols = deduplicateStackedHeaders(rawLeafCols);

  const nasabahCol = leafCols.find((c) => /NASABAH|^NAMA$/i.test(c.upper));
  const idCol = leafCols.find(
    (c) =>
      (/^(?:NO\.?\s*)?ID$/i.test(c.upper) || /ID\s*NASABAH/i.test(c.upper)) &&
      (!nasabahCol || c.x < nasabahCol.x)
  );
  const keCol = leafCols.find(
    (c) => /^KE\.?$/.test(c.upper) && (!nasabahCol || c.x > nasabahCol.x)
  );
  const realCol = leafCols.find(
    (c) => /^REAL\.?$/.test(c.upper) && (!keCol || c.x > keCol.x)
  );

  if (!nasabahCol || !keCol || !realCol) {
    return null;
  }

  const postRealCols = leafCols.filter((c) => c.x > realCol.x + 1);
  const loansBalanceCol = postRealCols.find((c) => /^BAL(ANCE)?\.?$/.test(c.upper));
  if (!loansBalanceCol) {
    return null;
  }

  const jenisCol = postRealCols.find(
    (c) => c.x < loansBalanceCol.x && /^JENIS/i.test(c.upper)
  );

  const firstSimpananSubCol = postRealCols.find(
    (c) =>
      c.x > loansBalanceCol.x + 1 &&
      (/^(POKOK|WITHD|WITHDRAW|WAJIB|SUKARELA|PENSIUN)$/.test(c.upper) || /^SIMP/.test(c.upper))
  );

  const maxLoansX = firstSimpananSubCol
    ? firstSimpananSubCol.x - 2
    : simpananParent && loansParent
      ? Math.max(loansBalanceCol.xEnd + 65, simpananParent.x)
      : Infinity;

  const loansDeptCol = postRealCols.find(
    (c) =>
      c.x > loansBalanceCol.x + 1 &&
      c.x < maxLoansX &&
      /^DEPT(\s*POKOK)?\.?$/.test(c.upper)
  );

  if (!loansDeptCol) {
    return null;
  }

  const boundaries: number[] = [];
  for (let i = 0; i < leafCols.length - 1; i++) {
    boundaries.push(findDataGutterBoundary(leafCols[i], leafCols[i + 1], dataSampleRows));
  }

  const getIntervalForCol = (target: HeaderCol, key: string): ColumnInterval => {
    const idx = leafCols.indexOf(target);
    const xStart = idx > 0 ? boundaries[idx - 1] : Math.max(0, target.x - 20);
    const xEnd = idx < leafCols.length - 1 ? boundaries[idx] : target.xEnd + 45;
    return {
      key,
      xStart,
      xEnd,
      center: target.center,
    };
  };

  return {
    id: idCol ? getIntervalForCol(idCol, 'id') : null,
    nasabah: getIntervalForCol(nasabahCol, 'nasabah'),
    ke: getIntervalForCol(keCol, 'ke'),
    real: getIntervalForCol(realCol, 'real'),
    jenis: jenisCol ? getIntervalForCol(jenisCol, 'jenis') : null,
    balance: getIntervalForCol(loansBalanceCol, 'balance'),
    dept: getIntervalForCol(loansDeptCol, 'dept'),
    headerBottomY,
  };
}

interface SectionRowCandidate {
  y: number;
  noId: string;
  namaNasabah: string;
  jenis: string;
  ke: number | null;
  real: number | null;
  balance: number;
  dept: number;
  hasLoan: boolean;
}

/**
 * Resolve a contiguous KELOMPOK section into member loan records without row drift.
 * Handles top-aligned, vertically-centered, and slight Y-offset NO ID + NASABAH blocks
 * so multi-loan members (e.g., 002437 JIHAN MAULIDA PU + PRT) never attach to the member above.
 */
function resolvePendapatanSection(
  sectionRows: SectionRowCandidate[],
  kelompok: string,
  pageIndex: number,
  metadata: { noCenter: string; namaCenter: string; hariTanggal: string; namaStaf: string },
  normCenter: string,
  fileName: string,
  fileId: string,
  outMembers: PendapatanMemberRow[]
): void {
  if (sectionRows.length === 0) return;

  interface AnchorNode {
    y: number;
    noId: string;
    namaNasabah: string;
    hasOwnLoan: boolean;
  }

  const anchors: AnchorNode[] = [];
  const loanOnlyRows: SectionRowCandidate[] = [];

  for (const row of sectionRows) {
    const hasIdentity = Boolean(row.noId || (row.namaNasabah && /[A-Za-z]/.test(row.namaNasabah)));

    if (hasIdentity) {
      const prevAnchor = anchors[anchors.length - 1];
      // Check for wrapped 2nd line of a customer name (no NO ID, no loan, directly below previous anchor)
      if (
        !row.noId &&
        row.namaNasabah &&
        !row.hasLoan &&
        prevAnchor &&
        prevAnchor.noId &&
        prevAnchor.y - row.y > 0 &&
        prevAnchor.y - row.y <= 12
      ) {
        prevAnchor.namaNasabah = `${prevAnchor.namaNasabah} ${row.namaNasabah}`
          .replace(/\s+/g, ' ')
          .trim();
        continue;
      }

      const anchor: AnchorNode = {
        y: row.y,
        noId: row.noId,
        namaNasabah: row.namaNasabah,
        hasOwnLoan: row.hasLoan,
      };
      anchors.push(anchor);

      if (row.hasLoan && row.ke !== null && row.real !== null && anchor.namaNasabah) {
        const seq = outMembers.length + 1;
        outMembers.push({
          rowKey: `${fileId}-${pageIndex}-${seq}-${anchor.noId}-${row.jenis}-${anchor.namaNasabah}`,
          fileId,
          fileName,
          noCenter: metadata.noCenter,
          normCenter,
          namaCenter: metadata.namaCenter,
          hariTanggal: metadata.hariTanggal,
          namaStaf: metadata.namaStaf,
          kelompok: kelompok || '-',
          noId: anchor.noId,
          normId: normalizeMemberId(anchor.noId),
          namaNasabah: anchor.namaNasabah,
          normName: normalizeName(anchor.namaNasabah),
          jenis: row.jenis,
          mgKe: row.ke,
          mgReal: row.real,
          balance: row.balance,
          dept: row.dept,
        });
      }
    } else if (row.hasLoan) {
      loanOnlyRows.push(row);
    }
  }

  if (anchors.length === 0 || loanOnlyRows.length === 0) return;

  // Bind any loan-only continuation rows using strict Y-bracket ownership
  for (const loanRow of loanOnlyRows) {
    if (loanRow.ke === null || loanRow.real === null) continue;

    let above: AnchorNode | null = null;
    let below: AnchorNode | null = null;

    for (const a of anchors) {
      if (a.y >= loanRow.y) {
        if (!above || a.y - loanRow.y < above.y - loanRow.y) {
          above = a;
        }
      } else {
        if (!below || loanRow.y - a.y < loanRow.y - below.y) {
          below = a;
        }
      }
    }

    let owner: AnchorNode | null = null;

    // Case 1: Check if NO ID + NASABAH below was vertically centered / offset below this loan row
    if (below && loanRow.y - below.y <= 18) {
      const distBelow = loanRow.y - below.y;
      if (!below.hasOwnLoan) {
        if (!above) {
          owner = below;
        } else {
          const distAbove = above.y - loanRow.y;
          if (distBelow <= distAbove + 2 && (above.hasOwnLoan || distAbove >= 10)) {
            owner = below;
          }
        }
      } else if (!above && distBelow <= 14) {
        owner = below;
      } else if (above && above.hasOwnLoan) {
        const distAbove = above.y - loanRow.y;
        if (distBelow <= 13 && distAbove > distBelow + 4) {
          owner = below;
        }
      }
    }

    // Case 2: Standard top-aligned block — loan continuation sits directly below the active anchor
    if (!owner && above && above.y - loanRow.y <= 45) {
      owner = above;
    }

    if (!owner || !owner.namaNasabah) continue;

    const seq = outMembers.length + 1;
    outMembers.push({
      rowKey: `${fileId}-${pageIndex}-${seq}-${owner.noId}-${loanRow.jenis}-${owner.namaNasabah}`,
      fileId,
      fileName,
      noCenter: metadata.noCenter,
      normCenter,
      namaCenter: metadata.namaCenter,
      hariTanggal: metadata.hariTanggal,
      namaStaf: metadata.namaStaf,
      kelompok: kelompok || '-',
      noId: owner.noId,
      normId: normalizeMemberId(owner.noId),
      namaNasabah: owner.namaNasabah,
      normName: normalizeName(owner.namaNasabah),
      jenis: loanRow.jenis,
      mgKe: loanRow.ke,
      mgReal: loanRow.real,
      balance: loanRow.balance,
      dept: loanRow.dept,
    });
  }
}

function parsePendapatanFallbackRows(
  allPagesRows: PdfRow[][],
  metadata: { noCenter: string; namaCenter: string; hariTanggal: string; namaStaf: string },
  fileName: string,
  fileId: string
): { members: PendapatanMemberRow[]; hasReportMarkers: boolean } {
  let currentKelompok = '';
  let reachedTotalCenter = false;
  let hasReportMarkers = false;
  const members: PendapatanMemberRow[] = [];

  const isIntToken = (s: string) => /^\d{1,3}$/.test(s);
  const isAmountToken = (s: string) => /^[\d.,]+$/.test(s) || s === '-';
  const isLoanCodeToken = (s: string) =>
    /^(PU|MB|AR|PRR|PPD|SAN|PM|PI|PD|KP|KL|PRT|PMP|PKP|UM|MI|KPR|PK|PS|PB|PP|PT|P\d+|[A-Z]{2,5}(?:-[A-Z0-9]{1,2})?)$/.test(
      s
    ) && !/^(NO|ID|MG|KE|RP|IDR|TOTAL|SUB|SUM)$/.test(s);

  const normCenter = normalizeCenter(metadata.noCenter);

  for (let pIdx = 0; pIdx < allPagesRows.length; pIdx++) {
    let sectionBuffer: SectionRowCandidate[] = [];

    const flushSection = () => {
      resolvePendapatanSection(
        sectionBuffer,
        currentKelompok,
        pIdx,
        metadata,
        normCenter,
        fileName,
        fileId,
        members
      );
      sectionBuffer = [];
    };

    for (const row of allPagesRows[pIdx]) {
      const upper = row.fullText.toUpperCase();
      if (/REVIEW\s+PENDAPATAN/i.test(upper)) hasReportMarkers = true;

      const kelompokMatch = row.fullText.match(/KELOMPOK\s*[-–:]?\s*([A-Za-z0-9]+)/i);
      if (kelompokMatch && !/TOTAL\s+KELOMPOK/i.test(upper)) {
        flushSection();
        currentKelompok = `KELOMPOK - ${kelompokMatch[1]}`;
        hasReportMarkers = true;
        continue;
      }

      if (/TOTAL\s+CENTER/i.test(upper) || /GRAND\s+TOTAL/i.test(upper)) {
        flushSection();
        reachedTotalCenter = true;
        hasReportMarkers = true;
        continue;
      }
      if (reachedTotalCenter) continue;

      if (
        /TOTAL\s+KELOMPOK/i.test(upper) ||
        /SUB\s*TOTAL/i.test(upper) ||
        /^TOTAL\b/i.test(upper) ||
        /^JUMLAH\b/i.test(upper) ||
        /^(DIBUAT|DIPERIKSA|MENGETAHUI|CATATAN|KETERANGAN)\b/i.test(upper) ||
        /\bNASABAH\b/i.test(upper)
      ) {
        flushSection();
        continue;
      }

      const words = row.tokens
        .slice()
        .sort((a, b) => a.x - b.x)
        .flatMap((t) => t.text.split(/\s+/))
        .filter(Boolean);

      if (words.length < 2) continue;

      let idIdx = -1;
      if (/^(?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*[-/]\s*\d{2,8}$/i.test(words[0]) || /^\d{3,8}$/.test(words[0])) {
        idIdx = 0;
      } else if (/^\d{1,3}$/.test(words[0]) && (/^\d{3,8}$/.test(words[1]) || /[-/]\d{2,8}$/.test(words[1]))) {
        idIdx = 1;
      }

      if (idIdx !== -1) {
        const noId = words[idIdx];
        const nameStartIdx = idIdx + 1;

        let matchedTripletIdx = -1;
        for (let i = nameStartIdx + 1; i <= words.length - 5; i++) {
          if (
            isIntToken(words[i]) &&
            isIntToken(words[i + 1]) &&
            isLoanCodeToken(words[i + 2].toUpperCase()) &&
            isAmountToken(words[i + 3]) &&
            isAmountToken(words[i + 4])
          ) {
            matchedTripletIdx = i;
            break;
          }
        }

        if (matchedTripletIdx === -1) {
          const firstNumAfterName = words
            .slice(nameStartIdx)
            .findIndex((w) => /^[\d.,]+$/.test(w));
          const candidateName = (
            firstNumAfterName === -1
              ? words.slice(nameStartIdx)
              : words.slice(nameStartIdx, nameStartIdx + firstNumAfterName)
          )
            .join(' ')
            .trim();
          if (candidateName && /[A-Za-z]/.test(candidateName)) {
            sectionBuffer.push({
              y: row.y,
              noId,
              namaNasabah: candidateName,
              jenis: '',
              ke: null,
              real: null,
              balance: 0,
              dept: 0,
              hasLoan: false,
            });
          }
          continue;
        }

        const namaNasabah = words.slice(nameStartIdx, matchedTripletIdx).join(' ').trim();
        if (!namaNasabah || !/[A-Za-z]/.test(namaNasabah)) continue;

        const ke = parseInt(words[matchedTripletIdx], 10);
        const real = parseInt(words[matchedTripletIdx + 1], 10);
        const jenis = words[matchedTripletIdx + 2].toUpperCase();
        const balance = parseAmount(words[matchedTripletIdx + 4]);
        const deptRaw = words[matchedTripletIdx + 5];
        const dept = deptRaw && isAmountToken(deptRaw) ? parseAmount(deptRaw) : 0;
        const hasLoan = !(ke === 0 && real === 0 && balance === 0 && dept === 0);

        hasReportMarkers = true;
        sectionBuffer.push({
          y: row.y,
          noId,
          namaNasabah,
          jenis,
          ke,
          real,
          balance,
          dept,
          hasLoan,
        });
      } else if (words.length >= 5) {
        const wKe = words[0];
        const wReal = words[1];
        const wJenis = words[2].toUpperCase();
        const wAmt = words[3];
        const wBal = words[4];

        if (
          isIntToken(wKe) &&
          isIntToken(wReal) &&
          isLoanCodeToken(wJenis) &&
          isAmountToken(wAmt) &&
          isAmountToken(wBal)
        ) {
          const ke = parseInt(wKe, 10);
          const real = parseInt(wReal, 10);
          const balance = parseAmount(wBal);
          const deptRaw = words[5];
          const dept = deptRaw && isAmountToken(deptRaw) ? parseAmount(deptRaw) : 0;
          if (ke === 0 && real === 0 && balance === 0 && dept === 0) continue;

          hasReportMarkers = true;
          sectionBuffer.push({
            y: row.y,
            noId: '',
            namaNasabah: '',
            jenis: wJenis,
            ke,
            real,
            balance,
            dept,
            hasLoan: true,
          });
        }
      }
    }

    flushSection();
  }

  return { members, hasReportMarkers };
}

function parsePendapatanDocument(
  allPagesRows: PdfRow[][],
  fileName: string,
  fileId: string
): ParsedPendapatanFile {
  const metadata = extractHeaderMetadata(allPagesRows, fileName);
  const normCenter = normalizeCenter(metadata.noCenter);

  let activeLayout: PendapatanLayout | null = null;
  let currentKelompok = '';
  let reachedTotalCenter = false;
  let hasReportMarkers = false;
  const members: PendapatanMemberRow[] = [];

  for (let pIdx = 0; pIdx < allPagesRows.length; pIdx++) {
    const rows = allPagesRows[pIdx];
    const pageLayout = detectPendapatanLayout(rows);
    if (pageLayout) {
      activeLayout = pageLayout;
    }

    if (!activeLayout) continue;

    let sectionBuffer: SectionRowCandidate[] = [];

    const flushSection = () => {
      resolvePendapatanSection(
        sectionBuffer,
        currentKelompok,
        pIdx,
        metadata,
        normCenter,
        fileName,
        fileId,
        members
      );
      sectionBuffer = [];
    };

    for (const row of rows) {
      if (pageLayout && row.y >= pageLayout.headerBottomY - 2) {
        continue;
      }

      const upper = row.fullText.toUpperCase();

      const kelompokMatch = row.fullText.match(/KELOMPOK\s*[-–:]?\s*([A-Za-z0-9]+)/i);
      if (kelompokMatch && !/TOTAL\s+KELOMPOK/i.test(upper)) {
        flushSection();
        currentKelompok = `KELOMPOK - ${kelompokMatch[1]}`;
        hasReportMarkers = true;
        continue;
      }

      if (/TOTAL\s+CENTER/i.test(upper) || /GRAND\s+TOTAL/i.test(upper)) {
        flushSection();
        reachedTotalCenter = true;
        hasReportMarkers = true;
        continue;
      }
      if (reachedTotalCenter) continue;

      if (
        /TOTAL\s+KELOMPOK/i.test(upper) ||
        /SUB\s*TOTAL/i.test(upper) ||
        /^TOTAL\b/i.test(upper) ||
        /^JUMLAH\b/i.test(upper) ||
        /^(DIBUAT|DIPERIKSA|MENGETAHUI|CATATAN|KETERANGAN)\b/i.test(upper) ||
        /^(NASABAH|BALANCE|DEPT|POKOK|LOANS|SIMPANAN)\b/i.test(upper)
      ) {
        flushSection();
        continue;
      }

      const rawId = activeLayout.id
        ? getTextInColumn(row.tokens, activeLayout.id, 'left')
        : '';
      const rawNasabah = getTextInColumn(row.tokens, activeLayout.nasabah, 'left');
      const rawKe = getTextInColumn(row.tokens, activeLayout.ke, 'right');
      const rawReal = getTextInColumn(row.tokens, activeLayout.real, 'right');
      const rawJenis = activeLayout.jenis
        ? getTextInColumn(row.tokens, activeLayout.jenis, 'left')
        : '';
      const rawBalance = getTextInColumn(row.tokens, activeLayout.balance, 'right');
      const rawDept = getTextInColumn(row.tokens, activeLayout.dept, 'right');

      // Extract NO ID for the current row (if present, read rightmost digits after '-' or '/')
      let noId = '';
      const idMatch = rawId.match(/(\d{3,8})\s*$/);
      if (idMatch) {
        noId = rawId.trim();
      } else if (rawNasabah) {
        const leadingIdMatch = rawNasabah.match(/^(\d{3,8})\s+(?=[A-Za-z])/);
        if (leadingIdMatch) {
          noId = leadingIdMatch[1];
        } else {
          const leftDigits = row.tokens
            .filter((t) => t.xEnd <= activeLayout!.nasabah.xStart + 2 && /^\d{3,8}$/.test(t.text))
            .pop();
          if (leftDigits) noId = leftDigits.text;
        }
      }

      let namaNasabah = rawNasabah.replace(/^\d{1,8}\s+(?=[A-Za-z])/, '').trim();
      if (/^(TOTAL|JUMLAH|KELOMPOK|SUB\s*TOTAL)$/i.test(namaNasabah)) {
        namaNasabah = '';
      }

      const ke = parseStrictInt(rawKe);
      const real = parseStrictInt(rawReal);
      const balance = parseAmount(rawBalance);
      const dept = parseAmount(rawDept);
      const jenis = rawJenis.trim().toUpperCase();

      const hasLoan =
        ke !== null && real !== null && !(ke === 0 && real === 0 && balance === 0 && dept === 0);

      if (!noId && !namaNasabah && !hasLoan) {
        continue;
      }

      sectionBuffer.push({
        y: row.y,
        noId,
        namaNasabah,
        jenis,
        ke,
        real,
        balance,
        dept,
        hasLoan,
      });
    }

    flushSection();
  }

  if (!activeLayout || members.length === 0) {
    const fallback = parsePendapatanFallbackRows(allPagesRows, metadata, fileName, fileId);
    if (fallback.members.length > 0 || fallback.hasReportMarkers) {
      return {
        kind: 'pendapatan',
        fileId,
        fileName,
        noCenter: metadata.noCenter,
        namaCenter: metadata.namaCenter,
        hariTanggal: metadata.hariTanggal,
        namaStaf: metadata.namaStaf,
        members: fallback.members,
      };
    }
  }

  if (!activeLayout && !hasReportMarkers) {
    throw new Error(
      'Struktur tabel maupun baris data nasabah REVIEW PENDAPATAN CENTER tidak ditemukan pada PDF ini.'
    );
  }

  return {
    kind: 'pendapatan',
    fileId,
    fileName,
    noCenter: metadata.noCenter,
    namaCenter: metadata.namaCenter,
    hariTanggal: metadata.hariTanggal,
    namaStaf: metadata.namaStaf,
    members,
  };
}

/* ============================================================================
 * PART 2: DETIL TRANSAKSI CENTER PARSER (Dual-Mode)
 * ============================================================================ */

function detectDetilTransaksiLayout(rows: PdfRow[]): DetilTransaksiLayout | null {
  let bestAnchorIdx = -1;
  let bestAnchorScore = 0;

  for (let i = 0; i < rows.length; i++) {
    const rowY = rows[i].y;
    const upperLine = rows[i].fullText.toUpperCase();
    if (/(?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*-\s*\d+/i.test(upperLine)) continue;
    if (/\b\d{1,3}(?:[.,]\d{3})+\b/.test(upperLine)) continue;

    const nearbyText = rows
      .filter((r) => Math.abs(r.y - rowY) <= 45)
      .map((r) => r.fullText.toUpperCase())
      .join(' ');

    let score = 0;
    if (/\bCLIENT\b/.test(nearbyText) || /\bID\b/.test(nearbyText)) score += 2;
    if (/\bNAMA\b/.test(nearbyText) || /\bNASABAH\b/.test(nearbyText)) score += 2;
    if (/\bPENCAIRAN\b/.test(nearbyText)) score += 3;
    if (/\bDNR\b/.test(nearbyText)) score += 3;
    if (/\bCICILAN\b/.test(nearbyText)) score += 3;
    if (/\bPOKOK\b/.test(nearbyText)) score += 2;

    if (score > bestAnchorScore) {
      bestAnchorScore = score;
      bestAnchorIdx = i;
    }
  }

  if (bestAnchorIdx === -1 || bestAnchorScore < 8) return null;

  const anchorY = rows[bestAnchorIdx].y;
  const bandRows = rows.filter((r) => Math.abs(r.y - anchorY) <= 28);
  const filteredBandRows = bandRows.filter((r) => {
    const u = r.fullText.toUpperCase();
    if (/(?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*-\s*\d+/i.test(u)) return false;
    if (/^\s*(?:\d{1,3}\s+)?\d{2,5}-\d{4,8}\b/.test(u)) return false;
    if (/\b\d{1,3}(?:[.,]\d{3})+\b/.test(u)) return false;
    if (/^(?:KELOMPOK|TOTAL|SUB\s*TOTAL|JUMLAH|GRAND\s+TOTAL)\b/.test(u)) return false;
    if (/TOTAL\s+(?:CENTER|KELOMPOK)/i.test(u)) return false;
    if (
      /(?:CABANG|CENTER|HARI\s*\/?\s*TANGGAL|LOAN\s*OFFICER|HALAMAN|PAGE)\s*:/i.test(u) ||
      /(?:DETIL|DETAIL)\s+TRANSAKSI|KOPERASI\s+MITRA\s+DHUAFA/i.test(u)
    ) {
      return false;
    }
    return true;
  });

  if (filteredBandRows.length === 0) return null;

  const headerBottomY = Math.min(...filteredBandRows.map((r) => r.y));
  const dataSampleRows = rows.filter((r) => {
    if (r.y >= headerBottomY - 2) return false;
    const u = r.fullText.toUpperCase();
    if (/TOTAL\s+CENTER|GRAND\s+TOTAL|^TOTAL\b|^JUMLAH\b/i.test(u)) return false;
    return true;
  });
  const rawWords = splitBandTokensToWordCols(filteredBandRows);

  const mergedWords: HeaderCol[] = [];
  rawWords.sort((a, b) => (Math.abs(a.y - b.y) <= 4 ? a.x - b.x : b.y - a.y));

  for (let i = 0; i < rawWords.length; i++) {
    const curr = rawWords[i];
    const next = rawWords[i + 1];
    if (
      curr.upper === 'CLIENT' &&
      next &&
      next.upper === 'ID' &&
      Math.abs(curr.y - next.y) <= 4 &&
      next.x - curr.xEnd < 18
    ) {
      const x = Math.min(curr.x, next.x);
      const xEnd = Math.max(curr.xEnd, next.xEnd);
      mergedWords.push({
        label: `${curr.label} ${next.label}`,
        upper: 'CLIENT ID',
        x,
        xEnd,
        y: curr.y,
        center: (x + xEnd) / 2,
      });
      i += 1;
    } else {
      mergedWords.push({ ...curr });
    }
  }

  const isDetilGroupWord = (u: string) =>
    /^(PINJAMAN|SIMPANAN|SIMP\.?|ANGSURAN|TRANSAKSI|DETIL|DETAIL)$/.test(u);

  const rawLeafCols = mergedWords
    .filter((w) => !isDetilGroupWord(w.upper))
    .sort((a, b) => a.x - b.x);
  const leafCols = deduplicateStackedHeaders(rawLeafCols);

  const clientIdCol = leafCols.find((c) =>
    /CLIENT\s*ID|^CLIENT$|^ID$|ID\s*NASABAH|NO\.?\s*AGT/i.test(c.upper)
  );
  const namaCol = leafCols.find(
    (c) =>
      c !== clientIdCol &&
      (/^NAMA$|NAMA\s*NASABAH|CLIENT\s*NAME|NASABAH|ANGGOTA/i.test(c.upper) ||
        (/NAMA/.test(c.upper) && !/CENTER/.test(c.upper)))
  );
  const centerCol = leafCols.find((c) => /^(?:NO\.?\s*)?CENTER$/i.test(c.upper));

  const pencairanCol = leafCols.find((c) => /PENCAIRAN|CAIR/i.test(c.upper));
  const dnrCol = leafCols.find((c) => /\bDNR\b/i.test(c.upper));
  const cicilanCol = leafCols.find((c) => /CICILAN|ANGSURAN/i.test(c.upper));

  const minPokokX = cicilanCol
    ? cicilanCol.x
    : dnrCol
      ? dnrCol.x
      : pencairanCol
        ? pencairanCol.x
        : 0;
  const pokokCol = leafCols.find(
    (c) => c.x >= minPokokX && /(?:^|\s)(?:ANGS\.?\s*)?POKOK$/i.test(c.upper)
  );

  if (!clientIdCol || !namaCol || !pencairanCol || !cicilanCol) {
    return null;
  }

  const boundaries: number[] = [];
  for (let i = 0; i < leafCols.length - 1; i++) {
    let b = findDataGutterBoundary(leafCols[i], leafCols[i + 1], dataSampleRows, /NAMA|NASABAH|CLIENT/);
    if (i > 0 && b <= boundaries[i - 1] + 4) {
      b = Math.max(boundaries[i - 1] + 4, (leafCols[i].xEnd + leafCols[i + 1].x) / 2);
    }
    boundaries.push(b);
  }

  const getIntervalForCol = (target: HeaderCol, key: string): ColumnInterval => {
    const idx = leafCols.indexOf(target);
    const xStart = idx > 0 ? boundaries[idx - 1] : Math.max(0, target.x - 20);
    const xEnd = idx < leafCols.length - 1 ? boundaries[idx] : target.xEnd + 55;
    return {
      key,
      xStart,
      xEnd,
      center: target.center,
    };
  };

  return {
    center: centerCol ? getIntervalForCol(centerCol, 'center') : null,
    clientId: getIntervalForCol(clientIdCol, 'clientId'),
    nama: getIntervalForCol(namaCol, 'nama'),
    pencairan: getIntervalForCol(pencairanCol, 'pencairan'),
    dnr: dnrCol ? getIntervalForCol(dnrCol, 'dnr') : null,
    cicilan: getIntervalForCol(cicilanCol, 'cicilan'),
    pokok: pokokCol ? getIntervalForCol(pokokCol, 'pokok') : null,
    headerBottomY,
  };
}

function extractCenterFromClientId(clientId: string): string | null {
  const m = clientId.match(/\/(\d{1,5})\s*-\s*\d+\s*$/);
  return m ? m[1] : null;
}

const DETIL_CLIENT_ID_FULL_RE =
  /^(?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*[-/]\s*\d{2,8}$/i;
const DETIL_CLIENT_ID_SHORT_RE = /^\d{2,5}[-/]\d{3,8}$/;
const DETIL_NUM_TOKEN_RE = /^(?:\(?-?[\d.,]+-?\)?|-)$/;

function parseDetilTransaksiFallbackRows(
  allPagesRows: PdfRow[][],
  metadata: { noCenter: string; namaCenter: string; hariTanggal: string; namaStaf: string },
  fileName: string,
  fileId: string
): { rows: DetilTransaksiRow[]; hasReportMarkers: boolean } {
  const rowsOut: DetilTransaksiRow[] = [];
  let hasReportMarkers = false;
  let currentCenter = metadata.noCenter;

  for (const pageRows of allPagesRows) {
    for (const row of pageRows) {
      const upper = row.fullText.toUpperCase();
      if (/(?:DETIL|DETAIL)\s+TRANSAKSI/i.test(upper)) hasReportMarkers = true;

      const centerSwitch = row.fullText.match(/\b(?:No\.?\s*)?Center\s*:\s*(\d{1,5})\b/i);
      if (centerSwitch) {
        currentCenter = centerSwitch[1];
        continue;
      }

      if (
        /^(?:GRAND\s+|SUB\s*)?T\s*O\s*T\s*A\s*L\b/i.test(upper) ||
        /^JUMLAH\b/i.test(upper) ||
        /TOTAL\s+(?:CENTER|KELOMPOK|TRANSAKSI)/i.test(upper)
      ) {
        continue;
      }

      const words = row.tokens
        .slice()
        .sort((a, b) => a.x - b.x)
        .flatMap((t) => t.text.split(/\s+/))
        .filter(Boolean);

      const clientIdx = words.findIndex(
        (w) => DETIL_CLIENT_ID_FULL_RE.test(w) || DETIL_CLIENT_ID_SHORT_RE.test(w)
      );
      if (clientIdx === -1) continue;

      const clientId = words[clientIdx];
      const embeddedCenter = extractCenterFromClientId(clientId);
      const rowCenter = (currentCenter !== '-' ? currentCenter : '') || embeddedCenter || '-';

      const afterClient = words.slice(clientIdx + 1);
      const firstNumAfterIdx = afterClient.findIndex((w) => DETIL_NUM_TOKEN_RE.test(w));

      let namaNasabah = '';
      let numTokens: string[] = [];

      if (firstNumAfterIdx > 0) {
        namaNasabah = afterClient.slice(0, firstNumAfterIdx).join(' ').trim();
        numTokens = afterClient.slice(firstNumAfterIdx);
      } else {
        // Check if Nama appeared BEFORE Client ID ("No Nama ClientID Pencairan DNR Cicilan Pokok")
        const beforeClient = words.slice(0, clientIdx);
        const nameBefore = beforeClient
          .filter((w) => !/^\d{1,4}\.?$/.test(w) && /[A-Za-z]/.test(w))
          .join(' ')
          .trim();
        if (nameBefore) {
          namaNasabah = nameBefore;
          numTokens = afterClient.filter((w) => DETIL_NUM_TOKEN_RE.test(w));
        } else if (firstNumAfterIdx === -1) {
          namaNasabah = afterClient.join(' ').trim();
        }
      }

      if (!namaNasabah || !/[A-Za-z]/.test(namaNasabah)) continue;

      const pencairan = parseAmount(numTokens[0] || '0');
      const dnr = parseAmount(numTokens[1] || '0');
      const cicilan = parseAmount(numTokens[2] || '0');
      const pokok = parseAmount(numTokens[3] || '0');

      hasReportMarkers = true;
      rowsOut.push({
        fileId,
        fileName,
        noCenter: rowCenter,
        normCenter: normalizeCenter(rowCenter),
        clientId,
        normId: normalizeMemberId(clientId),
        namaNasabah,
        normName: normalizeName(namaNasabah),
        pencairan,
        dnr,
        cicilan,
        pokok,
      });
    }
  }

  return { rows: rowsOut, hasReportMarkers };
}

function parseDetilTransaksiDocument(
  allPagesRows: PdfRow[][],
  fileName: string,
  fileId: string
): ParsedDetilTransaksiFile {
  const metadata = extractHeaderMetadata(allPagesRows, fileName);

  let activeLayout: DetilTransaksiLayout | null = null;
  let currentCenter = metadata.noCenter;
  let hasReportMarkers = false;
  const rowsOut: DetilTransaksiRow[] = [];

  for (let pIdx = 0; pIdx < allPagesRows.length; pIdx++) {
    const rows = allPagesRows[pIdx];
    const pageLayout = detectDetilTransaksiLayout(rows);
    if (pageLayout) {
      activeLayout = pageLayout;
    }

    if (!activeLayout) continue;

    const firstNumColX = Math.min(
      activeLayout.pencairan.xStart,
      activeLayout.dnr ? activeLayout.dnr.xStart : Infinity,
      activeLayout.cicilan.xStart
    );

    for (const row of rows) {
      if (pageLayout && row.y >= pageLayout.headerBottomY - 2) {
        continue;
      }

      const upper = row.fullText.toUpperCase();

      const centerSwitch = row.fullText.match(/\b(?:No\.?\s*)?Center\s*:\s*(\d{1,5})\b/i);
      if (centerSwitch) {
        currentCenter = centerSwitch[1];
        hasReportMarkers = true;
        continue;
      }

      if (
        /TOTAL\s+(?:CENTER|KELOMPOK|TRANSAKSI|KESELURUHAN)/i.test(upper) ||
        /SUB\s*TOTAL/i.test(upper) ||
        /^(?:GRAND\s+)?T\s*O\s*T\s*A\s*L\b/i.test(upper) ||
        /^JUMLAH\b/i.test(upper) ||
        /^(DIBUAT|DIPERIKSA|MENGETAHUI|CATATAN|KETERANGAN)\b/i.test(upper) ||
        /^(CLIENT|NAMA|PENCAIRAN|DNR|CICILAN|POKOK)\b/i.test(upper)
      ) {
        continue;
      }

      const rawCenter = activeLayout.center
        ? getTextInColumn(row.tokens, activeLayout.center, 'left')
        : '';
      let rawClientId = getTextInColumn(row.tokens, activeLayout.clientId, 'left');
      let rawNama = getTextInColumn(row.tokens, activeLayout.nama, 'left');

      // Recover if Client ID absorbed part of Nama or tokens straddled the Client ID / Nama gutter
      const combinedIdSplit = rawClientId.match(
        /^((?:[A-Z]{1,6}\/)?\d{2,5}\/\d{1,5}\/\d{1,5}\s*-\s*\d{4,8}|\d{2,5}-\d{4,8})\s+([A-Za-z].*)$/i
      );
      if (combinedIdSplit) {
        rawClientId = combinedIdSplit[1].trim();
        rawNama = rawNama
          ? `${combinedIdSplit[2].trim()} ${rawNama}`.trim()
          : combinedIdSplit[2].trim();
      }

      if (!rawClientId || !rawNama || !/[A-Za-z]/.test(rawNama) || !/\d/.test(rawClientId)) {
        const leftWords = row.tokens
          .filter((t) => (t.x + t.xEnd) / 2 < firstNumColX)
          .sort((a, b) => a.x - b.x)
          .flatMap((t) => t.text.split(/\s+/))
          .filter(Boolean);
        const foundClientIdx = leftWords.findIndex(
          (w) => DETIL_CLIENT_ID_FULL_RE.test(w) || DETIL_CLIENT_ID_SHORT_RE.test(w)
        );
        if (foundClientIdx !== -1) {
          rawClientId = leftWords[foundClientIdx];
          const remaining = leftWords.filter((_, idx) => idx !== foundClientIdx);
          const alphaOnly = remaining.filter((w) => /[A-Za-z]/.test(w)).join(' ').trim();
          if (alphaOnly) {
            rawNama = alphaOnly;
          }
        }
      }

      const rawPencairan = getTextInColumn(row.tokens, activeLayout.pencairan, 'right');
      const rawDnr = activeLayout.dnr
        ? getTextInColumn(row.tokens, activeLayout.dnr, 'right')
        : '';
      const rawCicilan = getTextInColumn(row.tokens, activeLayout.cicilan, 'right');
      const rawPokok = activeLayout.pokok
        ? getTextInColumn(row.tokens, activeLayout.pokok, 'right')
        : '';

      if (!rawClientId || !rawNama || !/[A-Za-z]/.test(rawNama)) {
        continue;
      }
      if (!/\d/.test(rawClientId)) {
        continue;
      }

      const embeddedCenter = extractCenterFromClientId(rawClientId);
      const rowCenter =
        rawCenter.replace(/\D/g, '') ||
        (currentCenter !== '-' ? currentCenter : '') ||
        embeddedCenter ||
        '-';

      hasReportMarkers = true;
      rowsOut.push({
        fileId,
        fileName,
        noCenter: rowCenter,
        normCenter: normalizeCenter(rowCenter),
        clientId: rawClientId,
        normId: normalizeMemberId(rawClientId),
        namaNasabah: rawNama,
        normName: normalizeName(rawNama),
        pencairan: parseAmount(rawPencairan),
        dnr: parseAmount(rawDnr),
        cicilan: parseAmount(rawCicilan),
        pokok: parseAmount(rawPokok),
      });
    }
  }

  if (!activeLayout || rowsOut.length === 0) {
    const fallback = parseDetilTransaksiFallbackRows(allPagesRows, metadata, fileName, fileId);
    if (fallback.rows.length > 0 || fallback.hasReportMarkers) {
      const resolvedCenter =
        metadata.noCenter !== '-'
          ? metadata.noCenter
          : fallback.rows[0]?.noCenter || '-';
      return {
        kind: 'detil_transaksi',
        fileId,
        fileName,
        noCenter: resolvedCenter,
        namaCenter: metadata.namaCenter,
        hariTanggal: metadata.hariTanggal,
        namaStaf: metadata.namaStaf,
        rows: fallback.rows,
      };
    }
  }

  if (!activeLayout && !hasReportMarkers) {
    throw new Error(
      'Struktur tabel DETIL TRANSAKSI CENTER (Client ID, Nama, Pencairan, DNR, Cicilan, Pokok) tidak ditemukan.'
    );
  }

  const resolvedCenter =
    metadata.noCenter !== '-' ? metadata.noCenter : rowsOut[0]?.noCenter || '-';

  return {
    kind: 'detil_transaksi',
    fileId,
    fileName,
    noCenter: resolvedCenter,
    namaCenter: metadata.namaCenter,
    hariTanggal: metadata.hariTanggal,
    namaStaf: metadata.namaStaf,
    rows: rowsOut,
  };
}

/* ============================================================================
 * PART 3: REPORT CLASSIFIER & ENTRYPOINT
 * ============================================================================ */

function classifyReport(allPagesRows: PdfRow[][], fileName: string): ReportKind | null {
  const firstPageTop = (allPagesRows[0] || [])
    .slice(0, 25)
    .map((r) => r.fullText)
    .join(' ');

  if (/detil\s+transaksi|detail\s+transaksi/i.test(firstPageTop)) {
    return 'detil_transaksi';
  }
  if (/review\s+pendapatan|pendapatan/i.test(firstPageTop)) {
    return 'pendapatan';
  }

  const allText = allPagesRows
    .flat()
    .map((r) => r.fullText)
    .join(' ');

  if (/detil\s+transaksi|detail\s+transaksi/i.test(allText)) {
    return 'detil_transaksi';
  }
  if (/pendapatan/i.test(allText)) {
    return 'pendapatan';
  }

  if (/detil[\s_\-]*transaksi|detail[\s_\-]*transaksi|^detil[_\-]/i.test(fileName)) {
    return 'detil_transaksi';
  }
  if (/pendapatan/i.test(fileName)) {
    return 'pendapatan';
  }

  return null;
}

export async function parseKomidaPdf(
  buffer: ArrayBuffer,
  fileName: string,
  fileId: string,
  expectedKind?: ReportKind
): Promise<ParsedPendapatanFile | ParsedDetilTransaksiFile> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    verbosity: 0,
  });

  const pdf = await loadingTask.promise;

  try {
    const allPagesRows: PdfRow[][] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const rawItems = textContent.items
        .filter(
          (
            item
          ): item is {
            str: string;
            dir: string;
            transform: number[];
            width: number;
            height: number;
            fontName: string;
            hasEOL: boolean;
          } => 'str' in item && Array.isArray((item as { transform?: unknown }).transform)
        )
        .map((item) => ({
          str: item.str,
          transform: item.transform,
          width: item.width,
          height: item.height,
        }));
      const rows = groupItemsIntoRows(rawItems);
      allPagesRows.push(rows);
      page.cleanup();
    }

    const totalExtractedTokens = allPagesRows.reduce((sum, rows) => sum + rows.length, 0);
    if (totalExtractedTokens === 0) {
      throw new Error('PDF tidak memiliki lapisan teks (kemungkinan hasil scan gambar).');
    }

    const kind = classifyReport(allPagesRows, fileName);
    if (!kind || (expectedKind && kind !== expectedKind)) {
      throw new IrrelevantPdfError();
    }

    if (kind === 'detil_transaksi') {
      return parseDetilTransaksiDocument(allPagesRows, fileName, fileId);
    }

    return parsePendapatanDocument(allPagesRows, fileName, fileId);
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}
