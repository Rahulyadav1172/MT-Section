/* ==========================================================================
   Ayodhya Police MT Branch - State Store, RBAC & Filtering Engine
   ========================================================================== */

(function (global) {
  'use strict';

  const SESSION_KEY = 'ayodhya_mt_session_v1';
  const CACHE_KEY = 'ayodhya_mt_cache_v1';

  const { DEPARTMENTS, VEHICLE_TYPES, ROLES, normalizeRoleId, evaluateVehicleDocs, evaluateMileage, evaluateFuelEntry } = global.MTData;
  const sb = global.MTSupabase;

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
    reminderType: 'all', // 'all' | 'serviceExpiry' | 'insuranceExpiry' | 'pucExpiry' | 'fitnessExpiry'
    showReminderCenter: true,
    sortBy: 'reg_asc',
    viewMode: 'grid', // 'grid' | 'table'
    perPage: 24,
    page: 1,
    showMatrix: true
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
    const health = await sb.checkSchemaHealth();
    state.supabaseHealth = { ...health, checked: true };
    if (state.currentUser && health.schemaReady && sb.getSession()) {
      await syncFromSupabase();
    } else {
      notify();
    }
  }

  async function syncFromSupabase(filters = {}) {
    if (!sb || !sb.getSession()) return { ok: false, error: 'Authentication required.' };
    state.syncStatus = { ...state.syncStatus, syncing: true, lastError: null };
    notify();
    try {
      const bundle = await sb.fetchFleetBundle(filters);
      if (Array.isArray(bundle.vehicles)) {
        state.vehicles = bundle.vehicles;
        state.auditLogs = Array.isArray(bundle.auditLogs) ? bundle.auditLogs : [];
      }
      if (can('manageUsers') && sb.fetchAllUserRoles) {
        try {
          state.userRoles = await sb.fetchAllUserRoles();
        } catch (_e) {}
      }
      state.supabaseHealth = { reachable: true, schemaReady: true, checked: true };
      state.syncStatus = {
        syncing: false,
        lastSyncedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        lastError: null
      };
      persistData();
      notify();
      return { ok: true, count: state.vehicles.length };
    } catch (err) {
      const msg = err.message || 'Unable to refresh fleet records.';
      state.syncStatus = { ...state.syncStatus, syncing: false, lastError: msg };
      if (err.status === 401) {
        logout();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      notify();
      return { ok: false, error: msg };
    }
  }

  async function loginWithSupabase(ident, password) {
    if (!sb) return { ok: false, error: 'Authentication service unavailable. Please refresh the page.' };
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
            throw new Error('Unable to verify officer profile permissions. Please contact your system administrator.');
          }
          throw roleErr;
        }
      }
      const metaRole = authData.user && authData.user.user_metadata ? authData.user.user_metadata.role : null;
      const detectedRoleId = normalizeRoleId((roleRow && roleRow.role) || metaRole) || 'admin';
      const baseRole = ROLES[detectedRoleId];
      const userEmail = (authData.user && authData.user.email) || (roleRow && roleRow.email) || ident;
      const userObj = {
        ...baseRole,
        officerName:
          (roleRow && roleRow.officer_name) ||
          (authData.user && authData.user.user_metadata && authData.user.user_metadata.officer_name) ||
          userEmail,
        badgeId: (roleRow && roleRow.badge_id) || 'UPP-AUTH',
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
      if (!syncRes.ok && syncRes.error) {
        state.syncStatus.lastError = syncRes.error;
      }
      addAudit('Portal Sign-In', `Signed in ${userObj.officerName} (${userObj.title}) to Ayodhya Police MT Portal.`);
      notify();
      return { ok: true, user: userObj, syncError: syncRes.ok ? null : syncRes.error };
    } catch (err) {
      return { ok: false, error: err.message || 'Authentication failed. Check Officer ID / Email & Password.' };
    }
  }

  function persistData() {
    if (!state.currentUser) return;
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          vehicles: state.vehicles,
          auditLogs: state.auditLogs
        })
      );
    } catch (_err) {
      // Ignore quota errors cleanly
    }
  }

  function logout() {
    state.currentUser = null;
    state.vehicles = [];
    state.auditLogs = [];
    state.userRoles = [];
    state.syncStatus = { syncing: false, lastSyncedAt: null, lastError: null };
    if (sb) sb.signOut();
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(CACHE_KEY);
    } catch (_e) {}
    notify();
  }

  function can(permission) {
    if (!state.currentUser) return false;
    return Boolean(state.currentUser.permissions[permission]);
  }

  function handleSyncError(label, err) {
    console.warn(`${label} error:`, err);
    const message = `${label}: ${(err && err.message) || 'Could not save changes.'}`;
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
    const now = new Date();
    const ts = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 5)}`;
    state.auditLogs.unshift({
      id: `AUD-${1000 + state.auditLogs.length + 1}`,
      timestamp: ts,
      actor,
      action,
      details
    });
    if (state.auditLogs.length > 100) state.auditLogs.length = 100;
    persistData();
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

  function toggleMatrix() {
    state.showMatrix = !state.showMatrix;
    notify();
  }

  function setReminderFilter({ tier, docType }) {
    if (tier !== undefined) state.reminderTier = tier;
    if (docType !== undefined) state.reminderType = docType;
    notify();
  }

  function toggleReminderCenter() {
    state.showReminderCenter = !state.showReminderCenter;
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
        insuranceExpiry: 0,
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
          fullName: v.fullName,
          department: v.department,
          unit: v.unit,
          driverName: v.driverName,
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
        if (f.docHealth === 'expiring' && evalDocs.overallHealth !== 'expiring') return false;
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
        return evaluateVehicleDocs(a).minDays - evaluateVehicleDocs(b).minDays;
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

  function getFacetCounts() {
    const counts = {
      departments: { all: state.vehicles.length },
      vehicleTypes: { all: state.vehicles.length },
      statuses: { all: state.vehicles.length, Active: 0, 'Under Maintenance': 0, Reserve: 0 },
      docHealth: { all: state.vehicles.length, alert: 0, expired: 0, expiring: 0, valid: 0 },
      fuelPerf: { all: state.vehicles.length, poor: 0, healthy: 0 },
      fuels: {}
    };

    DEPARTMENTS.forEach((d) => (counts.departments[d] = 0));
    VEHICLE_TYPES.forEach((t) => (counts.vehicleTypes[t] = 0));

    state.vehicles.forEach((v) => {
      if (counts.departments[v.department] !== undefined) counts.departments[v.department] += 1;
      if (counts.vehicleTypes[v.vehicleType] !== undefined) counts.vehicleTypes[v.vehicleType] += 1;
      if (counts.statuses[v.status] !== undefined) counts.statuses[v.status] += 1;

      const evalDocs = evaluateVehicleDocs(v);
      if (evalDocs.hasAlert) counts.docHealth.alert += 1;
      counts.docHealth[evalDocs.overallHealth] += 1;

      const mil = evaluateMileage(v);
      if (mil.isPoorPerforming) counts.fuelPerf.poor += 1;
      else counts.fuelPerf.healthy += 1;

      counts.fuels[v.fuelType] = (counts.fuels[v.fuelType] || 0) + 1;
    });

    return counts;
  }

  // ==================== MUTATIONS (RBAC GUARDED) ====================
  function getVehicleById(id) {
    return state.vehicles.find((v) => v.id === id) || null;
  }

  async function addVehicle(payload) {
    if (!can('addVehicle')) {
      return { ok: false, error: 'Permission denied: Your role cannot register new fleet vehicles.' };
    }
    const duplicate = state.vehicles.some(
      (v) => v.regNo.toLowerCase() === payload.regNo.trim().toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `Registration number ${payload.regNo} already exists in the fleet.` };
    }

    const nextNum = state.vehicles.length + 1;
    const todayISO = new Date().toISOString().slice(0, 10);
    const newVehicle = {
      id: `VEH-${String(nextNum).padStart(3, '0')}-${Date.now().toString().slice(-3)}`,
      regNo: payload.regNo.trim().toUpperCase(),
      callSign: payload.callSign.trim().toUpperCase() || `AYD-MT-${nextNum}`,
      department: payload.department,
      vehicleType: payload.vehicleType,
      make: payload.make.trim(),
      model: payload.model.trim(),
      fullName: `${payload.make.trim()} ${payload.model.trim()}`,
      year: Number(payload.year) || 2025,
      fuelType: payload.fuelType || 'Diesel',
      engineCC: payload.engineCC || '1999 cc',
      seating: payload.seating || '5',
      unit: payload.unit,
      driverName: (payload.driverName || '').trim() || 'Police Lines Driver Pool',
      driverPNO: (payload.driverPNO || '').trim() || '1900001',
      driverMobile: (payload.driverMobile || '').trim() || '+91 94544 00000',
      status: payload.status || 'Active',
      odometer: Math.max(0, Number(payload.odometer) || 0),
      originalMileage: Math.max(0.5, Number(payload.originalMileage) || (payload.vehicleType === 'Two-Wheeler (Motorcycle)' ? 45 : payload.vehicleType === 'Heavy' ? 5.2 : 14)),
      currentMileage: Math.max(0.5, Number(payload.currentMileage) || Number(payload.originalMileage) || 14),
      mileageThresholdPct: Math.max(1, Math.min(80, Number(payload.mileageThresholdPct) || 20)),
      chassisNo: (payload.chassisNo || '').trim() || `MA1AYD2026${String(nextNum).padStart(6, '0')}`,
      photos: payload.photos || { engine: null, interior: null, exterior: null },
      documents: {
        serviceExpiry: payload.serviceExpiry || payload.fitnessExpiry,
        rcExpiry: payload.rcExpiry,
        insuranceExpiry: payload.insuranceExpiry,
        fitnessExpiry: payload.fitnessExpiry,
        pucExpiry: payload.pucExpiry
      },
      maintenanceHistory: [],
      fuelLogs: [],
      lastUpdated: todayISO
    };

    if (sb) {
      try {
        const uploadedPhotos = { ...newVehicle.photos };
        for (const cat of ['engine', 'interior', 'exterior']) {
          if (uploadedPhotos[cat]) {
            uploadedPhotos[cat] = await sb.uploadVehiclePhoto(newVehicle.id, cat, uploadedPhotos[cat]);
          }
        }
        newVehicle.photos = uploadedPhotos;
        await sb.insertVehicle(newVehicle);
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to save vehicle to database.' };
      }
    }

    state.vehicles.unshift(newVehicle);
    addAudit('Added Vehicle', `Registered ${newVehicle.regNo} (${newVehicle.fullName}) under ${newVehicle.department} / ${newVehicle.vehicleType}.`);
    persistData();
    notify();
    return { ok: true, vehicle: newVehicle };
  }

  async function updateVehicle(id, updates) {
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };

    if (!can('editVehicle')) {
      return { ok: false, error: 'Permission denied: Your role cannot edit master vehicle assignments.' };
    }

    const updatedDocs = {
      ...(v.documents || {}),
      ...(updates.documents || {})
    };
    ['serviceExpiry', 'rcExpiry', 'insuranceExpiry', 'fitnessExpiry', 'pucExpiry'].forEach((k) => {
      if (updates[k] !== undefined) updatedDocs[k] = updates[k];
    });

    const candidate = {
      ...v,
      ...updates,
      documents: updatedDocs,
      lastUpdated: new Date().toISOString().slice(0, 10)
    };
    candidate.fullName = `${candidate.make} ${candidate.model}`;
    if (updates.odometer !== undefined) {
      candidate.odometer = Math.max(0, Number(updates.odometer) || 0);
    }

    if (sb) {
      try {
        for (const cat of ['engine', 'interior', 'exterior']) {
          if (candidate.photos && candidate.photos[cat] && String(candidate.photos[cat].dataUrl || '').startsWith('data:')) {
            candidate.photos[cat] = await sb.uploadVehiclePhoto(candidate.id, cat, candidate.photos[cat]);
          }
        }
        await sb.updateVehicle(candidate.id, sb.vehicleToDbPayload(candidate));
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to update vehicle in database.' };
      }
    }

    Object.assign(v, candidate);
    addAudit('Updated Vehicle', `Updated digital profile for ${v.regNo} (${v.department} • ${v.unit}).`);
    persistData();
    notify();
    return { ok: true, vehicle: v };
  }

  async function updateVehiclePhotos(id, photos) {
    if (!can('logMaintenance') && !can('editVehicle')) {
      return { ok: false, error: 'Permission denied: Your role cannot update inspection photos.' };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };

    const nextPhotos = Object.assign({ engine: null, interior: null, exterior: null }, v.photos || {}, photos);
    if (sb) {
      try {
        for (const cat of ['engine', 'interior', 'exterior']) {
          if (nextPhotos[cat] && String(nextPhotos[cat].dataUrl || '').startsWith('data:')) {
            nextPhotos[cat] = await sb.uploadVehiclePhoto(v.id, cat, nextPhotos[cat]);
          }
        }
        await sb.updateVehicle(v.id, { photos: nextPhotos });
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to save condition photos.' };
      }
    }

    v.photos = nextPhotos;
    v.lastUpdated = new Date().toISOString().slice(0, 10);
    const count = ['engine', 'interior', 'exterior'].filter((k) => Boolean(v.photos[k])).length;
    addAudit('Updated Condition Photos', `Updated Engine/Interior/Exterior inspection photos for ${v.regNo} (${count}/3 uploaded).`);
    persistData();
    notify();
    return { ok: true, vehicle: v };
  }

  async function updateOperationalDetails(id, { status, odometer, documents }) {
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };

    const nextStatus = status && can('changeStatus') ? status : v.status;
    const nextOdo = odometer !== undefined && !Number.isNaN(Number(odometer)) ? Math.max(0, Number(odometer)) : v.odometer;
    const nextDocs = documents && can('updateDocs') ? Object.assign({}, v.documents, documents) : v.documents;

    if (sb) {
      try {
        await sb.updateVehicle(v.id, {
          status: nextStatus,
          odometer: nextOdo,
          service_expiry: nextDocs.serviceExpiry,
          rc_expiry: nextDocs.rcExpiry,
          insurance_expiry: nextDocs.insuranceExpiry,
          fitness_expiry: nextDocs.fitnessExpiry,
          puc_expiry: nextDocs.pucExpiry
        });
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to update status and compliance dates.' };
      }
    }

    v.status = nextStatus;
    v.odometer = nextOdo;
    v.documents = nextDocs;
    v.lastUpdated = new Date().toISOString().slice(0, 10);
    addAudit('Operational & Doc Update', `Updated status/odometer/documents for ${v.regNo} (Status: ${v.status}, Odo: ${v.odometer} km).`);
    persistData();
    notify();
    return { ok: true, vehicle: v };
  }

  async function updateMileageAnalysis(id, { originalMileage, currentMileage, mileageThresholdPct }) {
    if (!can('logMaintenance') && !can('editVehicle')) {
      return { ok: false, error: 'Permission denied: Your role cannot update mileage analytics.' };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };

    const nextOrig = Math.max(0.5, Number(originalMileage) || v.originalMileage);
    const nextCurr = Math.max(0.1, Number(currentMileage) || v.currentMileage);
    const nextThresh = Math.max(1, Math.min(80, Number(mileageThresholdPct) || 20));

    if (sb) {
      try {
        await sb.updateVehicle(v.id, {
          original_mileage: nextOrig,
          current_mileage: nextCurr,
          mileage_threshold_pct: nextThresh
        });
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to update mileage settings.' };
      }
    }

    v.originalMileage = nextOrig;
    v.currentMileage = nextCurr;
    v.mileageThresholdPct = nextThresh;
    v.lastUpdated = new Date().toISOString().slice(0, 10);

    const evalMil = evaluateMileage(v);
    addAudit(
      'Mileage Analysis Updated',
      `Updated mileage for ${v.regNo}: Original ${v.originalMileage} vs Current ${v.currentMileage} ${evalMil.unitLabel} (Drop: ${evalMil.dropPct}%, Flagged: ${evalMil.isPoorPerforming ? 'YES - Poor Performing' : 'No'}).`
    );
    persistData();
    notify();
    return { ok: true, vehicle: v, mileage: evalMil };
  }

  async function logFuelEntry(id, { date, liters, odometer, slipNo, notes }) {
    if (!can('logMaintenance') && !can('editVehicle')) {
      return { ok: false, error: 'Permission denied: Your role cannot enter fuel logbook records.' };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };

    const fuel = Number(liters);
    const newOdo = Number(odometer);
    if (!Number.isFinite(fuel) || fuel <= 0) {
      return { ok: false, error: 'Fuel issued (liters) must be greater than 0.' };
    }
    if (!Number.isFinite(newOdo) || newOdo < 0) {
      return { ok: false, error: 'Please enter a valid odometer reading.' };
    }

    const prevOdo =
      Array.isArray(v.fuelLogs) && v.fuelLogs.length > 0
        ? Math.max(Number(v.odometer) || 0, Number(v.fuelLogs[0].odometer) || 0)
        : Number(v.odometer) || 0;

    if (newOdo <= prevOdo) {
      return {
        ok: false,
        error: `New odometer (${newOdo.toLocaleString('en-IN')} km) must be greater than previous odometer (${prevOdo.toLocaleString('en-IN')} km).`
      };
    }

    const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
    const analysis = evaluateFuelEntry({
      prevOdometer: prevOdo,
      newOdometer: newOdo,
      liters: fuel,
      expectedKmpl
    });

    const todayISO = new Date().toISOString().slice(0, 10);
    const entry = {
      id: `FL-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      date: (date || todayISO).slice(0, 10),
      slipNo: (slipNo || '').trim() || `SLIP-${Math.floor(5000 + Math.random() * 4999)}`,
      liters: Number(fuel.toFixed(1)),
      prevOdometer: prevOdo,
      odometer: newOdo,
      ...analysis,
      notes: (notes || '').trim() || 'Police Lines Fuel Issue'
    };

    const recentEffs = [entry, ...(Array.isArray(v.fuelLogs) ? v.fuelLogs : [])]
      .filter((f) => Number(f.efficiency) > 0 && Number(f.distance) > 0)
      .slice(0, 3)
      .map((f) => Number(f.efficiency));
    const nextCurrentMileage = recentEffs.length
      ? Number((recentEffs.reduce((s, x) => s + x, 0) / recentEffs.length).toFixed(1))
      : v.currentMileage;

    if (sb) {
      try {
        await sb.insertFuelLog(v.id, entry);
        await sb.updateVehicle(v.id, {
          odometer: Math.max(v.odometer, newOdo),
          current_mileage: nextCurrentMileage
        });
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to save fuel log entry.' };
      }
    }

    if (!Array.isArray(v.fuelLogs)) v.fuelLogs = [];
    v.fuelLogs.unshift(entry);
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
      return { ok: false, error: 'Permission denied.' };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };

    const todayISO = new Date().toISOString().slice(0, 10);
    const entryDate = (date || todayISO).slice(0, 10);
    const job = {
      id: `JC-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      date: entryDate,
      workshop: workshop.trim() || 'Police Lines MT Workshop, Ayodhya',
      work: work.trim(),
      cost: Math.max(0, Number(cost) || 0),
      state: markUnderMaintenance ? 'In Progress' : 'Completed',
      jobCardFile: jobCardFile || null,
      billFile: billFile || null
    };

    const hasOtherOpenJobs = (v.maintenanceHistory || []).some((j) => j.state === 'In Progress');
    const nextStatus = markUnderMaintenance
      ? 'Under Maintenance'
      : v.status === 'Under Maintenance' && !hasOtherOpenJobs
      ? 'Active'
      : v.status;

    if (sb) {
      try {
        if (job.jobCardFile) {
          job.jobCardFile = await sb.uploadRepairBill(v.id, job.id, 'jobcard', job.jobCardFile);
        }
        if (job.billFile) {
          job.billFile = await sb.uploadRepairBill(v.id, job.id, 'bill', job.billFile);
        }
        await sb.insertMaintenanceLog(v.id, job);
        if (nextStatus !== v.status) {
          await sb.updateVehicle(v.id, { status: nextStatus });
        }
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to save maintenance job card.' };
      }
    }

    v.maintenanceHistory.unshift(job);
    v.maintenanceHistory.sort((a, b) => b.date.localeCompare(a.date));
    v.status = nextStatus;
    v.lastUpdated = todayISO;

    addAudit('Maintenance Job Card', `${job.id} (${job.date}) logged for ${v.regNo}: ₹${job.cost} at ${job.workshop}.`);
    persistData();
    notify();
    return { ok: true, job, vehicle: v };
  }

  async function completeMaintenanceJob(id, jobId) {
    if (!can('logMaintenance')) {
      return { ok: false, error: 'Permission denied.' };
    }
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };
    const job = (v.maintenanceHistory || []).find((j) => j.id === jobId);
    if (!job) return { ok: false, error: 'Job card not found.' };

    const remainingOpen = (v.maintenanceHistory || []).some((j) => j.id !== jobId && j.state === 'In Progress');
    const nextStatus = v.status === 'Under Maintenance' && !remainingOpen ? 'Active' : v.status;

    if (sb) {
      try {
        await sb.updateMaintenanceLogState(job.id, 'Completed');
        if (nextStatus !== v.status) {
          await sb.updateVehicle(v.id, { status: nextStatus });
        }
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to update job card status.' };
      }
    }

    job.state = 'Completed';
    v.status = nextStatus;
    v.lastUpdated = new Date().toISOString().slice(0, 10);
    addAudit('Job Card Completed', `Marked ${job.id} (${v.regNo}) as Completed.`);
    persistData();
    notify();
    return { ok: true, job, vehicle: v };
  }

  async function deleteVehicle(id) {
    if (!can('deleteVehicle')) {
      return { ok: false, error: 'Restricted: Only Super Admin / SSP can condemn or remove a vehicle from master fleet.' };
    }
    const idx = state.vehicles.findIndex((v) => v.id === id);
    if (idx === -1) return { ok: false, error: 'Vehicle not found.' };
    const target = state.vehicles[idx];
    if (sb) {
      try {
        await sb.deleteVehicle(target.id);
      } catch (err) {
        return { ok: false, error: err.message || 'Failed to delete vehicle from database.' };
      }
    }
    const [removed] = state.vehicles.splice(idx, 1);
    addAudit('Condemned / Removed', `Removed ${removed.regNo} (${removed.fullName}) from active district registry.`);
    persistData();
    notify();
    return { ok: true, removed };
  }

  async function updateOfficerRole(rowId, newRole) {
    if (!can('manageUsers')) {
      return { ok: false, error: 'Restricted: Only Super Admin can update officer roles.' };
    }
    const row = state.userRoles.find((u) => u.id === rowId);
    if (!row) return { ok: false, error: 'Officer record not found.' };
    if (state.currentUser && row.email && state.currentUser.email && row.email.toLowerCase() === state.currentUser.email.toLowerCase()) {
      return { ok: false, error: 'Cannot change your own active Super Admin role.' };
    }
    try {
      await sb.updateUserRoleRecord(rowId, { role: newRole });
      row.role = newRole === 'super_admin' ? 'super_admin' : 'admin';
      row.role_title = row.role === 'super_admin' ? 'Super Admin' : 'Admin';
      addAudit('Updated Officer Role', `Changed role for ${row.officer_name || row.email} to ${row.role_title}.`);
      notify();
      return { ok: true, officer: row };
    } catch (err) {
      return { ok: false, error: err.message || 'Failed to update officer role.' };
    }
  }

  function exportFilteredCSV(scope = 'filtered') {
    if (!can('exportData')) {
      return { ok: false, error: 'Permission denied.' };
    }
    const rows = scope === 'all' ? state.vehicles.slice() : getFilteredVehicles();
    if (!rows.length) {
      return { ok: false, error: 'No vehicles available to export.' };
    }
    global.MTReports.downloadFleetRtcCsv(rows);
    addAudit('RTC/CSV Export', `Exported ${rows.length} fleet records to structured RTC/Excel CSV register.`);
    return { ok: true, count: rows.length };
  }

  function exportFleetPDF(scope = 'filtered') {
    if (!can('exportData')) {
      return { ok: false, error: 'Permission denied.' };
    }
    const rows = scope === 'all' ? state.vehicles.slice() : getFilteredVehicles();
    if (!rows.length) {
      return { ok: false, error: 'No vehicles available to export.' };
    }
    global.MTReports.downloadFleetPdfReport(rows, getKPIs(), getDeptMatrix());
    addAudit('Fleet PDF Export', `Generated official PDF Fleet Audit Report covering ${rows.length} vehicles.`);
    return { ok: true, count: rows.length };
  }

  function exportVehiclePDF(id) {
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };
    global.MTReports.downloadVehiclePdfReport(v);
    addAudit('Vehicle PDF Report', `Downloaded official Vehicle History & Maintenance PDF Report for ${v.regNo}.`);
    return { ok: true, vehicle: v };
  }

  function exportVehicleCSV(id) {
    const v = getVehicleById(id);
    if (!v) return { ok: false, error: 'Vehicle not found.' };
    global.MTReports.downloadVehicleRtcCsv(v);
    addAudit('Vehicle RTC/CSV Export', `Downloaded structured RTC/Excel CSV record for ${v.regNo}.`);
    return { ok: true, vehicle: v };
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
    setFilter,
    resetFilters,
    setSortBy,
    setViewMode,
    setPerPage,
    setPage,
    toggleMatrix,
    setReminderFilter,
    toggleReminderCenter,
    getComplianceReminders,
    getKPIs,
    getDeptMatrix,
    getFilteredVehicles,
    getFacetCounts,
    getVehicleById,
    addVehicle,
    updateVehicle,
    updateVehiclePhotos,
    updateMileageAnalysis,
    updateOperationalDetails,
    logFuelEntry,
    getFuelReconciliationSummary,
    logMaintenanceJob,
    completeMaintenanceJob,
    deleteVehicle,
    exportFilteredCSV,
    exportFleetPDF,
    exportVehiclePDF,
    exportVehicleCSV
  };
})(window);
