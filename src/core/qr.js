// SportPass V8.6 — 45s Dynamic Shift-Bound QR Pass, Check-in Scanner & Live Verified List

let qrCountdown = 45;
let qrTimerInterval = null;
let qrLastSlot = -1;
let qrScannerStream = null;
let qrScanAnimFrame = null;
let scannerSessionId = 0;
let lastScannedCode = '';
let lastScannedAt = 0;
let currentCameraFacing = 'environment';
let isTorchOn = false;
let currentScanTargetTaskId = null;

function generateOfflineSvgQrNode(data) {
  const str = String(data || 'SPORTPASS');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const size = 21;
  const dim = String(size * 6);
  const svg = svgEl('svg', {
    width: '160',
    height: '160',
    viewBox: `0 0 ${dim} ${dim}`,
    role: 'img',
    'aria-label': 'Mã QR định danh Varsity Pass'
  });
  svg.appendChild(svgEl('rect', { width: dim, height: dim, fill: '#ffffff' }));

  const isFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let on = false;
      if (isFinder(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        on = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        const bit = ((hash ^ (r * 31 + c * 17)) >>> ((r + c) % 16)) & 1;
        on = bit === 1;
      }
      if (on) {
        svg.appendChild(svgEl('rect', {
          x: String(c * 6),
          y: String(r * 6),
          width: '6',
          height: '6',
          fill: '#0f172a'
        }));
      }
    }
  }
  return svg;
}

function renderQrIntoContainer(container, payloadText, pixelSize = 160) {
  if (!container) return;
  container.replaceChildren();
  if (typeof window.QRCode === 'function') {
    try {
      new window.QRCode(container, {
        text: payloadText,
        width: pixelSize,
        height: pixelSize,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel ? window.QRCode.CorrectLevel.M : 0
      });
      container.querySelectorAll('img').forEach((img) => {
        if (!img.getAttribute('alt')) img.setAttribute('alt', 'Mã QR định danh');
      });
      return;
    } catch (e) {}
  }
  container.replaceChildren(generateOfflineSvgQrNode(payloadText));
}

function populateQrPassTaskSelector() {
  const sel = document.getElementById('selQrPassTask');
  if (!sel) return;
  const uid = currentUser ? currentUser.id : '';
  const tasks = deduplicateTasks(currentTasks || []);

  const sorted = tasks.slice().sort((a, b) => {
    const aMine = uid && ([...(a.joinedMembers || []), ...(a.assignedMembers || [])].includes(uid));
    const bMine = uid && ([...(b.joinedMembers || []), ...(b.assignedMembers || [])].includes(uid));
    if (aMine !== bMine) return aMine ? -1 : 1;
    return 0;
  });

  const opts = sorted.length > 0
    ? sorted.map(t => el('option', { value: t.id }, `${t.id} — ${t.title}`))
    : [el('option', { value: 'GENERAL' }, 'Điểm danh thành viên CLB')];

  mount(sel, opts);
  if (activeQrTaskId && sorted.some(t => t.id === activeQrTaskId)) {
    sel.value = activeQrTaskId;
  } else if (sel.options.length > 0) {
    activeQrTaskId = sel.options[0].value;
  }
}

function updateQrPassDisplay() {
  const uid = currentUser ? currentUser.id : 'DMC0806';
  const sel = document.getElementById('selQrPassTask');
  const taskId = (sel && sel.value) || activeQrTaskId || (currentTasks && currentTasks[0] ? currentTasks[0].id : 'GENERAL');
  activeQrTaskId = taskId;

  const task = (currentTasks || []).find(t => t && t.id === taskId);
  const isChecked = Boolean(task && Array.isArray(task.checkedInMembers) && task.checkedInMembers.includes(uid));
  const pill = document.getElementById('qr-checkin-status-pill');
  if (pill) {
    pill.textContent = isChecked ? 'Đã điểm danh ✓' : 'Chưa điểm danh';
    pill.className = isChecked ? 'ready-badge-pill' : 'role-pill-badge';
  }

  const slot = Math.floor(Date.now() / 45000);
  const payload = `SPORTPASS:CHECKIN:${taskId}:${uid}:${slot}`;
  const container = document.getElementById('qr-code-box');
  if (container) renderQrIntoContainer(container, payload, 160);
  safeSetText('qr-token-code', `#${uid} · ${taskId}`);
}

function calcQrSlotAndSecondsLeft() {
  const now = Date.now();
  const slot = Math.floor(now / 45000);
  const secondsLeft = Math.max(1, 45 - Math.floor((now % 45000) / 1000));
  return { slot, secondsLeft };
}

