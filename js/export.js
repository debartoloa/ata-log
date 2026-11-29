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
    'Intensificazioni Approvate',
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
      formatMinutes(r.intensificationMinutes || 0),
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

export function exportEmployeeDetailCSV(employee, range, dailyRows) {
  const headers = [
    'Data',
    'Ingresso',
    'Uscita',
    'Plesso',
    'Causale / Giustificativo',
    'Delta Minuti',
    'Ore Lavorate',
    'Stato',
    'Note'
  ];
  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(escapeCsv).join(';')];

  for (const row of dailyRows) {
    lines.push(
      [
        row.dateFormatted,
        row.inTime,
        row.outTime,
        row.plessoName,
        row.reasonText,
        row.deltaText,
        row.workedText,
        row.statusText,
        row.noteText
      ]
        .map(escapeCsv)
        .join(';')
    );
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ATALog_${employee.last_name}_${employee.first_name}_${range.start}_${range.end}.csv`.replace(/\s+/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function printEmployeeDetailReport({
  instituteName,
  employee,
  qualificationLabel,
  plessoName,
  regimeLabel,
  range,
  totals,
  dailyRows
}) {
  const rowsHtml = dailyRows
    .map(
      (r) => `<tr>
        <td>${r.dateFormatted}</td>
        <td>${r.inTime}</td>
        <td>${r.outTime}</td>
        <td>${r.plessoName}</td>
        <td>${r.reasonText}</td>
        <td>${r.deltaText}</td>
        <td>${r.workedText}</td>
        <td>${r.statusText}</td>
        <td>${r.noteText}</td>
      </tr>`
    )
    .join('');

  const bodyHtml = `
    <div style="border:1px solid #cbd5e1;border-radius:8px;padding:12px;margin-bottom:14px;background:#f8fafc;">
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;font-size:13px;">
        <div><strong>Dipendente:</strong> ${employee.last_name} ${employee.first_name}</div>
        <div><strong>Qualifica:</strong> ${qualificationLabel}</div>
        <div><strong>Plesso Prevalente:</strong> ${plessoName}</div>
        <div><strong>Regime Orario:</strong> ${regimeLabel}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px;font-size:12px;">
      <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;"><strong>Presenze:</strong> ${totals.presentDays} gg<br><strong>Giustificativi:</strong> ${totals.justifiedAbsenceDays} gg<br><strong>Assenze N.G.:</strong> ${totals.missingDays} gg</div>
      <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;"><strong>Ore Dovute:</strong> ${formatMinutes(totals.expectedMinutes)}<br><strong>Ore Lavorate:</strong> ${formatMinutes(totals.workedMinutes)}</div>
      <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;"><strong>Saldo Periodo:</strong> ${formatMinutes(totals.balanceMinutes, true)}<br><strong>Debito Orario:</strong> ${formatMinutes(totals.deficitMinutes)}</div>
      <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;"><strong>Straordinario Tot.:</strong> ${formatMinutes(totals.overtimeMinutes)}<br><strong>Approvato:</strong> ${formatMinutes(totals.overtimeApprovedMinutes)}<br><strong>Intensificazioni:</strong> ${formatMinutes(totals.intensificationMinutes || 0)}</div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Data</th>
          <th>Ingresso</th>
          <th>Uscita</th>
          <th>Plesso</th>
          <th>Causale / Giustif.</th>
          <th>Delta</th>
          <th>Lavorato</th>
          <th>Stato</th>
          <th>Note</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:32px;padding-top:16px;font-size:12px;page-break-inside:avoid;">
      <div><strong>Data</strong><div style="border-bottom:1px solid #475569;height:28px;"></div></div>
      <div><strong>Firma del Dipendente</strong><div style="border-bottom:1px solid #475569;height:28px;"></div></div>
      <div><strong>Visto DSGA</strong><div style="border-bottom:1px solid #475569;height:28px;"></div></div>
    </div>
  `;

  printHtmlDocument(
    `${instituteName} — Riepilogo Individuale Presenze ATA`,
    `Periodo: ${range.label} (${formatDateIT(range.start)} – ${formatDateIT(range.end)})`,
    bodyHtml
  );
}
