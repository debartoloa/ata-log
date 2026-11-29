/**
 * ATALog — Motore di calcolo orario ATA (puro, senza dipendenze DOM)
 * Regole:
 *  - Conteggio al minuto esatto (nessun arrotondamento a scaglioni)
 *  - Soglia di tolleranza DSGA configurabile (default 5 min): entro la soglia saldo=0
 *  - Supporto regimi 5x7h12, 6x6h00, part-time e periodi calendario flessibili 5/6 giorni
 *  - Pausa obbligatoria configurabile (detrazione auto 30m o timbratura QR)
 *  - Anno Scolastico: 1° settembre – 31 agosto
 */

function parseDateUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUTC(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getIsoDayOfWeek(dateStr) {
  const day = parseDateUTC(dateStr).getUTCDay();
  return day === 0 ? 7 : day; // 1=Lun .. 7=Dom
}

export function getSchoolYearRange(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  const startYear = m >= 9 ? y : y - 1;
  return {
    start: `${startYear}-09-01`,
    end: `${startYear + 1}-08-31`,
    label: `A.S. ${startYear}/${startYear + 1}`
  };
}

export function getPeriodRange(mode, dateStr) {
  const ref = parseDateUTC(dateStr);
  if (mode === 'day') {
    return { start: dateStr, end: dateStr, label: dateStr };
  }
  if (mode === 'week') {
    const dow = getIsoDayOfWeek(dateStr);
    const start = new Date(ref);
    start.setUTCDate(ref.getUTCDate() - (dow - 1));
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return {
      start: formatDateUTC(start),
      end: formatDateUTC(end),
      label: `Settimana ${formatDateUTC(start)} / ${formatDateUTC(end)}`
    };
  }
  if (mode === 'month') {
    const y = ref.getUTCFullYear();
    const m = ref.getUTCMonth();
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + 1, 0));
    return {
      start: formatDateUTC(start),
      end: formatDateUTC(end),
      label: `${String(m + 1).padStart(2, '0')}/${y}`
    };
  }
  return getSchoolYearRange(dateStr);
}