function startQrCountdown() {
  const { slot, secondsLeft } = calcQrSlotAndSecondsLeft();
  qrLastSlot = slot;
  qrCountdown = secondsLeft;
  safeSetText('qr-timer', qrCountdown + 's');
  populateQrPassTaskSelector();
  updateQrPassDisplay();
  if (qrTimerInterval) clearInterval(qrTimerInterval);
  qrTimerInterval = setInterval(() => {
    const cur = calcQrSlotAndSecondsLeft();
    qrCountdown = cur.secondsLeft;
    if (cur.slot !== qrLastSlot) {
      qrLastSlot = cur.slot;
      updateQrPassDisplay();
    }
    safeSetText('qr-timer', qrCountdown + 's');
  }, 1000);
}

function stopQrCountdown() {
  if (qrTimerInterval) {
    clearInterval(qrTimerInterval);
    qrTimerInterval = null;
  }
}

function openQrModal(preferredTaskId = null) {
  if (preferredTaskId && typeof preferredTaskId === 'string') {
    activeQrTaskId = preferredTaskId;
  }
  const scanBtn = document.getElementById('admin-quick-scan-btn');
  if (scanBtn) scanBtn.classList.toggle('hidden', !Boolean(currentUser && currentUser.isAdmin));
  startQrCountdown();
  openSheetDialog('qr-modal');
}

function closeQrModal() {
  closeSheetDialog('qr-modal');
}

function stopQrCameraStream() {
  scannerSessionId++;
  isTorchOn = false;
  if (qrScanAnimFrame) {
    cancelAnimationFrame(qrScanAnimFrame);
    qrScanAnimFrame = null;
  }
  if (qrScannerStream) {
    try {
      qrScannerStream.getTracks().forEach(t => t.stop());
    } catch (e) {}
    qrScannerStream = null;
  }
  const video = document.getElementById('qrScannerVideo');
  if (video) {
    video.classList.remove('is-streaming');
    if (video.srcObject) video.srcObject = null;
  }
}

function renderScannerCheckedInList() {
  const listEl = document.getElementById('scannerCheckedInList');
  if (!listEl) return;
  const selTask = document.getElementById('selScanTaskId')?.value || currentScanTargetTaskId || (currentTasks[0] ? currentTasks[0].id : '');
  const task = (currentTasks || []).find(t => t && t.id === selTask);
  const checked = task && Array.isArray(task.checkedInMembers) ? task.checkedInMembers : [];

  const header = el('div', { className: 'field-head-split', style: { marginTop: '4px' } },
    el('span', { className: 'field-label-mono' }, 'Danh sách đã điểm danh'),
    el('span', { className: 'role-pill-badge' }, `${checked.length} thành viên`)
  );

  if (checked.length === 0) {
    mount(listEl, header, el('div', { className: 'empty-card', style: { padding: '12px' } }, 'Chưa có thành viên nào điểm danh ca này.'));
    return;
  }

  const rows = checked.map((mid) => {
    const member = (membersDirectory || []).find(m => m && m.id === mid);
    const displayCode = member ? getDisplayStudentCode(member) : '';
    const codeLabel = displayCode ? `${mid} · MSSV ${displayCode}` : mid;
    return el('div', { className: 'member-pill-row', style: { padding: '8px 10px' } },
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: '0', flex: '1' } },
        el('div', { className: 'avatar-initials-circle solid', style: { width: '30px', height: '30px', fontSize: '10.5px' } }, getSportPassInitials(member ? member.hoTen : mid)),
        el('div', { style: { minWidth: '0', flex: '1' } },
          el('div', { style: { fontSize: '12.5px', fontWeight: '700', color: 'var(--text-primary)' }, className: 'truncate' }, member ? member.hoTen : mid),
          el('div', { className: 'font-mono', style: { fontSize: '10.5px', color: 'var(--text-muted)' } }, codeLabel)
        )
      ),
      el('span', { className: 'ready-badge-pill' }, 'Đã vào ca')
    );
  });

  mount(listEl, header, rows);
}

