/* ==========================================================================
   Ayodhya Police MT Branch - Multi-Page Admin Portal Controller & Hash Router
   ========================================================================== */

(function (global) {
  'use strict';

  const { UNITS, getISTDateISO } = global.MTData;
  const store = global.MTStore;
  const ui = global.MTUI;
  const pages = global.MTPages;
  const gpsService = global.MTGpsService;
  const gpsMap = global.MTGpsMap;

  let currentRoute = '/dashboard';
  let lastFormRouteKey = null;
  let gpsStreamTimer = null;
  let recoveryAccessToken = null;

  function parseRoute() {
    const raw = (window.location.hash || '#/dashboard').replace(/^#/, '');
    return raw.startsWith('/') ? raw : `/${raw}`;
  }

  function navigate(route) {
    window.location.hash = `#${route}`;
  }

  function syncDraftFromInputs() {
    const form = document.getElementById('vehicle-wizard-form');
    if (!form) return;
    const d = pages.pageState.formDraft;
    const val = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : null;
    };
    const numOrBlank = (raw) => {
      if (raw === null) return undefined;
      return String(raw).trim() === '' ? '' : Number(raw);
    };
    const strVal = (raw) => (raw === null ? undefined : raw);

    const fields = {
      regNo: strVal(val('vf-regno')),
      callSign: strVal(val('vf-callsign')),
      make: strVal(val('vf-make')),
      model: strVal(val('vf-model')),
      year: numOrBlank(val('vf-year')),
      department: strVal(val('vf-dept')),
      vehicleType: strVal(val('vf-type')),
      fuelType: strVal(val('vf-fuel')),
      engineCC: strVal(val('vf-cc')),
      seating: strVal(val('vf-seating')),
      unit: strVal(val('vf-unit')),
      odometer: numOrBlank(val('vf-odometer')),
      driverName: strVal(val('vf-driver')),
      driverPNO: strVal(val('vf-pno')),
      driverMobile: strVal(val('vf-mobile')),
      chassisNo: strVal(val('vf-chassis')),
      originalMileage: numOrBlank(val('vf-orig-mil')),
      currentMileage: numOrBlank(val('vf-curr-mil')),
      mileageThresholdPct: numOrBlank(val('vf-threshold')),
      serviceExpiry: strVal(val('vf-svc')),
      pucExpiry: strVal(val('vf-puc')),
      fitnessExpiry: strVal(val('vf-fit')),
      rcExpiry: strVal(val('vf-rc')),
      status: strVal(val('vf-status'))
    };
    Object.keys(fields).forEach((k) => {
      if (fields[k] !== undefined) d[k] = fields[k];
    });
  }

  function validateWizardChecks(d, onlyStep = null) {
    const mobileDigits = String(d.driverMobile || '').replace(/\D/g, '');
    const allChecks = [
      { step: 1, id: 'vf-regno', label: 'Registration Number', ok: Boolean(String(d.regNo || '').trim()) },
      { step: 1, id: 'vf-callsign', label: 'Call Sign / Fleet Code', ok: Boolean(String(d.callSign || '').trim()) },
      { step: 1, id: 'vf-make', label: 'Vehicle Make / Brand', ok: Boolean(String(d.make || '').trim()) },
      { step: 1, id: 'vf-model', label: 'Vehicle Model', ok: Boolean(String(d.model || '').trim()) },
      { step: 1, id: 'vf-year', label: 'Manufacturing Year (2000–2035)', ok: d.year !== '' && Number(d.year) >= 2000 && Number(d.year) <= 2035 },
      { step: 2, id: 'vf-unit', label: 'Current Allocation', ok: Boolean(String(d.unit || '').trim()) },
      { step: 2, id: 'vf-odometer', label: 'Current Odometer Reading (0 or greater)', ok: d.odometer !== '' && Number.isFinite(Number(d.odometer)) && Number(d.odometer) >= 0 },
      { step: 2, id: 'vf-driver', label: 'Assigned Driver Name', ok: Boolean(String(d.driverName || '').trim()) },
      { step: 2, id: 'vf-pno', label: 'Badge / PNO Number', ok: Boolean(String(d.driverPNO || '').trim()) },
      { step: 2, id: 'vf-mobile', label: 'Valid Driver Mobile Number (min 10 digits)', ok: mobileDigits.length >= 10 },
      { step: 3, id: 'vf-orig-mil', label: 'Original Mileage (> 0 km/L)', ok: d.originalMileage !== '' && Number.isFinite(Number(d.originalMileage)) && Number(d.originalMileage) > 0 },
      { step: 3, id: 'vf-curr-mil', label: 'Current Mileage (> 0 km/L)', ok: d.currentMileage !== '' && Number.isFinite(Number(d.currentMileage)) && Number(d.currentMileage) > 0 },
      { step: 3, id: 'vf-svc', label: 'Next Servicing Due Date', ok: Boolean(d.serviceExpiry) },
      { step: 3, id: 'vf-puc', label: 'PUC Expiry Date', ok: Boolean(d.pucExpiry) },
      { step: 3, id: 'vf-fit', label: 'Fitness Expiry Date', ok: Boolean(d.fitnessExpiry) },
      { step: 3, id: 'vf-rc', label: 'RC Validity Date', ok: Boolean(d.rcExpiry) }
    ];
    const subset = onlyStep ? allChecks.filter((c) => c.step === onlyStep) : allChecks;
    return subset.find((c) => !c.ok) || null;
  }

  function renderCurrentRoute() {
    const isLoggedIn = Boolean(store.state.currentUser);
    document.getElementById('login-view').classList.toggle('hidden', isLoggedIn);
    document.getElementById('app-view').classList.toggle('hidden', !isLoggedIn);
    if (!isLoggedIn) {
      ui.closeModal();
      const pc = document.getElementById('page-content');
      if (pc && pc.innerHTML) pc.innerHTML = '';
      lastFormRouteKey = null;
      return;
    }

    const route = parseRoute();
    currentRoute = route;

    // Preserve active input focus during live search re-renders
    const activeEl = document.activeElement;
    const activeId = activeEl && activeEl.id;
    const selStart = activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

    const container = document.getElementById('page-content');
    let title = 'Dashboard';
    let html = '';

    if (route === '/fleet/add' || route.startsWith('/fleet/edit/')) {
      if (lastFormRouteKey === route && document.getElementById('vehicle-wizard-form')) {
        syncDraftFromInputs();
      }
    }

    try {
      if (route === '/dashboard' || route === '/') {
        title = 'Dashboard';
        html = pages.renderDashboardPage();
      } else if (route === '/fleet') {
        title = 'Fleet Directory';
        html = pages.renderFleetDirectoryPage();
      } else if (route === '/fleet/add') {
        title = 'Add New Vehicle';
        if (lastFormRouteKey !== route) {
          pages.initFormDraft(null);
          lastFormRouteKey = route;
        }
        html = pages.renderVehicleFormPage(null);
      } else if (route.startsWith('/fleet/edit/')) {
        const editId = decodeURIComponent(route.replace('/fleet/edit/', ''));
        title = 'Edit Vehicle Profile';
        if (lastFormRouteKey !== route) {
          pages.initFormDraft(editId);
          lastFormRouteKey = route;
        }
        html = pages.renderVehicleFormPage(editId);
      } else if (route.startsWith('/fleet/')) {
        const vid = decodeURIComponent(route.replace('/fleet/', ''));
        const v = store.getVehicleById(vid);
        title = v ? `Vehicle Profile — ${v.regNo}` : 'Vehicle Profile';
        html = pages.renderVehicleProfilePage(vid);
      } else if (route === '/maintenance') {
        title = 'Maintenance & Repairs';
        html = pages.renderMaintenancePage();
      } else if (route === '/fuel') {
        title = 'Fuel & Logbook';
        html = pages.renderFuelPage();
      } else if (route === '/alerts') {
        title = 'Compliance & Alerts';
        html = pages.renderAlertsPage();
      } else if (route === '/gps') {
        lastFormRouteKey = null;
        title = 'Live GPS Tracking';
        ui.renderShellChrome(route, title);
        gpsMap.renderGpsPage();
        return;
      } else if (route === '/reports') {
        title = 'Reports & Exports';
        html = pages.renderReportsPage();
      } else if (route === '/admin') {
        title = 'User & Audit Management';
        html = pages.renderAdminPage();
      } else {
        title = 'Dashboard';
        html = pages.renderDashboardPage();
      }
    } catch (renderErr) {
      console.error('Page render error:', renderErr);
      html = `
        <div class="page-card" style="padding:32px;text-align:center;">
          <h2 style="color:#b91c1c;margin-top:0;">Unable to render view</h2>
          <p style="color:#475569;font-size:0.86rem;">${ui.escapeHTML(renderErr && renderErr.message ? renderErr.message : 'An unexpected display error occurred.')}</p>
          <a href="#/dashboard" class="btn btn-primary btn-sm">Reload Dashboard</a>
        </div>
      `;
    }

    if (route !== '/fleet/add' && !route.startsWith('/fleet/edit/')) {
      lastFormRouteKey = null;
    }

    ui.renderShellChrome(route, title);
    container.innerHTML = html;

    if (activeId && ['fleet-search-input', 'gps-search-input', 'admin-audit-search', 'alerts-search-input', 'fuel-filter-search'].includes(activeId)) {
      const restored = document.getElementById(activeId);
      if (restored) {
        restored.focus();
        if (selStart !== null && typeof restored.setSelectionRange === 'function') {
          restored.setSelectionRange(selStart, selStart);
        }
      }
    }
  }

  const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024;

  function compressImageFile(file, maxWidth = 720, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file (JPG, PNG, WEBP).'));
        return;
      }
      if (file.size > MAX_RAW_IMAGE_BYTES) {
        reject(new Error(`Image "${file.name}" exceeds 5 MB limit.`));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read selected image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Could not decode selected image.'));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const width = Math.round(img.width * scale);
          const height = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({
            dataUrl,
            fileName: file.name,
            uploadedAt: getISTDateISO(new Date())
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function readAttachmentFile(file) {
    if (!file) return Promise.resolve(null);
    if (file.type && file.type.startsWith('image/')) {
      return compressImageFile(file, 900, 0.78).then((res) => ({
        name: res.fileName,
        type: 'image/jpeg',
        dataUrl: res.dataUrl,
        uploadedAt: res.uploadedAt
      }));
    }
    const isPDF = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPDF) {
      return Promise.reject(new Error('Only PDF or Image files (JPG, PNG, WEBP) are allowed.'));
    }
    if (file.size > 1.5 * 1024 * 1024) {
      return Promise.reject(new Error(`PDF "${file.name}" exceeds 1.5 MB limit.`));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read PDF file.'));
      reader.onload = () => {
        resolve({
          name: file.name,
          type: 'application/pdf',
          dataUrl: reader.result,
          uploadedAt: getISTDateISO(new Date())
        });
      };
      reader.readAsDataURL(file);
    });
  }

  function setAuthCardMode(mode) {
    const loginForm = document.getElementById('login-form');
    const resetForm = document.getElementById('reset-request-form');
    const recoveryForm = document.getElementById('recovery-update-form');
    const loginErr = document.getElementById('login-error');
    const resetStatus = document.getElementById('reset-request-status');
    const recoveryStatus = document.getElementById('recovery-update-status');

    loginForm.classList.toggle('hidden', mode !== 'login');
    resetForm.classList.toggle('hidden', mode !== 'forgot');
    recoveryForm.classList.toggle('hidden', mode !== 'recovery');

    [loginErr, resetStatus, recoveryStatus].forEach((el) => {
      if (el) el.classList.add('hidden');
    });
  }

  function setupLoginHandlers() {
    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    const submitBtn = document.getElementById('login-submit-btn');
    const errorBox = document.getElementById('login-error');

    const resetIdentInput = document.getElementById('reset-ident');
    const resetStatusBox = document.getElementById('reset-request-status');
    const resetBtn = document.getElementById('reset-request-btn');

    const recNewPwd = document.getElementById('recovery-new-password');
    const recConfirmPwd = document.getElementById('recovery-confirm-password');
    const recStatusBox = document.getElementById('recovery-update-status');
    const recBtn = document.getElementById('recovery-submit-btn');

    document.getElementById('toggle-password-btn').addEventListener('click', (e) => {
      const isPwd = passwordInput.type === 'password';
      passwordInput.type = isPwd ? 'text' : 'password';
      e.currentTarget.textContent = isPwd ? 'Hide' : 'Show';
    });

    document.getElementById('toggle-recovery-pwd-btn').addEventListener('click', (e) => {
      const isPwd = recNewPwd.type === 'password';
      recNewPwd.type = isPwd ? 'text' : 'password';
      e.currentTarget.textContent = isPwd ? 'Hide' : 'Show';
    });

    document.getElementById('forgot-password-link').addEventListener('click', () => {
      resetIdentInput.value = usernameInput.value.trim();
      setAuthCardMode('forgot');
      resetIdentInput.focus();
    });

    document.getElementById('back-to-login-btn').addEventListener('click', () => {
      setAuthCardMode('login');
      usernameInput.focus();
    });

    document.getElementById('recovery-back-btn').addEventListener('click', () => {
      recoveryAccessToken = null;
      setAuthCardMode('login');
    });

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ident = usernameInput.value.trim();
      const pwd = passwordInput.value;
      if (!ident || !pwd) {
        errorBox.textContent = 'Please enter both Officer ID / Email and Password.';
        errorBox.classList.remove('hidden');
        return;
      }

      errorBox.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing In...';

      try {
        const res = await store.loginWithSupabase(ident, pwd);

        if (!res.ok) {
          errorBox.textContent = res.error;
          errorBox.classList.remove('hidden');
          return;
        }

        passwordInput.value = '';
        passwordInput.type = 'password';
        document.getElementById('toggle-password-btn').textContent = 'Show';

        navigate('/dashboard');
        if (res.syncError) {
          ui.showToast(`Signed in as ${res.user.title}. Database sync warning: ${res.syncError}`, 'warning');
        } else {
          ui.showToast(`Signed in as ${res.user.title}`, 'success');
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      }
    });

    document.getElementById('reset-request-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ident = resetIdentInput.value.trim();
      if (!ident) {
        resetStatusBox.className = 'form-error';
        resetStatusBox.textContent = 'Please enter your registered Officer ID or Email.';
        return;
      }

      resetStatusBox.classList.add('hidden');
      resetBtn.disabled = true;
      resetBtn.textContent = 'Sending Reset Link...';

      try {
        const sb = global.MTSupabase;
        if (!sb) throw new Error('Authentication service unavailable. Please refresh the page.');
        const { email } = await sb.requestPasswordReset(ident);
        const [localPart, domainPart] = String(email || '').split('@');
        const maskedEmail =
          localPart && domainPart
            ? `${localPart.slice(0, 2)}***@${domainPart}`
            : 'your registered email';
        resetStatusBox.className = 'form-success';
        resetStatusBox.textContent = `If an account matches, a password reset link has been sent to ${maskedEmail}. Check your inbox to set a new password.`;
      } catch (err) {
        resetStatusBox.className = 'form-error';
        resetStatusBox.textContent = err.message || 'Could not send password reset email.';
      } finally {
        resetBtn.disabled = false;
        resetBtn.textContent = 'Send Password Reset Link';
      }
    });

    document.getElementById('recovery-update-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPwd = recNewPwd.value;
      const confirmPwd = recConfirmPwd.value;
      if (!newPwd || newPwd.length < 8) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = 'Password must be at least 8 characters.';
        return;
      }
      if (newPwd !== confirmPwd) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = 'Passwords do not match. Please re-enter.';
        return;
      }

      recStatusBox.classList.add('hidden');
      recBtn.disabled = true;
      recBtn.textContent = 'Updating Password...';

      try {
        const sb = global.MTSupabase;
        if (!sb) throw new Error('Authentication service unavailable. Please refresh the page.');
        await sb.updateUserPassword(newPwd, recoveryAccessToken);
        recoveryAccessToken = null;
        recNewPwd.value = '';
        recConfirmPwd.value = '';
        recStatusBox.className = 'form-success';
        recStatusBox.textContent = 'Password updated successfully! You can now sign in with your new password.';
        setTimeout(() => setAuthCardMode('login'), 1800);
      } catch (err) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = err.message || 'Failed to update password. The recovery link may have expired.';
      } finally {
        recBtn.disabled = false;
        recBtn.textContent = 'Update Password';
      }
    });
  }

  function setupShellHandlers() {
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-mobile-backdrop');
    const openBtn = document.getElementById('open-sidebar-mobile');

    const openDrawer = () => {
      sidebar.classList.add('mobile-open');
      backdrop.classList.remove('hidden');
      if (openBtn) openBtn.setAttribute('aria-expanded', 'true');
    };
    const closeDrawer = () => {
      sidebar.classList.remove('mobile-open');
      backdrop.classList.add('hidden');
      if (openBtn) openBtn.setAttribute('aria-expanded', 'false');
    };

    if (openBtn) {
      openBtn.setAttribute('aria-expanded', 'false');
      openBtn.addEventListener('click', openDrawer);
    }
    document.getElementById('close-sidebar-mobile').addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('mobile-open')) {
        closeDrawer();
        if (openBtn) openBtn.focus();
      }
    });

    document.getElementById('sidebar-nav').addEventListener('click', (e) => {
      if (e.target.closest('.sidebar-link')) {
        closeDrawer();
      }
    });

    document.getElementById('topbar-user-chip').addEventListener('click', () => {
      ui.openChangePasswordModal();
    });

    document.getElementById('logout-btn').addEventListener('click', () => {
      closeDrawer();
      const loginPwd = document.getElementById('login-password');
      const toggleBtn = document.getElementById('toggle-password-btn');
      if (loginPwd) {
        loginPwd.value = '';
        loginPwd.type = 'password';
      }
      if (toggleBtn) toggleBtn.textContent = 'Show';
      store.logout();
      ui.showToast('Signed out of Ayodhya Police MT Portal.');
    });

    window.addEventListener('hashchange', () => {
      renderCurrentRoute();
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  }

  function setupPageContentHandlers() {
    const pageContent = document.getElementById('page-content');
    let searchTimer = null;

    pageContent.addEventListener('click', async (e) => {
      // Dashboard KPI shortcut
      const kpiLink = e.target.closest('[data-dash-kpi]');
      if (kpiLink) {
        const mode = kpiLink.dataset.dashKpi;
        store.resetFilters();
        if (mode === 'active') {
          store.setFilter({ status: 'Active' });
        }
        return;
      }

      // Fleet Directory actions
      if (e.target.id === 'fleet-reset-btn' || e.target.id === 'fleet-reset-empty-btn') {
        clearTimeout(searchTimer);
        store.resetFilters();
        return;
      }
      if (e.target.id === 'fleet-export-csv-btn') {
        const res = store.exportFilteredCSV('filtered');
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Exported ${res.count} filtered vehicles to CSV.`, 'success');
        return;
      }
      if (e.target.id === 'fleet-export-pdf-btn') {
        e.target.disabled = true;
        try {
          const res = await store.exportFleetPDF('filtered');
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(`Downloaded Filtered PDF Report (${res.count} vehicles).`, 'success');
        } finally {
          e.target.disabled = false;
        }
        return;
      }
      if (e.target.id === 'view-grid-btn') {
        store.setViewMode('grid');
        return;
      }
      if (e.target.id === 'view-table-btn') {
        store.setViewMode('table');
        return;
      }
      const pageBtn = e.target.closest('[data-page]');
      if (pageBtn && !pageBtn.disabled) {
        store.setPage(Number(pageBtn.dataset.page));
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const fuelPageBtn = e.target.closest('[data-fuel-page]');
      if (fuelPageBtn && !fuelPageBtn.disabled) {
        pages.pageState.fuelPage = Number(fuelPageBtn.dataset.fuelPage) || 1;
        renderCurrentRoute();
        return;
      }

      // Vehicle Profile tabs
      const vpTab = e.target.closest('[data-vp-tab]');
      if (vpTab) {
        pages.pageState.profileTab = vpTab.dataset.vpTab;
        renderCurrentRoute();
        return;
      }

      // Add/Edit Wizard Step navigation
      const stepBtn = e.target.closest('[data-wizard-step]');
      if (stepBtn) {
        syncDraftFromInputs();
        const targetStep = Number(stepBtn.dataset.wizardStep);
        if (targetStep > pages.pageState.formStep) {
          const invalid = validateWizardChecks(pages.pageState.formDraft, pages.pageState.formStep);
          if (invalid) {
            const field = document.getElementById(invalid.id);
            if (field) field.focus();
            ui.showToast(`Please enter ${invalid.label} (Step ${invalid.step}).`, 'error');
            return;
          }
        }
        pages.pageState.formStep = targetStep;
        renderCurrentRoute();
        return;
      }

      // Open quick operational/compliance modal
      const opsBtn = e.target.closest('[data-open-ops]');
      if (opsBtn) {
        ui.openOperationalUpdateModal(opsBtn.dataset.openOps);
        return;
      }

      // Lightbox & Attachment previews
      const zoomBox = e.target.closest('[data-zoom-photo]');
      if (zoomBox) {
        const [vid, category] = zoomBox.dataset.zoomPhoto.split(':');
        ui.openPhotoLightbox(vid, category);
        return;
      }
      const attachBtn = e.target.closest('[data-view-attachment]');
      if (attachBtn) {
        const [vid, jobId, kind] = attachBtn.dataset.viewAttachment.split(':');
        ui.openAttachmentViewer(vid, jobId, kind);
        return;
      }

      // Remove condition photo
      const removePhotoBtn = e.target.closest('[data-photo-remove]');
      if (removePhotoBtn) {
        const category = removePhotoBtn.dataset.photoRemove;
        const mode = removePhotoBtn.dataset.photoMode;
        const vid = removePhotoBtn.dataset.vehicleId;
        if (mode === 'form') {
          ui.setDraftFormPhoto(category, null);
          ui.refreshFormPhotoSection(vid);
          ui.showToast(`Removed ${category} condition photo from draft.`);
        } else if (vid) {
          const res = await store.updateVehiclePhotos(vid, { [category]: null });
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(`Removed ${category} photo from ${res.vehicle.regNo}.`);
        }
        return;
      }

      // Delete vehicle (Super Admin)
      const delBtn = e.target.closest('[data-delete-vehicle]');
      if (delBtn) {
        const vid = delBtn.dataset.deleteVehicle;
        const v = store.getVehicleById(vid);
        if (v) {
          const activeWarn =
            v.status === 'Active'
              ? ` Warning: This vehicle is currently marked Active on duty (${v.unit}).`
              : '';
          ui.openConfirmModal({
            eyebrow: 'Condemn / Permanent Removal',
            title: `Remove ${v.regNo} (${v.fullName})?`,
            message: `This will permanently remove ${v.regNo}, its maintenance logs, fuel logs, and photos from the active district registry.${activeWarn}`,
            confirmLabel: 'Confirm Condemn / Remove',
            dangerous: true,
            onConfirm: async () => {
              const res = await store.deleteVehicle(vid);
              if (!res.ok) ui.showToast(res.error, 'error');
              else {
                ui.showToast(`Removed ${v.regNo} from fleet registry.`, 'success');
                navigate('/fleet');
              }
            }
          });
        }
        return;
      }

      // Print Duty Slip & Printable Workshop Job Card
      const printDutyBtn = e.target.closest('[data-print-duty]');
      if (printDutyBtn) {
        const v = store.getVehicleById(printDutyBtn.dataset.printDuty);
        if (v && global.MTReports && global.MTReports.printDutySlip) {
          global.MTReports.printDutySlip(v);
        }
        return;
      }
      const printJobBtn = e.target.closest('[data-print-job]');
      if (printJobBtn) {
        const [vid, jobId] = printJobBtn.dataset.printJob.split(':');
        const v = store.getVehicleById(vid);
        const job = v && (v.maintenanceHistory || []).find((j) => j.id === jobId);
        if (v && job && global.MTReports && global.MTReports.printJobCard) {
          global.MTReports.printJobCard(v, job);
        }
        return;
      }

      // Super Admin Fuel Entry Edit & Delete
      const editFuelBtn = e.target.closest('[data-edit-fuel]');
      if (editFuelBtn) {
        const [vid, logId] = editFuelBtn.dataset.editFuel.split(':');
        ui.openFuelEditModal(vid, logId);
        return;
      }
      const delFuelBtn = e.target.closest('[data-del-fuel]');
      if (delFuelBtn) {
        const [vid, logId] = delFuelBtn.dataset.delFuel.split(':');
        const v = store.getVehicleById(vid);
        const log = v && (v.fuelLogs || []).find((f) => f.id === logId);
        if (v && log) {
          ui.openConfirmModal({
            eyebrow: 'Fuel Logbook Correction',
            title: `Delete Fuel Slip ${log.slipNo}?`,
            message: `Remove ${log.liters} L (${log.date}) for ${v.regNo}? Vehicle odometer and mileage average will recalculate automatically.`,
            confirmLabel: 'Delete Fuel Entry',
            dangerous: true,
            onConfirm: async () => {
              const res = await store.deleteFuelEntry(vid, logId);
              if (!res.ok) ui.showToast(res.error, 'error');
              else ui.showToast(`Deleted fuel slip ${log.slipNo}.`, 'success');
            }
          });
        }
        return;
      }

      // Mark In Progress job card as Completed
      const completeJobBtn = e.target.closest('[data-complete-job]');
      if (completeJobBtn) {
        const [vid, jobId] = completeJobBtn.dataset.completeJob.split(':');
        completeJobBtn.disabled = true;
        const res = await store.completeMaintenanceJob(vid, jobId);
        completeJobBtn.disabled = false;
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Marked ${jobId} as Completed.`, 'success');
        return;
      }

      // Compliance Reminder Tiers & Export
      const tierBtn = e.target.closest('[data-reminder-tier]');
      if (tierBtn) {
        store.setReminderFilter({ tier: tierBtn.dataset.reminderTier });
        return;
      }
      if (e.target.id === 'alerts-export-csv-btn' || e.target.id === 'report-alerts-csv-btn') {
        const { items } = store.getComplianceReminders();
        const isAlertsPage = e.target.id === 'alerts-export-csv-btn';
        let exportItems = items;
        if (isAlertsPage) {
          const activeTier = store.state.reminderTier;
          const activeType = store.state.reminderType;
          const activeDept = pages.pageState.alertsDept || 'all';
          const q = String(pages.pageState.alertsSearch || '').trim().toLowerCase();
          exportItems = items.filter((it) => {
            if (activeTier === 'expired' && it.tier !== 'expired') return false;
            if (activeTier === '7d' && (it.daysLeft < 0 || it.daysLeft > 7)) return false;
            if (activeTier === '15d' && (it.daysLeft < 0 || it.daysLeft > 15)) return false;
            if (activeTier === '30d' && (it.daysLeft < 0 || it.daysLeft > 30)) return false;
            if (activeType !== 'all' && it.docKey !== activeType) return false;
            if (activeDept !== 'all' && it.department !== activeDept) return false;
            if (q && !`${it.regNo} ${it.fullName} ${it.unit} ${it.docLabel}`.toLowerCase().includes(q)) return false;
            return true;
          });
        }
        const res = store.exportComplianceCSV(exportItems);
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Exported ${res.count} compliance alerts to CSV.`, 'success');
        return;
      }
      if (e.target.id === 'fuel-export-csv-btn' || e.target.id === 'report-fuel-csv-btn') {
        const allFuelRows = [];
        const isFuelPage = e.target.id === 'fuel-export-csv-btn';
        const dept = pages.pageState.fuelFilterDept || 'all';
        const status = pages.pageState.fuelFilterStatus || 'all';
        const q = String(pages.pageState.fuelSearch || '').trim().toLowerCase();
        store.state.vehicles.forEach((v) => {
          (v.fuelLogs || []).forEach((log) => {
            if (isFuelPage) {
              if (dept !== 'all' && v.department !== dept) return;
              if (status !== 'all' && log.reconciliationStatus !== status) return;
              if (q && !`${v.regNo} ${v.fullName} ${v.unit} ${log.slipNo} ${log.notes} ${log.reason}`.toLowerCase().includes(q)) return;
            }
            allFuelRows.push({ vehicle: v, log });
          });
        });
        const res = store.exportFuelCSV(allFuelRows);
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Exported ${res.count} fuel log entries to CSV.`, 'success');
        return;
      }

      // Reports & Exports (Full Fleet from Reports Hub)
      if (e.target.id === 'report-fleet-pdf-btn') {
        e.target.disabled = true;
        try {
          const res = await store.exportFleetPDF('all');
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(`Downloaded Fleet PDF Report (${res.count} vehicles).`, 'success');
        } finally {
          e.target.disabled = false;
        }
        return;
      }
      if (e.target.id === 'report-fleet-csv-btn') {
        const res = store.exportFilteredCSV('all');
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Downloaded RTC / CSV Register (${res.count} vehicles).`, 'success');
        return;
      }
      const deptPdfBtn = e.target.closest('[data-dept-export-pdf]');
      if (deptPdfBtn) {
        const dept = deptPdfBtn.dataset.deptExportPdf;
        deptPdfBtn.disabled = true;
        try {
          const res = await store.exportDepartmentPDF(dept);
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(`Downloaded ${dept} PDF Report (${res.count} vehicles).`, 'success');
        } finally {
          deptPdfBtn.disabled = false;
        }
        return;
      }
      const deptCsvBtn = e.target.closest('[data-dept-export-csv]');
      if (deptCsvBtn) {
        const dept = deptCsvBtn.dataset.deptExportCsv;
        const res = store.exportDepartmentCSV(dept);
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Downloaded ${dept} RTC / CSV (${res.count} vehicles).`, 'success');
        return;
      }
      const expPdfBtn = e.target.closest('[data-export-vehicle-pdf]');
      if (expPdfBtn) {
        expPdfBtn.disabled = true;
        try {
          const res = await store.exportVehiclePDF(expPdfBtn.dataset.exportVehiclePdf);
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(`Downloaded PDF Report for ${res.vehicle.regNo}.`, 'success');
        } finally {
          expPdfBtn.disabled = false;
        }
        return;
      }
      const expCsvBtn = e.target.closest('[data-export-vehicle-csv]');
      if (expCsvBtn) {
        const res = store.exportVehicleCSV(expCsvBtn.dataset.exportVehicleCsv);
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Downloaded RTC / CSV for ${res.vehicle.regNo}.`, 'success');
        return;
      }

      // Admin controls
      if (e.target.id === 'admin-add-officer-btn') {
        ui.openAddAdminModal();
        return;
      }
      if (e.target.id === 'admin-clear-demo-btn') {
        const demoCount = (store.state.vehicles || []).filter((v) => /^VEH-\d{3}$/.test(String(v.id || ''))).length;
        if (demoCount === 0) {
          ui.showToast('No demo/sample fleet records remain.', 'info');
          return;
        }
        ui.openConfirmModal({
          eyebrow: 'Pre-Launch Database Cleanup',
          title: `Clear ${demoCount} Demo/Sample Fleet Vehicles?`,
          message: `This will permanently delete the ${demoCount} seeded demo vehicles (VEH-001 to VEH-222) and their sample maintenance, fuel, and compliance logs from Supabase so you can start clean live data entry. Any vehicles you added manually will be preserved.`,
          confirmLabel: `Clear ${demoCount} Demo Vehicles`,
          dangerous: true,
          onConfirm: async () => {
            const res = await store.clearDemoFleetData();
            if (!res.ok) ui.showToast(res.error, 'error');
            else ui.showToast(`Cleared ${res.count} demo/sample fleet vehicles from database.`, 'success');
          }
        });
        return;
      }
      if (e.target.id === 'admin-sync-sb-btn') {
        const res = await store.syncFromSupabase();
        if (res.ok) ui.showToast(`Refreshed ${res.count} fleet vehicle records.`, 'success');
        else ui.showToast(res.error || 'Refresh failed.', 'error');
        return;
      }
      if (e.target.id === 'admin-change-pwd-btn') {
        ui.openChangePasswordModal();
        return;
      }
      if (e.target.id === 'admin-audit-export-btn') {
        const q = String(pages.pageState.auditSearch || '').trim().toLowerCase();
        const filteredLogs = q
          ? store.state.auditLogs.filter((l) => `${l.action} ${l.details} ${l.actor}`.toLowerCase().includes(q))
          : store.state.auditLogs;
        const res = store.exportAuditCSV(filteredLogs);
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Exported ${res.count} audit entries to CSV.`, 'success');
        return;
      }
      const editOfficerBtn = e.target.closest('[data-edit-officer]');
      if (editOfficerBtn) {
        ui.openEditOfficerModal(editOfficerBtn.dataset.editOfficer);
        return;
      }
      const saveRoleBtn = e.target.closest('[data-save-role]');
      if (saveRoleBtn) {
        const rowId = saveRoleBtn.dataset.saveRole;
        const sel = document.getElementById(`role-select-${rowId}`);
        if (!sel) return;
        saveRoleBtn.disabled = true;
        const res = await store.updateOfficerRole(rowId, sel.value);
        saveRoleBtn.disabled = false;
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Updated role for ${res.officer.officer_name || res.officer.email} to ${res.officer.role_title}.`, 'success');
        return;
      }
      const sendResetBtn = e.target.closest('[data-send-reset-officer]');
      if (sendResetBtn) {
        const email = sendResetBtn.dataset.sendResetOfficer;
        ui.openConfirmModal({
          eyebrow: 'Security Confirmation',
          title: 'Send Password Reset Email?',
          message: `This will send a password recovery link to ${email} and record the action in the System Audit Log.`,
          confirmLabel: 'Send Reset Link',
          onConfirm: async () => {
            try {
              const sb = global.MTSupabase;
              if (!sb) throw new Error('Authentication service unavailable.');
              await sb.requestPasswordReset(email);
              store.recordAudit('Password Reset Sent', `Super Admin triggered password reset email to ${email}.`);
              ui.showToast(`Sent password reset email to ${email}.`, 'success');
            } catch (err) {
              ui.showToast(err.message || 'Could not send reset email.', 'error');
            }
          }
        });
        return;
      }

      // GPS Page Interactions
      if (currentRoute === '/gps') {
        if (e.target.id === 'gps-collapse-sidebar-btn') {
          gpsMap.gpsUIState.sidebarCollapsed = !gpsMap.gpsUIState.sidebarCollapsed;
          gpsMap.renderGpsPage();
          return;
        }
        if (e.target.closest('#gps-stream-toggle')) {
          gpsMap.gpsUIState.liveStream = !gpsMap.gpsUIState.liveStream;
          gpsMap.renderGpsPage();
          return;
        }
        if (e.target.id === 'gps-popup-close') {
          gpsMap.gpsUIState.selectedVehicleId = null;
          gpsMap.renderGpsPage();
          return;
        }
        if (e.target.id === 'gps-zoom-in') {
          gpsMap.gpsUIState.zoom = Math.min(2.6, Number((gpsMap.gpsUIState.zoom + 0.25).toFixed(2)));
          gpsMap.renderGpsPage();
          return;
        }
        if (e.target.id === 'gps-zoom-out') {
          gpsMap.gpsUIState.zoom = Math.max(0.8, Number((gpsMap.gpsUIState.zoom - 0.25).toFixed(2)));
          gpsMap.renderGpsPage();
          return;
        }
        if (e.target.id === 'gps-zoom-reset') {
          gpsMap.gpsUIState.zoom = 1.0;
          gpsMap.gpsUIState.panX = 0;
          gpsMap.gpsUIState.panY = 0;
          gpsMap.renderGpsPage();
          return;
        }
        const selBtn = e.target.closest('[data-gps-select]');
        if (selBtn) {
          gpsMap.gpsUIState.selectedVehicleId = selBtn.dataset.gpsSelect;
          gpsMap.renderGpsPage();
        }
      }
    });

    pageContent.addEventListener('change', (e) => {
      if (e.target.id === 'fleet-dept-select') {
        store.setFilter({ department: e.target.value });
        return;
      }
      if (e.target.id === 'fleet-type-select') {
        store.setFilter({ vehicleType: e.target.value });
        return;
      }
      if (e.target.id === 'fleet-status-select') {
        store.setFilter({ status: e.target.value });
        return;
      }
      if (e.target.id === 'fleet-perf-select') {
        store.setFilter({ fuelPerf: e.target.value });
        return;
      }
      if (e.target.id === 'fleet-doc-select') {
        store.setFilter({ docHealth: e.target.value });
        return;
      }
      if (e.target.id === 'fleet-fuel-select') {
        store.setFilter({ fuelType: e.target.value });
        return;
      }
      if (e.target.id === 'alerts-dept-select') {
        pages.pageState.alertsDept = e.target.value;
        renderCurrentRoute();
        return;
      }
      if (e.target.id === 'fuel-filter-dept') {
        pages.pageState.fuelFilterDept = e.target.value;
        pages.pageState.fuelPage = 1;
        renderCurrentRoute();
        return;
      }
      if (e.target.id === 'fuel-filter-status') {
        pages.pageState.fuelFilterStatus = e.target.value;
        pages.pageState.fuelPage = 1;
        renderCurrentRoute();
        return;
      }
      if (e.target.id === 'fleet-sort-select') {
        store.setSortBy(e.target.value);
        return;
      }
      if (e.target.id === 'per-page-select') {
        store.setPerPage(e.target.value);
        return;
      }
      if (e.target.id === 'expense-year-filter') {
        const selectedYr = e.target.value;
        const vid = e.target.dataset.vehicleId;
        if (currentRoute === '/maintenance') {
          pages.pageState.maintExpenseYear = selectedYr;
        } else {
          pages.pageState.expenseYear = selectedYr;
        }
        const v = vid ? store.getVehicleById(vid) : null;
        const listEl = document.getElementById('expense-timeline-list');
        if (v && listEl && ui.renderExpenseTimelineHTML) {
          const exp = ui.computeExpenseSummary(v.maintenanceHistory, v.odometer);
          const filteredItems = selectedYr === 'all' ? exp.sorted : exp.sorted.filter((j) => (j.date || '').startsWith(selectedYr));
          const filteredTotal = filteredItems.reduce((sum, j) => sum + (Number(j.cost) || 0), 0);
          const titleEl = document.getElementById('expense-filtered-kpi-title');
          const valEl = document.getElementById('expense-filtered-kpi-val');
          if (titleEl) titleEl.textContent = selectedYr === 'all' ? 'Repair Cost / km' : `Filtered (${selectedYr})`;
          if (valEl) valEl.textContent = selectedYr === 'all' ? `₹${exp.costPerKm.toFixed(2)}/km` : `₹${filteredTotal.toLocaleString('en-IN')} (${filteredItems.length})`;
          listEl.innerHTML = ui.renderExpenseTimelineHTML(v, filteredItems, store.can('logMaintenance'));
        } else {
          renderCurrentRoute();
        }
        return;
      }
      if (e.target.id === 'maint-page-vehicle-select') {
        pages.pageState.maintSelectedVehicleId = e.target.value;
        pages.pageState.maintExpenseYear = 'all';
        renderCurrentRoute();
        return;
      }
      if (e.target.id === 'report-vehicle-select') {
        pages.pageState.reportSelectedVehicleId = e.target.value;
        renderCurrentRoute();
        return;
      }
      if (e.target.id === 'reminder-type-select') {
        store.setReminderFilter({ docType: e.target.value });
        return;
      }
      if (e.target.id === 'ffl-vehicle') {
        pages.pageState.fuelSelectedVehicleId = e.target.value;
        const v = store.getVehicleById(e.target.value);
        if (v) {
          const prevOdo = pages.getVehiclePrevOdo ? pages.getVehiclePrevOdo(v) : Number(v.odometer || 0);
          const prevEl = document.getElementById('ffl-prev-odo');
          const odoInput = document.getElementById('ffl-odo');
          if (prevEl) prevEl.textContent = prevOdo.toLocaleString('en-IN');
          if (odoInput) {
            odoInput.min = String(prevOdo + 1);
            odoInput.value = '';
            odoInput.placeholder = `Above ${prevOdo} km`;
          }
          const preview = document.getElementById('ffl-live-preview');
          if (preview) preview.classList.add('hidden');
        }
        return;
      }
      if (e.target.id === 'vf-dept') {
        const unitList = document.getElementById('vf-unit-list');
        const list = UNITS[e.target.value] || [];
        if (unitList) unitList.innerHTML = list.map((u) => `<option value="${ui.escapeHTML(u)}"></option>`).join('');
        const form = document.getElementById('vehicle-wizard-form');
        const unitInput = document.getElementById('vf-unit');
        if (form && form.dataset.mode === 'add' && list.length > 0) {
          pages.pageState.formDraft.unit = list[0];
          if (unitInput) unitInput.value = list[0];
        }
        return;
      }
      if (e.target.id === 'vf-fuel') {
        document.querySelectorAll('[data-mil-unit]').forEach((el) => {
          el.textContent = 'km/L';
        });
        updateWizardMileageLive();
        return;
      }
      if (e.target.id === 'vf-type') {
        const form = document.getElementById('vehicle-wizard-form');
        if (form && form.dataset.mode === 'add') {
          const defaults = {
            Heavy: { orig: 5.2, curr: 5.0, cc: '5675 cc', seat: '32' },
            Medium: { orig: 14.0, curr: 13.5, cc: '2184 cc', seat: '7' },
            'Light (Small)': { orig: 18.0, curr: 17.0, cc: '1197 cc', seat: '5' },
            'Two-Wheeler (Motorcycle)': { orig: 45.0, curr: 43.0, cc: '160 cc', seat: '2' }
          };
          const presetOrigs = Object.values(defaults).map((x) => x.orig);
          const presetCurrs = Object.values(defaults).map((x) => x.curr);
          const presetCCs = Object.values(defaults).map((x) => x.cc).concat(['2184 cc']);
          const presetSeats = Object.values(defaults).map((x) => x.seat);
          const def = defaults[e.target.value];
          if (def) {
            if (presetOrigs.includes(Number(pages.pageState.formDraft.originalMileage))) {
              pages.pageState.formDraft.originalMileage = def.orig;
              const origEl = document.getElementById('vf-orig-mil');
              if (origEl) origEl.value = def.orig;
            }
            if (presetCurrs.includes(Number(pages.pageState.formDraft.currentMileage))) {
              pages.pageState.formDraft.currentMileage = def.curr;
              const currEl = document.getElementById('vf-curr-mil');
              if (currEl) currEl.value = def.curr;
            }
            if (presetCCs.includes(String(pages.pageState.formDraft.engineCC || '').trim())) {
              pages.pageState.formDraft.engineCC = def.cc;
              const ccEl = document.getElementById('vf-cc');
              if (ccEl) ccEl.value = def.cc;
            }
            if (presetSeats.includes(String(pages.pageState.formDraft.seating || '').trim())) {
              pages.pageState.formDraft.seating = def.seat;
              const seatEl = document.getElementById('vf-seating');
              if (seatEl) seatEl.value = def.seat;
            }
            updateWizardMileageLive();
          }
        }
        return;
      }
      if (e.target.matches('[data-live-date-pill]')) {
        updateDateBadgeForInput(e.target);
        return;
      }

      // GPS filters
      if (e.target.id === 'gps-dept-filter') {
        gpsMap.gpsUIState.deptFilter = e.target.value;
        gpsMap.renderGpsPage();
        return;
      }
      if (e.target.id === 'gps-status-filter') {
        gpsMap.gpsUIState.statusFilter = e.target.value;
        gpsMap.renderGpsPage();
        return;
      }

      // Condition Photo Uploads
      if (e.target.matches('[data-photo-upload]')) {
        const fileInput = e.target;
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const category = fileInput.dataset.photoUpload;
        const mode = fileInput.dataset.photoMode;
        const vid = fileInput.dataset.vehicleId;

        compressImageFile(file)
          .then(async (photoObj) => {
            if (mode === 'form') {
              ui.setDraftFormPhoto(category, photoObj);
              ui.refreshFormPhotoSection(vid);
              ui.showToast(`Attached ${category} condition photo.`, 'success');
            } else if (vid) {
              const res = await store.updateVehiclePhotos(vid, { [category]: photoObj });
              if (!res.ok) ui.showToast(res.error, 'error');
              else ui.showToast(`Updated ${category} photo for ${res.vehicle.regNo}.`, 'success');
            }
          })
          .catch((err) => ui.showToast(err.message || 'Unable to process image.', 'error'));
      }
    });

    pageContent.addEventListener('input', (e) => {
      if (e.target.id === 'fleet-search-input') {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          store.setFilter({ search: e.target.value });
        }, 120);
        return;
      }
      if (e.target.id === 'admin-audit-search') {
        pages.pageState.auditSearch = e.target.value;
        const timeline = document.getElementById('admin-audit-timeline');
        if (timeline && pages.renderAuditTimelineHTML) {
          timeline.innerHTML = pages.renderAuditTimelineHTML(store.state.auditLogs, pages.pageState.auditSearch);
        } else {
          renderCurrentRoute();
        }
        return;
      }
      if (e.target.id === 'alerts-search-input') {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          pages.pageState.alertsSearch = e.target.value;
          renderCurrentRoute();
        }, 120);
        return;
      }
      if (e.target.id === 'fuel-filter-search') {
        pages.pageState.fuelSearch = e.target.value;
        pages.pageState.fuelPage = 1;
        const ledger = document.getElementById('fuel-ledger-list');
        if (ledger && pages.renderFuelLedgerListHTML) {
          const allFuelRows = [];
          store.state.vehicles.forEach((v) => {
            (v.fuelLogs || []).forEach((log) => allFuelRows.push({ vehicle: v, log }));
          });
          allFuelRows.sort((a, b) => String(b.log.date || '').localeCompare(String(a.log.date || '')) || (Number(b.log.odometer) || 0) - (Number(a.log.odometer) || 0));
          ledger.innerHTML = pages.renderFuelLedgerListHTML(allFuelRows);
        } else {
          renderCurrentRoute();
        }
        return;
      }
      if (e.target.id === 'gps-search-input') {
        gpsMap.gpsUIState.search = e.target.value;
        const pos = e.target.selectionStart;
        gpsMap.renderGpsPage();
        const refreshed = document.getElementById('gps-search-input');
        if (refreshed) {
          refreshed.focus();
          if (pos !== null) refreshed.setSelectionRange(pos, pos);
        }
        return;
      }
      if (e.target.id === 'fl-liters' || e.target.id === 'fl-odo') {
        const form = document.getElementById('fuel-log-form');
        const preview = document.getElementById('fl-live-preview');
        if (!form || !preview) return;
        const prevOdo = Number(form.dataset.prevOdo) || 0;
        const expectedKmpl = Number(form.dataset.expectedKmpl) || 12;
        const liters = Number(document.getElementById('fl-liters').value);
        const newOdo = Number(document.getElementById('fl-odo').value);
        updateFuelPreviewBox(liters, newOdo, prevOdo, expectedKmpl, 'km/L', preview);
        return;
      }
      if (e.target.id === 'ffl-liters' || e.target.id === 'ffl-odo') {
        const vid = document.getElementById('ffl-vehicle') ? document.getElementById('ffl-vehicle').value : null;
        const v = vid ? store.getVehicleById(vid) : null;
        const preview = document.getElementById('ffl-live-preview');
        if (!v || !preview) return;
        const prevOdo = pages.getVehiclePrevOdo ? pages.getVehiclePrevOdo(v) : Number(v.odometer) || 0;
        const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
        const liters = Number(document.getElementById('ffl-liters').value);
        const newOdo = Number(document.getElementById('ffl-odo').value);
        updateFuelPreviewBox(liters, newOdo, prevOdo, expectedKmpl, 'km/L', preview);
        return;
      }
      if (e.target.id === 'mil-orig' || e.target.id === 'mil-curr' || e.target.id === 'mil-threshold') {
        updateProfileMileageLive();
        return;
      }
      if (e.target.id === 'vf-orig-mil' || e.target.id === 'vf-curr-mil' || e.target.id === 'vf-threshold') {
        updateWizardMileageLive();
        return;
      }
      if (e.target.matches('[data-live-date-pill]')) {
        updateDateBadgeForInput(e.target);
      }
    });

    pageContent.addEventListener('submit', async (e) => {
      e.preventDefault();

      // Add/Edit Vehicle Wizard Submit with Cross-Step Validation
      if (e.target.id === 'vehicle-wizard-form') {
        syncDraftFromInputs();
        const mode = e.target.dataset.mode;
        const vid = e.target.dataset.vehicleId;
        const d = pages.pageState.formDraft;
        const invalid = validateWizardChecks(d);
        if (invalid) {
          pages.pageState.formStep = invalid.step;
          renderCurrentRoute();
          const field = document.getElementById(invalid.id);
          if (field) field.focus();
          ui.showToast(`Please enter ${invalid.label} (Step ${invalid.step}).`, 'error');
          return;
        }

        const draftPhotos = ui.getDraftFormPhotos();
        const payload = {
          ...d,
          photos: {
            engine: draftPhotos.engine ? { ...draftPhotos.engine } : null,
            interior: draftPhotos.interior ? { ...draftPhotos.interior } : null,
            exterior: draftPhotos.exterior ? { ...draftPhotos.exterior } : null
          }
        };

        const submitBtn = e.target.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.disabled = true;
        try {
          if (mode === 'add') {
            const res = await store.addVehicle(payload);
            if (!res.ok) {
              ui.showToast(res.error, 'error');
              return;
            }
            lastFormRouteKey = null;
            ui.showToast(`Registered ${res.vehicle.regNo} into fleet.`, 'success');
            navigate(`/fleet/${encodeURIComponent(res.vehicle.id)}`);
          } else {
            const res = await store.updateVehicle(vid, payload);
            if (!res.ok) {
              ui.showToast(res.error, 'error');
              return;
            }
            lastFormRouteKey = null;
            ui.showToast(`Saved changes for ${res.vehicle.regNo}.`, 'success');
            navigate(`/fleet/${encodeURIComponent(vid)}`);
          }
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
        return;
      }

      // Mileage Comparison Update
      if (e.target.id === 'mileage-analysis-form') {
        const vid = e.target.dataset.vehicleId;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const res = await store.updateMileageAnalysis(vid, {
            originalMileage: Number(document.getElementById('mil-orig').value),
            currentMileage: Number(document.getElementById('mil-curr').value),
            mileageThresholdPct: Number(document.getElementById('mil-threshold').value)
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          if (res.mileage.isPoorPerforming) {
            ui.showToast(`FLAGGED: ${res.vehicle.regNo} marked Poor Performing / High Fuel (-${res.mileage.dropPct}%).`, 'error');
          } else {
            ui.showToast(`Updated mileage comparison for ${res.vehicle.regNo}.`, 'success');
          }
        } finally {
          if (btn) btn.disabled = false;
        }
        return;
      }

      // Maintenance & Bill Upload Submit
      if (e.target.id === 'analytics-job-form') {
        const vid = e.target.dataset.vehicleId;
        const workInput = document.getElementById('ana-job-work');
        const workText = workInput ? workInput.value.trim() : '';
        if (!workText) {
          if (workInput) workInput.focus();
          ui.showToast('Please enter a Repair / Work Summary description.', 'error');
          return;
        }
        const jcInput = document.getElementById('ana-job-card-file');
        const billInput = document.getElementById('ana-bill-file');
        const jcFile = jcInput && jcInput.files ? jcInput.files[0] : null;
        const billFile = billInput && billInput.files ? billInput.files[0] : null;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;

        try {
          const [jobCardObj, billObj] = await Promise.all([readAttachmentFile(jcFile), readAttachmentFile(billFile)]);
          const res = await store.logMaintenanceJob(vid, {
            date: document.getElementById('ana-job-date').value,
            workshop: document.getElementById('ana-job-workshop').value,
            cost: Number(document.getElementById('ana-job-cost').value),
            work: workText,
            markUnderMaintenance: document.getElementById('ana-mark-maint').checked,
            jobCardFile: jobCardObj,
            billFile: billObj
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          ui.showToast(`Saved ${res.job.id} (₹${res.job.cost}).`, 'success');
        } catch (err) {
          ui.showToast(err.message || 'Unable to attach file.', 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
        return;
      }

      // Profile Fuel Log Submit
      if (e.target.id === 'fuel-log-form') {
        const vid = e.target.dataset.vehicleId;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const res = await store.logFuelEntry(vid, {
            date: document.getElementById('fl-date').value,
            liters: Number(document.getElementById('fl-liters').value),
            odometer: Number(document.getElementById('fl-odo').value),
            slipNo: document.getElementById('fl-slip').value,
            notes: document.getElementById('fl-notes').value
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          ui.showToast(
            res.entry.reconciliationStatus === 'Discrepancy'
              ? `DISCREPANCY FLAGGED for ${res.vehicle.regNo}: ${res.entry.reason}`
              : `Reconciled ${res.entry.liters} L for ${res.vehicle.regNo}.`,
            res.entry.reconciliationStatus === 'Discrepancy' ? 'error' : 'success'
          );
        } finally {
          if (btn) btn.disabled = false;
        }
        return;
      }

      // Dedicated Fuel Page Submit
      if (e.target.id === 'fleet-fuel-form') {
        const vid = document.getElementById('ffl-vehicle').value;
        pages.pageState.fuelSelectedVehicleId = vid;
        const slipEl = document.getElementById('ffl-slip');
        const notesEl = document.getElementById('ffl-notes');
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const res = await store.logFuelEntry(vid, {
            date: document.getElementById('ffl-date').value,
            liters: Number(document.getElementById('ffl-liters').value),
            odometer: Number(document.getElementById('ffl-odo').value),
            slipNo: slipEl ? slipEl.value : '',
            notes: notesEl ? notesEl.value : ''
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          ui.showToast(
            res.entry.reconciliationStatus === 'Discrepancy'
              ? `DISCREPANCY FLAGGED for ${res.vehicle.regNo}: ${res.entry.reason}`
              : `Reconciled ${res.entry.liters} L for ${res.vehicle.regNo}.`,
            res.entry.reconciliationStatus === 'Discrepancy' ? 'error' : 'success'
          );
        } finally {
          if (btn) btn.disabled = false;
        }
        return;
      }
    });

    // Keyboard support for accessible photo lightbox boxes & expired signed image auto-recovery
    pageContent.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const zoomBox = e.target.closest('[data-zoom-photo]');
        if (zoomBox) {
          e.preventDefault();
          const [vid, category] = zoomBox.dataset.zoomPhoto.split(':');
          ui.openPhotoLightbox(vid, category);
        }
      }
    });

    pageContent.addEventListener(
      'error',
      async (e) => {
        const img = e.target;
        if (!img || img.tagName !== 'IMG' || img.dataset.signRetried === '1') return;
        const src = img.getAttribute('src') || '';
        if (src.includes('/storage/v1/object/') && global.MTSupabase && global.MTSupabase.refreshSignedUrl) {
          img.dataset.signRetried = '1';
          const fresh = await global.MTSupabase.refreshSignedUrl(src);
          if (fresh && fresh !== src) img.src = fresh;
        }
      },
      true
    );

    // GPS Pan (Mouse + Touch) & Wheel Zoom
    const applyGpsCanvasTransform = () => {
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) {
        canvas.style.transform = `translate(${gpsMap.gpsUIState.panX}px, ${gpsMap.gpsUIState.panY}px) scale(${gpsMap.gpsUIState.zoom})`;
      }
      const popup = document.querySelector('.gps-popup-card');
      if (popup) {
        const invScale = Number((1 / Math.max(0.5, gpsMap.gpsUIState.zoom || 1)).toFixed(3));
        const txBase = popup.style.transform.includes('14px') ? 'translate(-50%, 14px)' : 'translate(-50%, -108%)';
        popup.style.transform = `${txBase} scale(${invScale})`;
      }
    };

    pageContent.addEventListener('mousedown', (e) => {
      if (currentRoute !== '/gps') return;
      const vp = e.target.closest('#gps-map-viewport');
      if (!vp || e.target.closest('.gps-marker, .gps-popup-card, .gps-zoom-controls')) return;
      gpsMap.gpsUIState.isDragging = true;
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) canvas.style.transition = 'none';
      gpsMap.gpsUIState.dragStartX = e.clientX - gpsMap.gpsUIState.panX;
      gpsMap.gpsUIState.dragStartY = e.clientY - gpsMap.gpsUIState.panY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!gpsMap.gpsUIState.isDragging || currentRoute !== '/gps') return;
      gpsMap.gpsUIState.panX = e.clientX - gpsMap.gpsUIState.dragStartX;
      gpsMap.gpsUIState.panY = e.clientY - gpsMap.gpsUIState.dragStartY;
      applyGpsCanvasTransform();
    });

    window.addEventListener('mouseup', () => {
      gpsMap.gpsUIState.isDragging = false;
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) canvas.style.transition = '';
    });

    pageContent.addEventListener(
      'touchstart',
      (e) => {
        if (currentRoute !== '/gps' || e.touches.length !== 1) return;
        const vp = e.target.closest('#gps-map-viewport');
        if (!vp || e.target.closest('.gps-marker, .gps-popup-card, .gps-zoom-controls')) return;
        const t = e.touches[0];
        gpsMap.gpsUIState.isDragging = true;
        const canvas = document.getElementById('gps-map-canvas');
        if (canvas) canvas.style.transition = 'none';
        gpsMap.gpsUIState.dragStartX = t.clientX - gpsMap.gpsUIState.panX;
        gpsMap.gpsUIState.dragStartY = t.clientY - gpsMap.gpsUIState.panY;
      },
      { passive: true }
    );

    pageContent.addEventListener(
      'touchmove',
      (e) => {
        if (!gpsMap.gpsUIState.isDragging || currentRoute !== '/gps' || e.touches.length !== 1) return;
        e.preventDefault();
        const t = e.touches[0];
        gpsMap.gpsUIState.panX = t.clientX - gpsMap.gpsUIState.dragStartX;
        gpsMap.gpsUIState.panY = t.clientY - gpsMap.gpsUIState.dragStartY;
        applyGpsCanvasTransform();
      },
      { passive: false }
    );

    pageContent.addEventListener('touchend', () => {
      gpsMap.gpsUIState.isDragging = false;
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) canvas.style.transition = '';
    });

    pageContent.addEventListener(
      'wheel',
      (e) => {
        if (currentRoute !== '/gps' || !e.target.closest('#gps-map-viewport')) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.15 : -0.15;
        gpsMap.gpsUIState.zoom = Math.max(0.8, Math.min(2.6, Number((gpsMap.gpsUIState.zoom + delta).toFixed(2))));
        applyGpsCanvasTransform();
      },
      { passive: false }
    );
  }

  function updateDateBadgeForInput(inputEl) {
    if (!inputEl || !inputEl.id) return;
    const pill = document.querySelector(`[data-date-pill-for="${inputEl.id}"]`);
    if (!pill) return;
    const badge = global.MTData.formatDaysLeftBadge(inputEl.value);
    pill.className = `date-days-pill ${badge.cls}`;
    pill.textContent = badge.text;
  }

  function updateFuelPreviewBox(liters, newOdo, prevOdo, expectedKmpl, unitLabel, previewEl) {
    if (!previewEl) return;
    if (!liters || liters <= 0 || !Number.isFinite(newOdo) || newOdo <= 0) {
      previewEl.classList.add('hidden');
      return;
    }
    if (newOdo <= prevOdo) {
      previewEl.className = 'live-calc-strip is-alert';
      previewEl.innerHTML = `<strong style="color:#b91c1c;">Invalid Odometer:</strong> Must exceed previous reading (${prevOdo.toLocaleString('en-IN')} km).`;
      return;
    }
    const check = global.MTData.evaluateFuelEntry({ prevOdometer: prevOdo, newOdometer: newOdo, liters, expectedKmpl });
    const cls = check.reconciliationStatus === 'Verified' ? 'is-ok' : 'is-alert';
    const color =
      check.reconciliationStatus === 'Discrepancy'
        ? '#b91c1c'
        : check.reconciliationStatus === 'Minor Variance'
        ? '#b45309'
        : '#15803d';
    previewEl.className = `live-calc-strip ${cls}`;
    previewEl.innerHTML = `<strong style="color:${color};">${check.reconciliationStatus}:</strong> Distance <strong>${check.distance} km</strong> • Eff: <strong>${check.efficiency} ${unitLabel}</strong> (Exp: ${check.expectedLiters} L) — ${check.reason}`;
  }

  function applyMileageInputBox(dropInputEl, pillEl, mil, includeFloor, unitLabel) {
    if (dropInputEl) {
      dropInputEl.value = mil.varianceLabel;
      dropInputEl.className = `live-calc-input ${mil.isPoorPerforming ? 'is-alert' : 'is-ok'}`;
    }
    if (pillEl) {
      pillEl.className = `date-days-pill ${mil.isPoorPerforming ? 'is-exp' : 'is-ok'}`;
      if (includeFloor) {
        pillEl.innerHTML = `${mil.isPoorPerforming ? 'High Fuel Alert' : 'Normal'} • Floor ${mil.minAcceptable} <span data-mil-unit>${unitLabel}</span>`;
      } else {
        pillEl.textContent = mil.isPoorPerforming ? 'Alert' : 'Normal';
      }
    }
  }

  function updateProfileMileageLive() {
    const origEl = document.getElementById('mil-orig');
    const currEl = document.getElementById('mil-curr');
    const threshEl = document.getElementById('mil-threshold');
    const box = document.getElementById('mil-compare-box');
    if (!origEl || !currEl || !box) return;
    const unitLabel = box.dataset.unitLabel || 'km/L';
    const mil = global.MTData.evaluateMileage({
      originalMileage: Number(origEl.value),
      currentMileage: currEl.value === '' ? '' : Number(currEl.value),
      mileageThresholdPct: threshEl ? Number(threshEl.value) : 20,
      fuelType: 'Diesel'
    });
    const maxScale = Math.max(mil.original, mil.current, 1) * 1.15;
    const origW = Math.min(100, Math.round((mil.original / maxScale) * 100));
    const floorW = Math.min(100, Math.round((mil.minAcceptable / maxScale) * 100));
    const currW = Math.min(100, Math.round((mil.current / maxScale) * 100));

    applyMileageInputBox(
      document.getElementById('mil-drop-pct'),
      document.getElementById('mil-box-pill'),
      mil,
      false,
      unitLabel
    );

    const badge = document.getElementById('mil-live-badge');
    if (badge) {
      badge.className = mil.isPoorPerforming ? 'poor-perf-pill' : 'photo-count-pill complete';
      badge.innerHTML = mil.isPoorPerforming
        ? `&#9888; High Fuel Alert (${mil.varianceLabel} • Floor ${mil.minAcceptable} ${unitLabel})`
        : `&#10003; Normal Mileage (${mil.varianceLabel} • Floor ${mil.minAcceptable} ${unitLabel})`;
    }
    box.classList.toggle('is-flagged', mil.isPoorPerforming);
    const barOrig = document.getElementById('mil-bar-orig');
    const valOrig = document.getElementById('mil-val-orig');
    const lblFloor = document.getElementById('mil-label-floor');
    const barFloor = document.getElementById('mil-bar-floor');
    const valFloor = document.getElementById('mil-val-floor');
    const barCurr = document.getElementById('mil-bar-curr');
    const valCurr = document.getElementById('mil-val-curr');
    if (barOrig) barOrig.style.width = `${origW}%`;
    if (valOrig) valOrig.textContent = `${mil.original} ${unitLabel}`;
    if (lblFloor) lblFloor.textContent = `Min Acceptable (-${mil.thresholdPct}%)`;
    if (barFloor) barFloor.style.width = `${floorW}%`;
    if (valFloor) valFloor.textContent = `${mil.minAcceptable} ${unitLabel}`;
    if (barCurr) {
      barCurr.style.width = `${currW}%`;
      barCurr.style.background = mil.isPoorPerforming ? '#dc2626' : '#16a34a';
    }
    if (valCurr) {
      valCurr.style.color = mil.isPoorPerforming ? '#dc2626' : '#15803d';
      valCurr.textContent = `${mil.current} ${unitLabel}`;
    }
  }

  function updateWizardMileageLive() {
    const origEl = document.getElementById('vf-orig-mil');
    const currEl = document.getElementById('vf-curr-mil');
    const threshEl = document.getElementById('vf-threshold');
    const fuelEl = document.getElementById('vf-fuel');
    const dropInput = document.getElementById('vf-drop-pct');
    const statusPill = document.getElementById('vf-mil-status-pill');
    if (!origEl || !currEl || !dropInput) return;
    const fuelType = fuelEl ? fuelEl.value : 'Diesel';
    const uLbl = 'km/L';
    const mil = global.MTData.evaluateMileage({
      originalMileage: Number(origEl.value),
      currentMileage: currEl.value === '' ? '' : Number(currEl.value),
      mileageThresholdPct: threshEl ? Number(threshEl.value) : 20,
      fuelType
    });
    applyMileageInputBox(dropInput, statusPill, mil, true, uLbl);
  }

  function setupModalHandlers() {
    const modalRoot = document.getElementById('modal-root');
    document.getElementById('modal-close-btn').addEventListener('click', ui.closeModal);

    modalRoot.addEventListener('click', (e) => {
      if (e.target === modalRoot || e.target.id === 'cancel-modal-btn') {
        ui.closeModal();
        return;
      }
      if (e.target.id === 'toggle-na-pwd-btn') {
        const pwdEl = document.getElementById('na-password');
        if (pwdEl) {
          const isPwd = pwdEl.type === 'password';
          pwdEl.type = isPwd ? 'text' : 'password';
          e.target.textContent = isPwd ? 'Hide' : 'Show';
        }
        return;
      }
      if (e.target.id === 'confirm-modal-ok-btn' && ui.runPendingConfirm) {
        ui.runPendingConfirm();
      }
    });

    modalRoot.addEventListener('input', (e) => {
      if (e.target.matches('[data-live-date-pill]')) {
        updateDateBadgeForInput(e.target);
        return;
      }
      if (e.target.id === 'ops-odometer') {
        const deltaEl = document.getElementById('ops-odo-delta');
        if (!deltaEl) return;
        const base = Number(deltaEl.dataset.baseOdo) || 0;
        const val = Number(e.target.value);
        if (!Number.isFinite(val)) return;
        const diff = val - base;
        if (diff > 0) {
          deltaEl.style.color = '#15803d';
          deltaEl.textContent = `+${diff.toLocaleString('en-IN')} km since last record (${base.toLocaleString('en-IN')} km)`;
        } else if (diff < 0) {
          deltaEl.style.color = '#b91c1c';
          deltaEl.textContent = `${diff.toLocaleString('en-IN')} km below last recorded (${base.toLocaleString('en-IN')} km)`;
        } else {
          deltaEl.style.color = '#475569';
          deltaEl.textContent = `Recorded: ${base.toLocaleString('en-IN')} km`;
        }
      }
    });

    modalRoot.addEventListener('change', (e) => {
      if (e.target.matches('[data-live-date-pill]')) {
        updateDateBadgeForInput(e.target);
      }
    });

    modalRoot.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (e.target.id === 'change-password-modal-form') {
        const newPwd = document.getElementById('cp-new-password').value;
        const confirmPwd = document.getElementById('cp-confirm-password').value;
        const errBox = document.getElementById('cp-modal-error');
        const btn = document.getElementById('cp-submit-btn');

        if (!newPwd || newPwd.length < 8) {
          errBox.textContent = 'Password must be at least 8 characters.';
          errBox.classList.remove('hidden');
          return;
        }
        if (newPwd !== confirmPwd) {
          errBox.textContent = 'Passwords do not match.';
          errBox.classList.remove('hidden');
          return;
        }

        errBox.classList.add('hidden');
        btn.disabled = true;
        btn.textContent = 'Updating...';
        try {
          const sb = global.MTSupabase;
          if (!sb) throw new Error('Authentication service unavailable. Please refresh the page.');
          await sb.updateUserPassword(newPwd);
          ui.closeModal();
          ui.showToast('Password updated successfully.', 'success');
        } catch (err) {
          errBox.textContent = err.message || 'Could not update password.';
          errBox.classList.remove('hidden');
        } finally {
          btn.disabled = false;
          btn.textContent = 'Update Password';
        }
        return;
      }
      if (e.target.id === 'ops-update-form') {
        const vid = e.target.dataset.vehicleId;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const res = await store.updateOperationalDetails(vid, {
            status: document.getElementById('ops-status').value,
            odometer: Number(document.getElementById('ops-odometer').value),
            documents: {
              serviceExpiry: document.getElementById('ops-svc').value,
              pucExpiry: document.getElementById('ops-puc').value,
              fitnessExpiry: document.getElementById('ops-fit').value,
              rcExpiry: document.getElementById('ops-rc').value
            }
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          ui.closeModal();
          ui.showToast(`Updated status & compliance dates for ${res.vehicle.regNo}.`, 'success');
        } finally {
          if (btn) btn.disabled = false;
        }
        return;
      }
      if (e.target.id === 'add-admin-officer-form') {
        const errBox = document.getElementById('na-modal-error');
        const btn = document.getElementById('na-submit-btn');
        const name = document.getElementById('na-name').value.trim();
        const email = document.getElementById('na-email').value.trim();
        const username = document.getElementById('na-username').value.trim();
        const badgeId = document.getElementById('na-badge').value.trim();
        const password = document.getElementById('na-password').value;

        if (!name || !email || !email.includes('@') || !password || password.length < 8) {
          if (errBox) {
            errBox.textContent = 'Please enter Officer Name, valid Email, and Password (minimum 8 characters).';
            errBox.classList.remove('hidden');
          }
          return;
        }
        if (errBox) errBox.classList.add('hidden');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Creating Admin...';
        }
        try {
          const res = await store.createAdminOfficer({
            officerName: name,
            email,
            username,
            badgeId,
            password
          });
          if (!res.ok) {
            if (errBox) {
              errBox.textContent = res.error;
              errBox.classList.remove('hidden');
            } else {
              ui.showToast(res.error, 'error');
            }
            return;
          }
          ui.closeModal();
          ui.showToast(`Created Admin account for ${res.officer.officer_name || email}.`, 'success');
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = '+ Create Admin Account';
          }
        }
        return;
      }
      if (e.target.id === 'officer-edit-form') {
        const rowId = e.target.dataset.rowId;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const res = await store.updateOfficerRole(rowId, document.getElementById('eo-role').value, {
            officerName: document.getElementById('eo-name').value,
            badgeId: document.getElementById('eo-badge').value
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          ui.closeModal();
          ui.showToast(`Saved profile for ${res.officer.officer_name}.`, 'success');
        } finally {
          if (btn) btn.disabled = false;
        }
        return;
      }
      if (e.target.id === 'fuel-edit-form') {
        const vid = e.target.dataset.vehicleId;
        const logId = e.target.dataset.logId;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          const res = await store.updateFuelEntry(vid, logId, {
            date: document.getElementById('fe-date').value,
            slipNo: document.getElementById('fe-slip').value,
            liters: Number(document.getElementById('fe-liters').value),
            prevOdometer: Number(document.getElementById('fe-prev-odo').value),
            odometer: Number(document.getElementById('fe-new-odo').value),
            notes: document.getElementById('fe-notes').value
          });
          if (!res.ok) {
            ui.showToast(res.error, 'error');
            return;
          }
          ui.closeModal();
          ui.showToast(`Updated fuel slip ${res.entry.slipNo}.`, 'success');
        } finally {
          if (btn) btn.disabled = false;
        }
      }
    });

    document.addEventListener('keydown', (e) => {
      if (modalRoot.classList.contains('hidden')) return;
      if (e.key === 'Escape') {
        ui.closeModal();
        return;
      }
      if (e.key === 'Tab') {
        const dialog = document.getElementById('modal-dialog-box');
        if (!dialog) return;
        const focusables = Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  function startGpsStreamLoop() {
    if (gpsStreamTimer) clearInterval(gpsStreamTimer);
    gpsStreamTimer = setInterval(() => {
      if (document.hidden) return;
      if (!store.state.currentUser || currentRoute !== '/gps') return;
      if (!gpsMap.gpsUIState.liveStream) return;
      if (gpsMap.gpsUIState.isDragging) return;
      const searchEl = document.getElementById('gps-search-input');
      if (searchEl && document.activeElement === searchEl) return;

      gpsService.stepLiveTelemetry(store.state.vehicles);
      gpsMap.renderGpsPage();
    }, 3000);
  }

  function bootstrap() {
    setupLoginHandlers();
    setupShellHandlers();
    setupPageContentHandlers();
    setupModalHandlers();
    startGpsStreamLoop();

    const recovery = global.MTSupabase && global.MTSupabase.parseRecoveryHash();
    if (recovery) {
      recoveryAccessToken = recovery.accessToken;
      if (store.state.currentUser) {
        store.logout();
      }
      if (global.history && global.history.replaceState) {
        global.history.replaceState(null, '', '#/');
      }
      setAuthCardMode('recovery');
    }

    store.onSyncError((msg) => ui.showToast(msg, 'error'));
    store.subscribe(() => renderCurrentRoute());
    renderCurrentRoute();
    store.initSupabaseConnection();
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
