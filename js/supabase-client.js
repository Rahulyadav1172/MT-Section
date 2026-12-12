/* ==========================================================================
   Ayodhya Police MT Branch - Supabase Backend Client (Auth, Postgres, Storage)
   Reads NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY from __ENV__
   ========================================================================== */

(function (global) {
  'use strict';

  const AUTH_STORAGE_KEY = 'ayodhya_mt_sb_session_v1';
  const L = (en, hi) => (global.MTI18n ? global.MTI18n.L(en, hi) : en);

  function getConfig() {
    const env = global.__ENV__ || {};
    return {
      url: String(env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, ''),
      key: String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
    };
  }

  let authSession = null;

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        authSession = JSON.parse(raw);
      }
    } catch (_e) {
      authSession = null;
    }
  }

  function saveStoredSession(session) {
    authSession = session;
    try {
      if (session) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch (_e) {}
  }

  function buildHeaders(extra = {}) {
    const { key } = getConfig();
    const headers = {
      apikey: key,
      ...extra
    };
    if (authSession && authSession.access_token) {
      headers.Authorization = `Bearer ${authSession.access_token}`;
    } else if (key.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  let refreshPromise = null;

  async function refreshAuthSession() {
    if (!authSession || !authSession.refresh_token) return false;
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const { url, key } = getConfig();
        if (!url || !key) return false;
        const headers = {
          apikey: key,
          'Content-Type': 'application/json'
        };
        if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
        const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ refresh_token: authSession.refresh_token })
        });
        if (!res.ok) {
          if (res.status === 400 || res.status === 401) {
            saveStoredSession(null);
          }
          return false;
        }
        const data = await res.json();
        saveStoredSession({
          access_token: data.access_token,
          refresh_token: data.refresh_token || authSession.refresh_token,
          expires_at: Date.now() + (data.expires_in || 3600) * 1000,
          user: data.user || authSession.user
        });
        return true;
      } catch (_e) {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  }

  async function ensureFreshSession() {
    if (!authSession || !authSession.refresh_token) return;
    if (authSession.expires_at && Date.now() > Number(authSession.expires_at) - 60000) {
      await refreshAuthSession();
    }
  }

  async function requestJSON(path, options = {}) {
    const { url } = getConfig();
    if (!url) throw new Error(L('Supabase URL not configured.', 'Supabase URL कॉन्फ़िगर नहीं है।'));

    const isAuthEndpoint =
      path.startsWith('/auth/v1/token') ||
      path.startsWith('/auth/v1/recover') ||
      path.startsWith('/auth/v1/logout') ||
      Boolean(options._overrideToken);
    if (!isAuthEndpoint && !options._retried) {
      const hadToken = Boolean(authSession && authSession.access_token);
      await ensureFreshSession();
      if (hadToken && !authSession) {
        const err = new Error(L('Your session has expired. Please sign in again.', 'आपका सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें।'));
        err.status = 401;
        throw err;
      }
    }

    const reqInit = { ...options };
    delete reqInit._retried;
    delete reqInit._overrideToken;
    const res = await fetch(`${url}${path}`, {
      ...reqInit,
      headers: buildHeaders({
        'Content-Type': 'application/json',
        ...(options.headers || {})
      })
    });

    if (res.status === 401 && !isAuthEndpoint && !options._retried && authSession && authSession.refresh_token) {
      const refreshed = await refreshAuthSession();
      if (refreshed) {
        return requestJSON(path, { ...options, _retried: true });
      }
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_e) {
      data = text;
    }

    if (!res.ok) {
      let msg = (data && (data.msg || data.message || data.error_description || data.error)) || `HTTP ${res.status}`;
      if (String(msg).toLowerCase().includes('invalid login credentials')) {
        msg = L('Invalid Officer ID / Email or Password.', 'अमान्य लॉगिन आईडी / ईमेल या पासवर्ड।');
      }
      const err = new Error(msg);
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    return data;
  }

  // ==================== SUPABASE AUTH ====================
  async function resolveLoginEmail(ident) {
    const clean = String(ident || '').trim();
    if (clean.includes('@')) return clean;
    try {
      const resolved = await requestJSON('/rest/v1/rpc/resolve_officer_email', {
        method: 'POST',
        body: JSON.stringify({ login_ident: clean })
      });
      if (typeof resolved === 'string' && resolved.includes('@')) {
        return resolved.trim();
      }
    } catch (err) {
      if (err && err.status !== 404 && !String(err.message || '').includes('does not exist')) {
        throw new Error(L('Unable to reach authentication directory. Check internet connection and try again.', 'प्रमाणीकरण सेवा से संपर्क नहीं हो सका। इंटरनेट कनेक्शन जांचें और पुनः प्रयास करें।'));
      }
    }
    return `${clean.toLowerCase()}@ayodhyapolice.in`;
  }

  async function signInWithPassword(ident, password) {
    const email = await resolveLoginEmail(ident);
    const data = await requestJSON('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    saveStoredSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
      user: data.user
    });
    return data;
  }

  async function requestPasswordReset(ident) {
    const email = await resolveLoginEmail(ident);
    const redirectTo =
      global.location && /^https?:/.test(global.location.protocol)
        ? `${global.location.origin}${global.location.pathname}`
        : '';
    const path = redirectTo
      ? `/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`
      : '/auth/v1/recover';
    await requestJSON(path, {
      method: 'POST',
      body: JSON.stringify({ email })
    });
    return { email };
  }

  async function updateUserPassword(newPassword, overrideAccessToken = null) {
    if (!overrideAccessToken && (!authSession || !authSession.access_token)) {
      throw new Error(L('Active session or recovery token required to update password.', 'पासवर्ड अपडेट करने के लिए सक्रिय सत्र या रिकवरी टोकन आवश्यक है।'));
    }
    const reqOpts = {
      method: 'PUT',
      body: JSON.stringify({ password: String(newPassword || '') })
    };
    if (overrideAccessToken) {
      reqOpts._overrideToken = true;
      reqOpts.headers = { Authorization: `Bearer ${overrideAccessToken}` };
    }
    const data = await requestJSON('/auth/v1/user', reqOpts);
    return data;
  }

  function parseRecoveryHash() {
    const rawHash = String((global.location && global.location.hash) || '').replace(/^#/, '');
    if (!rawHash || !rawHash.includes('type=recovery')) return null;
    const params = new URLSearchParams(rawHash);
    const type = params.get('type');
    const accessToken = params.get('access_token');
    if (type !== 'recovery' || !accessToken) return null;
    return {
      type,
      accessToken,
      refreshToken: params.get('refresh_token') || ''
    };
  }

  async function signOut() {
    const tokenToRevoke = authSession && authSession.access_token;
    const { url, key } = getConfig();
    saveStoredSession(null);
    if (tokenToRevoke && url) {
      try {
        await fetch(`${url}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${tokenToRevoke}`
          }
        });
      } catch (_e) {
        // Ignore logout network errors cleanly
      }
    }
  }

  async function fetchMyUserRole(userId) {
    const rows = await requestJSON(
      `/rest/v1/user_roles?user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`
    );
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  }

  async function fetchAllUserRoles() {
    const rows = await requestJSON('/rest/v1/user_roles?select=*&order=created_at.asc');
    return Array.isArray(rows) ? rows : [];
  }

  async function updateUserRoleRecord(rowId, { role, officerName, badgeId }) {
    const normalized = role === 'super_admin' ? 'super_admin' : 'admin';
    const patch = {
      role: normalized,
      role_title: normalized === 'super_admin' ? 'Super Admin' : 'Admin'
    };
    if (officerName !== undefined) patch.officer_name = officerName;
    if (badgeId !== undefined) patch.badge_id = badgeId;
    const rows = await requestJSON(`/rest/v1/user_roles?id=eq.${encodeURIComponent(rowId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch)
    });
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(L('Officer record not found or update denied.', 'अधिकारी रिकॉर्ड नहीं मिला या अपडेट की अनुमति नहीं है।'));
    }
    return rows[0];
  }

  async function createAdminOfficer({ officerName, email, password, badgeId, username }) {
    const cleanUname = String(username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
    const cleanEmail = String(email || '').trim().toLowerCase() || (cleanUname ? `${cleanUname}@ayodhyapolice.in` : '');
    const res = await requestJSON('/rest/v1/rpc/admin_create_officer_account', {
      method: 'POST',
      body: JSON.stringify({
        p_name: String(officerName || '').trim(),
        p_email: cleanEmail,
        p_password: String(password || ''),
        p_badge_id: String(badgeId || '').trim(),
        p_username: cleanUname
      })
    });
    return res;
  }

  async function resetOfficerPassword(rowId, newPassword) {
    try {
      return await requestJSON('/rest/v1/rpc/admin_reset_officer_password', {
        method: 'POST',
        body: JSON.stringify({
          p_row_id: rowId,
          p_new_password: String(newPassword || '')
        })
      });
    } catch (err) {
      if (err && (err.status === 404 || String(err.message || '').includes('Could not find the function'))) {
        throw new Error(L('Please run the updated supabase/schema.sql in Supabase SQL Editor to enable direct password resets.', 'डायरेक्ट पासवर्ड रीसेट सक्षम करने के लिए कृपया Supabase SQL Editor में अपडेटेड supabase/schema.sql चलाएं।'));
      }
      throw err;
    }
  }

  async function deleteOfficerAccount(rowId) {
    try {
      return await requestJSON('/rest/v1/rpc/admin_delete_officer_account', {
        method: 'POST',
        body: JSON.stringify({ p_row_id: rowId })
      });
    } catch (err) {
      if (err && (err.status === 404 || String(err.message || '').includes('Could not find the function'))) {
        throw new Error(L('Please run the updated supabase/schema.sql in Supabase SQL Editor to enable account deletion.', 'खाता हटाने की सुविधा सक्षम करने के लिए कृपया Supabase SQL Editor में अपडेटेड supabase/schema.sql चलाएं।'));
      }
      throw err;
    }
  }

  async function clearDemoFleetData() {
    const count = await requestJSON('/rest/v1/rpc/admin_clear_demo_fleet_data', {
      method: 'POST',
      body: JSON.stringify({})
    });
    return Number(count) || 0;
  }

  function encodeStoragePath(rawPath) {
    return String(rawPath || '')
      .replace(/^\/+/, '')
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(seg))
      .join('/');
  }

  function extractStorageRef(rawUrl) {
    const s = String(rawUrl || '').trim();
    const match = s.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?]+)/);
    if (!match) return null;
    const rawBucket = decodeURIComponent(match[1]);
    const decodedSegments = match[2]
      .split('/')
      .filter(Boolean)
      .map((seg) => {
        try {
          return decodeURIComponent(seg);
        } catch (_e) {
          return seg;
        }
      });
    return { bucket: rawBucket, path: decodedSegments.join('/') };
  }

  function canonicalizeStorageUrl(rawUrl) {
    if (!rawUrl || String(rawUrl).startsWith('data:')) return rawUrl;
    const ref = extractStorageRef(rawUrl);
    if (!ref) return rawUrl;
    const { url } = getConfig();
    if (!url) return rawUrl;
    return `${url}/storage/v1/object/public/${encodeURIComponent(ref.bucket)}/${encodeStoragePath(ref.path)}`;
  }

  function sanitizePhotosForDb(photos) {
    const out = { engine: null, interior: null, exterior: null };
    ['engine', 'interior', 'exterior'].forEach((cat) => {
      const p = photos && photos[cat];
      if (!p) return;
      out[cat] = {
        ...p,
        dataUrl: canonicalizeStorageUrl(p.dataUrl)
      };
    });
    return out;
  }

  // ==================== ROW MAPPERS ====================
  function dbRowToVehicle(row, maintList = [], fuelList = []) {
    const origMil = Number(row.original_mileage);
    const currMil = Number(row.current_mileage);
    const rawFuel = String(row.fuel_type || 'Diesel').trim();
    const cleanFuel = rawFuel === 'Diesel' ? 'Diesel' : 'Petrol';
    const istDate = global.MTData && global.MTData.getISTDateISO ? global.MTData.getISTDateISO : (d) => new Date(d).toISOString().slice(0, 10);

    return {
      id: row.id,
      regNo: row.reg_no,
      callSign: row.call_sign,
      department: row.department,
      vehicleType: row.vehicle_type,
      make: row.make,
      model: row.model,
      fullName: row.full_name,
      year: Number(row.manufacturing_year),
      fuelType: cleanFuel,
      engineCC: row.engine_cc || '1999 cc',
      seating: row.seating || '5',
      unit: row.allocation_unit,
      driverName: row.driver_name,
      driverPNO: row.driver_pno,
      driverMobile: row.driver_mobile,
      status: row.status,
      odometer: Number(row.odometer) || 0,
      originalMileage: Number.isFinite(origMil) && origMil > 0 ? origMil : 14,
      currentMileage: Number.isFinite(currMil) && currMil >= 0 ? currMil : (Number.isFinite(origMil) && origMil > 0 ? origMil : 13),
      mileageThresholdPct: Number(row.mileage_threshold_pct) || 20,
      chassisNo: row.chassis_no,
      photos: row.photos || { engine: null, interior: null, exterior: null },
      transferHistory: Array.isArray(row.transfer_history) ? row.transfer_history : [],
      documents: {
        serviceExpiry: row.service_expiry,
        rcExpiry: row.rc_expiry,
        fitnessExpiry: row.fitness_expiry,
        pucExpiry: row.puc_expiry
      },
      maintenanceHistory: maintList.map((m) => ({
        id: m.id,
        date: m.service_date,
        workshop: m.workshop,
        work: m.work_description,
        cost: Number(m.cost) || 0,
        state: m.state,
        jobCardFile: m.job_card_url
          ? {
              name: m.job_card_name || 'job-card',
              type: String(m.job_card_name || m.job_card_url).toLowerCase().includes('.pdf') ? 'application/pdf' : 'image/jpeg',
              dataUrl: m.job_card_url
            }
          : null,
        billFile: m.bill_url
          ? {
              name: m.bill_name || 'repair-bill',
              type: String(m.bill_name || m.bill_url).toLowerCase().includes('.pdf') ? 'application/pdf' : 'image/jpeg',
              dataUrl: m.bill_url
            }
          : null
      })),
      fuelLogs: fuelList.map((f) => ({
        id: f.id,
        date: f.issue_date,
        slipNo: f.slip_no,
        liters: Number(f.liters_issued) || 0,
        prevOdometer: Number(f.prev_odometer) || 0,
        odometer: Number(f.new_odometer) || 0,
        distance: Number(f.distance_km) || 0,
        efficiency: Number(f.actual_efficiency) || 0,
        expectedLiters: Number(f.expected_liters) || 0,
        varianceLiters: Number(f.variance_liters) || 0,
        variancePct: Number(f.variance_pct) || 0,
        reconciliationStatus: f.reconciliation_status,
        reason: f.reason || '',
        notes: f.notes || ''
      })),
      lastUpdated: row.updated_at ? istDate(row.updated_at) : istDate(new Date()),
      gps:
        Number.isFinite(Number(row.gps_lat)) && Number.isFinite(Number(row.gps_lng)) && row.gps_lat !== null && row.gps_lng !== null
          ? {
              lat: Number(row.gps_lat),
              lng: Number(row.gps_lng),
              speedKmh: Math.max(0, Math.round(Number(row.gps_speed_kmh) || 0)),
              gpsStatus: row.gps_status || 'Stopped'
            }
          : null
    };
  }

  function vehicleToDbPayload(v) {
    const origMil = Number(v.originalMileage);
    const currMil = Number(v.currentMileage);
    return {
      id: v.id,
      reg_no: v.regNo,
      call_sign: v.callSign,
      department: v.department,
      vehicle_type: v.vehicleType,
      make: v.make,
      model: v.model,
      full_name: v.fullName,
      manufacturing_year: Number(v.year),
      fuel_type: v.fuelType === 'Diesel' ? 'Diesel' : 'Petrol',
      engine_cc: v.engineCC || '1999 cc',
      seating: v.seating || '5',
      allocation_unit: v.unit,
      driver_name: v.driverName,
      driver_pno: v.driverPNO,
      driver_mobile: v.driverMobile || '+91 94544 00000',
      status: v.status,
      odometer: Number(v.odometer) || 0,
      original_mileage: Number.isFinite(origMil) && origMil > 0 ? origMil : 14,
      current_mileage: Number.isFinite(currMil) && currMil >= 0 ? currMil : 13,
      mileage_threshold_pct: Number(v.mileageThresholdPct) || 20,
      chassis_no: v.chassisNo,
      photos: sanitizePhotosForDb(v.photos),
      transfer_history: Array.isArray(v.transferHistory) ? v.transferHistory.slice(0, 25) : [],
      service_expiry: (v.documents && v.documents.serviceExpiry) || null,
      rc_expiry: (v.documents && v.documents.rcExpiry) || null,
      fitness_expiry: (v.documents && v.documents.fitnessExpiry) || null,
      puc_expiry: (v.documents && v.documents.pucExpiry) || null
    };
  }

  async function fetchAllPaged(basePath, pageSize = 1000) {
    const all = [];
    let offset = 0;
    while (true) {
      const chunk = await requestJSON(basePath, {
        headers: {
          Range: `${offset}-${offset + pageSize - 1}`,
          'Range-Unit': 'items'
        }
      });
      if (!Array.isArray(chunk) || chunk.length === 0) break;
      all.push(...chunk);
      if (chunk.length < pageSize) break;
      offset += chunk.length;
    }
    return all;
  }

  async function refreshSignedUrl(rawUrl) {
    const { url } = getConfig();
    const ref = extractStorageRef(rawUrl);
    if (!url || !ref || !authSession || !authSession.access_token) return rawUrl;
    try {
      const signRes = await requestJSON(`/storage/v1/object/sign/${encodeURIComponent(ref.bucket)}/${encodeStoragePath(ref.path)}`, {
        method: 'POST',
        body: JSON.stringify({ expiresIn: 3600 })
      });
      if (signRes && signRes.signedURL) {
        return signRes.signedURL.startsWith('http')
          ? signRes.signedURL
          : `${url}${signRes.signedURL.startsWith('/storage/v1') ? '' : '/storage/v1'}${signRes.signedURL.startsWith('/') ? '' : '/'}${signRes.signedURL}`;
      }
    } catch (_e) {}
    return rawUrl;
  }

  async function batchSignStorageUrls(vehicles) {
    const { url } = getConfig();
    if (!url || !authSession || !authSession.access_token) return;
    const byBucket = { 'vehicle-photos': new Set(), 'repair-bills': new Set() };
    const targets = [];

    vehicles.forEach((v) => {
      ['engine', 'interior', 'exterior'].forEach((cat) => {
        const p = v.photos && v.photos[cat];
        if (p && p.dataUrl && !String(p.dataUrl).startsWith('data:')) {
          const ref = extractStorageRef(p.dataUrl);
          if (ref && byBucket[ref.bucket]) {
            byBucket[ref.bucket].add(ref.path);
            targets.push({ obj: p, ref });
          }
        }
      });
      (v.maintenanceHistory || []).forEach((m) => {
        ['jobCardFile', 'billFile'].forEach((fk) => {
          const f = m[fk];
          if (f && f.dataUrl && !String(f.dataUrl).startsWith('data:')) {
            const ref = extractStorageRef(f.dataUrl);
            if (ref && byBucket[ref.bucket]) {
              byBucket[ref.bucket].add(ref.path);
              targets.push({ obj: f, ref });
            }
          }
        });
      });
    });

    if (!targets.length) return;
    const signedMap = {};
    for (const bucket of Object.keys(byBucket)) {
      const paths = Array.from(byBucket[bucket]);
      for (let i = 0; i < paths.length; i += 50) {
        const chunk = paths.slice(i, i + 50);
        try {
          const res = await requestJSON(`/storage/v1/object/sign/${bucket}`, {
            method: 'POST',
            body: JSON.stringify({ expiresIn: 3600, paths: chunk })
          });
          if (Array.isArray(res)) {
            res.forEach((item) => {
              if (item && item.path && item.signedURL) {
                const full = item.signedURL.startsWith('http')
                  ? item.signedURL
                  : `${url}${item.signedURL.startsWith('/storage/v1') ? '' : '/storage/v1'}${item.signedURL.startsWith('/') ? '' : '/'}${item.signedURL}`;
                signedMap[`${bucket}/${item.path}`] = full;
              }
            });
          }
        } catch (_e) {
          // Fallback silently if bucket signing is not enabled yet
        }
      }
    }

    targets.forEach(({ obj, ref }) => {
      const signed = signedMap[`${ref.bucket}/${ref.path}`];
      if (signed) {
        obj.storagePath = obj.storagePath || ref.path;
        obj.dataUrl = signed;
      }
    });
  }

  // ==================== POSTGRESQL CRUD ====================
  async function checkSchemaHealth() {
    try {
      if (!authSession || !authSession.access_token) {
        await requestJSON('/auth/v1/settings');
        return { reachable: true, schemaReady: true, authRequired: true };
      }
      await requestJSON('/rest/v1/vehicles?select=id&limit=1');
      return { reachable: true, schemaReady: true };
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        // RLS active or auth required means table exists!
        return { reachable: true, schemaReady: true, authRequired: true };
      }
      if (err.status === 404 || (err.message && err.message.includes('does not exist'))) {
        return { reachable: true, schemaReady: false, error: err.message };
      }
      return { reachable: false, schemaReady: false, error: err.message };
    }
  }

  async function fetchFleetBundle({ department = 'all', vehicleType = 'all', status = 'all', includeAudit = true } = {}) {
    const filters = ['select=*', 'order=reg_no.asc'];
    if (department !== 'all') filters.push(`department=eq.${encodeURIComponent(department)}`);
    if (vehicleType !== 'all') filters.push(`vehicle_type=eq.${encodeURIComponent(vehicleType)}`);
    if (status !== 'all') filters.push(`status=eq.${encodeURIComponent(status)}`);

    const formatAuditTs = global.MTData && global.MTData.formatISTDateTime ? global.MTData.formatISTDateTime : (x) => String(x || '').replace('T', ' ').slice(0, 16);

    const [vehiclesRows, maintRows, fuelRows, auditRows] = await Promise.all([
      fetchAllPaged(`/rest/v1/vehicles?${filters.join('&')}`),
      fetchAllPaged('/rest/v1/maintenance_logs?select=*&order=service_date.desc,created_at.desc,id.asc'),
      fetchAllPaged('/rest/v1/fuel_logs?select=*&order=issue_date.desc,new_odometer.desc,created_at.desc,id.asc'),
      includeAudit
        ? requestJSON('/rest/v1/audit_logs?select=*&order=created_at.desc&limit=100').catch(() => [])
        : Promise.resolve([])
    ]);

    const maintByVeh = {};
    (maintRows || []).forEach((m) => {
      if (!maintByVeh[m.vehicle_id]) maintByVeh[m.vehicle_id] = [];
      maintByVeh[m.vehicle_id].push(m);
    });

    const fuelByVeh = {};
    (fuelRows || []).forEach((f) => {
      if (!fuelByVeh[f.vehicle_id]) fuelByVeh[f.vehicle_id] = [];
      fuelByVeh[f.vehicle_id].push(f);
    });

    const vehicles = (vehiclesRows || []).map((r) => dbRowToVehicle(r, maintByVeh[r.id] || [], fuelByVeh[r.id] || []));
    await batchSignStorageUrls(vehicles);
    const auditLogs = (auditRows || []).map((a) => ({
      id: a.id,
      timestamp: formatAuditTs(a.created_at),
      actor: a.actor,
      action: a.action,
      details: a.details
    }));

    return { vehicles, auditLogs };
  }

  async function insertVehicle(vehicle) {
    const payload = vehicleToDbPayload(vehicle);
    if (authSession && authSession.user) payload.created_by = authSession.user.id;
    let res;
    try {
      res = await requestJSON('/rest/v1/vehicles', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      });
    } catch (err) {
      if (String(err.message || '').includes('transfer_history')) {
        const { transfer_history: _omit, ...fallback } = payload;
        res = await requestJSON('/rest/v1/vehicles', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(fallback)
        });
      } else {
        throw err;
      }
    }
    return Array.isArray(res) && res[0] ? dbRowToVehicle(res[0], [], []) : vehicle;
  }

  async function updateVehicle(vehicleId, patchObj) {
    const cleanPatch = { ...patchObj };
    if (cleanPatch.photos) cleanPatch.photos = sanitizePhotosForDb(cleanPatch.photos);
    let rows;
    try {
      rows = await requestJSON(`/rest/v1/vehicles?id=eq.${encodeURIComponent(vehicleId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(cleanPatch)
      });
    } catch (err) {
      if (Object.prototype.hasOwnProperty.call(cleanPatch, 'transfer_history') && String(err.message || '').includes('transfer_history')) {
        const { transfer_history: _omit, ...fallbackPatch } = cleanPatch;
        rows = await requestJSON(`/rest/v1/vehicles?id=eq.${encodeURIComponent(vehicleId)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(fallbackPatch)
        });
      } else {
        throw err;
      }
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(L('Vehicle record not found or update denied by permissions.', 'वाहन रिकॉर्ड नहीं मिला या अपडेट की अनुमति नहीं है।'));
    }
    return rows[0];
  }

  async function deleteVehicle(vehicleId) {
    const rows = await requestJSON(`/rest/v1/vehicles?id=eq.${encodeURIComponent(vehicleId)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=representation' }
    });
    if (Array.isArray(rows) && rows.length === 0) {
      throw new Error(L('Vehicle record not found or delete denied by permissions.', 'वाहन रिकॉर्ड नहीं मिला या हटाने की अनुमति नहीं है।'));
    }
  }

  async function insertMaintenanceLog(vehicleId, job) {
    const payload = {
      id: job.id,
      vehicle_id: vehicleId,
      service_date: job.date,
      workshop: job.workshop,
      work_description: job.work,
      cost: job.cost,
      state: job.state,
      job_card_url: job.jobCardFile ? canonicalizeStorageUrl(job.jobCardFile.dataUrl) : null,
      job_card_name: job.jobCardFile ? job.jobCardFile.name : null,
      bill_url: job.billFile ? canonicalizeStorageUrl(job.billFile.dataUrl) : null,
      bill_name: job.billFile ? job.billFile.name : null,
      logged_by: authSession && authSession.user ? authSession.user.id : null
    };
    await requestJSON('/rest/v1/maintenance_logs', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async function updateMaintenanceLogState(jobId, state) {
    const rows = await requestJSON(`/rest/v1/maintenance_logs?id=eq.${encodeURIComponent(jobId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ state })
    });
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(L('Maintenance job card not found or update denied.', 'मरम्मत जॉब कार्ड नहीं मिला या अपडेट की अनुमति नहीं है।'));
    }
  }

  async function insertFuelLog(vehicleId, entry) {
    const payload = {
      id: entry.id,
      vehicle_id: vehicleId,
      issue_date: entry.date,
      slip_no: entry.slipNo,
      liters_issued: entry.liters,
      prev_odometer: entry.prevOdometer,
      new_odometer: entry.odometer,
      distance_km: entry.distance,
      actual_efficiency: entry.efficiency,
      expected_liters: entry.expectedLiters,
      variance_liters: entry.varianceLiters,
      variance_pct: entry.variancePct,
      reconciliation_status: entry.reconciliationStatus,
      reason: entry.reason,
      notes: entry.notes,
      logged_by: authSession && authSession.user ? authSession.user.id : null
    };
    await requestJSON('/rest/v1/fuel_logs', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async function updateFuelLog(logId, entry) {
    const rows = await requestJSON(`/rest/v1/fuel_logs?id=eq.${encodeURIComponent(logId)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        issue_date: entry.date,
        slip_no: entry.slipNo,
        liters_issued: entry.liters,
        prev_odometer: entry.prevOdometer,
        new_odometer: entry.odometer,
        distance_km: entry.distance,
        actual_efficiency: entry.efficiency,
        expected_liters: entry.expectedLiters,
        variance_liters: entry.varianceLiters,
        variance_pct: entry.variancePct,
        reconciliation_status: entry.reconciliationStatus,
        reason: entry.reason,
        notes: entry.notes
      })
    });
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error(L('Fuel log entry not found or update denied.', 'ईंधन लॉग एंट्री नहीं मिली या अपडेट की अनुमति नहीं है।'));
    }
  }

  async function deleteFuelLog(logId) {
    const rows = await requestJSON(`/rest/v1/fuel_logs?id=eq.${encodeURIComponent(logId)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=representation' }
    });
    if (Array.isArray(rows) && rows.length === 0) {
      throw new Error(L('Fuel log entry not found or delete denied.', 'ईंधन लॉग एंट्री नहीं मिली या हटाने की अनुमति नहीं है।'));
    }
  }

  async function insertAuditLog(actor, action, details) {
    try {
      await requestJSON('/rest/v1/audit_logs', {
        method: 'POST',
        body: JSON.stringify({
          actor,
          action,
          details,
          user_id: authSession && authSession.user ? authSession.user.id : null
        })
      });
    } catch (_e) {
      // Non-blocking audit insert
    }
  }

  // ==================== SUPABASE STORAGE BUCKETS ====================
  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    const mimeMatch = (parts[0] || '').match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    let bin = '';
    try {
      bin = atob(parts[1] || '');
    } catch (_e) {
      throw new Error(L('Invalid or corrupted uploaded file encoding.', 'अपलोड की गई फ़ाइल का प्रारूप अमान्य या खराब है।'));
    }
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  async function uploadToBucket(bucketName, objectPath, blobOrDataUrl, _retried = false) {
    const { url } = getConfig();
    if (!_retried) await ensureFreshSession();
    const blob = typeof blobOrDataUrl === 'string' ? dataUrlToBlob(blobOrDataUrl) : blobOrDataUrl;
    const cleanPath = objectPath.replace(/^\/+/, '');
    const encodedPath = encodeStoragePath(cleanPath);
    const encodedBucket = encodeURIComponent(bucketName);

    const reqHeaders = {
      'Content-Type': blob.type || 'application/octet-stream'
    };
    if (bucketName !== 'repair-bills') {
      reqHeaders['x-upsert'] = 'true';
    }
    const res = await fetch(`${url}/storage/v1/object/${encodedBucket}/${encodedPath}`, {
      method: 'POST',
      headers: buildHeaders(reqHeaders),
      body: blob
    });

    if (res.status === 401 && !_retried && authSession && authSession.refresh_token) {
      const refreshed = await refreshAuthSession();
      if (refreshed) {
        return uploadToBucket(bucketName, objectPath, blob, true);
      }
    }

    if (!res.ok) {
      const errText = await res.text();
      const err = new Error(`Storage upload failed (${res.status}): ${errText}`);
      err.status = res.status;
      throw err;
    }

    const canonicalUrl = `${url}/storage/v1/object/public/${encodedBucket}/${encodedPath}`;
    try {
      const signRes = await requestJSON(`/storage/v1/object/sign/${encodedBucket}/${encodedPath}`, {
        method: 'POST',
        body: JSON.stringify({ expiresIn: 3600 })
      });
      if (signRes && signRes.signedURL) {
        const signed = signRes.signedURL.startsWith('http')
          ? signRes.signedURL
          : `${url}${signRes.signedURL.startsWith('/storage/v1') ? '' : '/storage/v1'}${signRes.signedURL.startsWith('/') ? '' : '/'}${signRes.signedURL}`;
        return { canonicalUrl, signedUrl: signed, storagePath: cleanPath };
      }
    } catch (_e) {
      // Fallback to canonical URL
    }
    return { canonicalUrl, signedUrl: canonicalUrl, storagePath: cleanPath };
  }

  async function deleteStorageObject(rawUrlOrBucket, optionalPath = null) {
    try {
      const { url } = getConfig();
      if (!url || !authSession || !authSession.access_token) return;
      await ensureFreshSession();
      const ref = optionalPath ? { bucket: rawUrlOrBucket, path: optionalPath } : extractStorageRef(rawUrlOrBucket);
      if (!ref || !ref.bucket || !ref.path) return;
      const targetUrl = `${url}/storage/v1/object/${encodeURIComponent(ref.bucket)}/${encodeStoragePath(ref.path)}`;
      let res = await fetch(targetUrl, { method: 'DELETE', headers: buildHeaders() });
      if (res.status === 401 && authSession && authSession.refresh_token) {
        const refreshed = await refreshAuthSession();
        if (refreshed) {
          await fetch(targetUrl, { method: 'DELETE', headers: buildHeaders() });
        }
      }
    } catch (_e) {
      // Best-effort storage cleanup
    }
  }

  async function uploadVehiclePhoto(vehicleId, category, photoObj) {
    if (!photoObj || !photoObj.dataUrl || !photoObj.dataUrl.startsWith('data:')) {
      return photoObj;
    }
    const safeName = (photoObj.fileName || `${category}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${vehicleId}/${category}_${Date.now()}_${safeName}`;
    const uploaded = await uploadToBucket('vehicle-photos', path, photoObj.dataUrl);
    return {
      ...photoObj,
      dataUrl: uploaded.signedUrl || uploaded.canonicalUrl,
      storagePath: uploaded.storagePath
    };
  }

  async function uploadRepairBill(vehicleId, jobId, kind, fileObj) {
    if (!fileObj || !fileObj.dataUrl || !fileObj.dataUrl.startsWith('data:')) {
      return fileObj;
    }
    const safeName = (fileObj.name || `${kind}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${vehicleId}/${jobId}_${kind}_${Date.now()}_${safeName}`;
    const uploaded = await uploadToBucket('repair-bills', path, fileObj.dataUrl);
    return {
      ...fileObj,
      dataUrl: uploaded.signedUrl || uploaded.canonicalUrl,
      storagePath: uploaded.storagePath
    };
  }

  loadStoredSession();

  global.MTSupabase = {
    getConfig,
    getSession: () => authSession,
    signInWithPassword,
    requestPasswordReset,
    updateUserPassword,
    parseRecoveryHash,
    signOut,
    fetchMyUserRole,
    fetchAllUserRoles,
    updateUserRoleRecord,
    createAdminOfficer,
    resetOfficerPassword,
    deleteOfficerAccount,
    clearDemoFleetData,
    refreshAuthSession,
    checkSchemaHealth,
    fetchFleetBundle,
    insertVehicle,
    updateVehicle,
    deleteVehicle,
    insertMaintenanceLog,
    updateMaintenanceLogState,
    insertFuelLog,
    updateFuelLog,
    deleteFuelLog,
    insertAuditLog,
    uploadVehiclePhoto,
    uploadRepairBill,
    deleteStorageObject,
    refreshSignedUrl,
    vehicleToDbPayload
  };
})(window);
