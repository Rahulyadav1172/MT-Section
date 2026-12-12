/* ==========================================================================
   Ayodhya Police MT Branch - Interactive Live GPS Map & Webhook Console
   ========================================================================== */

(function (global) {
  'use strict';

  const gpsService = global.MTGpsService;
  const store = global.MTStore;
  const i18n = global.MTI18n;
  const L = (en, hi) => (i18n ? i18n.L(en, hi) : en);
  const tDept = (v) => (i18n ? i18n.tDept(v) : v);
  const tGpsStatus = (v) => (i18n ? i18n.tGpsStatus(v) : v);

  const MAP_WIDTH = 1200;
  const MAP_HEIGHT = 760;

  const gpsUIState = {
    deptFilter: 'all',
    statusFilter: 'all',
    search: '',
    selectedVehicleId: null,
    sidebarCollapsed: false,
    liveStream: true,
    zoom: 1.0,
    panX: 0,
    panY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0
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
    const saryu1 = latLngToXY(26.822, 81.72);
    const saryu2 = latLngToXY(26.814, 81.98);
    const saryu3 = latLngToXY(26.812, 82.208);
    const saryu4 = latLngToXY(26.798, 82.39);

    const nh27W = latLngToXY(26.748, 81.71);
    const nh27M1 = latLngToXY(26.762, 82.06);
    const nh27M2 = latLngToXY(26.761, 82.215);
    const nh27E = latLngToXY(26.755, 82.40);

    const nh330N = latLngToXY(26.807, 82.208);
    const nh330M = latLngToXY(26.768, 82.142);
    const nh330S = latLngToXY(26.555, 82.138);

    const milkipurRoad = latLngToXY(26.554, 81.845);

    const landmarks = [
      { label: 'Ram Janmabhoomi', lat: 26.7956, lng: 82.1944, kind: 'hub' },
      { label: 'Naya Ghat (Saryu)', lat: 26.8075, lng: 82.2082, kind: 'sector' },
      { label: 'Police Lines MT HQ', lat: 26.7668, lng: 82.1388, kind: 'hq' },
      { label: 'Ayodhya Cantt', lat: 26.7685, lng: 82.1268, kind: 'sector' },
      { label: 'Darshan Nagar', lat: 26.7595, lng: 82.2285, kind: 'sector' },
      { label: 'Sohawal (NH-27)', lat: 26.7655, lng: 82.0250, kind: 'sector' },
      { label: 'Rudauli Sector', lat: 26.7485, lng: 81.7510, kind: 'sector' },
      { label: 'Bikapur', lat: 26.6050, lng: 82.1380, kind: 'sector' },
      { label: 'Milkipur', lat: 26.6320, lng: 81.9460, kind: 'sector' },
      { label: 'Kumarganj', lat: 26.5540, lng: 81.8450, kind: 'sector' },
      { label: 'Maharajganj', lat: 26.7615, lng: 82.3120, kind: 'sector' }
    ];

    return `
      <svg class="gps-base-svg" viewBox="0 0 ${MAP_WIDTH} ${MAP_HEIGHT}" preserveAspectRatio="none" width="${MAP_WIDTH}" height="${MAP_HEIGHT}">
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

  function computeVisualPositions(liveList) {
    const out = new Map();
    const cellBuckets = new Map();
    liveList.forEach((item) => {
      const base = latLngToXY(item.gps.lat, item.gps.lng);
      const cellKey = `${Math.round(base.x / 14)}_${Math.round(base.y / 14)}`;
      if (!cellBuckets.has(cellKey)) cellBuckets.set(cellKey, []);
      cellBuckets.get(cellKey).push({ item, base });
    });
    cellBuckets.forEach((bucket) => {
      if (bucket.length === 1) {
        const { item, base } = bucket[0];
        out.set(item.vehicle.id, base);
      } else {
        bucket.forEach(({ item, base }, k) => {
          if (k === 0) {
            out.set(item.vehicle.id, base);
          } else {
            const angle = (k * 137.5 * Math.PI) / 180;
            const dist = Math.min(28, 9 + Math.sqrt(k) * 6);
            out.set(item.vehicle.id, {
              x: Math.max(14, Math.min(MAP_WIDTH - 14, base.x + Math.cos(angle) * dist)),
              y: Math.max(14, Math.min(MAP_HEIGHT - 14, base.y + Math.sin(angle) * dist))
            });
          }
        });
      }
    });
    return out;
  }

  function renderPopupCard(item, posMap) {
    if (!item) return '';
    const { vehicle: v, gps: g } = item;
    const pos = (posMap && posMap.get(v.id)) || latLngToXY(g.lat, g.lng);
    const pxPct = Number(((pos.x / MAP_WIDTH) * 100).toFixed(3));
    const pyPct = Number(((pos.y / MAP_HEIGHT) * 100).toFixed(3));
    const zoom = Math.max(0.5, gpsUIState.zoom || 1);
    const panX = gpsUIState.panX || 0;
    const panY = gpsUIState.panY || 0;
    const vpLeftPct = Number((50 + (pxPct - 50) * zoom).toFixed(3));
    const vpTopPct = Number((50 + (pyPct - 50) * zoom).toFixed(3));
    const vpEl = document.getElementById('gps-map-viewport');
    const vpHeight = (vpEl && vpEl.clientHeight) || 420;
    const effTopPct = vpTopPct + (panY / Math.max(200, vpHeight)) * 100;
    const flipBelow = effTopPct < 38;
    const tx = flipBelow ? 'translate(-50%, 14px)' : 'translate(-50%, -108%)';

    return `
      <div class="gps-popup-card" data-px-pct="${pxPct}" data-py-pct="${pyPct}" style="left:calc(${vpLeftPct}% + ${panX}px);top:calc(${vpTopPct}% + ${panY}px);transform:${tx};">
        <div class="gps-popup-head">
          <div>
            <span class="reg-plate" style="font-size:0.78rem;">${escapeHTML(v.regNo)}</span>
            <span style="font-size:0.72rem;color:#cbd5e1;margin-left:5px;">${escapeHTML(v.callSign)}</span>
          </div>
          <button type="button" id="gps-popup-close" class="gps-popup-close" aria-label="${escapeHTML(L('Close popup', 'पॉपअप बंद करें'))}">&times;</button>
        </div>
          <div class="gps-popup-body">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px;">
            <strong style="font-size:0.86rem;color:#0b1f3a;">${escapeHTML(v.fullName)}</strong>
            <span class="gps-status-pill ${statusBadgeClass(g.gpsStatus)}">${escapeHTML(tGpsStatus(g.gpsStatus))}</span>
          </div>
          <div class="gps-popup-grid">
            <div><span>${escapeHTML(L('Department', 'विभाग'))}</span><strong>${escapeHTML(tDept(v.department))}</strong></div>
            <div><span>${escapeHTML(L('Current Speed', 'वर्तमान गति'))}</span><strong>${g.speedKmh} ${escapeHTML(L('km/h', 'किमी/घं.'))}</strong></div>
            <div><span>${escapeHTML(L('Driver Name', 'चालक नाम'))}</span><strong>${escapeHTML(v.driverName)}</strong></div>
            <div><span>${escapeHTML(L('Driver Mobile', 'चालक मोबाइल'))}</span><strong>${escapeHTML(v.driverMobile || L('N/A', 'उपलब्ध नहीं'))}</strong></div>
            <div style="grid-column:span 2;"><span>${escapeHTML(L('Live Location Coordinates', 'लाइव लोकेशन निर्देशांक'))}</span><strong style="font-family:var(--font-mono);font-size:0.77rem;">${g.lat.toFixed(5)}° N, ${g.lng.toFixed(5)}° E</strong></div>
            <div style="grid-column:span 2;"><span>${escapeHTML(L('Unit / Nearest Sector', 'तैनाती / निकटतम क्षेत्र'))}</span><strong>${escapeHTML(v.unit)} (${escapeHTML(g.landmark)})</strong></div>
          </div>
          <div style="margin-top:9px;display:flex;gap:6px;">
            <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-xs" style="flex:1;">${escapeHTML(L('Open Vehicle Profile', 'वाहन प्रोफ़ाइल खोलें'))}</a>
          </div>
        </div>
      </div>
    `;
  }

  function renderUnitListHTML(liveList) {
    if (liveList.length === 0) {
      return `<div style="padding:18px;text-align:center;color:#64748b;font-size:0.82rem;">${escapeHTML(L('No matching GPS units.', 'कोई मेल खाती GPS यूनिट नहीं मिली।'))}</div>`;
    }
    return liveList
      .map(({ vehicle: v, gps: g }) => {
        const isSel = gpsUIState.selectedVehicleId === v.id;
        return `
          <button type="button" class="gps-unit-row ${isSel ? 'active' : ''}" data-gps-select="${escapeHTML(v.id)}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-family:var(--font-mono);font-size:0.8rem;">${escapeHTML(v.regNo)}</strong>
              <span class="gps-status-pill ${statusBadgeClass(g.gpsStatus)}">${escapeHTML(tGpsStatus(g.gpsStatus))} • ${g.speedKmh} ${escapeHTML(L('km/h', 'किमी/घं.'))}</span>
            </div>
            <div style="font-size:0.74rem;color:#334155;margin-top:2px;">${escapeHTML(tDept(v.department))} • ${escapeHTML(v.driverName)}</div>
            <div style="font-size:0.71rem;color:#64748b;">${escapeHTML(v.unit)} • ${g.lat.toFixed(4)}, ${g.lng.toFixed(4)}</div>
          </button>
        `;
      })
      .join('');
  }

  function renderMarkersHTML(liveList, posMap) {
    return liveList
      .map(({ vehicle: v, gps: g }) => {
        const pos = posMap.get(v.id) || latLngToXY(g.lat, g.lng);
        const leftPct = (pos.x / MAP_WIDTH) * 100;
        const topPct = (pos.y / MAP_HEIGHT) * 100;
        const isSel = gpsUIState.selectedVehicleId === v.id;
        return `
          <button
            type="button"
            class="gps-marker ${deptColorClass(v.department)} ${g.gpsStatus === 'Moving' ? 'is-moving' : g.gpsStatus === 'Idle' ? 'is-idle' : 'is-stopped'} ${isSel ? 'selected' : ''}"
            style="left:${leftPct}%;top:${topPct}%;"
            data-gps-select="${escapeHTML(v.id)}"
            title="${escapeHTML(v.regNo)} (${escapeHTML(tDept(v.department))}) — ${g.speedKmh} ${escapeHTML(L('km/h', 'किमी/घं.'))} (${escapeHTML(tGpsStatus(g.gpsStatus))})"
            aria-label="${escapeHTML(v.regNo)} ${escapeHTML(tDept(v.department))}"
          >
            <span class="marker-core"></span>
          </button>
        `;
      })
      .join('');
  }

  function resetUIState() {
    gpsUIState.deptFilter = 'all';
    gpsUIState.statusFilter = 'all';
    gpsUIState.search = '';
    gpsUIState.selectedVehicleId = null;
    gpsUIState.sidebarCollapsed = false;
    gpsUIState.liveStream = true;
    gpsUIState.zoom = 1.0;
    gpsUIState.panX = 0;
    gpsUIState.panY = 0;
    gpsUIState.isDragging = false;
  }

  function renderGpsPage() {
    const container = document.getElementById('page-content');
    if (!container) return;

    const vehicles = store.state.vehicles;
    if (store.state.syncStatus && store.state.syncStatus.syncing && vehicles.length === 0 && !document.getElementById('gps-markers-layer')) {
      container.innerHTML = `
        <div class="page-card" style="padding:28px 24px;" aria-busy="true">
          <div style="font-size:1rem;font-weight:800;color:#0b1f3a;margin-bottom:4px;">${escapeHTML(L('Loading Live GPS Tracking...', 'लाइव GPS ट्रैकिंग लोड हो रही है...'))}</div>
          <p style="margin:0 0 18px;font-size:0.84rem;color:#475569;">${escapeHTML(L('Syncing district fleet coordinates and GPS unit list.', 'जिला फ्लीट के निर्देशांक और GPS यूनिट सूची सिंक हो रही है।'))}</p>
          <div class="skeleton-grid">
            <div class="skeleton-card"><div class="skeleton-line w-40"></div><div class="skeleton-line w-80"></div></div>
            <div class="skeleton-card"><div class="skeleton-line w-40"></div><div class="skeleton-line w-80"></div></div>
          </div>
        </div>
      `;
      return;
    }
    const curLang = i18n ? i18n.getLang() : 'en';
    gpsService.initTelemetry(vehicles);
    const stats = gpsService.getGpsStats(vehicles);
    const liveList = gpsService.getLiveVehicles(vehicles, {
      department: gpsUIState.deptFilter,
      gpsStatus: gpsUIState.statusFilter,
      search: gpsUIState.search
    });
    const posMap = computeVisualPositions(liveList);
    const selectedItem = gpsUIState.selectedVehicleId
      ? liveList.find((x) => x.vehicle.id === gpsUIState.selectedVehicleId) || null
      : null;

    // Incremental update when GPS shell is already mounted in same language (preserves dropdowns, focus, scroll)
    const existingMarkersLayer = document.getElementById('gps-markers-layer');
    const existingListEl = document.getElementById('gps-unit-list');
    const existingPopupSlot = document.getElementById('gps-popup-slot');
    const existingCanvas = document.getElementById('gps-map-canvas');
    const existingWsGrid = document.getElementById('gps-workspace-grid');
    if (existingMarkersLayer && existingListEl && existingPopupSlot && existingCanvas && existingWsGrid && existingWsGrid.dataset.gpsLang === curLang) {
      const kpiTotal = document.getElementById('gps-kpi-total');
      const kpiMoving = document.getElementById('gps-kpi-moving');
      const kpiIdle = document.getElementById('gps-kpi-idle');
      const kpiStopped = document.getElementById('gps-kpi-stopped');
      if (kpiTotal) kpiTotal.textContent = `${stats.total} ${L('Vehicles', 'वाहन')}`;
      if (kpiMoving) kpiMoving.textContent = `${stats.moving} ${tGpsStatus('Moving')}`;
      if (kpiIdle) kpiIdle.textContent = `${stats.idle} ${tGpsStatus('Idle')}`;
      if (kpiStopped) kpiStopped.textContent = `${stats.stopped} ${tGpsStatus('Stopped')}`;

      const deptSel = document.getElementById('gps-dept-filter');
      if (deptSel && document.activeElement !== deptSel) {
        const opts = deptSel.options;
        if (opts[0]) opts[0].textContent = `${L('All Depts', 'सभी विभाग')} (${stats.total})`;
        if (opts[1]) opts[1].textContent = `${tDept('Civil Police')} (${stats.byDept['Civil Police']})`;
        if (opts[2]) opts[2].textContent = `${L('Traffic', 'ट्रैफिक')} (${stats.byDept['Traffic Police']})`;
        if (opts[3]) opts[3].textContent = `${L('UP 112', 'यूपी 112')} (${stats.byDept['UP 112 (PRV)']})`;
        deptSel.value = gpsUIState.deptFilter;
      }
      const statSel = document.getElementById('gps-status-filter');
      if (statSel && document.activeElement !== statSel) {
        const opts = statSel.options;
        if (opts[0]) opts[0].textContent = L('All Motion', 'सभी स्थिति');
        if (opts[1]) opts[1].textContent = `${tGpsStatus('Moving')} (${stats.moving})`;
        if (opts[2]) opts[2].textContent = `${tGpsStatus('Idle')} (${stats.idle})`;
        if (opts[3]) opts[3].textContent = `${tGpsStatus('Stopped')} (${stats.stopped})`;
        statSel.value = gpsUIState.statusFilter;
      }

      const wsGrid = document.getElementById('gps-workspace-grid');
      if (wsGrid) wsGrid.classList.toggle('sidebar-collapsed', Boolean(gpsUIState.sidebarCollapsed));
      const colBtn = document.getElementById('gps-collapse-sidebar-btn');
      if (colBtn) colBtn.textContent = gpsUIState.sidebarCollapsed ? L('Show Vehicle List', 'वाहन सूची दिखाएं') : L('Hide Vehicle List', 'वाहन सूची छुपाएं');
      const stBtn = document.getElementById('gps-stream-toggle');
      if (stBtn) {
        stBtn.className = `btn btn-sm ${gpsUIState.liveStream ? 'btn-primary' : 'btn-outline'}`;
        stBtn.innerHTML = `<span class="live-dot ${gpsUIState.liveStream ? 'pulsing' : ''}"></span> ${escapeHTML(gpsUIState.liveStream ? L('Live Stream: ON (3s)', 'लाइव स्ट्रीम: चालू (3 सेकंड)') : L('Live Stream: Paused', 'लाइव स्ट्रीम: रुकी हुई'))}`;
      }

      const activeEl = document.activeElement;
      const focusedSelectId = activeEl && activeEl.dataset ? activeEl.dataset.gpsSelect : null;
      const focusedInUnitList = focusedSelectId && activeEl.closest('#gps-unit-list');
      const focusedInMarkers = focusedSelectId && activeEl.closest('#gps-markers-layer');
      const focusedPopupClose = activeEl && activeEl.id === 'gps-popup-close';
      const focusedPopupLink = activeEl && activeEl.tagName === 'A' && activeEl.closest && activeEl.closest('#gps-popup-slot');

      const prevScrollTop = existingListEl.scrollTop;
      existingListEl.innerHTML = renderUnitListHTML(liveList);
      existingListEl.scrollTop = prevScrollTop;

      existingCanvas.style.transform = `translate(${gpsUIState.panX}px, ${gpsUIState.panY}px) scale(${gpsUIState.zoom})`;
      existingMarkersLayer.innerHTML = renderMarkersHTML(liveList, posMap);
      existingPopupSlot.innerHTML = renderPopupCard(selectedItem, posMap);

      if (focusedPopupClose) {
        const closeBtn = document.getElementById('gps-popup-close');
        if (closeBtn) closeBtn.focus();
      } else if (focusedPopupLink) {
        const profileLink = existingPopupSlot.querySelector('a[href]');
        if (profileLink) profileLink.focus();
      } else if (focusedSelectId && (focusedInUnitList || focusedInMarkers)) {
        const scopeEl = focusedInUnitList ? existingListEl : existingMarkersLayer;
        const safeId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(focusedSelectId) : focusedSelectId.replace(/"/g, '\\"');
        const targetBtn = scopeEl.querySelector(`[data-gps-select="${safeId}"]`);
        if (targetBtn) targetBtn.focus();
      }
      return;
    }

    container.innerHTML = `
      <div class="gps-page-header" style="justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <span class="gps-sim-pill" title="${escapeHTML(L('Telemetry auto-steps locally until live AIS-140 / webhook hardware is linked', 'लाइव AIS-140 / वेबहुक हार्डवेयर जुड़ने तक टेलीमेट्री स्थानीय रूप से अपडेट होती है'))}">${escapeHTML(L('Telemetry Mode: Demo / Simulated Feed', 'टेलीमेट्री मोड: डेमो / सिमुलेटेड फ़ीड'))}</span>
        <div class="gps-header-controls">
          <button type="button" id="gps-collapse-sidebar-btn" class="btn btn-outline btn-sm">
            ${escapeHTML(gpsUIState.sidebarCollapsed ? L('Show Vehicle List', 'वाहन सूची दिखाएं') : L('Hide Vehicle List', 'वाहन सूची छुपाएं'))}
          </button>
          <button type="button" id="gps-stream-toggle" class="btn btn-sm ${gpsUIState.liveStream ? 'btn-primary' : 'btn-outline'}">
            <span class="live-dot ${gpsUIState.liveStream ? 'pulsing' : ''}"></span>
            ${escapeHTML(gpsUIState.liveStream ? L('Live Stream: ON (3s)', 'लाइव स्ट्रीम: चालू (3 सेकंड)') : L('Live Stream: Paused', 'लाइव स्ट्रीम: रुकी हुई'))}
          </button>
        </div>
      </div>

      <!-- Telemetry KPI Summary -->
      <div class="expense-kpi-grid" style="margin-bottom:14px;">
        <div class="expense-kpi-card">
          <span>${escapeHTML(L('Tracked GPS Terminals', 'ट्रैक किए गए GPS टर्मिनल'))}</span>
          <strong id="gps-kpi-total">${stats.total} ${escapeHTML(L('Vehicles', 'वाहन'))}</strong>
        </div>
        <div class="expense-kpi-card" style="background:#f0fdf4;border-color:#bbf7d0;">
          <span>${escapeHTML(L('Moving on Patrol', 'गश्त पर गतिशील'))}</span>
          <strong id="gps-kpi-moving" style="color:#15803d;">${stats.moving} ${escapeHTML(tGpsStatus('Moving'))}</strong>
        </div>
        <div class="expense-kpi-card" style="background:#fffbeb;border-color:#fde68a;">
          <span>${escapeHTML(L('Idle (Ignition ON)', 'खड़े (इंजन चालू)'))}</span>
          <strong id="gps-kpi-idle" style="color:#b45309;">${stats.idle} ${escapeHTML(tGpsStatus('Idle'))}</strong>
        </div>
        <div class="expense-kpi-card">
          <span>${escapeHTML(L('Stopped / Yard / Maint.', 'रुके / यार्ड / मरम्मत'))}</span>
          <strong id="gps-kpi-stopped" style="color:#475569;">${stats.stopped} ${escapeHTML(tGpsStatus('Stopped'))}</strong>
        </div>
      </div>

      <!-- Interactive Map Canvas -->
        <div id="gps-workspace-grid" data-gps-lang="${escapeHTML(curLang)}" class="gps-workspace-grid ${gpsUIState.sidebarCollapsed ? 'sidebar-collapsed' : ''}">
          <!-- Left Telemetry Sidebar -->
          <aside class="gps-sidebar">
            <div class="gps-sidebar-filters">
              <input type="search" id="gps-search-input" class="search-main-input" style="border:1px solid #cbd5e1;border-radius:6px;height:36px;width:100%;margin-bottom:8px;" placeholder="${escapeHTML(L('Filter Reg. No, Driver, Thana...', 'रजिस्ट्रेशन नंबर, चालक, थाना खोजें...'))}" value="${escapeHTML(gpsUIState.search)}" />
              <div class="gps-filters-row">
                <select id="gps-dept-filter" class="mt-select mt-select-sm" style="width:100%;">
                  <option value="all" ${gpsUIState.deptFilter === 'all' ? 'selected' : ''}>${escapeHTML(L('All Depts', 'सभी विभाग'))} (${stats.total})</option>
                  <option value="Civil Police" ${gpsUIState.deptFilter === 'Civil Police' ? 'selected' : ''}>${escapeHTML(tDept('Civil Police'))} (${stats.byDept['Civil Police']})</option>
                  <option value="Traffic Police" ${gpsUIState.deptFilter === 'Traffic Police' ? 'selected' : ''}>${escapeHTML(L('Traffic', 'ट्रैफिक'))} (${stats.byDept['Traffic Police']})</option>
                  <option value="UP 112 (PRV)" ${gpsUIState.deptFilter === 'UP 112 (PRV)' ? 'selected' : ''}>${escapeHTML(L('UP 112', 'यूपी 112'))} (${stats.byDept['UP 112 (PRV)']})</option>
                </select>
                <select id="gps-status-filter" class="mt-select mt-select-sm" style="width:100%;">
                  <option value="all" ${gpsUIState.statusFilter === 'all' ? 'selected' : ''}>${escapeHTML(L('All Motion', 'सभी स्थिति'))}</option>
                  <option value="Moving" ${gpsUIState.statusFilter === 'Moving' ? 'selected' : ''}>${escapeHTML(tGpsStatus('Moving'))} (${stats.moving})</option>
                  <option value="Idle" ${gpsUIState.statusFilter === 'Idle' ? 'selected' : ''}>${escapeHTML(tGpsStatus('Idle'))} (${stats.idle})</option>
                  <option value="Stopped" ${gpsUIState.statusFilter === 'Stopped' ? 'selected' : ''}>${escapeHTML(tGpsStatus('Stopped'))} (${stats.stopped})</option>
                </select>
              </div>
            </div>

            <div id="gps-unit-list" class="gps-unit-list">
              ${renderUnitListHTML(liveList)}
            </div>
          </aside>

          <!-- Interactive Ayodhya District Map Viewport -->
          <div class="gps-map-stage-wrap">
            <div class="gps-map-legend">
              <span><i class="legend-dot dot-civil"></i> ${escapeHTML(tDept('Civil Police'))}</span>
              <span><i class="legend-dot dot-traffic"></i> ${escapeHTML(tDept('Traffic Police'))}</span>
              <span><i class="legend-dot dot-up112"></i> ${escapeHTML(tDept('UP 112 (PRV)'))}</span>
            </div>

            <div class="gps-map-viewport" id="gps-map-viewport">
              <div class="gps-map-canvas" id="gps-map-canvas" style="transform:translate(${gpsUIState.panX}px, ${gpsUIState.panY}px) scale(${gpsUIState.zoom});">
                ${renderMapTerrainSVG()}
                <div id="gps-markers-layer" class="gps-markers-layer">
                  ${renderMarkersHTML(liveList, posMap)}
                </div>
              </div>
              <div id="gps-popup-slot">
                ${renderPopupCard(selectedItem, posMap)}
              </div>

              <!-- Map Zoom Controls -->
              <div class="gps-zoom-controls">
                <button type="button" id="gps-zoom-in" title="${escapeHTML(L('Zoom In', 'ज़ूम इन'))}">+</button>
                <button type="button" id="gps-zoom-reset" title="${escapeHTML(L('Reset Map View', 'मैप दृश्य रीसेट'))}">1:1</button>
                <button type="button" id="gps-zoom-out" title="${escapeHTML(L('Zoom Out', 'ज़ूम आउट'))}">&minus;</button>
              </div>
            </div>
          </div>
        </div>
    `;
  }

  global.MTGpsMap = {
    gpsUIState,
    renderGpsPage,
    resetUIState
  };
})(window);
