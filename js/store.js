/* ==========================================================================
   Ayodhya Police MT Branch - State Store, RBAC & Filtering Engine
   ========================================================================== */

(function (global) {
  'use strict';

  const SESSION_KEY = 'ayodhya_mt_session_v1';
  const CACHE_KEY = 'ayodhya_mt_cache_v1';

  const { DEPARTMENTS, VEHICLE_TYPES, ROLES, normalizeRoleId, evaluateVehicleDocs, evaluateMileage, evaluateFuelEntry, getISTDateISO, formatISTDateTime } = global.MTData;
  const sb = global.MTSupabase;
  const L = (en, hi) => (global.MTI18n ? global.MTI18n.L(en, hi) : en);
  const tDept = (d) => (global.MTI18n ? global.MTI18n.tDept(d) : d);

  const state = {
    currentUser: null, // authenticated role object
    backendMode: 'supabase',
    supabaseHealth: { reachable: false, schemaReady: false, checked: false },
    syncStatus: { syncing: false, lastSyncedAt: null, lastError: null },
    vehicles: [],
    auditLogs: [],
    userRoles: [],
    filters: {
      department: 'all',
      vehicleType: 'all',
      status: 'all',
      docHealth: 'all',
      fuelType: 'all',
      fuelPerf: 'all',
      search: ''
    },
    reminderTier: 'all', // 'all' | 'expired' | '7d' | '15d' | '30d'
    reminderType: 'all', // 'all' | 'serviceExpiry' | 'pucExpiry' | 'fitnessExpiry' | 'rcExpiry'
    sortBy: 'reg_asc',
    viewMode: 'grid', // 'grid' | 'table'
    perPage: 24,
    page: 1
  };

  const listeners = new Set();
  const errorListeners = new Set();

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function onSyncError(fn) {
    errorListeners.add(fn);
    return () => errorListeners.delete(fn);
  }

  function notify() {
    listeners.forEach((fn) => fn(state));
  }

  function emitSyncError(message) {
    errorListeners.forEach((fn) => fn(message));
  }

  function loadPersistedData() {
    const activeSbSession = sb && sb.getSession();
    const hasValidToken =
      Boolean(activeSbSession && activeSbSession.access_token) &&
      (Boolean(activeSbSession.refresh_token) || !activeSbSession.expires_at || Number(activeSbSession.expires_at) > Date.now());

    if (!hasValidToken) {
      if (sb) sb.signOut();
      try {
        localStorage.removeItem(SESSION_KEY);
        localStorage.removeItem(CACHE_KEY);
      } catch (_e) {}
      state.currentUser = null;
      state.vehicles = [];
      state.auditLogs = [];
      return;
    }

    try {
      const sess = localStorage.getItem(SESSION_KEY);
      if (sess) {
        const parsedSess = JSON.parse(sess);
        const roleId = normalizeRoleId(parsedSess.roleId);
        if (roleId && ROLES[roleId]) {
          state.currentUser = parsedSess.customOfficer
            ? { ...ROLES[roleId], ...parsedSess.customOfficer }
            : ROLES[roleId];
        }
      }
    } catch (_err) {
      state.currentUser = null;
    }

    if (state.currentUser) {
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed.vehicles)) state.vehicles = parsed.vehicles;
          if (Array.isArray(parsed.auditLogs)) state.auditLogs = parsed.auditLogs;
        }
      } catch (_err) {}
    }
  }

  async function initSupabaseConnection() {
    if (!sb) return;
    if (sb.getSession()) {
      await syncFromSupabase();
    } else {
      if (state.currentUser) {
        logout();
        return;
      }
      const health = await sb.checkSchemaHealth();
      state.supabaseHealth = { ...health, checked: true };
      notify();
    }
  }

  let syncSeq = 0;
  let syncInFlight = null;
  const photoUploadLocks = new Map();

  async function syncFromSupabase(filters = {}) {
    if (!sb || !sb.getSession()) {
      if (state.currentUser) logout();
      return { ok: false, error: L('Authentication required.', 'प्रमाणीकरण आवश्यक है।') };
    }
    const isUnfiltered = !filters || ((!filters.department || filters.department === 'all') && (!filters.vehicleType || filters.vehicleType === 'all') && (!filters.status || filters.status === 'all'));
    if (isUnfiltered && syncInFlight) {
      return syncInFlight;
    }

    const mySeq = ++syncSeq;
    state.syncStatus = { ...state.syncStatus, syncing: true, lastError: null };
    notify();

    const runSync = (async () => {
      try {
        const session = sb.getSession();
        if (!session || !session.user || !session.user.id) {
          logout();
          return { ok: false, error: L('Invalid session identity. Please sign in again.', 'सत्र पहचान अमान्य है। कृपया पुनः साइन इन करें।') };
        }
        if (sb.fetchMyUserRole) {
          const liveRoleRow = await sb.fetchMyUserRole(session.user.id);
          if (mySeq !== syncSeq) return { ok: true, count: state.vehicles.length, superseded: true };
          const liveRoleId = normalizeRoleId(liveRoleRow && liveRoleRow.role);
          if (!liveRoleRow || !liveRoleId || !ROLES[liveRoleId]) {
            logout();
            return { ok: false, error: L('Your officer role record is no longer active. Please contact Super Admin.', 'आपकी अधिकारी भूमिका सक्रिय नहीं है। कृपया सुपर एडमिन से संपर्क करें।') };
          }
          const refreshedUser = {
            ...ROLES[liveRoleId],
            officerName: liveRoleRow.officer_name || (state.currentUser && state.currentUser.officerName) || liveRoleRow.email,
            badgeId: liveRoleRow.badge_id || (state.currentUser && state.currentUser.badgeId) || 'UPP-AUTH',
            email: liveRoleRow.email || (state.currentUser && state.currentUser.email) || ''
          };
          state.currentUser = refreshedUser;
          try {
            localStorage.setItem(
              SESSION_KEY,
              JSON.stringify({
                roleId: refreshedUser.id,
                customOfficer: { officerName: refreshedUser.officerName, badgeId: refreshedUser.badgeId, email: refreshedUser.email }
              })
            );
          } catch (_e) {}
        }

        const bundle = await sb.fetchFleetBundle({ ...(isUnfiltered ? {} : filters), includeAudit: can('viewAudit') });
        if (mySeq !== syncSeq) {
          return { ok: true, count: state.vehicles.length, superseded: true };
        }
        if (Array.isArray(bundle.vehicles)) {
          state.vehicles = bundle.vehicles;
          state.auditLogs = can('viewAudit') && Array.isArray(bundle.auditLogs) ? bundle.auditLogs : [];
        }
        if (can('manageUsers') && sb.fetchAllUserRoles) {
          try {
            const fetchedRoles = await sb.fetchAllUserRoles();
            if (mySeq === syncSeq) state.userRoles = fetchedRoles;
          } catch (_e) {}
        }
        if (mySeq !== syncSeq) {
          return { ok: true, count: state.vehicles.length, superseded: true };
        }
        state.supabaseHealth = { reachable: true, schemaReady: true, checked: true };
        state.syncStatus = {
          syncing: false,
          lastSyncedAt: formatISTDateTime(new Date()),
          lastError: null
        };
        persistData();
        notify();
        return { ok: true, count: state.vehicles.length };
      } catch (err) {
        if (mySeq !== syncSeq) {
          return { ok: false, error: err.message || '', superseded: true };
        }
        const msg = err.message || L('Unable to refresh fleet records.', 'वाहन रिकॉर्ड रीफ़्रेश करने में असमर्थ।');
        state.syncStatus = { ...state.syncStatus, syncing: false, lastError: msg };
        if (err.status === 401) {
          logout();
          return { ok: false, error: L('Session expired. Please sign in again.', 'सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें।') };
        }
        notify();
        return { ok: false, error: msg };
      } finally {
        if (isUnfiltered) syncInFlight = null;
      }
    })();

    if (isUnfiltered) syncInFlight = runSync;
    return runSync;
  }

  async function loginWithSupabase(ident, password) {
    if (!sb) return { ok: false, error: L('Authentication service unavailable. Please refresh the page.', 'प्रमाणीकरण सेवा उपलब्ध नहीं है। कृपया पेज रीफ़्रेश करें।') };
    try {
      const authData = await sb.signInWithPassword(ident, password);
      const userId = authData.user && authData.user.id;
      let roleRow = null;
      if (userId) {
        try {
          roleRow = await sb.fetchMyUserRole(userId);
        } catch (roleErr) {
          console.warn('Role lookup failed:', roleErr);
          if (String(roleErr.message || '').toLowerCase().includes('permission denied')) {
            throw new Error(L('Unable to verify officer profile permissions. Please contact your system administrator.', 'अधिकारी प्रोफ़ाइल अनुमतियां सत्यापित नहीं हो सकीं। कृपया सिस्टम एडमिन से संपर्क करें।'));
          }
          throw roleErr;
        }
      }
      const detectedRoleId = normalizeRoleId(roleRow && roleRow.role);
      if (!roleRow || !detectedRoleId || !ROLES[detectedRoleId]) {
        await sb.signOut();
        return { ok: false, error: L('Officer role not mapped in directory. Contact Super Admin (SSP Ayodhya) to activate your account.', 'डायरेक्टरी में अधिकारी भूमिका मैप नहीं है। खाता सक्रिय करने हेतु सुपर एडमिन (SSP अयोध्या) से संपर्क करें।') };
      }
      const baseRole = ROLES[detectedRoleId];
      const userEmail = (authData.user && authData.user.email) || roleRow.email || ident;
      const userObj = {
        ...baseRole,
        officerName: roleRow.officer_name || userEmail,
        badgeId: roleRow.badge_id || 'UPP-AUTH',
        email: userEmail
      };

      state.currentUser = userObj;
      state.backendMode = 'supabase';
      try {
        localStorage.setItem(
          SESSION_KEY,
          JSON.stringify({
            roleId: userObj.id,
            customOfficer: { officerName: userObj.officerName, badgeId: userObj.badgeId, email: userEmail }
          })
        );
      } catch (_e) {}

      const syncRes = await syncFromSupabase();
      if (!syncRes.ok) {
        if (!state.currentUser) {
          return { ok: false, error: syncRes.error || L('Session could not be verified. Please sign in again.', 'सत्र सत्यापित नहीं हो सका। कृपया पुनः साइन इन करें।') };
        }
        state.syncStatus.lastError = syncRes.error;
      }
      addAudit('Portal Sign-In', `Signed in ${userObj.officerName} (${userObj.title}) to Ayodhya Police MT Portal.`);
      notify();
      return { ok: true, user: userObj, syncError: syncRes.ok ? null : syncRes.error };
    } catch (err) {
      return { ok: false, error: err.message || L('Authentication failed. Check Officer ID / Email & Password.', 'प्रमाणीकरण विफल। कृपया लॉगिन आईडी / ईमेल और पासवर्ड जांचें।') };
    }
  }

  function persistData() {
    if (!state.currentUser) return;
    const trimmedAudits = can('viewAudit') ? state.auditLogs.slice(0, 50) : [];
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          vehicles: state.vehicles,
          auditLogs: trimmedAudits
        })
      );
    } catch (_err) {
      try {
        const compactVehicles = state.vehicles.map((v) => ({
          ...v,
          maintenanceHistory: (v.maintenanceHistory || []).slice(0, 5),
          fuelLogs: (v.fuelLogs || []).slice(0, 5)
        }));
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            vehicles: compactVehicles,
            auditLogs: trimmedAudits
          })
        );
      } catch (_err2) {
        // Ignore quota errors cleanly
      }
    }
  }

  function logout() {
    syncSeq += 1;
    syncInFlight = null;
    state.currentUser = null;
    state.vehicles = [];
    state.auditLogs = [];
    state.userRoles = [];
    state.filters = { department: 'all', vehicleType: 'all', status: 'all', poorOnly: false, search: '' };
    state.reminderTier = 'all';
    state.reminderType = 'all';
    state.sortBy = 'status';
    state.viewMode = 'grid';
    state.perPage = 12;
    state.page = 1;
    state.syncStatus = { syncing: false, lastSyncedAt: null, lastError: null };
    if (sb) sb.signOut();
    if (global.MTGpsService && global.MTGpsService.resetTelemetry) {
      global.MTGpsService.resetTelemetry();
    }
    if (global.MTGpsMap && global.MTGpsMap.resetUIState) {
      global.MTGpsMap.resetUIState();
    }
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(CACHE_KEY);
    } catch (_e) {}
    notify();
  }

  function handleMutationError(err, fallbackMsg) {
    if (err && err.status === 401) {
      logout();
      return L('Session expired. Please sign in again.', 'सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें।');
    }
    return (err && err.message) || fallbackMsg;
  }

  function can(permission) {
    if (!state.currentUser) return false;
    return Boolean(state.currentUser.permissions[permission]);
  }

  function handleSyncError(label, err) {
    console.warn(`${label} error:`, err);
    const message = `${label}: ${(err && err.message) || L('Could not save changes.', 'बदलाव सहेजे नहीं जा सके।')}`;
    state.syncStatus = {
      ...state.syncStatus,
      syncing: false,
      lastError: message
    };
    emitSyncError(message);
    notify();
  }

  function addAudit(action, details) {
    const actor = state.currentUser
      ? `${state.currentUser.officerName} (${state.currentUser.shortLabel})`
      : 'System';
    if (can('viewAudit')) {
      const ts = formatISTDateTime(new Date());
      state.auditLogs.unshift({
        id: `AUD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
        timestamp: ts,
        actor,
        action,
        details
      });
      if (state.auditLogs.length > 100) state.auditLogs.length = 100;
      persistData();
    }
    if (sb && sb.getSession()) {
      sb.insertAuditLog(actor, action, details);
    }
  }

  // ==================== FILTERING & METRICS ====================
  function setFilter(patch) {
    Object.assign(state.filters, patch);
    state.page = 1;
    notify();
  }

  function resetFilters() {
    state.filters = {
      department: 'all',
      vehicleType: 'all',
      status: 'all',
      docHealth: 'all',
      fuelType: 'all',
      fuelPerf: 'all',
      search: ''
    };
    state.page = 1;
    notify();
  }

  function setSortBy(sortBy) {
    state.sortBy = sortBy;
    state.page = 1;
    notify();
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    notify();
  }

  function setPerPage(perPage) {
    state.perPage = Number(perPage) || 24;
    state.page = 1;
    notify();
  }

  function setPage(page) {
    state.page = Math.max(1, Number(page) || 1);
    notify();
  }

  function setReminderFilter({ tier, docType }) {
    if (tier !== undefined) state.reminderTier = tier;
    if (docType !== undefined) state.reminderType = docType;
    notify();
  }

  function getComplianceReminders() {
    const items = [];
    const counts = {
      all: 0,
      expired: 0,
      '7d': 0,
      '15d': 0,
      '30d': 0,
      byType: {
        serviceExpiry: 0,
        pucExpiry: 0,
        fitnessExpiry: 0,
        rcExpiry: 0
      }
    };

    state.vehicles.forEach((v) => {
      const evalDocs = evaluateVehicleDocs(v);
      evalDocs.items.forEach((doc) => {
        if (doc.tier === 'valid') return;
        counts.all += 1;
        if (doc.tier === 'expired') counts.expired += 1;
        if (doc.daysLeft >= 0 && doc.daysLeft <= 7) counts['7d'] += 1;
        if (doc.daysLeft >= 0 && doc.daysLeft <= 15) counts['15d'] += 1;
        if (doc.daysLeft >= 0 && doc.daysLeft <= 30) counts['30d'] += 1;
        if (counts.byType[doc.key] !== undefined) counts.byType[doc.key] += 1;

        items.push({
          vehicleId: v.id,
          regNo: v.regNo,
          callSign: v.callSign,
          fullName: v.fullName,
          department: v.department,
          unit: v.unit,
          driverName: v.driverName,
          driverMobile: v.driverMobile || '',
          docKey: doc.key,
          docLabel: doc.label,
          shortLabel: doc.shortLabel,
          date: doc.date,
          daysLeft: doc.daysLeft,
          tier: doc.tier
        });
      });
    });

    items.sort((a, b) => a.daysLeft - b.daysLeft);
    return { items, counts };
  }

  function getKPIs() {
    const total = state.vehicles.length;
    let active = 0;
    let maintenance = 0;
    let reserve = 0;
    let docAlerts = 0;
    let expiredDocs = 0;
    let expiringDocs = 0;

    state.vehicles.forEach((v) => {
      if (v.status === 'Active') active += 1;
      else if (v.status === 'Under Maintenance') maintenance += 1;
      else reserve += 1;

      const evalDocs = evaluateVehicleDocs(v);
      if (evalDocs.hasAlert) docAlerts += 1;
      if (evalDocs.overallHealth === 'expired') expiredDocs += 1;
      else if (evalDocs.overallHealth === 'expiring') expiringDocs += 1;
    });

    return {
      total,
      active,
      maintenance,
      reserve,
      docAlerts,
      expiredDocs,
      expiringDocs
    };
  }

  function getDeptMatrix() {
    const matrix = {};
    DEPARTMENTS.forEach((dept) => {
      matrix[dept] = { total: 0, active: 0, maintenance: 0, types: {} };
      VEHICLE_TYPES.forEach((type) => {
        matrix[dept].types[type] = 0;
      });
    });

    state.vehicles.forEach((v) => {
      if (!matrix[v.department]) return;
      matrix[v.department].total += 1;
      if (v.status === 'Active') matrix[v.department].active += 1;
      if (v.status === 'Under Maintenance') matrix[v.department].maintenance += 1;
      if (matrix[v.department].types[v.vehicleType] !== undefined) {
        matrix[v.department].types[v.vehicleType] += 1;
      }
    });

    return matrix;
  }

  function getFilteredVehicles() {
    const f = state.filters;
    const q = f.search.trim().toLowerCase();

    const matched = state.vehicles.filter((v) => {
      if (f.department !== 'all' && v.department !== f.department) return false;
      if (f.vehicleType !== 'all' && v.vehicleType !== f.vehicleType) return false;
      if (f.status !== 'all' && v.status !== f.status) return false;
      if (f.fuelType !== 'all' && v.fuelType !== f.fuelType) return false;

      if (f.docHealth !== 'all') {
        const evalDocs = evaluateVehicleDocs(v);
        if (f.docHealth === 'alert' && !evalDocs.hasAlert) return false;
        if (f.docHealth === 'expired' && evalDocs.overallHealth !== 'expired') return false;
        if (f.docHealth === 'expiring' && evalDocs.expiringSoonCount === 0) return false;
        if (f.docHealth === '7d' && evalDocs.within7Count === 0) return false;
        if (f.docHealth === '15d' && evalDocs.within15Count === 0) return false;
        if (f.docHealth === '30d' && evalDocs.within30Count === 0) return false;
        if (f.docHealth === 'valid' && evalDocs.overallHealth !== 'valid') return false;
      }

      if (f.fuelPerf !== 'all') {
        const mil = evaluateMileage(v);
        if (f.fuelPerf === 'poor' && !mil.isPoorPerforming) return false;
        if (f.fuelPerf === 'healthy' && mil.isPoorPerforming) return false;
      }

      if (q) {
        const haystack = [
          v.regNo,
          v.callSign,
          v.fullName,
          v.department,
          v.vehicleType,
          v.unit,
          v.driverName,
          v.driverPNO,
          v.driverMobile,
          v.chassisNo
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = matched.slice();
    sorted.sort((a, b) => {
      if (state.sortBy === 'reg_asc') {
        return a.regNo.localeCompare(b.regNo);
      }
      if (state.sortBy === 'alerts_first') {
        const ma = evaluateVehicleDocs(a).minDays;
        const mb = evaluateVehicleDocs(b).minDays;
        const safeA = Number.isFinite(ma) ? ma : 99999;
        const safeB = Number.isFinite(mb) ? mb : 99999;
        return safeA - safeB;
      }
      if (state.sortBy === 'maintenance_first') {
        const rank = (s) => (s === 'Under Maintenance' ? 0 : s === 'Reserve' ? 1 : 2);
        return rank(a.status) - rank(b.status) || a.regNo.localeCompare(b.regNo);
      }
      if (state.sortBy === 'odometer_desc') {
        return b.odometer - a.odometer;
      }
      if (state.sortBy === 'year_desc') {
        return b.year - a.year || a.regNo.localeCompare(b.regNo);
      }
      return 0;
    });

    return sorted;
  }

  // ==================== MUTATIONS (RBAC GUARDED) ====================
  function getVehicleById(id) {
    return state.vehicles.find((v) => v.id === id) || null;
  }

  async function addVehicle(payload) {
    if (!can('addVehicle')) {
      return { ok: false, error: L('Permission denied: Your role cannot register new fleet vehicles.', 'अनुमति अस्वीकृत: आपकी भूमिका नया वाहन पंजीकृत नहीं कर सकती।') };
    }
    const cleanReg = String(payload.regNo || '').trim().toUpperCase();
    const cleanCall = String(payload.callSign || '').trim().toUpperCase();
    const cleanChassis = String(payload.chassisNo || '').trim().toUpperCase();

    if (state.vehicles.some((v) => v.regNo.toLowerCase() === cleanReg.toLowerCase())) {
      return { ok: false, error: L(`Registration number ${cleanReg} already exists in the fleet.`, `रजिस्ट्रेशन नंबर ${cleanReg} पहले से ही वाहन सूची में मौजूद है।`) };
    }
    if (cleanCall && state.vehicles.some((v) => String(v.callSign || '').toLowerCase() === cleanCall.toLowerCase())) {
      return { ok: false, error: L(`Call sign ${cleanCall} is already assigned to another vehicle.`, `कॉल साइन ${cleanCall} पहले से किसी अन्य वाहन को आवंटित है।`) };
    }
    if (cleanChassis && state.vehicles.some((v) => String(v.chassisNo || '').toLowerCase() === cleanChassis.toLowerCase())) {
      return { ok: false, error: L(`Chassis number ${cleanChassis} already exists in the fleet.`, `चेसिस नंबर ${cleanChassis} पहले से ही वाहन सूची में मौजूद है।`) };
    }

    const uidSuffix = `${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;
    const todayISO = getISTDateISO(new Date());
    const cleanMake = String(payload.make || '').trim();
    const cleanModel = String(payload.model || '').trim();
    const defaultOrigMil = payload.vehicleType === 'Two-Wheeler (Motorcycle)' ? 45 : payload.vehicleType === 'Heavy' ? 5.2 : 14;
    const resolvedOrigMil = Math.max(0.5, Number(payload.originalMileage) || defaultOrigMil);
    const hasCurrMil =
      payload.currentMileage !== undefined &&
      payload.currentMileage !== null &&
      String(payload.currentMileage).trim() !== '' &&
      Number.isFinite(Number(payload.currentMileage));
    const resolvedCurrMil = hasCurrMil ? Math.max(0, Number(payload.currentMileage)) : resolvedOrigMil;

    const istYear = Number(todayISO.slice(0, 4)) || new Date().getFullYear();
    const newVehicle = {
      id: `VEH-${uidSuffix}`,
      regNo: cleanReg,
      callSign: cleanCall || `AYD-MT-${uidSuffix.slice(-5)}`,
      department: payload.department || 'Civil Police',
      vehicleType: payload.vehicleType || 'Medium',
      make: cleanMake,
      model: cleanModel,
      fullName: `${cleanMake} ${cleanModel}`.trim() || cleanReg,
      year: Number(payload.year) || istYear,
      fuelType: payload.fuelType === 'Diesel' ? 'Diesel' : 'Petrol',
      engineCC: payload.engineCC || '1999 cc',
      seating: payload.seating || '5',
      unit: String(payload.unit || '').trim() || 'Police Lines MT Reserve',
      driverName: (payload.driverName || '').trim() || 'Police Lines Driver Pool',
      driverPNO: (payload.driverPNO || '').trim() || '1900001',
      driverMobile: (payload.driverMobile || '').trim() || '+91 94544 00000',
      status: payload.status || 'Active',
      odometer: Math.max(0, Number(payload.odometer) || 0),
      originalMileage: resolvedOrigMil,
      currentMileage: resolvedCurrMil,
      mileageThresholdPct: Math.max(1, Math.min(80, Number(payload.mileageThresholdPct) || 20)),
      chassisNo: cleanChassis || `MA1AYD${istYear}${uidSuffix.slice(-6)}`,
      photos: payload.photos || { engine: null, interior: null, exterior: null },
      transferHistory: [],
      documents: {
        serviceExpiry: payload.serviceExpiry || todayISO,
        rcExpiry: payload.rcExpiry || todayISO,
        fitnessExpiry: payload.fitnessExpiry || todayISO,
        pucExpiry: payload.pucExpiry || todayISO
      },
      maintenanceHistory: [],
      fuelLogs: [],
      lastUpdated: todayISO
    };

    if (sb) {
      const uploadedUrls = [];
      try {
        const uploadedPhotos = { ...newVehicle.photos };
        await Promise.all(
          ['engine', 'interior', 'exterior'].map(async (cat) => {
            if (uploadedPhotos[cat]) {
              const saved = await sb.uploadVehiclePhoto(newVehicle.id, cat, uploadedPhotos[cat]);
              uploadedPhotos[cat] = saved;
              if (saved && saved.dataUrl && !String(saved.dataUrl).startsWith('data:')) {
                uploadedUrls.push(saved.dataUrl);
              }
            }
          })
        );
        newVehicle.photos = uploadedPhotos;
        await sb.insertVehicle(newVehicle);
      } catch (err) {
        if (uploadedUrls.length) {
          await Promise.allSettled(uploadedUrls.map((u) => sb.deleteStorageObject(u)));
        }
        return { ok: false, error: handleMutationError(err, L('Failed to save vehicle to database.', 'वाहन को डेटाबेस में सहेजने में विफल।')) };
      }
    }

    syncSeq += 1;
    state.vehicles.unshift(newVehicle);
    addAudit('Added Vehicle', `Registered ${newVehicle.regNo} (${newVehicle.fullName}) under ${newVehicle.department} / ${newVehicle.vehicleType}.`);
    persistData();
    notify();
    return { ok: true, vehicle: newVehicle };
  }

  async function updateVehicle(id, updates) {
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };

    if (!can('editVehicle')) {
      return { ok: false, error: L('Permission denied: Your role cannot edit master vehicle assignments.', 'अनुमति अस्वीकृत: आपकी भूमिका मुख्य वाहन विवरण संपादित नहीं कर सकती।') };
    }

    const nextReg = String(updates.regNo !== undefined ? updates.regNo : v.regNo).trim().toUpperCase();
    const nextCall = String(updates.callSign !== undefined ? updates.callSign : v.callSign).trim().toUpperCase();
    const nextChassis = String(updates.chassisNo !== undefined ? updates.chassisNo : v.chassisNo).trim().toUpperCase();

    if (state.vehicles.some((o) => o.id !== id && o.regNo.toLowerCase() === nextReg.toLowerCase())) {
      return { ok: false, error: L(`Registration number ${nextReg} already belongs to another vehicle.`, `रजिस्ट्रेशन नंबर ${nextReg} पहले से किसी अन्य वाहन का है।`) };
    }
    if (nextCall && state.vehicles.some((o) => o.id !== id && String(o.callSign || '').toLowerCase() === nextCall.toLowerCase())) {
      return { ok: false, error: L(`Call sign ${nextCall} already belongs to another vehicle.`, `कॉल साइन ${nextCall} पहले से किसी अन्य वाहन का है।`) };
    }
    if (nextChassis && state.vehicles.some((o) => o.id !== id && String(o.chassisNo || '').toLowerCase() === nextChassis.toLowerCase())) {
      return { ok: false, error: L(`Chassis number ${nextChassis} already belongs to another vehicle.`, `चेसिस नंबर ${nextChassis} पहले से किसी अन्य वाहन का है।`) };
    }

    const updatedDocs = {
      ...(v.documents || {}),
      ...(updates.documents || {})
    };
    ['serviceExpiry', 'rcExpiry', 'fitnessExpiry', 'pucExpiry'].forEach((k) => {
      if (updates[k] !== undefined) updatedDocs[k] = updates[k];
    });

    const todayISO = getISTDateISO(new Date());
    const nextMake = String(updates.make !== undefined ? updates.make : v.make).trim();
    const nextModel = String(updates.model !== undefined ? updates.model : v.model).trim();
    const nextUnit = String(updates.unit !== undefined ? updates.unit : v.unit).trim();
    const nextDriver = String(updates.driverName !== undefined ? updates.driverName : v.driverName).trim();
    const nextPNO = String(updates.driverPNO !== undefined ? updates.driverPNO : v.driverPNO).trim();
    const nextMob = String(updates.driverMobile !== undefined ? updates.driverMobile : v.driverMobile || '').trim();

    const existingTransfers = Array.isArray(v.transferHistory) ? v.transferHistory.slice() : [];
    const assignmentChanged =
      nextUnit !== v.unit ||
      nextDriver !== v.driverName ||
      nextPNO !== v.driverPNO ||
      nextMob !== (v.driverMobile || '');
    if (assignmentChanged) {
      existingTransfers.unshift({
        date: todayISO,
        timestamp: formatISTDateTime(new Date()),
        fromUnit: v.unit,
        toUnit: nextUnit,
        fromDriver: v.driverName,
        toDriver: nextDriver,
        pno: nextPNO,
        mobile: nextMob,
        recordedBy: state.currentUser ? state.currentUser.officerName : 'System'
      });
      if (existingTransfers.length > 25) existingTransfers.length = 25;
    }

    const sanitizedUpdates = { ...updates };
    ['id', 'createdBy', 'createdAt', 'maintenanceHistory', 'fuelLogs', 'serviceExpiry', 'rcExpiry', 'fitnessExpiry', 'pucExpiry', 'documents'].forEach((k) => delete sanitizedUpdates[k]);

    const candidate = {
      ...v,
      ...sanitizedUpdates,
      regNo: nextReg,
      callSign: nextCall,
      chassisNo: nextChassis,
      make: nextMake,
      model: nextModel,
      unit: nextUnit,
      driverName: nextDriver,
      driverPNO: nextPNO,
      driverMobile: nextMob,
      fuelType: (updates.fuelType || v.fuelType) === 'Diesel' ? 'Diesel' : 'Petrol',
      transferHistory: existingTransfers,
      documents: updatedDocs,
      lastUpdated: todayISO
    };
    candidate.fullName = `${nextMake} ${nextModel}`;
    if (updates.odometer !== undefined) {
      candidate.odometer = Math.max(0, Number(updates.odometer) || 0);
    }

    const replacedUrls = [];
    const newlyUploadedUrls = [];
    if (sb) {
      try {
        await Promise.all(
          ['engine', 'interior', 'exterior'].map(async (cat) => {
            if (candidate.photos && candidate.photos[cat] && String(candidate.photos[cat].dataUrl || '').startsWith('data:')) {
              if (v.photos && v.photos[cat] && v.photos[cat].dataUrl && !String(v.photos[cat].dataUrl).startsWith('data:')) {
                replacedUrls.push(v.photos[cat].dataUrl);
              }
              const saved = await sb.uploadVehiclePhoto(candidate.id, cat, candidate.photos[cat]);
              candidate.photos[cat] = saved;
              if (saved && saved.dataUrl && !String(saved.dataUrl).startsWith('data:')) {
                newlyUploadedUrls.push(saved.dataUrl);
              }
            } else if ((!candidate.photos || !candidate.photos[cat]) && v.photos && v.photos[cat] && v.photos[cat].dataUrl && !String(v.photos[cat].dataUrl).startsWith('data:')) {
              replacedUrls.push(v.photos[cat].dataUrl);
            }
          })
        );
        await sb.updateVehicle(candidate.id, sb.vehicleToDbPayload(candidate));
        if (replacedUrls.length) {
          await Promise.allSettled(replacedUrls.map((oldUrl) => sb.deleteStorageObject(oldUrl)));
        }
      } catch (err) {
        if (newlyUploadedUrls.length) {
          await Promise.allSettled(newlyUploadedUrls.map((u) => sb.deleteStorageObject(u)));
        }
        return { ok: false, error: handleMutationError(err, L('Failed to update vehicle in database.', 'डेटाबेस में वाहन अपडेट करने में विफल।')) };
      }
    }

    syncSeq += 1;
    Object.assign(v, candidate);
    addAudit('Updated Vehicle', `Updated digital profile for ${v.regNo} (${v.department} • ${v.unit}).`);
    persistData();
    notify();
    return { ok: true, vehicle: v };
  }

  async function updateVehiclePhotos(id, photos) {
    if (!can('logMaintenance') && !can('editVehicle')) {
      return { ok: false, error: L('Permission denied: Your role cannot update inspection photos.', 'अनुमति अस्वीकृत: आपकी भूमिका निरीक्षण फ़ोटो अपडेट नहीं कर सकती।') };
    }
    const prevLock = photoUploadLocks.get(id) || Promise.resolve();
    const run = prevLock.then(async () => {
      const v = getVehicleById(id);
      if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };

      const nextPhotos = Object.assign({ engine: null, interior: null, exterior: null }, v.photos || {}, photos);
      const replacedUrls = [];
      const newlyUploadedUrls = [];
      if (sb) {
        try {
          await Promise.all(
            ['engine', 'interior', 'exterior'].map(async (cat) => {
              if (nextPhotos[cat] && String(nextPhotos[cat].dataUrl || '').startsWith('data:')) {
                if (v.photos && v.photos[cat] && v.photos[cat].dataUrl && !String(v.photos[cat].dataUrl).startsWith('data:')) {
                  replacedUrls.push(v.photos[cat].dataUrl);
                }
                const saved = await sb.uploadVehiclePhoto(v.id, cat, nextPhotos[cat]);
                nextPhotos[cat] = saved;
                if (saved && saved.dataUrl && !String(saved.dataUrl).startsWith('data:')) {
                  newlyUploadedUrls.push(saved.dataUrl);
                }
              } else if (!nextPhotos[cat] && v.photos && v.photos[cat] && v.photos[cat].dataUrl && !String(v.photos[cat].dataUrl).startsWith('data:')) {
                replacedUrls.push(v.photos[cat].dataUrl);
              }
            })
          );
          await sb.updateVehicle(v.id, { photos: nextPhotos });
          if (replacedUrls.length) {
            await Promise.allSettled(replacedUrls.map((oldUrl) => sb.deleteStorageObject(oldUrl)));
          }
        } catch (err) {
          if (newlyUploadedUrls.length) {
            await Promise.allSettled(newlyUploadedUrls.map((u) => sb.deleteStorageObject(u)));
          }
          return { ok: false, error: handleMutationError(err, L('Failed to save condition photos.', 'वाहन फ़ोटो सहेजने में विफल।')) };
        }
      }

      syncSeq += 1;
      v.photos = nextPhotos;
      v.lastUpdated = getISTDateISO(new Date());
      const count = ['engine', 'interior', 'exterior'].filter((k) => Boolean(v.photos[k])).length;
      addAudit('Updated Condition Photos', `Updated Engine/Interior/Exterior inspection photos for ${v.regNo} (${count}/3 uploaded).`);
      persistData();
      notify();
      return { ok: true, vehicle: v };
    });
    const tracked = run.catch(() => ({ ok: false, error: L('Failed to save condition photos.', 'वाहन फ़ोटो सहेजने में विफल।') }));
    photoUploadLocks.set(id, tracked.then(() => undefined));
    try {
      return await tracked;
    } finally {
      if (photoUploadLocks.get(id) === tracked) {
        photoUploadLocks.delete(id);
      }
    }
  }

  async function updateOperationalDetails(id, { status, odometer, documents }) {
    if (!can('changeStatus') && !can('updateDocs') && !can('editVehicle')) {
      return { ok: false, error: L('Permission denied: Your role cannot update status or compliance dates.', 'अनुमति अस्वीकृत: आपकी भूमिका स्थिति या दस्तावेज़ तिथियां अपडेट नहीं कर सकती।') };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };

    const nextStatus = status && can('changeStatus') ? status : v.status;
    const hasOdo = odometer !== undefined && odometer !== '' && Number.isFinite(Number(odometer));
    const nextOdo = hasOdo ? Math.max(0, Number(odometer)) : v.odometer;
    if (hasOdo && nextOdo < v.odometer && !can('deleteVehicle')) {
      return { ok: false, error: L(`Odometer cannot be reduced below ${v.odometer.toLocaleString('en-IN')} km (requires Super Admin).`, `ओडोमीटर को ${v.odometer.toLocaleString('en-IN')} किमी से कम नहीं किया जा सकता (सुपर एडमिन आवश्यक)।`) };
    }

    const nextDocs = documents && can('updateDocs') ? Object.assign({}, v.documents, documents) : v.documents;
    const dateKeys = ['serviceExpiry', 'rcExpiry', 'fitnessExpiry', 'pucExpiry'];
    for (const dk of dateKeys) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(nextDocs[dk] || ''))) {
        return { ok: false, error: L(`Please enter a valid ${dk.replace('Expiry', '')} date.`, `कृपया ${dk.replace('Expiry', '')} के लिए मान्य तिथि दर्ज करें।`) };
      }
    }

    if (sb) {
      try {
        await sb.updateVehicle(v.id, {
          status: nextStatus,
          odometer: nextOdo,
          service_expiry: nextDocs.serviceExpiry,
          rc_expiry: nextDocs.rcExpiry,
          fitness_expiry: nextDocs.fitnessExpiry,
          puc_expiry: nextDocs.pucExpiry
        });
      } catch (err) {
        return { ok: false, error: handleMutationError(err, L('Failed to update status and compliance dates.', 'स्थिति और दस्तावेज़ तिथियां अपडेट करने में विफल।')) };
      }
    }

    v.status = nextStatus;
    v.odometer = nextOdo;
    v.documents = nextDocs;
    v.lastUpdated = getISTDateISO(new Date());
    addAudit('Operational & Doc Update', `Updated status/odometer/documents for ${v.regNo} (Status: ${v.status}, Odo: ${v.odometer} km).`);
    persistData();
    notify();
    return { ok: true, vehicle: v };
  }

  async function updateMileageAnalysis(id, { originalMileage, currentMileage, mileageThresholdPct }) {
    if (!can('logMaintenance') && !can('editVehicle')) {
      return { ok: false, error: L('Permission denied: Your role cannot update mileage analytics.', 'अनुमति अस्वीकृत: आपकी भूमिका माइलेज विश्लेषण अपडेट नहीं कर सकती।') };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };

    const nextOrig = Math.max(0.5, Number(originalMileage) || v.originalMileage);
    const parsedCurr = Number(currentMileage);
    const nextCurr = currentMileage !== '' && currentMileage !== undefined && Number.isFinite(parsedCurr)
      ? Math.max(0, parsedCurr)
      : v.currentMileage;
    const nextThresh = Math.max(1, Math.min(80, Number(mileageThresholdPct) || 20));

    if (sb) {
      try {
        await sb.updateVehicle(v.id, {
          original_mileage: nextOrig,
          current_mileage: nextCurr,
          mileage_threshold_pct: nextThresh
        });
      } catch (err) {
        return { ok: false, error: handleMutationError(err, L('Failed to update mileage settings.', 'माइलेज सेटिंग्स अपडेट करने में विफल।')) };
      }
    }

    v.originalMileage = nextOrig;
    v.currentMileage = nextCurr;
    v.mileageThresholdPct = nextThresh;
    v.lastUpdated = getISTDateISO(new Date());

    const evalMil = evaluateMileage(v);
    addAudit(
      'Mileage Analysis Updated',
      `Updated mileage for ${v.regNo}: Original ${v.originalMileage} vs Current ${v.currentMileage} ${evalMil.unitLabel} (Drop: ${evalMil.dropPct}%, Flagged: ${evalMil.isPoorPerforming ? 'YES - Poor Performing' : 'No'}).`
    );
    persistData();
    notify();
    return { ok: true, vehicle: v, mileage: evalMil };
  }

  function sortAndSyncVehicleFromFuelLogs(v) {
    if (!Array.isArray(v.fuelLogs)) v.fuelLogs = [];
    v.fuelLogs.sort((a, b) => {
      const dc = String(b.date || '').localeCompare(String(a.date || ''));
      if (dc !== 0) return dc;
      return (Number(b.odometer) || 0) - (Number(a.odometer) || 0);
    });
    const recentEffs = v.fuelLogs
      .filter((f) => Number(f.efficiency) > 0 && Number(f.distance) > 0)
      .slice(0, 3)
      .map((f) => Number(f.efficiency));
    if (recentEffs.length > 0) {
      v.currentMileage = Number((recentEffs.reduce((s, x) => s + x, 0) / recentEffs.length).toFixed(1));
    }
  }

  async function logFuelEntry(id, { date, liters, odometer, slipNo, notes }) {
    if (!can('logMaintenance') && !can('editVehicle')) {
      return { ok: false, error: L('Permission denied: Your role cannot enter fuel logbook records.', 'अनुमति अस्वीकृत: आपकी भूमिका ईंधन लॉगबुक एंट्री नहीं जोड़ सकती।') };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };

    const fuel = Number(liters);
    const newOdo = Number(odometer);
    if (!Number.isFinite(fuel) || fuel <= 0) {
      return { ok: false, error: L('Fuel issued (liters) must be greater than 0.', 'जारी ईंधन (लीटर) 0 से अधिक होना चाहिए।') };
    }
    if (!Number.isFinite(newOdo) || newOdo < 0) {
      return { ok: false, error: L('Please enter a valid odometer reading.', 'कृपया मान्य ओडोमीटर रीडिंग दर्ज करें।') };
    }

    const cleanSlip = String(slipNo || '').trim();
    if (
      cleanSlip &&
      Array.isArray(v.fuelLogs) &&
      v.fuelLogs.some((f) => String(f.slipNo || '').trim().toLowerCase() === cleanSlip.toLowerCase())
    ) {
      return { ok: false, error: L(`Fuel slip number "${cleanSlip}" is already logged for ${v.regNo}.`, `ईंधन पर्ची संख्या "${cleanSlip}" पहले से ${v.regNo} के लिए दर्ज है।`) };
    }

    const prevOdo =
      Array.isArray(v.fuelLogs) && v.fuelLogs.length > 0
        ? Math.max(Number(v.odometer) || 0, ...v.fuelLogs.map((f) => Number(f.odometer) || 0))
        : Number(v.odometer) || 0;

    if (newOdo <= prevOdo) {
      return {
        ok: false,
        error: L(
          `New odometer (${newOdo.toLocaleString('en-IN')} km) must be greater than previous odometer (${prevOdo.toLocaleString('en-IN')} km).`,
          `नया ओडोमीटर (${newOdo.toLocaleString('en-IN')} किमी) पिछले ओडोमीटर (${prevOdo.toLocaleString('en-IN')} किमी) से अधिक होना चाहिए।`
        )
      };
    }

    const roundedFuel = Number(fuel.toFixed(1));
    const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
    const analysis = evaluateFuelEntry({
      prevOdometer: prevOdo,
      newOdometer: newOdo,
      liters: roundedFuel,
      expectedKmpl
    });

    const todayISO = getISTDateISO(new Date());
    const entry = {
      id: `FL-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      date: (date || todayISO).slice(0, 10),
      slipNo: cleanSlip || `SLIP-${Math.floor(5000 + Math.random() * 4999)}`,
      liters: roundedFuel,
      prevOdometer: prevOdo,
      odometer: newOdo,
      ...analysis,
      notes: (notes || '').trim() || 'Police Lines Fuel Issue'
    };

    const recentEffs = [entry, ...(Array.isArray(v.fuelLogs) ? v.fuelLogs : [])]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.odometer) || 0) - (Number(a.odometer) || 0))
      .filter((f) => Number(f.efficiency) > 0 && Number(f.distance) > 0)
      .slice(0, 3)
      .map((f) => Number(f.efficiency));
    const nextCurrentMileage = recentEffs.length
      ? Number((recentEffs.reduce((s, x) => s + x, 0) / recentEffs.length).toFixed(1))
      : v.currentMileage;

    if (sb) {
      let fuelInserted = false;
      try {
        await sb.insertFuelLog(v.id, entry);
        fuelInserted = true;
        await sb.updateVehicle(v.id, {
          odometer: Math.max(v.odometer, newOdo),
          current_mileage: nextCurrentMileage
        });
      } catch (err) {
        if (fuelInserted) {
          try {
            await sb.deleteFuelLog(entry.id);
          } catch (_rollbackErr) {}
        }
        return { ok: false, error: handleMutationError(err, L('Failed to save fuel log entry.', 'ईंधन लॉग एंट्री सहेजने में विफल।')) };
      }
    }

    syncSeq += 1;
    if (!Array.isArray(v.fuelLogs)) v.fuelLogs = [];
    v.fuelLogs.unshift(entry);
    sortAndSyncVehicleFromFuelLogs(v);
    if (newOdo > v.odometer) {
      v.odometer = newOdo;
    }
    v.currentMileage = nextCurrentMileage;
    v.lastUpdated = todayISO;

    addAudit(
      entry.reconciliationStatus === 'Discrepancy' ? 'Fuel Discrepancy Flagged' : 'Fuel Log Reconciled',
      `${v.regNo}: Issued ${entry.liters} L (${entry.prevOdometer} -> ${entry.odometer} km, ${entry.distance} km @ ${entry.efficiency} km/L) — ${entry.reconciliationStatus}.`
    );
    persistData();
    notify();
    return { ok: true, entry, vehicle: v };
  }

  function sortLogsChronoAsc(logs) {
    return logs.slice().sort((a, b) => {
      const dc = String(a.date || '').localeCompare(String(b.date || ''));
      if (dc !== 0) return dc;
      return (Number(a.odometer) || 0) - (Number(b.odometer) || 0);
    });
  }

  async function updateFuelEntry(vehicleId, logId, { date, liters, prevOdometer, odometer, slipNo, notes }) {
    if (!can('deleteVehicle')) {
      return { ok: false, error: L('Restricted: Only Super Admin can correct saved fuel logbook entries.', 'प्रतिबंधित: केवल सुपर एडमिन ही सहेजी गई ईंधन एंट्री में सुधार कर सकते हैं।') };
    }
    const v = getVehicleById(vehicleId);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };
    const idx = (v.fuelLogs || []).findIndex((f) => f.id === logId);
    if (idx === -1) return { ok: false, error: L('Fuel log entry not found.', 'ईंधन लॉग एंट्री नहीं मिली।') };

    const fuel = Number(liters);
    const prevOdo = Number(prevOdometer);
    const newOdo = Number(odometer);
    const cleanSlip = String(slipNo || '').trim() || v.fuelLogs[idx].slipNo;
    if (!Number.isFinite(fuel) || fuel <= 0) return { ok: false, error: L('Fuel liters must be greater than 0.', 'ईंधन की मात्रा (लीटर) 0 से अधिक होनी चाहिए।') };
    if (!Number.isFinite(prevOdo) || prevOdo < 0 || !Number.isFinite(newOdo) || newOdo <= prevOdo) {
      return { ok: false, error: L('New odometer must be greater than previous odometer.', 'नया ओडोमीटर पिछले ओडोमीटर से अधिक होना चाहिए।') };
    }
    if (
      cleanSlip &&
      v.fuelLogs.some((f) => f.id !== logId && String(f.slipNo || '').trim().toLowerCase() === cleanSlip.toLowerCase())
    ) {
      return { ok: false, error: L(`Fuel slip number "${cleanSlip}" already exists for ${v.regNo}.`, `ईंधन पर्ची संख्या "${cleanSlip}" पहले से ${v.regNo} के लिए मौजूद है।`) };
    }

    const oldEntrySnapshot = { ...v.fuelLogs[idx] };
    const roundedFuel = Number(fuel.toFixed(1));
    const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
    const analysis = evaluateFuelEntry({
      prevOdometer: prevOdo,
      newOdometer: newOdo,
      liters: roundedFuel,
      expectedKmpl
    });

    const oldTargetOdo = Number(v.fuelLogs[idx].odometer) || 0;
    const updated = {
      ...v.fuelLogs[idx],
      date: (date || v.fuelLogs[idx].date).slice(0, 10),
      slipNo: cleanSlip,
      liters: roundedFuel,
      prevOdometer: prevOdo,
      odometer: newOdo,
      ...analysis,
      notes: notes !== undefined ? String(notes).trim() : v.fuelLogs[idx].notes
    };

    const chrono = sortLogsChronoAsc(v.fuelLogs.map((f, i) => (i === idx ? updated : { ...f })));
    const editedChronoIdx = chrono.findIndex((f) => f.id === logId);
    const chainRollbacks = [];
    const chainUpdated = [];
    if (editedChronoIdx !== -1 && editedChronoIdx + 1 < chrono.length) {
      const nextLog = chrono[editedChronoIdx + 1];
      const targetPrev = Number(chrono[editedChronoIdx].odometer) || 0;
      if (Number(nextLog.prevOdometer) !== targetPrev) {
        chainRollbacks.push({ ...nextLog });
        const reEval = evaluateFuelEntry({
          prevOdometer: targetPrev,
          newOdometer: Number(nextLog.odometer) || 0,
          liters: Number(nextLog.liters) || 0.1,
          expectedKmpl
        });
        const rebuilt = { ...nextLog, prevOdometer: targetPrev, ...reEval };
        chrono[editedChronoIdx + 1] = rebuilt;
        chainUpdated.push(rebuilt);
      }
    }

    const nextLogs = chrono.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.odometer) || 0) - (Number(a.odometer) || 0));
    const maxLogOdo = nextLogs.length ? Math.max(...nextLogs.map((f) => Number(f.odometer) || 0)) : v.odometer;
    const nextOdo = v.odometer > oldTargetOdo ? Math.max(v.odometer, maxLogOdo) : Math.max(0, maxLogOdo);
    const recentEffs = nextLogs.filter((f) => Number(f.efficiency) > 0 && Number(f.distance) > 0).slice(0, 3).map((f) => Number(f.efficiency));
    const nextCurrMil = recentEffs.length ? Number((recentEffs.reduce((s, x) => s + x, 0) / recentEffs.length).toFixed(1)) : v.currentMileage;

    if (sb) {
      let targetUpdatedInDb = false;
      try {
        await sb.updateFuelLog(logId, updated);
        targetUpdatedInDb = true;
        if (chainUpdated.length) {
          await Promise.all(chainUpdated.map((f) => sb.updateFuelLog(f.id, f)));
        }
        await sb.updateVehicle(v.id, { odometer: nextOdo, current_mileage: nextCurrMil });
      } catch (err) {
        if (targetUpdatedInDb) {
          try {
            await sb.updateFuelLog(logId, oldEntrySnapshot);
            if (chainRollbacks.length) {
              await Promise.allSettled(chainRollbacks.map((f) => sb.updateFuelLog(f.id, f)));
            }
          } catch (_rbErr) {}
        }
        return { ok: false, error: handleMutationError(err, L('Failed to update fuel log entry.', 'ईंधन लॉग एंट्री अपडेट करने में विफल।')) };
      }
    }

    syncSeq += 1;
    v.fuelLogs = nextLogs;
    v.odometer = nextOdo;
    v.currentMileage = nextCurrMil;
    v.lastUpdated = getISTDateISO(new Date());
    addAudit('Fuel Entry Corrected', `Super Admin updated ${updated.slipNo} (${v.regNo}): ${updated.liters} L, ${updated.prevOdometer} -> ${updated.odometer} km.`);
    persistData();
    notify();
    return { ok: true, entry: updated, vehicle: v };
  }

  async function deleteFuelEntry(vehicleId, logId) {
    if (!can('deleteVehicle')) {
      return { ok: false, error: L('Restricted: Only Super Admin can delete fuel logbook entries.', 'प्रतिबंधित: केवल सुपर एडमिन ही ईंधन लॉगबुक एंट्री हटा सकते हैं।') };
    }
    const v = getVehicleById(vehicleId);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };
    const chronoBefore = sortLogsChronoAsc(v.fuelLogs || []);
    const delChronoIdx = chronoBefore.findIndex((f) => f.id === logId);
    if (delChronoIdx === -1) return { ok: false, error: L('Fuel log entry not found.', 'ईंधन लॉग एंट्री नहीं मिली।') };
    const target = chronoBefore[delChronoIdx];

    const chronoAfter = chronoBefore.filter((f) => f.id !== logId).map((f) => ({ ...f }));
    let nextChainRollback = null;
    let nextChainUpdated = null;
    if (delChronoIdx < chronoAfter.length) {
      const follower = chronoAfter[delChronoIdx];
      const newPrev = Number(target.prevOdometer) || 0;
      if (Number(follower.prevOdometer) !== newPrev) {
        nextChainRollback = { ...follower };
        const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
        const reEval = evaluateFuelEntry({
          prevOdometer: newPrev,
          newOdometer: Number(follower.odometer) || 0,
          liters: Number(follower.liters) || 0.1,
          expectedKmpl
        });
        nextChainUpdated = { ...follower, prevOdometer: newPrev, ...reEval };
        chronoAfter[delChronoIdx] = nextChainUpdated;
      }
    }

    const remaining = chronoAfter.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.odometer) || 0) - (Number(a.odometer) || 0));
    const maxRemainingOdo = remaining.length ? Math.max(...remaining.map((f) => Number(f.odometer) || 0)) : target.prevOdometer;
    const nextOdo = v.odometer > (Number(target.odometer) || 0) ? v.odometer : Math.max(0, maxRemainingOdo);
    const recentEffs = remaining.filter((f) => Number(f.efficiency) > 0 && Number(f.distance) > 0).slice(0, 3).map((f) => Number(f.efficiency));
    const nextCurrMil = recentEffs.length
      ? Number((recentEffs.reduce((s, x) => s + x, 0) / recentEffs.length).toFixed(1))
      : v.originalMileage;

    if (sb) {
      let deletedInDb = false;
      try {
        await sb.deleteFuelLog(logId);
        deletedInDb = true;
        if (nextChainUpdated) {
          await sb.updateFuelLog(nextChainUpdated.id, nextChainUpdated);
        }
        await sb.updateVehicle(v.id, { odometer: nextOdo, current_mileage: nextCurrMil });
      } catch (err) {
        if (deletedInDb) {
          try {
            await sb.insertFuelLog(v.id, target);
            if (nextChainRollback) await sb.updateFuelLog(nextChainRollback.id, nextChainRollback);
          } catch (_rbErr) {}
        }
        return { ok: false, error: handleMutationError(err, L('Failed to delete fuel log entry.', 'ईंधन लॉग एंट्री हटाने में विफल।')) };
      }
    }

    syncSeq += 1;
    v.fuelLogs = remaining;
    v.odometer = nextOdo;
    v.currentMileage = nextCurrMil;
    v.lastUpdated = getISTDateISO(new Date());
    addAudit('Fuel Entry Deleted', `Deleted fuel slip ${target.slipNo} (${v.regNo}); odometer synced to ${nextOdo} km.`);
    persistData();
    notify();
    return { ok: true, removed: target, vehicle: v };
  }

  function getFuelReconciliationSummary() {
    let totalLogs = 0;
    let verifiedCount = 0;
    let minorCount = 0;
    let discrepancyCount = 0;
    let totalLiters = 0;
    const flaggedEntries = [];

    state.vehicles.forEach((v) => {
      (v.fuelLogs || []).forEach((log) => {
        totalLogs += 1;
        totalLiters += Number(log.liters) || 0;
        if (log.reconciliationStatus === 'Verified') verifiedCount += 1;
        else if (log.reconciliationStatus === 'Minor Variance') minorCount += 1;
        else {
          discrepancyCount += 1;
          flaggedEntries.push({ vehicle: v, log });
        }
      });
    });

    flaggedEntries.sort((a, b) => (b.log.date || '').localeCompare(a.log.date || ''));
    return {
      totalLogs,
      verifiedCount,
      minorCount,
      discrepancyCount,
      totalLiters: Number(totalLiters.toFixed(1)),
      flaggedEntries
    };
  }

  async function logMaintenanceJob(id, { date, workshop, work, cost, markUnderMaintenance, jobCardFile, billFile }) {
    if (!can('logMaintenance')) {
      return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };

    const cleanWork = String(work || '').trim();
    if (!cleanWork) {
      return { ok: false, error: L('Repair / work description is required.', 'मरम्मत / कार्य विवरण आवश्यक है।') };
    }
    const todayISO = getISTDateISO(new Date());
    const entryDate = (date || todayISO).slice(0, 10);
    const job = {
      id: `JC-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`,
      date: entryDate,
      workshop: String(workshop || '').trim() || 'Police Lines MT Workshop, Ayodhya',
      work: cleanWork,
      cost: Math.max(0, Number(cost) || 0),
      state: markUnderMaintenance ? 'In Progress' : 'Completed',
      jobCardFile: jobCardFile || null,
      billFile: billFile || null
    };

    const nextStatus = markUnderMaintenance ? 'Under Maintenance' : v.status;

    if (sb) {
      const uploadedBillUrls = [];
      let jobInserted = false;
      try {
        await Promise.all([
          job.jobCardFile
            ? sb.uploadRepairBill(v.id, job.id, 'jobcard', job.jobCardFile).then((f) => {
                job.jobCardFile = f;
                if (f && f.dataUrl && !String(f.dataUrl).startsWith('data:')) uploadedBillUrls.push(f.dataUrl);
              })
            : Promise.resolve(),
          job.billFile
            ? sb.uploadRepairBill(v.id, job.id, 'bill', job.billFile).then((f) => {
                job.billFile = f;
                if (f && f.dataUrl && !String(f.dataUrl).startsWith('data:')) uploadedBillUrls.push(f.dataUrl);
              })
            : Promise.resolve()
        ]);
        await sb.insertMaintenanceLog(v.id, job);
        jobInserted = true;
        if (nextStatus !== v.status) {
          await sb.updateVehicle(v.id, { status: nextStatus });
        }
      } catch (err) {
        if (!jobInserted && uploadedBillUrls.length) {
          await Promise.allSettled(uploadedBillUrls.map((u) => sb.deleteStorageObject(u)));
          return { ok: false, error: handleMutationError(err, L('Failed to save maintenance job card.', 'मरम्मत जॉब कार्ड सहेजने में विफल।')) };
        }
        syncSeq += 1;
        v.maintenanceHistory.unshift(job);
        v.maintenanceHistory.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        v.lastUpdated = todayISO;
        persistData();
        notify();
        return { ok: false, error: handleMutationError(err, L('Job card saved, but updating vehicle status failed.', 'जॉब कार्ड सेव हो गया, लेकिन वाहन की स्थिति अपडेट नहीं हो सकी।')) };
      }
    }

    syncSeq += 1;
    v.maintenanceHistory.unshift(job);
    v.maintenanceHistory.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    v.status = nextStatus;
    v.lastUpdated = todayISO;

    addAudit('Maintenance Job Card', `${job.id} (${job.date}) logged for ${v.regNo}: ₹${job.cost} at ${job.workshop}.`);
    persistData();
    notify();
    return { ok: true, job, vehicle: v };
  }

  async function completeMaintenanceJob(id, jobId) {
    if (!can('logMaintenance')) {
      return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };
    const job = (v.maintenanceHistory || []).find((j) => j.id === jobId);
    if (!job) return { ok: false, error: L('Job card not found.', 'जॉब कार्ड नहीं मिला।') };

    const remainingOpen = (v.maintenanceHistory || []).some((j) => j.id !== jobId && j.state === 'In Progress');
    const nextStatus = v.status === 'Under Maintenance' && !remainingOpen ? 'Active' : v.status;

    if (sb) {
      let stateUpdated = false;
      try {
        await sb.updateMaintenanceLogState(job.id, 'Completed');
        stateUpdated = true;
        if (nextStatus !== v.status) {
          await sb.updateVehicle(v.id, { status: nextStatus });
        }
      } catch (err) {
        if (stateUpdated) {
          syncSeq += 1;
          job.state = 'Completed';
          persistData();
          notify();
        }
        return { ok: false, error: handleMutationError(err, L('Failed to update job card status.', 'जॉब कार्ड स्थिति अपडेट करने में विफल।')) };
      }
    }

    syncSeq += 1;
    job.state = 'Completed';
    v.status = nextStatus;
    v.lastUpdated = getISTDateISO(new Date());
    addAudit('Job Card Completed', `Marked ${job.id} (${v.regNo}) as Completed.`);
    persistData();
    notify();
    return { ok: true, job, vehicle: v };
  }

  async function deleteVehicle(id) {
    if (!can('deleteVehicle')) {
      return { ok: false, error: L('Restricted: Only Super Admin / SSP can condemn or remove a vehicle from master fleet.', 'प्रतिबंधित: केवल सुपर एडमिन / SSP ही मुख्य सूची से वाहन हटा या कंडम कर सकते हैं।') };
    }
    const idx = state.vehicles.findIndex((v) => v.id === id);
    if (idx === -1) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };
    const target = state.vehicles[idx];
    if (sb) {
      try {
        const urlsToDelete = [];
        ['engine', 'interior', 'exterior'].forEach((cat) => {
          const p = target.photos && target.photos[cat];
          if (p && p.dataUrl && !String(p.dataUrl).startsWith('data:')) urlsToDelete.push(p.dataUrl);
        });
        (target.maintenanceHistory || []).forEach((m) => {
          if (m.jobCardFile && m.jobCardFile.dataUrl && !String(m.jobCardFile.dataUrl).startsWith('data:')) {
            urlsToDelete.push(m.jobCardFile.dataUrl);
          }
          if (m.billFile && m.billFile.dataUrl && !String(m.billFile.dataUrl).startsWith('data:')) {
            urlsToDelete.push(m.billFile.dataUrl);
          }
        });
        await sb.deleteVehicle(target.id);
        if (urlsToDelete.length) {
          await Promise.all(urlsToDelete.map((u) => sb.deleteStorageObject(u)));
        }
      } catch (err) {
        return { ok: false, error: handleMutationError(err, L('Failed to delete vehicle from database.', 'डेटाबेस से वाहन हटाने में विफल।')) };
      }
    }
    const [removed] = state.vehicles.splice(idx, 1);
    addAudit('Condemned / Removed', `Removed ${removed.regNo} (${removed.fullName}) from active district registry.`);
    persistData();
    notify();
    return { ok: true, removed };
  }

  async function updateOfficerRole(rowId, newRole, extra = {}) {
    if (!can('manageUsers')) {
      return { ok: false, error: L('Restricted: Only Super Admin can update officer roles.', 'प्रतिबंधित: केवल सुपर एडमिन ही अधिकारी की भूमिका अपडेट कर सकते हैं।') };
    }
    const row = state.userRoles.find((u) => u.id === rowId);
    if (!row) return { ok: false, error: L('Officer record not found.', 'अधिकारी रिकॉर्ड नहीं मिला।') };
    const isSelf = state.currentUser && row.email && state.currentUser.email && row.email.toLowerCase() === state.currentUser.email.toLowerCase();
    if (isSelf && newRole && newRole !== row.role) {
      return { ok: false, error: L('Cannot change your own active Super Admin role.', 'आप अपनी स्वयं की सक्रिय सुपर एडमिन भूमिका नहीं बदल सकते।') };
    }
    const targetRole = newRole || row.role;
    const cleanName = extra.officerName !== undefined ? String(extra.officerName).trim() : row.officer_name;
    const cleanBadge = extra.badgeId !== undefined ? String(extra.badgeId).trim() : row.badge_id;
    try {
      await sb.updateUserRoleRecord(rowId, {
        role: targetRole,
        officerName: cleanName,
        badgeId: cleanBadge
      });
      row.role = targetRole === 'super_admin' ? 'super_admin' : 'admin';
      row.role_title = row.role === 'super_admin' ? 'Super Admin' : 'Admin';
      if (cleanName) row.officer_name = cleanName;
      if (cleanBadge) row.badge_id = cleanBadge;
      if (isSelf && state.currentUser) {
        if (cleanName) state.currentUser.officerName = cleanName;
        if (cleanBadge) state.currentUser.badgeId = cleanBadge;
        try {
          localStorage.setItem(
            SESSION_KEY,
            JSON.stringify({
              roleId: state.currentUser.id,
              customOfficer: {
                officerName: state.currentUser.officerName,
                badgeId: state.currentUser.badgeId,
                email: state.currentUser.email
              }
            })
          );
        } catch (_e) {}
      }
      addAudit('Updated Officer Profile', `Updated ${row.officer_name || row.email} (${row.badge_id}) — Role: ${row.role_title}.`);
      notify();
      return { ok: true, officer: row };
    } catch (err) {
      return { ok: false, error: handleMutationError(err, L('Failed to update officer profile.', 'अधिकारी प्रोफ़ाइल अपडेट करने में विफल।')) };
    }
  }

  async function createAdminOfficer({ officerName, email, password, badgeId, username }) {
    if (!can('manageUsers')) {
      return { ok: false, error: L('Restricted: Only Super Admin can create MT Operator / Admin accounts.', 'प्रतिबंधित: केवल सुपर एडमिन ही MT ऑपरेटर / एडमिन खाते बना सकते हैं।') };
    }
    const cleanName = String(officerName || '').trim();
    const rawEmail = String(email || '').trim().toLowerCase();
    const cleanBadge = String(badgeId || '').trim();
    const cleanUsername = String(username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '_');
    const resolvedEmail = rawEmail || (cleanUsername ? `${cleanUsername}@ayodhyapolice.in` : '');
    if (!cleanName) return { ok: false, error: L('Operator / Officer full name is required.', 'ऑपरेटर / अधिकारी का पूरा नाम आवश्यक है।') };
    if (!cleanUsername && (!resolvedEmail || !resolvedEmail.includes('@'))) {
      return { ok: false, error: L('Please enter a Login ID / Username or a valid Email address.', 'कृपया लॉगिन आईडी / यूज़रनेम या मान्य ईमेल पता दर्ज करें।') };
    }
    if (rawEmail && !rawEmail.includes('@')) {
      return { ok: false, error: L('Please enter a valid Email address (or leave Email blank to auto-generate from Login ID).', 'कृपया मान्य ईमेल दर्ज करें (या लॉगिन आईडी से स्वतः बनाने के लिए खाली छोड़ें)।') };
    }
    if (!password || String(password).length < 8) {
      return { ok: false, error: L('Password must be at least 8 characters.', 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।') };
    }

    try {
      let created = await sb.createAdminOfficer({
        officerName: cleanName,
        email: resolvedEmail,
        password: String(password),
        badgeId: cleanBadge,
        username: cleanUsername || resolvedEmail.split('@')[0]
      });
      if (Array.isArray(created)) created = created[0] || null;
      if (sb.fetchAllUserRoles) {
        try {
          state.userRoles = await sb.fetchAllUserRoles();
        } catch (_e) {
          if (created) state.userRoles.push(created);
        }
      } else if (created) {
        state.userRoles.push(created);
      }
      const officerObj = created || {
        officer_name: cleanName,
        email: resolvedEmail,
        username: cleanUsername || resolvedEmail.split('@')[0],
        badge_id: cleanBadge,
        role_title: 'Admin'
      };
      addAudit('Created Operator / Admin', `Created MT Operator / Admin account for ${cleanName} (Login ID: ${officerObj.username || cleanUsername}, Email: ${resolvedEmail}).`);
      notify();
      return {
        ok: true,
        officer: officerObj,
        credentials: {
          officerName: officerObj.officer_name || cleanName,
          loginId: officerObj.username || cleanUsername || resolvedEmail.split('@')[0],
          email: officerObj.email || resolvedEmail,
          badgeId: officerObj.badge_id || cleanBadge,
          password: String(password)
        }
      };
    } catch (err) {
      return { ok: false, error: handleMutationError(err, L('Failed to create MT Operator account.', 'MT ऑपरेटर खाता बनाने में विफल।')) };
    }
  }

  async function resetOfficerPassword(rowId, newPassword) {
    if (!can('manageUsers')) {
      return { ok: false, error: L('Restricted: Only Super Admin can reset operator passwords.', 'प्रतिबंधित: केवल सुपर एडमिन ही ऑपरेटर पासवर्ड रीसेट कर सकते हैं।') };
    }
    const row = state.userRoles.find((u) => u.id === rowId);
    if (!row) return { ok: false, error: L('Officer record not found.', 'अधिकारी रिकॉर्ड नहीं मिला।') };
    if (!newPassword || String(newPassword).length < 8) {
      return { ok: false, error: L('Password must be at least 8 characters.', 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।') };
    }
    try {
      await sb.resetOfficerPassword(rowId, String(newPassword));
      addAudit('Reset Officer Password', `Super Admin reset password for ${row.officer_name || row.email} (${row.username || row.badge_id}).`);
      notify();
      return {
        ok: true,
        officer: row,
        credentials: {
          officerName: row.officer_name || row.email,
          loginId: row.username || row.email,
          email: row.email,
          badgeId: row.badge_id || '',
          password: String(newPassword),
          isReset: true
        }
      };
    } catch (err) {
      return { ok: false, error: handleMutationError(err, L('Failed to reset operator password.', 'ऑपरेटर पासवर्ड रीसेट करने में विफल।')) };
    }
  }

  async function deleteOfficerAccount(rowId) {
    if (!can('manageUsers')) {
      return { ok: false, error: L('Restricted: Only Super Admin can remove operator accounts.', 'प्रतिबंधित: केवल सुपर एडमिन ही ऑपरेटर खाता हटा सकते हैं।') };
    }
    const idx = state.userRoles.findIndex((u) => u.id === rowId);
    if (idx === -1) return { ok: false, error: L('Officer record not found.', 'अधिकारी रिकॉर्ड नहीं मिला।') };
    const row = state.userRoles[idx];
    const isSelf = state.currentUser && row.email && state.currentUser.email && row.email.toLowerCase() === state.currentUser.email.toLowerCase();
    if (isSelf) {
      return { ok: false, error: L('Cannot delete your own active Super Admin account.', 'आप अपना सक्रिय सुपर एडमिन खाता नहीं हटा सकते।') };
    }
    try {
      await sb.deleteOfficerAccount(rowId);
      state.userRoles.splice(idx, 1);
      addAudit('Removed Operator / Admin', `Removed portal access for ${row.officer_name || row.email} (${row.username || row.badge_id}).`);
      notify();
      return { ok: true, removed: row };
    } catch (err) {
      return { ok: false, error: handleMutationError(err, L('Failed to remove operator account.', 'ऑपरेटर खाता हटाने में विफल।')) };
    }
  }

  async function clearDemoFleetData() {
    if (!can('manageUsers')) {
      return { ok: false, error: L('Restricted: Only Super Admin can clear demo fleet data.', 'प्रतिबंधित: केवल सुपर एडमिन ही डेमो डेटा हटा सकते हैं।') };
    }
    const demoVehicles = state.vehicles.filter((v) => /^VEH-\d{3}$/.test(String(v.id || '')));
    const urlsToDelete = [];
    demoVehicles.forEach((target) => {
      ['engine', 'interior', 'exterior'].forEach((cat) => {
        const p = target.photos && target.photos[cat];
        if (p && p.dataUrl && !String(p.dataUrl).startsWith('data:')) urlsToDelete.push(p.dataUrl);
      });
      (target.maintenanceHistory || []).forEach((m) => {
        if (m.jobCardFile && m.jobCardFile.dataUrl && !String(m.jobCardFile.dataUrl).startsWith('data:')) {
          urlsToDelete.push(m.jobCardFile.dataUrl);
        }
        if (m.billFile && m.billFile.dataUrl && !String(m.billFile.dataUrl).startsWith('data:')) {
          urlsToDelete.push(m.billFile.dataUrl);
        }
      });
    });

    try {
      const deletedCount = sb && sb.clearDemoFleetData ? await sb.clearDemoFleetData() : demoVehicles.length;
      if (urlsToDelete.length && sb && sb.deleteStorageObject) {
        await Promise.all(urlsToDelete.map((u) => sb.deleteStorageObject(u)));
      }
      state.vehicles = state.vehicles.filter((v) => !/^VEH-\d{3}$/.test(String(v.id || '')));
      addAudit('Cleared Demo Fleet Data', `Removed ${deletedCount} demo/sample fleet records (${demoVehicles.length} cached locally) to prepare live entry.`);
      persistData();
      notify();
      return { ok: true, count: deletedCount };
    } catch (err) {
      return { ok: false, error: handleMutationError(err, L('Failed to clear demo fleet records.', 'डेमो वाहन रिकॉर्ड हटाने में विफल।')) };
    }
  }

  function exportDepartmentCSV(department) {
    if (!can('exportData')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const rows = state.vehicles.filter((v) => v.department === department);
    if (!rows.length) return { ok: false, error: L(`No vehicles registered under ${department}.`, `${tDept(department)} में कोई वाहन पंजीकृत नहीं है।`) };
    global.MTReports.downloadFleetRtcCsv(rows);
    addAudit('Department RTC/CSV Export', `Exported ${rows.length} ${department} vehicles to RTC/CSV.`);
    return { ok: true, count: rows.length, department };
  }

  async function exportDepartmentPDF(department) {
    if (!can('exportData')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const rows = state.vehicles.filter((v) => v.department === department);
    if (!rows.length) return { ok: false, error: L(`No vehicles registered under ${department}.`, `${tDept(department)} में कोई वाहन पंजीकृत नहीं है।`) };
    const scopedKpis = getKPIs();
    const scopedMatrix = {};
    DEPARTMENTS.forEach((d) => {
      scopedMatrix[d] = { total: 0, active: 0, maintenance: 0, types: {} };
      VEHICLE_TYPES.forEach((t) => (scopedMatrix[d].types[t] = 0));
    });
    rows.forEach((v) => {
      if (!scopedMatrix[v.department]) return;
      scopedMatrix[v.department].total += 1;
      if (v.status === 'Active') scopedMatrix[v.department].active += 1;
      if (v.status === 'Under Maintenance') scopedMatrix[v.department].maintenance += 1;
      if (scopedMatrix[v.department].types[v.vehicleType] !== undefined) {
        scopedMatrix[v.department].types[v.vehicleType] += 1;
      }
    });
    try {
      await global.MTReports.downloadFleetPdfReport(rows, scopedKpis, scopedMatrix);
      addAudit('Department PDF Export', `Generated official PDF Fleet Report for ${department} (${rows.length} vehicles).`);
      return { ok: true, count: rows.length, department };
    } catch (err) {
      return { ok: false, error: (err && err.message) || L(`Failed to generate ${department} PDF.`, `${tDept(department)} PDF तैयार करने में विफल।`) };
    }
  }

  function exportFilteredCSV(scope = 'filtered') {
    if (!can('exportData')) {
      return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    }
    const rows = scope === 'all' ? state.vehicles.slice() : getFilteredVehicles();
    if (!rows.length) {
      return { ok: false, error: L('No vehicles available to export.', 'एक्सपोर्ट के लिए कोई वाहन उपलब्ध नहीं है।') };
    }
    global.MTReports.downloadFleetRtcCsv(rows);
    addAudit('RTC/CSV Export', `Exported ${rows.length} fleet records to structured RTC/Excel CSV register.`);
    return { ok: true, count: rows.length };
  }

  async function exportFleetPDF(scope = 'filtered') {
    if (!can('exportData')) {
      return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    }
    const rows = scope === 'all' ? state.vehicles.slice() : getFilteredVehicles();
    if (!rows.length) {
      return { ok: false, error: L('No vehicles available to export.', 'एक्सपोर्ट के लिए कोई वाहन उपलब्ध नहीं है।') };
    }
    try {
      await global.MTReports.downloadFleetPdfReport(rows, getKPIs(), getDeptMatrix());
      addAudit('Fleet PDF Export', `Generated official PDF Fleet Audit Report covering ${rows.length} vehicles.`);
      return { ok: true, count: rows.length };
    } catch (err) {
      return { ok: false, error: (err && err.message) || L('Failed to generate Fleet PDF.', 'फ्लीट PDF तैयार करने में विफल।') };
    }
  }

  async function exportVehiclePDF(id) {
    if (!can('exportData')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };
    try {
      await global.MTReports.downloadVehiclePdfReport(v);
      addAudit('Vehicle PDF Report', `Downloaded official Vehicle History & Maintenance PDF Report for ${v.regNo}.`);
      return { ok: true, vehicle: v };
    } catch (err) {
      return { ok: false, error: (err && err.message) || L('Failed to generate Vehicle PDF.', 'वाहन PDF तैयार करने में विफल।') };
    }
  }

  function exportVehicleCSV(id) {
    if (!can('exportData')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: L('Vehicle not found.', 'वाहन नहीं मिला।') };
    global.MTReports.downloadVehicleRtcCsv(v);
    addAudit('Vehicle RTC/CSV Export', `Downloaded structured RTC/Excel CSV record for ${v.regNo}.`);
    return { ok: true, vehicle: v };
  }

  function exportComplianceCSV(items) {
    if (!can('exportData')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const list = Array.isArray(items) ? items : getComplianceReminders().items;
    if (!list.length) return { ok: false, error: L('No compliance alerts to export.', 'एक्सपोर्ट के लिए कोई दस्तावेज़ अलर्ट नहीं है।') };
    global.MTReports.downloadComplianceAlertsCsv(list);
    addAudit('Compliance CSV Export', `Exported ${list.length} compliance alerts to CSV.`);
    return { ok: true, count: list.length };
  }

  function exportFuelCSV(items) {
    if (!can('exportData')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { ok: false, error: L('No fuel log entries to export.', 'एक्सपोर्ट के लिए कोई ईंधन लॉग एंट्री नहीं है।') };
    global.MTReports.downloadFuelLedgerCsv(list);
    addAudit('Fuel Ledger CSV Export', `Exported ${list.length} fuel logbook entries to CSV.`);
    return { ok: true, count: list.length };
  }

  function exportAuditCSV(items) {
    if (!can('viewAudit')) return { ok: false, error: L('Permission denied.', 'अनुमति अस्वीकृत।') };
    const list = Array.isArray(items) ? items : state.auditLogs;
    if (!list.length) return { ok: false, error: L('No audit log entries to export.', 'एक्सपोर्ट के लिए कोई ऑडिट लॉग एंट्री नहीं है।') };
    global.MTReports.downloadAuditLogCsv(list);
    return { ok: true, count: list.length };
  }

  loadPersistedData();

  global.MTStore = {
    state,
    subscribe,
    onSyncError,
    loginWithSupabase,
    initSupabaseConnection,
    syncFromSupabase,
    logout,
    can,
    updateOfficerRole,
    createAdminOfficer,
    resetOfficerPassword,
    deleteOfficerAccount,
    clearDemoFleetData,
    setFilter,
    resetFilters,
    setSortBy,
    setViewMode,
    setPerPage,
    setPage,
    setReminderFilter,
    getComplianceReminders,
    getKPIs,
    getDeptMatrix,
    getFilteredVehicles,
    getVehicleById,
    addVehicle,
    updateVehicle,
    updateVehiclePhotos,
    updateMileageAnalysis,
    updateOperationalDetails,
    logFuelEntry,
    updateFuelEntry,
    deleteFuelEntry,
    getFuelReconciliationSummary,
    logMaintenanceJob,
    completeMaintenanceJob,
    deleteVehicle,
    exportFilteredCSV,
    exportFleetPDF,
    exportDepartmentCSV,
    exportDepartmentPDF,
    exportVehiclePDF,
    exportVehicleCSV,
    exportComplianceCSV,
    exportFuelCSV,
    exportAuditCSV,
    recordAudit: addAudit
  };
})(window);
