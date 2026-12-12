/* ==========================================================================
   Ayodhya Police MT Branch - Official PDF & RTC/Excel (CSV) Report Generator
   Zero-dependency binary PDF 1.4 writer with embedded JPEG condition photos
   ========================================================================== */

(function (global) {
  'use strict';

  const { DEPARTMENTS, VEHICLE_TYPES, evaluateVehicleDocs, evaluateMileage, getISTDateISO, addDaysISO } = global.MTData;
  const i18n = global.MTI18n;
  const L = (en, hi) => (i18n ? i18n.L(en, hi) : en);
  const tDept = (v) => (i18n ? i18n.tDept(v) : v);
  const tType = (v) => (i18n ? i18n.tType(v) : v);
  const tFuel = (v) => (i18n ? i18n.tFuel(v) : v);
  const tStatus = (v) => (i18n ? i18n.tStatus(v) : v);
  const tDocLabel = (v) => (i18n ? i18n.tDocLabel(v) : v);
  const tJobState = (v) => (i18n ? i18n.tJobState(v) : v);

  function toAsciiSafe(str) {
    return String(str == null ? '' : str)
      .replace(/₹/g, 'Rs. ')
      .replace(/•/g, '|')
      .replace(/—|–/g, '-')
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, '...')
      .replace(/≤/g, '<=')
      .replace(/≥/g, '>=')
      .replace(/°/g, ' deg ')
      .replace(/→/g, '->')
      .replace(/[^\x20-\x7E\r\n]/g, '');
  }

  function escapePdfText(str) {
    return toAsciiSafe(str)
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function base64ToUint8Array(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    try {
      const bin = atob(parts[1]);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    } catch (_e) {
      return null;
    }
  }

  function parseJpegDimensions(bytes) {
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return null;
    }
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0xd9) {
        i += 2;
        continue;
      }
      const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xc3 && i + 8 < bytes.length) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width: width || 640, height: height || 480 };
      }
      if (segLen < 2) break;
      i += 2 + segLen;
    }
    return { width: 640, height: 480 };
  }

  // Pure-JS PDF 1.4 Document Builder (A4 Portrait: 595 x 842 pt)
  class PdfDocument {
    constructor(docTitle) {
      this.pageW = 595;
      this.pageH = 842;
      this.margin = 36;
      this.docTitle = docTitle || 'Ayodhya Police MT Report';
      this.pages = [];
      this.images = []; // { name, bytes, width, height }
      this.currentStream = '';
      this.y = this.pageH - this.margin;
      this.newPage(true);
    }

    newPage(isFirst = false) {
      if (this.currentStream) {
        this.pages.push(this.currentStream);
      }
      this.currentStream = '';
      this.y = this.pageH - this.margin;
      if (!isFirst) {
        // Slim continuation header
        this.fillRect(0, this.pageH - 28, this.pageW, 28, 0.043, 0.122, 0.227);
        this.text(this.margin, this.pageH - 18, `AYODHYA POLICE MT BRANCH | ${this.docTitle} (Cont.)`, 8.5, true, [1, 1, 1]);
        this.y = this.pageH - 46;
      }
    }

    ensureSpace(neededPt) {
      if (this.y - neededPt < 46) {
        this.newPage(false);
        return true;
      }
      return false;
    }

    fillRect(x, y, w, h, r, g, b) {
      this.currentStream += `q ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f Q\n`;
    }

    strokeRect(x, y, w, h, r = 0.8, g = 0.84, b = 0.89, lw = 0.7) {
      this.currentStream += `q ${lw} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S Q\n`;
    }

    line(x1, y1, x2, y2, r = 0.8, g = 0.84, b = 0.89, lw = 0.7) {
      this.currentStream += `q ${lw} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q\n`;
    }

    text(x, y, str, size = 9.5, bold = false, rgb = [0.06, 0.09, 0.16]) {
      const font = bold ? 'F2' : 'F1';
      const safe = escapePdfText(str);
      this.currentStream += `BT /${font} ${size} Tf ${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${safe}) Tj ET\n`;
    }

    wrapText(str, maxChars = 90) {
      const words = toAsciiSafe(str).split(/\s+/).filter(Boolean);
      const lines = [];
      let cur = '';
      words.forEach((w) => {
        if ((cur + ' ' + w).trim().length > maxChars) {
          if (cur) lines.push(cur);
          cur = w;
        } else {
          cur = (cur + ' ' + w).trim();
        }
      });
      if (cur) lines.push(cur);
      return lines.length ? lines : ['-'];
    }

    sectionHeader(title) {
      this.ensureSpace(28);
      this.y -= 6;
      this.fillRect(this.margin, this.y - 16, this.pageW - this.margin * 2, 18, 0.93, 0.95, 0.98);
      this.fillRect(this.margin, this.y - 16, 3.5, 18, 0.063, 0.165, 0.298);
      this.text(this.margin + 10, this.y - 10.5, title.toUpperCase(), 9, true, [0.043, 0.122, 0.227]);
      this.y -= 24;
    }

    keyValueGrid(pairs) {
      const colW = (this.pageW - this.margin * 2) / 2;
      for (let i = 0; i < pairs.length; i += 2) {
        const left = pairs[i];
        const right = pairs[i + 1];
        const leftLines = this.wrapText(String(left[1] || '-'), 44).slice(0, 2);
        const rightLines = right ? this.wrapText(String(right[1] || '-'), 44).slice(0, 2) : [];
        const maxLines = Math.max(leftLines.length, rightLines.length, 1);
        const blockH = 16 + maxLines * 11;
        this.ensureSpace(blockH + 4);
        const rowY = this.y;

        this.text(this.margin + 4, rowY, `${left[0]}:`, 7.8, true, [0.39, 0.45, 0.55]);
        leftLines.forEach((ln, idx) => {
          this.text(this.margin + 4, rowY - 11 - idx * 10.5, ln, 9, false, [0.06, 0.09, 0.16]);
        });

        if (right) {
          this.text(this.margin + colW + 4, rowY, `${right[0]}:`, 7.8, true, [0.39, 0.45, 0.55]);
          rightLines.forEach((ln, idx) => {
            this.text(this.margin + colW + 4, rowY - 11 - idx * 10.5, ln, 9, false, [0.06, 0.09, 0.16]);
          });
        }
        this.line(this.margin, rowY - blockH + 4, this.pageW - this.margin, rowY - blockH + 4, 0.91, 0.93, 0.96, 0.5);
        this.y -= blockH + 2;
      }
    }

    drawJpeg(dataUrl, x, y, boxW, boxH) {
      const bytes = base64ToUint8Array(dataUrl);
      if (!bytes) return false;
      const dims = parseJpegDimensions(bytes);
      if (!dims) return false;
      const imgName = `Im${this.images.length + 1}`;
      this.images.push({ name: imgName, bytes, width: dims.width, height: dims.height });

      // Aspect-fit inside boxW x boxH
      const ratio = Math.min(boxW / dims.width, boxH / dims.height);
      const drawW = dims.width * ratio;
      const drawH = dims.height * ratio;
      const dx = x + (boxW - drawW) / 2;
      const dy = y + (boxH - drawH) / 2;

      this.currentStream += `q ${drawW.toFixed(1)} 0 0 ${drawH.toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)} cm /${imgName} Do Q\n`;
      return true;
    }

    buildBlob() {
      if (this.currentStream) {
        this.pages.push(this.currentStream);
        this.currentStream = '';
      }

      // Add page numbers footer onto every page stream
      const totalPages = this.pages.length;
      const footerDate = getISTDateISO ? getISTDateISO(new Date()) : new Date().toISOString().slice(0, 10);
      this.pages = this.pages.map((stream, idx) => {
        const footer =
          `q 0.8 w 0.83 0.69 0.22 RG ${this.margin} 30 m ${this.pageW - this.margin} 30 l S Q\n` +
          `BT /F1 7.5 Tf 0.39 0.45 0.55 rg 1 0 0 1 ${this.margin} 19 Tm (Ayodhya Police Motor Transport Branch | mt.ayodhyapolice.in | Generated: ${footerDate}) Tj ET\n` +
          `BT /F2 7.5 Tf 0.04 0.12 0.23 rg 1 0 0 1 ${this.pageW - this.margin - 56} 19 Tm (Page ${idx + 1} of ${totalPages}) Tj ET\n`;
        return stream + footer;
      });

      const encoder = new TextEncoder();
      const chunks = [];
      let offset = 0;
      const offsets = [0]; // obj 0

      const pushBytes = (uint8) => {
        chunks.push(uint8);
        offset += uint8.length;
      };
      const pushStr = (str) => pushBytes(encoder.encode(str));

      pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

      // Object numbering:
      // 1 = Catalog, 2 = Pages, 3 = Font F1 (Helvetica), 4 = Font F2 (Helvetica-Bold)
      // 5..(5 + images.length - 1) = Image XObjects
      // Next pairs = Page + Content stream per page
      const firstImgObj = 5;
      const firstPageObj = firstImgObj + this.images.length;
      const pageObjIds = this.pages.map((_, idx) => firstPageObj + idx * 2);

      const xobjDictEntries = this.images.map((im, idx) => `/${im.name} ${firstImgObj + idx} 0 R`).join(' ');

      const writeObj = (id, bodyStr, binaryTail = null) => {
        offsets[id] = offset;
        pushStr(`${id} 0 obj\n${bodyStr}`);
        if (binaryTail) {
          pushBytes(binaryTail);
          pushStr('\nendstream\nendobj\n');
        } else {
          pushStr('\nendobj\n');
        }
      };

      writeObj(1, `<< /Type /Catalog /Pages 2 0 R >>`);
      writeObj(2, `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`);
      writeObj(3, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
      writeObj(4, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`);

      this.images.forEach((im, idx) => {
        const id = firstImgObj + idx;
        const dict = `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`;
        writeObj(id, dict, im.bytes);
      });

      this.pages.forEach((streamStr, idx) => {
        const pageId = firstPageObj + idx * 2;
        const contentId = pageId + 1;
        const streamBytes = encoder.encode(streamStr);

        writeObj(
          pageId,
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.pageW} ${this.pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${xobjDictEntries ? `/XObject << ${xobjDictEntries} >>` : ''} >> /Contents ${contentId} 0 R >>`
        );
        writeObj(contentId, `<< /Length ${streamBytes.length} >>\nstream\n`, streamBytes);
      });

      const xrefOffset = offset;
      const totalObjs = offsets.length;
      let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
      for (let id = 1; id < totalObjs; id++) {
        xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
      }
      xref += `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
      pushStr(xref);

      return new Blob(chunks, { type: 'application/pdf' });
    }
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function formatINR(num) {
    return 'Rs. ' + Number(num || 0).toLocaleString('en-IN');
  }

  function normalizeDataUrlToJpeg(dataUrl) {
    if (!dataUrl) return Promise.resolve(null);
    if (String(dataUrl).startsWith('data:image/jpeg')) return Promise.resolve(dataUrl);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 720;
          const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch (_e) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  async function resolvePhotoDataUrl(photo) {
    if (!photo || !photo.dataUrl) return null;
    if (photo.dataUrl.startsWith('data:')) {
      return normalizeDataUrlToJpeg(photo.dataUrl);
    }
    try {
      let targetUrl = photo.dataUrl;
      let res = await fetch(targetUrl);
      if (!res.ok && global.MTSupabase && global.MTSupabase.refreshSignedUrl) {
        targetUrl = await global.MTSupabase.refreshSignedUrl(targetUrl);
        if (targetUrl) res = await fetch(targetUrl);
      }
      if (!res.ok) return null;
      const blob = await res.blob();
      const rawUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      return normalizeDataUrlToJpeg(rawUrl);
    } catch (_e) {
      return null;
    }
  }

  let cachedLogoJpegDataUrl = null;

  /**
   * Load the Uttar Pradesh Police emblem and flatten onto a navy masthead-backed JPEG for PDF XObject embedding.
   */
  async function loadLogoJpegDataUrl(bgColor) {
    if (cachedLogoJpegDataUrl) return cachedLogoJpegDataUrl;
    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
      return null;
    }
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const loaded = await new Promise((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = 'assets/up-police-logo.png';
      });
      if (!loaded || !img.naturalWidth) return null;
      const size = 180;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bgColor || '#0B1F3A';
      ctx.fillRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 4, 4, size - 8, size - 8);
      ctx.restore();
      cachedLogoJpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
      return cachedLogoJpegDataUrl;
    } catch (_e) {
      return null;
    }
  }

  /**
   * Draw the standardized Ayodhya Police Navy & Gold PDF masthead with embedded official crest.
   */
  function drawPdfMasthead(pdf, title, subtitle, logoJpeg) {
    pdf.fillRect(0, pdf.pageH - 76, pdf.pageW, 76, 0.043, 0.122, 0.227);
    pdf.fillRect(0, pdf.pageH - 80, pdf.pageW, 4, 0.831, 0.686, 0.216);
    const hasLogo = logoJpeg ? pdf.drawJpeg(logoJpeg, pdf.margin, pdf.pageH - 65, 54, 54) : false;
    const textX = hasLogo ? pdf.margin + 64 : pdf.margin;
    pdf.text(textX, pdf.pageH - 25, 'UTTAR PRADESH POLICE • MOTOR TRANSPORT (MT) BRANCH, AYODHYA', 8.5, true, [0.95, 0.83, 0.48]);
    pdf.text(textX, pdf.pageH - 45, title, 14, true, [1, 1, 1]);
    pdf.text(textX, pdf.pageH - 62, subtitle, 8.8, false, [0.85, 0.9, 0.96]);
    pdf.y = pdf.pageH - 96;
  }

  // ==================== 1. SINGLE VEHICLE OFFICIAL PDF REPORT ====================
  async function downloadVehiclePdfReport(v) {
    if (!v) return;
    const pdf = new PdfDocument(`Vehicle Report - ${v.regNo}`);
    const evalDocs = evaluateVehicleDocs(v);
    const mil = evaluateMileage(v);
    const logoJpeg = await loadLogoJpegDataUrl('#0B1F3A');

    // Official Navy & Gold Masthead with UP Police Emblem
    drawPdfMasthead(
      pdf,
      'OFFICIAL VEHICLE HISTORY & MAINTENANCE REPORT',
      `Reg. No: ${v.regNo} | Call Sign: ${v.callSign} | Portal: mt.ayodhyapolice.in`,
      logoJpeg
    );

    // 1. Vehicle Profile, Allocation & Driver Info
    pdf.sectionHeader('1. Vehicle Digital Profile, Allocation & Assigned Driver');
    pdf.keyValueGrid([
      ['Registration Number', v.regNo],
      ['Call Sign / Fleet ID', `${v.callSign} (${v.id})`],
      ['Vehicle Model & Mfg Year', `${v.fullName} (${v.year})`],
      ['Department & Category', `${v.department} | ${v.vehicleType}`],
      ['Current Allocation', v.unit],
      ['Operational Status', v.status],
      ['Odometer Reading (Total KM)', `${Number(v.odometer || 0).toLocaleString('en-IN')} km`],
      ['Fuel, Engine & Seating', `${v.fuelType} | ${v.engineCC || '1999 cc'} | ${v.seating || '5'} Seats`],
      ['Assigned Driver Name', v.driverName],
      ['Driver Badge / PNO & Mobile', `PNO ${v.driverPNO} | ${v.driverMobile || 'N/A'}`],
      ['Chassis / VIN', v.chassisNo],
      ['Last Updated', v.lastUpdated || getISTDateISO(new Date())]
    ]);

    // 2. Comparative Mileage Analysis
    pdf.sectionHeader('2. Comparative Mileage & Fuel Performance Analysis');
    if (mil.isPoorPerforming) {
      pdf.ensureSpace(40);
      pdf.fillRect(pdf.margin, pdf.y - 30, pdf.pageW - pdf.margin * 2, 32, 0.996, 0.949, 0.949);
      pdf.strokeRect(pdf.margin, pdf.y - 30, pdf.pageW - pdf.margin * 2, 32, 0.86, 0.15, 0.15, 1.1);
      pdf.text(pdf.margin + 8, pdf.y - 12, 'ALERT: POOR PERFORMING / HIGH FUEL CONSUMPTION', 9.2, true, [0.72, 0.11, 0.11]);
      pdf.text(
        pdf.margin + 8,
        pdf.y - 24,
        `Current mileage (${mil.current} km/L) variance: ${mil.varianceLabelEn || mil.varianceLabel} vs original (${mil.original} km/L) [Threshold: ${mil.thresholdPct}%].`,
        8.2,
        false,
        [0.45, 0.1, 0.1]
      );
      pdf.y -= 40;
    }
    pdf.keyValueGrid([
      ['Original Mileage (When New)', `${mil.original} km/L`],
      ['Current Tested Mileage', `${mil.current} km/L`],
      ['Mileage Variance', `${mil.varianceLabelEn || mil.varianceLabel} (Alert Threshold: ${mil.thresholdPct}%)`],
      ['Performance Verdict', mil.isPoorPerforming ? 'FLAGGED - Poor Performing / High Fuel' : 'Normal Fuel Efficiency']
    ]);

    // 3. Statutory Compliance
    pdf.sectionHeader('3. Statutory Compliance & Servicing Dates');
    pdf.keyValueGrid(
      evalDocs.items.map((d) => [
        d.label,
        d.daysLeft === null ? `${d.date}` : `${d.date} (${d.daysLeft < 0 ? `EXPIRED ${Math.abs(d.daysLeft)}d ago` : `${d.daysLeft} days left`})`
      ])
    );

    // 4. Condition Inspection Photos (Engine, Interior, Exterior)
    pdf.ensureSpace(168);
    pdf.sectionHeader('4. Condition Inspection Photos (Engine | Interior | Exterior)');
    const photos = v.photos || {};
    const slotW = (pdf.pageW - pdf.margin * 2 - 20) / 3;
    const slotH = 92;
    const cats = [
      { key: 'engine', label: 'ENGINE CONDITION' },
      { key: 'interior', label: 'INTERIOR CONDITION' },
      { key: 'exterior', label: 'EXTERIOR CONDITION' }
    ];
    const resolvedPhotos = {
      engine: await resolvePhotoDataUrl(photos.engine),
      interior: await resolvePhotoDataUrl(photos.interior),
      exterior: await resolvePhotoDataUrl(photos.exterior)
    };
    cats.forEach((cat, idx) => {
      const x = pdf.margin + idx * (slotW + 10);
      const boxTop = pdf.y;
      pdf.fillRect(x, boxTop - 16, slotW, 16, 0.063, 0.165, 0.298);
      pdf.text(x + 6, boxTop - 11, cat.label, 7.6, true, [1, 1, 1]);
      pdf.strokeRect(x, boxTop - 16 - slotH, slotW, slotH, 0.78, 0.82, 0.88, 0.8);

      const photo = photos[cat.key];
      const dataUrl = resolvedPhotos[cat.key];
      const drawn = dataUrl ? pdf.drawJpeg(dataUrl, x + 2, boxTop - 16 - slotH + 2, slotW - 4, slotH - 4) : false;
      if (!drawn) {
        const msg = photo && photo.dataUrl ? 'Photo unavailable (offline/CORS)' : 'No photo uploaded';
        pdf.text(x + 14, boxTop - 62, msg, 7.6, false, [0.45, 0.5, 0.58]);
      } else if (photo.uploadedAt) {
        pdf.text(x + 4, boxTop - 16 - slotH - 10, `Captured: ${photo.uploadedAt}`, 7, false, [0.39, 0.45, 0.55]);
      }
    });
    pdf.y -= slotH + 30;

    // 5. Fuel & Logbook Reconciliation Summary
    pdf.sectionHeader('5. Fuel & Logbook Reconciliation');
    const fuelLogs = (v.fuelLogs || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (Number(b.odometer) || 0) - (Number(a.odometer) || 0));
    const totalFuelL = fuelLogs.reduce((s, f) => s + (Number(f.liters) || 0), 0);
    const fuelDiscCount = fuelLogs.filter((f) => f.reconciliationStatus === 'Discrepancy').length;
    pdf.keyValueGrid([
      ['Fuel Entries Logged', String(fuelLogs.length)],
      ['Cumulative Fuel Issued', `${totalFuelL.toFixed(1)} Liters`],
      ['Flagged Discrepancies', fuelDiscCount > 0 ? `${fuelDiscCount} Flagged (Check Slip/Odo)` : '0 Discrepancies'],
      ['Latest Log Efficiency', fuelLogs[0] ? `${fuelLogs[0].efficiency} km/L (${fuelLogs[0].date})` : 'No entries']
    ]);
    fuelLogs.slice(0, 15).forEach((f) => {
      const isDisc = f.reconciliationStatus === 'Discrepancy';
      const rawLine = `${f.date} | Slip ${f.slipNo} | ${f.liters} L | ${f.prevOdometer}->${f.odometer} km (${f.distance} km @ ${f.efficiency} km/L) | ${f.reconciliationStatus}`;
      const lines = pdf.wrapText(rawLine, 92);
      pdf.ensureSpace(lines.length * 10 + 10);
      lines.forEach((ln) => {
        pdf.text(pdf.margin + 4, pdf.y, ln, 7.6, isDisc, isDisc ? [0.75, 0.11, 0.11] : [0.15, 0.2, 0.28]);
        pdf.y -= 9.5;
      });
      pdf.line(pdf.margin, pdf.y + 3, pdf.pageW - pdf.margin, pdf.y + 3, 0.93, 0.94, 0.96, 0.4);
      pdf.y -= 5;
    });
    if (fuelLogs.length > 15) {
      pdf.ensureSpace(16);
      pdf.text(pdf.margin + 4, pdf.y, `Note: Showing latest 15 of ${fuelLogs.length} fuel entries (export CSV for complete ledger).`, 7.4, false, [0.39, 0.45, 0.55]);
      pdf.y -= 14;
    }

    // 6. 5-Year Maintenance & Repair Expense Summary
    pdf.sectionHeader('6. 5-Year Maintenance & Repair Expense History');
    const history = (v.maintenanceHistory || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const fiveYrCutoff = addDaysISO(new Date(), -365 * 5);
    const byYear = {};
    let total5Yr = 0;
    let totalAllExp = 0;
    history.forEach((j) => {
      const yr = (j.date || '').slice(0, 4) || String(new Date().getFullYear());
      const c = Number(j.cost) || 0;
      totalAllExp += c;
      if (!j.date || j.date >= fiveYrCutoff) total5Yr += c;
      byYear[yr] = (byYear[yr] || 0) + c;
    });
    const yearKeys = Object.keys(byYear).sort((a, b) => b.localeCompare(a));
    const yearSummaryPairs = [
      ['5-Year Maint. Spend', formatINR(total5Yr)],
      ['All-Time Spend / Job Cards', `${formatINR(totalAllExp)} (${history.length} Cards)`]
    ];
    yearKeys.forEach((yr) => {
      yearSummaryPairs.push([`Year ${yr} Expense`, formatINR(byYear[yr])]);
    });
    pdf.keyValueGrid(yearSummaryPairs);

    history.forEach((j) => {
      const workLines = pdf.wrapText(`Work: ${j.work || '-'}`, 88);
      const wsLines = pdf.wrapText(`Workshop: ${j.workshop || '-'}${j.jobCardFile || j.billFile ? ` [Files: ${j.jobCardFile ? 'JobCard ' : ''}${j.billFile ? 'Bill' : ''}]` : ''}`, 88);
      const itemH = 14 + workLines.length * 10 + wsLines.length * 9.5 + 8;
      pdf.ensureSpace(itemH);
      pdf.text(pdf.margin + 4, pdf.y, `${j.id} | ${j.date} | ${j.state} | ${formatINR(j.cost)}`, 8.5, true, [0.06, 0.12, 0.23]);
      let cy = pdf.y - 11;
      workLines.forEach((ln) => {
        pdf.text(pdf.margin + 4, cy, ln, 8.1, false, [0.15, 0.2, 0.28]);
        cy -= 10;
      });
      wsLines.forEach((ln) => {
        pdf.text(pdf.margin + 4, cy, ln, 7.6, false, [0.39, 0.45, 0.55]);
        cy -= 9.5;
      });
      pdf.line(pdf.margin, cy + 2, pdf.pageW - pdf.margin, cy + 2, 0.92, 0.94, 0.96, 0.5);
      pdf.y = cy - 6;
    });

    // Official Sign-Off Block
    pdf.ensureSpace(58);
    pdf.y -= 10;
    pdf.strokeRect(pdf.margin, pdf.y - 44, pdf.pageW - pdf.margin * 2, 44, 0.78, 0.82, 0.88, 0.8);
    pdf.text(pdf.margin + 10, pdf.y - 16, 'Verified By (Data Entry / MT Clerk)', 8, true, [0.3, 0.36, 0.45]);
    pdf.text(pdf.margin + 210, pdf.y - 16, 'Countersigned (MTO / RI Police Lines)', 8, true, [0.3, 0.36, 0.45]);
    pdf.text(pdf.margin + 405, pdf.y - 16, 'Approved (SSP Ayodhya)', 8, true, [0.3, 0.36, 0.45]);
    pdf.text(pdf.margin + 10, pdf.y - 34, 'Signature & Date: _______________', 7.5, false, [0.45, 0.5, 0.58]);
    pdf.text(pdf.margin + 210, pdf.y - 34, 'Seal & Signature: _______________', 7.5, false, [0.45, 0.5, 0.58]);
    pdf.text(pdf.margin + 405, pdf.y - 34, 'Seal & Date: _____________', 7.5, false, [0.45, 0.5, 0.58]);

    const blob = pdf.buildBlob();
    triggerDownload(blob, `${v.regNo}_Vehicle_History_Report.pdf`);
  }

  // ==================== 2. FLEET-WIDE OFFICIAL PDF REPORT ====================
  async function downloadFleetPdfReport(vehicles, kpis, matrix) {
    const pdf = new PdfDocument('District Fleet Audit Report');
    const today = getISTDateISO(new Date());
    const fiveYrCutoff = addDaysISO(new Date(), -365 * 5);
    const logoJpeg = await loadLogoJpegDataUrl('#0B1F3A');

    let total5YrExpense = 0;
    let poorCount = 0;
    let scopedAlerts = 0;
    let scopedActive = 0;
    let scopedMaint = 0;
    let scopedReserve = 0;
    let scopedExpired = 0;
    let scopedExpiring30 = 0;
    vehicles.forEach((v) => {
      if (v.status === 'Active') scopedActive += 1;
      else if (v.status === 'Under Maintenance') scopedMaint += 1;
      else scopedReserve += 1;
      (v.maintenanceHistory || []).forEach((j) => {
        if (!j.date || j.date >= fiveYrCutoff) total5YrExpense += Number(j.cost) || 0;
      });
      if (evaluateMileage(v).isPoorPerforming) poorCount += 1;
      const docState = evaluateVehicleDocs(v);
      if (docState.hasAlert) scopedAlerts += 1;
      if (docState.expiredCount > 0) scopedExpired += 1;
      else if (docState.expiringSoonCount > 0) scopedExpiring30 += 1;
    });

    drawPdfMasthead(
      pdf,
      'FLEET INVENTORY, MAINTENANCE & AUDIT REPORT',
      `Report Date: ${today} (IST) | Scope: ${vehicles.length} Vehicles | Portal: mt.ayodhyapolice.in`,
      logoJpeg
    );

    pdf.sectionHeader('1. Executive Fleet Summary');
    pdf.keyValueGrid([
      ['Reported Vehicles', `${vehicles.length} (Master Fleet: ${kpis.total})`],
      ['Scoped Operational Split', `${scopedActive} Active | ${scopedMaint} Maint. | ${scopedReserve} Reserve`],
      ['Expiring Compliance Alerts', `${scopedAlerts} in Scope (${scopedExpired} Expired | ${scopedExpiring30} <=30d)`],
      ['Poor Performing / High Fuel', `${poorCount} Vehicles flagged in scope`],
      ['Cumulative 5-Yr Maint. Spend', formatINR(total5YrExpense)],
      ['Audit Standard', 'UP Police MT Branch Digital Register']
    ]);

    pdf.sectionHeader('2. Department x Vehicle Class Allocation Matrix');
    DEPARTMENTS.forEach((dept) => {
      const row = matrix[dept] || { total: 0, types: {} };
      const summary = VEHICLE_TYPES.map((t) => `${t.split(' ')[0]}: ${row.types[t] || 0}`).join(' | ');
      pdf.ensureSpace(20);
      pdf.text(pdf.margin + 4, pdf.y, `${dept} (Total: ${row.total})`, 8.8, true, [0.06, 0.12, 0.23]);
      pdf.text(pdf.margin + 175, pdf.y, summary, 8.3, false, [0.25, 0.3, 0.38]);
      pdf.line(pdf.margin, pdf.y - 6, pdf.pageW - pdf.margin, pdf.y - 6, 0.92, 0.94, 0.96, 0.5);
      pdf.y -= 17;
    });

    pdf.ensureSpace(72);
    pdf.sectionHeader(`3. Fleet Roster & Expense Audit (${vehicles.length} Vehicles)`);
    const drawFleetTableHeader = () => {
      pdf.fillRect(pdf.margin, pdf.y - 14, pdf.pageW - pdf.margin * 2, 16, 0.063, 0.165, 0.298);
      pdf.text(pdf.margin + 4, pdf.y - 9.5, 'REG NO / STATUS', 7.2, true, [1, 1, 1]);
      pdf.text(pdf.margin + 102, pdf.y - 9.5, 'DEPT / MODEL', 7.2, true, [1, 1, 1]);
      pdf.text(pdf.margin + 235, pdf.y - 9.5, 'ALLOCATION & DRIVER', 7.2, true, [1, 1, 1]);
      pdf.text(pdf.margin + 382, pdf.y - 9.5, 'ODO / KMPL', 7.2, true, [1, 1, 1]);
      pdf.text(pdf.margin + 462, pdf.y - 9.5, '5-YR EXPENSE', 7.2, true, [1, 1, 1]);
      pdf.y -= 22;
    };

    drawFleetTableHeader();

    vehicles.forEach((v) => {
      const turnedPage = pdf.ensureSpace(26);
      if (turnedPage) {
        drawFleetTableHeader();
      }
      const mil = evaluateMileage(v);
      const docState = evaluateVehicleDocs(v);
      const exp5Yr = (v.maintenanceHistory || []).reduce((s, j) => (!j.date || j.date >= fiveYrCutoff ? s + (Number(j.cost) || 0) : s), 0);
      const stShort = v.status === 'Under Maintenance' ? 'Maint' : v.status;
      const docTag = docState.expiredCount > 0 ? 'EXP' : docState.expiringSoonCount > 0 ? 'DUE' : 'OK';
      pdf.text(pdf.margin + 4, pdf.y, `${v.regNo} (${stShort}|${docTag})`, 7.4, true, mil.isPoorPerforming || docState.expiredCount > 0 ? [0.75, 0.11, 0.11] : [0.06, 0.09, 0.16]);
      pdf.text(pdf.margin + 102, pdf.y, `${v.department} | ${v.model}`.slice(0, 27), 7.3, false, [0.15, 0.2, 0.28]);
      pdf.text(pdf.margin + 235, pdf.y, `${v.unit} (${v.driverName})`.slice(0, 28), 7.2, false, [0.25, 0.3, 0.38]);
      pdf.text(pdf.margin + 382, pdf.y, `${Number(v.odometer || 0).toLocaleString('en-IN')} | ${mil.current}`, 7.3, mil.isPoorPerforming, mil.isPoorPerforming ? [0.75, 0.11, 0.11] : [0.15, 0.2, 0.28]);
      pdf.text(pdf.margin + 462, pdf.y, formatINR(exp5Yr), 7.4, true, [0.06, 0.12, 0.23]);
      pdf.line(pdf.margin, pdf.y - 6, pdf.pageW - pdf.margin, pdf.y - 6, 0.93, 0.94, 0.96, 0.4);
      pdf.y -= 15;
    });

    pdf.ensureSpace(58);
    pdf.y -= 10;
    pdf.strokeRect(pdf.margin, pdf.y - 44, pdf.pageW - pdf.margin * 2, 44, 0.78, 0.82, 0.88, 0.8);
    pdf.text(pdf.margin + 10, pdf.y - 16, 'Prepared By (MT Clerk)', 8, true, [0.3, 0.36, 0.45]);
    pdf.text(pdf.margin + 210, pdf.y - 16, 'Verified By (MTO / RI Police Lines)', 8, true, [0.3, 0.36, 0.45]);
    pdf.text(pdf.margin + 405, pdf.y - 16, 'Approved (SSP Ayodhya)', 8, true, [0.3, 0.36, 0.45]);
    pdf.text(pdf.margin + 10, pdf.y - 34, 'Signature & Date: _______________', 7.5, false, [0.45, 0.5, 0.58]);
    pdf.text(pdf.margin + 210, pdf.y - 34, 'Seal & Signature: _______________', 7.5, false, [0.45, 0.5, 0.58]);
    pdf.text(pdf.margin + 405, pdf.y - 34, 'Seal & Date: _____________', 7.5, false, [0.45, 0.5, 0.58]);

    const blob = pdf.buildBlob();
    triggerDownload(blob, `Ayodhya_Police_MT_Fleet_Report_${today}.pdf`);
  }

  // ==================== 3. STRUCTURED RTC / EXCEL (CSV) EXPORTS ====================
  function escapeCSV(val) {
    let str = String(val == null ? '' : val);
    if (/^\s*[=+\-@\t\r]/.test(str) && !/^\s*-\d+(\.\d+)?%?$/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  }

  function downloadVehicleRtcCsv(v) {
    if (!v) return;
    const evalDocs = evaluateVehicleDocs(v);
    const mil = evaluateMileage(v);
    const history = (v.maintenanceHistory || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const totalExp = history.reduce((s, j) => s + (Number(j.cost) || 0), 0);

    const rows = [
      ['AYODHYA POLICE MOTOR TRANSPORT (MT) BRANCH - RTC AUDIT VEHICLE RECORD', 'mt.ayodhyapolice.in'],
      ['Generated Date', getISTDateISO(new Date())],
      [],
      ['SECTION 1: VEHICLE MASTER & ALLOCATION', 'VALUE'],
      ['Registration Number', v.regNo],
      ['Call Sign / Fleet ID', `${v.callSign} (${v.id})`],
      ['Make & Model', v.fullName],
      ['Manufacturing Year', v.year],
      ['Department', v.department],
      ['Vehicle Category', v.vehicleType],
      ['Current Allocation (PS/Chowki/Officer)', v.unit],
      ['Assigned Driver Name', v.driverName],
      ['Driver Badge / PNO', v.driverPNO],
      ['Driver Mobile Number', v.driverMobile || ''],
      ['Odometer Reading (Total KM)', v.odometer],
      ['Operational Status', v.status],
      ['Condition Photos Uploaded', `${['engine', 'interior', 'exterior'].filter((k) => v.photos && v.photos[k]).length}/3 (Engine/Interior/Exterior)`],
      [],
      ['SECTION 2: MILEAGE & COMPLIANCE', 'VALUE'],
      ['Original Mileage (New)', `${mil.original} ${mil.unitLabel}`],
      ['Current Mileage', `${mil.current} ${mil.unitLabel}`],
      ['Mileage Drop %', `${mil.dropPct}% (Threshold: ${mil.thresholdPct}%)`],
      ['Performance Flag', mil.isPoorPerforming ? 'Poor Performing / High Fuel Consumption' : 'Normal'],
      ...evalDocs.items.map((d) => [d.label, d.daysLeft === null ? `${d.date}` : `${d.date} (${d.daysLeft < 0 ? `Expired ${Math.abs(d.daysLeft)}d ago` : `${d.daysLeft}d left`})`]),
      [],
      ['SECTION 3: 5-YEAR MAINTENANCE & REPAIR EXPENSE LEDGER', `TOTAL: INR ${totalExp}`],
      ['Job Card ID', 'Date', 'Workshop', 'Work Description', 'Cost (INR)', 'Status', 'Digital Job Card', 'Digital Bill'],
      ...history.map((j) => [
        j.id,
        j.date,
        j.workshop,
        j.work,
        j.cost,
        j.state,
        j.jobCardFile ? j.jobCardFile.name : 'None',
        j.billFile ? j.billFile.name : 'None'
      ]),
      [],
      ['SECTION 4: FUEL & LOGBOOK RECONCILIATION'],
      ['Log ID', 'Date', 'Slip No', 'Fuel Issued (L)', 'Prev Odo', 'New Odo', 'Distance (km)', 'Eff (km/L)', 'Status', 'Notes'],
      ...(v.fuelLogs || []).map((f) => [
        f.id,
        f.date,
        f.slipNo,
        f.liters,
        f.prevOdometer,
        f.odometer,
        f.distance,
        f.efficiency,
        f.reconciliationStatus,
        f.notes || ''
      ])
    ];

    const csvString = '\uFEFF' + rows.map((r) => r.map(escapeCSV).join(',')).join('\r\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `${v.regNo}_RTC_Audit_Record.csv`);
  }

  function downloadFleetRtcCsv(vehicles) {
    const headers = [
      'Fleet ID',
      'Reg No',
      'Call Sign',
      'Department',
      'Category',
      'Make & Model',
      'Mfg Year',
      'Fuel Type',
      'Current Allocation (PS/Chowki/Officer)',
      'Driver Name',
      'Driver Badge/PNO',
      'Driver Mobile',
      'Operational Status',
      'Odometer (Total KM)',
      'Original Mileage',
      'Current Mileage',
      'Mileage Drop %',
      'Fuel Performance Flag',
      '5-Yr Total Maint Cost (INR)',
      'Condition Photos (E/I/X)',
      'Servicing Due',
      'PUC Expiry',
      'Fitness Expiry',
      'RC Expiry',
      'Compliance Alert Status'
    ];

    const fiveYrCutoff = addDaysISO(new Date(), -365 * 5);
    const lines = [headers.map(escapeCSV).join(',')];
    vehicles.forEach((v) => {
      const docState = evaluateVehicleDocs(v);
      const mil = evaluateMileage(v);
      const totalExp = (v.maintenanceHistory || []).reduce((s, j) => (!j.date || j.date >= fiveYrCutoff ? s + (Number(j.cost) || 0) : s), 0);
      lines.push(
        [
          v.id,
          v.regNo,
          v.callSign,
          v.department,
          v.vehicleType,
          v.fullName,
          v.year,
          v.fuelType,
          v.unit,
          v.driverName,
          v.driverPNO,
          v.driverMobile || '',
          v.status,
          v.odometer,
          `${mil.original} ${mil.unitLabel}`,
          `${mil.current} ${mil.unitLabel}`,
          `${mil.dropPct}%`,
          mil.isPoorPerforming ? 'Poor Performing / High Fuel' : 'Normal',
          totalExp,
          `${['engine', 'interior', 'exterior'].filter((k) => v.photos && v.photos[k]).length}/3`,
          (v.documents && v.documents.serviceExpiry) || '',
          (v.documents && v.documents.pucExpiry) || '',
          (v.documents && v.documents.fitnessExpiry) || '',
          (v.documents && v.documents.rcExpiry) || '',
          docState.overallHealth.toUpperCase()
        ]
          .map(escapeCSV)
          .join(',')
      );
    });

    const csvString = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `Ayodhya_Police_MT_RTC_Register_${getISTDateISO(new Date())}.csv`);
  }

  function downloadComplianceAlertsCsv(items) {
    const headers = ['Reg No', 'Call Sign', 'Department', 'Unit', 'Driver Name', 'Driver Mobile', 'Alert Category', 'Expiry Date', 'Days Remaining', 'Urgency Tier'];
    const lines = [headers.map(escapeCSV).join(',')];
    (items || []).forEach((it) => {
      const v = it.vehicle || it;
      lines.push(
        [
          v.regNo || it.regNo || '',
          v.callSign || it.callSign || '',
          v.department || it.department || '',
          v.unit || it.unit || '',
          v.driverName || it.driverName || '',
          v.driverMobile || it.driverMobile || '',
          it.docLabel || it.label || it.docKey || '',
          it.date || '',
          it.daysLeft,
          String(it.tier || '').toUpperCase()
        ]
          .map(escapeCSV)
          .join(',')
      );
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `Ayodhya_Police_Compliance_Alerts_${getISTDateISO(new Date())}.csv`);
  }

  function downloadFuelLedgerCsv(entries) {
    const headers = ['Date', 'Reg No', 'Department', 'Unit', 'Slip No', 'Fuel Issued (L)', 'Prev Odometer (km)', 'New Odometer (km)', 'Distance (km)', 'Efficiency (km/L)', 'Expected (L)', 'Variance %', 'Status', 'Remarks'];
    const lines = [headers.map(escapeCSV).join(',')];
    (entries || []).forEach(({ vehicle: v, log: f }) => {
      lines.push(
        [f.date, v.regNo, v.department, v.unit, f.slipNo, f.liters, f.prevOdometer, f.odometer, f.distance, f.efficiency, f.expectedLiters, `${f.variancePct}%`, f.reconciliationStatus, f.reason || f.notes || '']
          .map(escapeCSV)
          .join(',')
      );
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `Ayodhya_Police_Fuel_Logbook_${getISTDateISO(new Date())}.csv`);
  }

  function downloadAuditLogCsv(logs) {
    const headers = ['Audit ID', 'Timestamp (IST)', 'Actor', 'Action', 'Details'];
    const lines = [headers.map(escapeCSV).join(',')];
    (logs || []).forEach((a) => {
      lines.push([a.id, a.timestamp, a.actor, a.action, a.details].map(escapeCSV).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `Ayodhya_Police_MT_Audit_Logs_${getISTDateISO(new Date())}.csv`);
  }

  function escPrint(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async function runPrintSheet(html) {
    let sheet = document.getElementById('print-sheet');
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.id = 'print-sheet';
      document.body.appendChild(sheet);
    }
    sheet.innerHTML = html;

    const imgs = Array.from(sheet.querySelectorAll('img'));
    if (imgs.length > 0) {
      await Promise.race([
        Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((resolve) => {
                  img.addEventListener('load', resolve, { once: true });
                  img.addEventListener('error', resolve, { once: true });
                })
          )
        ),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
    }

    const cleanup = () => {
      sheet.innerHTML = '';
      global.removeEventListener('afterprint', cleanup);
    };
    global.addEventListener('afterprint', cleanup);
    global.print();
  }

  function printDutySlip(v) {
    if (!v) return;
    const today = getISTDateISO(new Date());
    const evalDocs = evaluateVehicleDocs(v);
    runPrintSheet(`
      <div class="print-doc-wrap">
        <div class="print-doc-header">
          <img src="assets/up-police-logo.png" alt="${escPrint(L('UP Police', 'उत्तर प्रदेश पुलिस'))}" class="print-logo" />
          <div>
            <div class="print-eyebrow">${escPrint(L('UTTAR PRADESH POLICE • MOTOR TRANSPORT (MT) BRANCH, AYODHYA', 'उत्तर प्रदेश पुलिस • मोटर परिवहन (MT) शाखा, अयोध्या'))}</div>
            <h1>${escPrint(L('OFFICIAL MT DUTY SLIP & VEHICLE GATE PASS', 'आधिकारिक MT ड्यूटी स्लिप एवं वाहन गेट पास'))}</h1>
            <div class="print-sub">${escPrint(L('Issued Date (IST):', 'जारी तिथि (IST):'))} ${escPrint(today)} | ${escPrint(L('Portal:', 'पोर्टल:'))} mt.ayodhyapolice.in</div>
          </div>
        </div>
        <table class="print-grid-table">
          <tr><th>${escPrint(L('Registration No.', 'रजिस्ट्रेशन नंबर'))}</th><td><strong>${escPrint(v.regNo)}</strong></td><th>${escPrint(L('Call Sign / Fleet ID', 'कॉल साइन / फ्लीट आईडी'))}</th><td>${escPrint(v.callSign)} (${escPrint(v.id)})</td></tr>
          <tr><th>${escPrint(L('Vehicle Make & Model', 'वाहन कंपनी एवं मॉडल'))}</th><td>${escPrint(v.fullName)} (${escPrint(v.year)})</td><th>${escPrint(L('Department / Class', 'विभाग / श्रेणी'))}</th><td>${escPrint(tDept(v.department))} • ${escPrint(tType(v.vehicleType))}</td></tr>
          <tr><th>${escPrint(L('Allocation (Thana / Unit)', 'तैनाती (थाना / इकाई)'))}</th><td><strong>${escPrint(v.unit)}</strong></td><th>${escPrint(L('Operational Status', 'परिचालन स्थिति'))}</th><td>${escPrint(tStatus(v.status))}</td></tr>
          <tr><th>${escPrint(L('Assigned Driver & PNO', 'तैनात चालक एवं PNO'))}</th><td>${escPrint(v.driverName)} (${escPrint(L('PNO:', 'PNO:'))} ${escPrint(v.driverPNO)})</td><th>${escPrint(L('Driver Mobile', 'चालक मोबाइल'))}</th><td>${escPrint(v.driverMobile || L('N/A', 'उपलब्ध नहीं'))}</td></tr>
          <tr><th>${escPrint(L('Out Odometer Reading', 'प्रस्थान ओडोमीटर (कुल किमी)'))}</th><td><strong>${Number(v.odometer || 0).toLocaleString('en-IN')} ${escPrint(L('km', 'किमी'))}</strong></td><th>${escPrint(L('Fuel / Seating', 'ईंधन / सिटिंग'))}</th><td>${escPrint(tFuel(v.fuelType))} • ${escPrint(v.seating || '5')} ${escPrint(L('Seats', 'सीट'))}</td></tr>
          <tr><th>${escPrint(L('Duty Destination / Purpose', 'ड्यूटी गंतव्य / उद्देश्य'))}</th><td colspan="3" style="height:36px;"></td></tr>
          <tr><th>${escPrint(L('In Odometer & Time', 'वापसी ओडोमीटर एवं समय'))}</th><td>_________________ ${escPrint(L('km', 'किमी'))} | _____ ${escPrint(L('hrs', 'बजे'))}</td><th>${escPrint(L('Fuel Issued (Slip No.)', 'जारी ईंधन (पर्ची संख्या)'))}</th><td>_________ ${escPrint(L('L', 'ली.'))} | # _________</td></tr>
        </table>
        <div class="print-compliance-row">
          <strong>${escPrint(L('Document Validity:', 'दस्तावेज़ वैधता:'))}</strong>
          ${evalDocs.items.map((d) => `<span>${escPrint(tDocLabel(d.shortLabel))}: ${escPrint(d.date)}${d.daysLeft === null ? '' : ` (${d.daysLeft < 0 ? L('EXPIRED', 'समाप्त') : `${d.daysLeft}${L('d', ' दिन')}`})`}</span>`).join(' &nbsp;|&nbsp; ')}
        </div>
        <div class="print-sign-row">
          <div>${escPrint(L('Driver Signature', 'चालक के हस्ताक्षर'))}</div>
          <div>${escPrint(L('MT Munshi / Clerk', 'MT मुंशी / लिपिक'))}</div>
          <div>${escPrint(L('MTO / RI Police Lines', 'MTO / RI पुलिस लाइन्स'))}</div>
        </div>
      </div>
    `);
  }

  function printJobCard(v, job) {
    if (!v || !job) return;
    runPrintSheet(`
      <div class="print-doc-wrap">
        <div class="print-doc-header">
          <img src="assets/up-police-logo.png" alt="${escPrint(L('UP Police', 'उत्तर प्रदेश पुलिस'))}" class="print-logo" />
          <div>
            <div class="print-eyebrow">${escPrint(L('UTTAR PRADESH POLICE • MT WORKSHOP, AYODHYA', 'उत्तर प्रदेश पुलिस • MT वर्कशॉप, अयोध्या'))}</div>
            <h1>${escPrint(L('WORKSHOP MAINTENANCE JOB CARD', 'वर्कशॉप मरम्मत जॉब कार्ड'))} (${escPrint(job.id)})</h1>
            <div class="print-sub">${escPrint(L('Date:', 'तिथि:'))} ${escPrint(job.date)} | ${escPrint(L('Status:', 'स्थिति:'))} ${escPrint(tJobState(job.state))} | mt.ayodhyapolice.in</div>
          </div>
        </div>
        <table class="print-grid-table">
          <tr><th>${escPrint(L('Registration No.', 'रजिस्ट्रेशन नंबर'))}</th><td><strong>${escPrint(v.regNo)}</strong></td><th>${escPrint(L('Vehicle Model', 'वाहन मॉडल'))}</th><td>${escPrint(v.fullName)} (${escPrint(tDept(v.department))})</td></tr>
          <tr><th>${escPrint(L('Unit / Station', 'इकाई / थाना'))}</th><td>${escPrint(v.unit)}</td><th>${escPrint(L('Driver & PNO', 'चालक एवं PNO'))}</th><td>${escPrint(v.driverName)} (${escPrint(v.driverPNO)})</td></tr>
          <tr><th>${escPrint(L('Workshop Name', 'वर्कशॉप का नाम'))}</th><td>${escPrint(job.workshop)}</td><th>${escPrint(L('Estimated / Final Cost', 'अनुमानित / अंतिम लागत'))}</th><td><strong>&#8377;${Number(job.cost || 0).toLocaleString('en-IN')}</strong></td></tr>
          <tr><th>${escPrint(L('Odometer at Service', 'सर्विस पर ओडोमीटर'))}</th><td>${Number(v.odometer || 0).toLocaleString('en-IN')} ${escPrint(L('km', 'किमी'))}</td><th>${escPrint(L('Job Card State', 'जॉब कार्ड स्थिति'))}</th><td>${escPrint(tJobState(job.state))}</td></tr>
          <tr><th>${escPrint(L('Repair / Work Description', 'मरम्मत / कार्य विवरण'))}</th><td colspan="3" style="padding:10px;"><div style="min-height:64px;">${escPrint(job.work)}</div></td></tr>
        </table>
        <div class="print-sign-row">
          <div>${escPrint(L('Driver / Handover Sign', 'चालक / हैंडओवर हस्ताक्षर'))}</div>
          <div>${escPrint(L('Mechanic / Workshop Supervisor', 'मैकेनिक / वर्कशॉप पर्यवेक्षक'))}</div>
          <div>${escPrint(L('MTO / Approving Officer', 'MTO / अनुमोदन अधिकारी'))}</div>
        </div>
      </div>
    `);
  }

  global.MTReports = {
    downloadVehiclePdfReport,
    downloadFleetPdfReport,
    downloadVehicleRtcCsv,
    downloadFleetRtcCsv,
    downloadComplianceAlertsCsv,
    downloadFuelLedgerCsv,
    downloadAuditLogCsv,
    printDutySlip,
    printJobCard
  };
})(window);
