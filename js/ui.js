/* ==========================================================================
   Ayodhya Police MT Branch - Shared UI Components & Modal Helpers
   ========================================================================== */

(function (global) {
  'use strict';

  const { evaluateVehicleDocs, evaluateMileage, formatDaysLeftBadge, getISTDateISO, addDaysISO } = global.MTData;
  const store = global.MTStore;

  const PHOTO_CATEGORIES = [
    { key: 'engine', label: 'Engine Condition', badge: 'Engine', hint: 'No photo' },
    { key: 'interior', label: 'Interior Condition', badge: 'Interior', hint: 'No photo' },
    { key: 'exterior', label: 'Exterior Condition', badge: 'Exterior', hint: 'No photo' }
  ];

  let draftFormPhotos = { engine: null, interior: null, exterior: null };

  function getDraftFormPhotos() {
    return draftFormPhotos;
  }

  function resetDraftFormPhotos(initial = null) {
    draftFormPhotos = initial
      ? {
          engine: initial.engine ? { ...initial.engine } : null,
          interior: initial.interior ? { ...initial.interior } : null,
          exterior: initial.exterior ? { ...initial.exterior } : null
        }
      : { engine: null, interior: null, exterior: null };
  }

  function setDraftFormPhoto(category, photoObj) {
    draftFormPhotos[category] = photoObj;
  }

  function escapeHTML(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isSafeMediaUrl(rawUrl, allowPdf = false) {
    const val = String(rawUrl || '').trim();
    if (!val) return false;
    if (/^blob:/i.test(val)) return true;
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(val)) return true;
    if (allowPdf && /^data:application\/pdf;base64,/i.test(val)) return true;
    if (/^assets\/[a-zA-Z0-9._/-]+$/i.test(val)) return true;
    try {
      const parsed = new URL(val, window.location.origin);
      if (parsed.protocol !== 'https:') return false;
      const sbCfg = global.MTSupabase && global.MTSupabase.getConfig ? global.MTSupabase.getConfig() : null;
      if (sbCfg && sbCfg.url) {
        const sbHost = new URL(sbCfg.url).host;
        return parsed.host === sbHost;
      }
      return parsed.host.endsWith('.supabase.co');
    } catch (_e) {
      return false;
    }
  }

  function formatNumber(n) {
    return Number(n || 0).toLocaleString('en-IN');
  }

  function deptClass(dept) {
    if (dept === 'UP 112 (PRV)') return 'dept-up112';
    if (dept === 'Traffic Police') return 'dept-traffic';
    return 'dept-civil';
  }

  function statusClass(status) {
    if (status === 'Active') return 'status-active';
    if (status === 'Under Maintenance') return 'status-maintenance';
    return 'status-reserve';
  }

  function docSummaryBadge(vehicle) {
    const evalDocs = evaluateVehicleDocs(vehicle);
    if (evalDocs.overallHealth === 'expired') {
      return {
        cls: 'doc-expired',
        text: `${evalDocs.expiredCount} Document Expired (${Math.abs(evalDocs.minDays)}d overdue)`
      };
    }
    if (evalDocs.overallHealth === 'expiring') {
      return {
        cls: 'doc-warn',
        text: `Expiring in ${evalDocs.minDays} day${evalDocs.minDays === 1 ? '' : 's'}`
      };
    }
    return {
      cls: 'doc-ok',
      text: 'All Docs Valid'
    };
  }

  // ==================== PERSISTENT SHELL CHROME ====================
  function renderShellChrome(activeRoute, pageTitle) {
    const user = store.state.currentUser;
    if (!user) return;

    const { counts } = store.getComplianceReminders();
    const alertBadge = document.getElementById('sidebar-alert-badge');
    if (alertBadge) {
      alertBadge.textContent = counts.all;
      alertBadge.style.display = counts.all > 0 ? 'inline-block' : 'none';
    }

    const adminLink = document.getElementById('sidebar-admin-link');
    if (adminLink) {
      const isSuperAdmin =
        store.can('manageUsers') ||
        user.id === 'super_admin' ||
        String(user.shortLabel || '').trim().toUpperCase() === 'SUPER ADMIN' ||
        String(user.title || '').trim().toUpperCase() === 'SUPER ADMIN';
      adminLink.classList.toggle('hidden', !isSuperAdmin);
    }

    document.querySelectorAll('.sidebar-link').forEach((link) => {
      const route = link.dataset.route;
      const isActive =
        activeRoute === route ||
        (route === '/fleet' && activeRoute.startsWith('/fleet/') && activeRoute !== '/fleet/add');
      link.classList.toggle('active', isActive);
    });

    const titleEl = document.getElementById('header-page-title');
    if (titleEl) titleEl.textContent = pageTitle;

    const initialsEl = document.getElementById('user-avatar-initials');
    const nameEl = document.getElementById('user-name-label');
    const roleEl = document.getElementById('user-role-label');
    if (initialsEl) initialsEl.textContent = user.initials;
    if (nameEl) nameEl.textContent = user.officerName;
    if (roleEl) roleEl.textContent = user.title;
  }

  function renderOfficialPhotoPlaceholder(v, photoCount = 0, variant = 'card') {
    const isProfile = variant === 'profile';
    return `
      <div class="official-photo-placeholder ${isProfile ? 'is-profile' : ''}">
        <div class="official-placeholder-crest">
          <img src="assets/up-police-logo.png" alt="" aria-hidden="true" />
        </div>
        <div class="official-placeholder-badge">${photoCount}/3 Photos Uploaded</div>
        <div class="official-placeholder-sub">${isProfile ? 'Upload Engine, Interior & Exterior photos' : escapeHTML(v.vehicleType || 'Fleet Unit')}</div>
      </div>
    `;
  }

  // ==================== SHARED CATALOG RENDERERS ====================
  function renderVehicleGrid(vehicles) {
    return `
      <div class="vehicle-grid">
        ${vehicles
          .map((v) => {
            const docBadge = docSummaryBadge(v);
            const mil = evaluateMileage(v);
            const photos = v.photos || {};
            const photoCount = ['engine', 'interior', 'exterior'].filter((k) => Boolean(photos[k])).length;
            const previewUrl = ['exterior', 'interior', 'engine']
              .map((k) => photos[k] && photos[k].dataUrl)
              .find((u) => u && isSafeMediaUrl(u, false)) || '';
            const mediaPreview = previewUrl
              ? `<img src="${escapeHTML(previewUrl)}" alt="${escapeHTML(v.regNo)} Photo" class="card-real-photo" />`
              : renderOfficialPhotoPlaceholder(v, photoCount, 'card');
            return `
            <article class="vehicle-card ${mil.isPoorPerforming ? 'flagged-poor-perf' : ''}">
              <div class="vehicle-card-media">
                <div class="card-top-badges">
                  <span class="dept-pill ${deptClass(v.department)}">${escapeHTML(v.department)}</span>
                  <span class="status-badge ${statusClass(v.status)}">
                    <span class="status-dot"></span>
                    ${escapeHTML(v.status)}
                  </span>
                </div>
                <div class="vehicle-svg-stage">
                  ${mediaPreview}
                </div>
                <div class="plate-row">
                  <span class="reg-plate"><span class="reg-plate-ind">IND</span>${escapeHTML(v.regNo)}</span>
                  <div style="display:flex;align-items:center;gap:4px;">
                    <span class="photo-count-pill ${photoCount === 3 ? 'complete' : ''}">${photoCount}/3 Photos</span>
                    <span class="type-tag">${escapeHTML(v.vehicleType)}</span>
                  </div>
                </div>
              </div>

              <div class="vehicle-card-body">
                <div>
                  <h3 class="vehicle-title">${escapeHTML(v.fullName)}</h3>
                  <div class="vehicle-callsign">Call Sign: ${escapeHTML(v.callSign)} • Mfg. Year ${v.year}</div>
                </div>

                ${
                  mil.isPoorPerforming
                    ? `<div class="poor-perf-pill">&#9888; Poor Performing / High Fuel (${mil.current} vs ${mil.original} ${mil.unitLabel})</div>`
                    : ''
                }

                <div class="vehicle-specs-mini">
                  <div class="spec-cell">
                    <span>Allocation</span>
                    <strong>${escapeHTML(v.unit)}</strong>
                  </div>
                  <div class="spec-cell">
                    <span>Odometer / Mileage</span>
                    <strong>${formatNumber(v.odometer)} km • ${mil.current} ${mil.unitLabel}</strong>
                  </div>
                  <div class="spec-cell">
                    <span>Driver (Badge/PNO)</span>
                    <strong>${escapeHTML(v.driverName)} (${escapeHTML(v.driverPNO)})</strong>
                  </div>
                  <div class="spec-cell">
                    <span>Driver Mobile</span>
                    <strong>${escapeHTML(v.driverMobile || 'N/A')}</strong>
                  </div>
                </div>

                <div class="doc-health-row ${docBadge.cls}">
                  <span>${escapeHTML(docBadge.text)}</span>
                </div>
              </div>

              <div class="vehicle-card-footer" style="display:flex;flex-wrap:wrap;gap:6px;">
                <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-sm" style="flex:1 1 auto;">
                  Open Profile &rarr;
                </a>
                <button type="button" class="btn btn-outline btn-xs" data-open-ops="${escapeHTML(v.id)}" title="Update Status & Compliance Dates">Status</button>
                ${store.can('exportData') ? `<button type="button" class="btn btn-outline btn-xs" data-export-vehicle-pdf="${escapeHTML(v.id)}" title="Download PDF Dossier">PDF</button>` : ''}
                <button type="button" class="btn btn-outline btn-xs" data-print-duty="${escapeHTML(v.id)}" title="Print MT Duty Slip">Duty Slip</button>
              </div>
            </article>
          `;
          })
          .join('')}
      </div>
    `;
  }

  function renderRegisterTable(vehicles) {
    return `
      <div class="register-table-wrap">
        <table class="register-table">
          <thead>
            <tr>
              <th>Reg. Number</th>
              <th>Vehicle Model</th>
              <th>Department</th>
              <th>Category</th>
              <th>Allocation</th>
              <th>Assigned Driver</th>
              <th>Odometer / Mileage</th>
              <th>Photos</th>
              <th>Status</th>
              <th>Doc Health</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${vehicles
              .map((v) => {
                const docBadge = docSummaryBadge(v);
                const mil = evaluateMileage(v);
                const photos = v.photos || {};
                const photoCount = ['engine', 'interior', 'exterior'].filter((k) => Boolean(photos[k])).length;
                return `
                <tr style="${mil.isPoorPerforming ? 'background:#fff5f5;' : ''}">
                  <td><span class="reg-plate">${escapeHTML(v.regNo)}</span></td>
                  <td><strong>${escapeHTML(v.fullName)}</strong><br><span style="font-size:0.74rem;color:#64748b;">${escapeHTML(v.callSign)} • ${v.year}</span></td>
                  <td><span class="dept-pill ${deptClass(v.department)}">${escapeHTML(v.department)}</span></td>
                  <td>${escapeHTML(v.vehicleType)}</td>
                  <td>${escapeHTML(v.unit)}</td>
                  <td>${escapeHTML(v.driverName)}<br><span style="font-size:0.72rem;color:#64748b;">PNO ${escapeHTML(v.driverPNO)} • ${escapeHTML(v.driverMobile || '')}</span></td>
                  <td>${formatNumber(v.odometer)} km<br>${mil.isPoorPerforming ? `<span class="poor-perf-pill" style="font-size:0.65rem;padding:1px 5px;margin-top:2px;">High Fuel (${mil.current} ${mil.unitLabel})</span>` : `<span style="font-size:0.72rem;color:#15803d;font-weight:600;">${mil.current} ${mil.unitLabel}</span>`}</td>
                  <td><span class="photo-count-pill ${photoCount === 3 ? 'complete' : ''}">${photoCount}/3</span></td>
                  <td><span class="status-badge ${statusClass(v.status)}"><span class="status-dot"></span>${escapeHTML(v.status)}</span></td>
                  <td><span class="doc-health-row ${docBadge.cls}" style="padding:3px 7px;font-size:0.72rem;">${escapeHTML(docBadge.text)}</span></td>
                  <td style="white-space:nowrap;">
                    <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-xs">Profile</a>
                    ${store.can('exportData') ? `<button type="button" class="btn btn-outline btn-xs" data-export-vehicle-pdf="${escapeHTML(v.id)}">PDF</button><button type="button" class="btn btn-outline btn-xs" data-export-vehicle-csv="${escapeHTML(v.id)}">CSV</button>` : ''}
                  </td>
                </tr>
              `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderPaginationHTML(currentPage, totalPages, totalFiltered) {
    if (totalPages <= 1) {
      return '';
    }
    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
        pages.push(p);
      } else if (pages[pages.length - 1] !== '...') {
        pages.push('...');
      }
    }
    return `
      <span style="font-size:0.82rem;color:#475569;font-weight:600;">Page ${currentPage} of ${totalPages}</span>
      <div class="page-buttons">
        <button type="button" class="page-btn" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>Prev</button>
        ${pages
          .map((p) =>
            p === '...'
              ? `<span style="padding:0 4px;color:#64748b;">…</span>`
              : `<button type="button" class="page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`
          )
          .join('')}
        <button type="button" class="page-btn" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>Next</button>
      </div>
    `;
  }

  // ==================== CONDITION PHOTO CARDS ====================
  function renderConditionPhotoCards(photos, { mode, vehicleId, canUpload }) {
    const safePhotos = photos || {};
    return `
      <div class="photo-upload-grid">
        ${PHOTO_CATEGORIES.map((cat) => {
          const photo = safePhotos[cat.key];
          const inputId = `${mode}-photo-${cat.key}`;
          return `
            <div class="photo-preview-card ${photo ? 'has-photo' : ''}" data-photo-card="${cat.key}">
              <div class="photo-card-head">
                <span>${escapeHTML(cat.label)}</span>
                <span class="photo-cat-badge">${escapeHTML(cat.badge)}</span>
              </div>
              <div class="photo-thumb-box ${photo ? 'is-zoomable' : ''}" ${photo ? `role="button" tabindex="0" data-zoom-photo="${escapeHTML(mode === 'form' ? '__draft__' : vehicleId)}:${cat.key}" title="Click or press Enter to enlarge" aria-label="View ${escapeHTML(cat.label)} full size"` : ''}>
                ${
                  photo && isSafeMediaUrl(photo.dataUrl, false)
                    ? `<img src="${escapeHTML(photo.dataUrl)}" alt="${escapeHTML(cat.label)}" />`
                    : `<div class="photo-empty-placeholder">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M8 5l1.5-2h5L16 5"/></svg>
                        <span>${escapeHTML(cat.hint)}</span>
                      </div>`
                }
              </div>
              ${
                photo
                  ? `<div class="photo-meta-caption" title="${escapeHTML(photo.fileName || '')}">${escapeHTML(photo.fileName || 'Uploaded photo')} • ${escapeHTML(photo.uploadedAt || '')}</div>`
                  : ''
              }
              <div class="photo-card-actions">
                ${
                  canUpload
                    ? `<label for="${inputId}" class="photo-upload-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        ${photo ? 'Replace' : 'Upload Photo'}
                        <input type="file" id="${inputId}" class="sr-only" accept="image/*" data-photo-upload="${cat.key}" data-photo-mode="${mode}" data-vehicle-id="${escapeHTML(vehicleId || '')}" />
                      </label>`
                    : `<span style="font-size:0.73rem;color:#64748b;">View Only</span>`
                }
                ${
                  photo && canUpload
                    ? `<button type="button" class="photo-remove-btn" data-photo-remove="${cat.key}" data-photo-mode="${mode}" data-vehicle-id="${escapeHTML(vehicleId || '')}">Remove</button>`
                    : ''
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function refreshFormPhotoSection(vehicleId = '') {
    const container = document.getElementById('form-photo-cards-wrap');
    if (!container) return;
    container.innerHTML = renderConditionPhotoCards(draftFormPhotos, {
      mode: 'form',
      vehicleId,
      canUpload: true
    });
  }

  // ==================== MILEAGE, EXPENSE & FUEL PANELS ====================
  function renderMileageAnalyticsPanel(v, canLog) {
    const mil = evaluateMileage(v);
    const maxScale = Math.max(mil.original, mil.current, 1) * 1.15;
    const origWidth = Math.min(100, Math.round((mil.original / maxScale) * 100));
    const currWidth = Math.min(100, Math.round((mil.current / maxScale) * 100));
    const floorWidth = Math.min(100, Math.round((mil.minAcceptable / maxScale) * 100));

    return `
      <div class="dossier-section">
        <h3>Comparative Mileage Analysis (Original vs Current)</h3>
        <div style="margin-bottom:10px;" id="mil-live-badge-wrap">
          ${
            mil.isPoorPerforming
              ? `<span id="mil-live-badge" class="poor-perf-pill">&#9888; High Fuel Alert (${escapeHTML(mil.varianceLabel)} • Floor ${mil.minAcceptable} ${mil.unitLabel})</span>`
              : `<span id="mil-live-badge" class="photo-count-pill complete">&#10003; Normal Mileage (${escapeHTML(mil.varianceLabel)} • Floor ${mil.minAcceptable} ${mil.unitLabel})</span>`
          }
        </div>

        <div id="mil-compare-box" class="mileage-compare-box ${mil.isPoorPerforming ? 'is-flagged' : ''}" data-unit-label="${escapeHTML(mil.unitLabel)}">
          <div class="mileage-bars-wrap">
            <div class="mileage-bar-row">
              <span>Original Mileage (New)</span>
              <div class="mileage-bar-track"><div id="mil-bar-orig" class="mileage-bar-fill" style="width:${origWidth}%;background:#1b3b6f;"></div></div>
              <strong id="mil-val-orig" style="text-align:right;">${mil.original} ${mil.unitLabel}</strong>
            </div>
            <div class="mileage-bar-row">
              <span id="mil-label-floor">Min Acceptable (-${mil.thresholdPct}%)</span>
              <div class="mileage-bar-track"><div id="mil-bar-floor" class="mileage-bar-fill" style="width:${floorWidth}%;background:#d97706;"></div></div>
              <strong id="mil-val-floor" style="text-align:right;color:#b45309;">${mil.minAcceptable} ${mil.unitLabel}</strong>
            </div>
            <div class="mileage-bar-row">
              <span>Current Mileage</span>
              <div class="mileage-bar-track"><div id="mil-bar-curr" class="mileage-bar-fill" style="width:${currWidth}%;background:${mil.isPoorPerforming ? '#dc2626' : '#16a34a'};"></div></div>
              <strong id="mil-val-curr" style="text-align:right;color:${mil.isPoorPerforming ? '#dc2626' : '#15803d'};">${mil.current} ${mil.unitLabel}</strong>
            </div>
          </div>

          ${
            canLog
              ? `<form id="mileage-analysis-form" data-vehicle-id="${escapeHTML(v.id)}" style="margin-top:12px;padding-top:12px;border-top:1px dashed #cbd5e1;">
                  <div class="form-grid-3">
                    <div class="form-group" style="margin-bottom:8px;">
                      <label for="mil-orig">Original Mileage (${mil.unitLabel})</label>
                      <input type="number" step="0.1" min="0.5" id="mil-orig" value="${mil.original}" required />
                    </div>
                    <div class="form-group" style="margin-bottom:8px;">
                      <label for="mil-curr">Current Mileage (${mil.unitLabel})</label>
                      <input type="number" step="0.1" min="0.1" id="mil-curr" value="${mil.current}" required />
                    </div>
                    <div class="form-group" style="margin-bottom:8px;">
                      <div class="form-label-row">
                        <label for="mil-drop-pct">Mileage Drop (%)</label>
                        <span id="mil-box-pill" class="date-days-pill ${mil.isPoorPerforming ? 'is-exp' : 'is-ok'}">${mil.isPoorPerforming ? 'Alert' : 'Normal'}</span>
                      </div>
                      <input type="text" id="mil-drop-pct" class="live-calc-input ${mil.isPoorPerforming ? 'is-alert' : 'is-ok'}" value="${escapeHTML(mil.varianceLabel)}" readonly tabindex="-1" />
                      <input type="hidden" id="mil-threshold" value="${mil.thresholdPct}" />
                    </div>
                  </div>
                  <div style="display:flex;justify-content:flex-end;">
                    <button type="submit" class="btn btn-primary btn-xs">Recalculate &amp; Save Mileage</button>
                  </div>
                </form>`
              : ''
          }
        </div>
      </div>
    `;
  }

  function computeExpenseSummary(history, odometer = 0) {
    const sorted = (history || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const byYear = {};
    let totalCost = 0;
    let fiveYearCost = 0;
    const todayISO = getISTDateISO(new Date());
    const currentYear = todayISO.slice(0, 4);
    const fiveYearsAgoISO = addDaysISO(new Date(), -365 * 5);

    sorted.forEach((item) => {
      const dStr = item.date || '';
      const yr = dStr.slice(0, 4) || currentYear;
      const c = Number(item.cost) || 0;
      totalCost += c;
      if (!dStr || dStr >= fiveYearsAgoISO) fiveYearCost += c;
      byYear[yr] = (byYear[yr] || 0) + c;
    });
    const years = Object.keys(byYear).sort((a, b) => b.localeCompare(a));
    const maxYearCost = Math.max(1, ...Object.values(byYear));
    const odo = Number(odometer) || 0;
    return {
      sorted,
      byYear,
      years,
      maxYearCost,
      totalCost,
      fiveYearCost,
      thisYearCost: byYear[currentYear] || 0,
      avgAnnual: years.length ? Math.round(totalCost / years.length) : 0,
      costPerKm: odo > 0 ? Number((totalCost / odo).toFixed(2)) : 0,
      currentYear
    };
  }

  function renderExpenseTimelineHTML(v, filteredItems, canLog) {
    if (filteredItems.length === 0) {
      return `<div class="timeline-item" style="color:#64748b;text-align:center;">No maintenance job cards logged for this period.</div>`;
    }
    return filteredItems
      .map(
        (j) => `
            <div class="timeline-item">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-weight:700;color:#0b1f3a;">
                <span>${escapeHTML(j.id)} • ${escapeHTML(j.date)}</span>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span>₹${formatNumber(j.cost)} (${escapeHTML(j.state)})</span>
                  <button type="button" class="btn btn-outline btn-xs" data-print-job="${escapeHTML(v.id)}:${escapeHTML(j.id)}">Print Card</button>
                  ${
                    canLog && j.state === 'In Progress'
                      ? `<button type="button" class="btn btn-primary btn-xs" data-complete-job="${escapeHTML(v.id)}:${escapeHTML(j.id)}">Mark Completed</button>`
                      : ''
                  }
                </div>
              </div>
              <div style="margin-top:4px;font-weight:600;">${escapeHTML(j.work)}</div>
              <div style="font-size:0.75rem;color:#64748b;margin-top:2px;">Workshop: ${escapeHTML(j.workshop)}</div>
              ${
                j.jobCardFile || j.billFile
                  ? `<div style="margin-top:7px;display:flex;flex-wrap:wrap;gap:6px;">
                      ${j.jobCardFile ? `<button type="button" class="attachment-chip" data-view-attachment="${escapeHTML(v.id)}:${escapeHTML(j.id)}:jobCardFile">&#128196; Job Card: ${escapeHTML(j.jobCardFile.name)}</button>` : ''}
                      ${j.billFile ? `<button type="button" class="attachment-chip" data-view-attachment="${escapeHTML(v.id)}:${escapeHTML(j.id)}:billFile">&#129534; Repair Bill: ${escapeHTML(j.billFile.name)}</button>` : ''}
                    </div>`
                  : ''
              }
            </div>
          `
      )
      .join('');
  }

  function renderExpenseHistoryPanel(v, yearFilter = 'all', canLog = true, options = {}) {
    const exp = computeExpenseSummary(v.maintenanceHistory, v.odometer);
    const effectiveFilter = yearFilter !== 'all' && !exp.years.includes(yearFilter) ? 'all' : yearFilter;
    const filteredItems =
      effectiveFilter === 'all' ? exp.sorted : exp.sorted.filter((j) => (j.date || '').startsWith(effectiveFilter));
    const filteredTotal = filteredItems.reduce((sum, j) => sum + (Number(j.cost) || 0), 0);
    const todayISO = getISTDateISO(new Date());
    const hideHeading = Boolean(options && options.hideHeading);

    return `
      <div class="dossier-section">
        <div style="display:flex;align-items:center;justify-content:${hideHeading ? 'flex-end' : 'space-between'};flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          ${hideHeading ? '' : '<h3 style="margin:0;border:none;padding:0;">3-to-5-Year Repair &amp; Maintenance Expense History</h3>'}
          <select id="expense-year-filter" class="mt-select mt-select-sm" data-vehicle-id="${escapeHTML(v.id)}">
            <option value="all" ${effectiveFilter === 'all' ? 'selected' : ''}>All Years (${exp.years.length} yrs • ${exp.sorted.length} records)</option>
            ${exp.years.map((yr) => `<option value="${yr}" ${effectiveFilter === yr ? 'selected' : ''}>Year ${yr} (₹${formatNumber(exp.byYear[yr])})</option>`).join('')}
          </select>
        </div>

        <div class="expense-kpi-grid">
          <div class="expense-kpi-card"><span>5-Yr Rolling Spend</span><strong>₹${formatNumber(exp.fiveYearCost)}</strong></div>
          <div class="expense-kpi-card"><span>Year ${exp.currentYear} Spend</span><strong>₹${formatNumber(exp.thisYearCost)}</strong></div>
          <div class="expense-kpi-card"><span>Avg Expense / Year</span><strong>₹${formatNumber(exp.avgAnnual)}</strong></div>
          <div class="expense-kpi-card"><span id="expense-filtered-kpi-title">${effectiveFilter === 'all' ? 'Repair Cost / km' : `Filtered (${effectiveFilter})`}</span><strong id="expense-filtered-kpi-val">${effectiveFilter === 'all' ? `₹${exp.costPerKm.toFixed(2)}/km` : `₹${formatNumber(filteredTotal)} (${filteredItems.length})`}</strong></div>
        </div>

        ${
          exp.years.length > 0
            ? `<div class="expense-chart-box">
                ${exp.years
                  .map((yr) => {
                    const pct = Math.max(4, Math.round((exp.byYear[yr] / exp.maxYearCost) * 100));
                    return `
                    <div class="expense-bar-row">
                      <strong>${yr}</strong>
                      <div class="expense-bar-track"><div class="expense-bar-fill" style="width:${pct}%;"></div></div>
                      <strong style="text-align:right;">₹${formatNumber(exp.byYear[yr])}</strong>
                    </div>
                  `;
                  })
                  .join('')}
              </div>`
            : ''
        }

        ${
          canLog
            ? `<form id="analytics-job-form" data-vehicle-id="${escapeHTML(v.id)}" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px;margin-bottom:14px;">
                <div style="font-size:0.8rem;font-weight:800;text-transform:uppercase;color:#0b1f3a;margin-bottom:10px;">+ Upload Digital Job Card &amp; Repair Bill</div>
                <div class="form-grid-2">
                  <div class="form-group"><label for="ana-job-date">Service / Bill Date</label><input type="date" id="ana-job-date" value="${todayISO}" required /></div>
                  <div class="form-group"><label for="ana-job-cost">Total Repair Cost (INR)</label><input type="number" id="ana-job-cost" step="0.01" min="0" value="4200" required /></div>
                  <div class="form-group"><label for="ana-job-workshop">Workshop Details</label><input type="text" id="ana-job-workshop" value="Police Lines MT Workshop, Ayodhya" required /></div>
                  <div class="form-group"><label for="ana-job-work">Repair / Work Summary</label><input type="text" id="ana-job-work" placeholder="e.g., Clutch plate replacement & service" required /></div>
                  <div class="form-group"><label for="ana-job-card-file">Digital Job Card (PDF / Image)</label><div class="bill-upload-box"><input type="file" id="ana-job-card-file" accept="image/*,.pdf,application/pdf" /></div></div>
                  <div class="form-group"><label for="ana-bill-file">Digital Repair Bill (PDF / Image)</label><div class="bill-upload-box"><input type="file" id="ana-bill-file" accept="image/*,.pdf,application/pdf" /></div></div>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
                  <label style="display:flex;align-items:center;gap:7px;font-size:0.8rem;font-weight:600;"><input type="checkbox" id="ana-mark-maint" ${v.status === 'Under Maintenance' ? 'checked' : ''} /> Mark vehicle "Under Maintenance"</label>
                  <button type="submit" class="btn btn-gold btn-sm">Save Expense &amp; Digital Bills</button>
                </div>
              </form>`
            : ''
        }

        <div id="expense-timeline-list" class="timeline-list">
          ${renderExpenseTimelineHTML(v, filteredItems, canLog)}
        </div>
      </div>
    `;
  }

  function renderFuelLogbookPanel(v, canLog) {
    const logs = v.fuelLogs || [];
    const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
    const prevOdo = logs.length > 0 ? Math.max(Number(v.odometer) || 0, ...logs.map((f) => Number(f.odometer) || 0)) : Number(v.odometer) || 0;
    const canDeleteFuel = store.can('deleteVehicle');
    const unitLabel = 'km/L';
    const todayISO = getISTDateISO(new Date());

    return `
      <div class="dossier-section">
        <h3>Fuel &amp; Logbook Reconciliation</h3>
        ${
          canLog
            ? `<form id="fuel-log-form" data-vehicle-id="${escapeHTML(v.id)}" data-prev-odo="${prevOdo}" data-expected-kmpl="${expectedKmpl}" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px;margin-bottom:14px;">
                <div class="form-grid-2">
                  <div class="form-group"><label for="fl-date">Issue Date</label><input type="date" id="fl-date" value="${todayISO}" required /></div>
                  <div class="form-group"><label for="fl-liters">Fuel Issued (Liters)</label><input type="number" step="0.1" min="0.5" id="fl-liters" placeholder="e.g., 35" required /></div>
                  <div class="form-group"><label for="fl-odo">New Odometer (Prev: ${formatNumber(prevOdo)} km)</label><input type="number" min="${prevOdo + 1}" id="fl-odo" placeholder="Above ${formatNumber(prevOdo)} km" required /></div>
                  <div class="form-group"><label for="fl-slip">Fuel Slip Ref</label><input type="text" id="fl-slip" placeholder="e.g., SLIP-8842" /></div>
                </div>
                <div class="form-group"><label for="fl-notes">Duty / Remarks</label><input type="text" id="fl-notes" placeholder="e.g., Sector patrol duty" /></div>
                <div id="fl-live-preview" class="hidden live-calc-strip" style="margin-bottom:10px;"></div>
                <div style="display:flex;justify-content:flex-end;"><button type="submit" class="btn btn-gold btn-sm">Reconcile &amp; Save Fuel Entry</button></div>
              </form>`
            : ''
        }
        <div class="timeline-list">
          ${
            logs.length === 0
              ? `<div class="timeline-item" style="color:#64748b;text-align:center;">No fuel logbook entries recorded for this vehicle yet.</div>`
              : logs
                  .map((l) => {
                    const cardCls = l.reconciliationStatus === 'Discrepancy' ? 'is-discrepancy' : l.reconciliationStatus === 'Minor Variance' ? 'is-minor' : '';
                    const badgeCls = l.reconciliationStatus === 'Discrepancy' ? 'fuel-status-discrepancy' : l.reconciliationStatus === 'Minor Variance' ? 'fuel-status-minor' : 'fuel-status-verified';
                    return `
              <div class="fuel-log-card ${cardCls}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${escapeHTML(l.id)} • ${escapeHTML(l.date)} • ${escapeHTML(l.slipNo)}</strong>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="fuel-status-badge ${badgeCls}">${escapeHTML(l.reconciliationStatus)}</span>
                    ${canDeleteFuel ? `<button type="button" class="btn btn-outline btn-xs" data-edit-fuel="${escapeHTML(v.id)}:${escapeHTML(l.id)}">Edit</button><button type="button" class="btn btn-danger-outline btn-xs" data-del-fuel="${escapeHTML(v.id)}:${escapeHTML(l.id)}">Del</button>` : ''}
                  </div>
                </div>
                <div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:12px;font-size:0.79rem;">
                  <span>Fuel: <strong>${l.liters} L</strong></span>
                  <span>Odo: <strong>${formatNumber(l.prevOdometer)} &rarr; ${formatNumber(l.odometer)} km</strong> (${formatNumber(l.distance)} km)</span>
                  <span>Eff: <strong>${l.efficiency} ${unitLabel}</strong> (Exp: ${l.expectedLiters} L)</span>
                </div>
                <div style="margin-top:4px;font-size:0.76rem;color:${l.reconciliationStatus === 'Discrepancy' ? '#b91c1c' : '#475569'};font-weight:${l.reconciliationStatus === 'Discrepancy' ? '700' : '500'};">${escapeHTML(l.reason)}</div>
              </div>
            `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;
  }

  // ==================== LIGHTBOX & QUICK RENEWAL MODALS ====================
  let lastModalOpener = null;
  let pendingConfirmCallback = null;

  function openModal({ eyebrow, title, bodyHTML }) {
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot.classList.contains('hidden')) {
      lastModalOpener = document.activeElement;
    }
    document.getElementById('modal-eyebrow').textContent = eyebrow || 'Ayodhya Police MT Branch';
    document.getElementById('modal-title').textContent = title || 'Details';
    document.getElementById('modal-body').innerHTML = bodyHTML;
    modalRoot.classList.remove('hidden');
    const dialog = document.getElementById('modal-dialog-box');
    const firstFocusable = dialog && dialog.querySelector('input:not([type="hidden"]), select, textarea, button, a[href]');
    if (firstFocusable) firstFocusable.focus();
  }

  function closeModal() {
    document.getElementById('modal-root').classList.add('hidden');
    pendingConfirmCallback = null;
    if (lastModalOpener && typeof lastModalOpener.focus === 'function' && document.contains(lastModalOpener)) {
      lastModalOpener.focus();
    }
    lastModalOpener = null;
  }

  function openConfirmModal({ eyebrow = 'Confirm Action', title, message, confirmLabel = 'Confirm', dangerous = false, onConfirm }) {
    openModal({
      eyebrow,
      title,
      bodyHTML: `
        <p style="margin:0 0 18px;font-size:0.9rem;color:#334155;line-height:1.5;">${escapeHTML(message)}</p>
        <div class="modal-actions-bar">
          <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">Cancel</button>
          <button type="button" class="btn ${dangerous ? 'btn-danger-outline' : 'btn-primary'} btn-sm" id="confirm-modal-ok-btn">${escapeHTML(confirmLabel)}</button>
        </div>
      `
    });
    pendingConfirmCallback = onConfirm;
  }

  async function runPendingConfirm() {
    const fn = pendingConfirmCallback;
    closeModal();
    if (typeof fn === 'function') {
      await fn();
    }
  }

  function openPhotoLightbox(vehicleId, category) {
    let photo = null;
    let headerReg = 'Draft Vehicle';
    let headerName = 'Condition Photo Preview';
    if (vehicleId === '__draft__') {
      photo = draftFormPhotos && draftFormPhotos[category];
    } else {
      const v = store.getVehicleById(vehicleId);
      if (v && v.photos) {
        photo = v.photos[category];
        headerReg = v.regNo;
        headerName = v.fullName;
      }
    }
    if (!photo) return;
    const catMeta = PHOTO_CATEGORIES.find((c) => c.key === category) || { label: category };
    const safeSrc = isSafeMediaUrl(photo.dataUrl, false) ? photo.dataUrl : '';
    openModal({
      eyebrow: `Vehicle Digital Profile • ${headerReg}`,
      title: `${catMeta.label} — ${headerName}`,
      bodyHTML: `
        <div class="lightbox-stage">
          ${safeSrc ? `<img src="${escapeHTML(safeSrc)}" alt="${escapeHTML(catMeta.label)}" />` : `<div style="padding:24px;color:#b91c1c;font-weight:700;">Blocked invalid image URL.</div>`}
          <p style="margin:10px 0 0;font-size:0.82rem;color:#475569;">File: <strong>${escapeHTML(photo.fileName || 'condition.jpg')}</strong> • Uploaded: <strong>${escapeHTML(photo.uploadedAt || '')}</strong></p>
        </div>
      `
    });
  }

  async function openAttachmentViewer(vehicleId, jobId, kind) {
    const v = store.getVehicleById(vehicleId);
    if (!v) return;
    const job = (v.maintenanceHistory || []).find((j) => j.id === jobId);
    if (!job || !job[kind]) return;
    const file = job[kind];
    if (
      file.dataUrl &&
      !String(file.dataUrl).startsWith('data:') &&
      !String(file.dataUrl).startsWith('blob:') &&
      global.MTSupabase &&
      global.MTSupabase.refreshSignedUrl
    ) {
      file.dataUrl = await global.MTSupabase.refreshSignedUrl(file.dataUrl);
    }
    const isPDF = (file.type || '').includes('pdf') || (file.name || '').toLowerCase().endsWith('.pdf');
    const safeUrl = isSafeMediaUrl(file.dataUrl, isPDF) ? file.dataUrl : '';
    openModal({
      eyebrow: `${v.regNo} • ${job.id} (${job.date})`,
      title: `${kind === 'jobCardFile' ? 'Digital Job Card' : 'Digital Repair Bill'} — ${file.name}`,
      bodyHTML: `
        <div class="lightbox-stage">
          ${
            !safeUrl
              ? `<div style="padding:24px;color:#b91c1c;font-weight:700;">Blocked attachment: unsafe or unrecognized file URL.</div>`
              : isPDF
              ? `<iframe src="${escapeHTML(safeUrl)}" title="${escapeHTML(file.name)}" referrerpolicy="no-referrer" style="width:100%;height:58vh;border:1px solid #cbd5e1;border-radius:8px;"></iframe>`
              : `<img src="${escapeHTML(safeUrl)}" alt="${escapeHTML(file.name)}" />`
          }
        </div>
        ${
          safeUrl
            ? `<div class="modal-actions-bar">
                <a href="${escapeHTML(safeUrl)}" download="${escapeHTML(file.name)}" rel="noopener noreferrer" class="btn btn-primary btn-sm">Download File</a>
              </div>`
            : ''
        }
      `
    });
  }

  function dateLabelWithPill(forId, label, dateISO) {
    const badge = formatDaysLeftBadge(dateISO);
    return `
      <div class="form-label-row">
        <label for="${escapeHTML(forId)}">${escapeHTML(label)}</label>
        <span class="date-days-pill ${badge.cls}" data-date-pill-for="${escapeHTML(forId)}">${escapeHTML(badge.text)}</span>
      </div>
    `;
  }

  function openOperationalUpdateModal(vehicleId) {
    const v = store.getVehicleById(vehicleId);
    if (!v) return;
    const svcDate = v.documents.serviceExpiry || addDaysISO(new Date(), 90);
    openModal({
      eyebrow: 'Operational & Compliance Renewal',
      title: `Update ${v.regNo} (${v.fullName})`,
      bodyHTML: `
        <form id="ops-update-form" data-vehicle-id="${escapeHTML(v.id)}">
          <div class="form-grid-2">
            <div class="form-group">
              <label for="ops-status">Operational Status</label>
              <select id="ops-status" required>
                <option value="Active" ${v.status === 'Active' ? 'selected' : ''}>Active / On Duty</option>
                <option value="Under Maintenance" ${v.status === 'Under Maintenance' ? 'selected' : ''}>Under Maintenance</option>
                <option value="Reserve" ${v.status === 'Reserve' ? 'selected' : ''}>Police Lines Reserve</option>
              </select>
            </div>
            <div class="form-group">
              <label for="ops-odometer">Odometer Reading (km)</label>
              <input type="number" id="ops-odometer" min="0" value="${v.odometer}" required />
              <div id="ops-odo-delta" data-base-odo="${v.odometer}" class="live-calc-note">Recorded: ${formatNumber(v.odometer)} km</div>
            </div>
            <div class="form-group">${dateLabelWithPill('ops-svc', 'Next Servicing Due', svcDate)}<input type="date" id="ops-svc" data-live-date-pill value="${escapeHTML(svcDate)}" required /></div>
            <div class="form-group">${dateLabelWithPill('ops-puc', 'PUC Expiry', v.documents.pucExpiry)}<input type="date" id="ops-puc" data-live-date-pill value="${escapeHTML(v.documents.pucExpiry)}" required /></div>
            <div class="form-group">${dateLabelWithPill('ops-fit', 'Fitness Expiry', v.documents.fitnessExpiry)}<input type="date" id="ops-fit" data-live-date-pill value="${escapeHTML(v.documents.fitnessExpiry)}" required /></div>
            <div class="form-group">${dateLabelWithPill('ops-rc', 'RC Validity', v.documents.rcExpiry)}<input type="date" id="ops-rc" data-live-date-pill value="${escapeHTML(v.documents.rcExpiry)}" required /></div>
          </div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm">Save Status &amp; Compliance Dates</button>
          </div>
        </form>
      `
    });
  }

  function openChangePasswordModal() {
    const user = store.state.currentUser;
    if (!user) return;
    openModal({
      eyebrow: 'Officer Security & Credentials',
      title: `${user.officerName} (${user.title})`,
      bodyHTML: `
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:0.82rem;color:#334155;display:grid;gap:4px;">
          <div><strong>Email:</strong> ${escapeHTML(user.email || '-')}</div>
          <div><strong>Badge / Officer ID:</strong> ${escapeHTML(user.badgeId || '-')}</div>
          <div><strong>Assigned Role:</strong> ${escapeHTML(user.title)}</div>
        </div>
        <form id="change-password-modal-form" novalidate>
          <div class="form-group">
            <label for="cp-new-password">New Password</label>
            <input type="password" id="cp-new-password" autocomplete="new-password" placeholder="Minimum 8 characters" minlength="8" required />
          </div>
          <div class="form-group">
            <label for="cp-confirm-password">Confirm New Password</label>
            <input type="password" id="cp-confirm-password" autocomplete="new-password" placeholder="Re-enter New Password" minlength="8" required />
          </div>
          <div id="cp-modal-error" class="form-error hidden" role="alert"></div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">Cancel</button>
            <button type="submit" id="cp-submit-btn" class="btn btn-primary btn-sm">Update Password</button>
          </div>
        </form>
      `
    });
  }

  function openEditOfficerModal(rowId) {
    const u = (store.state.userRoles || []).find((r) => String(r.id) === String(rowId));
    if (!u) return;
    const isSelf =
      store.state.currentUser &&
      u.email &&
      store.state.currentUser.email &&
      u.email.toLowerCase() === store.state.currentUser.email.toLowerCase();
    openModal({
      eyebrow: 'User & RBAC Directory',
      title: `Edit Officer — ${u.officer_name || u.email}`,
      bodyHTML: `
        <form id="officer-edit-form" data-row-id="${escapeHTML(u.id)}">
          <div class="form-group">
            <label for="eo-name">Officer Full Name</label>
            <input type="text" id="eo-name" value="${escapeHTML(u.officer_name || '')}" required />
          </div>
          <div class="form-group">
            <label for="eo-badge">Badge / PNO / Officer ID</label>
            <input type="text" id="eo-badge" value="${escapeHTML(u.badge_id || '')}" required />
          </div>
          <div class="form-group">
            <label for="eo-role">Portal Role</label>
            <select id="eo-role" ${isSelf ? 'disabled' : ''}>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
              <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>Super Admin</option>
            </select>
          </div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm">Save Officer Profile</button>
          </div>
        </form>
      `
    });
  }

  function openAddAdminModal() {
    openModal({
      eyebrow: 'Super Admin • User Management',
      title: 'Create New Admin Account',
      bodyHTML: `
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;">
          New officers receive <strong>Admin</strong> permissions (vehicle registry, fuel &amp; maintenance logs, compliance updates, and reports). Vehicle deletion, audit logs, and user management remain restricted to Super Admin.
        </div>
        <form id="add-admin-officer-form" novalidate>
          <div class="form-group">
            <label for="na-name">Officer Full Name</label>
            <input type="text" id="na-name" placeholder="e.g., Insp. Rajesh Kumar (MTO)" required />
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label for="na-email">Official Email</label>
              <input type="email" id="na-email" autocomplete="off" placeholder="e.g., mto2@ayodhyapolice.in" required />
            </div>
            <div class="form-group">
              <label for="na-username">Officer ID / Username (Optional)</label>
              <input type="text" id="na-username" autocomplete="off" placeholder="e.g., mto_ayodhya_2" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label for="na-badge">Badge / PNO ID (Optional)</label>
              <input type="text" id="na-badge" placeholder="e.g., MTO-AYD-02" />
            </div>
            <div class="form-group">
              <label for="na-password">Temporary Password (min 8 chars)</label>
              <div class="password-input-wrap">
                <input type="password" id="na-password" autocomplete="new-password" placeholder="Minimum 8 characters" minlength="8" required />
                <button type="button" id="toggle-na-pwd-btn" class="icon-btn-inline" aria-label="Show password">Show</button>
              </div>
            </div>
          </div>
          <div id="na-modal-error" class="form-error hidden" role="alert"></div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">Cancel</button>
            <button type="submit" id="na-submit-btn" class="btn btn-gold btn-sm">+ Create Admin Account</button>
          </div>
        </form>
      `
    });
  }

  function openFuelEditModal(vehicleId, logId) {
    const v = store.getVehicleById(vehicleId);
    if (!v) return;
    const log = (v.fuelLogs || []).find((f) => f.id === logId);
    if (!log) return;
    openModal({
      eyebrow: `Fuel Log Correction • ${v.regNo}`,
      title: `Edit Slip ${log.slipNo} (${log.id})`,
      bodyHTML: `
        <form id="fuel-edit-form" data-vehicle-id="${escapeHTML(v.id)}" data-log-id="${escapeHTML(log.id)}">
          <div class="form-grid-2">
            <div class="form-group"><label for="fe-date">Issue Date</label><input type="date" id="fe-date" value="${escapeHTML(log.date)}" required /></div>
            <div class="form-group"><label for="fe-slip">Slip Number</label><input type="text" id="fe-slip" value="${escapeHTML(log.slipNo)}" required /></div>
            <div class="form-group"><label for="fe-liters">Fuel Issued (Liters)</label><input type="number" step="0.1" min="0.5" id="fe-liters" value="${log.liters}" required /></div>
            <div class="form-group"><label for="fe-prev-odo">Previous Odometer (km)</label><input type="number" min="0" id="fe-prev-odo" value="${log.prevOdometer}" required /></div>
            <div class="form-group"><label for="fe-new-odo">New Odometer (km)</label><input type="number" min="0" id="fe-new-odo" value="${log.odometer}" required /></div>
            <div class="form-group"><label for="fe-notes">Duty / Remarks</label><input type="text" id="fe-notes" value="${escapeHTML(log.notes || '')}" /></div>
          </div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm">Save Correction &amp; Recalculate</button>
          </div>
        </form>
      `
    });
  }

  function showToast(message, variant = 'info') {
    const stack = document.getElementById('toast-container');
    const el = document.createElement('div');
    const variantCls =
      variant === 'error'
        ? 'toast-error'
        : variant === 'success'
        ? 'toast-success'
        : variant === 'warning'
        ? 'toast-warning'
        : '';
    el.className = `toast-item ${variantCls}`.trim();
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  global.MTUI = {
    escapeHTML,
    isSafeMediaUrl,
    formatNumber,
    deptClass,
    statusClass,
    docSummaryBadge,
    renderShellChrome,
    renderVehicleGrid,
    renderOfficialPhotoPlaceholder,
    renderRegisterTable,
    renderPaginationHTML,
    renderConditionPhotoCards,
    renderMileageAnalyticsPanel,
    renderExpenseHistoryPanel,
    renderExpenseTimelineHTML,
    renderFuelLogbookPanel,
    computeExpenseSummary,
    dateLabelWithPill,
    getDraftFormPhotos,
    resetDraftFormPhotos,
    setDraftFormPhoto,
    refreshFormPhotoSection,
    openModal,
    closeModal,
    openConfirmModal,
    runPendingConfirm,
    openPhotoLightbox,
    openAttachmentViewer,
    openOperationalUpdateModal,
    openChangePasswordModal,
    openEditOfficerModal,
    openAddAdminModal,
    openFuelEditModal,
    showToast
  };
})(window);
