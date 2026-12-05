/* ==========================================================================
   Ayodhya Police MT Branch - Custom Police Vehicle Vector Illustrations
   ========================================================================== */

(function (global) {
  'use strict';

  function getLiveryPalette(department) {
    if (department === 'UP 112 (PRV)') {
      return {
        body: '#111827',
        bodyAccent: '#1F2937',
        stripeA: '#DC2626',
        stripeB: '#FACC15',
        roof: '#F8FAFC',
        tag: '112'
      };
    }
    if (department === 'Traffic Police') {
      return {
        body: '#F8FAFC',
        bodyAccent: '#CBD5E1',
        stripeA: '#0284C7',
        stripeB: '#0B1F3A',
        roof: '#E0F2FE',
        tag: 'TRF'
      };
    }
    // Civil Police
    return {
      body: '#FFFFFF',
      bodyAccent: '#E2E8F0',
      stripeA: '#102A4C',
      stripeB: '#C81E1E',
      roof: '#F1F5F9',
      tag: 'UPP'
    };
  }

  function renderVehicleSVG(vehicleType, department, size = 'card') {
    const p = getLiveryPalette(department);
    const width = size === 'large' ? 210 : 156;
    const height = size === 'large' ? 100 : 76;

    if (vehicleType === 'Heavy') {
      return `
        <svg viewBox="0 0 180 86" width="${width}" height="${height}" aria-hidden="true">
          <ellipse cx="90" cy="79" rx="76" ry="4" fill="#CBD5E1" opacity="0.65"/>
          <!-- Beacon -->
          <rect x="44" y="13" width="16" height="5" rx="2" fill="#DC2626"/>
          <rect x="52" y="13" width="8" height="5" rx="1" fill="#2563EB"/>
          <!-- Bus / Troop Carrier Body -->
          <rect x="18" y="18" width="144" height="50" rx="8" fill="${p.body}" stroke="#1E293B" stroke-width="2"/>
          <rect x="18" y="45" width="144" height="7" fill="${p.stripeA}"/>
          <rect x="18" y="52" width="144" height="4" fill="${p.stripeB}"/>
          <!-- Windows -->
          <rect x="26" y="24" width="22" height="17" rx="3" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <rect x="53" y="24" width="24" height="17" rx="2" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <rect x="82" y="24" width="24" height="17" rx="2" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <rect x="111" y="24" width="24" height="17" rx="2" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <rect x="140" y="24" width="15" height="17" rx="2" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <!-- Wheels -->
          <circle cx="48" cy="70" r="10" fill="#0F172A"/>
          <circle cx="48" cy="70" r="4.5" fill="#94A3B8"/>
          <circle cx="132" cy="70" r="10" fill="#0F172A"/>
          <circle cx="132" cy="70" r="4.5" fill="#94A3B8"/>
          <text x="90" y="64" text-anchor="middle" font-size="7" font-weight="800" fill="${department === 'UP 112 (PRV)' ? '#FACC15' : '#0B1F3A'}" font-family="Segoe UI, sans-serif">POLICE • ${p.tag}</text>
        </svg>
      `;
    }

    if (vehicleType === 'Medium') {
      return `
        <svg viewBox="0 0 180 86" width="${width}" height="${height}" aria-hidden="true">
          <ellipse cx="90" cy="79" rx="70" ry="4" fill="#CBD5E1" opacity="0.65"/>
          <!-- Lightbar -->
          <rect x="74" y="17" width="24" height="5" rx="2" fill="#DC2626"/>
          <rect x="86" y="17" width="12" height="5" rx="1" fill="#2563EB"/>
          <!-- SUV Silhouette (Bolero / Scorpio / PRV) -->
          <path d="M24 56 L28 38 L48 22 L126 22 L144 38 L156 42 L156 58 L24 58 Z" fill="${p.body}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>
          <!-- Windows -->
          <path d="M52 25 L82 25 L82 38 L37 38 Z" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <rect x="87" y="25" width="35" height="13" rx="2" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <!-- Livery Stripes -->
          <rect x="25" y="45" width="130" height="6" fill="${p.stripeA}"/>
          <rect x="25" y="51" width="130" height="3.5" fill="${p.stripeB}"/>
          <!-- Headlight & Tail -->
          <rect x="24" y="42" width="6" height="6" rx="1" fill="#FDE047"/>
          <rect x="150" y="43" width="5" height="6" rx="1" fill="#EF4444"/>
          <!-- Wheels -->
          <circle cx="50" cy="63" r="10.5" fill="#0F172A"/>
          <circle cx="50" cy="63" r="5" fill="#94A3B8"/>
          <circle cx="132" cy="63" r="10.5" fill="#0F172A"/>
          <circle cx="132" cy="63" r="5" fill="#94A3B8"/>
        </svg>
      `;
    }

    if (vehicleType === 'Light (Small)') {
      return `
        <svg viewBox="0 0 180 86" width="${width}" height="${height}" aria-hidden="true">
          <ellipse cx="90" cy="78" rx="66" ry="4" fill="#CBD5E1" opacity="0.65"/>
          <!-- Compact Beacon -->
          <rect x="80" y="21" width="18" height="4.5" rx="2" fill="#2563EB"/>
          <rect x="80" y="21" width="9" height="4.5" rx="1.5" fill="#DC2626"/>
          <!-- Sedan / Compact Body -->
          <path d="M24 58 L28 44 L48 38 L66 25 L118 25 L136 39 L154 43 L156 58 Z" fill="${p.body}" stroke="#1E293B" stroke-width="2" stroke-linejoin="round"/>
          <!-- Windows -->
          <path d="M68 28 L91 28 L91 39 L53 39 Z" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <path d="M95 28 L116 28 L130 39 L95 39 Z" fill="#BAE6FD" stroke="#334155" stroke-width="1.2"/>
          <!-- Stripes -->
          <rect x="26" y="46" width="128" height="5" fill="${p.stripeA}"/>
          <rect x="26" y="51" width="128" height="3" fill="${p.stripeB}"/>
          <!-- Wheels -->
          <circle cx="52" cy="62" r="9.5" fill="#0F172A"/>
          <circle cx="52" cy="62" r="4.2" fill="#94A3B8"/>
          <circle cx="129" cy="62" r="9.5" fill="#0F172A"/>
          <circle cx="129" cy="62" r="4.2" fill="#94A3B8"/>
        </svg>
      `;
    }

    // Two-Wheeler (Motorcycle)
    return `
      <svg viewBox="0 0 180 86" width="${width}" height="${height}" aria-hidden="true">
        <ellipse cx="90" cy="78" rx="52" ry="3.5" fill="#CBD5E1" opacity="0.65"/>
        <!-- Rear Beacon Pole -->
        <rect x="132" y="22" width="3" height="22" fill="#334155"/>
        <circle cx="133.5" cy="21" r="4" fill="#DC2626"/>
        <!-- Wheels -->
        <circle cx="52" cy="60" r="13" fill="none" stroke="#0F172A" stroke-width="5"/>
        <circle cx="52" cy="60" r="4" fill="#64748B"/>
        <circle cx="128" cy="60" r="13" fill="none" stroke="#0F172A" stroke-width="5"/>
        <circle cx="128" cy="60" r="4" fill="#64748B"/>
        <!-- Frame & Fuel Tank -->
        <path d="M52 60 L72 34 L106 42 L128 60" fill="none" stroke="#1E293B" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M62 28 L72 34" stroke="#1E293B" stroke-width="3" stroke-linecap="round"/>
        <!-- Tank with Police Livery -->
        <rect x="74" y="33" width="24" height="11" rx="5" fill="${p.stripeA}" stroke="#0F172A" stroke-width="1.4"/>
        <rect x="76" y="37" width="20" height="3" fill="${p.stripeB}"/>
        <!-- Seat & Side Pannier -->
        <path d="M96 42 L124 40 L124 46 L96 47 Z" fill="#1E293B"/>
        <rect x="112" y="46" width="16" height="10" rx="2" fill="${p.body}" stroke="#1E293B" stroke-width="1.3"/>
        <!-- Headlight -->
        <circle cx="62" cy="35" r="4" fill="#FDE047" stroke="#1E293B" stroke-width="1.2"/>
      </svg>
    `;
  }

  global.MTIllustrations = {
    renderVehicleSVG
  };
})(window);
