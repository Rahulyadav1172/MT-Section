/* ==========================================================================
   Ayodhya Police MT Branch - Fleet Domain Catalog, RBAC & Analytics Engine
   ========================================================================== */

(function (global) {
  'use strict';

  const L = (en, hi) => (global.MTI18n && global.MTI18n.isHi() && hi !== undefined ? hi : en);

  const DEPARTMENTS = ['Civil Police', 'Traffic Police', 'UP 112 (PRV)'];
  const VEHICLE_TYPES = ['Heavy', 'Medium', 'Light (Small)', 'Two-Wheeler (Motorcycle)'];
  const FUEL_TYPES = ['Diesel', 'Petrol'];

  const ROLES = {
    super_admin: {
      id: 'super_admin',
      title: 'Super Admin',
      shortLabel: 'SUPER ADMIN',
      officerName: 'SSP Ayodhya',
      badgeId: 'IPS-UP-2014',
      initials: 'SA',
      description: 'Full command access: approvals, vehicle deletion, user management, audit logs, and all official reports.',
      permissions: {
        viewAll: true,
        addVehicle: true,
        editVehicle: true,
        deleteVehicle: true,
        manageUsers: true,
        updateDocs: true,
        logMaintenance: true,
        changeStatus: true,
        viewAudit: true,
        exportData: true
      }
    },
    admin: {
      id: 'admin',
      title: 'Admin',
      shortLabel: 'ADMIN',
      officerName: 'MTO / MT Admin',
      badgeId: 'MTO-AYD-01',
      initials: 'AD',
      description: 'Combined Data Entry & Management: adding/editing vehicles, odometer/fuel logs, workshop job cards, photo uploads, and document updates.',
      permissions: {
        viewAll: true,
        addVehicle: true,
        editVehicle: true,
        deleteVehicle: false,
        manageUsers: false,
        updateDocs: true,
        logMaintenance: true,
        changeStatus: true,
        viewAudit: false,
        exportData: true
      }
    }
  };

  function normalizeRoleId(rawRole) {
    const val = String(rawRole || '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    if (val === 'super_admin' || val === 'ssp' || val === 'superadmin') return 'super_admin';
    if (val === 'admin' || val === 'mto' || val === 'deo') return 'admin';
    return null;
  }

  const UNITS = {
    'Civil Police': [
      'PS Kotwali Nagar',
      'PS Ram Janmabhoomi',
      'PS Ayodhya Cantt',
      'PS Kotwali Ayodhya',
      'PS Bikapur',
      'PS Rudauli',
      'PS Milkipur',
      'PS Sohawal',
      'PS Pura Kalandar',
      'PS Maharajganj',
      'PS Tarun',
      'PS Kumarganj',
      'Chowki Naya Ghat',
      'Chowki Hanumangarhi',
      'Chowki Tedhi Bazar',
      'Chowki Darshan Nagar',
      'SSP Ayodhya Escort',
      'SP City Staff Car',
      'CO Ayodhya Office',
      'Police Lines MT Reserve'
    ],
    'Traffic Police': [
      'Traffic Lines Ayodhya',
      'Chowki Naya Ghat Traffic',
      'Chowki Tedhi Bazar Post',
      'NH-27 Highway Interceptor',
      'Devkali Bypass Post',
      'Sahadatganj Traffic Zone',
      'CO Traffic Escort'
    ],
    'UP 112 (PRV)': [
      'PRV Zone 1 - Ayodhya Dham',
      'PRV Zone 2 - Cantt & Civil Lines',
      'PRV Zone 3 - Bikapur Corridor',
      'PRV Zone 4 - Rudauli NH-27',
      'PRV Zone 5 - Milkipur Sector',
      'PRV Zone 6 - Sohawal & Darshan Nagar',
      'Chowki Ram Ki Paidi PRV'
    ]
  };

  function getISTDateISO(refDate = new Date()) {
    if (refDate === null || refDate === undefined || refDate === '') return '';
    const d = refDate instanceof Date ? refDate : new Date(refDate);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(d);
    } catch (_e) {
      const istMs = d.getTime() + 330 * 60 * 1000;
      return new Date(istMs).toISOString().slice(0, 10);
    }
  }

  function formatISTDateTime(input = new Date()) {
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) return String(input || '').slice(0, 16).replace('T', ' ');
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).formatToParts(d);
      const map = {};
      parts.forEach((p) => (map[p.type] = p.value));
      const hh = map.hour === '24' ? '00' : map.hour;
      return `${map.year}-${map.month}-${map.day} ${hh}:${map.minute}`;
    } catch (_e) {
      const istMs = d.getTime() + 330 * 60 * 1000;
      return new Date(istMs).toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function addDaysISO(baseDate, offsetDays) {
    const baseISO = getISTDateISO(baseDate);
    if (!baseISO) return '';
    const d = new Date(baseISO + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function parseStrictISODateUTC(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(str || '').trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mon = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(Date.UTC(y, mon - 1, day));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mon - 1 || d.getUTCDate() !== day) {
      return null;
    }
    return d;
  }

  function daysBetweenISO(targetISO, refDate) {
    if (!targetISO) return NaN;
    const t = parseStrictISODateUTC(targetISO);
    const r = parseStrictISODateUTC(getISTDateISO(refDate));
    if (!t || !r) return NaN;
    return Math.round((t - r) / (1000 * 60 * 60 * 24));
  }

  function evaluateVehicleDocs(vehicle, refDate = new Date()) {
    const docs = vehicle.documents || {};
    const entries = [
      { key: 'serviceExpiry', label: 'Servicing Due', shortLabel: 'Servicing', date: docs.serviceExpiry },
      { key: 'pucExpiry', label: 'PUC Certificate', shortLabel: 'PUC', date: docs.pucExpiry },
      { key: 'fitnessExpiry', label: 'Fitness Certificate', shortLabel: 'Fitness', date: docs.fitnessExpiry },
      { key: 'rcExpiry', label: 'RC / Registration', shortLabel: 'RC', date: docs.rcExpiry }
    ];

    let minDays = Infinity;
    let expiredCount = 0;
    let expiringSoonCount = 0;
    let within7Count = 0;
    let within15Count = 0;
    let within30Count = 0;

    const evaluated = entries.map((entry) => {
      if (!entry.date) {
        return {
          key: entry.key,
          label: entry.label,
          shortLabel: entry.shortLabel,
          date: 'Not set',
          daysLeft: null,
          health: 'valid',
          tier: 'valid'
        };
      }
      const daysLeft = daysBetweenISO(entry.date, refDate);
      if (Number.isNaN(daysLeft)) {
        expiredCount += 1;
        return {
          key: entry.key,
          label: entry.label,
          shortLabel: entry.shortLabel,
          date: entry.date,
          daysLeft: -1,
          health: 'expired',
          tier: 'expired'
        };
      }
      if (daysLeft < minDays) minDays = daysLeft;
      let health = 'valid';
      let tier = 'valid';
      if (daysLeft < 0) {
        health = 'expired';
        tier = 'expired';
        expiredCount += 1;
      } else if (daysLeft <= 7) {
        health = 'expiring';
        tier = '7d';
        expiringSoonCount += 1;
        within7Count += 1;
        within15Count += 1;
        within30Count += 1;
      } else if (daysLeft <= 15) {
        health = 'expiring';
        tier = '15d';
        expiringSoonCount += 1;
        within15Count += 1;
        within30Count += 1;
      } else if (daysLeft <= 30) {
        health = 'expiring';
        tier = '30d';
        expiringSoonCount += 1;
        within30Count += 1;
      }
      return {
        key: entry.key,
        label: entry.label,
        shortLabel: entry.shortLabel,
        date: entry.date,
        daysLeft,
        health,
        tier
      };
    });

    const overallHealth =
      expiredCount > 0 ? 'expired' : expiringSoonCount > 0 ? 'expiring' : 'valid';
    const urgencyTier =
      expiredCount > 0 ? 'expired' : within7Count > 0 ? '7d' : within15Count > 0 ? '15d' : within30Count > 0 ? '30d' : 'valid';

    return {
      items: evaluated,
      minDays,
      expiredCount,
      expiringSoonCount,
      within7Count,
      within15Count,
      within30Count,
      hasAlert: expiredCount > 0 || expiringSoonCount > 0,
      overallHealth,
      urgencyTier
    };
  }

  function evaluateFuelEntry({ prevOdometer, newOdometer, liters, expectedKmpl }) {
    const prev = Number(prevOdometer) || 0;
    const curr = Number(newOdometer) || 0;
    const fuel = Math.max(0.1, Number(liters) || 0);
    const baseline = Math.max(0.5, Number(expectedKmpl) || 12);
    const distance = curr - prev;

    if (distance <= 0) {
      return {
        distance,
        efficiency: 0,
        expectedLiters: 0,
        varianceLiters: Number(fuel.toFixed(1)),
        variancePct: 100,
        reconciliationStatus: 'Discrepancy',
        reason: 'Odometer did not advance beyond previous reading (check logbook/meter).'
      };
    }

    const efficiency = Number((distance / fuel).toFixed(2));
    const exactExpected = distance / baseline;
    const expectedLiters = Number(exactExpected.toFixed(1));
    const varianceLiters = Number((fuel - exactExpected).toFixed(1));
    const variancePct = Number((((fuel - exactExpected) / Math.max(0.01, exactExpected)) * 100).toFixed(1));

    let reconciliationStatus = 'Verified';
    let reason = 'Fuel issued aligns with distance traveled.';
    if (variancePct >= 28 || efficiency < baseline * 0.72) {
      reconciliationStatus = 'Discrepancy';
      reason = `Excess fuel issued (+${varianceLiters} L / ${variancePct}% above expected) — suspected misuse or leakage.`;
    } else if (variancePct >= 15) {
      reconciliationStatus = 'Minor Variance';
      reason = `Fuel usage ${variancePct}% above baseline; monitor next trip.`;
    } else if (variancePct <= -40) {
      reconciliationStatus = 'Minor Variance';
      reason = `Fuel logged (${variancePct}% vs expected) is unusually low for distance traveled — verify top-up or odometer.`;
    }

    return {
      distance,
      efficiency,
      expectedLiters,
      varianceLiters,
      variancePct,
      reconciliationStatus,
      reason
    };
  }

  function formatFuelReason(log) {
    if (!log) return '';
    const raw = String(log.reason || '');
    const isHi = global.MTI18n && global.MTI18n.getLang && global.MTI18n.getLang() === 'hi';
    if (!isHi) return raw;
    if (raw.startsWith('Fuel issued aligns with distance traveled')) {
      return 'जारी ईंधन तय दूरी के अनुरूप है।';
    }
    if (raw.startsWith('Odometer did not advance beyond previous reading')) {
      return 'ओडोमीटर पिछली रीडिंग से आगे नहीं बढ़ा (लॉगबुक/मीटर जांचें)।';
    }
    const excessMatch = /^Excess fuel issued \(\+([0-9.-]+) L \/ ([0-9.-]+)% above expected\)/.exec(raw);
    if (excessMatch) {
      return `अधिक ईंधन जारी (+${excessMatch[1]} ली. / अनुमान से ${excessMatch[2]}% अधिक) — दुरुपयोग या रिसाव की जांच करें।`;
    }
    const aboveMatch = /^Fuel usage ([0-9.-]+)% above baseline/.exec(raw);
    if (aboveMatch) {
      return `ईंधन खपत सामान्य स्तर से ${aboveMatch[1]}% अधिक; अगली ड्यूटी पर निगरानी रखें।`;
    }
    const lowMatch = /^Fuel logged \(([0-9.-]+)% vs expected\)/.exec(raw);
    if (lowMatch) {
      return `दूरी की तुलना में दर्ज ईंधन (${lowMatch[1]}%) काफी कम है — टैंक टॉप-अप या ओडोमीटर जांचें।`;
    }
    return raw;
  }

  function evaluateMileage(vehicle) {
    const rawOrig = vehicle.originalMileage;
    const parsedOrig = Number(rawOrig);
    const hasOrig = rawOrig !== undefined && rawOrig !== null && rawOrig !== '' && Number.isFinite(parsedOrig);
    const original = hasOrig ? Math.max(0, parsedOrig) : 14;
    const rawCurr = vehicle.currentMileage;
    const parsedCurr = Number(rawCurr);
    const hasCurr = rawCurr !== undefined && rawCurr !== null && rawCurr !== '' && Number.isFinite(parsedCurr);
    const current = hasCurr ? Math.max(0, parsedCurr) : original;
    const thresholdPct = Math.max(1, Math.min(80, Number(vehicle.mileageThresholdPct) || 20));
    const rawDropPct = original > 0 ? ((original - current) / original) * 100 : 0;
    const dropPct = Number(rawDropPct.toFixed(1));
    const minAcceptable = Number((original * (1 - thresholdPct / 100)).toFixed(1));
    const isPoorPerforming = original > 0 && rawDropPct >= thresholdPct;
    const unitLabel = L('km/L', 'किमी/ली.');
    const varianceLabelEn =
      dropPct > 0
        ? `-${dropPct}% drop`
        : dropPct < 0
        ? `+${Math.abs(dropPct)}% better`
        : '0% variance';
    const varianceLabel =
      dropPct > 0
        ? L(`-${dropPct}% drop`, `-${dropPct}% कम`)
        : dropPct < 0
        ? L(`+${Math.abs(dropPct)}% better`, `+${Math.abs(dropPct)}% बेहतर`)
        : L('0% variance', '0% अंतर');

    return {
      original,
      current,
      thresholdPct,
      dropPct,
      minAcceptable,
      isPoorPerforming,
      unitLabel,
      varianceLabel,
      varianceLabelEn
    };
  }

  function formatDaysLeftBadge(dateISO, refDate = new Date()) {
    if (!dateISO) return { daysLeft: null, text: L('Not set', 'सेट नहीं'), cls: 'is-warn' };
    const daysLeft = daysBetweenISO(dateISO, refDate);
    if (Number.isNaN(daysLeft)) return { daysLeft: null, text: L('Invalid date', 'अमान्य तिथि'), cls: 'is-exp' };
    if (daysLeft < 0) return { daysLeft, text: L(`Expired ${Math.abs(daysLeft)}d ago`, `${Math.abs(daysLeft)} दिन पहले समाप्त`), cls: 'is-exp' };
    if (daysLeft === 0) return { daysLeft, text: L('Due Today', 'आज देय'), cls: 'is-exp' };
    if (daysLeft <= 30) return { daysLeft, text: L(`${daysLeft}d left`, `${daysLeft} दिन शेष`), cls: 'is-warn' };
    return { daysLeft, text: L(`${daysLeft}d left`, `${daysLeft} दिन शेष`), cls: 'is-ok' };
  }

  global.MTData = {
    DEPARTMENTS,
    VEHICLE_TYPES,
    FUEL_TYPES,
    ROLES,
    normalizeRoleId,
    UNITS,
    evaluateVehicleDocs,
    evaluateMileage,
    evaluateFuelEntry,
    formatFuelReason,
    formatDaysLeftBadge,
    daysBetweenISO,
    getISTDateISO,
    formatISTDateTime,
    addDaysISO
  };
})(window);
