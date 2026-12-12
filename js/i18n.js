/* ==========================================================================
   Ayodhya Police MT Branch - Bilingual i18n Engine (English | हिंदी)
   Zero-dependency runtime translator with localStorage persistence
   ========================================================================== */

(function (global) {
  'use strict';

  const LANG_STORAGE_KEY = 'ayodhya_mt_lang_v1';

  function loadStoredLang() {
    try {
      const raw = localStorage.getItem(LANG_STORAGE_KEY);
      return raw === 'hi' ? 'hi' : 'en';
    } catch (_e) {
      return 'en';
    }
  }

  let currentLang = loadStoredLang();
  const listeners = new Set();

  function getLang() {
    return currentLang;
  }

  function isHi() {
    return currentLang === 'hi';
  }

  function L(enText, hiText) {
    return currentLang === 'hi' && hiText !== undefined ? hiText : enText;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function setLang(nextLang) {
    const clean = nextLang === 'hi' ? 'hi' : 'en';
    if (clean === currentLang) {
      applyStaticDOM();
      return;
    }
    currentLang = clean;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, clean);
    } catch (_e) {}
    applyStaticDOM();
    listeners.forEach((fn) => {
      try {
        fn(currentLang);
      } catch (_e) {}
    });
  }

  const DEPT_HI = {
    'Civil Police': 'सिविल पुलिस',
    'Traffic Police': 'ट्रैफिक पुलिस',
    'UP 112 (PRV)': 'यूपी 112 (PRV)'
  };

  const TYPE_HI = {
    Heavy: 'हैवी (भारी)',
    Medium: 'मीडियम (मध्यम)',
    'Light (Small)': 'लाइट (हल्का)',
    'Two-Wheeler (Motorcycle)': 'टू-व्हीलर (मोटरसाइकिल)'
  };

  const TYPE_SHORT_HI = {
    Heavy: 'हैवी',
    Medium: 'मीडियम',
    'Light (Small)': 'लाइट',
    'Two-Wheeler (Motorcycle)': 'टू-व्हीलर'
  };

  const FUEL_HI = {
    Diesel: 'डीज़ल',
    Petrol: 'पेट्रोल'
  };

  const STATUS_HI = {
    Active: 'सक्रिय (Active)',
    'Under Maintenance': 'मरम्मत में (Maintenance)',
    Reserve: 'रिज़र्व (Reserve)'
  };

  const DOC_HI = {
    'Servicing Due': 'सर्विसिंग देय',
    'PUC Certificate': 'PUC प्रमाणपत्र',
    'Fitness Certificate': 'फिटनेस प्रमाणपत्र',
    'RC / Registration': 'RC / रजिस्ट्रेशन',
    Servicing: 'सर्विसिंग',
    PUC: 'PUC',
    Fitness: 'फिटनेस',
    RC: 'RC'
  };

  const FUEL_STATUS_HI = {
    Verified: 'सत्यापित (Verified)',
    'Minor Variance': 'मामूली अंतर',
    Discrepancy: 'विसंगति / अलर्ट'
  };

  const JOB_STATE_HI = {
    Completed: 'पूर्ण (Completed)',
    'In Progress': 'प्रगति में (In Progress)'
  };

  const GPS_STATUS_HI = {
    Moving: 'चल रहा (Moving)',
    Idle: 'इंजन ऑन / खड़ा (Idle)',
    Stopped: 'रुका हुआ (Stopped)'
  };

  function tDept(val) {
    return isHi() ? DEPT_HI[val] || val : val;
  }

  function tType(val) {
    return isHi() ? TYPE_HI[val] || val : val;
  }

  function tTypeShort(val) {
    if (!val) return '';
    if (isHi()) return TYPE_SHORT_HI[val] || val;
    return String(val).replace(' (Motorcycle)', '').replace(' (Small)', '');
  }

  function tFuel(val) {
    return isHi() ? FUEL_HI[val] || val : val;
  }

  function tStatus(val) {
    return isHi() ? STATUS_HI[val] || val : val;
  }

  function tDocLabel(val) {
    return isHi() ? DOC_HI[val] || val : val;
  }

  function tFuelStatus(val) {
    return isHi() ? FUEL_STATUS_HI[val] || val : val;
  }

  function tJobState(val) {
    return isHi() ? JOB_STATE_HI[val] || val : val;
  }

  function tGpsStatus(val) {
    return isHi() ? GPS_STATUS_HI[val] || val : val;
  }

  function isSuperRole(val) {
    const clean = String(val || '').trim().toLowerCase();
    return clean === 'super_admin' || clean === 'super admin';
  }

  function tRoleTitle(val) {
    const sup = isSuperRole(val);
    if (isHi()) return sup ? 'सुपर एडमिन' : 'एडमिन';
    return sup ? 'Super Admin' : 'Admin';
  }

  function tRoleShort(val) {
    const sup = isSuperRole(val);
    if (isHi()) return sup ? 'सुपर एडमिन' : 'एडमिन';
    return sup ? 'Super Admin' : 'Admin';
  }

  function setElText(selector, text) {
    const el = document.querySelector(selector);
    if (el) el.textContent = text;
  }

  function setElAttr(selector, attr, val) {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, val);
  }

  function applyStaticDOM() {
    const hi = isHi();
    document.documentElement.lang = hi ? 'hi' : 'en';
    document.title = hi
      ? 'अयोध्या पुलिस MT शाखा — डिजिटल फ्लीट प्रबंधन पोर्टल (mt.ayodhyapolice.in)'
      : 'Ayodhya Police MT Branch — Digital Fleet Management System (mt.ayodhyapolice.in)';

    // Toggle pill active highlights
    document.querySelectorAll('.lang-pill-opt[data-set-lang]').forEach((btn) => {
      const active = btn.dataset.setLang === currentLang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // Login Page static elements
    setElText('.login-emblem-eyebrow', hi ? 'उत्तर प्रदेश पुलिस • अयोध्या' : 'UTTAR PRADESH POLICE • AYODHYA');
    setElText('.login-card-emblem h1', hi ? 'मोटर ट्रांसपोर्ट (MT) शाखा' : 'Motor Transport (MT) Branch');
    setElText('.login-emblem-sub', hi ? 'डिजिटल फ्लीट प्रबंधन प्रणाली' : 'Digital Fleet Management System');
    setElText('label[for="login-username"]', hi ? 'लॉगिन आईडी / ईमेल' : 'Officer ID / Email');
    setElAttr('#login-username', 'placeholder', hi ? 'अधिकारी आईडी या ईमेल दर्ज करें' : 'Enter Officer ID or Email');
    setElText('label[for="login-password"]', hi ? 'पासवर्ड' : 'Password');
    setElAttr('#login-password', 'placeholder', hi ? 'पासवर्ड दर्ज करें' : 'Enter Password');
    setElText('#forgot-password-link', hi ? 'पासवर्ड भूल गए?' : 'Forgot Password?');

    const pwdEl = document.getElementById('login-password');
    const toggleBtn = document.getElementById('toggle-password-btn');
    if (toggleBtn && pwdEl) {
      const showing = pwdEl.type === 'text';
      toggleBtn.textContent = showing ? L('Hide', 'छुपाएं') : L('Show', 'दिखाएं');
      toggleBtn.setAttribute('aria-pressed', String(showing));
      toggleBtn.setAttribute(
        'aria-label',
        showing ? L('Hide password', 'पासवर्ड छुपाएं') : L('Show password', 'पासवर्ड दिखाएं')
      );
    }

    const loginBtn = document.getElementById('login-submit-btn');
    if (loginBtn && !loginBtn.disabled) {
      loginBtn.textContent = hi ? 'साइन इन करें' : 'Sign In';
    }

    // Forgot password & Recovery forms
    setElText('label[for="reset-ident"]', hi ? 'लॉगिन आईडी / ईमेल' : 'Officer ID / Email');
    setElAttr('#reset-ident', 'placeholder', hi ? 'पंजीकृत आईडी या ईमेल दर्ज करें' : 'Enter Officer ID or Email');
    const resetReqBtn = document.getElementById('reset-request-btn');
    if (resetReqBtn && !resetReqBtn.disabled) {
      resetReqBtn.textContent = hi ? 'पासवर्ड रीसेट लिंक भेजें' : 'Send Password Reset Link';
    }
    setElText('#back-to-login-btn', hi ? '← साइन इन पर वापस जाएं' : '← Back to Sign In');

    setElText('label[for="recovery-new-password"]', hi ? 'नया पासवर्ड' : 'New Password');
    setElAttr('#recovery-new-password', 'placeholder', hi ? 'न्यूनतम 8 अक्षर' : 'Minimum 8 characters');
    const recToggleBtn = document.getElementById('toggle-recovery-pwd-btn');
    const recPwdEl = document.getElementById('recovery-new-password');
    if (recToggleBtn && recPwdEl) {
      const showingRec = recPwdEl.type === 'text';
      recToggleBtn.textContent = showingRec ? L('Hide', 'छुपाएं') : L('Show', 'दिखाएं');
      recToggleBtn.setAttribute('aria-pressed', String(showingRec));
      recToggleBtn.setAttribute(
        'aria-label',
        showingRec ? L('Hide password', 'पासवर्ड छुपाएं') : L('Show password', 'पासवर्ड दिखाएं')
      );
    }
    setElText('label[for="recovery-confirm-password"]', hi ? 'नया पासवर्ड कन्फर्म करें' : 'Confirm New Password');
    setElAttr('#recovery-confirm-password', 'placeholder', hi ? 'नया पासवर्ड दोबारा दर्ज करें' : 'Re-enter New Password');
    const recSubmitBtn = document.getElementById('recovery-submit-btn');
    if (recSubmitBtn && !recSubmitBtn.disabled) {
      recSubmitBtn.textContent = hi ? 'पासवर्ड अपडेट करें' : 'Update Password';
    }
    setElText('#recovery-back-btn', hi ? '← साइन इन पर वापस जाएं' : '← Back to Sign In');

    setElText('.login-footer', hi ? '© 2026 अयोध्या पुलिस। सर्वाधिकार सुरक्षित।' : '© 2026 Ayodhya Police. All Rights Reserved.');

    // Sidebar brand & 9 navigation links
    setElText('.sidebar-brand-text strong', hi ? 'अयोध्या पुलिस' : 'Ayodhya Police');
    setElText('.sidebar-brand-text span', hi ? 'MT शाखा • वाहन पोर्टल' : 'MT Branch • Fleet Portal');
    setElAttr('#close-sidebar-mobile', 'aria-label', hi ? 'नेविगेशन बंद करें' : 'Close navigation');
    setElAttr('#open-sidebar-mobile', 'aria-label', hi ? 'नेविगेशन खोलें' : 'Open navigation');
    setElAttr('#login-lang-toggle', 'aria-label', hi ? 'भाषा चुनें' : 'Language Switcher');
    setElAttr('#topbar-lang-toggle', 'aria-label', hi ? 'भाषा चुनें' : 'Language Switcher');
    setElAttr('#app-sidebar', 'aria-label', hi ? 'पोर्टल नेविगेशन' : 'Portal Navigation');
    setElAttr('.login-card-emblem img', 'alt', hi ? 'उत्तर प्रदेश पुलिस प्रतीक चिन्ह' : 'Uttar Pradesh Police Emblem');
    setElAttr('#app-sidebar .sidebar-brand img', 'alt', hi ? 'उत्तर प्रदेश पुलिस प्रतीक चिन्ह' : 'Uttar Pradesh Police Emblem');

    const navLabels = {
      '/dashboard': ['Dashboard', 'डैशबोर्ड'],
      '/fleet': ['Fleet Directory', 'वाहन सूची (Fleet)'],
      '/fleet/add': ['Add New Vehicle', 'नया वाहन जोड़ें'],
      '/maintenance': ['Maintenance & Repairs', 'मरम्मत एवं सर्विसिंग'],
      '/fuel': ['Fuel & Logbook', 'ईंधन एवं लॉगबुक'],
      '/alerts': ['Compliance & Alerts', 'दस्तावेज़ एवं अलर्ट'],
      '/gps': ['Live GPS Tracking', 'लाइव GPS ट्रैकिंग'],
      '/reports': ['Reports & Exports', 'रिपोर्ट एवं एक्सपोर्ट'],
      '/admin': ['User & Audit Mgmt', 'यूज़र एवं ऑडिट प्रबंधन']
    };
    document.querySelectorAll('#sidebar-nav .sidebar-link[data-route]').forEach((link) => {
      const pair = navLabels[link.dataset.route];
      const span = link.querySelector('span:not(#sidebar-alert-badge)');
      if (pair && span) span.textContent = hi ? pair[1] : pair[0];
    });

    // Topbar controls & global portal footer
    setElAttr('#topbar-user-chip', 'title', hi ? 'खाता एवं पासवर्ड बदलें' : 'Account & Change Password');
    setElText('#logout-btn', hi ? 'लॉगआउट' : 'Logout');
    setElText(
      '.portal-footer span',
      hi ? '© 2026 अयोध्या पुलिस • स्मार्ट सेल अयोध्या द्वारा डिज़ाइन एवं विकसित' : '© 2026 Ayodhya Police • Design & Developed by Smart Cell Ayodhya'
    );
    setElAttr('#modal-close-btn', 'aria-label', hi ? 'बंद करें' : 'Close modal');
  }

  global.MTI18n = {
    getLang,
    setLang,
    isHi,
    L,
    subscribe,
    applyStaticDOM,
    tDept,
    tType,
    tTypeShort,
    tFuel,
    tStatus,
    tDocLabel,
    tFuelStatus,
    tJobState,
    tGpsStatus,
    tRoleTitle,
    tRoleShort
  };
})(window);
