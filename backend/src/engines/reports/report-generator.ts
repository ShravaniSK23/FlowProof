import type {
  ReportPreviewResponse,
  SeverityLevel,
} from '@flowproof/shared';

function toPdfAscii(input: string): string {
  return input
    .replace(/₹/g, 'INR ')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/→/g, '->')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '?');
}

function escapePdfString(input: string): string {
  return toPdfAscii(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function sanitizeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  // Protect spreadsheets from CSV formula injection on non-numeric strings
  const needsFormulaEscape =
    typeof raw === 'string' &&
    /^[=+\-@\t\r]/.test(str) &&
    !/^-?\d+(\.\d+)?$/.test(str);
  const safe = needsFormulaEscape ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function severityLabelWithIcon(severity: SeverityLevel | null): string {
  switch (severity) {
    case 'CRITICAL':
      return '[!!] CRITICAL';
    case 'HIGH':
      return '[!] HIGH';
    case 'MEDIUM':
      return '[*] MEDIUM';
    case 'LOW':
      return '[-] LOW';
    default:
      return '[SIM] SIMULATED';
  }
}

export function generateCsvReport(preview: ReportPreviewResponse): Buffer {
  const lines: string[] = [];

  lines.push(['FlowProof Report Summary', ''].map(sanitizeCsvCell).join(','));
  lines.push(['Project Name', preview.project.name].map(sanitizeCsvCell).join(','));
  lines.push(['Project ID', preview.project.id].map(sanitizeCsvCell).join(','));
  lines.push(['Environment', preview.project.environment].map(sanitizeCsvCell).join(','));
  lines.push(['Currency', preview.project.currency].map(sanitizeCsvCell).join(','));
  lines.push(['Run ID', preview.run.id].map(sanitizeCsvCell).join(','));
  lines.push(['Run Type', preview.run.runType].map(sanitizeCsvCell).join(','));
  lines.push(['Dataset', preview.run.datasetName].map(sanitizeCsvCell).join(','));
  lines.push(['Run Timestamp', preview.run.createdAt].map(sanitizeCsvCell).join(','));
  lines.push(['Report Generated At', preview.generatedAt].map(sanitizeCsvCell).join(','));
  lines.push(['Total Records', preview.run.totalRecords].map(sanitizeCsvCell).join(','));
  lines.push(['Total Transactions', preview.run.totalTransactions].map(sanitizeCsvCell).join(','));
  lines.push(['Checks Performed', preview.run.checksPerformed].map(sanitizeCsvCell).join(','));
  lines.push(['Checks Passed', preview.run.checksPassed].map(sanitizeCsvCell).join(','));
  lines.push(['Checks Failed', preview.run.checksFailed].map(sanitizeCsvCell).join(','));
  lines.push(['Issues Found', preview.run.issuesFound].map(sanitizeCsvCell).join(','));

  if (preview.run.runType === 'SIMULATION') {
    lines.push(['Scenario', preview.run.scenarioName ?? ''].map(sanitizeCsvCell).join(','));
    lines.push(
      ['Affected Transaction', preview.run.affectedTransactionId ?? '']
        .map(sanitizeCsvCell)
        .join(','),
    );
    lines.push(
      ['Simulation Outcome', preview.run.outcome ?? (preview.run.detected ? 'DETECTED' : 'NOT_DETECTED')]
        .map(sanitizeCsvCell)
        .join(','),
    );
    if (preview.run.mutationSummary) {
      lines.push(
        ['Mutation Summary', preview.run.mutationSummary]
          .map(sanitizeCsvCell)
          .join(','),
      );
    }
    lines.push(
      ['Failure Detected', preview.run.detected ? 'YES' : 'NO']
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push(
    [
      'Issue Code',
      'Transaction ID',
      'Category',
      'Severity',
      'Status',
      'Affected Services',
      'Rule Key',
      'Title',
      'Description',
      'Expected Behaviour',
      'Actual Behaviour',
      'Evidence Count',
      'Supporting Record IDs',
      'Investigation Notes',
      'Detected At',
    ]
      .map(sanitizeCsvCell)
      .join(','),
  );

  for (const issue of preview.issues) {
    lines.push(
      [
        issue.issueCode,
        issue.transactionId,
        issue.category,
        issue.severity ?? 'SIMULATED',
        issue.status ?? 'SIMULATION',
        issue.affectedServices.join('; '),
        issue.ruleKey,
        issue.title,
        issue.description,
        issue.expectedBehavior,
        issue.actualBehavior,
        issue.evidenceCount,
        issue.supportingRecordIds.join('; '),
        issue.notesSummary.join(' | '),
        issue.detectedAt,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );
  }

  if (preview.investigationHistory.length > 0) {
    lines.push('');
    lines.push(
      ['Audit Action', 'Actor', 'Target Type', 'Target ID', 'Timestamp', 'Details']
        .map(sanitizeCsvCell)
        .join(','),
    );
    for (const ev of preview.investigationHistory) {
      lines.push(
        [
          ev.action,
          ev.actorName ?? 'System',
          ev.targetType,
          ev.targetId ?? '',
          ev.createdAt,
          ev.metadata ? JSON.stringify(ev.metadata) : '',
        ]
          .map(sanitizeCsvCell)
          .join(','),
      );
    }
  }

  return Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = toPdfAscii(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const out: string[] = [];
  let line = '';
  for (const word of words) {
    if (line.length === 0) {
      if (word.length <= maxChars) {
        line = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          out.push(word.slice(i, i + maxChars));
        }
      }
    } else if (line.length + 1 + word.length <= maxChars) {
      line = `${line} ${word}`;
    } else {
      out.push(line);
      if (word.length <= maxChars) {
        line = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (chunk.length === maxChars && i + maxChars < word.length) {
            out.push(chunk);
          } else {
            line = chunk;
          }
        }
      }
    }
  }
  if (line) out.push(line);
  return out;
}

type PdfFontKey = 'F1' | 'F2' | 'F3';

interface PdfPageBuilder {
  commands: string[];
  y: number;
}

export function generatePdfReport(preview: ReportPreviewResponse): Buffer {
  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = 68;

  const pages: PdfPageBuilder[] = [];

  const startNewPage = (isCover: boolean): PdfPageBuilder => {
    const page: PdfPageBuilder = { commands: [], y: pageHeight - 48 };
    // Crisp white background (#FFFFFF) regardless of UI theme (Design.md §10)
    page.commands.push(`1 1 1 rg 0 0 ${pageWidth} ${pageHeight} re f`);
    if (!isCover) {
      page.commands.push(
        `BT /F2 9 Tf 0.25 0.30 0.38 rg ${marginX} ${pageHeight - 34} Td (${escapePdfString(
          `FlowProof  |  ${preview.project.name}`,
        )}) Tj ET`,
      );
      page.commands.push(
        `0.82 0.85 0.90 RG 0.5 w ${marginX} ${pageHeight - 42} m ${pageWidth - marginX} ${pageHeight - 42} l S`,
      );
      page.y = pageHeight - 64;
    }
    pages.push(page);
    return page;
  };

  let currentPage = startNewPage(true);

  const ensureSpace = (neededHeight: number): void => {
    if (currentPage.y - neededHeight < bottomLimit) {
      currentPage = startNewPage(false);
    }
  };

  const drawText = (
    text: string,
    x: number,
    y: number,
    font: PdfFontKey,
    size: number,
    rgb = '0.07 0.09 0.14',
  ): void => {
    currentPage.commands.push(
      `BT /${font} ${size} Tf ${rgb} rg ${x} ${y} Td (${escapePdfString(text)}) Tj ET`,
    );
  };

  const drawWrapped = (
    text: string,
    options: {
      font?: PdfFontKey;
      size?: number;
      lineHeight?: number;
      maxChars?: number;
      indent?: number;
      rgb?: string;
    } = {},
  ): void => {
    const font = options.font ?? 'F1';
    const size = options.size ?? 10;
    const lineHeight = options.lineHeight ?? 14;
    const maxChars = options.maxChars ?? 86;
    const indent = options.indent ?? 0;
    const rgb = options.rgb ?? '0.15 0.20 0.28';

    const wrapped = wrapText(text, maxChars);
    for (const line of wrapped) {
      ensureSpace(lineHeight);
      drawText(line, marginX + indent, currentPage.y, font, size, rgb);
      currentPage.y -= lineHeight;
    }
  };

  // Cover header block
  currentPage.commands.push(
    `0.96 0.97 0.99 rg ${marginX} ${currentPage.y - 84} ${contentWidth} 90 re f`,
  );
  currentPage.commands.push(
    `0.82 0.85 0.90 RG 0.8 w ${marginX} ${currentPage.y - 84} ${contentWidth} 90 re S`,
  );
  const titleText =
    preview.run.runType === 'ANALYSIS'
      ? 'FlowProof - Integrity Analysis Report'
      : 'FlowProof - Failure Simulation Report';
  drawText(titleText, marginX + 14, currentPage.y - 22, 'F2', 16, '0.06 0.09 0.16');
  drawText(
    `Project: ${preview.project.name} (${preview.project.environment})  |  Currency: ${preview.project.currency}`,
    marginX + 14,
    currentPage.y - 42,
    'F1',
    10,
    '0.25 0.30 0.38',
  );
  drawText(
    `Run ID: ${preview.run.id}  |  Timestamp: ${preview.run.createdAt}`,
    marginX + 14,
    currentPage.y - 58,
    'F3',
    8.5,
    '0.35 0.40 0.48',
  );
  drawText(
    `Dataset: ${preview.run.datasetName}  |  Generated: ${preview.generatedAt}`,
    marginX + 14,
    currentPage.y - 72,
    'F3',
    8.5,
    '0.35 0.40 0.48',
  );
  currentPage.y -= 104;

  // Summary stat tiles
  const stats = [
    { label: 'Transactions', val: String(preview.run.totalTransactions) },
    { label: 'Checks Run', val: String(preview.run.checksPerformed) },
    { label: 'Passed', val: String(preview.run.checksPassed) },
    { label: 'Failed', val: String(preview.run.checksFailed) },
    { label: 'Issues', val: String(preview.run.issuesFound) },
  ];
  const tileGap = 8;
  const tileWidth = (contentWidth - tileGap * (stats.length - 1)) / stats.length;
  stats.forEach((st, idx) => {
    const x = marginX + idx * (tileWidth + tileGap);
    const yBottom = currentPage.y - 46;
    currentPage.commands.push(
      `0.98 0.99 1.00 rg ${x.toFixed(1)} ${yBottom} ${tileWidth.toFixed(1)} 46 re f`,
    );
    currentPage.commands.push(
      `0.82 0.85 0.90 RG 0.6 w ${x.toFixed(1)} ${yBottom} ${tileWidth.toFixed(1)} 46 re S`,
    );
    drawText(st.label, Math.round(x + 8), yBottom + 30, 'F1', 8.5, '0.38 0.44 0.52');
    drawText(st.val, Math.round(x + 8), yBottom + 11, 'F2', 13, '0.07 0.09 0.14');
  });
  currentPage.y -= 66;

  if (preview.run.runType === 'SIMULATION') {
    ensureSpace(44);
    drawText('Simulation Context', marginX, currentPage.y, 'F2', 12);
    currentPage.y -= 16;
    const outcomeText =
      preview.run.outcome?.replace(/_/g, ' ') ??
      (preview.run.detected ? 'DETECTED' : 'NOT DETECTED');
    drawWrapped(
      `Scenario: ${preview.run.scenarioName ?? 'N/A'} | Target TXN: ${
        preview.run.affectedTransactionId ?? 'N/A'
      } | Outcome: ${outcomeText}`,
      { font: 'F3', size: 9, maxChars: 92 },
    );
    if (preview.run.mutationSummary) {
      drawWrapped(`Mutation: ${preview.run.mutationSummary}`, {
        font: 'F1',
        size: 9,
        maxChars: 90,
      });
    }
    currentPage.y -= 6;
  }

  // Detected Issues Section
  ensureSpace(32);
  drawText(
    `Detected Issues (${preview.issues.length})`,
    marginX,
    currentPage.y,
    'F2',
    13,
  );
  currentPage.y -= 18;

  if (preview.issues.length === 0) {
    drawWrapped(
      'No integrity violations were recorded for this run.',
      { font: 'F1', size: 10 },
    );
  } else {
    for (const issue of preview.issues) {
      ensureSpace(92);
      currentPage.commands.push(
        `0.86 0.89 0.93 RG 0.5 w ${marginX} ${currentPage.y + 4} m ${pageWidth - marginX} ${currentPage.y + 4} l S`,
      );
      currentPage.y -= 10;

      const headerLine = `${issue.issueCode}  |  ${severityLabelWithIcon(
        issue.severity,
      )}  |  Status: ${issue.status ?? 'SIMULATED'}  |  TXN: ${
        issue.transactionId
      }`;
      drawWrapped(headerLine, {
        font: 'F3',
        size: 9,
        lineHeight: 13,
        maxChars: 88,
        rgb: '0.07 0.09 0.14',
      });

      drawWrapped(
        `${issue.title} (${issue.category}) - Services: ${
          issue.affectedServices.join(', ') || 'N/A'
        }`,
        {
          font: 'F2',
          size: 10,
          lineHeight: 14,
          maxChars: 84,
          rgb: '0.07 0.09 0.14',
        },
      );

      drawWrapped(issue.description, { font: 'F1', size: 9.5, lineHeight: 13 });
      drawWrapped(`Expected: ${issue.expectedBehavior}`, {
        font: 'F1',
        size: 9,
        lineHeight: 12.5,
        indent: 8,
      });
      drawWrapped(`Actual:   ${issue.actualBehavior}`, {
        font: 'F1',
        size: 9,
        lineHeight: 12.5,
        indent: 8,
      });
      drawWrapped(
        `Evidence: ${issue.evidenceCount} record(s) [${
          issue.supportingRecordIds.join(', ') || issue.ruleKey
        }]`,
        {
          font: 'F3',
          size: 8.5,
          lineHeight: 12,
          indent: 8,
          maxChars: 88,
          rgb: '0.35 0.40 0.48',
        },
      );
      if (issue.notesSummary.length > 0) {
        drawWrapped(`Notes: ${issue.notesSummary.join(' | ')}`, {
          font: 'F1',
          size: 9,
          lineHeight: 12.5,
          indent: 8,
          rgb: '0.20 0.25 0.35',
        });
      }
      currentPage.y -= 8;
    }
  }

  // Investigation & Audit History Section
  if (preview.investigationHistory.length > 0) {
    ensureSpace(44);
    currentPage.y -= 6;
    drawText(
      `Audit & Investigation History (${preview.investigationHistory.length})`,
      marginX,
      currentPage.y,
      'F2',
      12,
    );
    currentPage.y -= 16;

    for (const ev of preview.investigationHistory.slice(0, 40)) {
      drawWrapped(
        `${ev.createdAt} | ${ev.action} | Actor: ${ev.actorName ?? 'System'} | Target: ${ev.targetType}${ev.targetId ? ` (${ev.targetId.slice(0, 8)})` : ''}`,
        {
          font: 'F3',
          size: 8.2,
          lineHeight: 11.5,
          maxChars: 92,
          rgb: '0.25 0.30 0.38',
        },
      );
    }
  }

  // Inject footers across every page with total page count
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.commands.push(
      `0.82 0.85 0.90 RG 0.5 w ${marginX} 44 m ${pageWidth - marginX} 44 l S`,
    );
    p.commands.push(
      `BT /F3 8 Tf 0.40 0.45 0.52 rg ${marginX} 30 Td (${escapePdfString(
        `Run ID: ${preview.run.id}`,
      )}) Tj ET`,
    );
    p.commands.push(
      `BT /F1 8 Tf 0.40 0.45 0.52 rg ${pageWidth - marginX - 58} 30 Td (${escapePdfString(
        `Page ${idx + 1} of ${totalPages}`,
      )}) Tj ET`,
    );
  });

  // Assemble valid PDF 1.4 objects + accurate xref table
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogObjId = addObj(''); // placeholder 1
  const pagesObjId = addObj(''); // placeholder 2
  const font1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const font2Id = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  );
  const font3Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');

  const pageObjIds: number[] = [];
  for (const p of pages) {
    const stream = p.commands.join('\n');
    const streamLen = Buffer.byteLength(stream, 'utf8');
    const contentId = addObj(
      `<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${font1Id} 0 R /F2 ${font2Id} 0 R /F3 ${font3Id} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageObjIds.push(pageId);
  }

  objects[catalogObjId - 1] =
    `<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`;
  objects[pagesObjId - 1] =
    `<< /Type /Pages /Count ${pageObjIds.length} /Kids [${pageObjIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] >>`;

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'utf8')];
  let byteOffset = chunks[0]!.length;
  const offsets: number[] = [];

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteOffset);
    const entry = Buffer.from(
      `${i + 1} 0 obj\n${objects[i]}\nendobj\n`,
      'utf8',
    );
    chunks.push(entry);
    byteOffset += entry.length;
  }

  const xrefOffset = byteOffset;
  const xrefLines = [
    `xref`,
    `0 ${objects.length + 1}`,
    `0000000000 65535 f `,
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ];
  const trailer = [
    ...xrefLines,
    `trailer`,
    `<< /Size ${objects.length + 1} /Root ${catalogObjId} 0 R >>`,
    `startxref`,
    `${xrefOffset}`,
    `%%EOF`,
    '',
  ].join('\n');

  chunks.push(Buffer.from(trailer, 'utf8'));
  return Buffer.concat(chunks);
}
