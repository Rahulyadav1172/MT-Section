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
  const i18n = global.MTI18n;
  const L = (en, hi) => (i18n ? i18n.L(en, hi) : en);
  const tDept = (v) => (i18n ? i18n.tDept(v) : v);
  const tFuelStatus = (v) => (i18n ? i18n.tFuelStatus(v) : v);
  const tRoleTitle = (v) => (i18n ? i18n.tRoleTitle(v) : v);
  const tRoleShort = (v) => (i18n ? i18n.tRoleShort(v) : v);

  let currentRoute = '/dashboard';
  let lastFormRouteKey = null;
  let lastRenderedRoute = null;
  let isCommittingInlineForm = false;
  let gpsStreamTimer = null;
  let recoveryAccessToken = null;

  function safeDecodeRouteSegment(seg) {
    try {
      return decodeURIComponent(seg);
    } catch (_e) {
      return seg;
    }
  }

  function snapshotDirtyInlineForms(container, route) {
    if (!container || isCommittingInlineForm || lastRenderedRoute !== route) return null;
    const formIds = ['analytics-job-form', 'fuel-log-form', 'fleet-fuel-form', 'mileage-analysis-form'];
    const snap = {};
    let hasAny = false;
    formIds.forEach((fid) => {
      const form = document.getElementById(fid);
      if (!form || !container.contains(form)) return;
      const fields = {};
      form.querySelectorAll('input:not([type="file"]):not([type="hidden"]), select, textarea').forEach((el) => {
        if (!el.id) return;
        if (el.type === 'checkbox' || el.type === 'radio') {
          if (el.checked !== el.defaultChecked) {
            fields[el.id] = { isCheck: true, checked: el.checked };
            hasAny = true;
          }
        } else if (el.tagName === 'SELECT') {
          const defOpt = Array.from(el.options).find((o) => o.defaultSelected);
          const defVal = defOpt ? defOpt.value : el.options[0] ? el.options[0].value : '';
          if (el.value !== defVal) {
            fields[el.id] = { isCheck: false, value: el.value };
            hasAny = true;
          }
        } else if (el.value !== el.defaultValue) {
          fields[el.id] = { isCheck: false, value: el.value };
          hasAny = true;
        }
      });
      if (Object.keys(fields).length > 0) {
        snap[fid] = { vehicleId: form.dataset.vehicleId || '', fields };
      }
    });
    return hasAny ? snap : null;
  }

  function restoreDirtyInlineForms(container, snap) {
    if (!container || !snap) return;
    Object.keys(snap).forEach((fid) => {
      const form = document.getElementById(fid);
      if (!form || !container.contains(form)) return;
      if ((form.dataset.vehicleId || '') !== snap[fid].vehicleId) return;
      Object.entries(snap[fid].fields).forEach(([elId, entry]) => {
        const el = document.getElementById(elId);
        if (!el) return;
        if (entry.isCheck) el.checked = entry.checked;
        else el.value = entry.value;
      });
    });
  }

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
      { step: 1, id: 'vf-regno', label: L('Registration Number', 'रजिस्ट्रेशन नंबर'), ok: Boolean(String(d.regNo || '').trim()) },
      { step: 1, id: 'vf-callsign', label: L('Call Sign / Fleet Code', 'कॉल साइन / फ्लीट कोड'), ok: Boolean(String(d.callSign || '').trim()) },
      { step: 1, id: 'vf-make', label: L('Vehicle Make / Brand', 'वाहन कंपनी / ब्रांड'), ok: Boolean(String(d.make || '').trim()) },
      { step: 1, id: 'vf-model', label: L('Vehicle Model', 'मॉडल'), ok: Boolean(String(d.model || '').trim()) },
      { step: 1, id: 'vf-year', label: L('Manufacturing Year (2000–2035)', 'निर्माण वर्ष (2000–2035)'), ok: d.year !== '' && Number(d.year) >= 2000 && Number(d.year) <= 2035 },
      { step: 2, id: 'vf-unit', label: L('Current Allocation', 'वर्तमान तैनाती'), ok: Boolean(String(d.unit || '').trim()) },
      { step: 2, id: 'vf-odometer', label: L('Current Odometer Reading (0 or greater)', 'ओडोमीटर रीडिंग (0 या अधिक)'), ok: d.odometer !== '' && Number.isFinite(Number(d.odometer)) && Number(d.odometer) >= 0 },
      { step: 2, id: 'vf-driver', label: L('Assigned Driver Name', 'चालक का नाम'), ok: Boolean(String(d.driverName || '').trim()) },
      { step: 2, id: 'vf-pno', label: L('Badge / PNO Number', 'बैज / PNO नंबर'), ok: Boolean(String(d.driverPNO || '').trim()) },
      { step: 2, id: 'vf-mobile', label: L('Valid Driver Mobile Number (min 10 digits)', 'मान्य चालक मोबाइल नंबर (न्यूनतम 10 अंक)'), ok: mobileDigits.length >= 10 },
      { step: 3, id: 'vf-orig-mil', label: L('Original Mileage (> 0 km/L)', 'मूल माइलेज (> 0 km/L)'), ok: d.originalMileage !== '' && Number.isFinite(Number(d.originalMileage)) && Number(d.originalMileage) > 0 },
      { step: 3, id: 'vf-curr-mil', label: L('Current Mileage (> 0 km/L)', 'वर्तमान माइलेज (> 0 km/L)'), ok: d.currentMileage !== '' && Number.isFinite(Number(d.currentMileage)) && Number(d.currentMileage) > 0 },
      { step: 3, id: 'vf-svc', label: L('Next Servicing Due Date', 'अगली सर्विसिंग तिथि'), ok: Boolean(d.serviceExpiry) },
      { step: 3, id: 'vf-puc', label: L('PUC Expiry Date', 'PUC समाप्ति तिथि'), ok: Boolean(d.pucExpiry) },
      { step: 3, id: 'vf-fit', label: L('Fitness Expiry Date', 'फिटनेस समाप्ति तिथि'), ok: Boolean(d.fitnessExpiry) },
      { step: 3, id: 'vf-rc', label: L('RC Validity Date', 'RC वैधता तिथि'), ok: Boolean(d.rcExpiry) }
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
      if (pc && pc.innerHTML) {
        pc.innerHTML = '';
        if (typeof pages.resetPageState === 'function') pages.resetPageState();
        if (typeof ui.resetDraftFormPhotos === 'function') ui.resetDraftFormPhotos(null);
        if (gpsMap && typeof gpsMap.resetUIState === 'function') gpsMap.resetUIState();
      }
      lastFormRouteKey = null;
      lastRenderedRoute = null;
      return;
    }

    const route = parseRoute();
    currentRoute = route;

    // Preserve active input focus inside #page-content during live re-renders
    const container = document.getElementById('page-content');
    const inlineFormSnapshot = snapshotDirtyInlineForms(container, route);
    const activeEl = document.activeElement;
    const activeId = activeEl && activeEl.id && container && container.contains(activeEl) ? activeEl.id : null;
    const selStart = activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

    let title = L('Dashboard', 'डैशबोर्ड');
    let html = '';

    if (route === '/fleet/add' || route.startsWith('/fleet/edit/')) {
      if (lastFormRouteKey === route && document.getElementById('vehicle-wizard-form')) {
        syncDraftFromInputs();
      }
    }

    try {
      if (route === '/dashboard' || route === '/') {
        title = L('Dashboard', 'डैशबोर्ड');
        html = pages.renderDashboardPage();
      } else if (route === '/fleet') {
        title = L('Fleet Directory', 'वाहन सूची (Fleet)');
        html = pages.renderFleetDirectoryPage();
      } else if (route === '/fleet/add') {
        title = L('Add New Vehicle', 'नया वाहन जोड़ें');
        if (lastFormRouteKey !== route) {
          pages.initFormDraft(null);
          lastFormRouteKey = route;
        }
        html = pages.renderVehicleFormPage(null);
      } else if (route.startsWith('/fleet/edit/')) {
        const editId = safeDecodeRouteSegment(route.replace('/fleet/edit/', ''));
        title = L('Edit Vehicle Profile', 'वाहन विवरण संपादित करें');
        const targetVehicle = store.getVehicleById(editId);
        if (lastFormRouteKey !== route || (targetVehicle && pages.pageState.formDraft.id !== targetVehicle.id)) {
          pages.initFormDraft(editId);
          lastFormRouteKey = targetVehicle ? route : null;
        }
        html = pages.renderVehicleFormPage(editId);
      } else if (route.startsWith('/fleet/')) {
        const vid = safeDecodeRouteSegment(route.replace('/fleet/', ''));
        const v = store.getVehicleById(vid);
        title = v ? `${L('Vehicle Profile', 'वाहन प्रोफ़ाइल')} — ${v.regNo}` : L('Vehicle Profile', 'वाहन प्रोफ़ाइल');
        html = pages.renderVehicleProfilePage(vid);
      } else if (route === '/maintenance') {
        title = L('Maintenance & Repairs', 'मरम्मत एवं सर्विसिंग');
        html = pages.renderMaintenancePage();
      } else if (route === '/fuel') {
        title = L('Fuel & Logbook', 'ईंधन एवं लॉगबुक');
        html = pages.renderFuelPage();
      } else if (route === '/alerts') {
        title = L('Compliance & Alerts', 'दस्तावेज़ एवं अलर्ट');
        html = pages.renderAlertsPage();
      } else if (route === '/gps') {
        lastFormRouteKey = null;
        title = L('Live GPS Tracking', 'लाइव GPS ट्रैकिंग');
        ui.renderShellChrome(route, title);
        gpsMap.renderGpsPage();
        return;
      } else if (route === '/reports') {
        title = L('Reports & Exports', 'रिपोर्ट एवं एक्सपोर्ट');
        html = pages.renderReportsPage();
      } else if (route === '/admin') {
        title = L('User & Audit Mgmt', 'यूज़र एवं ऑडिट प्रबंधन');
        html = pages.renderAdminPage();
      } else {
        title = L('Dashboard', 'डैशबोर्ड');
        html = pages.renderDashboardPage();
      }
    } catch (renderErr) {
      console.error('Page render error:', renderErr);
      html = `
        <div class="page-card" style="padding:32px;text-align:center;">
          <h2 style="color:#b91c1c;margin-top:0;">${ui.escapeHTML(L('Unable to render view', 'दृश्य लोड करने में असमर्थ'))}</h2>
          <p style="color:#475569;font-size:0.86rem;">${ui.escapeHTML(renderErr && renderErr.message ? renderErr.message : L('An unexpected display error occurred.', 'एक अप्रत्याशित त्रुटि उत्पन्न हुई।'))}</p>
          <a href="#/dashboard" class="btn btn-primary btn-sm">${ui.escapeHTML(L('Reload Dashboard', 'डैशबोर्ड पुनः लोड करें'))}</a>
        </div>
      `;
    }

    if (route !== '/fleet/add' && !route.startsWith('/fleet/edit/')) {
      lastFormRouteKey = null;
    }

    ui.renderShellChrome(route, title);
    container.innerHTML = html;
    lastRenderedRoute = route;
    restoreDirtyInlineForms(container, inlineFormSnapshot);

    if (activeId) {
      const restored = document.getElementById(activeId);
      if (restored && typeof restored.focus === 'function' && !restored.disabled) {
        restored.focus({ preventScroll: true });
        if (
          selStart !== null &&
          typeof restored.setSelectionRange === 'function' &&
          ['text', 'search', 'tel', 'url', 'password'].includes(restored.type)
        ) {
          try {
            restored.setSelectionRange(selStart, selStart);
          } catch (_) {}
        }
      }
    }
  }

  const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024;

  function compressImageFile(file, maxWidth = 720, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error(L('Please select a valid image file (JPG, PNG, WEBP).', 'कृपया मान्य इमेज फ़ाइल चुनें (JPG, PNG, WEBP)।')));
        return;
      }
      if (file.size > MAX_RAW_IMAGE_BYTES) {
        reject(new Error(L(`Image "${file.name}" exceeds 5 MB limit.`, `इमेज "${file.name}" 5 MB सीमा से अधिक है।`)));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(L('Failed to read selected image file.', 'चयनित इमेज फ़ाइल पढ़ने में विफल।')));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error(L('Could not decode selected image.', 'चयनित इमेज लोड नहीं हो सकी।')));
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
      return Promise.reject(new Error(L('Only PDF or Image files (JPG, PNG, WEBP) are allowed.', 'केवल PDF या इमेज फ़ाइलें (JPG, PNG, WEBP) मान्य हैं।')));
    }
    if (file.size > 1.5 * 1024 * 1024) {
      return Promise.reject(new Error(L(`PDF "${file.name}" exceeds 1.5 MB limit.`, `PDF "${file.name}" 1.5 MB सीमा से अधिक है।`)));
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(L('Failed to read PDF file.', 'PDF फ़ाइल पढ़ने में विफल।')));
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
    let recoveryRedirectTimer = null;
    const clearRecoveryTimer = () => {
      if (recoveryRedirectTimer) {
        clearTimeout(recoveryRedirectTimer);
        recoveryRedirectTimer = null;
      }
    };
    const syncPwdToggleButton = (btn, input) => {
      if (!btn || !input) return;
      const showing = input.type === 'text';
      btn.textContent = showing ? L('Hide', 'छुपाएं') : L('Show', 'दिखाएं');
      btn.setAttribute('aria-pressed', String(showing));
      btn.setAttribute('aria-label', showing ? L('Hide password', 'पासवर्ड छुपाएं') : L('Show password', 'पासवर्ड दिखाएं'));
    };

    document.getElementById('toggle-password-btn').addEventListener('click', (e) => {
      passwordInput.type = passwordInput.type === 'password' ? 'text' : 'password';
      syncPwdToggleButton(e.currentTarget, passwordInput);
    });

    document.getElementById('toggle-recovery-pwd-btn').addEventListener('click', (e) => {
      recNewPwd.type = recNewPwd.type === 'password' ? 'text' : 'password';
      syncPwdToggleButton(e.currentTarget, recNewPwd);
    });

    document.getElementById('forgot-password-link').addEventListener('click', () => {
      clearRecoveryTimer();
      resetIdentInput.value = usernameInput.value.trim();
      setAuthCardMode('forgot');
      resetIdentInput.focus();
    });

    document.getElementById('back-to-login-btn').addEventListener('click', () => {
      clearRecoveryTimer();
      setAuthCardMode('login');
      usernameInput.focus();
    });

    document.getElementById('recovery-back-btn').addEventListener('click', () => {
      clearRecoveryTimer();
      recoveryAccessToken = null;
      setAuthCardMode('login');
    });

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      clearRecoveryTimer();
      const ident = usernameInput.value.trim();
      const pwd = passwordInput.value;
      if (!ident || !pwd) {
        errorBox.textContent = L('Please enter both Officer ID / Email and Password.', 'कृपया लॉगिन आईडी / ईमेल और पासवर्ड दोनों दर्ज करें।');
        errorBox.classList.remove('hidden');
        return;
      }

      errorBox.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = L('Signing In...', 'साइन इन हो रहा है...');

      try {
        const res = await store.loginWithSupabase(ident, pwd);

        if (!res.ok) {
          errorBox.textContent = res.error;
          errorBox.classList.remove('hidden');
          return;
        }

        passwordInput.value = '';
        passwordInput.type = 'password';
        syncPwdToggleButton(document.getElementById('toggle-password-btn'), passwordInput);

        navigate('/dashboard');
        const roleLabel = tRoleTitle(res.user.id);
        if (res.syncError) {
          ui.showToast(L(`Signed in as ${roleLabel}. Database sync warning: ${res.syncError}`, `${roleLabel} के रूप में साइन इन। डेटाबेस सिंक चेतावनी: ${res.syncError}`), 'warning');
        } else {
          ui.showToast(L(`Signed in as ${roleLabel}`, `${roleLabel} के रूप में सफलतापूर्वक लॉगिन`), 'success');
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = L('Sign In', 'साइन इन करें');
      }
    });

    document.getElementById('reset-request-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ident = resetIdentInput.value.trim();
      if (!ident) {
        resetStatusBox.className = 'form-error';
        resetStatusBox.textContent = L('Please enter your registered Officer ID or Email.', 'कृपया अपनी पंजीकृत अधिकारी आईडी या ईमेल दर्ज करें।');
        return;
      }

      resetStatusBox.classList.add('hidden');
      resetBtn.disabled = true;
      resetBtn.textContent = L('Sending Reset Link...', 'रीसेट लिंक भेजा जा रहा है...');

      try {
        const sb = global.MTSupabase;
        if (!sb) throw new Error(L('Authentication service unavailable. Please refresh the page.', 'प्रमाणीकरण सेवा उपलब्ध नहीं है। कृपया पेज रीफ़्रेश करें।'));
        const { email } = await sb.requestPasswordReset(ident);
        const [localPart, domainPart] = String(email || '').split('@');
        const maskedEmail =
          localPart && domainPart
            ? `${localPart.slice(0, 2)}***@${domainPart}`
            : L('your registered email', 'आपका पंजीकृत ईमेल');
        resetStatusBox.className = 'form-success';
        resetStatusBox.textContent = L(
          `If an account matches, a password reset link has been sent to ${maskedEmail}. Check your inbox to set a new password.`,
          `यदि खाता मौजूद है, तो ${maskedEmail} पर पासवर्ड रीसेट लिंक भेजा गया है। कृपया अपना इनबॉक्स जांचें।`
        );
      } catch (err) {
        resetStatusBox.className = 'form-error';
        resetStatusBox.textContent = err.message || L('Could not send password reset email.', 'पासवर्ड रीसेट ईमेल नहीं भेजा जा सका।');
      } finally {
        resetBtn.disabled = false;
        resetBtn.textContent = L('Send Password Reset Link', 'पासवर्ड रीसेट लिंक भेजें');
      }
    });

    document.getElementById('recovery-update-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPwd = recNewPwd.value;
      const confirmPwd = recConfirmPwd.value;
      if (!newPwd || newPwd.length < 8) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = L('Password must be at least 8 characters.', 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।');
        return;
      }
      if (newPwd !== confirmPwd) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = L('Passwords do not match. Please re-enter.', 'पासवर्ड मेल नहीं खाते। कृपया पुनः दर्ज करें।');
        return;
      }

      recStatusBox.classList.add('hidden');
      recBtn.disabled = true;
      recBtn.textContent = L('Updating Password...', 'पासवर्ड अपडेट हो रहा है...');

      try {
        const sb = global.MTSupabase;
        if (!sb) throw new Error(L('Authentication service unavailable. Please refresh the page.', 'प्रमाणीकरण सेवा उपलब्ध नहीं है। कृपया पेज रीफ़्रेश करें।'));
        await sb.updateUserPassword(newPwd, recoveryAccessToken);
        recoveryAccessToken = null;
        recNewPwd.value = '';
        recConfirmPwd.value = '';
        recStatusBox.className = 'form-success';
        recStatusBox.textContent = L('Password updated successfully! You can now sign in with your new password.', 'पासवर्ड सफलतापूर्वक अपडेट हो गया! अब आप नए पासवर्ड से साइन इन कर सकते हैं।');
        clearRecoveryTimer();
        recoveryRedirectTimer = setTimeout(() => {
          recoveryRedirectTimer = null;
          setAuthCardMode('login');
        }, 1800);
      } catch (err) {
        recStatusBox.className = 'form-error';
        recStatusBox.textContent = err.message || L('Failed to update password. The recovery link may have expired.', 'पासवर्ड अपडेट विफल। रिकवरी लिंक समाप्त हो सकता है।');
      } finally {
        recBtn.disabled = false;
        recBtn.textContent = L('Update Password', 'पासवर्ड अपडेट करें');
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
      if (toggleBtn) {
        toggleBtn.textContent = L('Show', 'दिखाएं');
        toggleBtn.setAttribute('aria-pressed', 'false');
        toggleBtn.setAttribute('aria-label', L('Show password', 'पासवर्ड दिखाएं'));
      }
      if (typeof pages.resetPageState === 'function') pages.resetPageState();
      if (typeof ui.resetDraftFormPhotos === 'function') ui.resetDraftFormPhotos(null);
      if (gpsMap && typeof gpsMap.resetUIState === 'function') gpsMap.resetUIState();
      store.logout();
      ui.showToast(L('Signed out of Ayodhya Police MT Portal.', 'अयोध्या पुलिस MT पोर्टल से साइन आउट हो गए।'));
    });

    window.addEventListener('hashchange', () => {
      renderCurrentRoute();
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  }

  function setupPageContentHandlers() {
    const pageContent = document.getElementById('page-content');
    let fleetSearchTimer = null;
    let alertsSearchTimer = null;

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
        clearTimeout(fleetSearchTimer);
        store.resetFilters();
        return;
      }
      if (e.target.id === 'fleet-export-csv-btn') {
        const res = store.exportFilteredCSV('filtered');
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(L(`Exported ${res.count} filtered vehicles to CSV.`, `${res.count} फ़िल्टर वाहन CSV में डाउनलोड किए गए।`), 'success');
        return;
      }
      if (e.target.id === 'fleet-export-pdf-btn') {
        e.target.disabled = true;
        try {
          const res = await store.exportFleetPDF('filtered');
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(L(`Downloaded Filtered PDF Report (${res.count} vehicles).`, `फ़िल्टर की गई PDF रिपोर्ट (${res.count} वाहन) डाउनलोड हुई।`), 'success');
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
          for (let s = 1; s < targetStep; s += 1) {
            const invalid = validateWizardChecks(pages.pageState.formDraft, s);
            if (invalid) {
              if (s !== pages.pageState.formStep) {
                pages.pageState.formStep = s;
                renderCurrentRoute();
              }
              const field = document.getElementById(invalid.id);
              if (field) field.focus();
              ui.showToast(L(`Please enter ${invalid.label} (Step ${invalid.step}).`, `कृपया ${invalid.label} दर्ज करें (चरण ${invalid.step})।`), 'error');
              return;
            }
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
        const catLabel = category === 'engine' ? L('Engine', 'इंजन') : category === 'interior' ? L('Interior', 'इंटीरियर') : L('Exterior', 'एक्सटीरियर');
        const mode = removePhotoBtn.dataset.photoMode;
        const vid = removePhotoBtn.dataset.vehicleId;
        if (mode === 'form') {
          ui.setDraftFormPhoto(category, null);
          ui.refreshFormPhotoSection(vid);
          ui.showToast(L(`Removed ${category} condition photo from draft.`, `ड्राफ्ट से ${catLabel} फ़ोटो हटाई गई।`));
        } else if (vid) {
          const res = await store.updateVehiclePhotos(vid, { [category]: null });
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(L(`Removed ${category} photo from ${res.vehicle.regNo}.`, `${res.vehicle.regNo} से ${catLabel} फ़ोटो हटाई गई।`));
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
              ? L(` Warning: This vehicle is currently marked Active on duty (${v.unit}).`, ` चेतावनी: यह वाहन वर्तमान में ड्यूटी पर सक्रिय है (${v.unit})।`)
              : '';
          ui.openConfirmModal({
            eyebrow: L('Condemn / Permanent Removal', 'वाहन कंडम / स्थायी विलोपन'),
            title: L(`Remove ${v.regNo} (${v.fullName})?`, `क्या ${v.regNo} (${v.fullName}) को हटाएं?`),
            message: L(
              `This will permanently remove ${v.regNo}, its maintenance logs, fuel logs, and photos from the active district registry.${activeWarn}`,
              `यह ${v.regNo}, उसके मरम्मत लॉग, ईंधन लॉग और फ़ोटो को जिला सूची से स्थायी रूप से हटा देगा।${activeWarn}`
            ),
            confirmLabel: L('Confirm Condemn / Remove', 'हटाने / कंडम की पुष्टि करें'),
            dangerous: true,
            onConfirm: async () => {
              const res = await store.deleteVehicle(vid);
              if (!res.ok) ui.showToast(res.error, 'error');
              else {
                ui.showToast(L(`Removed ${v.regNo} from fleet registry.`, `${v.regNo} को वाहन सूची से हटाया गया।`), 'success');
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
            eyebrow: L('Fuel Logbook Correction', 'ईंधन लॉगबुक सुधार'),
            title: L(`Delete Fuel Slip ${log.slipNo}?`, `ईंधन पर्ची ${log.slipNo} हटाएं?`),
            message: L(
              `Remove ${log.liters} L (${log.date}) for ${v.regNo}? Vehicle odometer and mileage average will recalculate automatically.`,
              `क्या ${v.regNo} की ${log.liters} लीटर (${log.date}) एंट्री हटाएं? ओडोमीटर और औसत माइलेज की पुनः गणना स्वतः होगी।`
            ),
            confirmLabel: L('Delete Fuel Entry', 'ईंधन एंट्री हटाएं'),
            dangerous: true,
            onConfirm: async () => {
              const res = await store.deleteFuelEntry(vid, logId);
              if (!res.ok) ui.showToast(res.error, 'error');
              else ui.showToast(L(`Deleted fuel slip ${log.slipNo}.`, `ईंधन पर्ची ${log.slipNo} हटाई गई।`), 'success');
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
        else ui.showToast(L(`Marked ${jobId} as Completed.`, `जॉब कार्ड ${jobId} पूर्ण चिह्नित हुआ।`), 'success');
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
        else ui.showToast(L(`Exported ${res.count} compliance alerts to CSV.`, `${res.count} दस्तावेज़ अलर्ट CSV में एक्सपोर्ट हुए।`), 'success');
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
        else ui.showToast(L(`Exported ${res.count} fuel log entries to CSV.`, `${res.count} ईंधन लॉग एंट्री CSV में एक्सपोर्ट हुईं।`), 'success');
        return;
      }

      // Reports & Exports (Full Fleet from Reports Hub)
      if (e.target.id === 'report-fleet-pdf-btn') {
        e.target.disabled = true;
        try {
          const res = await store.exportFleetPDF('all');
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(L(`Downloaded Fleet PDF Report (${res.count} vehicles).`, `फ्लीट PDF रिपोर्ट (${res.count} वाहन) डाउनलोड हुई।`), 'success');
        } finally {
          e.target.disabled = false;
        }
        return;
      }
      if (e.target.id === 'report-fleet-csv-btn') {
        const res = store.exportFilteredCSV('all');
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(L(`Downloaded RTC / CSV Register (${res.count} vehicles).`, `RTC / CSV रजिस्टर (${res.count} वाहन) डाउनलोड हुआ।`), 'success');
        return;
      }
      const deptPdfBtn = e.target.closest('[data-dept-export-pdf]');
      if (deptPdfBtn) {
        const dept = deptPdfBtn.dataset.deptExportPdf;
        deptPdfBtn.disabled = true;
        try {
          const res = await store.exportDepartmentPDF(dept);
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(L(`Downloaded ${dept} PDF Report (${res.count} vehicles).`, `${tDept(dept)} PDF रिपोर्ट (${res.count} वाहन) डाउनलोड हुई।`), 'success');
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
        else ui.showToast(L(`Downloaded ${dept} RTC / CSV (${res.count} vehicles).`, `${tDept(dept)} RTC / CSV (${res.count} वाहन) डाउनलोड हुआ।`), 'success');
        return;
      }
      const expPdfBtn = e.target.closest('[data-export-vehicle-pdf]');
      if (expPdfBtn) {
        expPdfBtn.disabled = true;
        try {
          const res = await store.exportVehiclePDF(expPdfBtn.dataset.exportVehiclePdf);
          if (!res.ok) ui.showToast(res.error, 'error');
          else ui.showToast(L(`Downloaded PDF Report for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} की PDF रिपोर्ट डाउनलोड हुई।`), 'success');
        } finally {
          expPdfBtn.disabled = false;
        }
        return;
      }
      const expCsvBtn = e.target.closest('[data-export-vehicle-csv]');
      if (expCsvBtn) {
        const res = store.exportVehicleCSV(expCsvBtn.dataset.exportVehicleCsv);
        if (!res.ok) ui.showToast(res.error, 'error');
        else ui.showToast(L(`Downloaded RTC / CSV for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} की RTC / CSV डाउनलोड हुई।`), 'success');
        return;
      }

      // Dashboard & Admin operator/officer controls
      if (e.target.id === 'dash-add-operator-btn' || e.target.id === 'admin-add-officer-btn') {
        ui.openAddAdminModal();
        return;
      }
      if (e.target.id === 'admin-clear-demo-btn') {
        const demoCount = (store.state.vehicles || []).filter((v) => /^VEH-\d{3}$/.test(String(v.id || ''))).length;
        if (demoCount === 0) {
          ui.showToast(L('No demo/sample fleet records remain.', 'कोई डेमो/सैंपल फ्लीट रिकॉर्ड शेष नहीं है।'), 'info');
          return;
        }
        ui.openConfirmModal({
          eyebrow: L('Pre-Launch Database Cleanup', 'डेटाबेस सफाई'),
          title: L(`Clear ${demoCount} Demo/Sample Fleet Vehicles?`, `क्या ${demoCount} डेमो/सैंपल वाहन हटाएं?`),
          message: L(
            `This will permanently delete the ${demoCount} seeded demo vehicles (VEH-001 to VEH-222) and their sample maintenance, fuel, and compliance logs from Supabase so you can start clean live data entry. Any vehicles you added manually will be preserved.`,
            `यह डेटाबेस से ${demoCount} डेमो वाहन (VEH-001 से VEH-222) तथा उनके सैंपल मरम्मत, ईंधन और दस्तावेज़ लॉग स्थायी रूप से हटा देगा। आपके द्वारा मैन्युअल रूप से जोड़े गए वाहन सुरक्षित रहेंगे।`
          ),
          confirmLabel: L(`Clear ${demoCount} Demo Vehicles`, `${demoCount} डेमो वाहन हटाएं`),
          dangerous: true,
          onConfirm: async () => {
            const res = await store.clearDemoFleetData();
            if (!res.ok) ui.showToast(res.error, 'error');
            else ui.showToast(L(`Cleared ${res.count} demo/sample fleet vehicles from database.`, `डेटाबेस से ${res.count} डेमो/सैंपल वाहन हटाए गए।`), 'success');
          }
        });
        return;
      }
      if (e.target.id === 'admin-sync-sb-btn') {
        const res = await store.syncFromSupabase();
        if (res.ok) ui.showToast(L(`Refreshed ${res.count} fleet vehicle records.`, `${res.count} वाहन रिकॉर्ड रीफ़्रेश किए गए।`), 'success');
        else ui.showToast(res.error || L('Refresh failed.', 'रीफ़्रेश विफल।'), 'error');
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
        else ui.showToast(L(`Exported ${res.count} audit entries to CSV.`, `${res.count} ऑडिट लॉग एंट्री CSV में एक्सपोर्ट हुईं।`), 'success');
        return;
      }
      const editOfficerBtn = e.target.closest('[data-edit-officer]');
      if (editOfficerBtn) {
        ui.openEditOfficerModal(editOfficerBtn.dataset.editOfficer);
        return;
      }
      const resetPwdOfficerBtn = e.target.closest('[data-reset-officer-pwd]');
      if (resetPwdOfficerBtn) {
        ui.openOfficerResetPasswordModal(resetPwdOfficerBtn.dataset.resetOfficerPwd);
        return;
      }
      const delOfficerBtn = e.target.closest('[data-delete-officer]');
      if (delOfficerBtn) {
        const rowId = delOfficerBtn.dataset.deleteOfficer;
        const u = (store.state.userRoles || []).find((r) => r.id === rowId);
        if (u) {
          ui.openConfirmModal({
            eyebrow: L('Operator Access Removal', 'ऑपरेटर एक्सेस हटाना'),
            title: L(`Remove ${u.officer_name || u.username || u.email}?`, `क्या ${u.officer_name || u.username || u.email} का खाता हटाएं?`),
            message: L(
              `This will revoke portal sign-in access for ${u.officer_name || u.email} (${u.username || u.email}). Existing vehicles and logs entered by this operator will remain intact.`,
              `इससे ${u.officer_name || u.email} (${u.username || u.email}) का पोर्टल लॉगिन एक्सेस समाप्त हो जाएगा। उनके द्वारा दर्ज वाहन और लॉग डेटा सुरक्षित रहेंगे।`
            ),
            confirmLabel: L('Remove Account', 'खाता हटाएं'),
            dangerous: true,
            onConfirm: async () => {
              const res = await store.deleteOfficerAccount(rowId);
              if (!res.ok) ui.showToast(res.error, 'error');
              else ui.showToast(L(`Removed portal access for ${u.officer_name || u.email}.`, `${u.officer_name || u.email} का पोर्टल खाता हटाया गया।`), 'success');
            }
          });
        }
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
        else ui.showToast(L(`Updated role for ${res.officer.officer_name || res.officer.email} to ${res.officer.role_title}.`, `${res.officer.officer_name || res.officer.email} की भूमिका ${tRoleShort(res.officer.role)} के रूप में अपडेट की गई।`), 'success');
        return;
      }
      const sendResetBtn = e.target.closest('[data-send-reset-officer]');
      if (sendResetBtn) {
        const email = sendResetBtn.dataset.sendResetOfficer;
        ui.openConfirmModal({
          eyebrow: L('Security Confirmation', 'सुरक्षा पुष्टि'),
          title: L('Send Password Reset Email?', 'पासवर्ड रीसेट ईमेल भेजें?'),
          message: L(
            `This will send a password recovery link to ${email} and record the action in the System Audit Log.`,
            `यह ${email} पर पासवर्ड रिकवरी लिंक भेजेगा और इसे सिस्टम ऑडिट लॉग में दर्ज करेगा।`
          ),
          confirmLabel: L('Send Reset Link', 'रीसेट लिंक भेजें'),
          onConfirm: async () => {
            try {
              const sb = global.MTSupabase;
              if (!sb) throw new Error(L('Authentication service unavailable.', 'प्रमाणीकरण सेवा उपलब्ध नहीं है।'));
              await sb.requestPasswordReset(email);
              store.recordAudit('Password Reset Sent', `Super Admin triggered password reset email to ${email}.`);
              ui.showToast(L(`Sent password reset email to ${email}.`, `${email} पर पासवर्ड रीसेट ईमेल भेजा गया।`), 'success');
            } catch (err) {
              ui.showToast(err.message || L('Could not send reset email.', 'रीसेट ईमेल नहीं भेजा जा सका।'), 'error');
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
          if (titleEl) titleEl.textContent = selectedYr === 'all' ? L('Repair Cost / km', 'मरम्मत लागत / किमी') : L(`Filtered (${selectedYr})`, `फ़िल्टर (${selectedYr})`);
          if (valEl) valEl.textContent = selectedYr === 'all' ? `₹${exp.costPerKm.toFixed(2)}/${L('km', 'किमी')}` : `₹${filteredTotal.toLocaleString('en-IN')} (${filteredItems.length})`;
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
            odoInput.placeholder = L(`Above ${prevOdo} km`, `${prevOdo} किमी से अधिक`);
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
          el.textContent = L('km/L', 'किमी/ली.');
        });
        updateWizardMileageLive();
        return;
      }
      if (e.target.id === 'vf-type') {
        syncDraftFromInputs();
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
            const catLabel = category === 'engine' ? L('Engine', 'इंजन') : category === 'interior' ? L('Interior', 'इंटीरियर') : L('Exterior', 'एक्सटीरियर');
            if (mode === 'form') {
              ui.setDraftFormPhoto(category, photoObj);
              ui.refreshFormPhotoSection(vid);
              ui.showToast(L(`Attached ${category} condition photo.`, `${catLabel} फ़ोटो संलग्न की गई।`), 'success');
            } else if (vid) {
              const res = await store.updateVehiclePhotos(vid, { [category]: photoObj });
              if (!res.ok) ui.showToast(res.error, 'error');
              else ui.showToast(L(`Updated ${category} photo for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} की ${catLabel} फ़ोटो अपडेट की गई।`), 'success');
            }
          })
          .catch((err) => ui.showToast(err.message || L('Unable to process image.', 'इमेज प्रोसेस करने में असमर्थ।'), 'error'))
          .finally(() => {
            fileInput.value = '';
          });
      }
    });

    pageContent.addEventListener('input', (e) => {
      if (e.target.id === 'fleet-search-input') {
        clearTimeout(fleetSearchTimer);
        fleetSearchTimer = setTimeout(() => {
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
        clearTimeout(alertsSearchTimer);
        alertsSearchTimer = setTimeout(() => {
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
          ui.showToast(L(`Please enter ${invalid.label} (Step ${invalid.step}).`, `कृपया ${invalid.label} दर्ज करें (चरण ${invalid.step})।`), 'error');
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
            ui.showToast(L(`Registered ${res.vehicle.regNo} into fleet.`, `${res.vehicle.regNo} को वाहन सूची में पंजीकृत किया गया।`), 'success');
            navigate(`/fleet/${encodeURIComponent(res.vehicle.id)}`);
          } else {
            const res = await store.updateVehicle(vid, payload);
            if (!res.ok) {
              ui.showToast(res.error, 'error');
              return;
            }
            lastFormRouteKey = null;
            ui.showToast(L(`Saved changes for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} के बदलाव सहेजे गए।`), 'success');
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
          isCommittingInlineForm = true;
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
            ui.showToast(L(`FLAGGED: ${res.vehicle.regNo} marked Poor Performing / High Fuel (-${res.mileage.dropPct}%).`, `चेतावनी: ${res.vehicle.regNo} को कम माइलेज / अधिक ईंधन (-${res.mileage.dropPct}%) के रूप में चिह्नित किया गया।`), 'error');
          } else {
            ui.showToast(L(`Updated mileage comparison for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} का माइलेज तुलना विवरण अपडेट हुआ।`), 'success');
          }
        } finally {
          isCommittingInlineForm = false;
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
          ui.showToast(L('Please enter a Repair / Work Summary description.', 'कृपया मरम्मत / कार्य का विवरण दर्ज करें।'), 'error');
          return;
        }
        const jcInput = document.getElementById('ana-job-card-file');
        const billInput = document.getElementById('ana-bill-file');
        const jcFile = jcInput && jcInput.files ? jcInput.files[0] : null;
        const billFile = billInput && billInput.files ? billInput.files[0] : null;
        const btn = e.target.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;

        try {
          isCommittingInlineForm = true;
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
          ui.showToast(L(`Saved ${res.job.id} (₹${res.job.cost}).`, `जॉब कार्ड ${res.job.id} (₹${res.job.cost}) सहेजा गया।`), 'success');
        } catch (err) {
          ui.showToast(err.message || L('Unable to attach file.', 'फ़ाइल संलग्न करने में असमर्थ।'), 'error');
        } finally {
          isCommittingInlineForm = false;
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
          isCommittingInlineForm = true;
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
          const localizedReason = global.MTData && global.MTData.formatFuelReason ? global.MTData.formatFuelReason(res.entry) : res.entry.reason;
          ui.showToast(
            res.entry.reconciliationStatus === 'Discrepancy'
              ? L(`DISCREPANCY FLAGGED for ${res.vehicle.regNo}: ${localizedReason}`, `${res.vehicle.regNo} में ईंधन विसंगति चिह्नित: ${localizedReason}`)
              : L(`Reconciled ${res.entry.liters} L for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} के लिए ${res.entry.liters} लीटर ईंधन एंट्री सहेजी गई।`),
            res.entry.reconciliationStatus === 'Discrepancy' ? 'error' : 'success'
          );
        } finally {
          isCommittingInlineForm = false;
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
          isCommittingInlineForm = true;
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
          const localizedReason = global.MTData && global.MTData.formatFuelReason ? global.MTData.formatFuelReason(res.entry) : res.entry.reason;
          ui.showToast(
            res.entry.reconciliationStatus === 'Discrepancy'
              ? L(`DISCREPANCY FLAGGED for ${res.vehicle.regNo}: ${localizedReason}`, `${res.vehicle.regNo} में ईंधन विसंगति चिह्नित: ${localizedReason}`)
              : L(`Reconciled ${res.entry.liters} L for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} के लिए ${res.entry.liters} लीटर ईंधन एंट्री सहेजी गई।`),
            res.entry.reconciliationStatus === 'Discrepancy' ? 'error' : 'success'
          );
        } finally {
          isCommittingInlineForm = false;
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

    const attachSignedUrlRecovery = (rootEl) => {
      if (!rootEl) return;
      rootEl.addEventListener(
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
    };
    attachSignedUrlRecovery(pageContent);
    attachSignedUrlRecovery(document.getElementById('modal-root'));

    // GPS Pan (Mouse + Touch) & Wheel Zoom
    const applyGpsCanvasTransform = () => {
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) {
        canvas.style.transform = `translate(${gpsMap.gpsUIState.panX}px, ${gpsMap.gpsUIState.panY}px) scale(${gpsMap.gpsUIState.zoom})`;
      }
      const popup = document.querySelector('.gps-popup-card');
      if (popup) {
        const pxPct = Number(popup.dataset.pxPct);
        const pyPct = Number(popup.dataset.pyPct);
        if (Number.isFinite(pxPct) && Number.isFinite(pyPct)) {
          const zoom = Math.max(0.5, gpsMap.gpsUIState.zoom || 1);
          const panX = gpsMap.gpsUIState.panX || 0;
          const panY = gpsMap.gpsUIState.panY || 0;
          const vpLeftPct = Number((50 + (pxPct - 50) * zoom).toFixed(3));
          const vpTopPct = Number((50 + (pyPct - 50) * zoom).toFixed(3));
          const vpEl = document.getElementById('gps-map-viewport');
          const vpHeight = (vpEl && vpEl.clientHeight) || 420;
          const effTopPct = vpTopPct + (panY / Math.max(200, vpHeight)) * 100;
          popup.style.left = `calc(${vpLeftPct}% + ${panX}px)`;
          popup.style.top = `calc(${vpTopPct}% + ${panY}px)`;
          popup.style.transform = effTopPct < 38 ? 'translate(-50%, 14px)' : 'translate(-50%, -108%)';
        }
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

    const resetTouchDrag = () => {
      gpsMap.gpsUIState.isDragging = false;
      const canvas = document.getElementById('gps-map-canvas');
      if (canvas) canvas.style.transition = '';
    };
    pageContent.addEventListener('touchend', resetTouchDrag);
    pageContent.addEventListener('touchcancel', resetTouchDrag);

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
    const safeId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(inputEl.id) : inputEl.id.replace(/"/g, '\\"');
    const pill = document.querySelector(`[data-date-pill-for="${safeId}"]`);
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
      previewEl.innerHTML = `<strong style="color:#b91c1c;">${ui.escapeHTML(L('Invalid Odometer:', 'अमान्य ओडोमीटर:'))}</strong> ${ui.escapeHTML(L(`Must exceed previous reading (${prevOdo.toLocaleString('en-IN')} km).`, `पिछली रीडिंग (${prevOdo.toLocaleString('en-IN')} किमी) से अधिक होना चाहिए।`))}`;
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
    previewEl.innerHTML = `<strong style="color:${color};">${ui.escapeHTML(tFuelStatus(check.reconciliationStatus))}:</strong> ${ui.escapeHTML(L('Distance', 'दूरी'))} <strong>${check.distance} km</strong> • ${ui.escapeHTML(L('Eff:', 'औसत:'))} <strong>${check.efficiency} ${unitLabel}</strong> (${ui.escapeHTML(L('Exp:', 'अपेक्षित:'))} ${check.expectedLiters} L) — ${ui.escapeHTML(check.reason)}`;
  }

  function applyMileageInputBox(dropInputEl, pillEl, mil, includeFloor, unitLabel) {
    if (dropInputEl) {
      dropInputEl.value = mil.varianceLabel;
      dropInputEl.className = `live-calc-input ${mil.isPoorPerforming ? 'is-alert' : 'is-ok'}`;
    }
    if (pillEl) {
      pillEl.className = `date-days-pill ${mil.isPoorPerforming ? 'is-exp' : 'is-ok'}`;
      if (includeFloor) {
        pillEl.innerHTML = `${ui.escapeHTML(mil.isPoorPerforming ? L('High Fuel Alert', 'अधिक ईंधन अलर्ट') : L('Normal', 'सामान्य'))} • ${ui.escapeHTML(L('Floor', 'न्यूनतम'))} ${mil.minAcceptable} <span data-mil-unit>${unitLabel}</span>`;
      } else {
        pillEl.textContent = mil.isPoorPerforming ? L('Alert', 'अलर्ट') : L('Normal', 'सामान्य');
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
        ? `&#9888; ${ui.escapeHTML(L('High Fuel Alert', 'अधिक ईंधन अलर्ट'))} (${ui.escapeHTML(mil.varianceLabel)} • ${ui.escapeHTML(L('Floor', 'न्यूनतम'))} ${mil.minAcceptable} ${unitLabel})`
        : `&#10003; ${ui.escapeHTML(L('Normal Mileage', 'सामान्य माइलेज'))} (${ui.escapeHTML(mil.varianceLabel)} • ${ui.escapeHTML(L('Floor', 'न्यूनतम'))} ${mil.minAcceptable} ${unitLabel})`;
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
    if (lblFloor) lblFloor.textContent = L(`Min Acceptable (-${mil.thresholdPct}%)`, `न्यूनतम स्वीकृत (-${mil.thresholdPct}%)`);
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
    const uLbl = L('km/L', 'किमी/ली.');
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
      if (e.target.id === 'toggle-na-pwd-btn' || e.target.id === 'toggle-rp-pwd-btn') {
        const targetId = e.target.id === 'toggle-na-pwd-btn' ? 'na-password' : 'rp-new-password';
        const pwdEl = document.getElementById(targetId);
        if (pwdEl) {
          const isPwd = pwdEl.type === 'password';
          pwdEl.type = isPwd ? 'text' : 'password';
          e.target.textContent = isPwd ? L('Hide', 'छुपाएं') : L('Show', 'दिखाएं');
        }
        return;
      }
      if (e.target.id === 'copy-operator-creds-btn') {
        const text = e.target.dataset.copyText || '';
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText(text)
            .then(() => ui.showToast(L('Login details copied to clipboard.', 'लॉगिन विवरण कॉपी हो गया।'), 'success'))
            .catch(() => ui.showToast(L('Please select and copy the credentials manually.', 'कृपया विवरण मैन्युअल रूप से कॉपी करें।'), 'info'));
        } else {
          ui.showToast(L('Please select and copy the credentials above.', 'कृपया ऊपर दिया विवरण कॉपी करें।'), 'info');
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
          deltaEl.textContent = L(`+${diff.toLocaleString('en-IN')} km since last record (${base.toLocaleString('en-IN')} km)`, `पिछले रिकॉर्ड (${base.toLocaleString('en-IN')} किमी) से +${diff.toLocaleString('en-IN')} किमी अधिक`);
        } else if (diff < 0) {
          deltaEl.style.color = '#b91c1c';
          deltaEl.textContent = L(`${diff.toLocaleString('en-IN')} km below last recorded (${base.toLocaleString('en-IN')} km)`, `पिछले रिकॉर्ड (${base.toLocaleString('en-IN')} किमी) से ${diff.toLocaleString('en-IN')} किमी कम`);
        } else {
          deltaEl.style.color = '#475569';
          deltaEl.textContent = L(`Recorded: ${base.toLocaleString('en-IN')} km`, `दर्ज: ${base.toLocaleString('en-IN')} किमी`);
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
          errBox.textContent = L('Password must be at least 8 characters.', 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।');
          errBox.classList.remove('hidden');
          return;
        }
        if (newPwd !== confirmPwd) {
          errBox.textContent = L('Passwords do not match.', 'पासवर्ड मेल नहीं खाते।');
          errBox.classList.remove('hidden');
          return;
        }

        errBox.classList.add('hidden');
        btn.disabled = true;
        btn.textContent = L('Updating...', 'अपडेट हो रहा है...');
        try {
          const sb = global.MTSupabase;
          if (!sb) throw new Error(L('Authentication service unavailable. Please refresh the page.', 'प्रमाणीकरण सेवा उपलब्ध नहीं है। कृपया पेज रीफ़्रेश करें।'));
          await sb.updateUserPassword(newPwd);
          ui.closeModal();
          ui.showToast(L('Password updated successfully.', 'पासवर्ड सफलतापूर्वक अपडेट हो गया।'), 'success');
        } catch (err) {
          if (err && err.status === 401) {
            ui.closeModal();
            store.logout();
            ui.showToast(L('Session expired. Please sign in again.', 'सत्र समाप्त हो गया है। कृपया पुनः साइन इन करें।'), 'error');
            return;
          }
          errBox.textContent = err.message || L('Could not update password.', 'पासवर्ड अपडेट नहीं हो सका।');
          errBox.classList.remove('hidden');
        } finally {
          btn.disabled = false;
          btn.textContent = L('Update Password', 'पासवर्ड अपडेट करें');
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
          ui.showToast(L(`Updated status & compliance dates for ${res.vehicle.regNo}.`, `${res.vehicle.regNo} की स्थिति और दस्तावेज़ तिथियां अपडेट हुईं।`), 'success');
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

        if (!name || (!username && (!email || !email.includes('@'))) || (email && !email.includes('@')) || !password || password.length < 8) {
          if (errBox) {
            errBox.textContent = L(
              'Please enter Operator Name, Login ID (or valid Email), and Password (minimum 8 characters).',
              'कृपया ऑपरेटर का नाम, लॉगिन आईडी (या मान्य ईमेल) और पासवर्ड (न्यूनतम 8 अक्षर) दर्ज करें।'
            );
            errBox.classList.remove('hidden');
          }
          return;
        }
        if (errBox) errBox.classList.add('hidden');
        if (btn) {
          btn.disabled = true;
          btn.textContent = L('Creating Operator...', 'ऑपरेटर बनाया जा रहा है...');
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
          ui.showToast(L(`Created MT Operator account for ${res.officer.officer_name || name}.`, `${res.officer.officer_name || name} के लिए MT ऑपरेटर खाता बनाया गया।`), 'success');
          if (res.credentials) {
            ui.openOperatorCredentialsModal(res.credentials);
          } else {
            ui.closeModal();
          }
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = L('+ Create MT Operator', '+ MT ऑपरेटर बनाएं');
          }
        }
        return;
      }
      if (e.target.id === 'officer-reset-pwd-form') {
        const rowId = e.target.dataset.rowId;
        const errBox = document.getElementById('rp-modal-error');
        const btn = document.getElementById('rp-submit-btn');
        const newPwd = document.getElementById('rp-new-password').value;
        if (!newPwd || newPwd.length < 8) {
          if (errBox) {
            errBox.textContent = L('Password must be at least 8 characters.', 'पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।');
            errBox.classList.remove('hidden');
          }
          return;
        }
        if (errBox) errBox.classList.add('hidden');
        if (btn) {
          btn.disabled = true;
          btn.textContent = L('Updating...', 'अपडेट हो रहा है...');
        }
        try {
          const res = await store.resetOfficerPassword(rowId, newPwd);
          if (!res.ok) {
            if (errBox) {
              errBox.textContent = res.error;
              errBox.classList.remove('hidden');
            } else {
              ui.showToast(res.error, 'error');
            }
            return;
          }
          ui.showToast(L(`Updated password for ${res.officer.officer_name || res.officer.email}.`, `${res.officer.officer_name || res.officer.email} का पासवर्ड अपडेट किया गया।`), 'success');
          if (res.credentials) {
            ui.openOperatorCredentialsModal(res.credentials);
          } else {
            ui.closeModal();
          }
        } finally {
          if (btn) {
            btn.disabled = false;
            btn.textContent = L('Update Operator Password', 'ऑपरेटर पासवर्ड अपडेट करें');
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
          ui.showToast(L(`Saved profile for ${res.officer.officer_name}.`, `${res.officer.officer_name} की प्रोफ़ाइल सहेजी गई।`), 'success');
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
          ui.showToast(L(`Updated fuel slip ${res.entry.slipNo}.`, `ईंधन पर्ची ${res.entry.slipNo} अपडेट हुई।`), 'success');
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
        const focusables = Array.from(
          dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])')
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!dialog.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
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

  function setupLanguageSwitcher() {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-set-lang]');
      if (!btn || !i18n) return;
      i18n.setLang(btn.dataset.setLang);
    });
    if (!i18n) return;
    i18n.applyStaticDOM();
    i18n.subscribe(() => {
      const lp = document.getElementById('login-password');
      const tb = document.getElementById('toggle-password-btn');
      if (lp && tb) tb.textContent = lp.type === 'password' ? L('Show', 'दिखाएं') : L('Hide', 'छुपाएं');
      const rp = document.getElementById('recovery-new-password');
      const rtb = document.getElementById('toggle-recovery-pwd-btn');
      if (rp && rtb) rtb.textContent = rp.type === 'password' ? L('Show', 'दिखाएं') : L('Hide', 'छुपाएं');
      if (store.state.currentUser) {
        renderCurrentRoute();
      }
    });
  }

  function bootstrap() {
    setupLanguageSwitcher();
    setupLoginHandlers();
    setupShellHandlers();
    setupPageContentHandlers();
    setupModalHandlers();
    startGpsStreamLoop();

    const recovery = global.MTSupabase && global.MTSupabase.parseRecoveryHash();
    if (recovery) {
      recoveryAccessToken = recovery.accessToken;
      store.logout();
      if (global.history && global.history.replaceState) {
        global.history.replaceState(null, '', '#/');
      }
      setAuthCardMode('recovery');
    }

    store.onSyncError((msg) => ui.showToast(msg, 'error'));
    store.subscribe(() => renderCurrentRoute());
    renderCurrentRoute();
    if (!recovery) {
      store.initSupabaseConnection();
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
