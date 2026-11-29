/**
 * ATALog — Esportazione CSV (Excel IT UTF-8 BOM), Stampa Report PDF e Stampa Badge QR
 */

import { formatMinutes, formatDateIT, QUALIFICATIONS, CONTRACT_TYPES } from './config.js';
import { generateQrSvg } from './qr-gen.js';

export function exportSummaryCSV(rows, periodLabel, plessiMap) {
  const headers = [
    'Cognome',
    'Nome',
    'Qualifica',
    'Plesso',
    'Contratto',
    'Scadenza Contratto',
    'Giorni Presenza',
    'Assenze Giustificate',
    'Assenze Non Giustificate',
    'Ore Dovute',
    'Ore Lavorate',
    'Saldo Netto',
    'Straordinario Totale',
    'Straordinario Approvato',
    'Straordinario Da Validare',
    'Debito Orario',
    'Orari Scivolati'
  ];

  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const lines = [headers.map(escapeCsv).join(';')];
  for (const r of rows) {
    const e = r.employee;
    const line = [
      e.last_name,
      e.first_name,
      QUALIFICATIONS[e.qualification] || e.qualification,
      plessiMap[e.plesso_id]?.name || '-',
      CONTRACT_TYPES[e.contract_type || 'TI'] || e.contract_type || 'Tempo Indeterminato',
      e.contract_end ? formatDateIT(e.contract_end) : '-',
      r.presentDays,
      r.justifiedAbsenceDays,
      r.missingDays,
      formatMinutes(r.expectedMinutes),
      formatMinutes(r.workedMinutes),
      formatMinutes(r.balanceMinutes, true),
      formatMinutes(r.overtimeMinutes),
      formatMinutes(r.overtimeApprovedMinutes),
      formatMinutes(r.overtimePendingMinutes),
      formatMinutes(r.deficitMinutes),
      r.slippedCount
    ];
    lines.push(line.map(escapeCsv).join(';'));
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ATALog_Riepilogo_${periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function printHtmlDocument(title, subtitle, bodyHtml) {
  const win = window.open('', '_blank', 'width=960,height=720');
  if (!win) {
    throw new Error('Popup bloccato dal browser. Consenti i popup per stampare o salvare in PDF.');
  }
  win.document.write(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #0f2942; }
    p.sub { font-size: 13px; color: #475569; margin: 0 0 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .badge-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
    .badge-card { border: 2px solid #0f2942; border-radius: 12px; padding: 14px; display: flex; align-items: center; gap: 14px; page-break-inside: avoid; }
    .badge-info h3 { margin: 0 0 4px; font-size: 16px; color: #0f2942; }
    .badge-info p { margin: 2px 0; font-size: 12px; color: #334155; }
    .badge-token { font-family: monospace; font-size: 10px; color: #64748b; margin-top: 6px; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="sub">${subtitle}</p>
  ${bodyHtml}
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  win.document.close();
}

export function printBadgeCards(employees, instituteName, plessiMap) {
  const cardsHtml = employees
    .map((emp) => {
      const svg = generateQrSvg(emp.qr_token, 128);
      return `<div class="badge-card">
        <div>${svg}</div>
        <div class="badge-info">
          <h3>${emp.last_name} ${emp.first_name}</h3>
          <p><strong>${QUALIFICATIONS[emp.qualification] || emp.qualification}</strong></p>
          <p>${plessiMap[emp.plesso_id]?.name || 'Istituto'}</p>
          <p>${instituteName}</p>
          <p class="badge-token">${emp.qr_token}</p>
        </div>
      </div>`;
    })
    .join('');

  printHtmlDocument(
    `Badge Personale ATA — ${instituteName}`,
    `Generato il ${new Date().toLocaleDateString('it-IT')} • Ritagliare lungo i bordi`,
    `<div class="badge-grid">${cardsHtml}</div>`
  );
}
