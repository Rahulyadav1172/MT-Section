/* ==========================================================================
   Ayodhya Police MT Branch - Shared UI Components & Modal Helpers
   ========================================================================== */

(function (global) {
  'use strict';

  const { evaluateVehicleDocs, evaluateMileage, formatDaysLeftBadge, getISTDateISO, addDaysISO } = global.MTData;
  const store = global.MTStore;
  const i18n = global.MTI18n;
  const { L, tDept, tType, tStatus, tFuelStatus, tJobState, tRoleTitle } = i18n;

  function getPhotoCategories() {
    return [
      { key: 'engine', label: L('Engine Condition', 'इंजन की स्थिति'), badge: L('Engine', 'इंजन'), hint: L('No photo', 'फोटो नहीं') },
      { key: 'interior', label: L('Interior Condition', 'इंटीरियर की स्थिति'), badge: L('Interior', 'इंटीरियर'), hint: L('No photo', 'फोटो नहीं') },
      { key: 'exterior', label: L('Exterior Condition', 'बाहरी स्थिति'), badge: L('Exterior', 'बाहरी'), hint: L('No photo', 'फोटो नहीं') }
    ];
  }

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
        text: L(
          `${evalDocs.expiredCount} Document Expired (${Math.abs(evalDocs.minDays)}d overdue)`,
          `${evalDocs.expiredCount} दस्तावेज़ समाप्त (${Math.abs(evalDocs.minDays)} दिन देय)`
        )
      };
    }
    if (evalDocs.overallHealth === 'expiring') {
      return {
        cls: 'doc-warn',
        text: L(
          `Expiring in ${evalDocs.minDays} day${evalDocs.minDays === 1 ? '' : 's'}`,
          `${evalDocs.minDays} दिन में समाप्त`
        )
      };
    }
    return {
      cls: 'doc-ok',
      text: L('All Docs Valid', 'सभी दस्तावेज़ वैध')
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
    if (roleEl) roleEl.textContent = tRoleTitle(user.title);
  }

  function renderOfficialPhotoPlaceholder(v, photoCount = 0, variant = 'card') {
    const isProfile = variant === 'profile';
    return `
      <div class="official-photo-placeholder ${isProfile ? 'is-profile' : ''}">
        <div class="official-placeholder-crest">
          <img src="assets/up-police-logo.png" alt="" aria-hidden="true" />
        </div>
        <div class="official-placeholder-badge">${L(`${photoCount}/3 Photos Uploaded`, `${photoCount}/3 फोटो अपलोड`)}</div>
        <div class="official-placeholder-sub">${isProfile ? L('Upload Engine, Interior & Exterior photos', 'इंजन, इंटीरियर और बाहरी फोटो अपलोड करें') : escapeHTML(tType(v.vehicleType) || L('Fleet Unit', 'फ्लीट वाहन'))}</div>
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
              ? `<img src="${escapeHTML(previewUrl)}" alt="${escapeHTML(v.regNo)} ${escapeHTML(L('Photo', 'फ़ोटो'))}" class="card-real-photo" />`
              : renderOfficialPhotoPlaceholder(v, photoCount, 'card');
            return `
            <article class="vehicle-card ${mil.isPoorPerforming ? 'flagged-poor-perf' : ''}">
              <div class="vehicle-card-media">
                <div class="card-top-badges">
                  <span class="dept-pill ${deptClass(v.department)}">${escapeHTML(tDept(v.department))}</span>
                  <span class="status-badge ${statusClass(v.status)}">
                    <span class="status-dot"></span>
                    ${escapeHTML(tStatus(v.status))}
                  </span>
                </div>
                <div class="vehicle-svg-stage">
                  ${mediaPreview}
                </div>
                <div class="plate-row">
                  <span class="reg-plate"><span class="reg-plate-ind">IND</span>${escapeHTML(v.regNo)}</span>
                  <div style="display:flex;align-items:center;gap:4px;">
                    <span class="photo-count-pill ${photoCount === 3 ? 'complete' : ''}">${L(`${photoCount}/3 Photos`, `${photoCount}/3 फोटो`)}</span>
                    <span class="type-tag">${escapeHTML(tType(v.vehicleType))}</span>
                  </div>
                </div>
              </div>

              <div class="vehicle-card-body">
                <div>
                  <h3 class="vehicle-title">${escapeHTML(v.fullName)}</h3>
                  <div class="vehicle-callsign">${L('Call Sign:', 'कॉल साइन:')} ${escapeHTML(v.callSign)} • ${L('Mfg. Year', 'निर्माण वर्ष')} ${v.year}</div>
                </div>

                ${
                  mil.isPoorPerforming
                    ? `<div class="poor-perf-pill">&#9888; ${L('Poor Performing / High Fuel', 'खराब माइलेज / अधिक ईंधन')} (${mil.current} vs ${mil.original} ${mil.unitLabel})</div>`
                    : ''
                }

                <div class="vehicle-specs-mini">
                  <div class="spec-cell">
                    <span>${L('Allocation', 'तैनाती / थाना')}</span>
                    <strong>${escapeHTML(v.unit)}</strong>
                  </div>
                  <div class="spec-cell">
                    <span>${L('Odometer / Mileage', 'ओडोमीटर / माइलेज')}</span>
                    <strong>${formatNumber(v.odometer)} ${L('km', 'किमी')} • ${mil.current} ${mil.unitLabel}</strong>
                  </div>
                  <div class="spec-cell">
                    <span>${L('Driver (Badge/PNO)', 'चालक (बैज/PNO)')}</span>
                    <strong>${escapeHTML(v.driverName)} (${escapeHTML(v.driverPNO)})</strong>
                  </div>
                  <div class="spec-cell">
                    <span>${L('Driver Mobile', 'चालक मोबाइल')}</span>
                    <strong>${escapeHTML(v.driverMobile || L('N/A', 'उपलब्ध नहीं'))}</strong>
                  </div>
                </div>

                <div class="doc-health-row ${docBadge.cls}">
                  <span>${escapeHTML(docBadge.text)}</span>
                </div>
              </div>

              <div class="vehicle-card-footer" style="display:flex;flex-wrap:wrap;gap:6px;">
                <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-sm" style="flex:1 1 auto;">
                  ${L('Open Profile &rarr;', 'प्रोफ़ाइल देखें &rarr;')}
                </a>
                <button type="button" class="btn btn-outline btn-xs" data-open-ops="${escapeHTML(v.id)}" title="${L('Update Status & Compliance Dates', 'स्थिति व दस्तावेज़ तिथि अपडेट करें')}">${L('Status', 'स्थिति')}</button>
                ${store.can('exportData') ? `<button type="button" class="btn btn-outline btn-xs" data-export-vehicle-pdf="${escapeHTML(v.id)}" title="${L('Download PDF Dossier', 'PDF डोज़ियर डाउनलोड करें')}">PDF</button>` : ''}
                <button type="button" class="btn btn-outline btn-xs" data-print-duty="${escapeHTML(v.id)}" title="${L('Print MT Duty Slip', 'MT ड्यूटी स्लिप प्रिंट करें')}">${L('Duty Slip', 'ड्यूटी स्लिप')}</button>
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
              <th>${L('Reg. Number', 'रजिस्ट्रेशन नंबर')}</th>
              <th>${L('Vehicle Model', 'वाहन मॉडल')}</th>
              <th>${L('Department', 'विभाग')}</th>
              <th>${L('Category', 'श्रेणी')}</th>
              <th>${L('Allocation', 'तैनाती')}</th>
              <th>${L('Assigned Driver', 'नियुक्त चालक')}</th>
              <th>${L('Odometer / Mileage', 'ओडोमीटर / माइलेज')}</th>
              <th>${L('Photos', 'फोटो')}</th>
              <th>${L('Status', 'स्थिति')}</th>
              <th>${L('Doc Health', 'दस्तावेज़ स्थिति')}</th>
              <th>${L('Action', 'कार्रवाई')}</th>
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
                  <td><span class="dept-pill ${deptClass(v.department)}">${escapeHTML(tDept(v.department))}</span></td>
                  <td>${escapeHTML(tType(v.vehicleType))}</td>
                  <td>${escapeHTML(v.unit)}</td>
                  <td>${escapeHTML(v.driverName)}<br><span style="font-size:0.72rem;color:#64748b;">PNO ${escapeHTML(v.driverPNO)} • ${escapeHTML(v.driverMobile || '')}</span></td>
                  <td>${formatNumber(v.odometer)} ${L('km', 'किमी')}<br>${mil.isPoorPerforming ? `<span class="poor-perf-pill" style="font-size:0.65rem;padding:1px 5px;margin-top:2px;">${L('High Fuel', 'कम माइलेज')} (${mil.current} ${mil.unitLabel})</span>` : `<span style="font-size:0.72rem;color:#15803d;font-weight:600;">${mil.current} ${mil.unitLabel}</span>`}</td>
                  <td><span class="photo-count-pill ${photoCount === 3 ? 'complete' : ''}">${photoCount}/3</span></td>
                  <td><span class="status-badge ${statusClass(v.status)}"><span class="status-dot"></span>${escapeHTML(tStatus(v.status))}</span></td>
                  <td><span class="doc-health-row ${docBadge.cls}" style="padding:3px 7px;font-size:0.72rem;">${escapeHTML(docBadge.text)}</span></td>
                  <td style="white-space:nowrap;">
                    <a href="#/fleet/${encodeURIComponent(v.id)}" class="btn btn-primary btn-xs">${L('Profile', 'प्रोफ़ाइल')}</a>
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
      <span style="font-size:0.82rem;color:#475569;font-weight:600;">${L(`Page ${currentPage} of ${totalPages}`, `पेज ${currentPage} / ${totalPages}`)}</span>
      <div class="page-buttons">
        <button type="button" class="page-btn" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}>${L('Prev', 'पिछला')}</button>
        ${pages
          .map((p) =>
            p === '...'
              ? `<span style="padding:0 4px;color:#64748b;">…</span>`
              : `<button type="button" class="page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`
          )
          .join('')}
        <button type="button" class="page-btn" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>${L('Next', 'अगला')}</button>
      </div>
    `;
  }

  // ==================== CONDITION PHOTO CARDS ====================
  function renderConditionPhotoCards(photos, { mode, vehicleId, canUpload }) {
    const safePhotos = photos || {};
    const cats = getPhotoCategories();
    return `
      <div class="photo-upload-grid">
        ${cats.map((cat) => {
          const photo = safePhotos[cat.key];
          const inputId = `${mode}-photo-${cat.key}`;
          return `
            <div class="photo-preview-card ${photo ? 'has-photo' : ''}" data-photo-card="${cat.key}">
              <div class="photo-card-head">
                <span>${escapeHTML(cat.label)}</span>
                <span class="photo-cat-badge">${escapeHTML(cat.badge)}</span>
              </div>
              <div class="photo-thumb-box ${photo ? 'is-zoomable' : ''}" ${photo ? `role="button" tabindex="0" data-zoom-photo="${escapeHTML(mode === 'form' ? '__draft__' : vehicleId)}:${cat.key}" title="${L('Click or press Enter to enlarge', 'बड़ा देखने के लिए क्लिक करें')}" aria-label="${L(`View ${cat.label} full size`, `${cat.label} बड़ी फोटो देखें`)}"` : ''}>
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
                  ? `<div class="photo-meta-caption" title="${escapeHTML(photo.fileName || '')}">${escapeHTML(photo.fileName || L('Uploaded photo', 'अपलोड फोटो'))} • ${escapeHTML(photo.uploadedAt || '')}</div>`
                  : ''
              }
              <div class="photo-card-actions">
                ${
                  canUpload
                    ? `<label for="${inputId}" class="photo-upload-label">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        ${photo ? L('Replace', 'बदलें') : L('Upload Photo', 'फोटो अपलोड')}
                        <input type="file" id="${inputId}" class="sr-only" accept="image/*" data-photo-upload="${cat.key}" data-photo-mode="${mode}" data-vehicle-id="${escapeHTML(vehicleId || '')}" />
                      </label>`
                    : `<span style="font-size:0.73rem;color:#64748b;">${L('View Only', 'केवल देखें')}</span>`
                }
                ${
                  photo && canUpload
                    ? `<button type="button" class="photo-remove-btn" data-photo-remove="${cat.key}" data-photo-mode="${mode}" data-vehicle-id="${escapeHTML(vehicleId || '')}">${L('Remove', 'हटाएं')}</button>`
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
        <h3>${L('Comparative Mileage Analysis (Original vs Current)', 'तुलनात्मक माइलेज विश्लेषण (मूल बनाम वर्तमान)')}</h3>
        <div style="margin-bottom:10px;" id="mil-live-badge-wrap">
          ${
            mil.isPoorPerforming
              ? `<span id="mil-live-badge" class="poor-perf-pill">&#9888; ${L('High Fuel Alert', 'अधिक ईंधन अलर्ट')} (${escapeHTML(mil.varianceLabel)} • ${L('Floor', 'न्यूनतम')} ${mil.minAcceptable} ${mil.unitLabel})</span>`
              : `<span id="mil-live-badge" class="photo-count-pill complete">&#10003; ${L('Normal Mileage', 'सामान्य माइलेज')} (${escapeHTML(mil.varianceLabel)} • ${L('Floor', 'न्यूनतम')} ${mil.minAcceptable} ${mil.unitLabel})</span>`
          }
        </div>

        <div id="mil-compare-box" class="mileage-compare-box ${mil.isPoorPerforming ? 'is-flagged' : ''}" data-unit-label="${escapeHTML(mil.unitLabel)}">
          <div class="mileage-bars-wrap">
            <div class="mileage-bar-row">
              <span>${L('Original Mileage (New)', 'मूल माइलेज (नया वाहन)')}</span>
              <div class="mileage-bar-track"><div id="mil-bar-orig" class="mileage-bar-fill" style="width:${origWidth}%;background:#1b3b6f;"></div></div>
              <strong id="mil-val-orig" style="text-align:right;">${mil.original} ${mil.unitLabel}</strong>
            </div>
            <div class="mileage-bar-row">
              <span id="mil-label-floor">${L('Min Acceptable', 'न्यूनतम स्वीकार्य')} (-${mil.thresholdPct}%)</span>
              <div class="mileage-bar-track"><div id="mil-bar-floor" class="mileage-bar-fill" style="width:${floorWidth}%;background:#d97706;"></div></div>
              <strong id="mil-val-floor" style="text-align:right;color:#b45309;">${mil.minAcceptable} ${mil.unitLabel}</strong>
            </div>
            <div class="mileage-bar-row">
              <span>${L('Current Mileage', 'वर्तमान माइलेज')}</span>
              <div class="mileage-bar-track"><div id="mil-bar-curr" class="mileage-bar-fill" style="width:${currWidth}%;background:${mil.isPoorPerforming ? '#dc2626' : '#16a34a'};"></div></div>
              <strong id="mil-val-curr" style="text-align:right;color:${mil.isPoorPerforming ? '#dc2626' : '#15803d'};">${mil.current} ${mil.unitLabel}</strong>
            </div>
          </div>

          ${
            canLog
              ? `<form id="mileage-analysis-form" data-vehicle-id="${escapeHTML(v.id)}" style="margin-top:12px;padding-top:12px;border-top:1px dashed #cbd5e1;">
                  <div class="form-grid-3">
                    <div class="form-group" style="margin-bottom:8px;">
                      <label for="mil-orig">${L('Original Mileage', 'मूल माइलेज')} (${mil.unitLabel})</label>
                      <input type="number" step="0.1" min="0.5" id="mil-orig" value="${mil.original}" required />
                    </div>
                    <div class="form-group" style="margin-bottom:8px;">
                      <label for="mil-curr">${L('Current Mileage', 'वर्तमान माइलेज')} (${mil.unitLabel})</label>
                      <input type="number" step="0.1" min="0.1" id="mil-curr" value="${mil.current}" required />
                    </div>
                    <div class="form-group" style="margin-bottom:8px;">
                      <div class="form-label-row">
                        <label for="mil-drop-pct">${L('Mileage Drop (%)', 'माइलेज अंतर (%)')}</label>
                        <span id="mil-box-pill" class="date-days-pill ${mil.isPoorPerforming ? 'is-exp' : 'is-ok'}">${mil.isPoorPerforming ? L('Alert', 'अलर्ट') : L('Normal', 'सामान्य')}</span>
                      </div>
                      <input type="text" id="mil-drop-pct" class="live-calc-input ${mil.isPoorPerforming ? 'is-alert' : 'is-ok'}" value="${escapeHTML(mil.varianceLabel)}" readonly tabindex="-1" />
                      <input type="hidden" id="mil-threshold" value="${mil.thresholdPct}" />
                    </div>
                  </div>
                  <div style="display:flex;justify-content:flex-end;">
                    <button type="submit" class="btn btn-primary btn-xs">${L('Recalculate & Save Mileage', 'माइलेज गणना व सेव करें')}</button>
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
      return `<div class="timeline-item" style="color:#64748b;text-align:center;">${L('No maintenance job cards logged for this period.', 'इस अवधि के लिए कोई मरम्मत जॉब कार्ड दर्ज नहीं है।')}</div>`;
    }
    return filteredItems
      .map(
        (j) => `
            <div class="timeline-item">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-weight:700;color:#0b1f3a;">
                <span>${escapeHTML(j.id)} • ${escapeHTML(j.date)}</span>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span>₹${formatNumber(j.cost)} (${escapeHTML(tJobState(j.state))})</span>
                  <button type="button" class="btn btn-outline btn-xs" data-print-job="${escapeHTML(v.id)}:${escapeHTML(j.id)}">${L('Print Card', 'कार्ड प्रिंट')}</button>
                  ${
                    canLog && j.state === 'In Progress'
                      ? `<button type="button" class="btn btn-primary btn-xs" data-complete-job="${escapeHTML(v.id)}:${escapeHTML(j.id)}">${L('Mark Completed', 'पूर्ण चिह्नित करें')}</button>`
                      : ''
                  }
                </div>
              </div>
              <div style="margin-top:4px;font-weight:600;">${escapeHTML(j.work)}</div>
              <div style="font-size:0.75rem;color:#64748b;margin-top:2px;">${L('Workshop:', 'वर्कशॉप:')} ${escapeHTML(j.workshop)}</div>
              ${
                j.jobCardFile || j.billFile
                  ? `<div style="margin-top:7px;display:flex;flex-wrap:wrap;gap:6px;">
                      ${j.jobCardFile ? `<button type="button" class="attachment-chip" data-view-attachment="${escapeHTML(v.id)}:${escapeHTML(j.id)}:jobCardFile">&#128196; ${L('Job Card:', 'जॉब कार्ड:')} ${escapeHTML(j.jobCardFile.name)}</button>` : ''}
                      ${j.billFile ? `<button type="button" class="attachment-chip" data-view-attachment="${escapeHTML(v.id)}:${escapeHTML(j.id)}:billFile">&#129534; ${L('Repair Bill:', 'मरम्मत बिल:')} ${escapeHTML(j.billFile.name)}</button>` : ''}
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
          ${hideHeading ? '' : `<h3 style="margin:0;border:none;padding:0;">${L('3-to-5-Year Repair &amp; Maintenance Expense History', '3 से 5 वर्ष का मरम्मत एवं सर्विसिंग व्यय विवरण')}</h3>`}
          <select id="expense-year-filter" class="mt-select mt-select-sm" data-vehicle-id="${escapeHTML(v.id)}">
            <option value="all" ${effectiveFilter === 'all' ? 'selected' : ''}>${L(`All Years (${exp.years.length} yrs • ${exp.sorted.length} records)`, `सभी वर्ष (${exp.years.length} वर्ष • ${exp.sorted.length} रिकॉर्ड)`)}</option>
            ${exp.years.map((yr) => `<option value="${escapeHTML(yr)}" ${effectiveFilter === yr ? 'selected' : ''}>${L('Year', 'वर्ष')} ${escapeHTML(yr)} (₹${formatNumber(exp.byYear[yr])})</option>`).join('')}
          </select>
        </div>

        <div class="expense-kpi-grid">
          <div class="expense-kpi-card"><span>${L('5-Yr Rolling Spend', '5-वर्षीय कुल खर्च')}</span><strong>₹${formatNumber(exp.fiveYearCost)}</strong></div>
          <div class="expense-kpi-card"><span>${L(`Year ${exp.currentYear} Spend`, `वर्ष ${exp.currentYear} खर्च`)}</span><strong>₹${formatNumber(exp.thisYearCost)}</strong></div>
          <div class="expense-kpi-card"><span>${L('Avg Expense / Year', 'औसत वार्षिक खर्च')}</span><strong>₹${formatNumber(exp.avgAnnual)}</strong></div>
          <div class="expense-kpi-card"><span id="expense-filtered-kpi-title">${effectiveFilter === 'all' ? L('Repair Cost / km', 'मरम्मत खर्च / किमी') : `${L('Filtered', 'फ़िल्टर')} (${escapeHTML(effectiveFilter)})`}</span><strong id="expense-filtered-kpi-val">${effectiveFilter === 'all' ? `₹${exp.costPerKm.toFixed(2)}/${L('km', 'किमी')}` : `₹${formatNumber(filteredTotal)} (${filteredItems.length})`}</strong></div>
        </div>

        ${
          exp.years.length > 0
            ? `<div class="expense-chart-box">
                ${exp.years
                  .map((yr) => {
                    const pct = Math.max(4, Math.round((exp.byYear[yr] / exp.maxYearCost) * 100));
                    return `
                    <div class="expense-bar-row">
                      <strong>${escapeHTML(yr)}</strong>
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
                <div style="font-size:0.8rem;font-weight:800;text-transform:uppercase;color:#0b1f3a;margin-bottom:10px;">${L('+ Upload Digital Job Card &amp; Repair Bill', '+ डिजिटल जॉब कार्ड एवं मरम्मत बिल अपलोड करें')}</div>
                <div class="form-grid-2">
                  <div class="form-group"><label for="ana-job-date">${L('Service / Bill Date', 'सर्विस / बिल तिथि')}</label><input type="date" id="ana-job-date" value="${todayISO}" required /></div>
                  <div class="form-group"><label for="ana-job-cost">${L('Total Repair Cost (INR)', 'कुल मरम्मत लागत (₹)')}</label><input type="number" id="ana-job-cost" step="0.01" min="0" value="4200" required /></div>
                  <div class="form-group"><label for="ana-job-workshop">${L('Workshop Details', 'वर्कशॉप का विवरण')}</label><input type="text" id="ana-job-workshop" value="${escapeHTML(L('Police Lines MT Workshop, Ayodhya', 'पुलिस लाइन्स MT वर्कशॉप, अयोध्या'))}" required /></div>
                  <div class="form-group"><label for="ana-job-work">${L('Repair / Work Summary', 'मरम्मत / कार्य विवरण')}</label><input type="text" id="ana-job-work" placeholder="${L('e.g., Clutch plate replacement & service', 'जैसे: क्लच प्लेट बदलना एवं सर्विस')}" required /></div>
                  <div class="form-group"><label for="ana-job-card-file">${L('Digital Job Card (PDF / Image)', 'डिजिटल जॉब कार्ड (PDF / फोटो)')}</label><div class="bill-upload-box"><input type="file" id="ana-job-card-file" accept="image/*,.pdf,application/pdf" /></div></div>
                  <div class="form-group"><label for="ana-bill-file">${L('Digital Repair Bill (PDF / Image)', 'डिजिटल मरम्मत बिल (PDF / फोटो)')}</label><div class="bill-upload-box"><input type="file" id="ana-bill-file" accept="image/*,.pdf,application/pdf" /></div></div>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
                  <label style="display:flex;align-items:center;gap:7px;font-size:0.8rem;font-weight:600;"><input type="checkbox" id="ana-mark-maint" ${v.status === 'Under Maintenance' ? 'checked' : ''} /> ${L('Mark vehicle "Under Maintenance"', 'वाहन को "मरम्मत में" चिह्नित करें')}</label>
                  <button type="submit" class="btn btn-gold btn-sm">${L('Save Expense &amp; Digital Bills', 'खर्च एवं बिल सेव करें')}</button>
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
        <h3>${L('Fuel &amp; Logbook Reconciliation', 'ईंधन एवं लॉगबुक मिलान')}</h3>
        ${
          canLog
            ? `<form id="fuel-log-form" data-vehicle-id="${escapeHTML(v.id)}" data-prev-odo="${prevOdo}" data-expected-kmpl="${expectedKmpl}" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px;margin-bottom:14px;">
                <div class="form-grid-2">
                  <div class="form-group"><label for="fl-date">${L('Issue Date', 'जारी तिथि')}</label><input type="date" id="fl-date" value="${todayISO}" required /></div>
                  <div class="form-group"><label for="fl-liters">${L('Fuel Issued (Liters)', 'जारी ईंधन (लीटर)')}</label><input type="number" step="0.1" min="0.5" id="fl-liters" placeholder="${L('e.g., 35', 'जैसे: 35')}" required /></div>
                  <div class="form-group"><label for="fl-odo">${L('New Odometer', 'नया ओडोमीटर')} (${L('Prev:', 'पिछला:')} ${formatNumber(prevOdo)} ${L('km', 'किमी')})</label><input type="number" min="${prevOdo + 1}" id="fl-odo" placeholder="${L(`Above ${formatNumber(prevOdo)} km`, `${formatNumber(prevOdo)} किमी से अधिक`)}" required /></div>
                  <div class="form-group"><label for="fl-slip">${L('Fuel Slip Ref', 'ईंधन स्लिप नंबर')}</label><input type="text" id="fl-slip" placeholder="${L('e.g., SLIP-8842', 'जैसे: SLIP-8842')}" /></div>
                </div>
                <div class="form-group"><label for="fl-notes">${L('Duty / Remarks', 'ड्यूटी / टिप्पणी')}</label><input type="text" id="fl-notes" placeholder="${L('e.g., Sector patrol duty', 'जैसे: सेक्टर गश्त ड्यूटी')}" /></div>
                <div id="fl-live-preview" class="hidden live-calc-strip" style="margin-bottom:10px;"></div>
                <div style="display:flex;justify-content:flex-end;"><button type="submit" class="btn btn-gold btn-sm">${L('Reconcile &amp; Save Fuel Entry', 'ईंधन प्रविष्टि जांचें एवं सेव करें')}</button></div>
              </form>`
            : ''
        }
        <div class="timeline-list">
          ${
            logs.length === 0
              ? `<div class="timeline-item" style="color:#64748b;text-align:center;">${L('No fuel logbook entries recorded for this vehicle yet.', 'इस वाहन के लिए अभी कोई ईंधन प्रविष्टि दर्ज नहीं है।')}</div>`
              : logs
                  .map((l) => {
                    const cardCls = l.reconciliationStatus === 'Discrepancy' ? 'is-discrepancy' : l.reconciliationStatus === 'Minor Variance' ? 'is-minor' : '';
                    const badgeCls = l.reconciliationStatus === 'Discrepancy' ? 'fuel-status-discrepancy' : l.reconciliationStatus === 'Minor Variance' ? 'fuel-status-minor' : 'fuel-status-verified';
                    return `
              <div class="fuel-log-card ${cardCls}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${escapeHTML(l.id)} • ${escapeHTML(l.date)} • ${escapeHTML(l.slipNo)}</strong>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="fuel-status-badge ${badgeCls}">${escapeHTML(tFuelStatus(l.reconciliationStatus))}</span>
                    ${canDeleteFuel ? `<button type="button" class="btn btn-outline btn-xs" data-edit-fuel="${escapeHTML(v.id)}:${escapeHTML(l.id)}">${L('Edit', 'संपादित')}</button><button type="button" class="btn btn-danger-outline btn-xs" data-del-fuel="${escapeHTML(v.id)}:${escapeHTML(l.id)}">${L('Del', 'हटाएं')}</button>` : ''}
                  </div>
                </div>
                <div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:12px;font-size:0.79rem;">
                  <span>${L('Fuel:', 'ईंधन:')} <strong>${l.liters} ${L('L', 'ली.')}</strong></span>
                  <span>${L('Odo:', 'ओडोमीटर:')} <strong>${formatNumber(l.prevOdometer)} &rarr; ${formatNumber(l.odometer)} ${L('km', 'किमी')}</strong> (${formatNumber(l.distance)} ${L('km', 'किमी')})</span>
                  <span>${L('Eff:', 'माइलेज:')} <strong>${l.efficiency} ${unitLabel}</strong> (${L('Exp:', 'अनुमानित:')} ${l.expectedLiters} ${L('L', 'ली.')})</span>
                </div>
                <div style="margin-top:4px;font-size:0.76rem;color:${l.reconciliationStatus === 'Discrepancy' ? '#b91c1c' : '#475569'};font-weight:${l.reconciliationStatus === 'Discrepancy' ? '700' : '500'};">${escapeHTML(global.MTData && global.MTData.formatFuelReason ? global.MTData.formatFuelReason(l) : l.reason)}</div>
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
  let lastModalOpenerId = null;
  let pendingConfirmCallback = null;

  function openModal({ eyebrow, title, bodyHTML }) {
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot.classList.contains('hidden')) {
      lastModalOpener = document.activeElement;
      lastModalOpenerId = lastModalOpener && lastModalOpener.id ? lastModalOpener.id : null;
    }
    const modalBody = document.getElementById('modal-body');
    document.getElementById('modal-eyebrow').textContent = eyebrow || L('Ayodhya Police MT Branch', 'अयोध्या पुलिस MT शाखा');
    document.getElementById('modal-title').textContent = title || L('Details', 'विवरण');
    modalBody.innerHTML = bodyHTML;
    modalBody.scrollTop = 0;
    modalRoot.classList.remove('hidden');
    document.body.classList.add('modal-open');
    const dialog = document.getElementById('modal-dialog-box');
    const firstBodyFocusable = modalBody.querySelector('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]');
    const firstDialogFocusable = dialog && dialog.querySelector('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href]');
    const firstFocusable = firstBodyFocusable || firstDialogFocusable;
    if (firstFocusable) firstFocusable.focus();
  }

  function closeModal() {
    document.getElementById('modal-root').classList.add('hidden');
    document.body.classList.remove('modal-open');
    pendingConfirmCallback = null;
    let target = lastModalOpener;
    if ((!target || !document.contains(target)) && lastModalOpenerId) {
      target = document.getElementById(lastModalOpenerId);
    }
    if (target && typeof target.focus === 'function' && document.contains(target) && !target.disabled) {
      target.focus();
    }
    lastModalOpener = null;
    lastModalOpenerId = null;
  }

  function openConfirmModal({ eyebrow = L('Confirm Action', 'कार्रवाई की पुष्टि करें'), title, message, confirmLabel = L('Confirm', 'पुष्टि करें'), dangerous = false, onConfirm }) {
    openModal({
      eyebrow,
      title,
      bodyHTML: `
        <p style="margin:0 0 18px;font-size:0.9rem;color:#334155;line-height:1.5;">${escapeHTML(message)}</p>
        <div class="modal-actions-bar">
          <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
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
    let headerReg = L('Draft Vehicle', 'ड्राफ्ट वाहन');
    let headerName = L('Condition Photo Preview', 'वाहन फोटो पूर्वावलोकन');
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
    const catMeta = getPhotoCategories().find((c) => c.key === category) || { label: category };
    const safeSrc = isSafeMediaUrl(photo.dataUrl, false) ? photo.dataUrl : '';
    openModal({
      eyebrow: `${L('Vehicle Digital Profile', 'वाहन डिजिटल प्रोफ़ाइल')} • ${headerReg}`,
      title: `${catMeta.label} — ${headerName}`,
      bodyHTML: `
        <div class="lightbox-stage">
          ${safeSrc ? `<img src="${escapeHTML(safeSrc)}" alt="${escapeHTML(catMeta.label)}" />` : `<div style="padding:24px;color:#b91c1c;font-weight:700;">${L('Blocked invalid image URL.', 'अमान्य फोटो URL अवरुद्ध किया गया।')}</div>`}
          <p style="margin:10px 0 0;font-size:0.82rem;color:#475569;">${L('File:', 'फ़ाइल:')} <strong>${escapeHTML(photo.fileName || 'condition.jpg')}</strong> • ${L('Uploaded:', 'अपलोड:')} <strong>${escapeHTML(photo.uploadedAt || '')}</strong></p>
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
      title: `${kind === 'jobCardFile' ? L('Digital Job Card', 'डिजिटल जॉब कार्ड') : L('Digital Repair Bill', 'डिजिटल मरम्मत बिल')} — ${file.name}`,
      bodyHTML: `
        <div class="lightbox-stage">
          ${
            !safeUrl
              ? `<div style="padding:24px;color:#b91c1c;font-weight:700;">${L('Blocked attachment: unsafe or unrecognized file URL.', 'असुरक्षित फ़ाइल URL अवरुद्ध किया गया।')}</div>`
              : isPDF
              ? `<iframe src="${escapeHTML(safeUrl)}" title="${escapeHTML(file.name)}" referrerpolicy="no-referrer" style="width:100%;height:58vh;border:1px solid #cbd5e1;border-radius:8px;"></iframe>`
              : `<img src="${escapeHTML(safeUrl)}" alt="${escapeHTML(file.name)}" />`
          }
        </div>
        ${
          safeUrl
            ? `<div class="modal-actions-bar">
                <a href="${escapeHTML(safeUrl)}" download="${escapeHTML(file.name)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">${L('Download File', 'फ़ाइल डाउनलोड करें')}</a>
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
      eyebrow: L('Operational & Compliance Renewal', 'संचालन एवं दस्तावेज़ नवीनीकरण'),
      title: `${L('Update', 'अपडेट करें')} ${v.regNo} (${v.fullName})`,
      bodyHTML: `
        <form id="ops-update-form" data-vehicle-id="${escapeHTML(v.id)}">
          <div class="form-grid-2">
            <div class="form-group">
              <label for="ops-status">${L('Operational Status', 'संचालन स्थिति')}</label>
              <select id="ops-status" required>
                <option value="Active" ${v.status === 'Active' ? 'selected' : ''}>${L('Active / On Duty', 'सक्रिय / ड्यूटी पर (Active)')}</option>
                <option value="Under Maintenance" ${v.status === 'Under Maintenance' ? 'selected' : ''}>${L('Under Maintenance', 'मरम्मत में (Maintenance)')}</option>
                <option value="Reserve" ${v.status === 'Reserve' ? 'selected' : ''}>${L('Police Lines Reserve', 'पुलिस लाइन रिज़र्व (Reserve)')}</option>
              </select>
            </div>
            <div class="form-group">
              <label for="ops-odometer">${L('Odometer Reading (km)', 'ओडोमीटर (कुल किमी)')}</label>
              <input type="number" id="ops-odometer" min="0" value="${v.odometer}" required />
              <div id="ops-odo-delta" data-base-odo="${v.odometer}" class="live-calc-note">${L('Recorded:', 'दर्ज:')} ${formatNumber(v.odometer)} ${L('km', 'किमी')}</div>
            </div>
            <div class="form-group">${dateLabelWithPill('ops-svc', L('Next Servicing Due', 'अगली सर्विसिंग तिथि'), svcDate)}<input type="date" id="ops-svc" data-live-date-pill value="${escapeHTML(svcDate)}" required /></div>
            <div class="form-group">${dateLabelWithPill('ops-puc', L('PUC Expiry', 'PUC वैधता तिथि'), v.documents.pucExpiry)}<input type="date" id="ops-puc" data-live-date-pill value="${escapeHTML(v.documents.pucExpiry)}" required /></div>
            <div class="form-group">${dateLabelWithPill('ops-fit', L('Fitness Expiry', 'फिटनेस वैधता तिथि'), v.documents.fitnessExpiry)}<input type="date" id="ops-fit" data-live-date-pill value="${escapeHTML(v.documents.fitnessExpiry)}" required /></div>
            <div class="form-group">${dateLabelWithPill('ops-rc', L('RC Validity', 'RC वैधता तिथि'), v.documents.rcExpiry)}<input type="date" id="ops-rc" data-live-date-pill value="${escapeHTML(v.documents.rcExpiry)}" required /></div>
          </div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
            <button type="submit" class="btn btn-primary btn-sm">${L('Save Status &amp; Compliance Dates', 'स्थिति व दस्तावेज़ तिथियां सेव करें')}</button>
          </div>
        </form>
      `
    });
  }

  function openChangePasswordModal() {
    const user = store.state.currentUser;
    if (!user) return;
    openModal({
      eyebrow: L('Officer Security & Credentials', 'अधिकारी सुरक्षा एवं पासवर्ड'),
      title: `${user.officerName} (${tRoleTitle(user.title)})`,
      bodyHTML: `
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;margin-bottom:16px;font-size:0.82rem;color:#334155;display:grid;gap:4px;">
          <div><strong>${L('Email:', 'ईमेल:')}</strong> ${escapeHTML(user.email || '-')}</div>
          <div><strong>${L('Badge / Officer ID:', 'बैज / अधिकारी आईडी:')}</strong> ${escapeHTML(user.badgeId || '-')}</div>
          <div><strong>${L('Assigned Role:', 'निर्धारित भूमिका:')}</strong> ${escapeHTML(tRoleTitle(user.title))}</div>
        </div>
        <form id="change-password-modal-form" novalidate>
          <div class="form-group">
            <label for="cp-new-password">${L('New Password', 'नया पासवर्ड')}</label>
            <input type="password" id="cp-new-password" autocomplete="new-password" placeholder="${L('Minimum 8 characters', 'न्यूनतम 8 अक्षर')}" minlength="8" required />
          </div>
          <div class="form-group">
            <label for="cp-confirm-password">${L('Confirm New Password', 'नया पासवर्ड कन्फर्म करें')}</label>
            <input type="password" id="cp-confirm-password" autocomplete="new-password" placeholder="${L('Re-enter New Password', 'पासवर्ड दोबारा दर्ज करें')}" minlength="8" required />
          </div>
          <div id="cp-modal-error" class="form-error hidden" role="alert"></div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
            <button type="submit" id="cp-submit-btn" class="btn btn-primary btn-sm">${L('Update Password', 'पासवर्ड अपडेट करें')}</button>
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
      eyebrow: L('User & RBAC Directory', 'यूज़र एवं भूमिका निर्देशिका'),
      title: `${L('Edit Officer', 'अधिकारी संपादित करें')} — ${u.officer_name || u.email}`,
      bodyHTML: `
        <form id="officer-edit-form" data-row-id="${escapeHTML(u.id)}">
          <div class="form-group">
            <label for="eo-name">${L('Officer Full Name', 'अधिकारी का पूरा नाम')}</label>
            <input type="text" id="eo-name" value="${escapeHTML(u.officer_name || '')}" required />
          </div>
          <div class="form-group">
            <label for="eo-badge">${L('Badge / PNO / Officer ID', 'बैज / PNO / अधिकारी आईडी')}</label>
            <input type="text" id="eo-badge" value="${escapeHTML(u.badge_id || '')}" required />
          </div>
          <div class="form-group">
            <label for="eo-role">${L('Portal Role', 'पोर्टल भूमिका')}</label>
            <select id="eo-role" ${isSelf ? 'disabled' : ''}>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>${L('Admin', 'एडमिन (Admin)')}</option>
              <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>${L('Super Admin', 'सुपर एडमिन (Super Admin)')}</option>
            </select>
          </div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
            <button type="submit" class="btn btn-primary btn-sm">${L('Save Officer Profile', 'अधिकारी प्रोफ़ाइल सेव करें')}</button>
          </div>
        </form>
      `
    });
  }

  function openAddAdminModal() {
    openModal({
      eyebrow: L('Super Admin • User & Operator Management', 'सुपर एडमिन • यूज़र एवं ऑपरेटर प्रबंधन'),
      title: L('Create MT Section Operator / Admin', 'नया MT ऑपरेटर / एडमिन जोड़ें'),
      bodyHTML: `
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;">
          ${L(
            'New MT Section Operators receive <strong>Admin</strong> permissions for data entry (adding/editing vehicles, photos, fuel logbook, workshop job cards, compliance updates, and reports). Vehicle deletion, audit logs, and user management remain restricted to Super Admin.',
            'नए MT अनुभाग ऑपरेटर को डेटा एंट्री के लिए <strong>एडमिन (Admin)</strong> अनुमतियां मिलेंगी (वाहन जोड़ना/संपादित करना, फ़ोटो, ईंधन लॉगबुक, मरम्मत जॉब कार्ड, दस्तावेज़ अपडेट और रिपोर्ट)। वाहन हटाना, ऑडिट लॉग और यूज़र प्रबंधन केवल सुपर एडमिन तक सीमित रहेंगे।'
          )}
        </div>
        <form id="add-admin-officer-form" novalidate>
          <div class="form-group">
            <label for="na-name">${L('Operator / Officer Full Name', 'ऑपरेटर / अधिकारी का पूरा नाम')}</label>
            <input type="text" id="na-name" placeholder="${L('e.g., Const. Amit Verma (MT Operator)', 'जैसे: आरक्षी अमित वर्मा (MT ऑपरेटर)')}" required />
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label for="na-username">${L('Login ID / Username', 'लॉगिन आईडी / यूज़रनेम')}</label>
              <input type="text" id="na-username" autocomplete="off" placeholder="mt_operator_1" required />
            </div>
            <div class="form-group">
              <label for="na-email">${L('Official Email (Optional)', 'ईमेल पता (वैकल्पिक)')}</label>
              <input type="email" id="na-email" autocomplete="off" placeholder="${L('Auto-set if left blank', 'खाली छोड़ने पर स्वतः बनेगा')}" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label for="na-badge">${L('Badge / PNO ID (Optional)', 'बैज / PNO आईडी (वैकल्पिक)')}</label>
              <input type="text" id="na-badge" placeholder="MTO-AYD-02" />
            </div>
            <div class="form-group">
              <label for="na-password">${L('Password (min 8 chars)', 'पासवर्ड (न्यूनतम 8 अक्षर)')}</label>
              <div class="password-input-wrap">
                <input type="password" id="na-password" autocomplete="new-password" placeholder="${L('Minimum 8 characters', 'न्यूनतम 8 अक्षर')}" minlength="8" required />
                <button type="button" id="toggle-na-pwd-btn" class="icon-btn-inline" aria-label="${L('Show password', 'पासवर्ड देखें')}">${L('Show', 'दिखाएं')}</button>
              </div>
            </div>
          </div>
          <div id="na-modal-error" class="form-error hidden" role="alert"></div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
            <button type="submit" id="na-submit-btn" class="btn btn-gold btn-sm">${L('+ Create MT Operator', '+ MT ऑपरेटर बनाएं')}</button>
          </div>
        </form>
      `
    });
  }

  function openOfficerResetPasswordModal(rowId) {
    const u = (store.state.userRoles || []).find((r) => r.id === rowId);
    if (!u) return;
    openModal({
      eyebrow: L('Super Admin • Operator Security', 'सुपर एडमिन • ऑपरेटर सुरक्षा'),
      title: `${L('Set Password:', 'पासवर्ड सेट करें:')} ${u.officer_name || u.username || u.email}`,
      bodyHTML: `
        <form id="officer-reset-pwd-form" data-row-id="${escapeHTML(u.id)}" novalidate>
          <div style="font-size:0.8rem;color:#475569;margin-bottom:12px;">
            ${escapeHTML(L('Login ID:', 'लॉगिन आईडी:'))} <code>${escapeHTML(u.username || u.email)}</code> • ${escapeHTML(u.email)}
          </div>
          <div class="form-group">
            <label for="rp-new-password">${L('New Password (min 8 chars)', 'नया पासवर्ड (न्यूनतम 8 अक्षर)')}</label>
            <div class="password-input-wrap">
              <input type="password" id="rp-new-password" autocomplete="new-password" placeholder="${L('Minimum 8 characters', 'न्यूनतम 8 अक्षर')}" minlength="8" required />
              <button type="button" id="toggle-rp-pwd-btn" class="icon-btn-inline" aria-label="${L('Show password', 'पासवर्ड देखें')}">${L('Show', 'दिखाएं')}</button>
            </div>
          </div>
          <div id="rp-modal-error" class="form-error hidden" role="alert"></div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
            <button type="submit" id="rp-submit-btn" class="btn btn-primary btn-sm">${L('Update Operator Password', 'ऑपरेटर पासवर्ड अपडेट करें')}</button>
          </div>
        </form>
      `
    });
  }

  function openOperatorCredentialsModal({ officerName, loginId, email, badgeId, password, isReset = false }) {
    const portalUrl = 'https://mt.ayodhyapolice.in';
    const summaryText = [
      `${L('Ayodhya Police MT Fleet Portal:', 'अयोध्या पुलिस MT फ्लीट पोर्टल:')} ${portalUrl}`,
      `${L('Operator / Officer:', 'ऑपरेटर / अधिकारी:')} ${officerName}`,
      `${L('Login ID:', 'लॉगिन आईडी:')} ${loginId}`,
      email && email !== loginId ? `${L('Email:', 'ईमेल:')} ${email}` : null,
      badgeId ? `${L('Badge / PNO:', 'बैज / PNO:')} ${badgeId}` : null,
      `${L('Password:', 'पासवर्ड:')} ${password}`
    ]
      .filter(Boolean)
      .join('\n');

    openModal({
      eyebrow: L('MT Section Access Ready', 'MT अनुभाग लॉगिन तैयार'),
      title: isReset
        ? L('Updated Operator Login Credentials', 'अपडेटेड ऑपरेटर लॉगिन विवरण')
        : L('MT Operator Account Created', 'MT ऑपरेटर खाता बन गया'),
      bodyHTML: `
        <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:12px 14px;margin-bottom:14px;font-size:0.82rem;color:#166534;">
          ${L(
            'Share these login details with the MT Section operator so they can sign in and start entering fleet, fuel, and maintenance records immediately.',
            'यह लॉगिन विवरण MT अनुभाग ऑपरेटर के साथ साझा करें ताकि वे तुरंत लॉगिन करके वाहन, ईंधन और मरम्मत डेटा भर सकें।'
          )}
        </div>
        <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:12px 14px;font-size:0.84rem;display:grid;gap:7px;">
          <div><strong>${L('Portal URL:', 'पोर्टल लिंक:')}</strong> <code style="user-select:all;">${portalUrl}</code></div>
          <div><strong>${L('Operator Name:', 'ऑपरेटर नाम:')}</strong> ${escapeHTML(officerName)}</div>
          <div><strong>${L('Login ID (Username):', 'लॉगिन आईडी (यूज़रनेम):')}</strong> <code style="font-size:0.9rem;user-select:all;">${escapeHTML(loginId)}</code></div>
          <div><strong>${L('Email (Alternate Login):', 'ईमेल (वैकल्पिक लॉगिन):')}</strong> <code style="user-select:all;">${escapeHTML(email)}</code></div>
          ${badgeId ? `<div><strong>${L('Badge / PNO:', 'बैज / PNO:')}</strong> <code style="user-select:all;">${escapeHTML(badgeId)}</code></div>` : ''}
          <div><strong>${L('Password:', 'पासवर्ड:')}</strong> <code style="font-size:0.9rem;user-select:all;">${escapeHTML(password)}</code></div>
        </div>
        <div class="modal-actions-bar" style="margin-top:16px;">
          <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Close', 'बंद करें')}</button>
          <button type="button" class="btn btn-gold btn-sm" id="copy-operator-creds-btn" data-copy-text="${escapeHTML(summaryText)}">${L('Copy Login Details', 'लॉगिन विवरण कॉपी करें')}</button>
        </div>
      `
    });
  }

  function openFuelEditModal(vehicleId, logId) {
    const v = store.getVehicleById(vehicleId);
    if (!v) return;
    const log = (v.fuelLogs || []).find((f) => f.id === logId);
    if (!log) return;
    openModal({
      eyebrow: `${L('Fuel Log Correction', 'ईंधन लॉग संशोधन')} • ${v.regNo}`,
      title: `${L('Edit Slip', 'स्लिप संपादित करें')} ${log.slipNo} (${log.id})`,
      bodyHTML: `
        <form id="fuel-edit-form" data-vehicle-id="${escapeHTML(v.id)}" data-log-id="${escapeHTML(log.id)}">
          <div class="form-grid-2">
            <div class="form-group"><label for="fe-date">${L('Issue Date', 'जारी तिथि')}</label><input type="date" id="fe-date" value="${escapeHTML(log.date)}" required /></div>
            <div class="form-group"><label for="fe-slip">${L('Slip Number', 'स्लिप नंबर')}</label><input type="text" id="fe-slip" value="${escapeHTML(log.slipNo)}" required /></div>
            <div class="form-group"><label for="fe-liters">${L('Fuel Issued (Liters)', 'जारी ईंधन (लीटर)')}</label><input type="number" step="0.1" min="0.5" id="fe-liters" value="${log.liters}" required /></div>
            <div class="form-group"><label for="fe-prev-odo">${L('Previous Odometer (km)', 'पिछला ओडोमीटर (किमी)')}</label><input type="number" min="0" id="fe-prev-odo" value="${log.prevOdometer}" required /></div>
            <div class="form-group"><label for="fe-new-odo">${L('New Odometer (km)', 'नया ओडोमीटर (किमी)')}</label><input type="number" min="0" id="fe-new-odo" value="${log.odometer}" required /></div>
            <div class="form-group"><label for="fe-notes">${L('Duty / Remarks', 'ड्यूटी / टिप्पणी')}</label><input type="text" id="fe-notes" value="${escapeHTML(log.notes || '')}" /></div>
          </div>
          <div class="modal-actions-bar">
            <button type="button" class="btn btn-outline btn-sm" id="cancel-modal-btn">${L('Cancel', 'रद्द करें')}</button>
            <button type="submit" class="btn btn-primary btn-sm">${L('Save Correction &amp; Recalculate', 'संशोधन सेव एवं पुनः गणना करें')}</button>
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
    openOfficerResetPasswordModal,
    openOperatorCredentialsModal,
    openFuelEditModal,
    showToast
  };
})(window);
