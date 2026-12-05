/* ==========================================================================
   Ayodhya Police MT Branch - Interactive Live GPS Map & Webhook Console
   ========================================================================== */

(function (global) {
  'use strict';

  const gpsService = global.MTGpsService;
  const store = global.MTStore;

  const MAP_WIDTH = 1200;
  const MAP_HEIGHT = 760;

  const gpsUIState = {
    deptFilter: 'all',
    statusFilter: 'all',
    search: '',
    selectedVehicleId: null,
    subTab: 'map', // 'map' | 'api'
    sidebarCollapsed: false,
    liveStream: true,
    zoom: 1.0,
    panX: 0,
    panY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    selectedProvider: 'ais140'
  };

  function escapeHTML(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function latLngToXY(lat, lng) {
    const b = gpsService.AYODHYA_BOUNDS;
    const xPct = (lng - b.minLng) / (b.maxLng - b.minLng);
    const yPct = 1 - (lat - b.minLat) / (b.maxLat - b.minLat);
    return {
      x: Math.round(xPct * MAP_WIDTH * 10) / 10,
      y: Math.round(yPct * MAP_HEIGHT * 10) / 10
    };
  }

  function deptColorClass(dept) {
    if (dept === 'UP 112 (PRV)') return 'marker-up112';
    if (dept === 'Traffic Police') return 'marker-traffic';
    return 'marker-civil';
  }

  function statusBadgeClass(gpsStatus) {
    if (gpsStatus === 'Moving') return 'gps-pill-moving';
    if (gpsStatus === 'Idle') return 'gps-pill-idle';
    return 'gps-pill-stopped';
  }

  function renderMapTerrainSVG() {
    // Key geographic coordinates projected onto the 1200x760 Ayodhya GIS canvas
    const saryu1 = latLngToXY(26.822, 81.92);
    const saryu2 = latLngToXY(26.814, 82.06);
    const saryu3 = latLngToXY(26.812, 82.208);
    const saryu4 = latLngToXY(26.798, 82.39);

    const nh27W = latLngToXY(26.752, 81.92);
    const nh27M1 = latLngToXY(26.762, 82.125);
    const nh27M2 = latLngToXY(26.761, 82.215);
    const nh27E = latLngToXY(26.755, 82.40);

    const nh330N = latLngToXY(26.807, 82.208);
    const nh330M = latLngToXY(26.768, 82.142);
    const nh330S = latLngToXY(26.585, 82.138);

    const milkipurRoad = latLngToXY(26.625, 81.946);

    const landmarks = [
      { label: 'Ram Janmabhoomi', lat: 26.7956, lng: 82.1944, kind: 'hub' },
      { label: 'Naya Ghat (Saryu)', lat: 26.8075, lng: 82.2082, kind: 'sector' },
      { label: 'Police Lines MT HQ', lat: 26.7668, lng: 82.1388, kind: 'hq' },
      { label: 'Ayodhya Cantt', lat: 26.7685, lng: 82.1268, kind: 'sector' },
      { label: 'Traffic Lines', lat: 26.7705, lng: 82.1455, kind: 'sector' },
      { label: 'Darshan Nagar', lat: 26.7595, lng: 82.2285, kind: 'sector' },
      { label: 'Sohawal (NH-27)', lat: 26.7655, lng: 82.0250, kind: 'sector' },
      { label: 'Bikapur', lat: 26.6050, lng: 82.1380, kind: 'sector' },
      { label: 'Milkipur', lat: 26.6320, lng: 81.9460, kind: 'sector' },
      { label: 'Maharajganj', lat: 26.7615, lng: 82.3120, kind: 'sector' }
    ];

    return `
      <svg class="gps-base-svg" viewBox="0 0 ${MAP_WIDTH} ${MAP_HEIGHT}" width="${MAP_WIDTH}" height="${MAP_HEIGHT}">
        <defs>
          <pattern id="gisGrid" width="60" height="60" patternUnits="userSpaceOnUse">
            <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#dbe5f0" stroke-width="1"/>
          </pattern>
        </defs>

        <!-- District Canvas & GIS Grid -->
        <rect width="${MAP_WIDTH}" height="${MAP_HEIGHT}" fill="#eef3f8"/>
        <rect width="${MAP_WIDTH}" height="${MAP_HEIGHT}" fill="url(#gisGrid)"/>

        <!-- Ayodhya Urban & Dham Zones -->
        <ellipse cx="${nh330M.x}" cy="${nh330M.y}" rx="95" ry="62" fill="#e2eaf4" stroke="#cbd5e1" stroke-dasharray="5 4"/>
        <ellipse cx="${nh330N.x - 24}" cy="${nh330N.y + 32}" rx="72" ry="44" fill="#fef3c7" opacity="0.55" stroke="#eab308" stroke-dasharray="4 4"/>

        <!-- Saryu River -->
        <path d="M ${saryu1.x} ${saryu1.y} Q ${saryu2.x} ${saryu2.y} ${saryu3.x} ${saryu3.y} T ${saryu4.x} ${saryu4.y}"
              fill="none" stroke="#93c5fd" stroke-width="26" stroke-linecap="round" opacity="0.8"/>
        <path d="M ${saryu1.x} ${saryu1.y} Q ${saryu2.x} ${saryu2.y} ${saryu3.x} ${saryu3.y} T ${saryu4.x} ${saryu4.y}"
              fill="none" stroke="#60a5fa" stroke-width="3" stroke-dasharray="10 8" opacity="0.7"/>
        <text x="${saryu2.x + 60}" y="${saryu2.y - 18}" fill="#1d4ed8" font-size="13" font-weight="700" opacity="0.75">SARYU RIVER</text>

        <!-- Primary Highways & Arterial Roads -->
        <path d="M ${nh27W.x} ${nh27W.y} Q ${nh27M1.x} ${nh27M1.y} ${nh27M2.x} ${nh27M2.y} T ${nh27E.x} ${nh27E.y}"
              fill="none" stroke="#f59e0b" stroke-width="7" opacity="0.75"/>
        <path d="M ${nh27W.x} ${nh27W.y} Q ${nh27M1.x} ${nh27M1.y} ${nh27M2.x} ${nh27M2.y} T ${nh27E.x} ${nh27E.y}"
              fill="none" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="8 8"/>

        <path d="M ${nh330N.x} ${nh330N.y} L ${nh330M.x} ${nh330M.y} L ${nh330S.x} ${nh330S.y}"
              fill="none" stroke="#94a3b8" stroke-width="5.5" opacity="0.8"/>
        <path d="M ${nh330M.x} ${nh330M.y} L ${milkipurRoad.x} ${milkipurRoad.y}"
              fill="none" stroke="#94a3b8" stroke-width="4.5" opacity="0.75"/>

        <text x="${nh27M1.x - 160}" y="${nh27M1.y - 12}" fill="#92400e" font-size="11" font-weight="800">NH-27 LUCKNOW–AYODHYA–GORAKHPUR</text>
        <text x="${nh330S.x + 14}" y="${nh330S.y - 80}" fill="#475569" font-size="11" font-weight="700">NH-330 CORRIDOR</text>

        <!-- Police Landmarks -->
        ${landmarks
          .map((lm) => {
            const p = latLngToXY(lm.lat, lm.lng);
            const fill = lm.kind === 'hq' ? '#0b1f3a' : lm.kind === 'hub' ? '#b91c1c' : '#475569';
            return `
            <g transform="translate(${p.x}, ${p.y})">
              <circle r="${lm.kind === 'hq' ? 7 : 5}" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
              <rect x="9" y="-10" width="${lm.label.length * 6.8 + 10}" height="18" rx="4" fill="rgba(255,255,255,0.88)" stroke="#cbd5e1"/>
              <text x="14" y="3" fill="#0f172a" font-size="11" font-weight="700">${escapeHTML(lm.label)}</text>
            </g>
          `;
          })
          .join('')}
      </svg>
    `;
  }

  function getSamplePayloadForProvider(providerId, sampleVehicle) {
    const reg = sampleVehicle ? sampleVehicle.regNo : 'UP-42-G-0109';
    const g = sampleVehicle ? gpsService.getGpsRecord(sampleVehicle.id) : null;
    const lat = g ? Number((g.lat + 0.0042).toFixed(5)) : 26.7945;
    const lng = g ? Number((g.lng + 0.0051).toFixed(5)) : 82.1992;
    const imei = g ? g.imei : '86429004100073';

    if (providerId === 'teltonika') {
      return {
        imei,
        regNo: reg,
        latlng: { lat, lng },
        sp: 48,
        ang: 115,
        io: { din1: 1 },
        ts: Date.now()
      };
    }
    if (providerId === 'traccar') {
      return {
        device: { name: reg, uniqueId: imei },
        position: {
          latitude: lat,
          longitude: lng,
          speedKmh: 52,
          course: 85,
          attributes: { ignition: true },
          fixTime: new Date().toISOString()
        }
      };
    }
    if (providerId === 'fleetx') {
      return {
        vehicleNumber: reg,
        gpsDeviceId: imei,
        location: { lat, lng },
        currentSpeed: 41,
        ignitionOn: true,
        bearing: 210,
        eventTime: new Date().toISOString()
      };
    }
    return {
      imei,
      veh_reg: reg,
      lat,
      lng,
      speed: 46,
      ignition: true,
      heading: 72,
      timestamp: new Date().toISOString()
    };
  }

  function renderPopupCard(item) {
    if (!item) return '';
    const { vehicle: v, gps: g } = item;
    const pos = latLngToXY(g.lat, g.lng);
    const leftPct = Math.min(82, Math.max(18, (pos.x / MAP_WIDTH) * 100));
    const topPct = Math.min(78, Math.max(24, (pos.y / MAP_HEIGHT) * 100));

    return `
      <div class="gps-popup-card" style="left:${leftPct}%;top:${topPct}%;">
        <div class="gps-popup-head">
          <div>
            <span class="reg-plate" style="font-size:0.78rem;">${escapeHTML(v.regNo)}</span>
            <span style="font-size:0.72rem;color:#cbd5e1;margin-left:5px;">${escapeHTML(v.callSign)}</span>
          </div>
          <button type="button" id="gps-popup-close" class="gps-popup-close" aria-label="Close popup">&times;</button>
        </div>
        <div class="gps-popup-body">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px;">
            <strong style="font-size:0.86rem;color:#0b1f3a;">${escapeHTML(v.fullName)}</strong>
            <span class="gps-status-pill ${statusBadgeClass(g.gpsStatus)}">${escapeHTML(g.gpsStatus)}</span>
          </div>
          <div class="gps-popup-grid">
            <div><span>Department</span><strong>${escapeHTML(v.department)}</strong></div>
            <div><span>Current Speed</span><strong>${g.speedKmh} km/h</strong></div>
            <div><span>Driver Name</span><strong>${escapeHTML(v.driverName)}</strong></div>
            <div><span>Driver Mobile</span><strong>${escapeHTML(v.driverMobile || 'N/A')}</strong></div>
            <div style="grid-column:span 2;"><span>Live Location Coordinates</span><strong style="font-family:var(--font-mono);font-size:0.77rem;">${g.lat.toFixed(5)}° N, ${g.lng.toFixed(5)}° E</strong></div>
            <div style="grid-column:span 2;"><span>Unit / Nearest Sector</span><strong>${escapeHTML(v.unit)} (${escapeHTML(g.landmark)})</strong></div>
          </div>
          <div style="margin-top:9px;display:flex;gap:6px;">
            <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-xs" style="flex:1;">Digital Profile</a>
            <button type="button" class="btn btn-outline btn-xs" style="flex:1;" data-gps-ping-sim="${escapeHTML(v.id)}">Simulate Ping</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderApiIntegrationView(vehicles) {
    const cfg = gpsService.REST_API_CONFIG;
    const providers = Object.values(gpsService.PROVIDER_ADAPTERS);
    const activeAdapter = gpsService.PROVIDER_ADAPTERS[gpsUIState.selectedProvider] || gpsService.PROVIDER_ADAPTERS.ais140;
    const sampleVeh = vehicles.find((v) => v.id === gpsUIState.selectedVehicleId) || vehicles[0];
    const samplePayload = JSON.stringify(getSamplePayloadForProvider(activeAdapter.id, sampleVeh), null, 2);
    const logs = gpsService.getWebhookLogs();

    return `
      <div class="gps-api-grid">
        <div class="gps-api-panel">
          <h3>REST API &amp; Third-Party Hardware Webhook Contract</h3>
          <p style="font-size:0.83rem;color:#475569;margin:0 0 12px;">
            Standardized HTTP/JSON ingestion layer ready to connect with AIS-140, Teltonika, Traccar, or Fleetx GPS hardware servers.
          </p>

          <div class="api-meta-box">
            <div><span>Base URL:</span> <code>${escapeHTML(cfg.baseUrl)}</code></div>
            <div><span>Webhook Ingest Endpoint:</span> <code>${escapeHTML(cfg.webhookUrl)}</code></div>
            <div><span>Auth Headers:</span> <code>${escapeHTML(cfg.apiKeyHeader)}: ${escapeHTML(cfg.sampleApiKey)}</code> • <code>${escapeHTML(cfg.signatureHeader)}</code></div>
          </div>

          <h4 style="margin:14px 0 8px;font-size:0.82rem;text-transform:uppercase;color:#0b1f3a;">Available Endpoints</h4>
          <div class="timeline-list" style="margin-bottom:14px;">
            ${cfg.endpoints
              .map(
                (ep) => `
              <div class="timeline-item">
                <div><span class="api-method-tag ${ep.method === 'POST' ? 'method-post' : 'method-get'}">${ep.method}</span> <code style="font-size:0.79rem;font-weight:700;">${escapeHTML(ep.path)}</code></div>
                <div style="font-size:0.78rem;color:#475569;margin-top:4px;">${escapeHTML(ep.summary)}</div>
              </div>
            `
              )
              .join('')}
          </div>

          <h4 style="margin:14px 0 8px;font-size:0.82rem;text-transform:uppercase;color:#0b1f3a;">Supported Hardware Provider Adapters</h4>
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;">
            ${providers
              .map(
                (p) => `
              <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;background:#f8fafc;font-size:0.78rem;">
                <strong style="color:#0b1f3a;">${escapeHTML(p.name)}</strong>
                <div style="color:#64748b;font-size:0.72rem;margin-top:2px;">Auth: <code>${escapeHTML(p.authHeader)}</code></div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="gps-api-panel">
          <h3>Live Webhook Payload Tester &amp; Ingestion Stream</h3>
          <form id="gps-webhook-test-form">
            <div class="form-grid-2">
              <div class="form-group">
                <label for="wh-provider">Hardware Provider Format</label>
                <select id="wh-provider">
                  ${providers
                    .map((p) => `<option value="${p.id}" ${p.id === activeAdapter.id ? 'selected' : ''}>${escapeHTML(p.name)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-group">
                <label for="wh-apikey">X-API-Key Header</label>
                <input type="text" id="wh-apikey" value="${escapeHTML(cfg.sampleApiKey)}" required />
              </div>
            </div>
            <div class="form-group">
              <label for="wh-payload">Webhook JSON Payload (Edit lat/lng/speed/regNo to test live map update)</label>
              <textarea id="wh-payload" rows="8" style="font-family:var(--font-mono);font-size:0.78rem;">${escapeHTML(samplePayload)}</textarea>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <button type="button" id="wh-switch-to-map-btn" class="btn btn-outline btn-sm">View Updated Marker on Map</button>
              <button type="submit" class="btn btn-gold btn-sm">POST /webhook/ingest (Simulate)</button>
            </div>
          </form>

          <h4 style="margin:16px 0 8px;font-size:0.82rem;text-transform:uppercase;color:#0b1f3a;">Recent Webhook Ingestion Stream (${logs.length})</h4>
          <div class="timeline-list" style="max-height:200px;overflow-y:auto;">
            ${logs
              .map(
                (l) => `
              <div class="timeline-item" style="padding:7px 10px;">
                <div style="display:flex;justify-content:space-between;font-size:0.75rem;font-weight:700;">
                  <span>HTTP ${l.statusCode} • ${escapeHTML(l.provider)} • ${escapeHTML(l.regNo)}</span>
                  <span style="font-family:var(--font-mono);color:#64748b;">${escapeHTML(l.time)}</span>
                </div>
                <div style="font-size:0.75rem;color:#334155;margin-top:2px;">${escapeHTML(l.message)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderGpsPage() {
    const container = document.getElementById('page-content');
    if (!container) return;

    const vehicles = store.state.vehicles;
    gpsService.initTelemetry(vehicles);
    const stats = gpsService.getGpsStats(vehicles);
    const liveList = gpsService.getLiveVehicles(vehicles, {
      department: gpsUIState.deptFilter,
      gpsStatus: gpsUIState.statusFilter,
      search: gpsUIState.search
    });

    const selectedItem =
      liveList.find((x) => x.vehicle.id === gpsUIState.selectedVehicleId) ||
      (gpsUIState.selectedVehicleId ? liveList.find((x) => x.vehicle.id === gpsUIState.selectedVehicleId) : null);

    container.innerHTML = `
      <div class="gps-page-header">
        <div>
          <p class="eyebrow-gold" style="color:#a67c14;margin-bottom:2px;">REAL-TIME TELEMETRY • AYODHYA DISTRICT COMMAND</p>
          <h1 style="margin:0;font-size:1.35rem;color:#0b1f3a;">Live GPS Fleet Tracking &amp; Webhook Gateway</h1>
        </div>
        <div class="gps-header-controls">
          <button type="button" id="gps-collapse-sidebar-btn" class="btn btn-outline btn-sm">
            ${gpsUIState.sidebarCollapsed ? 'Show Vehicle List' : 'Hide Vehicle List'}
          </button>
          <div class="view-toggle-group">
            <button type="button" class="view-toggle-btn ${gpsUIState.subTab === 'map' ? 'active' : ''}" data-gps-subtab="map">Interactive Map</button>
            <button type="button" class="view-toggle-btn ${gpsUIState.subTab === 'api' ? 'active' : ''}" data-gps-subtab="api">REST API &amp; Webhooks</button>
          </div>
          <button type="button" id="gps-stream-toggle" class="btn btn-sm ${gpsUIState.liveStream ? 'btn-primary' : 'btn-outline'}">
            <span class="live-dot ${gpsUIState.liveStream ? 'pulsing' : ''}"></span>
            ${gpsUIState.liveStream ? 'Live Stream: ON (3s)' : 'Live Stream: Paused'}
          </button>
        </div>
      </div>

      <!-- Telemetry KPI Summary -->
      <div class="expense-kpi-grid" style="margin-bottom:14px;">
        <div class="expense-kpi-card">
          <span>Tracked GPS Terminals</span>
          <strong>${stats.total} Vehicles</strong>
        </div>
        <div class="expense-kpi-card" style="background:#f0fdf4;border-color:#bbf7d0;">
          <span>Moving on Patrol</span>
          <strong style="color:#15803d;">${stats.moving} Moving</strong>
        </div>
        <div class="expense-kpi-card" style="background:#fffbeb;border-color:#fde68a;">
          <span>Idle (Ignition ON)</span>
          <strong style="color:#b45309;">${stats.idle} Idle</strong>
        </div>
        <div class="expense-kpi-card">
          <span>Stopped / Yard / Maint.</span>
          <strong style="color:#475569;">${stats.stopped} Stopped</strong>
        </div>
      </div>

      ${
        gpsUIState.subTab === 'api'
          ? renderApiIntegrationView(vehicles)
          : `
        <div class="gps-workspace-grid ${gpsUIState.sidebarCollapsed ? 'sidebar-collapsed' : ''}">
          <!-- Left Telemetry Sidebar -->
          <aside class="gps-sidebar">
            <div class="gps-sidebar-filters">
              <input type="search" id="gps-search-input" class="search-main-input" style="border:1px solid #cbd5e1;border-radius:6px;height:36px;width:100%;margin-bottom:8px;" placeholder="Filter Reg. No, Driver, Thana..." value="${escapeHTML(gpsUIState.search)}" />
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <select id="gps-dept-filter" class="mt-select mt-select-sm" style="width:100%;">
                  <option value="all" ${gpsUIState.deptFilter === 'all' ? 'selected' : ''}>All Depts (${stats.total})</option>
                  <option value="Civil Police" ${gpsUIState.deptFilter === 'Civil Police' ? 'selected' : ''}>Civil Police (${stats.byDept['Civil Police']})</option>
                  <option value="Traffic Police" ${gpsUIState.deptFilter === 'Traffic Police' ? 'selected' : ''}>Traffic (${stats.byDept['Traffic Police']})</option>
                  <option value="UP 112 (PRV)" ${gpsUIState.deptFilter === 'UP 112 (PRV)' ? 'selected' : ''}>UP 112 (${stats.byDept['UP 112 (PRV)']})</option>
                </select>
                <select id="gps-status-filter" class="mt-select mt-select-sm" style="width:100%;">
                  <option value="all" ${gpsUIState.statusFilter === 'all' ? 'selected' : ''}>All Motion</option>
                  <option value="Moving" ${gpsUIState.statusFilter === 'Moving' ? 'selected' : ''}>Moving (${stats.moving})</option>
                  <option value="Idle" ${gpsUIState.statusFilter === 'Idle' ? 'selected' : ''}>Idle (${stats.idle})</option>
                  <option value="Stopped" ${gpsUIState.statusFilter === 'Stopped' ? 'selected' : ''}>Stopped (${stats.stopped})</option>
                </select>
              </div>
              <div style="font-size:0.75rem;color:#64748b;margin-top:6px;font-weight:600;">
                Showing ${liveList.length} live markers (Click a unit to locate)
              </div>
            </div>

            <div class="gps-unit-list">
              ${liveList
                .slice(0, 60)
                .map(({ vehicle: v, gps: g }) => {
                  const isSel = gpsUIState.selectedVehicleId === v.id;
                  return `
                  <button type="button" class="gps-unit-row ${isSel ? 'active' : ''}" data-gps-select="${escapeHTML(v.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <strong style="font-family:var(--font-mono);font-size:0.8rem;">${escapeHTML(v.regNo)}</strong>
                      <span class="gps-status-pill ${statusBadgeClass(g.gpsStatus)}">${escapeHTML(g.gpsStatus)} • ${g.speedKmh} km/h</span>
                    </div>
                    <div style="font-size:0.74rem;color:#334155;margin-top:2px;">${escapeHTML(v.department)} • ${escapeHTML(v.driverName)}</div>
                    <div style="font-size:0.71rem;color:#64748b;">${escapeHTML(v.unit)} • ${g.lat.toFixed(4)}, ${g.lng.toFixed(4)}</div>
                  </button>
                `;
                })
                .join('')}
              ${liveList.length > 60 ? `<div style="padding:8px;text-align:center;font-size:0.74rem;color:#64748b;">Use search/filters above to narrow ${liveList.length} vehicles</div>` : ''}
            </div>
          </aside>

          <!-- Interactive Ayodhya District Map Viewport -->
          <div class="gps-map-stage-wrap">
            <div class="gps-map-legend">
              <span><i class="legend-dot dot-civil"></i> Civil Police</span>
              <span><i class="legend-dot dot-traffic"></i> Traffic Police</span>
              <span><i class="legend-dot dot-up112"></i> UP 112 (PRV)</span>
              <span style="color:#64748b;margin-left:auto;">Drag to pan • Scroll or +/- to zoom</span>
            </div>

            <div class="gps-map-viewport" id="gps-map-viewport">
              <div class="gps-map-canvas" id="gps-map-canvas" style="transform:translate(${gpsUIState.panX}px, ${gpsUIState.panY}px) scale(${gpsUIState.zoom});">
                ${renderMapTerrainSVG()}
                <div class="gps-markers-layer">
                  ${liveList
                    .map(({ vehicle: v, gps: g }) => {
                      const pos = latLngToXY(g.lat, g.lng);
                      const leftPct = (pos.x / MAP_WIDTH) * 100;
                      const topPct = (pos.y / MAP_HEIGHT) * 100;
                      const isSel = gpsUIState.selectedVehicleId === v.id;
                      return `
                      <button
                        type="button"
                        class="gps-marker ${deptColorClass(v.department)} ${g.gpsStatus === 'Moving' ? 'is-moving' : g.gpsStatus === 'Idle' ? 'is-idle' : 'is-stopped'} ${isSel ? 'selected' : ''}"
                        style="left:${leftPct}%;top:${topPct}%;"
                        data-gps-select="${escapeHTML(v.id)}"
                        title="${escapeHTML(v.regNo)} (${escapeHTML(v.department)}) — ${g.speedKmh} km/h (${g.gpsStatus})"
                        aria-label="${escapeHTML(v.regNo)} ${escapeHTML(v.department)}"
                      >
                        <span class="marker-core"></span>
                      </button>
                    `;
                    })
                    .join('')}
                </div>
              </div>

              ${renderPopupCard(selectedItem)}

              <!-- Map Zoom Controls -->
              <div class="gps-zoom-controls">
                <button type="button" id="gps-zoom-in" title="Zoom In">+</button>
                <button type="button" id="gps-zoom-reset" title="Reset Map View">1:1</button>
                <button type="button" id="gps-zoom-out" title="Zoom Out">&minus;</button>
              </div>
            </div>
          </div>
        </div>
      `
      }
    `;
  }

  global.MTGpsMap = {
    gpsUIState,
    renderGpsPage,
    getSamplePayloadForProvider
  };
})(window);