async function startQrScanner(targetTaskId = null) {
  if (targetTaskId) currentScanTargetTaskId = targetTaskId;
  stopQrCameraStream();
  const video = document.getElementById('qrScannerVideo');
  const statusEl = document.getElementById('qrScannerStatus');
  if (!video) return;

  video.setAttribute('playsinline', 'true');
  video.setAttribute('webkit-playsinline', 'true');
  video.muted = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) statusEl.textContent = 'Trình duyệt chưa hỗ trợ camera trực tiếp. Chọn ảnh QR hoặc nhập Mã ID.';
    return;
  }

  const session = scannerSessionId;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: currentCameraFacing, width: { ideal: 640 }, height: { ideal: 640 } },
      audio: false
    });
    if (session !== scannerSessionId) {
      try { stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      return;
    }
    qrScannerStream = stream;
    video.srcObject = qrScannerStream;
    const onLoaded = () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      if (session !== scannerSessionId) return;
      video.classList.add('is-streaming');
      video.play().catch(() => {});
      if (statusEl) statusEl.textContent = 'Đưa mã QR vào khung ngắm để điểm danh tự động...';
      tickQrScan(session);
    };
    video.addEventListener('loadedmetadata', onLoaded);
  } catch (err) {
    if (session === scannerSessionId && statusEl) {
      statusEl.textContent = 'Không mở được camera. Hãy chọn ảnh QR hoặc nhập Mã ID bên dưới.';
    }
  }
}

let lastQrScanFrameAt = 0;
let nativeBarcodeDetector = null;
let isQrDetectInFlight = false;

async function tickQrScan(session = scannerSessionId) {
  const video = document.getElementById('qrScannerVideo');
  if (!video || !qrScannerStream || session !== scannerSessionId) return;
  const nowPerf = performance.now();

  if (video.videoWidth > 0 && video.videoHeight > 0 && !isQrDetectInFlight && (nowPerf - lastQrScanFrameAt) >= 150) {
    lastQrScanFrameAt = nowPerf;
    isQrDetectInFlight = true;
    try {
      let decodedText = '';
      if (!nativeBarcodeDetector && typeof window.BarcodeDetector === 'function') {
        try { nativeBarcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { nativeBarcodeDetector = null; }
      }
      if (nativeBarcodeDetector) {
        const codes = await nativeBarcodeDetector.detect(video).catch(() => []);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          decodedText = codes[0].rawValue;
        }
      } else if (typeof window.jsQR === 'function') {
        const canvas = document.getElementById('qrScannerCanvas') || document.createElement('canvas');
        const scale = Math.min(1, 320 / Math.max(video.videoWidth, video.videoHeight));
        const w = Math.max(1, Math.round(video.videoWidth * scale));
        const h = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const code = window.jsQR(imgData.data, imgData.width, imgData.height);
        if (code && code.data) decodedText = code.data;
      }

      if (decodedText && session === scannerSessionId) {
        const now = Date.now();
        if (decodedText !== lastScannedCode || (now - lastScannedAt) > 1500) {
          lastScannedCode = decodedText;
          lastScannedAt = now;
          handleCameraQrPayload(decodedText);
        }
      }
    } catch (e) {
    } finally {
      isQrDetectInFlight = false;
    }
  }

  if (session === scannerSessionId && qrScannerStream) {
    qrScanAnimFrame = requestAnimationFrame(() => tickQrScan(session));
  }
}

