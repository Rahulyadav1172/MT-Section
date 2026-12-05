/* ==========================================================================
   Ayodhya Police MT Branch - Multi-Page Admin Portal Controller & Hash Router
   ========================================================================== */

(function (global) {
  'use strict';

  const { UNITS } = global.MTData;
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
      return el ? el.value : undefined;
    };
    const fields = {
      regNo: val('vf-regno'),
      callSign: val('vf-callsign'),
      make: val('vf-make'),
      model: val('vf-model'),
      year: val('vf-year') ? Number(val('vf-year')) : undefined,
      department: val('vf-dept'),
      vehicleType: val('vf-type'),
      fuelType: val('vf-fuel'),
      engineCC: val('vf-cc'),
      seating: val('vf-seating'),
      unit: val('vf-unit'),
      odometer: val('vf-odometer') !== undefined ? Number(val('vf-odometer')) : undefined,
      driverName: val('vf-driver'),
      driverPNO: val('vf-pno'),
      driverMobile: val('vf-mobile'),
      chassisNo: val('vf-chassis'),
      originalMileage: val('vf-orig-mil') !== undefined ? Number(val('vf-orig-mil')) : undefined,
      currentMileage: val('vf-curr-mil') !== undefined ? Number(val('vf-curr-mil')) : undefined,
      mileageThresholdPct: val('vf-threshold') !== undefined ? Number(val('vf-threshold')) : undefined,
      serviceExpiry: val('vf-svc'),
      insuranceExpiry: val('vf-ins'),
      pucExpiry: val('vf-puc'),
      fitnessExpiry: val('vf-fit'),
      rcExpiry: val('vf-rc'),
      status: val('vf-status')
    };
    Object.keys(fields).forEach((k) => {
      if (fields[k] !== undefined) d[k] = fields[k];
    });
  }

  function renderCurrentRoute() {
    const isLoggedIn = Boolean(store.state.currentUser);
    document.getElementById('login-view').classList.toggle('hidden', isLoggedIn);
    document.getElementById('app-view').classList.toggle('hidden', !isLoggedIn);
    if (!isLoggedIn) return;

    const route = parseRoute();
    currentRoute = route;

    // Preserve active input focus during live search re-renders
    const activeEl = document.activeElement;
    const activeId = activeEl && activeEl.id;
    const selStart = activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

    const container = document.getElementById('page-content');
    let title = 'Dashboard';
    let html = '';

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

    if (route !== '/fleet/add' && !route.startsWith('/fleet/edit/')) {
      lastFormRouteKey = null;
    }

    ui.renderShellChrome(route, title);
    container.innerHTML = html;

    if (activeId && (activeId === 'fleet-search-input' || activeId === 'gps-search-input' || activeId === 'admin-audit-search')) {
      const restored = document.getElementById(activeId);
      if (restored) {
        restored.focus();
        if (selStart !== null) restored.setSelectionRange(selStart, selStart);
      }
    }
  }

  function compressImageFile(file, maxWidth = 720, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file (JPG, PNG, WEBP).'));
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
            uploadedAt: new Date().toISOString().slice(0, 10)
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
          uploadedAt: new Date().toISOString().slice(0, 10)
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
        resetStatusBox.className = 'form-success';
        resetStatusBox.textContent = `Password reset link sent to ${email}. Check your inbox and open the link to set a new password.`;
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
      if (!newPwd || newPwd.length < 6) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = 'Password must be at least 6 characters.';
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

    const openDrawer = () => {
      sidebar.classList.add('mobile-open');
      backdrop.classList.remove('hidden');
    };
    const closeDrawer = () => {
      sidebar.classList.remove('mobile-open');
      backdrop.classList.add('hidden');
    };

    document.getElementById('open-sidebar-mobile').addEventListener('click', openDrawer);
    document.getElementById('close-sidebar-mobile').addEventListener('click', closeDrawer);
    backdrop.addEventListener('click', closeDrawer);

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
        if (mode === 'all') {
          store.resetFilters();
        } else {
          store.setFilter({ status: 'Active', docHealth: 'all' });
        }
        return;
      }

      // Fleet Directory actions
      if (e.target.id === 'fleet-reset-btn' || e.target.id === 'fleet-reset-empty-btn') {
        store.resetFilters();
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
        pages.pageState.formStep = Number(stepBtn.dataset.wizardStep);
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
        if (v && confirm(`Confirm permanent condemnation/removal of ${v.regNo} (${v.fullName})?`)) {
          const res = await store.deleteVehicle(vid);
          if (!res.ok) ui.showToast(res.error, 'error');
          else {
            ui.showToast(`Removed ${v.regNo} from fleet registry.`, 'success');
            navigate('/fleet');
          }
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

      // Compliance Reminder Tiers
      const tierBtn = e.target.closest('[data-reminder-tier]');
      if (tierBtn) {
        store.setReminderFilter({ tier: tierBtn.dataset.reminderTier });
        return;
      }

      // Reports & Exports (Full Fleet from Reports Hub)
      if (e.target.id === 'report-fleet-pdf-btn') {
        const res = store.exportFleetPDF('all');
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Downloaded Fleet PDF Report (${res.count} vehicles).`, 'success');
        return;
      }
      if (e.target.id === 'report-fleet-csv-btn') {
        const res = store.exportFilteredCSV('all');
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(`Downloaded RTC / CSV Register (${res.count} vehicles).`, 'success');
        return;
      }
      const expPdfBtn = e.target.closest('[data-export-vehicle-pdf]');
      if (expPdfBtn) {
        const res = store.exportVehiclePDF(expPdfBtn.dataset.exportVehiclePdf);
        if (res.ok) ui.showToast(`Generating Official PDF Report for ${res.vehicle.regNo}...`, 'success');
        return;
      }
      const expCsvBtn = e.target.closest('[data-export-vehicle-csv]');
      if (expCsvBtn) {
        const res = store.exportVehicleCSV(expCsvBtn.dataset.exportVehicleCsv);
        if (res.ok) ui.showToast(`Downloaded RTC / CSV for ${res.vehicle.regNo}.`, 'success');
        return;
      }

      // Admin controls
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
        sendResetBtn.disabled = true;
        try {
          const sb = global.MTSupabase;
          if (!sb) throw new Error('Authentication service unavailable.');
          await sb.requestPasswordReset(email);
          ui.showToast(`Sent password reset email to ${email}.`, 'success');
        } catch (err) {
          ui.showToast(err.message || 'Could not send reset email.', 'error');
        } finally {
          sendResetBtn.disabled = false;
        }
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
      if (e.target.id === 'fleet-sort-select') {
        store.setSortBy(e.target.value);
        return;
      }
      if (e.target.id === 'per-page-select') {
        store.setPerPage(e.target.value);
        return;
      }
      if (e.target.id === 'expense-year-filter') {
        pages.pageState.expenseYear = e.target.value;
        renderCurrentRoute();
        return;
      }
      if (e.target.id === 'maint-page-vehicle-select') {
        pages.pageState.maintSelectedVehicleId = e.target.value;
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
          const prevEl = document.getElementById('ffl-prev-odo');
          const odoInput = document.getElementById('ffl-odo');
          if (prevEl) prevEl.textContent = Number(v.odometer || 0).toLocaleString('en-IN');
          if (odoInput) {
            odoInput.min = String(v.odometer || 0);
            odoInput.value = '';
            odoInput.placeholder = `Above ${Number(v.odometer || 0)} km`;
          }
          const preview = document.getElementById('ffl-live-preview');
          if (preview) preview.classList.add('hidden');
        }
        return;
      }
      if (e.target.id === 'vf-dept') {
        const unitList = document.getElementById('vf-unit-list');
        const list = UNITS[e.target.value] || [];
        if (unitList) unitList.innerHTML = list.map((u) => `<option value="${u}"></option>`).join('');
        return;
      }
      if (e.target.id === 'vf-fuel') {
        const uLbl = e.target.value === 'Electric' ? 'km/kWh' : 'km/L';
        document.querySelectorAll('[data-mil-unit]').forEach((el) => {
          el.textContent = uLbl;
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
          const def = defaults[e.target.value];
          if (def) {
            pages.pageState.formDraft.originalMileage = def.orig;
            pages.pageState.formDraft.currentMileage = def.curr;
            pages.pageState.formDraft.engineCC = def.cc;
            pages.pageState.formDraft.seating = def.seat;
            const origEl = document.getElementById('vf-orig-mil');
            const currEl = document.getElementById('vf-curr-mil');
            const ccEl = document.getElementById('vf-cc');
            const seatEl = document.getElementById('vf-seating');
            if (origEl) origEl.value = def.orig;
            if (currEl) currEl.value = def.curr;
            if (ccEl) ccEl.value = def.cc;
            if (seatEl) seatEl.value = def.seat;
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
        renderCurrentRoute();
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
        const prevOdo =
          Array.isArray(v.fuelLogs) && v.fuelLogs.length > 0
            ? Math.max(Number(v.odometer) || 0, Number(v.fuelLogs[0].odometer) || 0)
            : Number(v.odometer) || 0;
        const expectedKmpl = Number(v.currentMileage) || Number(v.originalMileage) || 12;
        const unitLbl = v.fuelType === 'Electric' ? 'km/kWh' : 'km/L';
        const liters = Number(document.getElementById('ffl-liters').value);
        const newOdo = Number(document.getElementById('ffl-odo').value);
        updateFuelPreviewBox(liters, newOdo, prevOdo, expectedKmpl, unitLbl, preview);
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

        const requiredChecks = [
          { step: 1, id: 'vf-regno', label: 'Registration Number', ok: Boolean(String(d.regNo || '').trim()) },
          { step: 1, id: 'vf-callsign', label: 'Call Sign / Fleet Code', ok: Boolean(String(d.callSign || '').trim()) },
          { step: 1, id: 'vf-make', label: 'Vehicle Make / Brand', ok: Boolean(String(d.make || '').trim()) },
          { step: 1, id: 'vf-model', label: 'Vehicle Model', ok: Boolean(String(d.model || '').trim()) },
          { step: 1, id: 'vf-year', label: 'Manufacturing Year (2000–2035)', ok: Number(d.year) >= 2000 && Number(d.year) <= 2035 },
          { step: 2, id: 'vf-unit', label: 'Current Allocation', ok: Boolean(String(d.unit || '').trim()) },
          { step: 2, id: 'vf-driver', label: 'Assigned Driver Name', ok: Boolean(String(d.driverName || '').trim()) },
          { step: 2, id: 'vf-pno', label: 'Badge / PNO Number', ok: Boolean(String(d.driverPNO || '').trim()) },
          { step: 2, id: 'vf-mobile', label: 'Driver Mobile Number', ok: Boolean(String(d.driverMobile || '').trim()) },
          { step: 3, id: 'vf-svc', label: 'Next Servicing Due Date', ok: Boolean(d.serviceExpiry) },
          { step: 3, id: 'vf-ins', label: 'Insurance Expiry Date', ok: Boolean(d.insuranceExpiry) },
          { step: 3, id: 'vf-puc', label: 'PUC Expiry Date', ok: Boolean(d.pucExpiry) },
          { step: 3, id: 'vf-fit', label: 'Fitness Expiry Date', ok: Boolean(d.fitnessExpiry) },
          { step: 3, id: 'vf-rc', label: 'RC Validity Date', ok: Boolean(d.rcExpiry) }
        ];
        const invalid = requiredChecks.find((c) => !c.ok);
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
            work: document.getElementById('ana-job-work').value,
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

    // GPS Pan & Wheel Zoom
    pageContent.addEventListener('mousedown', (e) => {
      if (currentRoute !== '/gps') return;
      const vp = e.target.closest('#gps-map-viewport');
      if (!vp || e.target.closest('.gps-marker, .gps-popup-card, .gps-zoom-controls')) return;
      gpsMap.gpsUIState.isDragging = true;
      gpsMap.gpsUIState.dragStartX = e.clientX - gpsMap.gpsUIState.panX;
      gpsMap.gpsUIState.dragStartY = e.clientY - gpsMap.gpsUIState.panY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!gpsMap.gpsUIState.isDragging || currentRoute !== '/gps') return;
      gpsMap.gpsUIState.panX = e.clientX - gpsMap.gpsUIState.dragStartX;
      gpsMap.gpsUIState.panY = e.clientY - gpsMap.gpsUIState.dragStartY;
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) {
        canvas.style.transform = `translate(${gpsMap.gpsUIState.panX}px, ${gpsMap.gpsUIState.panY}px) scale(${gpsMap.gpsUIState.zoom})`;
      }
    });

    window.addEventListener('mouseup', () => {
      gpsMap.gpsUIState.isDragging = false;
    });

    pageContent.addEventListener(
      'wheel',
      (e) => {
        if (currentRoute !== '/gps' || !e.target.closest('#gps-map-viewport')) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.15 : -0.15;
        gpsMap.gpsUIState.zoom = Math.max(0.8, Math.min(2.6, Number((gpsMap.gpsUIState.zoom + delta).toFixed(2))));
        const canvas = document.getElementById('gps-map-canvas');
        if (canvas) {
          canvas.style.transform = `translate(${gpsMap.gpsUIState.panX}px, ${gpsMap.gpsUIState.panY}px) scale(${gpsMap.gpsUIState.zoom})`;
        }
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
      currentMileage: Number(currEl.value),
      mileageThresholdPct: threshEl ? Number(threshEl.value) : 20,
      fuelType: unitLabel === 'km/kWh' ? 'Electric' : 'Diesel'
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
    const uLbl = fuelType === 'Electric' ? 'km/kWh' : 'km/L';
    const mil = global.MTData.evaluateMileage({
      originalMileage: Number(origEl.value),
      currentMileage: Number(currEl.value),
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

        if (!newPwd || newPwd.length < 6) {
          errBox.textContent = 'Password must be at least 6 characters.';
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
              insuranceExpiry: document.getElementById('ops-ins').value,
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
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modalRoot.classList.contains('hidden')) {
        ui.closeModal();
      }
    });
  }

  function startGpsStreamLoop() {
    if (gpsStreamTimer) clearInterval(gpsStreamTimer);
    gpsStreamTimer = setInterval(() => {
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
