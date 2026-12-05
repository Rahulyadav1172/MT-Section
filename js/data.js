/* ==========================================================================
   Ayodhya Police MT Branch - Seed Dataset & Role Definitions
   Exact 222-vehicle fleet across 3 Departments x 4 Vehicle Classes
   ========================================================================== */

(function (global) {
  'use strict';

  const DEPARTMENTS = ['Civil Police', 'Traffic Police', 'UP 112 (PRV)'];
  const VEHICLE_TYPES = ['Heavy', 'Medium', 'Light (Small)', 'Two-Wheeler (Motorcycle)'];

  const ROLES = {
    super_admin: {
      id: 'super_admin',
      title: 'Super Admin',
      shortLabel: 'SUPER ADMIN',
      officerName: 'SSP Ayodhya',
      badgeId: 'IPS-UP-2014',
      username: 'ssp.ayodhya',
      aliases: ['superadmin', 'super_admin', 'ssp', 'ssp.ayodhya', 'ssp@ayodhyapolice.in'],
      password: 'SSP@2026',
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
      username: 'mto.ayodhya',
      aliases: ['admin', 'mto', 'mto.ayodhya', 'deo.mtlines', 'admin@ayodhyapolice.in', 'mto@ayodhyapolice.in'],
      password: 'MTO@2026',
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
    const val = String(rawRole || '').trim().toLowerCase();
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
        { make: 'Maruti Suzuki', model: 'Eeco Utility Van', fuel: 'Petrol/CNG', seats: '7', cc: '1197 cc' },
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
        { make: 'Maruti Suzuki', model: 'Ertiga Highway Patrol', fuel: 'Petrol/CNG', seats: '7', cc: '1462 cc' }
      ],
      'Light (Small)': [
        { make: 'Maruti Suzuki', model: 'Baleno Traffic Enforcement', fuel: 'Petrol', seats: '5', cc: '1197 cc' },
        { make: 'Tata', model: 'Tigor EV City Traffic', fuel: 'Electric', seats: '5', cc: 'EV 26 kWh' },
        { make: 'Maruti Suzuki', model: 'WagonR Booth Patrol', fuel: 'CNG', seats: '5', cc: '998 cc' }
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

  const DRIVER_NAMES = [
    'HC Rajendra Singh', 'Const. Amit Tiwari', 'HC Pradeep Kumar Yadav', 'Const. Vineet Verma',
    'HC Dinesh Pandey', 'Const. Saurabh Mishra', 'HC Manoj Chauhan', 'Const. Deepak Nishad',
    'HC Rajesh Maurya', 'Const. Ashish Shukla', 'HC Santosh Dubey', 'Const. Rohit Yadav',
    'HC Anil Upadhyay', 'Const. Pankaj Gautam', 'HC Suresh Rawat', 'Const. Vikas Patel',
    'HC Arvind Pathak', 'Const. Manish Srivastava', 'HC Ramesh Tripathi', 'Const. Vivek Singh',
    'HC Brijesh Kumar', 'Const. Nitin Awasthi', 'HC Kamlesh Pal', 'Const. Gaurav Gupta'
  ];

  const WORKSHOP_NOTES = [
    'Periodic 10,000 km engine oil & filter service',
    'Brake pad replacement & hydraulic line bleed',
    'Clutch plate overhaul & transmission fluid top-up',
    'Battery replacement (Exide 12V heavy duty) & alternator check',
    'Siren, beacon lightbar & wireless VHF wiring repair',
    'Suspension bush & leaf spring alignment',
    'AC compressor gas refill & radiator flush',
    'Front tyre pair replacement & wheel balancing'
  ];

  function addDaysISO(baseDate, offsetDays) {
    const d = new Date(baseDate.getTime());
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }

  function daysBetweenISO(targetISO, refDate) {
    const t = new Date(targetISO + 'T00:00:00');
    const r = new Date(refDate.toISOString().slice(0, 10) + 'T00:00:00');
    return Math.round((t - r) / (1000 * 60 * 60 * 24));
  }

  function pad(num, len) {
    return String(num).padStart(len, '0');
  }

  function createInitialDataset() {
    const today = new Date();
    const vehicles = [];
    const auditLogs = [
      {
        id: 'AUD-1001',
        timestamp: addDaysISO(today, -2) + ' 09:40',
        actor: 'SSP Ayodhya (SSP)',
        action: 'Fleet Inspection Sign-Off',
        details: 'Verified Ram Janmabhoomi & Traffic Corridor vehicle deployment readiness (222 fleet units).'
      },
      {
        id: 'AUD-1002',
        timestamp: addDaysISO(today, -1) + ' 14:15',
        actor: 'RI / MTO Police Lines (MTO)',
        action: 'Workshop Allocation',
        details: 'Moved 4 PRV units to Police Lines MT Workshop for quarterly preventive maintenance.'
      },
      {
        id: 'AUD-1003',
        timestamp: addDaysISO(today, 0) + ' 08:30',
        actor: 'Const. Clerk (MT Yard) (DEO)',
        action: 'Morning Roll-Call Log',
        details: 'Updated daily odometer readings and fuel issue slips for Civil Police mobile vans.'
      }
    ];

    let serialIndex = 0;

    FLEET_BLUEPRINT.forEach((group) => {
      const models = MODEL_CATALOG[group.dept][group.type];
      const units = UNITS[group.dept];

      for (let i = 0; i < group.count; i++) {
        serialIndex += 1;
        const spec = models[(i + serialIndex) % models.length];
        const unit = units[(i * 3 + serialIndex) % units.length];
        const driver = DRIVER_NAMES[(serialIndex * 5 + i) % DRIVER_NAMES.length];
        const pno = '1' + pad(100000 + ((serialIndex * 7919) % 880000), 6);
        const driverMobile = '+91 94544 ' + pad(10000 + ((serialIndex * 3571) % 89999), 5);

        // Realistic Registration Number: UP-42-G / UP-42-AG / UP-32-BG (UP 112 HQ series)
        let regNo;
        if (group.dept === 'UP 112 (PRV)') {
          const series = serialIndex % 3 === 0 ? 'UP-32-BG' : 'UP-42-AG';
          regNo = `${series}-${pad(1100 + serialIndex * 7, 4)}`;
        } else if (group.dept === 'Traffic Police') {
          regNo = `UP-42-TG-${pad(300 + serialIndex * 3, 4)}`;
        } else {
          const series = serialIndex % 4 === 0 ? 'UP-42-AG' : 'UP-42-G';
          regNo = `${series}-${pad(100 + serialIndex * 9, 4)}`;
        }

        const callSign =
          group.dept === 'UP 112 (PRV)'
            ? `PRV-${pad(900 + i + 1, 4)}`
            : group.dept === 'Traffic Police'
            ? `TRF-${pad(40 + i + 1, 3)}`
            : `AYD-MT-${pad(serialIndex, 3)}`;

        // Status distribution across 222:
        // ~184 Active, ~24 Under Maintenance, ~14 Reserve
        let status = 'Active';
        if (serialIndex % 9 === 0) {
          status = 'Under Maintenance';
        } else if (serialIndex % 16 === 0) {
          status = 'Reserve';
        }

        // Document & Servicing compliance distribution:
        // Spread alerts across Servicing, Insurance, PUC, and Fitness in <=7d, <=15d, <=30d, and Expired tiers
        let rcOffset = 420 + ((serialIndex * 23) % 900);
        let insOffset = 95 + ((serialIndex * 19) % 260);
        let fitOffset = 110 + ((serialIndex * 29) % 300);
        let pucOffset = 65 + ((serialIndex * 17) % 140);
        let svcOffset = 50 + ((serialIndex * 13) % 130);

        if (serialIndex % 37 === 0) {
          // Expired document / servicing alert (6 vehicles)
          if (serialIndex % 2 === 0) insOffset = -((serialIndex % 9) + 2);
          else svcOffset = -((serialIndex % 7) + 1);
        } else if (serialIndex % 29 === 0) {
          // Critical <= 7 days (7 vehicles)
          if (serialIndex % 3 === 0) svcOffset = 2 + (serialIndex % 5);
          else if (serialIndex % 3 === 1) pucOffset = 1 + (serialIndex % 6);
          else insOffset = 3 + (serialIndex % 4);
        } else if (serialIndex % 23 === 0) {
          // Urgent <= 15 days (9 vehicles)
          if (serialIndex % 2 === 0) fitOffset = 8 + (serialIndex % 7);
          else svcOffset = 9 + (serialIndex % 6);
        } else if (serialIndex % 19 === 0) {
          // Upcoming <= 30 days (9 vehicles)
          if (serialIndex % 2 === 0) pucOffset = 16 + (serialIndex % 13);
          else insOffset = 18 + (serialIndex % 12);
        }

        const year = 2018 + ((serialIndex * 3) % 8); // 2018 - 2025
        const odometer =
          group.type === 'Two-Wheeler (Motorcycle)'
            ? 14200 + ((serialIndex * 1347) % 48000)
            : group.type === 'Heavy'
            ? 42000 + ((serialIndex * 2411) % 125000)
            : 26500 + ((serialIndex * 1987) % 96000);

        // Original vs Current Mileage (km/L)
        let originalMileage = 14.0;
        if (group.type === 'Heavy') {
          originalMileage = Number((4.5 + ((serialIndex % 4) * 0.4)).toFixed(1));
        } else if (group.type === 'Medium') {
          originalMileage = Number((12.0 + ((serialIndex % 5) * 0.6)).toFixed(1));
        } else if (group.type === 'Light (Small)') {
          originalMileage = spec.fuel === 'Electric' ? 7.2 : Number((16.5 + ((serialIndex % 5) * 0.8)).toFixed(1));
        } else {
          originalMileage = Number((44.0 + ((serialIndex % 6) * 2.5)).toFixed(1));
        }

        // Flag ~18 vehicles as Poor Performing / High Fuel Consumption (>=20% mileage drop)
        const isPoorSeed = serialIndex % 12 === 0;
        const dropFactor = isPoorSeed
          ? 0.23 + ((serialIndex % 4) * 0.03) // 23% - 32% drop
          : 0.04 + ((serialIndex % 5) * 0.025); // 4% - 14% normal wear
        const currentMileage = Number((originalMileage * (1 - dropFactor)).toFixed(1));

        // 3-to-5-year repair & maintenance expense history
        const maintenanceHistory = [];
        const currentYear = today.getFullYear();
        const historyYears = Math.min(5, Math.max(3, currentYear - year + 1));
        for (let yrOffset = 0; yrOffset < historyYears; yrOffset++) {
          const entryDaysAgo = yrOffset === 0
            ? (status === 'Under Maintenance' ? 2 : 18 + (serialIndex % 45))
            : yrOffset * 365 + ((serialIndex * 17) % 180);
          const baseCost =
            group.type === 'Heavy'
              ? 11500
              : group.type === 'Medium'
              ? 6400
              : group.type === 'Light (Small)'
              ? 4200
              : 1450;
          const cost = Math.round(baseCost + ((serialIndex * 313 + yrOffset * 1850) % (baseCost * 1.4)));
          maintenanceHistory.push({
            id: `JC-${2100 + serialIndex * 5 - yrOffset}`,
            date: addDaysISO(today, -entryDaysAgo),
            workshop:
              (serialIndex + yrOffset) % 2 === 0
                ? 'Police Lines MT Workshop, Ayodhya'
                : 'Authorized OEM Service Center, Faizabad Rd',
            work: WORKSHOP_NOTES[(serialIndex + yrOffset) % WORKSHOP_NOTES.length],
            cost,
            state: yrOffset === 0 && status === 'Under Maintenance' ? 'In Progress' : 'Completed',
            jobCardFile: null,
            billFile: null
          });
        }

        // Seed 2 recent Fuel & Logbook Reconciliation entries per vehicle
        const expectedKmpl = currentMileage;
        const baseLiters =
          group.type === 'Two-Wheeler (Motorcycle)'
            ? 8 + (serialIndex % 5)
            : group.type === 'Heavy'
            ? 65 + ((serialIndex * 3) % 35)
            : 30 + ((serialIndex * 2) % 20);
        const olderDist = Math.round(baseLiters * expectedKmpl * 0.96);
        // Flag ~12 vehicles with fuel discrepancy / suspected misuse
        const hasFuelDiscrepancy = serialIndex % 18 === 0;
        const latestLiters = baseLiters;
        const latestDist = hasFuelDiscrepancy
          ? Math.round(latestLiters * expectedKmpl * 0.54) // ~46% short distance for fuel issued -> discrepancy
          : Math.round(latestLiters * expectedKmpl * (0.92 + ((serialIndex % 4) * 0.03)));
        const prevOdo2 = Math.max(500, odometer - latestDist - olderDist);
        const prevOdo1 = odometer - latestDist;

        const fuelLogs = [
          {
            id: `FL-${3000 + serialIndex * 2}`,
            date: addDaysISO(today, -(2 + (serialIndex % 5))),
            slipNo: `SLIP-${4200 + serialIndex}`,
            liters: latestLiters,
            prevOdometer: prevOdo1,
            odometer,
            ...evaluateFuelEntry({
              prevOdometer: prevOdo1,
              newOdometer: odometer,
              liters: latestLiters,
              expectedKmpl
            }),
            notes: hasFuelDiscrepancy
              ? 'Unexplained excess fuel vs logged patrol km — flagged for MTO verification'
              : 'Verified Police Lines Petrol Pump slip'
          },
          {
            id: `FL-${3000 + serialIndex * 2 - 1}`,
            date: addDaysISO(today, -(11 + (serialIndex % 6))),
            slipNo: `SLIP-${4000 + serialIndex}`,
            liters: baseLiters,
            prevOdometer: prevOdo2,
            odometer: prevOdo1,
            ...evaluateFuelEntry({
              prevOdometer: prevOdo2,
              newOdometer: prevOdo1,
              liters: baseLiters,
              expectedKmpl
            }),
            notes: 'Routine fuel issue & logbook sign-off'
          }
        ];

        vehicles.push({
          id: `VEH-${pad(serialIndex, 3)}`,
          regNo,
          callSign,
          department: group.dept,
          vehicleType: group.type,
          make: spec.make,
          model: spec.model,
          fullName: `${spec.make} ${spec.model}`,
          year,
          fuelType: spec.fuel,
          engineCC: spec.cc,
          seating: spec.seats,
          unit,
          driverName: driver,
          driverPNO: pno,
          driverMobile,
          status,
          odometer,
          originalMileage,
          currentMileage,
          mileageThresholdPct: 20,
          chassisNo: `MA1AYD${year}${pad(serialIndex * 13, 6)}`,
          photos: {
            engine: null,
            interior: null,
            exterior: null
          },
          documents: {
            serviceExpiry: addDaysISO(today, svcOffset),
            rcExpiry: addDaysISO(today, rcOffset),
            insuranceExpiry: addDaysISO(today, insOffset),
            fitnessExpiry: addDaysISO(today, fitOffset),
            pucExpiry: addDaysISO(today, pucOffset)
          },
          maintenanceHistory,
          fuelLogs,
          lastUpdated: addDaysISO(today, -(serialIndex % 7))
        });
      }
    });

    return { vehicles, auditLogs };
  }

  function evaluateVehicleDocs(vehicle, refDate = new Date()) {
    const docs = vehicle.documents || {};
    const entries = [
      { key: 'serviceExpiry', label: 'Servicing Due', shortLabel: 'Servicing', date: docs.serviceExpiry || addDaysISO(refDate, 90) },
      { key: 'insuranceExpiry', label: 'Insurance Policy', shortLabel: 'Insurance', date: docs.insuranceExpiry },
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
      const daysLeft = daysBetweenISO(entry.date, refDate);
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
    const current = Math.max(0, Number(vehicle.currentMileage) || original);
    const thresholdPct = Math.max(1, Math.min(80, Number(vehicle.mileageThresholdPct) || 20));
    const dropPct = ((original - current) / original) * 100;
    const minAcceptable = Number((original * (1 - thresholdPct / 100)).toFixed(1));
    const isPoorPerforming = dropPct >= thresholdPct || current < minAcceptable;
    const unitLabel = vehicle.fuelType === 'Electric' ? 'km/kWh' : 'km/L';

    return {
      original,
      current,
      thresholdPct,
      dropPct: Number(dropPct.toFixed(1)),
      minAcceptable,
      isPoorPerforming,
      unitLabel
    };
  }

  global.MTData = {
    DEPARTMENTS,
    VEHICLE_TYPES,
    ROLES,
    normalizeRoleId,
    UNITS,
    MODEL_CATALOG,
    createInitialDataset,
    evaluateVehicleDocs,
    evaluateMileage,
    evaluateFuelEntry,
    daysBetweenISO
  };
})(window);
