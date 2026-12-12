/* ==========================================================================
   Ayodhya Police MT Branch - Dedicated Multi-Page Views
   Strict Page Separation: Dashboard, Fleet, Profile, Add/Edit, Maint, Fuel, Alerts, GPS, Reports, Admin
   ========================================================================== */

(function (global) {
  'use strict';

  const { DEPARTMENTS, VEHICLE_TYPES, FUEL_TYPES, UNITS, ROLES, evaluateVehicleDocs, evaluateMileage, getISTDateISO, addDaysISO } = global.MTData;
  const store = global.MTStore;
  const ui = global.MTUI;
  const i18n = global.MTI18n;
  const L = (en, hi) => (i18n ? i18n.L(en, hi) : en);
  const tDept = (v) => (i18n ? i18n.tDept(v) : v);
  const tType = (v) => (i18n ? i18n.tType(v) : v);
  const tTypeShort = (v) => (i18n ? i18n.tTypeShort(v) : v);
  const tFuel = (v) => (i18n ? i18n.tFuel(v) : v);
  const tStatus = (v) => (i18n ? i18n.tStatus(v) : v);
  const tDocLabel = (v) => (i18n ? i18n.tDocLabel(v) : v);
  const tFuelStatus = (v) => (i18n ? i18n.tFuelStatus(v) : v);
  const tRoleShort = (v) => (i18n ? i18n.tRoleShort(v) : v);
  const { escapeHTML, formatNumber, deptClass, statusClass } = ui;

  const pageState = {
    lastProfileVehicleId: null,
    profileTab: 'overview', // 'overview' | 'allocation' | 'maintenance' | 'mileage'
    expenseYear: 'all',
    maintExpenseYear: 'all',
    formStep: 1,
    formDraft: {},
    maintSelectedVehicleId: null,
    fuelSelectedVehicleId: null,
    fuelFilterDept: 'all',
    fuelFilterStatus: 'all',
    fuelSearch: '',
    fuelPage: 1,
    alertsDept: 'all',
    alertsSearch: '',
    reportSelectedVehicleId: null,
    auditSearch: ''
  };

  function resetPageState() {
    pageState.lastProfileVehicleId = null;
    pageState.profileTab = 'overview';
    pageState.expenseYear = 'all';
    pageState.maintExpenseYear = 'all';
    pageState.formStep = 1;
    pageState.formDraft = {};
    pageState.maintSelectedVehicleId = null;
    pageState.fuelSelectedVehicleId = null;
    pageState.fuelFilterDept = 'all';
    pageState.fuelFilterStatus = 'all';
    pageState.fuelSearch = '';
    pageState.fuelPage = 1;
    pageState.alertsDept = 'all';
    pageState.alertsSearch = '';
    pageState.reportSelectedVehicleId = null;
    pageState.auditSearch = '';
  }

  function renderSyncSkeletonHTML(
    title = L('Loading Fleet Records...', 'वाहन रिकॉर्ड लोड हो रहे हैं...'),
    subtitle = L('Syncing vehicle registry, logs, and alerts from database.', 'डेटाबेस से वाहन सूची, लॉग और अलर्ट सिंक हो रहे हैं।')
  ) {
    return `
      <div class="page-card" style="padding:28px 24px;" aria-busy="true" aria-live="polite">
        <div style="font-size:1rem;font-weight:800;color:#0b1f3a;margin-bottom:4px;">${escapeHTML(title)}</div>
        <p style="margin:0 0 18px;font-size:0.84rem;color:#475569;">${escapeHTML(subtitle)}</p>
        <div class="skeleton-grid">
          <div class="skeleton-card"><div class="skeleton-line w-40"></div><div class="skeleton-line w-80"></div><div class="skeleton-line w-60"></div></div>
          <div class="skeleton-card"><div class="skeleton-line w-40"></div><div class="skeleton-line w-80"></div><div class="skeleton-line w-60"></div></div>
          <div class="skeleton-card"><div class="skeleton-line w-40"></div><div class="skeleton-line w-80"></div><div class="skeleton-line w-60"></div></div>
          <div class="skeleton-card"><div class="skeleton-line w-40"></div><div class="skeleton-line w-80"></div><div class="skeleton-line w-60"></div></div>
        </div>
      </div>
    `;
  }

  // ==================== PAGE 1: DASHBOARD (/dashboard) ====================
  function renderDashboardPage() {
    const syncStatus = store.state.syncStatus || {};
    const vehicles = Array.isArray(store.state.vehicles) ? store.state.vehicles : [];
    if (syncStatus.syncing && vehicles.length === 0) {
      return renderSyncSkeletonHTML(
        L('Loading Ayodhya District Police Fleet...', 'अयोध्या जिला पुलिस फ्लीट लोड हो रही है...'),
        L('Syncing vehicle records, maintenance history, and compliance alerts from database.', 'डेटाबेस से वाहन रिकॉर्ड, मरम्मत इतिहास और दस्तावेज़ अलर्ट सिंक हो रहे हैं।')
      );
    }
    const kpis = store.getKPIs();
    const matrix = store.getDeptMatrix();
    const { items: alerts } = store.getComplianceReminders();
    const fuelSummary = store.getFuelReconciliationSummary();
    const poorPerfCount = vehicles.filter((v) => evaluateMileage(v).isPoorPerforming).length;
    const activePct = kpis.total > 0 ? Math.round((kpis.active / kpis.total) * 100) : 0;

    const deptColors = {
      'Civil Police': '#1b3b6f',
      'Traffic Police': '#0284c7',
      'UP 112 (PRV)': '#dc2626'
    };

    const topAlerts = alerts.slice(0, 5);

    return `
      ${
        kpis.total === 0
          ? `<div class="page-card" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;background:#f8fafc;border-color:#cbd5e1;">
              <div>
                <strong style="color:#0b1f3a;font-size:0.95rem;">${escapeHTML(L('Fleet Registry Empty — Ready for Live Entry', 'वाहन सूची खाली है — लाइव एंट्री के लिए तैयार'))}</strong>
                <div style="font-size:0.8rem;color:#475569;margin-top:2px;">${escapeHTML(L('Add your first police vehicle to begin tracking mileage, fuel slips, maintenance bills, and compliance alerts.', 'माइलेज, ईंधन पर्ची, मरम्मत बिल और दस्तावेज़ अलर्ट ट्रैक करने के लिए पहला पुलिस वाहन जोड़ें।'))}</div>
              </div>
              ${store.can('addVehicle') ? `<a href="#/fleet/add" class="btn btn-gold btn-sm">${escapeHTML(L('+ Add First Vehicle', '+ पहला वाहन जोड़ें'))}</a>` : ''}
            </div>`
          : ''
      }
      ${
        store.can('manageUsers')
          ? (() => {
              const adminCount = (store.state.userRoles || []).filter((u) => u.role === 'admin').length;
              return `<div class="page-card" style="margin-bottom:16px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;background:#f8fafc;border-color:#cbd5e1;">
                <div>
                  <strong style="color:#0b1f3a;font-size:0.9rem;">${escapeHTML(L('MT Section Operators & Data Entry Access', 'MT अनुभाग ऑपरेटर एवं डेटा एंट्री प्रबंधन'))}</strong>
                  <div style="font-size:0.78rem;color:#475569;margin-top:2px;">${escapeHTML(L(`${adminCount} active MT Operator / Admin accounts can enter fleet, fuel, and repair data.`, `${adminCount} सक्रिय MT ऑपरेटर / एडमिन खाते वाहन, ईंधन और मरम्मत डेटा भर सकते हैं।`))}</div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button type="button" id="dash-add-operator-btn" class="btn btn-gold btn-sm">${escapeHTML(L('+ Create MT Operator / User', '+ MT ऑपरेटर / यूज़र बनाएं'))}</button>
                  <a href="#/admin" class="btn btn-outline btn-sm">${escapeHTML(L('Manage Operators', 'ऑपरेटर प्रबंधन'))}</a>
                </div>
              </div>`;
            })()
          : ''
      }
      <!-- Fleet Operational Health Strip (Fuel & Mileage Risks) -->
      ${
        poorPerfCount > 0 || fuelSummary.discrepancyCount > 0
          ? `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
              ${
                poorPerfCount > 0
                  ? `<a href="#/maintenance" class="poor-perf-pill" style="text-decoration:none;">&#9888; ${poorPerfCount} ${escapeHTML(L('Poor Performing / High Fuel Vehicles', 'कम माइलेज / अधिक ईंधन वाले वाहन'))} &rarr;</a>`
                  : ''
              }
              ${
                fuelSummary.discrepancyCount > 0
                  ? `<a href="#/fuel" class="fuel-status-badge fuel-status-discrepancy" style="padding:5px 11px;text-decoration:none;">&#9981; ${fuelSummary.discrepancyCount} ${escapeHTML(L('Fuel Log Discrepancies Flagged', 'ईंधन लॉग विसंगतियां चिह्नित'))} &rarr;</a>`
                  : ''
              }
            </div>`
          : ''
      }
      <!-- 4 KPI Summary Cards -->
      <section class="kpi-grid" aria-label="${escapeHTML(L('Fleet Summary Metrics', 'फ्लीट सारांश आंकड़े'))}">
        <a href="#/fleet" class="kpi-card kpi-navy" data-dash-kpi="all">
          <div class="kpi-top-row">
            <span class="kpi-label">${escapeHTML(L('Total Fleet', 'कुल वाहन'))}</span>
            <span class="kpi-icon-box" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 17H3a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h11l4 4h3a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>
            </span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">${kpis.total}</span>
            <span class="kpi-delta">${escapeHTML(L('3 Depts • 4 Classes', '3 विभाग • 4 श्रेणियां'))}</span>
          </div>
          <div class="kpi-sub"><span>${escapeHTML(L('Registered District Fleet', 'पंजीकृत जिला फ्लीट'))}</span><span class="kpi-cta-link">${escapeHTML(L('Open Directory', 'सूची खोलें'))} &rarr;</span></div>
        </a>

        <a href="#/fleet" class="kpi-card kpi-green" data-dash-kpi="active">
          <div class="kpi-top-row">
            <span class="kpi-label">${escapeHTML(L('Active Vehicles', 'सक्रिय वाहन'))}</span>
            <span class="kpi-icon-box" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"/></svg>
            </span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">${kpis.active}</span>
            <span class="kpi-delta">${activePct}% ${escapeHTML(L('Operational', 'चालू स्थिति'))}</span>
          </div>
          <div class="kpi-sub"><span>${escapeHTML(L('Deployed on Duty', 'ड्यूटी पर तैनात'))}</span><span class="kpi-cta-link">${escapeHTML(L('View Active', 'सक्रिय देखें'))} &rarr;</span></div>
        </a>

        <a href="#/maintenance" class="kpi-card kpi-amber">
          <div class="kpi-top-row">
            <span class="kpi-label">${escapeHTML(L('Under Maintenance', 'मरम्मत में'))}</span>
            <span class="kpi-icon-box" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
            </span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">${kpis.maintenance}</span>
            <span class="kpi-delta">+${kpis.reserve} ${escapeHTML(L('Reserve', 'रिज़र्व'))}</span>
          </div>
          <div class="kpi-sub"><span>${escapeHTML(L('Workshop & Service Bay', 'वर्कशॉप एवं सर्विस बे'))}</span><span class="kpi-cta-link">${escapeHTML(L('Open Maintenance', 'मरम्मत खोलें'))} &rarr;</span></div>
        </a>

        <a href="#/alerts" class="kpi-card kpi-red">
          <div class="kpi-top-row">
            <span class="kpi-label">${escapeHTML(L('Expiring Alerts', 'समाप्ति अलर्ट'))}</span>
            <span class="kpi-icon-box" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </span>
          </div>
          <div class="kpi-value-row">
            <span class="kpi-value">${kpis.docAlerts}</span>
            <span class="kpi-delta">${alerts.length} ${escapeHTML(L('Doc Alerts', 'दस्तावेज़ अलर्ट'))} • ${kpis.expiredDocs} ${escapeHTML(L('Exp', 'समाप्त'))}</span>
          </div>
          <div class="kpi-sub"><span>${escapeHTML(L('Vehicles w/ Expiring Docs', 'दस्तावेज़ समाप्ति वाले वाहन'))}</span><span class="kpi-cta-link">${escapeHTML(L('View Alerts', 'अलर्ट देखें'))} &rarr;</span></div>
        </a>
      </section>

      <!-- Department Distribution Chart + Compact Urgent Alerts List (Max 5) -->
      <div class="dashboard-split-grid">
        <section class="page-card">
          <div class="page-card-head">
            <h2>${escapeHTML(L('Department-Wise Fleet Distribution', 'विभाग-वार वाहन विवरण'))}</h2>
            <a href="#/fleet" class="btn btn-outline btn-xs">${escapeHTML(L('Explore Fleet', 'वाहन सूची देखें'))} &rarr;</a>
          </div>
          <div class="dept-dist-list">
            ${DEPARTMENTS.map((dept) => {
              const row = matrix[dept] || { total: 0, active: 0, maintenance: 0, types: {} };
              const pct = kpis.total ? Math.round((row.total / kpis.total) * 100) : 0;
              return `
              <div class="dept-dist-item">
                <div class="dept-dist-top">
                  <span>${escapeHTML(tDept(dept))}</span>
                  <span><strong>${row.total} ${escapeHTML(L('Vehicles', 'वाहन'))}</strong> <span style="color:#64748b;font-weight:600;">(${pct}%)</span></span>
                </div>
                <div class="dept-dist-track">
                  <div class="dept-dist-fill" style="width:${pct}%;background:${deptColors[dept]};"></div>
                </div>
                <div class="dept-subclasses-row">
                  ${VEHICLE_TYPES.map((t) => `<span class="dept-subclass-chip">${escapeHTML(tTypeShort(t))}: <strong>${row.types[t] || 0}</strong></span>`).join('')}
                </div>
              </div>
            `;
            }).join('')}
          </div>
        </section>

        <section class="page-card">
          <div class="page-card-head">
            <h2>${escapeHTML(L('Urgent Alerts & Recent Activity', 'तत्काल अलर्ट एवं हालिया गतिविधि'))}</h2>
            <a href="#/alerts" class="btn btn-primary btn-xs">${escapeHTML(L('View All', 'सभी देखें'))} (${alerts.length}) &rarr;</a>
          </div>
          ${
            topAlerts.length === 0
              ? kpis.total === 0
                ? `<div style="padding:8px 0;">
                    <p style="margin:0 0 10px;font-size:0.86rem;color:#475569;font-weight:600;">${escapeHTML(L('No alerts right now — add vehicles to start tracking.', 'अभी कोई अलर्ट नहीं है — ट्रैकिंग शुरू करने के लिए वाहन जोड़ें।'))}</p>
                    ${store.can('addVehicle') ? `<a href="#/fleet/add" class="btn btn-gold btn-xs">${escapeHTML(L('+ Add First Vehicle', '+ पहला वाहन जोड़ें'))}</a>` : ''}
                  </div>`
                : `<p style="font-size:0.86rem;color:#15803d;font-weight:600;">${escapeHTML(L('All fleet documents & servicing dates are compliant.', 'सभी वाहनों के दस्तावेज़ और सर्विसिंग तिथियां वैध हैं।'))}</p>`
              : `<div class="timeline-list">
                  ${topAlerts
                    .map((it) => {
                      const urgent = it.daysLeft <= 7;
                      return `
                      <div class="timeline-item" style="border-left-color:${urgent ? '#dc2626' : '#d97706'};display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                        <div>
                          <div><span class="reg-plate" style="font-size:0.74rem;margin-right:6px;">${escapeHTML(it.regNo)}</span><strong>${escapeHTML(tDocLabel(it.docLabel))}</strong></div>
                          <div style="font-size:0.74rem;color:#475569;margin-top:2px;">
                            ${it.daysLeft < 0 ? `<strong style="color:#dc2626;">${escapeHTML(L(`Expired ${Math.abs(it.daysLeft)}d ago`, `${Math.abs(it.daysLeft)} दिन पहले समाप्त`))}</strong>` : it.daysLeft === 0 ? `<strong style="color:#dc2626;">${escapeHTML(L('Due Today', 'आज देय'))}</strong>` : `<strong>${escapeHTML(L(`${it.daysLeft}d left`, `${it.daysLeft} दिन शेष`))}</strong>`} • ${escapeHTML(tDept(it.department))} (${escapeHTML(it.unit)})
                          </div>
                        </div>
                        <a href="#/fleet/${encodeURIComponent(it.vehicleId)}" class="btn btn-outline btn-xs">${escapeHTML(L('Open', 'खोलें'))}</a>
                      </div>
                    `;
                    })
                    .join('')}
                </div>`
          }
        </section>
      </div>
    `;
  }

  // ==================== PAGE 2: FLEET DIRECTORY (/fleet) ====================
  function renderFleetDirectoryPage() {
    const f = store.state.filters;
    const filtered = store.getFilteredVehicles();
    const totalFiltered = filtered.length;
    const perPage = store.state.perPage >= totalFiltered ? Math.max(1, totalFiltered) : store.state.perPage;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / perPage));
    const currentPage = Math.min(store.state.page, totalPages);
    const startIdx = (currentPage - 1) * perPage;
    const pageItems = filtered.slice(startIdx, startIdx + perPage);

    return `
      <!-- Clean Search + Filters Bar -->
      <section class="fleet-filter-bar-clean" aria-label="${escapeHTML(L('Fleet Search and Filters', 'वाहन खोज और फ़िल्टर'))}">
        <div class="fleet-search-cell">
          <label for="fleet-search-input">${escapeHTML(L('Search Fleet', 'वाहन खोजें'))}</label>
          <input type="search" id="fleet-search-input" class="mt-select" style="cursor:text;" placeholder="${escapeHTML(L('Reg No (UP-42-...), Model, Thana/Chowki, Driver...', 'रजिस्ट्रेशन नंबर (UP-42-...), मॉडल, थाना/चौकी, चालक...'))}" value="${escapeHTML(f.search)}" />
        </div>
        <div>
          <label for="fleet-dept-select">${escapeHTML(L('Department', 'विभाग'))}</label>
          <select id="fleet-dept-select" class="mt-select">
            <option value="all" ${f.department === 'all' ? 'selected' : ''}>${escapeHTML(L('All Departments', 'सभी विभाग'))}</option>
            ${DEPARTMENTS.map((d) => `<option value="${escapeHTML(d)}" ${f.department === d ? 'selected' : ''}>${escapeHTML(tDept(d))}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="fleet-type-select">${escapeHTML(L('Vehicle Class', 'वाहन श्रेणी'))}</label>
          <select id="fleet-type-select" class="mt-select">
            <option value="all" ${f.vehicleType === 'all' ? 'selected' : ''}>${escapeHTML(L('All Vehicle Classes', 'सभी श्रेणियां'))}</option>
            ${VEHICLE_TYPES.map((t) => `<option value="${escapeHTML(t)}" ${f.vehicleType === t ? 'selected' : ''}>${escapeHTML(tType(t))}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="fleet-status-select">${escapeHTML(L('Status', 'स्थिति'))}</label>
          <select id="fleet-status-select" class="mt-select">
            <option value="all" ${f.status === 'all' ? 'selected' : ''}>${escapeHTML(L('All Statuses', 'सभी स्थितियां'))}</option>
            <option value="Active" ${f.status === 'Active' ? 'selected' : ''}>${escapeHTML(tStatus('Active'))}</option>
            <option value="Under Maintenance" ${f.status === 'Under Maintenance' ? 'selected' : ''}>${escapeHTML(tStatus('Under Maintenance'))}</option>
            <option value="Reserve" ${f.status === 'Reserve' ? 'selected' : ''}>${escapeHTML(tStatus('Reserve'))}</option>
          </select>
        </div>
        <div>
          <label for="fleet-perf-select">${escapeHTML(L('Mileage Health', 'माइलेज स्थिति'))}</label>
          <select id="fleet-perf-select" class="mt-select">
            <option value="all" ${f.fuelPerf === 'all' ? 'selected' : ''}>${escapeHTML(L('All Mileage', 'सभी माइलेज'))}</option>
            <option value="poor" ${f.fuelPerf === 'poor' ? 'selected' : ''}>${escapeHTML(L('Poor Performing', 'कम माइलेज'))}</option>
            <option value="healthy" ${f.fuelPerf === 'healthy' ? 'selected' : ''}>${escapeHTML(L('Normal Mileage', 'सामान्य माइलेज'))}</option>
          </select>
        </div>
        <div>
          <label for="fleet-doc-select">${escapeHTML(L('Compliance', 'दस्तावेज़'))}</label>
          <select id="fleet-doc-select" class="mt-select">
            <option value="all" ${f.docHealth === 'all' ? 'selected' : ''}>${escapeHTML(L('All Docs', 'सभी दस्तावेज़'))}</option>
            <option value="expired" ${f.docHealth === 'expired' ? 'selected' : ''}>${escapeHTML(L('Expired Docs', 'समाप्त दस्तावेज़'))}</option>
            <option value="expiring" ${f.docHealth === 'expiring' ? 'selected' : ''}>${escapeHTML(L('Expiring (≤30d)', 'समाप्ति (≤30 दिन)'))}</option>
            <option value="7d" ${f.docHealth === '7d' ? 'selected' : ''}>${escapeHTML(L('Due ≤7 Days', '≤7 दिन शेष'))}</option>
            <option value="valid" ${f.docHealth === 'valid' ? 'selected' : ''}>${escapeHTML(L('All Valid', 'सभी वैध'))}</option>
          </select>
        </div>
        <div>
          <label for="fleet-fuel-select">${escapeHTML(L('Fuel', 'ईंधन'))}</label>
          <select id="fleet-fuel-select" class="mt-select">
            <option value="all" ${f.fuelType === 'all' ? 'selected' : ''}>${escapeHTML(L('All Fuel', 'सभी ईंधन'))}</option>
            ${FUEL_TYPES.map((fl) => `<option value="${fl}" ${f.fuelType === fl ? 'selected' : ''}>${escapeHTML(tFuel(fl))}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="fleet-sort-select">${escapeHTML(L('Sort By', 'क्रमबद्ध करें'))}</label>
          <select id="fleet-sort-select" class="mt-select">
            <option value="reg_asc" ${store.state.sortBy === 'reg_asc' ? 'selected' : ''}>${escapeHTML(L('Reg. Number (A–Z)', 'रजिस्ट्रेशन नंबर (A–Z)'))}</option>
            <option value="alerts_first" ${store.state.sortBy === 'alerts_first' ? 'selected' : ''}>${escapeHTML(L('Urgent Alerts First', 'तत्काल अलर्ट पहले'))}</option>
            <option value="maintenance_first" ${store.state.sortBy === 'maintenance_first' ? 'selected' : ''}>${escapeHTML(L('In Workshop First', 'वर्कशॉप वाले पहले'))}</option>
            <option value="odometer_desc" ${store.state.sortBy === 'odometer_desc' ? 'selected' : ''}>${escapeHTML(L('Highest Odometer', 'सर्वाधिक ओडोमीटर'))}</option>
            <option value="year_desc" ${store.state.sortBy === 'year_desc' ? 'selected' : ''}>${escapeHTML(L('Newest Mfg. Year', 'नवीनतम मॉडल वर्ष'))}</option>
          </select>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="fleet-reset-btn" class="btn btn-ghost btn-sm">${escapeHTML(L('Reset', 'रीसेट'))}</button>
          ${store.can('addVehicle') ? `<a href="#/fleet/add" class="btn btn-gold btn-sm">${escapeHTML(L('+ Add Vehicle', '+ नया वाहन'))}</a>` : ''}
        </div>
      </section>

      <!-- Results Toolbar (Cards | Register Switcher + Filtered Export) -->
      <div class="results-toolbar">
        <div class="results-summary">
          <span class="results-count-strong">
            ${totalFiltered === 0 ? escapeHTML(L('No vehicles match your filters', 'फ़िल्टर से कोई वाहन मेल नहीं खाता')) : escapeHTML(L(`Showing ${startIdx + 1}–${startIdx + pageItems.length} of ${totalFiltered} vehicles`, `${totalFiltered} में से ${startIdx + 1}–${startIdx + pageItems.length} वाहन दिख रहे हैं`))}
          </span>
        </div>
        <div class="results-controls">
          ${
            totalFiltered > 0 && store.can('exportData')
              ? `<button type="button" id="fleet-export-csv-btn" class="btn btn-outline btn-xs" title="${escapeHTML(L('Export filtered fleet to CSV', 'फ़िल्टर किए वाहन CSV में डाउनलोड करें'))}">CSV (${totalFiltered})</button>
                 <button type="button" id="fleet-export-pdf-btn" class="btn btn-outline btn-xs" title="${escapeHTML(L('Export filtered fleet to PDF', 'फ़िल्टर किए वाहन PDF में डाउनलोड करें'))}">PDF (${totalFiltered})</button>`
              : ''
          }
          <div class="per-page-wrap">
            <label for="per-page-select">${escapeHTML(L('Show:', 'दिखाएं:'))}</label>
            <select id="per-page-select" class="mt-select mt-select-sm">
              <option value="12" ${store.state.perPage === 12 ? 'selected' : ''}>12</option>
              <option value="24" ${store.state.perPage === 24 ? 'selected' : ''}>24</option>
              <option value="48" ${store.state.perPage === 48 ? 'selected' : ''}>48</option>
              <option value="9999" ${store.state.perPage >= 9999 ? 'selected' : ''}>${escapeHTML(L('All', 'सभी'))}</option>
            </select>
          </div>
          <div class="view-toggle-group" role="group" aria-label="${escapeHTML(L('View Mode', 'दृश्य मोड'))}">
            <button type="button" id="view-grid-btn" class="view-toggle-btn ${store.state.viewMode === 'grid' ? 'active' : ''}" aria-pressed="${store.state.viewMode === 'grid'}">${escapeHTML(L('Cards', 'कार्ड'))}</button>
            <button type="button" id="view-table-btn" class="view-toggle-btn ${store.state.viewMode === 'table' ? 'active' : ''}" aria-pressed="${store.state.viewMode === 'table'}">${escapeHTML(L('Register', 'रजिस्टर'))}</button>
          </div>
        </div>
      </div>

      ${
        store.state.syncStatus.syncing && store.state.vehicles.length === 0
          ? renderSyncSkeletonHTML(L('Syncing Fleet Directory...', 'वाहन सूची सिंक हो रही है...'), L('Loading registered vehicles and condition photos from database.', 'डेटाबेस से पंजीकृत वाहन और फ़ोटो लोड हो रहे हैं।'))
          : store.state.vehicles.length === 0
          ? `<div class="empty-state-box">
              <h3>${escapeHTML(L('No Vehicles Registered in Fleet', 'सूची में कोई वाहन पंजीकृत नहीं है'))}</h3>
              ${store.can('addVehicle') ? `<a href="#/fleet/add" class="btn btn-gold btn-sm">${escapeHTML(L('+ Add First Vehicle', '+ पहला वाहन जोड़ें'))}</a>` : ''}
            </div>`
          : totalFiltered === 0
          ? `<div class="empty-state-box">
              <h3>${escapeHTML(L('No Matching Vehicles', 'कोई वाहन नहीं मिला'))}</h3>
              <button type="button" id="fleet-reset-empty-btn" class="btn btn-primary btn-sm">${escapeHTML(L('Show All Vehicles', 'सभी वाहन दिखाएं'))}</button>
            </div>`
          : store.state.viewMode === 'table'
          ? ui.renderRegisterTable(pageItems)
          : ui.renderVehicleGrid(pageItems)
      }

      <div id="pagination-container" class="pagination-bar">
        ${totalFiltered > 0 ? ui.renderPaginationHTML(currentPage, totalPages, totalFiltered) : ''}
      </div>
    `;
  }

  // ==================== VEHICLE PROFILE PAGE (/fleet/[id]) ====================
  function renderVehicleProfilePage(vehicleId) {
    if (store.state.syncStatus && store.state.syncStatus.syncing && !store.getVehicleById(vehicleId)) {
      return renderSyncSkeletonHTML(
        L('Loading Vehicle Profile...', 'वाहन प्रोफ़ाइल लोड हो रही है...'),
        L('Fetching vehicle dossier, condition photos, and maintenance ledger.', 'वाहन डोज़ियर, स्थिति फ़ोटो और मरम्मत खाता प्राप्त किया जा रहा है।')
      );
    }
    const v = store.getVehicleById(vehicleId);
    if (!v) {
      return `
        <div class="page-card" style="text-align:center;padding:42px;">
          <h2>${escapeHTML(L('Vehicle Not Found', 'वाहन नहीं मिला'))}</h2>
          <p style="color:#64748b;">${escapeHTML(L('The requested vehicle ID could not be located in the registry.', 'मांगा गया वाहन आईडी रिकॉर्ड में नहीं मिल सका।'))}</p>
          <a href="#/fleet" class="btn btn-primary btn-sm">&larr; ${escapeHTML(L('Back to Fleet Directory', 'वाहन सूची पर वापस जाएं'))}</a>
        </div>
      `;
    }

    if (pageState.lastProfileVehicleId !== v.id) {
      pageState.lastProfileVehicleId = v.id;
      pageState.profileTab = 'overview';
      pageState.expenseYear = 'all';
    }

    const evalDocs = evaluateVehicleDocs(v);
    const mil = evaluateMileage(v);
    const canDelete = store.can('deleteVehicle');
    const canEdit = store.can('editVehicle');
    const canLog = store.can('logMaintenance');
    const photos = v.photos || { engine: null, interior: null, exterior: null };
    const photoCount = ['engine', 'interior', 'exterior'].filter((k) => Boolean(photos[k])).length;
    const tab = pageState.profileTab;

    const overviewTab = `
      <div class="page-card" style="margin-bottom:18px;">
        <div class="page-card-head">
          <h2>${escapeHTML(L('Vehicle Condition Photos (Engine • Interior • Exterior)', 'वाहन स्थिति फ़ोटो (इंजन • इंटीरियर • एक्सटीरियर)'))}</h2>
          <span class="photo-count-pill ${photoCount === 3 ? 'complete' : ''}">${photoCount}/3 ${escapeHTML(L('Uploaded', 'अपलोड'))}</span>
        </div>
        ${ui.renderConditionPhotoCards(photos, { mode: 'profile', vehicleId: v.id, canUpload: canEdit || canLog })}
      </div>

      <div class="page-card">
        <div class="page-card-head">
          <h2>${escapeHTML(L('Statutory Compliance & Servicing Validity', 'वैधानिक दस्तावेज़ एवं सर्विसिंग वैधता'))}</h2>
        </div>
        <div class="doc-cards-grid">
          ${evalDocs.items
            .map((d) => {
              const cls = d.health === 'expired' ? 'doc-expired' : d.health === 'expiring' ? 'doc-warn' : 'doc-ok';
              const msg =
                d.daysLeft === null
                  ? L('Date not set', 'तिथि दर्ज नहीं')
                  : d.daysLeft < 0
                    ? L(`Expired ${Math.abs(d.daysLeft)}d ago`, `${Math.abs(d.daysLeft)} दिन पहले समाप्त`)
                    : L(`${d.daysLeft} days left`, `${d.daysLeft} दिन शेष`);
              return `
              <div class="doc-item-card ${cls}">
                <span style="font-size:0.75rem;font-weight:700;text-transform:uppercase;">${escapeHTML(tDocLabel(d.label))}</span>
                <strong style="font-size:0.9rem;">${escapeHTML(L('Valid Till:', 'वैधता तिथि:'))} ${escapeHTML(d.date)}</strong>
                <span style="font-size:0.76rem;">${escapeHTML(msg)}</span>
              </div>
            `;
            })
            .join('')}
        </div>
      </div>
    `;

    const allocationTab = `
      <div class="page-card">
        <div class="page-card-head">
          <h2>${escapeHTML(L('Allocation & Assigned Driver Details', 'तैनाती एवं आवंटित चालक विवरण'))}</h2>
        </div>
        <div class="specs-table-grid">
          <div><span style="color:#64748b;">${escapeHTML(L('Registration Number:', 'रजिस्ट्रेशन नंबर:'))}</span><br><strong style="font-family:var(--font-mono);">${escapeHTML(v.regNo)}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Call Sign / Fleet ID:', 'कॉल साइन / फ्लीट आईडी:'))}</span><br><strong>${escapeHTML(v.callSign)} (${escapeHTML(v.id)})</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Vehicle Model & Mfg. Year:', 'वाहन मॉडल एवं निर्माण वर्ष:'))}</span><br><strong>${escapeHTML(v.fullName)} (${v.year})</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Department & Category:', 'विभाग एवं श्रेणी:'))}</span><br><strong>${escapeHTML(tDept(v.department))} • ${escapeHTML(tType(v.vehicleType))}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Current Allocation (PS / Chowki / Officer):', 'वर्तमान तैनाती (थाना / चौकी / अधिकारी):'))}</span><br><strong>${escapeHTML(v.unit)}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Current Odometer (Total KM):', 'वर्तमान ओडोमीटर (कुल किमी):'))}</span><br><strong>${formatNumber(v.odometer)} ${escapeHTML(L('km', 'किमी'))}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Assigned Driver Name:', 'आवंटित चालक का नाम:'))}</span><br><strong>${escapeHTML(v.driverName)}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Driver Badge / PNO Number:', 'चालक बैज / PNO नंबर:'))}</span><br><strong style="font-family:var(--font-mono);">${escapeHTML(v.driverPNO)}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Driver Mobile Number:', 'चालक मोबाइल नंबर:'))}</span><br><strong style="font-family:var(--font-mono);">${escapeHTML(v.driverMobile || L('N/A', 'उपलब्ध नहीं'))}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Engine & Seating Capacity:', 'इंजन एवं बैठने की क्षमता:'))}</span><br><strong>${escapeHTML(v.engineCC || '1999 cc')} • ${escapeHTML(v.seating || '5')} ${escapeHTML(L('Seats', 'सीटें'))}</strong></div>
          <div><span style="color:#64748b;">${escapeHTML(L('Chassis / VIN & Fuel:', 'चेसिस / VIN एवं ईंधन:'))}</span><br><strong style="font-family:var(--font-mono);font-size:0.82rem;">${escapeHTML(v.chassisNo)}</strong> • ${escapeHTML(tFuel(v.fuelType))}</div>
        </div>
        ${
          Array.isArray(v.transferHistory) && v.transferHistory.length > 0
            ? `<div style="margin-top:18px;">
                <h3 style="margin:0 0 10px;font-size:0.88rem;color:#0b1f3a;text-transform:uppercase;">${escapeHTML(L('Station & Driver Handover History', 'थाना एवं चालक हैंडओवर इतिहास'))}</h3>
                <div class="timeline-list">
                  ${v.transferHistory
                    .map(
                      (t) => `
                    <div class="timeline-item">
                      <div style="display:flex;justify-content:space-between;gap:8px;font-weight:700;color:#0b1f3a;">
                        <span>${escapeHTML(t.fromUnit || '-')} &rarr; ${escapeHTML(t.toUnit || '-')}</span>
                        <span style="font-family:var(--font-mono);font-size:0.74rem;color:#64748b;">${escapeHTML(t.timestamp || t.date || '')}</span>
                      </div>
                      <div style="font-size:0.78rem;color:#334155;margin-top:3px;">
                        ${escapeHTML(L('Driver:', 'चालक:'))} <strong>${escapeHTML(t.fromDriver || '-')}</strong> &rarr; <strong>${escapeHTML(t.toDriver || '-')}</strong> (${escapeHTML(L('PNO:', 'PNO:'))} ${escapeHTML(t.pno || '-')})
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }
      </div>
    `;

    const maintenanceTab = `
      <div class="page-card">
        ${ui.renderExpenseHistoryPanel(v, pageState.expenseYear, canLog)}
      </div>
    `;

    const mileageTab = `
      <div class="page-card" style="margin-bottom:18px;">
        ${ui.renderMileageAnalyticsPanel(v, canLog)}
      </div>
      <div class="page-card">
        ${ui.renderFuelLogbookPanel(v, canLog)}
      </div>
    `;

    return `
      <div style="margin-bottom:16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <a href="#/fleet" class="btn btn-outline btn-sm">&larr; ${escapeHTML(L('Back to Fleet Directory', 'वाहन सूची पर वापस जाएं'))}</a>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" data-print-duty="${escapeHTML(v.id)}">&#128424; ${escapeHTML(L('Print Duty Slip', 'ड्यूटी पर्ची प्रिंट'))}</button>
          ${
            store.can('exportData')
              ? `<button type="button" class="btn btn-gold btn-sm" data-export-vehicle-pdf="${escapeHTML(v.id)}">&#128196; ${escapeHTML(L('Download PDF Report', 'PDF रिपोर्ट डाउनलोड'))}</button>
                 <button type="button" class="btn btn-outline btn-sm" data-export-vehicle-csv="${escapeHTML(v.id)}">&#128202; ${escapeHTML(L('Download RTC / CSV', 'RTC / CSV डाउनलोड'))}</button>`
              : ''
          }
        </div>
      </div>

      <div class="profile-page-grid">
        <aside class="page-card" style="text-align:center;">
          <div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid #e2e8f0;">
            <img src="assets/up-police-logo.png" alt="${escapeHTML(L('Uttar Pradesh Police Emblem', 'उत्तर प्रदेश पुलिस प्रतीक चिन्ह'))}" class="up-police-logo up-police-logo-card" />
            <div style="text-align:left;line-height:1.18;">
              <div style="font-size:0.64rem;font-weight:800;letter-spacing:0.06em;color:#855f0a;">${escapeHTML(L('UTTAR PRADESH POLICE', 'उत्तर प्रदेश पुलिस'))}</div>
              <div style="font-size:0.75rem;font-weight:700;color:#0b1f3a;">${escapeHTML(L('Ayodhya MT Vehicle Dossier', 'अयोध्या MT वाहन डोज़ियर'))}</div>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <span class="dept-pill ${deptClass(v.department)}">${escapeHTML(tDept(v.department))}</span>
            <span class="status-badge ${statusClass(v.status)}"><span class="status-dot"></span>${escapeHTML(tStatus(v.status))}</span>
          </div>
          ${(() => {
            const profilePhotoUrl = ['exterior', 'interior', 'engine']
              .map((k) => photos[k] && photos[k].dataUrl)
              .find((u) => u && ui.isSafeMediaUrl(u, false)) || '';
            return profilePhotoUrl
              ? `<img src="${escapeHTML(profilePhotoUrl)}" alt="${escapeHTML(v.regNo)} ${escapeHTML(L('Condition Photo', 'स्थिति फ़ोटो'))}" style="width:100%;height:140px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;" />`
              : ui.renderOfficialPhotoPlaceholder(v, photoCount, 'profile');
          })()}
          <div style="margin:12px 0 6px;">
            <span class="reg-plate" style="font-size:1rem;padding:4px 12px;"><span class="reg-plate-ind">IND</span>${escapeHTML(v.regNo)}</span>
          </div>
          <h2 style="margin:6px 0 2px;font-size:1.05rem;color:#0b1f3a;">${escapeHTML(v.fullName)}</h2>
          <div style="font-size:0.8rem;color:#64748b;margin-bottom:12px;">${escapeHTML(v.callSign)} • ${escapeHTML(tTypeShort(v.vehicleType))} • ${v.year}</div>
          ${
            mil.isPoorPerforming
              ? `<div class="poor-perf-pill" style="margin-bottom:12px;">&#9888; ${escapeHTML(L('Poor Performing / High Fuel', 'कमज़ोर माइलेज / अधिक ईंधन'))}</div>`
              : `<div class="photo-count-pill complete" style="margin-bottom:12px;">${escapeHTML(L('Mileage:', 'माइलेज:'))} ${mil.current} ${escapeHTML(L('km/L', 'किमी/ली.'))}</div>`
          }
          <div style="display:grid;gap:8px;margin-top:10px;">
            ${canEdit ? `<a href="#/fleet/edit/${encodeURIComponent(v.id)}" class="btn btn-primary btn-sm">${escapeHTML(L('Edit Vehicle Details', 'वाहन विवरण संपादित करें'))}</a>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-open-ops="${escapeHTML(v.id)}">${escapeHTML(L('Update Status / Dates', 'स्थिति / तिथियां अपडेट करें'))}</button>
            ${canDelete ? `<button type="button" class="btn btn-danger-outline btn-sm" data-delete-vehicle="${escapeHTML(v.id)}">${escapeHTML(L('Delete / Condemn Vehicle', 'वाहन हटाएं / कंडम करें'))}</button>` : ''}
          </div>
        </aside>

        <div>
          <div class="profile-tabs-bar" role="tablist" aria-label="${escapeHTML(L('Vehicle Profile Sections', 'वाहन प्रोफ़ाइल अनुभाग'))}">
            <button type="button" role="tab" aria-selected="${tab === 'overview'}" class="profile-tab-btn ${tab === 'overview' ? 'active' : ''}" data-vp-tab="overview">${escapeHTML(L('Overview & Photos', 'विवरण एवं फ़ोटो'))}</button>
            <button type="button" role="tab" aria-selected="${tab === 'allocation'}" class="profile-tab-btn ${tab === 'allocation' ? 'active' : ''}" data-vp-tab="allocation">${escapeHTML(L('Allocation & Driver', 'तैनाती एवं चालक'))}</button>
            <button type="button" role="tab" aria-selected="${tab === 'maintenance'}" class="profile-tab-btn ${tab === 'maintenance' ? 'active' : ''}" data-vp-tab="maintenance">${escapeHTML(L('Maintenance History', 'मरम्मत इतिहास'))}</button>
            <button type="button" role="tab" aria-selected="${tab === 'mileage'}" class="profile-tab-btn ${tab === 'mileage' ? 'active' : ''}" data-vp-tab="mileage">
              ${escapeHTML(L('Mileage Comparison', 'माइलेज तुलना'))} ${mil.isPoorPerforming ? `<span style="background:#dc2626;color:#fff;font-size:0.64rem;padding:1px 6px;border-radius:999px;">${escapeHTML(L('ALERT', 'अलर्ट'))}</span>` : ''}
            </button>
          </div>
          ${tab === 'allocation' ? allocationTab : tab === 'maintenance' ? maintenanceTab : tab === 'mileage' ? mileageTab : overviewTab}
        </div>
      </div>
    `;
  }

  // ==================== PAGE 3: STEP-BY-STEP ADD / EDIT VEHICLE (/fleet/add) ====================
  function initFormDraft(vehicleId = null) {
    const v = vehicleId ? store.getVehicleById(vehicleId) : null;
    const plusDays = (n) => addDaysISO(new Date(), n);

    if (v) {
      pageState.formDraft = {
        id: v.id,
        regNo: v.regNo,
        callSign: v.callSign,
        make: v.make,
        model: v.model,
        year: v.year,
        department: v.department,
        vehicleType: v.vehicleType,
        fuelType: v.fuelType,
        engineCC: v.engineCC || '1999 cc',
        seating: v.seating || '5',
        status: v.status,
        odometer: v.odometer,
        unit: v.unit,
        chassisNo: v.chassisNo,
        driverName: v.driverName,
        driverPNO: v.driverPNO,
        driverMobile: v.driverMobile || '',
        originalMileage: v.originalMileage,
        currentMileage: v.currentMileage,
        mileageThresholdPct: v.mileageThresholdPct || 20,
        serviceExpiry: v.documents.serviceExpiry || '',
        rcExpiry: v.documents.rcExpiry || '',
        fitnessExpiry: v.documents.fitnessExpiry || '',
        pucExpiry: v.documents.pucExpiry || ''
      };
      ui.resetDraftFormPhotos(v.photos);
    } else {
      pageState.formDraft = {
        id: '',
        regNo: '',
        callSign: '',
        make: 'Mahindra',
        model: 'Scorpio Classic Patrol',
        year: 2025,
        department: 'Civil Police',
        vehicleType: 'Medium',
        fuelType: 'Diesel',
        engineCC: '2184 cc',
        seating: '7',
        status: 'Active',
        odometer: 1200,
        unit: UNITS['Civil Police'][0],
        chassisNo: '',
        driverName: '',
        driverPNO: '',
        driverMobile: '',
        originalMileage: 14.0,
        currentMileage: 13.5,
        mileageThresholdPct: 20,
        serviceExpiry: plusDays(90),
        rcExpiry: plusDays(730),
        fitnessExpiry: plusDays(365),
        pucExpiry: plusDays(180)
      };
      ui.resetDraftFormPhotos(null);
    }
    pageState.formStep = 1;
  }

  function renderVehicleFormPage(vehicleId = null) {
    const isEdit = Boolean(vehicleId);
    if (isEdit && store.state.syncStatus && store.state.syncStatus.syncing && !store.getVehicleById(vehicleId)) {
      return renderSyncSkeletonHTML(
        L('Loading Vehicle Details...', 'वाहन विवरण लोड हो रहे हैं...'),
        L('Syncing vehicle record before opening editor.', 'एडिटर खोलने से पहले वाहन रिकॉर्ड सिंक किया जा रहा है।')
      );
    }
    if (isEdit && !store.getVehicleById(vehicleId)) {
      return `
        <div class="page-card" style="text-align:center;padding:42px;">
          <h2>${escapeHTML(L('Vehicle Not Found', 'वाहन नहीं मिला'))}</h2>
          <p style="color:#64748b;">${escapeHTML(L('The vehicle you tried to edit could not be found in the fleet registry.', 'जिसे आप संपादित करना चाहते थे वह वाहन सूची में नहीं मिला।'))}</p>
          <a href="#/fleet" class="btn btn-primary btn-sm">&larr; ${escapeHTML(L('Back to Fleet Directory', 'वाहन सूची पर वापस जाएं'))}</a>
        </div>
      `;
    }
    const d = pageState.formDraft;
    const step = pageState.formStep;
    const unitOptions = UNITS[d.department] || UNITS['Civil Police'];

    const steps = [
      { n: 1, label: L('Vehicle Identification', 'वाहन पहचान') },
      { n: 2, label: L('Allocation & Driver', 'तैनाती एवं चालक') },
      { n: 3, label: L('Compliance & Mileage', 'दस्तावेज़ एवं माइलेज') },
      { n: 4, label: L('Condition Photos', 'स्थिति फ़ोटो') }
    ];

    return `
      <div style="margin-bottom:14px;">
        <a href="${isEdit ? `#/fleet/${encodeURIComponent(vehicleId)}` : '#/fleet'}" class="btn btn-outline btn-sm">&larr; ${escapeHTML(L('Cancel & Back', 'रद्द करें और वापस जाएं'))}</a>
      </div>

      <div class="wizard-steps-bar">
        ${steps
          .map(
            (s) => `
          <button type="button" class="wizard-step-pill ${step === s.n ? 'active' : ''}" data-wizard-step="${s.n}">
            <span class="wizard-step-num">${s.n}</span>
            <span>${escapeHTML(s.label)}</span>
          </button>
        `
          )
          .join('')}
      </div>

      <form id="vehicle-wizard-form" class="page-card" data-mode="${isEdit ? 'edit' : 'add'}" data-vehicle-id="${escapeHTML(vehicleId || '')}" novalidate>
        <div class="${step === 1 ? '' : 'hidden'}">
          <div class="page-card-head"><h2>${escapeHTML(L('Step 1: Vehicle Identification & Class', 'चरण 1: वाहन पहचान एवं श्रेणी'))}</h2></div>
          <div class="form-grid-2">
            <div class="form-group"><label for="vf-regno">${escapeHTML(L('Registration Number', 'रजिस्ट्रेशन नंबर'))}</label><input type="text" id="vf-regno" value="${escapeHTML(d.regNo)}" placeholder="UP-42-G-XXXX" ${isEdit ? 'readonly' : 'required'} /></div>
            <div class="form-group"><label for="vf-callsign">${escapeHTML(L('Call Sign / Fleet Code', 'कॉल साइन / फ्लीट कोड'))}</label><input type="text" id="vf-callsign" value="${escapeHTML(d.callSign)}" placeholder="${escapeHTML(L('e.g., PRV-0999', 'जैसे PRV-0999'))}" required /></div>
            <div class="form-group"><label for="vf-make">${escapeHTML(L('Vehicle Make / Brand', 'वाहन निर्माता / ब्रांड'))}</label><input type="text" id="vf-make" value="${escapeHTML(d.make)}" required /></div>
            <div class="form-group"><label for="vf-model">${escapeHTML(L('Vehicle Model', 'मॉडल'))}</label><input type="text" id="vf-model" value="${escapeHTML(d.model)}" required /></div>
            <div class="form-group"><label for="vf-year">${escapeHTML(L('Manufacturing Year', 'निर्माण वर्ष'))}</label><input type="number" id="vf-year" min="2000" max="2035" value="${d.year}" required /></div>
            <div class="form-group">
              <label for="vf-dept">${escapeHTML(L('Department', 'विभाग'))}</label>
              <select id="vf-dept">${DEPARTMENTS.map((dep) => `<option value="${escapeHTML(dep)}" ${d.department === dep ? 'selected' : ''}>${escapeHTML(tDept(dep))}</option>`).join('')}</select>
            </div>
            <div class="form-group">
              <label for="vf-type">${escapeHTML(L('Category', 'वाहन श्रेणी'))}</label>
              <select id="vf-type">${VEHICLE_TYPES.map((t) => `<option value="${escapeHTML(t)}" ${d.vehicleType === t ? 'selected' : ''}>${escapeHTML(tType(t))}</option>`).join('')}</select>
            </div>
            <div class="form-group">
              <label for="vf-fuel">${escapeHTML(L('Fuel Type', 'ईंधन प्रकार'))}</label>
              <select id="vf-fuel">
                ${FUEL_TYPES.map((fl) => `<option value="${fl}" ${(d.fuelType === 'Diesel' ? 'Diesel' : 'Petrol') === fl ? 'selected' : ''}>${escapeHTML(tFuel(fl))}</option>`).join('')}
              </select>
            </div>
            <div class="form-group"><label for="vf-cc">${escapeHTML(L('Engine Capacity (CC)', 'इंजन क्षमता (CC)'))}</label><input type="text" id="vf-cc" value="${escapeHTML(d.engineCC || '1999 cc')}" placeholder="${escapeHTML(L('e.g., 2184 cc', 'जैसे 2184 cc'))}" /></div>
            <div class="form-group"><label for="vf-seating">${escapeHTML(L('Seating Capacity', 'बैठने की क्षमता'))}</label><input type="text" id="vf-seating" value="${escapeHTML(d.seating || '5')}" placeholder="${escapeHTML(L('e.g., 7', 'जैसे 7'))}" /></div>
          </div>
        </div>

        <div class="${step === 2 ? '' : 'hidden'}">
          <div class="page-card-head"><h2>${escapeHTML(L('Step 2: Current Allocation & Assigned Driver', 'चरण 2: वर्तमान तैनाती एवं आवंटित चालक'))}</h2></div>
          <div class="form-grid-2">
            <div class="form-group">
              <label for="vf-unit">${escapeHTML(L('Current Allocation (Police Station / Chowki / Officer)', 'वर्तमान तैनाती (थाना / चौकी / अधिकारी)'))}</label>
              <input type="text" id="vf-unit" list="vf-unit-list" value="${escapeHTML(d.unit)}" required />
              <datalist id="vf-unit-list">${unitOptions.map((u) => `<option value="${escapeHTML(u)}"></option>`).join('')}</datalist>
            </div>
            <div class="form-group"><label for="vf-odometer">${escapeHTML(L('Current Odometer Reading (Total KM)', 'ओडोमीटर (कुल किमी)'))}</label><input type="number" id="vf-odometer" min="0" value="${d.odometer}" required /></div>
            <div class="form-group"><label for="vf-driver">${escapeHTML(L('Assigned Driver Name', 'आवंटित चालक का नाम'))}</label><input type="text" id="vf-driver" value="${escapeHTML(d.driverName)}" placeholder="${escapeHTML(L('e.g., HC Rajendra Singh', 'जैसे HC राजेन्द्र सिंह'))}" required /></div>
            <div class="form-group"><label for="vf-pno">${escapeHTML(L('Badge / PNO Number', 'बैज / PNO नंबर'))}</label><input type="text" id="vf-pno" value="${escapeHTML(d.driverPNO)}" placeholder="${escapeHTML(L('e.g., 1845210', 'जैसे 1845210'))}" required /></div>
            <div class="form-group"><label for="vf-mobile">${escapeHTML(L('Driver Mobile Number', 'चालक मोबाइल नंबर'))}</label><input type="tel" id="vf-mobile" value="${escapeHTML(d.driverMobile)}" placeholder="+91 94544 XXXXX" required /></div>
            <div class="form-group"><label for="vf-chassis">${escapeHTML(L('Chassis / VIN (Optional)', 'चेसिस / VIN (वैकल्पिक)'))}</label><input type="text" id="vf-chassis" value="${escapeHTML(d.chassisNo)}" placeholder="${escapeHTML(L('Auto-generated if blank', 'खाली रखने पर स्वतः बनेगा'))}" /></div>
          </div>
        </div>

        <div class="${step === 3 ? '' : 'hidden'}">
          <div class="page-card-head"><h2>${escapeHTML(L('Step 3: Compliance Dates & Mileage Baseline', 'चरण 3: दस्तावेज़ तिथियां एवं माइलेज आधार'))}</h2></div>
          ${(() => {
            const milEval = evaluateMileage(d);
            const uLbl = L('km/L', 'किमी/ली.');
            return `
          <div class="form-grid-2">
            <div class="form-group"><label for="vf-orig-mil">${escapeHTML(L('Original Mileage When New', 'नया होने पर मूल माइलेज'))} (<span data-mil-unit>${escapeHTML(uLbl)}</span>)</label><input type="number" step="0.1" min="0.5" id="vf-orig-mil" value="${d.originalMileage}" required /></div>
            <div class="form-group"><label for="vf-curr-mil">${escapeHTML(L('Current Tested Mileage', 'वर्तमान परीक्षित माइलेज'))} (<span data-mil-unit>${escapeHTML(uLbl)}</span>)</label><input type="number" step="0.1" min="0.1" id="vf-curr-mil" value="${d.currentMileage}" required /></div>
            <div class="form-group">
              <div class="form-label-row">
                <label for="vf-drop-pct">${escapeHTML(L('Mileage Drop / Variance (%)', 'माइलेज गिरावट / अंतर (%)'))}</label>
                <span id="vf-mil-status-pill" class="date-days-pill ${milEval.isPoorPerforming ? 'is-exp' : 'is-ok'}">${escapeHTML(milEval.isPoorPerforming ? L('High Fuel Alert', 'अधिक ईंधन अलर्ट') : L('Normal', 'सामान्य'))} • ${escapeHTML(L('Floor', 'न्यूनतम'))} ${milEval.minAcceptable} <span data-mil-unit>${escapeHTML(uLbl)}</span></span>
              </div>
              <input type="text" id="vf-drop-pct" class="live-calc-input ${milEval.isPoorPerforming ? 'is-alert' : 'is-ok'}" value="${escapeHTML(milEval.varianceLabel)}" readonly tabindex="-1" />
              <input type="hidden" id="vf-threshold" value="${d.mileageThresholdPct || 20}" />
            </div>
            <div class="form-group">
              <label for="vf-status">${escapeHTML(L('Operational Status', 'परिचालन स्थिति'))}</label>
              <select id="vf-status">
                ${['Active', 'Under Maintenance', 'Reserve'].map((s) => `<option value="${s}" ${d.status === s ? 'selected' : ''}>${escapeHTML(tStatus(s))}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">${ui.dateLabelWithPill('vf-svc', L('Next Servicing Due', 'अगली सर्विसिंग तिथि'), d.serviceExpiry)}<input type="date" id="vf-svc" data-live-date-pill value="${escapeHTML(d.serviceExpiry)}" required /></div>
            <div class="form-group">${ui.dateLabelWithPill('vf-puc', L('PUC Certificate Expiry', 'PUC प्रमाणपत्र समाप्ति'), d.pucExpiry)}<input type="date" id="vf-puc" data-live-date-pill value="${escapeHTML(d.pucExpiry)}" required /></div>
            <div class="form-group">${ui.dateLabelWithPill('vf-fit', L('Fitness Certificate Expiry', 'फिटनेस प्रमाणपत्र समाप्ति'), d.fitnessExpiry)}<input type="date" id="vf-fit" data-live-date-pill value="${escapeHTML(d.fitnessExpiry)}" required /></div>
            <div class="form-group">${ui.dateLabelWithPill('vf-rc', L('RC Validity Date', 'RC वैधता तिथि'), d.rcExpiry)}<input type="date" id="vf-rc" data-live-date-pill value="${escapeHTML(d.rcExpiry)}" required /></div>
          </div>`;
          })()}
        </div>

        <div class="${step === 4 ? '' : 'hidden'}">
          <div class="page-card-head"><h2>${escapeHTML(L('Step 4: Condition Photos (Engine • Interior • Exterior)', 'चरण 4: स्थिति फ़ोटो (इंजन • इंटीरियर • एक्सटीरियर)'))}</h2></div>
          <div id="form-photo-cards-wrap">
            ${ui.renderConditionPhotoCards(ui.getDraftFormPhotos(), { mode: 'form', vehicleId: vehicleId || '', canUpload: true })}
          </div>
        </div>

        <div class="modal-actions-bar" style="justify-content:space-between;">
          <div>
            ${step > 1 ? `<button type="button" class="btn btn-outline" data-wizard-step="${step - 1}">&larr; ${escapeHTML(L('Previous Step', 'पिछला चरण'))}</button>` : ''}
          </div>
          <div style="display:flex;gap:10px;">
            ${step < 4 ? `<button type="button" class="btn btn-primary" data-wizard-step="${step + 1}">${escapeHTML(L('Next Step', 'अगला चरण'))} &rarr;</button>` : ''}
            <button type="submit" class="btn btn-gold">${escapeHTML(isEdit ? L('Save Vehicle Changes', 'वाहन बदलाव सहेजें') : L('Register Vehicle in Fleet', 'वाहन सूची में दर्ज करें'))}</button>
          </div>
        </div>
      </form>
    `;
  }

  // ==================== PAGE 4: MAINTENANCE & REPAIRS (/maintenance) ====================
  function renderMaintenancePage() {
    if (store.state.syncStatus && store.state.syncStatus.syncing && store.state.vehicles.length === 0) {
      return renderSyncSkeletonHTML(
        L('Loading Maintenance & Repairs...', 'मरम्मत एवं सर्विसिंग लोड हो रही है...'),
        L('Fetching workshop job cards, repair bills, and 5-year spend ledger.', 'वर्कशॉप जॉब कार्ड, मरम्मत बिल और 5-वर्षीय खर्च खाता प्राप्त किया जा रहा है।')
      );
    }
    const vehicles = store.state.vehicles;
    const selectedV = (pageState.maintSelectedVehicleId && store.getVehicleById(pageState.maintSelectedVehicleId)) || vehicles[0];
    const poorVehicles = vehicles.filter((v) => evaluateMileage(v).isPoorPerforming);
    const inWorkshopVehicles = vehicles.filter(
      (v) => v.status === 'Under Maintenance' || (v.maintenanceHistory || []).some((j) => j.state === 'In Progress')
    );
    const canLogMaint = store.can('logMaintenance');
    const fiveYearsAgoISO = addDaysISO(new Date(), -365 * 5);
    let total5YrSpend = 0;
    let totalJobs = 0;
    vehicles.forEach((v) => {
      (v.maintenanceHistory || []).forEach((j) => {
        const c = Number(j.cost) || 0;
        if (!j.date || j.date >= fiveYearsAgoISO) total5YrSpend += c;
        totalJobs += 1;
      });
    });
    const avgPerVehicle = vehicles.length ? Math.round(total5YrSpend / vehicles.length) : 0;

    return `
      <div class="expense-kpi-grid" style="margin-bottom:20px;">
        <div class="expense-kpi-card"><span>${escapeHTML(L('5-Yr Fleet Repair Spend', '5-वर्षीय फ्लीट मरम्मत खर्च'))}</span><strong>₹${formatNumber(total5YrSpend)}</strong><div style="font-size:0.72rem;color:#475569;margin-top:2px;">${escapeHTML(L('Avg', 'औसत'))} ₹${formatNumber(avgPerVehicle)} / ${escapeHTML(L('vehicle', 'वाहन'))}</div></div>
        <div class="expense-kpi-card"><span>${escapeHTML(L('Total Logged Job Cards', 'कुल दर्ज जॉब कार्ड'))}</span><strong>${totalJobs}</strong></div>
        <div class="expense-kpi-card" style="background:#fffbeb;border-color:#fde68a;"><span>${escapeHTML(L('Workshop Queue', 'वर्कशॉप कतार'))}</span><strong style="color:#b45309;">${inWorkshopVehicles.length} ${escapeHTML(L('Vehicles', 'वाहन'))}</strong></div>
        <div class="expense-kpi-card" style="background:#fef2f2;border-color:#fca5a5;">
          <span>${escapeHTML(L('Poor Mileage / High Fuel', 'कमज़ोर माइलेज / अधिक ईंधन'))}</span><strong style="color:#dc2626;">${poorVehicles.length} ${escapeHTML(L('Flagged', 'चिह्नित'))}</strong>
        </div>
      </div>

      <div class="dashboard-split-grid" style="margin-top:0;">
        <section class="page-card">
          <div class="page-card-head">
            <h2>${escapeHTML(L('Log Job Card & 5-Year History', 'जॉब कार्ड दर्ज करें और 5-वर्षीय इतिहास'))}</h2>
            <select id="maint-page-vehicle-select" class="mt-select mt-select-sm" ${vehicles.length === 0 ? 'disabled' : ''}>
              ${
                vehicles.length === 0
                  ? `<option value="">${escapeHTML(L('No vehicles registered', 'कोई वाहन पंजीकृत नहीं'))}</option>`
                  : vehicles.map((v) => `<option value="${escapeHTML(v.id)}" ${selectedV && v.id === selectedV.id ? 'selected' : ''}>${escapeHTML(v.regNo)} — ${escapeHTML(v.fullName)}</option>`).join('')
              }
            </select>
          </div>
          ${selectedV ? ui.renderExpenseHistoryPanel(selectedV, pageState.maintExpenseYear, canLogMaint, { hideHeading: true }) : `<div style="padding:18px;color:#64748b;text-align:center;">${escapeHTML(L('No vehicles available in registry.', 'वाहन सूची में कोई वाहन उपलब्ध नहीं है।'))}</div>`}
        </section>

        <div style="display:grid;gap:18px;align-content:start;">
          <section class="page-card">
            <div class="page-card-head">
              <h2>${escapeHTML(L('Active Workshop Queue', 'सक्रिय वर्कशॉप कतार'))} (${inWorkshopVehicles.length})</h2>
            </div>
            <div class="timeline-list" style="max-height:320px;overflow-y:auto;">
              ${
                inWorkshopVehicles.length === 0
                  ? `<div class="timeline-item" style="color:#15803d;font-weight:600;">${escapeHTML(L('No vehicles currently in workshop or with open job cards.', 'वर्तमान में कोई वाहन वर्कशॉप में या खुले जॉब कार्ड पर नहीं है।'))}</div>`
                  : inWorkshopVehicles
                      .map((v) => {
                        const openJob = (v.maintenanceHistory || []).find((j) => j.state === 'In Progress');
                        return `
                  <div class="timeline-item" style="border-left-color:#d97706;background:#fffbeb;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                    <div>
                      <div><span class="reg-plate" style="margin-right:6px;">${escapeHTML(v.regNo)}</span><strong>${escapeHTML(v.fullName)}</strong></div>
                      <div style="font-size:0.75rem;color:#475569;margin-top:3px;">
                        ${escapeHTML(v.unit)} • ${openJob ? `${escapeHTML(openJob.id)}: ${escapeHTML(openJob.work)}` : escapeHTML(L('Status: Under Maintenance', 'स्थिति: मरम्मत में'))}
                      </div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      ${openJob && canLogMaint ? `<button type="button" class="btn btn-primary btn-xs" data-complete-job="${escapeHTML(v.id)}:${escapeHTML(openJob.id)}">${escapeHTML(L('Complete', 'पूर्ण करें'))}</button>` : ''}
                      ${openJob ? `<button type="button" class="btn btn-outline btn-xs" data-print-job="${escapeHTML(v.id)}:${escapeHTML(openJob.id)}">${escapeHTML(L('Print Card', 'कार्ड प्रिंट'))}</button>` : ''}
                      <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-outline btn-xs">${escapeHTML(L('Profile', 'प्रोफ़ाइल'))}</a>
                    </div>
                  </div>
                `;
                      })
                      .join('')
              }
            </div>
          </section>

          <section class="page-card">
            <div class="page-card-head">
              <h2>${escapeHTML(L('Poor Performing / High Fuel Vehicles', 'कमज़ोर माइलेज / अधिक ईंधन वाहन'))} (${poorVehicles.length})</h2>
            </div>
            <div class="timeline-list" style="max-height:320px;overflow-y:auto;">
              ${
                poorVehicles.length === 0
                  ? `<div class="timeline-item" style="color:#15803d;font-weight:600;">${escapeHTML(L('All vehicles are operating within expected mileage limits.', 'सभी वाहन अपेक्षित माइलेज सीमा के भीतर कार्य कर रहे हैं।'))}</div>`
                  : poorVehicles
                      .map((v) => {
                        const mil = evaluateMileage(v);
                        return `
                  <div class="timeline-item" style="border-left-color:#dc2626;background:#fff5f5;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                    <div>
                      <div><span class="reg-plate" style="margin-right:6px;">${escapeHTML(v.regNo)}</span><strong>${escapeHTML(v.fullName)}</strong></div>
                      <div style="font-size:0.76rem;color:#b91c1c;font-weight:700;margin-top:3px;">
                        ${escapeHTML(L('Current:', 'वर्तमान:'))} ${mil.current} ${escapeHTML(L('vs Original:', 'बनाम मूल:'))} ${mil.original} ${escapeHTML(L('km/L', 'किमी/ली.'))} (-${mil.dropPct}% ${escapeHTML(L('drop', 'गिरावट'))})
                      </div>
                    </div>
                    <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-xs">${escapeHTML(L('Inspect', 'जांचें'))}</a>
                  </div>
                `;
                      })
                      .join('')
              }
            </div>
          </section>
        </div>
      </div>
    `;
  }

  // ==================== PAGE 5: FUEL & LOGBOOK (/fuel) ====================
  function getVehiclePrevOdo(v) {
    if (!v) return 0;
    const logs = Array.isArray(v.fuelLogs) ? v.fuelLogs : [];
    return logs.length > 0 ? Math.max(Number(v.odometer) || 0, ...logs.map((f) => Number(f.odometer) || 0)) : Number(v.odometer) || 0;
  }

  function renderFuelLedgerListHTML(allFuelRows) {
    const q = String(pageState.fuelSearch || '').trim().toLowerCase();
    const dept = pageState.fuelFilterDept || 'all';
    const status = pageState.fuelFilterStatus || 'all';
    const canDeleteFuel = store.can('deleteVehicle');

    const filtered = allFuelRows.filter(({ vehicle: v, log: l }) => {
      if (dept !== 'all' && v.department !== dept) return false;
      if (status !== 'all' && l.reconciliationStatus !== status) return false;
      if (q) {
        const hay = `${v.regNo} ${v.fullName} ${v.unit} ${l.slipNo} ${l.notes} ${l.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      return `<div class="timeline-item" style="color:#64748b;text-align:center;">${escapeHTML(L('No fuel logbook entries match your filters.', 'फ़िल्टर से मेल खाने वाली कोई ईंधन लॉगबुक एंट्री नहीं मिली।'))}</div>`;
    }
    const perPage = 25;
    const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
    const currentPage = Math.min(Math.max(1, Number(pageState.fuelPage) || 1), totalPages);
    pageState.fuelPage = currentPage;
    const startIdx = (currentPage - 1) * perPage;
    const pageRows = filtered.slice(startIdx, startIdx + perPage);

    const rowsHTML = pageRows
      .map(({ vehicle: v, log: l }) => {
        const isDisc = l.reconciliationStatus === 'Discrepancy';
        const isMin = l.reconciliationStatus === 'Minor Variance';
        const badgeCls = isDisc ? 'fuel-status-discrepancy' : isMin ? 'fuel-status-minor' : 'fuel-status-verified';
        const cardCls = isDisc ? 'is-discrepancy' : isMin ? 'is-minor' : '';
        return `
          <div class="fuel-log-card ${cardCls}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <div>
                <span class="reg-plate" style="margin-right:6px;">${escapeHTML(v.regNo)}</span>
                <strong>${escapeHTML(l.slipNo)}</strong> • ${escapeHTML(l.date)}
                <span class="fuel-status-badge ${badgeCls}" style="margin-left:6px;">${escapeHTML(tFuelStatus(l.reconciliationStatus))}</span>
              </div>
              <div style="font-size:0.76rem;margin-top:3px;">${l.liters} ${escapeHTML(L('L', 'ली.'))} • ${formatNumber(l.prevOdometer)} &rarr; ${formatNumber(l.odometer)} ${escapeHTML(L('km', 'किमी'))} (${l.distance} ${escapeHTML(L('km', 'किमी'))} @ <strong>${l.efficiency} ${escapeHTML(L('km/L', 'किमी/ली.'))}</strong>)</div>
              <div style="font-size:0.73rem;color:${isDisc ? '#b91c1c' : '#475569'};font-weight:${isDisc ? '700' : '500'};">${escapeHTML(global.MTData && global.MTData.formatFuelReason ? global.MTData.formatFuelReason(l) : l.reason)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${canDeleteFuel ? `<button type="button" class="btn btn-outline btn-xs" data-edit-fuel="${escapeHTML(v.id)}:${escapeHTML(l.id)}">${escapeHTML(L('Edit', 'संपादित'))}</button><button type="button" class="btn btn-danger-outline btn-xs" data-del-fuel="${escapeHTML(v.id)}:${escapeHTML(l.id)}">${escapeHTML(L('Del', 'हटाएं'))}</button>` : ''}
              <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-xs">${escapeHTML(L('Profile', 'प्रोफ़ाइल'))}</a>
            </div>
          </div>
        `;
      })
      .join('');

    if (totalPages <= 1) return rowsHTML;
    return `${rowsHTML}
      <div class="pagination-bar" style="margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="font-size:0.75rem;color:#475569;">${escapeHTML(L(`Showing ${startIdx + 1}–${startIdx + pageRows.length} of ${filtered.length} entries`, `${filtered.length} में से ${startIdx + 1}–${startIdx + pageRows.length} प्रविष्टियां`))}</span>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-outline btn-xs" data-fuel-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''}>&larr; ${escapeHTML(L('Prev', 'पिछला'))}</button>
          <span style="font-size:0.75rem;font-weight:700;color:#0b1f3a;align-self:center;">${escapeHTML(L('Page', 'पृष्ठ'))} ${currentPage} / ${totalPages}</span>
          <button type="button" class="btn btn-outline btn-xs" data-fuel-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''}>${escapeHTML(L('Next', 'अगला'))} &rarr;</button>
        </div>
      </div>`;
  }

  function renderFuelPage() {
    if (store.state.syncStatus && store.state.syncStatus.syncing && store.state.vehicles.length === 0) {
      return renderSyncSkeletonHTML(
        L('Loading Fuel & Logbook...', 'ईंधन एवं लॉगबुक लोड हो रही है...'),
        L('Fetching fuel issue slips, odometer readings, and reconciliation flags.', 'ईंधन पर्ची, ओडोमीटर रीडिंग और मिलान संकेत प्राप्त किए जा रहे हैं।')
      );
    }
    const vehicles = store.state.vehicles;
    const summary = store.getFuelReconciliationSummary();
    const targetV = (pageState.fuelSelectedVehicleId && store.getVehicleById(pageState.fuelSelectedVehicleId)) || vehicles[0];
    const targetPrevOdo = getVehiclePrevOdo(targetV);
    const todayISO = getISTDateISO(new Date());

    const allFuelRows = [];
    vehicles.forEach((v) => {
      (v.fuelLogs || []).forEach((log) => allFuelRows.push({ vehicle: v, log }));
    });
    allFuelRows.sort((a, b) => String(b.log.date || '').localeCompare(String(a.log.date || '')) || (Number(b.log.odometer) || 0) - (Number(a.log.odometer) || 0));

    return `
      <div class="expense-kpi-grid" style="margin-bottom:20px;">
        <div class="expense-kpi-card"><span>${escapeHTML(L('Total Fuel Logs', 'कुल ईंधन लॉग'))}</span><strong>${summary.totalLogs} (${summary.totalLiters} ${escapeHTML(L('L', 'ली.'))})</strong></div>
        <div class="expense-kpi-card"><span>${escapeHTML(L('Verified Normal Runs', 'सत्यापित सामान्य प्रविष्टियां'))}</span><strong style="color:#15803d;">${summary.verifiedCount}</strong></div>
        <div class="expense-kpi-card"><span>${escapeHTML(L('Minor Variances', 'मामूली अंतर'))}</span><strong style="color:#b45309;">${summary.minorCount}</strong></div>
        <div class="expense-kpi-card" style="background:#fef2f2;border-color:#fca5a5;"><span>${escapeHTML(L('Flagged Discrepancies', 'चिह्नित विसंगतियां'))}</span><strong style="color:#dc2626;">${summary.discrepancyCount}</strong></div>
      </div>

      <div class="dashboard-split-grid" style="margin-top:0;">
        <section class="page-card">
          <div class="page-card-head"><h2>${escapeHTML(L('New Fuel Issue & Odometer Reconciliation', 'नया ईंधन जारी एवं ओडोमीटर मिलान'))}</h2></div>
          ${
            targetV
              ? `<form id="fleet-fuel-form">
                  <div class="form-group">
                    <label for="ffl-vehicle">${escapeHTML(L('Select Vehicle', 'वाहन चुनें'))}</label>
                    <select id="ffl-vehicle" required>
                      ${vehicles.map((v) => `<option value="${escapeHTML(v.id)}" ${v.id === targetV.id ? 'selected' : ''}>${escapeHTML(v.regNo)} — ${escapeHTML(v.fullName)} (${escapeHTML(L('Prev:', 'पिछला:'))} ${formatNumber(getVehiclePrevOdo(v))} ${escapeHTML(L('km', 'किमी'))})</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-grid-2">
                    <div class="form-group"><label for="ffl-date">${escapeHTML(L('Issue Date', 'जारी करने की तिथि'))}</label><input type="date" id="ffl-date" value="${todayISO}" required /></div>
                    <div class="form-group"><label for="ffl-liters">${escapeHTML(L('Fuel Issued (Liters)', 'जारी ईंधन (लीटर में)'))}</label><input type="number" step="0.1" min="0.5" id="ffl-liters" placeholder="${escapeHTML(L('e.g., 35', 'जैसे 35'))}" required /></div>
                    <div class="form-group"><label for="ffl-odo">${escapeHTML(L('New Odometer', 'नया ओडोमीटर'))} (${escapeHTML(L('Prev:', 'पिछला:'))} <span id="ffl-prev-odo">${formatNumber(targetPrevOdo)}</span> ${escapeHTML(L('km', 'किमी'))})</label><input type="number" min="${targetPrevOdo + 1}" id="ffl-odo" placeholder="${escapeHTML(L(`Above ${targetPrevOdo} km`, `${targetPrevOdo} किमी से अधिक`))}" required /></div>
                    <div class="form-group"><label for="ffl-slip">${escapeHTML(L('Fuel Slip Ref', 'ईंधन पर्ची संख्या'))}</label><input type="text" id="ffl-slip" placeholder="${escapeHTML(L('e.g., SLIP-8842', 'जैसे SLIP-8842'))}" /></div>
                  </div>
                  <div class="form-group"><label for="ffl-notes">${escapeHTML(L('Duty / Remarks', 'ड्यूटी / टिप्पणी'))}</label><input type="text" id="ffl-notes" placeholder="${escapeHTML(L('e.g., Sector patrol duty', 'जैसे सेक्टर गश्त ड्यूटी'))}" /></div>
                  <div id="ffl-live-preview" class="hidden live-calc-strip" style="margin-bottom:12px;"></div>
                  <button type="submit" class="btn btn-gold btn-block">${escapeHTML(L('Reconcile & Record Fuel Entry', 'मिलान करें और ईंधन प्रविष्टि दर्ज करें'))}</button>
                </form>`
              : `<div style="padding:18px;color:#64748b;text-align:center;">${escapeHTML(L('No vehicles registered in fleet yet.', 'अभी फ्लीट में कोई वाहन पंजीकृत नहीं है।'))}</div>`
          }
        </section>

        <section class="page-card">
          <div class="page-card-head">
            <h2>${escapeHTML(L('Fleet Fuel Logbook', 'फ्लीट ईंधन लॉगबुक'))} (${allFuelRows.length})</h2>
            ${allFuelRows.length > 0 && store.can('exportData') ? `<button type="button" id="fuel-export-csv-btn" class="btn btn-outline btn-xs">${escapeHTML(L('Export Fuel CSV', 'ईंधन CSV एक्सपोर्ट'))}</button>` : ''}
          </div>
          <div class="form-grid-3" style="gap:8px;margin-bottom:12px;">
            <select id="fuel-filter-dept" class="mt-select mt-select-sm">
              <option value="all" ${pageState.fuelFilterDept === 'all' ? 'selected' : ''}>${escapeHTML(L('All Depts', 'सभी विभाग'))}</option>
              ${DEPARTMENTS.map((d) => `<option value="${escapeHTML(d)}" ${pageState.fuelFilterDept === d ? 'selected' : ''}>${escapeHTML(tDept(d))}</option>`).join('')}
            </select>
            <select id="fuel-filter-status" class="mt-select mt-select-sm">
              <option value="all" ${pageState.fuelFilterStatus === 'all' ? 'selected' : ''}>${escapeHTML(L('All Statuses', 'सभी स्थिति'))}</option>
              <option value="Discrepancy" ${pageState.fuelFilterStatus === 'Discrepancy' ? 'selected' : ''}>${escapeHTML(tFuelStatus('Discrepancy'))} (${summary.discrepancyCount})</option>
              <option value="Minor Variance" ${pageState.fuelFilterStatus === 'Minor Variance' ? 'selected' : ''}>${escapeHTML(tFuelStatus('Minor Variance'))} (${summary.minorCount})</option>
              <option value="Verified" ${pageState.fuelFilterStatus === 'Verified' ? 'selected' : ''}>${escapeHTML(tFuelStatus('Verified'))} (${summary.verifiedCount})</option>
            </select>
            <input type="search" id="fuel-filter-search" class="mt-select mt-select-sm" style="cursor:text;" placeholder="${escapeHTML(L('Search Reg No, Slip...', 'नंबर, पर्ची खोजें...'))}" value="${escapeHTML(pageState.fuelSearch || '')}" />
          </div>
          <div id="fuel-ledger-list" class="timeline-list" style="max-height:420px;overflow-y:auto;">
            ${renderFuelLedgerListHTML(allFuelRows)}
          </div>
        </section>
      </div>
    `;
  }

  // ==================== PAGE 6: COMPLIANCE & ALERTS (/alerts) ====================
  function renderAlertsPage() {
    if (store.state.syncStatus && store.state.syncStatus.syncing && store.state.vehicles.length === 0) {
      return renderSyncSkeletonHTML(L('Loading Compliance & Alerts...', 'दस्तावेज़ एवं अलर्ट लोड हो रहे हैं...'), L('Checking 30 / 15 / 7-day servicing, PUC, Fitness, and RC validity.', '30 / 15 / 7-दिन की सर्विसिंग, PUC, फिटनेस और RC वैधता की जांच हो रही है।'));
    }
    const { items, counts } = store.getComplianceReminders();
    const activeTier = store.state.reminderTier;
    const activeType = store.state.reminderType;
    const activeDept = pageState.alertsDept || 'all';
    const searchQ = String(pageState.alertsSearch || '').trim().toLowerCase();

    const tierFiltered = items.filter((it) => {
      if (activeTier === 'expired' && it.tier !== 'expired') return false;
      if (activeTier === '7d' && (it.daysLeft < 0 || it.daysLeft > 7)) return false;
      if (activeTier === '15d' && (it.daysLeft < 0 || it.daysLeft > 15)) return false;
      if (activeTier === '30d' && (it.daysLeft < 0 || it.daysLeft > 30)) return false;
      if (activeDept !== 'all' && it.department !== activeDept) return false;
      if (searchQ) {
        const hay = `${it.regNo} ${it.fullName} ${it.unit} ${it.docLabel}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    const catCounts = { serviceExpiry: 0, pucExpiry: 0, fitnessExpiry: 0, rcExpiry: 0 };
    tierFiltered.forEach((it) => {
      if (catCounts[it.docKey] !== undefined) catCounts[it.docKey] += 1;
    });

    const filtered = activeType === 'all' ? tierFiltered : tierFiltered.filter((it) => it.docKey === activeType);

    return `
      <div class="page-card" style="margin-bottom:18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div class="compliance-tier-pills" style="margin-top:0;">
            <button type="button" class="tier-pill-btn ${activeTier === 'all' ? 'active' : ''}" data-reminder-tier="all">${escapeHTML(L('All', 'सभी'))} (${counts.all})</button>
            <button type="button" class="tier-pill-btn tier-expired ${activeTier === 'expired' ? 'active' : ''}" data-reminder-tier="expired">${escapeHTML(L('Expired', 'समाप्त'))} (${counts.expired})</button>
            <button type="button" class="tier-pill-btn tier-7d ${activeTier === '7d' ? 'active' : ''}" data-reminder-tier="7d">&le; ${escapeHTML(L('7 Days', '7 दिन'))} (${counts['7d']})</button>
            <button type="button" class="tier-pill-btn tier-15d ${activeTier === '15d' ? 'active' : ''}" data-reminder-tier="15d">&le; ${escapeHTML(L('15 Days', '15 दिन'))} (${counts['15d']})</button>
            <button type="button" class="tier-pill-btn tier-30d ${activeTier === '30d' ? 'active' : ''}" data-reminder-tier="30d">&le; ${escapeHTML(L('30 Days', '30 दिन'))} (${counts['30d']})</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="search" id="alerts-search-input" class="mt-select mt-select-sm search-compact-input" placeholder="${escapeHTML(L('Search Reg No, Unit...', 'रजिस्ट्रेशन नंबर, थाना खोजें...'))}" value="${escapeHTML(pageState.alertsSearch || '')}" />
            <select id="alerts-dept-select" class="mt-select mt-select-sm">
              <option value="all" ${activeDept === 'all' ? 'selected' : ''}>${escapeHTML(L('All Depts', 'सभी विभाग'))}</option>
              ${DEPARTMENTS.map((d) => `<option value="${escapeHTML(d)}" ${activeDept === d ? 'selected' : ''}>${escapeHTML(tDept(d))}</option>`).join('')}
            </select>
            <select id="reminder-type-select" class="mt-select mt-select-sm">
              <option value="all" ${activeType === 'all' ? 'selected' : ''}>${escapeHTML(L('All Categories', 'सभी श्रेणियां'))} (${tierFiltered.length})</option>
              <option value="serviceExpiry" ${activeType === 'serviceExpiry' ? 'selected' : ''}>${escapeHTML(L('Servicing', 'सर्विसिंग'))} (${catCounts.serviceExpiry})</option>
              <option value="pucExpiry" ${activeType === 'pucExpiry' ? 'selected' : ''}>PUC (${catCounts.pucExpiry})</option>
              <option value="fitnessExpiry" ${activeType === 'fitnessExpiry' ? 'selected' : ''}>${escapeHTML(L('Fitness', 'फिटनेस'))} (${catCounts.fitnessExpiry})</option>
              <option value="rcExpiry" ${activeType === 'rcExpiry' ? 'selected' : ''}>RC (${catCounts.rcExpiry})</option>
            </select>
            ${filtered.length > 0 && store.can('exportData') ? `<button type="button" id="alerts-export-csv-btn" class="btn btn-outline btn-xs">${escapeHTML(L('Export CSV', 'CSV एक्सपोर्ट'))} (${filtered.length})</button>` : ''}
          </div>
        </div>
      </div>

      <div class="compliance-cards-strip">
        ${
          filtered.length === 0
            ? `<div class="page-card" style="grid-column:1 / -1;text-align:center;color:${(store.state.vehicles || []).length === 0 ? '#475569' : '#15803d'};font-weight:600;">${escapeHTML((store.state.vehicles || []).length === 0 ? L('No alerts right now — add vehicles to start tracking.', 'अभी कोई अलर्ट नहीं है — ट्रैकिंग शुरू करने के लिए वाहन जोड़ें।') : L('No compliance alerts match the selected filter.', 'चयनित फ़िल्टर से कोई दस्तावेज़ अलर्ट मेल नहीं खाता।'))}</div>`
            : filtered
                .map(
                  (it) => `
          <div class="reminder-item-card tier-${it.tier}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="reg-plate" style="font-size:0.76rem;">${escapeHTML(it.regNo)}</span>
              <span class="tier-badge tier-badge-${it.tier}">${escapeHTML(it.daysLeft < 0 ? L(`EXPIRED ${Math.abs(it.daysLeft)}D AGO`, `${Math.abs(it.daysLeft)} दिन पहले समाप्त`) : it.daysLeft === 0 ? L('DUE TODAY', 'आज देय') : L(`${it.daysLeft}D LEFT`, `${it.daysLeft} दिन शेष`))}</span>
            </div>
            <div style="font-size:0.82rem;">
              <strong>${escapeHTML(tDocLabel(it.docLabel))}</strong> • ${escapeHTML(L('Due:', 'अंतिम तिथि:'))} <strong>${escapeHTML(it.date)}</strong>
              <div style="color:#475569;font-size:0.75rem;">${escapeHTML(it.fullName)} • ${escapeHTML(tDept(it.department))} (${escapeHTML(it.unit)})</div>
            </div>
            <div style="display:flex;gap:6px;">
              <a href="#/fleet/${encodeURIComponent(it.vehicleId)}" class="btn btn-outline btn-xs" style="flex:1;">${escapeHTML(L('Profile', 'प्रोफ़ाइल'))}</a>
              <button type="button" class="btn btn-primary btn-xs" style="flex:1;" data-open-ops="${escapeHTML(it.vehicleId)}">${escapeHTML(L('Renew / Update', 'नवीनीकरण / अपडेट'))}</button>
            </div>
          </div>
        `
                )
                .join('')
        }
      </div>
    `;
  }

  // ==================== PAGE 8: REPORTS & EXPORTS (/reports) ====================
  function renderReportsPage() {
    if (store.state.syncStatus && store.state.syncStatus.syncing && store.state.vehicles.length === 0) {
      return renderSyncSkeletonHTML(L('Loading Reports & Exports...', 'रिपोर्ट एवं एक्सपोर्ट लोड हो रहा है...'), L('Preparing fleet roster, PDF dossiers, and RTC/CSV export scopes.', 'वाहन रोस्टर, PDF डोजियर और RTC/CSV एक्सपोर्ट विकल्प तैयार हो रहे हैं।'));
    }
    const vehicles = store.state.vehicles;
    const selectedV = (pageState.reportSelectedVehicleId && store.getVehicleById(pageState.reportSelectedVehicleId)) || vehicles[0];

    return `
      <div class="reports-hub-grid">
        <section class="page-card">
          <div class="page-card-head" style="margin-bottom:16px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="assets/up-police-logo.png" alt="${escapeHTML(L('Uttar Pradesh Police Emblem', 'उत्तर प्रदेश पुलिस प्रतीक चिन्ह'))}" class="up-police-logo up-police-logo-card" />
              <h2>${escapeHTML(L('Full-Fleet Official Reports', 'संपूर्ण फ्लीट आधिकारिक रिपोर्ट'))} (${vehicles.length} ${escapeHTML(L('Vehicles', 'वाहन'))})</h2>
            </div>
          </div>
          ${
            store.can('exportData')
              ? `<div style="display:grid;gap:10px;">
                  <button type="button" id="report-fleet-pdf-btn" class="btn btn-gold btn-lg">&#128196; ${escapeHTML(L('Download Full Fleet Audit Report (PDF)', 'संपूर्ण फ्लीट ऑडिट रिपोर्ट डाउनलोड (PDF)'))}</button>
                  <button type="button" id="report-fleet-csv-btn" class="btn btn-primary btn-lg">&#128202; ${escapeHTML(L('Download Structured RTC / Excel (CSV)', 'RTC / Excel रजिस्टर डाउनलोड (CSV)'))}</button>
                  <button type="button" id="report-alerts-csv-btn" class="btn btn-outline btn-sm">&#9888; ${escapeHTML(L('Export Active Compliance Alerts (CSV)', 'सक्रिय दस्तावेज़ अलर्ट एक्सपोर्ट (CSV)'))}</button>
                  <button type="button" id="report-fuel-csv-btn" class="btn btn-outline btn-sm">&#9981; ${escapeHTML(L('Export Complete Fuel Ledger (CSV)', 'संपूर्ण ईंधन खाता एक्सपोर्ट (CSV)'))}</button>
                </div>`
              : `<div style="padding:14px;color:#64748b;">${escapeHTML(L('Fleet exports are restricted for your role.', 'आपकी भूमिका के लिए फ्लीट एक्सपोर्ट प्रतिबंधित है।'))}</div>`
          }
        </section>

        <section class="page-card">
          <div class="page-card-head" style="margin-bottom:16px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="assets/up-police-logo.png" alt="${escapeHTML(L('Uttar Pradesh Police Emblem', 'उत्तर प्रदेश पुलिस प्रतीक चिन्ह'))}" class="up-police-logo up-police-logo-card" />
              <h2>${escapeHTML(L('Single-Vehicle History & Maintenance Report', 'एकल वाहन इतिहास एवं मरम्मत रिपोर्ट'))}</h2>
            </div>
          </div>
          <div class="form-group">
            <label for="report-vehicle-select">${escapeHTML(L('Select Vehicle', 'वाहन चुनें'))}</label>
            <select id="report-vehicle-select" class="mt-select" ${vehicles.length === 0 ? 'disabled' : ''}>
              ${
                vehicles.length === 0
                  ? `<option value="">${escapeHTML(L('No vehicles registered', 'कोई वाहन पंजीकृत नहीं'))}</option>`
                  : vehicles.map((v) => `<option value="${escapeHTML(v.id)}" ${selectedV && v.id === selectedV.id ? 'selected' : ''}>${escapeHTML(v.regNo)} — ${escapeHTML(v.fullName)} (${escapeHTML(tDept(v.department))})</option>`).join('')
              }
            </select>
          </div>
          ${
            selectedV
              ? `<div style="display:grid;gap:10px;">
                  ${store.can('exportData') ? `<button type="button" class="btn btn-gold btn-lg" data-export-vehicle-pdf="${escapeHTML(selectedV.id)}">&#128196; ${escapeHTML(L(`Download ${selectedV.regNo} PDF Report`, `${selectedV.regNo} PDF रिपोर्ट डाउनलोड`))}</button><button type="button" class="btn btn-outline btn-lg" data-export-vehicle-csv="${escapeHTML(selectedV.id)}">&#128202; ${escapeHTML(L(`Download ${selectedV.regNo} RTC / Excel (CSV)`, `${selectedV.regNo} RTC / Excel (CSV) डाउनलोड`))}</button>` : ''}
                  <button type="button" class="btn btn-outline btn-sm" data-print-duty="${escapeHTML(selectedV.id)}">&#128424; ${escapeHTML(L('Print MT Duty Slip / Gate Pass', 'MT ड्यूटी स्लिप / गेट पास प्रिंट करें'))}</button>
                </div>`
              : `<div style="padding:12px;color:#64748b;text-align:center;">${escapeHTML(L('Select or register a vehicle to generate reports.', 'रिपोर्ट तैयार करने के लिए वाहन चुनें या जोड़ें।'))}</div>`
          }
        </section>
      </div>

      <section class="page-card" style="margin-top:18px;">
        <div class="page-card-head" style="margin-bottom:16px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="assets/up-police-logo.png" alt="${escapeHTML(L('Uttar Pradesh Police Emblem', 'उत्तर प्रदेश पुलिस प्रतीक चिन्ह'))}" class="up-police-logo up-police-logo-card" />
            <div>
              <h2 style="margin:0;">${escapeHTML(L('Department-Wise Quick Export', 'विभाग-वार त्वरित एक्सपोर्ट'))}</h2>
              <p style="margin:2px 0 0;font-size:0.78rem;color:#475569;">${escapeHTML(L('Download dedicated PDF Audit Dossiers or RTC / Excel CSV registers per Police Wing.', 'प्रत्येक पुलिस शाखा के लिए अलग PDF ऑडिट रिपोर्ट या RTC / Excel CSV रजिस्टर डाउनलोड करें।'))}</p>
            </div>
          </div>
        </div>
        ${
          store.can('exportData')
            ? `<div class="dept-export-grid">
                ${DEPARTMENTS.map((dept) => {
                  const deptCount = vehicles.filter((v) => v.department === dept).length;
                  return `
                  <div class="dept-export-card">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                      <span class="dept-pill ${deptClass(dept)}">${escapeHTML(tDept(dept))}</span>
                      <strong style="font-size:0.86rem;color:#0b1f3a;">${deptCount} ${escapeHTML(L('Vehicles', 'वाहन'))}</strong>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
                      <button type="button" class="btn btn-gold btn-sm" data-dept-export-pdf="${escapeHTML(dept)}" ${deptCount === 0 ? 'disabled' : ''}>&#128196; PDF</button>
                      <button type="button" class="btn btn-outline btn-sm" data-dept-export-csv="${escapeHTML(dept)}" ${deptCount === 0 ? 'disabled' : ''}>&#128202; CSV</button>
                    </div>
                  </div>
                `;
                }).join('')}
              </div>`
            : `<div style="padding:14px;color:#64748b;">${escapeHTML(L('Department exports are restricted for your role.', 'आपकी भूमिका के लिए विभाग-वार एक्सपोर्ट प्रतिबंधित है।'))}</div>`
        }
      </section>
    `;
  }

  function renderAuditTimelineHTML(logs, query = '') {
    const aq = String(query || '').trim().toLowerCase();
    const filteredLogs = aq
      ? logs.filter((l) => `${l.action} ${l.details} ${l.actor}`.toLowerCase().includes(aq))
      : logs;
    if (filteredLogs.length === 0) {
      return `<div class="timeline-item" style="color:#64748b;">${escapeHTML(L('No matching audit entries.', 'कोई मेल खाती ऑडिट एंट्री नहीं मिली।'))}</div>`;
    }
    return filteredLogs
      .map(
        (l) => `
      <div class="timeline-item">
        <div style="display:flex;justify-content:space-between;font-weight:700;color:#0b1f3a;">
          <span>${escapeHTML(l.action)}</span>
          <span style="font-family:var(--font-mono);font-size:0.74rem;color:#64748b;">${escapeHTML(l.timestamp)}</span>
        </div>
        <div style="margin-top:3px;">${escapeHTML(l.details)}</div>
        <div style="font-size:0.74rem;color:#475569;margin-top:2px;">${escapeHTML(L('Actor:', 'कर्ता:'))} <strong>${escapeHTML(l.actor)}</strong></div>
      </div>
    `
      )
      .join('');
  }

  // ==================== PAGE 9: USER & AUDIT MGMT (/admin - SUPER ADMIN ONLY) ====================
  function renderAdminPage() {
    if (!store.can('manageUsers')) {
      return `
        <div class="page-card" style="text-align:center;padding:42px;">
          <h2>${escapeHTML(L('Restricted: Super Admin Only', 'प्रतिबंधित: केवल सुपर एडमिन'))}</h2>
          <p style="color:#64748b;">${escapeHTML(L('User & Audit Management is accessible only to Super Admin accounts.', 'यूज़र एवं ऑडिट प्रबंधन केवल सुपर एडमिन खातों के लिए उपलब्ध है।'))}</p>
          <a href="#/dashboard" class="btn btn-primary btn-sm">${escapeHTML(L('Return to Dashboard', 'डैशबोर्ड पर लौटें'))}</a>
        </div>
      `;
    }

    const syncStatus = store.state.syncStatus || {};
    if (syncStatus.syncing && store.state.vehicles.length === 0) {
      return renderSyncSkeletonHTML(L('Loading Admin & Audit Console...', 'एडमिन एवं ऑडिट कंसोल लोड हो रहा है...'), L('Syncing authorized officers and audit trail logs.', 'अधिकृत अधिकारी और ऑडिट लॉग सिंक हो रहे हैं।'));
    }
    const logs = store.state.auditLogs;
    const userRoles = store.state.userRoles || [];
    const demoCount = (store.state.vehicles || []).filter((v) => /^VEH-\d{3}$/.test(String(v.id || ''))).length;
    return `
      <div class="dashboard-split-grid" style="margin-top:0;">
        <section class="page-card">
          <div class="page-card-head">
            <h2>${escapeHTML(L('Account & Fleet Controls', 'खाता एवं फ्लीट नियंत्रण'))}</h2>
            <span style="font-size:0.74rem;color:${syncStatus.lastError ? '#b91c1c' : '#475569'};font-weight:600;">
              ${syncStatus.lastError ? `${escapeHTML(L('Sync Warning:', 'सिंक चेतावनी:'))} ${escapeHTML(syncStatus.lastError)}` : syncStatus.lastSyncedAt ? `${escapeHTML(L('Synced:', 'सिंक समय:'))} ${escapeHTML(syncStatus.lastSyncedAt)} IST` : escapeHTML(L('Not synced yet', 'अभी सिंक नहीं हुआ'))}
            </span>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px;">
            <button type="button" id="admin-add-officer-btn" class="btn btn-gold btn-sm">${escapeHTML(L('+ Add MT Operator / Admin', '+ MT ऑपरेटर / एडमिन जोड़ें'))}</button>
            <button type="button" id="admin-sync-sb-btn" class="btn btn-primary btn-sm" ${syncStatus.syncing ? 'disabled' : ''}>
              ${escapeHTML(syncStatus.syncing ? L('Refreshing...', 'रीफ़्रेश हो रहा है...') : L('Refresh Fleet Records', 'वाहन रिकॉर्ड रीफ़्रेश करें'))}
            </button>
            <button type="button" id="admin-change-pwd-btn" class="btn btn-outline btn-sm">${escapeHTML(L('Change My Password', 'मेरा पासवर्ड बदलें'))}</button>
            <button type="button" id="admin-clear-demo-btn" class="btn btn-danger-outline btn-sm" ${demoCount === 0 ? `disabled title="${escapeHTML(L('No seeded demo vehicles remain', 'कोई डेमो वाहन शेष नहीं है'))}"` : ''}>
              ${escapeHTML(L('Clear Demo/Sample Fleet Data', 'डेमो/सैंपल फ्लीट डेटा हटाएं'))} (${demoCount})
            </button>
          </div>
          ${
            userRoles.length > 0
              ? `<h3 class="section-subhead">${escapeHTML(L('Authorized Officers & MT Operators', 'अधिकृत अधिकारी एवं MT ऑपरेटर'))} (${userRoles.length})</h3>
                 <div class="timeline-list">
                   ${userRoles
                     .map((u) => {
                       const isSelf =
                         store.state.currentUser &&
                         u.email &&
                         store.state.currentUser.email &&
                         u.email.toLowerCase() === store.state.currentUser.email.toLowerCase();
                       return `
                     <div class="timeline-item">
                       <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                         <strong>${escapeHTML(u.officer_name || u.email)}</strong>
                         <span class="dept-pill ${u.role === 'super_admin' ? 'dept-up112' : 'dept-civil'}">${escapeHTML(tRoleShort(u.role === 'super_admin' ? 'super_admin' : 'admin'))}</span>
                       </div>
                       <div style="font-size:0.75rem;color:#475569;margin-top:2px;overflow-wrap:anywhere;">
                         ${escapeHTML(L('Login ID:', 'लॉगिन आईडी:'))} <code>${escapeHTML(u.username || u.badge_id || u.email)}</code>
                         • ${escapeHTML(L('Badge:', 'बैज:'))} <code>${escapeHTML(u.badge_id || '-')}</code>
                         • ${escapeHTML(u.email)}
                       </div>
                       <div style="margin-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                         <select class="mt-select mt-select-sm" id="role-select-${escapeHTML(u.id)}" aria-label="${escapeHTML(L(`Role for ${u.officer_name || u.email}`, `${u.officer_name || u.email} की भूमिका`))}" ${isSelf ? 'disabled' : ''}>
                           <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>${escapeHTML(tRoleShort('admin'))}</option>
                           <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>${escapeHTML(tRoleShort('super_admin'))}</option>
                         </select>
                         <button type="button" class="btn btn-outline btn-xs" data-save-role="${escapeHTML(u.id)}" ${isSelf ? `disabled title="${escapeHTML(L('Active account', 'सक्रिय खाता'))}"` : ''}>
                           ${escapeHTML(isSelf ? L('Current Session', 'वर्तमान सत्र') : L('Save Role', 'भूमिका सहेजें'))}
                         </button>
                         <button type="button" class="btn btn-outline btn-xs" data-edit-officer="${escapeHTML(u.id)}">${escapeHTML(L('Edit Profile', 'प्रोफ़ाइल संपादित करें'))}</button>
                         <button type="button" class="btn btn-outline btn-xs" data-reset-officer-pwd="${escapeHTML(u.id)}">${escapeHTML(L('Set Password', 'पासवर्ड सेट करें'))}</button>
                         ${u.email ? `<button type="button" class="btn btn-ghost btn-xs" data-send-reset-officer="${escapeHTML(u.email)}">${escapeHTML(L('Send Reset Email', 'रीसेट ईमेल भेजें'))}</button>` : ''}
                         ${!isSelf ? `<button type="button" class="btn btn-danger-outline btn-xs" data-delete-officer="${escapeHTML(u.id)}">${escapeHTML(L('Remove', 'हटाएं'))}</button>` : ''}
                       </div>
                     </div>
                   `;
                     })
                     .join('')}
                 </div>`
              : `<h3 class="section-subhead">${escapeHTML(L('Authorized Officers & MT Operators', 'अधिकृत अधिकारी एवं MT ऑपरेटर'))}</h3><div style="font-size:0.82rem;color:#64748b;">${escapeHTML(L('No officer role records loaded. Click Refresh Fleet Records above to sync directory.', 'कोई अधिकारी रिकॉर्ड लोड नहीं हुआ। सिंक करने के लिए ऊपर वाहन रिकॉर्ड रीफ़्रेश करें पर क्लिक करें।'))}</div>`
          }
        </section>

        <section class="page-card">
          <div class="page-card-head">
            <h2>${escapeHTML(L('System Audit Log', 'सिस्टम ऑडिट लॉग'))} (${logs.length})</h2>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <input type="search" id="admin-audit-search" class="mt-select mt-select-sm search-compact-input" placeholder="${escapeHTML(L('Filter actor or action...', 'कर्ता या कार्य खोजें...'))}" value="${escapeHTML(pageState.auditSearch || '')}" />
              <button type="button" id="admin-audit-export-btn" class="btn btn-outline btn-xs">${escapeHTML(L('Export CSV', 'CSV एक्सपोर्ट'))}</button>
            </div>
          </div>
          <div id="admin-audit-timeline" class="timeline-list" style="max-height:520px;overflow-y:auto;">
            ${renderAuditTimelineHTML(logs, pageState.auditSearch)}
          </div>
        </section>
      </div>
    `;
  }

  global.MTPages = {
    pageState,
    resetPageState,
    initFormDraft,
    getVehiclePrevOdo,
    renderFuelLedgerListHTML,
    renderAuditTimelineHTML,
    renderDashboardPage,
    renderFleetDirectoryPage,
    renderVehicleProfilePage,
    renderVehicleFormPage,
    renderMaintenancePage,
    renderFuelPage,
    renderAlertsPage,
    renderReportsPage,
    renderAdminPage
  };
})(window);