export function listDatesInRange(startStr, endStr) {
  const dates = [];
  const cur = parseDateUTC(startStr);
  const end = parseDateUTC(endStr);
  while (cur <= end) {
    dates.push(formatDateUTC(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function findAbsenceForDate(employeeId, dateStr, absences = []) {
  return absences.find(
    (a) => a.employee_id === employeeId && dateStr >= a.start_date && dateStr <= a.end_date
  ) || null;
}

export function isContractActiveOnDate(employee, dateStr) {
  if (!employee) return false;
  if (employee.contract_start && dateStr < employee.contract_start) return false;
  if (employee.contract_end && dateStr > employee.contract_end) return false;
  return true;
}

/**
 * Calcola i minuti dovuti nella data specifica considerando:
 *  - validità del contratto (es. supplenze 30/06, 31/08 o brevi)
 *  - eventuale giustificativo (azzera il dovuto)
 *  - eventuali periodi calendario d'istituto flessibili (5 vs 6 giorni)
 *  - regime individuale e proporzione part-time su 36h
 */
export function getExpectedDailyMinutes(employee, dateStr, absences = [], schedulePeriods = []) {
  if (!isContractActiveOnDate(employee, dateStr)) {
    return { expectedMinutes: 0, isWorkDay: false, absence: null, outOfContract: true };
  }

  const absence = findAbsenceForDate(employee.id, dateStr, absences);
  if (absence) {
    return { expectedMinutes: 0, isWorkDay: false, absence, outOfContract: false };
  }

  const dow = getIsoDayOfWeek(dateStr);
  const period = schedulePeriods.find((p) => dateStr >= p.start_date && dateStr <= p.end_date);

  if (period) {
    const activeDays = period.work_days_per_week === 6 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    if (!activeDays.includes(dow)) {
      return { expectedMinutes: 0, isWorkDay: false, absence: null, outOfContract: false };
    }
    const weeklyRatio = Math.min(1, Math.max(0.1, (Number(employee.weekly_hours) || 36) / 36));
    const expectedMinutes = Math.round(period.daily_minutes * weeklyRatio);
    return { expectedMinutes, isWorkDay: true, absence: null, outOfContract: false };
  }

  const workDays = Array.isArray(employee.work_days) && employee.work_days.length > 0
    ? employee.work_days
    : employee.regime_type === '6x600'
      ? [1, 2, 3, 4, 5, 6]
      : [1, 2, 3, 4, 5];

  if (!workDays.includes(dow)) {
    return { expectedMinutes: 0, isWorkDay: false, absence: null, outOfContract: false };
  }

  const daily = Number(employee.daily_minutes) || (employee.regime_type === '6x600' ? 360 : 432);
  return { expectedMinutes: daily, isWorkDay: true, absence: null, outOfContract: false };
}

/**
 * Calcola il riepilogo giornaliero di un dipendente al minuto esatto.
 */
export function calculateDailySummary(
  employee,
  dateStr,
  allPunches = [],
  absences = [],
  settings = {},
  schedulePeriods = [],
  todayStr = dateStr,
  intensifications = []
) {
  const tolerance = Number(settings.tolerance_minutes ?? 5);
  const breakThreshold = Number(settings.break_threshold_minutes ?? 360);
  const breakDuration = Number(settings.break_duration_minutes ?? 30);
  const breakMode = settings.break_mode || 'auto_deduct';

  const dayIntensifications = (intensifications || []).filter(
    (i) => i.employee_id === employee.id && i.work_date === dateStr
  );
  const intensificationApprovedMinutes = dayIntensifications
    .filter((i) => i.approval_status === 'APPROVED')
    .reduce((acc, i) => acc + (Number(i.minutes) || 0), 0);
  const intensificationPendingMinutes = dayIntensifications
    .filter((i) => i.approval_status === 'PENDING')
    .reduce((acc, i) => acc + (Number(i.minutes) || 0), 0);

  const { expectedMinutes, isWorkDay, absence, outOfContract } = getExpectedDailyMinutes(
    employee,
    dateStr,
    absences,
    schedulePeriods
  );

  const dayPunches = allPunches
    .filter((p) => p.employee_id === employee.id && p.work_date === dateStr)
    .sort((a, b) => new Date(a.punched_at) - new Date(b.punched_at));

  if (absence) {
    return {
      employee,
      date: dateStr,
      status: 'ABSENT_JUSTIFIED',
      absence,
      expectedMinutes: 0,
      workedMinutes: 0,
      breakDeductedMinutes: 0,
      balanceMinutes: 0,
      overtimeMinutes: 0,
      overtimeApprovedMinutes: 0,
      overtimePendingMinutes: 0,
      deficitMinutes: 0,
      punches: dayPunches,
      firstIn: null,
      lastOut: null,
      tags: [],
      hasPendingApproval: false
    };
  }

  if (dayPunches.length === 0) {
    const status = outOfContract || !isWorkDay ? 'OFF_DAY' : dateStr <= todayStr ? 'MISSING' : 'OFF_DAY';
    return {
      employee,
      date: dateStr,
      status,
      outOfContract: Boolean(outOfContract),
      absence: null,
      expectedMinutes,
      workedMinutes: 0,
      breakDeductedMinutes: 0,
      balanceMinutes: isWorkDay && dateStr < todayStr ? -expectedMinutes : 0,
      overtimeMinutes: 0,
      overtimeApprovedMinutes: 0,
      overtimePendingMinutes: 0,
      deficitMinutes: isWorkDay && dateStr < todayStr ? expectedMinutes : 0,
      punches: [],
      firstIn: null,
      lastOut: null,
      tags: [],
      hasPendingApproval: false
    };
  }

  let openIn = null;
  let openBreak = null;
  let unpairedOut = false;
  let grossMinutes = 0;
  let explicitBreakMinutes = 0;
  let firstIn = null;
  let lastOut = null;

  for (const p of dayPunches) {
    const ts = new Date(p.punched_at).getTime();
    if (p.direction === 'IN') {
      if (!firstIn) firstIn = p.punched_at;
      if (openIn === null) openIn = ts;
    } else if (p.direction === 'OUT') {
      lastOut = p.punched_at;
      if (openIn !== null) {
        grossMinutes += Math.max(0, Math.round((ts - openIn) / 60000));
        openIn = null;
      } else {
        unpairedOut = true;
      }
    } else if (p.direction === 'BREAK_OUT') {
      if (openBreak === null) openBreak = ts;
    } else if (p.direction === 'BREAK_IN') {
      if (openBreak !== null) {
        explicitBreakMinutes += Math.max(0, Math.round((ts - openBreak) / 60000));
        openBreak = null;
      }
    }
  }

  const isCurrentlyInside = openIn !== null;
  const openPunchPolicy = settings.open_punch_policy || 'block_until_fixed';
  let breakDeductedMinutes = explicitBreakMinutes;
  let workedMinutes = Math.max(0, grossMinutes - explicitBreakMinutes);

  if (
    !isCurrentlyInside &&
    !unpairedOut &&
    breakMode === 'auto_deduct' &&
    explicitBreakMinutes === 0 &&
    workedMinutes > breakThreshold
  ) {
    breakDeductedMinutes = breakDuration;
    workedMinutes = Math.max(0, workedMinutes - breakDuration);
  }

  const tags = [...new Set(dayPunches.map((p) => p.reason).filter((r) => r && r !== 'STANDARD'))];
  const hasPendingApproval = dayPunches.some((p) => p.approval_status === 'PENDING');
  const hasApprovedOvertime = dayPunches.some(
    (p) => p.reason === 'OVERTIME' && p.approval_status === 'APPROVED'
  );

  let status = 'COMPLETED';
  let isIncomplete = false;
  if (unpairedOut && !isCurrentlyInside) {
    status = 'ANOMALY_MISSING_IN';
    isIncomplete = true;
  } else if (isCurrentlyInside) {
    if (dateStr < todayStr) {
      status = 'ANOMALY_MISSING_OUT';
      isIncomplete = true;
    } else {
      status = 'PRESENT';
    }
  }

  // Calcolo saldo solo se turno chiuso e completo (nessuna timbratura spaiata)
  let balanceMinutes = 0;
  let overtimeMinutes = 0;
  let overtimeApprovedMinutes = 0;
  let overtimePendingMinutes = 0;
  let deficitMinutes = 0;

  if (isIncomplete) {
    // Protezione: nessuno straordinario automatico e nessuna sessione aperta oltre la giornata
    if (openPunchPolicy === 'block_until_fixed') {
      workedMinutes = 0;
    } else if (openPunchPolicy === 'tech_close_shift_end') {
      workedMinutes = Math.min(expectedMinutes, workedMinutes > 0 ? workedMinutes : expectedMinutes);
    } else if (openPunchPolicy === 'tech_close_eod') {
      if (openIn !== null) {
        const eodTs = new Date(`${dateStr}T23:59:00`).getTime();
        const capped = Math.max(0, Math.round((eodTs - openIn) / 60000));
        workedMinutes = Math.min(expectedMinutes, Math.max(workedMinutes, capped));
      } else {
        workedMinutes = Math.min(expectedMinutes, workedMinutes);
      }
    }
  } else if (!isCurrentlyInside) {
    const rawDelta = workedMinutes - expectedMinutes;
    if (Math.abs(rawDelta) <= tolerance) {
      balanceMinutes = 0;
    } else {
      balanceMinutes = rawDelta;
      if (rawDelta > 0) {
        overtimeMinutes = rawDelta;
        if (hasApprovedOvertime || !hasPendingApproval) {
          overtimeApprovedMinutes = rawDelta;
        } else {
          overtimePendingMinutes = rawDelta;
        }
      } else {
        deficitMinutes = Math.abs(rawDelta);
      }
    }
  }

  return {
    employee,
    date: dateStr,
    status,
    isIncomplete,
    absence: null,
    expectedMinutes,
    workedMinutes,
    breakDeductedMinutes,
    balanceMinutes: isIncomplete ? 0 : balanceMinutes + intensificationApprovedMinutes,
    overtimeMinutes,
    overtimeApprovedMinutes,
    overtimePendingMinutes,
    intensificationMinutes: intensificationApprovedMinutes,
    intensificationApprovedMinutes,
    intensificationPendingMinutes,
    intensifications: dayIntensifications,
    deficitMinutes,
    punches: dayPunches,
    firstIn,
    lastOut,
    tags,
    hasPendingApproval: hasPendingApproval || intensificationPendingMinutes > 0
  };
}

/**
 * Aggrega i totali su un periodo (Giorno, Settimana, Mese, Anno Scolastico)
 */
export function calculatePeriodAggregates(
  employees = [],
  punches = [],
  absences = [],
  settings = {},
  schedulePeriods = [],
  mode = 'month',
  dateStr,
  plessoId = 'ALL',
  todayStr = dateStr,
  intensifications = []
) {
  const range = getPeriodRange(mode, dateStr);
  // Per non contare giorni futuri come assenze, tronchiamo l'aggregazione a todayStr se il periodo include il futuro
  const effectiveEnd = range.end > todayStr && mode !== 'day' ? todayStr : range.end;
  const dates = effectiveEnd >= range.start ? listDatesInRange(range.start, effectiveEnd) : [range.start];

  const filteredEmployees = employees.filter(
    (e) => e.active !== false && (plessoId === 'ALL' || e.plesso_id === plessoId)
  );

  const rows = filteredEmployees.map((emp) => {
    let expectedMinutes = 0;
    let workedMinutes = 0;
    let balanceMinutes = 0;
    let overtimeMinutes = 0;
    let overtimeApprovedMinutes = 0;
    let overtimePendingMinutes = 0;
    let intensificationMinutes = 0;
    let intensificationPendingMinutes = 0;
    let deficitMinutes = 0;
    let presentDays = 0;
    let justifiedAbsenceDays = 0;
    let missingDays = 0;
    let slippedCount = 0;

    for (const d of dates) {
      const summary = calculateDailySummary(
        emp,
        d,
        punches,
        absences,
        settings,
        schedulePeriods,
        todayStr,
        intensifications
      );
      expectedMinutes += summary.expectedMinutes;
      workedMinutes += summary.workedMinutes;
      balanceMinutes += summary.balanceMinutes;
      overtimeMinutes += summary.overtimeMinutes;
      overtimeApprovedMinutes += summary.overtimeApprovedMinutes;
      overtimePendingMinutes += summary.overtimePendingMinutes;
      intensificationMinutes += summary.intensificationApprovedMinutes || 0;
      intensificationPendingMinutes += summary.intensificationPendingMinutes || 0;
      deficitMinutes += summary.deficitMinutes;

      if (summary.status === 'PRESENT' || summary.status === 'COMPLETED' || summary.status === 'ANOMALY_MISSING_OUT') {
        presentDays += 1;
      } else if (summary.status === 'ABSENT_JUSTIFIED') {
        justifiedAbsenceDays += 1;
      } else if (summary.status === 'MISSING') {
        missingDays += 1;
      }

      if (summary.tags.includes('SLIPPED')) {
        slippedCount += 1;
      }
    }

    return {
      employee: emp,
      expectedMinutes,
      workedMinutes,
      balanceMinutes,
      overtimeMinutes,
      overtimeApprovedMinutes,
      overtimePendingMinutes,
      intensificationMinutes,
      intensificationPendingMinutes,
      deficitMinutes,
      presentDays,
      justifiedAbsenceDays,
      missingDays,
      slippedCount
    };
  });

  return { range, rows };
}

/**
 * Calcola il delta in minuti di una singola timbratura al netto della tolleranza DSGA.
 *  - OUT: usa il saldo giornaliero del turno completato (gestisce Orario Scivolato e pausa).
 *  - IN: confronta con inizio turno standard (08:00 mattina / 13:30 pomeriggio),
 *        azzerando se SLIPPED o entro la soglia di tolleranza.
 */
export function calculatePunchDeltaMinutes(punch, employee, dailySummary = null, settings = {}) {
  const tolerance = Number(settings.tolerance_minutes ?? 5);
  if (!punch) return 0;
  if (dailySummary?.isIncomplete) return 0;

  if (punch.direction === 'BREAK_OUT' || punch.direction === 'BREAK_IN') {
    return 0;
  }

  if (punch.direction === 'OUT') {
    if (dailySummary && dailySummary.status === 'COMPLETED') {
      return dailySummary.balanceMinutes;
    }
    return 0;
  }

  if (punch.direction === 'IN') {
    if (punch.reason === 'SLIPPED' || dailySummary?.tags?.includes('SLIPPED')) {
      return 0;
    }
    const d = new Date(punch.punched_at);
    const actualMin = d.getHours() * 60 + d.getMinutes();
    const expectedStartMin = employee?.default_shift === 'POMERIGGIO' ? 13 * 60 + 30 : 8 * 60;
    const rawDelta = expectedStartMin - actualMin; // >0 anticipo, <0 ritardo
    return Math.abs(rawDelta) <= tolerance ? 0 : rawDelta;
  }

  return 0;
}