function handleQrFileSelected(event) {
  const inputEl = event && event.target ? event.target : null;
  const file = inputEl && inputEl.files ? inputEl.files[0] : null;
  if (inputEl) inputEl.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      if (typeof window.jsQR === 'function') {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = window.jsQR(imgData.data, imgData.width, imgData.height);
        if (code && code.data) {
          handleCameraQrPayload(code.data);
          return;
        }
      }
      showToast('Không đọc được mã QR từ ảnh đã chọn.');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function toggleCameraFacing() {
  currentCameraFacing = currentCameraFacing === 'environment' ? 'user' : 'environment';
  startQrScanner(currentScanTargetTaskId);
}

function toggleTorchFlash() {
  if (!qrScannerStream) return;
  const track = qrScannerStream.getVideoTracks()[0];
  if (!track || !track.applyConstraints) return;
  isTorchOn = !isTorchOn;
  track.applyConstraints({ advanced: [{ torch: isTorchOn }] }).catch(() => {});
}

// Camera/File QR bắt buộc đúng chuẩn SPORTPASS:CHECKIN trong cửa sổ ±90s (INV-C3)
function handleCameraQrPayload(rawCode) {
  if (!rawCode) return;
  const selTask = document.getElementById('selScanTaskId')?.value || '';
  const fallbackTask = selTask || currentScanTargetTaskId || (currentTasks[0] ? currentTasks[0].id : '');
  const parsed = parseCameraQrPayload(rawCode, fallbackTask, Date.now());
  if (!parsed.ok) {
    showToast(
      parsed.reason === 'EXPIRED'
        ? 'Mã QR đã hết hạn (quá 90 giây), vui lòng làm mới thẻ QR.'
        : 'Mã QR không hợp lệ hoặc sai định dạng SportPass.',
      'error'
    );
    return;
  }
  handleQrCheckinAction(parsed.taskId, parsed.memberId);
}

function handleManualCheckin(rawCode) {
  if (!rawCode) return;
  const trimmed = String(rawCode).trim();
  const selTask = document.getElementById('selScanTaskId')?.value || '';
  const fallbackTask = selTask || currentScanTargetTaskId || (currentTasks[0] ? currentTasks[0].id : '');
  if (trimmed.startsWith('SPORTPASS:CHECKIN:')) {
    handleCameraQrPayload(trimmed);
    return;
  }
  let memberId = trimmed;
  if (trimmed.startsWith('#')) {
    const hashBody = trimmed.slice(1).trim();
    memberId = hashBody.includes('·') ? hashBody.split('·')[0].trim() : hashBody.split(/\s+/)[0];
  } else if (trimmed.startsWith('PASS-')) {
    memberId = trimmed.split('-')[1] || '';
  }
  if (!memberId) {
    showToast('Vui lòng nhập Mã ID, MSSV hoặc SĐT hợp lệ.');
    return;
  }
  handleQrCheckinAction(fallbackTask, memberId);
}

function handleQrCheckinAction(taskId, memberId) {
  if (!isAuthorizedScanner()) {
    showToast('Chỉ Ban Chủ Nhiệm hoặc Trưởng/Phó ban mới được quét điểm danh.');
    return;
  }
  const cleanCode = String(memberId || '').trim().toUpperCase();
  const normPhone = normalizePhoneVN(memberId);
  const dir = membersDirectory || [];
  const targetMember =
    dir.find(m => m && String(m.id || '').toUpperCase() === cleanCode) ||
    dir.find(m => m && getDisplayStudentCode(m).toUpperCase() === cleanCode && cleanCode !== '') ||
    (normPhone.length >= 9 ? dir.find(m => m && normalizePhoneVN(m.sdt) === normPhone) : null);
  if (!targetMember) {
    showToast(`Không tìm thấy hội viên với mã ${cleanCode || '(trống)'}.`);
    return;
  }

  const canonicalId = targetMember.id;
  const tasksList = currentTasks || [];
  const task = (taskId && taskId !== 'GENERAL')
    ? tasksList.find(t => t && t.id === taskId)
    : tasksList[0];
  if (!task) {
    showToast(taskId && taskId !== 'GENERAL' ? `Không tìm thấy ca trực ${taskId} để điểm danh.` : 'Chưa có ca trực để điểm danh.');
    return;
  }

  task.checkedInMembers = Array.isArray(task.checkedInMembers) ? task.checkedInMembers : [];
  task.checkinLogs = Array.isArray(task.checkinLogs) ? task.checkinLogs : [];
  if (!task.checkedInMembers.includes(canonicalId)) {
    task.checkedInMembers.push(canonicalId);
    task.joinedMembers = Array.isArray(task.joinedMembers) ? task.joinedMembers : [];
    if (!task.joinedMembers.includes(canonicalId)) task.joinedMembers.push(canonicalId);
    task.checkinLogs.push({
      memberId: canonicalId,
      adminId: currentUser ? currentUser.id : 'SYSTEM',
      time: new Date().toISOString()
    });

    const metric = task.category === 'activity' ? 'activity' : 'shift';
    adjustMemberCounter(canonicalId, metric, 1, 'task');
    if (currentUser && currentUser.id === canonicalId) {
      renderProfileData();
    }

    const payload = { taskId: task.id, memberId: canonicalId, scannerId: currentUser ? currentUser.id : 'SYSTEM' };
    dispatchBackendMutation('QR_CHECKIN', payload);

    saveLocalState();
    renderDispatchHub();
    renderScannerCheckedInList();
    if (document.getElementById('members-modal')?.open) renderMembersModalList();
    syncNotificationsUI();
    safeSetValue('iptManualCheckinId', '');
    triggerHaptic('success');
    showToast(`Điểm danh QR thành công: ${targetMember.hoTen} (${canonicalId})`);
  } else {
    showToast(`${canonicalId} đã điểm danh ca này trước đó.`);
  }
}
