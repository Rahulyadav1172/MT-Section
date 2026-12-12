/* ==========================================================================
   Ayodhya Police MT Branch - Live GPS Telemetry, REST API & Webhook Service
   Ready to connect with AIS-140, Teltonika, Traccar, & Fleetx GPS Providers
   ========================================================================== */

(function (global) {
  'use strict';

  const AYODHYA_BOUNDS = {
    minLat: 26.52,
    maxLat: 26.86,
    minLng: 81.70,
    maxLng: 82.40
  };

  // Authentic Ayodhya District Police Stations, Chowkis & Corridor Coordinates
  const UNIT_COORDS = {
    'PS Ram Janmabhoomi': { lat: 26.7956, lng: 82.1944, area: 'Ayodhya Dham Core' },
    'Chowki Hanumangarhi': { lat: 26.7942, lng: 82.2012, area: 'Hanumangarhi Corridor' },
    'Chowki Naya Ghat': { lat: 26.8075, lng: 82.2082, area: 'Saryu Naya Ghat' },
    'Chowki Naya Ghat Traffic': { lat: 26.8065, lng: 82.2070, area: 'Naya Ghat Bridge' },
    'PS Kotwali Ayodhya': { lat: 26.7924, lng: 82.2045, area: 'Ayodhya Dham' },
    'Chowki Tedhi Bazar': { lat: 26.7876, lng: 82.1965, area: 'Tedhi Bazar Crossing' },
    'Chowki Tedhi Bazar Post': { lat: 26.7872, lng: 82.1972, area: 'Tedhi Bazar Traffic' },
    'PS Kotwali Nagar': { lat: 26.7745, lng: 82.1422, area: 'Civil Lines, Ayodhya' },
    'PS Ayodhya Cantt': { lat: 26.7685, lng: 82.1268, area: 'Cantonment Area' },
    'Police Lines MT Reserve': { lat: 26.7668, lng: 82.1388, area: 'Police Lines MT Yard' },
    'Traffic Lines Ayodhya': { lat: 26.7705, lng: 82.1455, area: 'Traffic Lines HQ' },
    'SSP Ayodhya Escort': { lat: 26.7712, lng: 82.1415, area: 'SSP Camp Office' },
    'SP City Staff Car': { lat: 26.7728, lng: 82.1438, area: 'Civil Lines HQ' },
    'CO Ayodhya Office': { lat: 26.7895, lng: 82.2015, area: 'CO Ayodhya Circle' },
    'CO Traffic Escort': { lat: 26.7735, lng: 82.1550, area: 'Devkali Marg' },
    'Chowki Darshan Nagar': { lat: 26.7595, lng: 82.2285, area: 'Darshan Nagar' },
    'Devkali Bypass Post': { lat: 26.7625, lng: 82.1645, area: 'NH-27 Devkali Bypass' },
    'Sahadatganj Traffic Zone': { lat: 26.7582, lng: 82.1112, area: 'Sahadatganj NH-27' },
    'NH-27 Highway Interceptor': { lat: 26.7610, lng: 82.1850, area: 'NH-27 Highway' },
    'PS Bikapur': { lat: 26.6050, lng: 82.1380, area: 'Bikapur Tehsil' },
    'PS Rudauli': { lat: 26.7485, lng: 81.7510, area: 'Rudauli Sector' },
    'PS Milkipur': { lat: 26.6320, lng: 81.9460, area: 'Milkipur Tehsil' },
    'PS Sohawal': { lat: 26.7655, lng: 82.0250, area: 'Sohawal NH-27' },
    'PS Pura Kalandar': { lat: 26.6895, lng: 82.1490, area: 'Pura Kalandar' },
    'PS Maharajganj': { lat: 26.7615, lng: 82.3120, area: 'Maharajganj Eastern' },
    'PS Tarun': { lat: 26.6250, lng: 82.2650, area: 'Tarun Sector' },
    'PS Kumarganj': { lat: 26.5540, lng: 81.8450, area: 'Kumarganj' },
    'PRV Zone 1 - Ayodhya Dham': { lat: 26.7930, lng: 82.2005, area: 'PRV Zone 1' },
    'PRV Zone 2 - Cantt & Civil Lines': { lat: 26.7715, lng: 82.1345, area: 'PRV Zone 2' },
    'PRV Zone 3 - Bikapur Corridor': { lat: 26.6420, lng: 82.1420, area: 'PRV Zone 3' },
    'PRV Zone 4 - Rudauli NH-27': { lat: 26.7560, lng: 81.9650, area: 'PRV Zone 4' },
    'PRV Zone 5 - Milkipur Sector': { lat: 26.6580, lng: 81.9850, area: 'PRV Zone 5' },
    'PRV Zone 6 - Sohawal & Darshan Nagar': { lat: 26.7630, lng: 82.2120, area: 'PRV Zone 6' },
    'Chowki Ram Ki Paidi PRV': { lat: 26.8035, lng: 82.2035, area: 'Ram Ki Paidi' }
  };

  // Clamp coordinates into visible Ayodhya District viewport while keeping realistic spread
  function clampLatLng(lat, lng) {
    return {
      lat: Number(Math.max(AYODHYA_BOUNDS.minLat, Math.min(AYODHYA_BOUNDS.maxLat, lat)).toFixed(5)),
      lng: Number(Math.max(AYODHYA_BOUNDS.minLng, Math.min(AYODHYA_BOUNDS.maxLng, lng)).toFixed(5))
    };
  }

  function parseBool(val, fallback = false) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    if (typeof val === 'string') {
      const s = val.trim().toLowerCase();
      if (s === 'false' || s === '0' || s === 'no' || s === 'off' || s === '') return false;
      if (s === 'true' || s === '1' || s === 'yes' || s === 'on') return true;
    }
    return Boolean(fallback);
  }

  // Third-party GPS Hardware Provider Adapters
  const PROVIDER_ADAPTERS = {
    ais140: {
      id: 'ais140',
      name: 'AIS-140 / Govt Standard JSON',
      authHeader: 'X-API-Key',
      normalize(raw) {
        const speedNum = Number(raw.speed ?? raw.speedKmh ?? 0);
        return {
          provider: 'AIS-140',
          deviceImei: String(raw.imei || raw.deviceImei || '').trim(),
          regNo: String(raw.veh_reg || raw.regNo || '').trim().toUpperCase(),
          lat: raw.lat ?? raw.latitude,
          lng: raw.lng ?? raw.lon ?? raw.longitude,
          speedKmh: Number.isFinite(speedNum) ? speedNum : 0,
          ignition: parseBool(raw.ignition ?? raw.ign, speedNum > 0),
          headingDeg: Number(raw.heading ?? raw.headingDeg ?? 0),
          timestampUtc: raw.timestamp || raw.timestampUtc || new Date().toISOString()
        };
      }
    },
    teltonika: {
      id: 'teltonika',
      name: 'Teltonika FMB920 / FMB140',
      authHeader: 'Authorization: Bearer <token>',
      normalize(raw) {
        const io = raw.io || {};
        let tsIso = new Date().toISOString();
        if (raw.ts !== undefined && raw.ts !== null && raw.ts !== '') {
          const numTs = Number(raw.ts);
          const d = Number.isFinite(numTs)
            ? new Date(numTs < 1e12 ? numTs * 1000 : numTs)
            : new Date(raw.ts);
          if (!Number.isNaN(d.getTime())) tsIso = d.toISOString();
        }
        return {
          provider: 'Teltonika',
          deviceImei: String(raw.imei || '').trim(),
          regNo: String(raw.regNo || raw.vehicle_id || '').trim().toUpperCase(),
          lat: raw.latlng ? raw.latlng.lat : raw.lat,
          lng: raw.latlng ? raw.latlng.lng : raw.lng,
          speedKmh: Number(raw.sp ?? raw.speedKmh ?? 0),
          ignition: io.din1 !== undefined ? parseBool(io.din1) : parseBool(raw.ignition),
          headingDeg: Number(raw.ang ?? raw.headingDeg ?? 0),
          timestampUtc: tsIso
        };
      }
    },
    traccar: {
      id: 'traccar',
      name: 'Traccar Open GPS Server Webhook',
      authHeader: 'X-Traccar-Secret',
      normalize(raw) {
        const pos = raw.position || raw;
        const dev = raw.device || {};
        const attr = pos.attributes || {};
        const speedKmh =
          pos.speedKmh !== undefined && pos.speedKmh !== null
            ? Number(pos.speedKmh)
            : Number(pos.speed ?? 0) * 1.852;
        return {
          provider: 'Traccar',
          deviceImei: String(dev.uniqueId || raw.deviceImei || '').trim(),
          regNo: String(dev.name || raw.regNo || '').trim().toUpperCase(),
          lat: pos.latitude ?? pos.lat,
          lng: pos.longitude ?? pos.lng,
          speedKmh: Number.isFinite(speedKmh) ? Math.round(speedKmh) : 0,
          ignition: attr.ignition !== undefined ? parseBool(attr.ignition) : parseBool(raw.ignition),
          headingDeg: Number(pos.course ?? pos.headingDeg ?? 0),
          timestampUtc: pos.fixTime || new Date().toISOString()
        };
      }
    },
    fleetx: {
      id: 'fleetx',
      name: 'Fleetx / WheelsEye Telematics REST',
      authHeader: 'X-Webhook-Signature',
      normalize(raw) {
        return {
          provider: 'Fleetx',
          deviceImei: String(raw.gpsDeviceId || raw.deviceImei || '').trim(),
          regNo: String(raw.vehicleNumber || raw.regNo || '').trim().toUpperCase(),
          lat: raw.location ? raw.location.lat : raw.lat,
          lng: raw.location ? raw.location.lng : raw.lng,
          speedKmh: Number(raw.currentSpeed ?? raw.speedKmh ?? 0),
          ignition: parseBool(raw.ignitionOn ?? raw.ignition, false),
          headingDeg: Number(raw.bearing ?? raw.headingDeg ?? 0),
          timestampUtc: raw.eventTime || new Date().toISOString()
        };
      }
    }
  };

  const REST_API_CONFIG = {
    baseUrl: 'https://mt.ayodhyapolice.in/api/v1/gps',
    webhookUrl: 'https://mt.ayodhyapolice.in/api/v1/gps/webhook/ingest',
    apiKeyHeader: 'X-API-Key',
    signatureHeader: 'X-Webhook-Signature',
    sampleApiKey: 'AYD-MT-GPS-9f4c2b81e7',
    endpoints: [
      {
        method: 'POST',
        path: '/api/v1/gps/webhook/ingest',
        summary: 'Ingest real-time or batched telemetry from AIS-140 / Teltonika / Traccar / Fleetx hardware.'
      },
      {
        method: 'GET',
        path: '/api/v1/gps/vehicles/live?department=&status=',
        summary: 'Query live coordinates, speed, ignition, and Moving/Idle/Stopped status for all 222 units.'
      },
      {
        method: 'GET',
        path: '/api/v1/gps/vehicles/:regNo/history?hours=24',
        summary: 'Retrieve GPS breadcrumb trail & speed audit log for a specific registration number.'
      }
    ]
  };

  const telemetryMap = new Map(); // vehicleId -> gpsRecord
  const webhookLogs = [];

  function deriveMotionStatus(speedKmh, ignition, operationalStatus) {
    if (operationalStatus === 'Under Maintenance' || operationalStatus === 'Reserve') {
      return 'Stopped';
    }
    if (speedKmh >= 5) return 'Moving';
    if (ignition) return 'Idle';
    return 'Stopped';
  }

  function resetTelemetry() {
    telemetryMap.clear();
    webhookLogs.length = 0;
  }

  function deriveUniqueImei(vehicleId) {
    let h = 0;
    const s = String(vehicleId || '');
    for (let i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) % 9000000;
    }
    return `86429004${String(1000000 + h)}`;
  }

  function initTelemetry(vehicles) {
    const activeIds = new Set(vehicles.map((v) => v.id));
    telemetryMap.forEach((_, vid) => {
      if (!activeIds.has(vid)) telemetryMap.delete(vid);
    });

    vehicles.forEach((v, idx) => {
      const base = UNIT_COORDS[v.unit] || { lat: 26.775, lng: 82.155, area: 'Ayodhya District' };
      const angle = ((idx * 137.5) % 360) * (Math.PI / 180);
      const radius = v.status === 'Active' ? 0.005 + ((idx % 9) * 0.0028) : 0.004 + ((idx % 7) * 0.0018);
      const isDefaultDbCoord =
        v.gps &&
        Math.abs(Number(v.gps.lat) - 26.7745) < 0.00001 &&
        Math.abs(Number(v.gps.lng) - 82.1422) < 0.00001 &&
        Number(v.gps.speedKmh) === 0 &&
        String(v.gps.gpsStatus || 'Stopped') === 'Stopped';
      const hasDbCoords = Boolean(v.gps && Number.isFinite(v.gps.lat) && Number.isFinite(v.gps.lng) && !isDefaultDbCoord);

      const existing = telemetryMap.get(v.id);
      if (existing) {
        existing.regNo = v.regNo;
        existing.landmark = base.area;
        if (hasDbCoords && existing.telemetrySource !== 'webhook') {
          const dbPos = clampLatLng(v.gps.lat, v.gps.lng);
          if (existing.dbLat !== dbPos.lat || existing.dbLng !== dbPos.lng) {
            existing.lat = dbPos.lat;
            existing.lng = dbPos.lng;
            existing.dbLat = dbPos.lat;
            existing.dbLng = dbPos.lng;
            existing.telemetrySource = 'db';
          }
        } else if (existing.unit !== v.unit && existing.telemetrySource === 'simulated') {
          const anchorPos = clampLatLng(base.lat + Math.sin(angle) * radius, base.lng + Math.cos(angle) * radius * 1.15);
          existing.lat = anchorPos.lat;
          existing.lng = anchorPos.lng;
        }
        existing.unit = v.unit;
        if (v.status === 'Under Maintenance' || v.status === 'Reserve') {
          existing.speedKmh = 0;
          existing.ignition = false;
          existing.gpsStatus = 'Stopped';
          existing.forcedStopped = true;
        } else if (v.status === 'Active' && existing.forcedStopped) {
          existing.forcedStopped = false;
          existing.speedKmh = 18 + ((idx * 7) % 42);
          existing.ignition = true;
          existing.gpsStatus = 'Moving';
        }
        return;
      }

      const pos = hasDbCoords
        ? clampLatLng(v.gps.lat, v.gps.lng)
        : clampLatLng(base.lat + Math.sin(angle) * radius, base.lng + Math.cos(angle) * radius * 1.15);

      let speedKmh = 0;
      let ignition = false;
      if (hasDbCoords && v.status === 'Active') {
        speedKmh = Math.max(0, Math.round(Number(v.gps.speedKmh) || 0));
        ignition = speedKmh > 0 || v.gps.gpsStatus === 'Idle';
      } else if (v.status === 'Active') {
        if (idx % 4 === 0) {
          speedKmh = 0;
          ignition = true; // Idle at naka / chowki
        } else if (idx % 9 === 0) {
          speedKmh = 0;
          ignition = false; // Stopped / parked on beat
        } else {
          speedKmh = 18 + ((idx * 7) % 46); // 18 - 63 km/h patrol speed
          ignition = true;
        }
      }

      const gpsStatus = hasDbCoords && v.gps.gpsStatus ? v.gps.gpsStatus : deriveMotionStatus(speedKmh, ignition, v.status);
      telemetryMap.set(v.id, {
        vehicleId: v.id,
        regNo: v.regNo,
        unit: v.unit,
        imei: deriveUniqueImei(v.id),
        telemetrySource: hasDbCoords ? 'db' : 'simulated',
        provider: idx % 3 === 0 ? 'AIS-140' : idx % 3 === 1 ? 'Teltonika' : 'Traccar',
        lat: pos.lat,
        lng: pos.lng,
        speedKmh,
        ignition,
        gpsStatus,
        forcedStopped: v.status !== 'Active',
        headingDeg: (idx * 47) % 360,
        landmark: base.area,
        lastPing: new Date(Date.now() - (idx % 6) * 22000).toISOString()
      });
    });

    if (vehicles.length > 0 && webhookLogs.length === 0) {
      webhookLogs.push(
        {
          id: 'WH-9001',
          time: new Date().toTimeString().slice(0, 8),
          provider: 'AIS-140',
          regNo: vehicles[0].regNo,
          statusCode: 200,
          message: `Ingested telemetry batch (${vehicles.length} active GPS terminals synchronized).`
        }
      );
    }
  }

  function getGpsRecord(vehicleId) {
    return telemetryMap.get(vehicleId) || null;
  }

  function getLiveVehicles(vehicles, { department = 'all', gpsStatus = 'all', search = '' } = {}) {
    initTelemetry(vehicles);
    const q = search.trim().toLowerCase();
    const list = [];

    vehicles.forEach((v) => {
      const gps = telemetryMap.get(v.id);
      if (!gps) return;
      if (department !== 'all' && v.department !== department) return;
      if (gpsStatus !== 'all' && gps.gpsStatus !== gpsStatus) return;
      if (q) {
        const hay = `${v.regNo} ${v.callSign} ${v.fullName} ${v.driverName} ${v.unit} ${gps.imei}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      list.push({ vehicle: v, gps });
    });

    return list;
  }

  function getGpsStats(vehicles) {
    initTelemetry(vehicles);
    const stats = {
      total: vehicles.length,
      moving: 0,
      idle: 0,
      stopped: 0,
      byDept: {
        'Civil Police': 0,
        'Traffic Police': 0,
        'UP 112 (PRV)': 0
      }
    };
    vehicles.forEach((v) => {
      const g = telemetryMap.get(v.id);
      if (!g) return;
      if (g.gpsStatus === 'Moving') stats.moving += 1;
      else if (g.gpsStatus === 'Idle') stats.idle += 1;
      else stats.stopped += 1;
      if (stats.byDept[v.department] !== undefined) stats.byDept[v.department] += 1;
    });
    return stats;
  }

  function stepLiveTelemetry(vehicles) {
    initTelemetry(vehicles);
    const nowIso = new Date().toISOString();
    vehicles.forEach((v, idx) => {
      const g = telemetryMap.get(v.id);
      if (!g || g.telemetrySource === 'webhook') return;
      if (g.gpsStatus === 'Moving') {
        const rad = g.headingDeg * (Math.PI / 180);
        const step = 0.00055 + ((idx % 4) * 0.00018);
        const nextLat = g.lat + Math.sin(rad) * step;
        const nextLng = g.lng + Math.cos(rad) * step;
        const clamped = clampLatLng(nextLat, nextLng);
        // Bounce heading gently at district boundary
        if (clamped.lat !== Number(nextLat.toFixed(5)) || clamped.lng !== Number(nextLng.toFixed(5))) {
          g.headingDeg = (g.headingDeg + 145) % 360;
        } else {
          g.headingDeg = (g.headingDeg + ((idx % 2 === 0 ? 1 : -1) * 7) + 360) % 360;
        }
        g.lat = clamped.lat;
        g.lng = clamped.lng;
        g.speedKmh = Math.max(12, Math.min(68, g.speedKmh + ((idx % 3) - 1) * 3));
        g.lastPing = nowIso;
      }
    });
  }

  function ingestWebhookPayload(vehicles, rawPayload, { provider = 'ais140', apiKey = REST_API_CONFIG.sampleApiKey } = {}) {
    initTelemetry(vehicles);
    if (!apiKey || apiKey.trim().length < 6) {
      return { status: 401, ok: false, error: 'Unauthorized: Missing or invalid X-API-Key header.' };
    }

    const adapter = PROVIDER_ADAPTERS[provider] || PROVIDER_ADAPTERS.ais140;
    const norm = adapter.normalize(rawPayload || {});

    const latMissing = norm.lat === null || norm.lat === undefined || norm.lat === '';
    const lngMissing = norm.lng === null || norm.lng === undefined || norm.lng === '';
    const latNum = Number(norm.lat);
    const lngNum = Number(norm.lng);
    if (
      latMissing ||
      lngMissing ||
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      (latNum === 0 && lngNum === 0) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      return { status: 400, ok: false, error: 'Bad Request: Valid non-zero WGS84 lat and lng coordinates are required.' };
    }

    const matchedVehicle = vehicles.find(
      (v) =>
        (norm.regNo && v.regNo.toUpperCase() === norm.regNo) ||
        (norm.deviceImei && telemetryMap.get(v.id)?.imei === norm.deviceImei)
    );

    if (!matchedVehicle) {
      return {
        status: 404,
        ok: false,
        error: `Not Found: No registered vehicle matched regNo "${norm.regNo}" or IMEI "${norm.deviceImei}".`
      };
    }

    const clamped = clampLatLng(latNum, lngNum);
    const forcedStop = matchedVehicle.status === 'Under Maintenance' || matchedVehicle.status === 'Reserve';
    const rawSpeed = Math.max(0, Math.min(140, Math.round(Number(norm.speedKmh) || 0)));
    const speed = forcedStop ? 0 : rawSpeed;
    const ignition = forcedStop ? false : Boolean(norm.ignition);
    const gpsStatus = deriveMotionStatus(speed, ignition, matchedVehicle.status);
    const existing = telemetryMap.get(matchedVehicle.id) || {};

    const updated = {
      ...existing,
      vehicleId: matchedVehicle.id,
      regNo: matchedVehicle.regNo,
      unit: matchedVehicle.unit,
      imei: norm.deviceImei || existing.imei,
      telemetrySource: 'webhook',
      provider: norm.provider,
      lat: clamped.lat,
      lng: clamped.lng,
      speedKmh: speed,
      ignition,
      gpsStatus,
      forcedStopped: forcedStop,
      headingDeg: Number.isFinite(norm.headingDeg) ? norm.headingDeg : existing.headingDeg || 0,
      lastPing: norm.timestampUtc
    };

    telemetryMap.set(matchedVehicle.id, updated);

    const logEntry = {
      id: `WH-${Math.floor(9002 + Math.random() * 990)}`,
      time: new Date().toTimeString().slice(0, 8),
      provider: norm.provider,
      regNo: matchedVehicle.regNo,
      statusCode: 200,
      message: `Ingested (${clamped.lat}, ${clamped.lng}) • ${speed} km/h • ${gpsStatus}`
    };
    webhookLogs.unshift(logEntry);
    if (webhookLogs.length > 25) webhookLogs.length = 25;

    return {
      status: 200,
      ok: true,
      data: {
        vehicleId: matchedVehicle.id,
        regNo: matchedVehicle.regNo,
        normalized: updated
      }
    };
  }

  function getWebhookLogs() {
    return webhookLogs.slice();
  }

  global.MTGpsService = {
    AYODHYA_BOUNDS,
    UNIT_COORDS,
    PROVIDER_ADAPTERS,
    REST_API_CONFIG,
    initTelemetry,
    getGpsRecord,
    getLiveVehicles,
    getGpsStats,
    stepLiveTelemetry,
    ingestWebhookPayload,
    getWebhookLogs,
    resetTelemetry
  };
})(window);
