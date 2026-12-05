/* ==========================================================================
   Ayodhya Police MT Branch - Fleet Domain Catalog, RBAC & Analytics Engine
   ========================================================================== */

(function (global) {
  'use strict';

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

  // Exact allocation matrix totaling 222 vehicles:
  // Civil Police: 16 + 38 + 14 + 42 = 110
  // Traffic Police: 4 + 10 + 6 + 16 = 36
  // UP 112 (PRV): 2 + 44 + 4 + 26 = 76
  // Total = 222
  const FLEET_BLUEPRINT = [
    { dept: 'Civil Police', type: 'Heavy', count: 16 },
    { dept: 'Civil Police', type: 'Medium', count: 38 },
    { dept: 'Civil Police', type: 'Light (Small)', count: 14 },
    { dept: 'Civil Police', type: 'Two-Wheeler (Motorcycle)', count: 42 },

    { dept: 'Traffic Police', type: 'Heavy', count: 4 },
    { dept: 'Traffic Police', type: 'Medium', count: 10 },
    { dept: 'Traffic Police', type: 'Light (Small)', count: 6 },
    { dept: 'Traffic Police', type: 'Two-Wheeler (Motorcycle)', count: 16 },

    { dept: 'UP 112 (PRV)', type: 'Heavy', count: 2 },
    { dept: 'UP 112 (PRV)', type: 'Medium', count: 44 },
    { dept: 'UP 112 (PRV)', type: 'Light (Small)', count: 4 },
    { dept: 'UP 112 (PRV)', type: 'Two-Wheeler (Motorcycle)', count: 26 }
  ];

  const MODEL_CATALOG = {
    'Civil Police': {
      'Heavy': [
        { make: 'Tata', model: 'LPO 1613 Troop Carrier Bus', fuel: 'Diesel', seats: '42', cc: '5675 cc' },
        { make: 'Ashok Leyland', model: 'Viking Prisoner Van', fuel: 'Diesel', seats: '32', cc: '5759 cc' },
        { make: 'Force', model: 'Vajra Riot Control Vehicle', fuel: 'Diesel', seats: '14', cc: '2596 cc' },
        { make: 'Tata', model: 'SFC 709E Logistics Truck', fuel: 'Diesel', seats: '3+18', cc: '3783 cc' }
      ],
      'Medium': [
        { make: 'Mahindra', model: 'Bolero B6 Thana Mobile', fuel: 'Diesel', seats: '7', cc: '1493 cc' },
        { make: 'Mahindra', model: 'Scorpio-N Z4 Escort SUV', fuel: 'Diesel', seats: '7', cc: '2184 cc' },
        { make: 'Tata', model: 'Safari Storme CO Patrol', fuel: 'Diesel', seats: '7', cc: '2179 cc' },
        { make: 'Mahindra', model: 'TUV300 Plus QRT', fuel: 'Diesel', seats: '9', cc: '2179 cc' }
      ],
      'Light (Small)': [
        { make: 'Maruti Suzuki', model: 'Ciaz Staff Sedan', fuel: 'Petrol', seats: '5', cc: '1462 cc' },
        { make: 'Maruti Suzuki', model: 'Swift Dzire Gazetted Car', fuel: 'Petrol', seats: '5', cc: '1197 cc' },
        { make: 'Maruti Suzuki', model: 'Eeco Utility Van', fuel: 'Petrol', seats: '7', cc: '1197 cc' },
        { make: 'Maruti Suzuki', model: 'Gypsy King Field 4x4', fuel: 'Petrol', seats: '8', cc: '1298 cc' }
      ],
      'Two-Wheeler (Motorcycle)': [
        { make: 'TVS', model: 'Apache RTR 160 Chetak', fuel: 'Petrol', seats: '2', cc: '159.7 cc' },
        { make: 'Bajaj', model: 'Pulsar 150 Beat Patrol', fuel: 'Petrol', seats: '2', cc: '149.5 cc' },
        { make: 'Hero', model: 'Splendor+ Thana Dak Bike', fuel: 'Petrol', seats: '2', cc: '97.2 cc' },
        { make: 'Royal Enfield', model: 'Classic 350 Escort', fuel: 'Petrol', seats: '2', cc: '349 cc' }
      ]
    },
    'Traffic Police': {
      'Heavy': [
        { make: 'Tata', model: 'LPT 1618 Hydraulic Recovery Crane', fuel: 'Diesel', seats: '3', cc: '5883 cc' },
        { make: 'Ashok Leyland', model: 'Ecomet Heavy Towing Truck', fuel: 'Diesel', seats: '3', cc: '3839 cc' }
      ],
      'Medium': [
        { make: 'Toyota', model: 'Innova Crysta Traffic Interceptor', fuel: 'Diesel', seats: '7', cc: '2393 cc' },
        { make: 'Mahindra', model: 'Scorpio Traffic Radar Van', fuel: 'Diesel', seats: '7', cc: '2184 cc' },
        { make: 'Maruti Suzuki', model: 'Ertiga Highway Patrol', fuel: 'Petrol', seats: '7', cc: '1462 cc' }
      ],
      'Light (Small)': [
        { make: 'Maruti Suzuki', model: 'Baleno Traffic Enforcement', fuel: 'Petrol', seats: '5', cc: '1197 cc' },
        { make: 'Tata', model: 'Tigor Sedan City Traffic', fuel: 'Petrol', seats: '5', cc: '1199 cc' },
        { make: 'Maruti Suzuki', model: 'WagonR Booth Patrol', fuel: 'Petrol', seats: '5', cc: '998 cc' }
      ],
      'Two-Wheeler (Motorcycle)': [
        { make: 'Royal Enfield', model: 'Bullet 350 Traffic Pilot', fuel: 'Petrol', seats: '2', cc: '349 cc' },
        { make: 'TVS', model: 'Apache RTR 180 Traffic Hawk', fuel: 'Petrol', seats: '2', cc: '177.4 cc' },
        { make: 'Bajaj', model: 'Avenger 220 Cruise Escort', fuel: 'Petrol', seats: '2', cc: '220 cc' }
      ]
    },
    'UP 112 (PRV)': {
      'Heavy': [
        { make: 'Force', model: 'Traveller Mobile Command Center', fuel: 'Diesel', seats: '12', cc: '2596 cc' },
        { make: 'Tata', model: 'Winger Emergency Response Unit', fuel: 'Diesel', seats: '10', cc: '2179 cc' }
      ],
      'Medium': [
        { make: 'Mahindra', model: 'Scorpio Classic UP-112 PRV', fuel: 'Diesel', seats: '7', cc: '2184 cc' },
        { make: 'Toyota', model: 'Innova UP-112 PRV', fuel: 'Diesel', seats: '7', cc: '2393 cc' },
        { make: 'Mahindra', model: 'Bolero Neo UP-112 PRV', fuel: 'Diesel', seats: '7', cc: '1493 cc' }
      ],
      'Light (Small)': [
        { make: 'Maruti Suzuki', model: 'Celerio Urban PRV Lite', fuel: 'Petrol', seats: '5', cc: '998 cc' },
        { make: 'Tata', model: 'Tiago Narrow-Lane PRV', fuel: 'Petrol', seats: '5', cc: '1199 cc' }
      ],
      'Two-Wheeler (Motorcycle)': [
        { make: 'TVS', model: 'Apache RTR 160 PRV-2W', fuel: 'Petrol', seats: '2', cc: '159.7 cc' },
        { make: 'Bajaj', model: 'Pulsar NS160 PRV-2W', fuel: 'Petrol', seats: '2', cc: '160.3 cc' }
      ]
    }
  };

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

  function daysBetweenISO(targetISO, refDate) {
    if (!targetISO) return NaN;
    const t = new Date(String(targetISO).slice(0, 10) + 'T00:00:00Z');
    const r = new Date(getISTDateISO(refDate) + 'T00:00:00Z');
    return Math.round((t - r) / (1000 * 60 * 60 * 24));
  }

  function evaluateVehicleDocs(vehicle, refDate = new Date()) {
    const docs = vehicle.documents || {};
    const entries = [
      { key: 'serviceExpiry', label: 'Servicing Due', shortLabel: 'Servicing', date: docs.serviceExpiry || addDaysISO(refDate, 90) },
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
    const expectedLiters = Number((distance / baseline).toFixed(1));
    const varianceLiters = Number((fuel - expectedLiters).toFixed(1));
    const variancePct = Number((((fuel - expectedLiters) / Math.max(0.1, expectedLiters)) * 100).toFixed(1));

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

  function evaluateMileage(vehicle) {
    const original = Math.max(0.1, Number(vehicle.originalMileage) || 14);
    const rawCurr = vehicle.currentMileage;
    const parsedCurr = Number(rawCurr);
    const hasCurr = rawCurr !== undefined && rawCurr !== null && rawCurr !== '' && Number.isFinite(parsedCurr);
    const current = hasCurr ? Math.max(0, parsedCurr) : original;
    const thresholdPct = Math.max(1, Math.min(80, Number(vehicle.mileageThresholdPct) || 20));
    const rawDropPct = ((original - current) / original) * 100;
    const dropPct = Number(rawDropPct.toFixed(1));
    const minAcceptable = Number((original * (1 - thresholdPct / 100)).toFixed(1));
    const isPoorPerforming = dropPct >= thresholdPct;
    const unitLabel = 'km/L';
    const varianceLabel =
      dropPct > 0 ? `-${dropPct}% drop` : dropPct < 0 ? `+${Math.abs(dropPct)}% better` : '0% variance';

    return {
      original,
      current,
      thresholdPct,
      dropPct,
      minAcceptable,
      isPoorPerforming,
      unitLabel,
      varianceLabel
    };
  }

  function formatDaysLeftBadge(dateISO, refDate = new Date()) {
    if (!dateISO) return { daysLeft: null, text: 'Not set', cls: 'is-warn' };
    const daysLeft = daysBetweenISO(dateISO, refDate);
    if (Number.isNaN(daysLeft)) return { daysLeft: null, text: 'Invalid date', cls: 'is-exp' };
    if (daysLeft < 0) return { daysLeft, text: `Expired ${Math.abs(daysLeft)}d ago`, cls: 'is-exp' };
    if (daysLeft === 0) return { daysLeft, text: 'Due Today', cls: 'is-exp' };
    if (daysLeft <= 30) return { daysLeft, text: `${daysLeft}d left`, cls: 'is-warn' };
    return { daysLeft, text: `${daysLeft}d left`, cls: 'is-ok' };
  }

  global.MTData = {
    DEPARTMENTS,
    VEHICLE_TYPES,
    FUEL_TYPES,
    ROLES,
    normalizeRoleId,
    UNITS,
    MODEL_CATALOG,
    evaluateVehicleDocs,
    evaluateMileage,
    evaluateFuelEntry,
    formatDaysLeftBadge,
    daysBetweenISO,
    getISTDateISO,
    formatISTDateTime,
    addDaysISO
  };
})(window);
