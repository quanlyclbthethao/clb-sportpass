// SportPass V8.9 — Top-Layer Popover Toasts, Push Notifications, Unread Indicator & Haptics

let toastHideTimer = null;
let toastPopoverTimer = null;
let toastRafId = 0;

function classifyToastType(message, explicitType = 'auto') {
  if (explicitType && explicitType !== 'auto') return explicitType;
  const text = String(message || '');
  if (/lỗi|chưa chính xác|chưa khớp|không thể|thất bại|vui lòng|cần tối thiểu|đã tồn tại|đã được dùng|không tìm thấy|chỉ quản trị viên|chỉ admin|bắt buộc|hết hạn|không hợp lệ|bị chặn/i.test(text)) {
    return 'error';
  }
  if (/cảnh báo|trùng|chờ duyệt|được bảo vệ|trước đó|cần cài/i.test(text)) {
    return 'warning';
  }
  if (/chưa có|tạm nghỉ|đang bận/i.test(text)) {
    return 'info';
  }
  return 'success';
}

function showToast(message, type = 'auto') {
  const host = document.getElementById('toast-host');
  const toast = document.getElementById('toast-notification');
  const toastText = document.getElementById('toast-text');
  const iconCircle = document.getElementById('toast-icon-circle');
  if (!toast) return;

  const resolvedType = classifyToastType(message, type);
  if (iconCircle) {
    iconCircle.className = `toast-icon-circle is-${resolvedType}`;
    const iconName = (resolvedType === 'error' || resolvedType === 'warning') ? 'alert' : (resolvedType === 'info' ? 'zap' : 'check');
    iconCircle.replaceChildren(spIconNode(iconName, 14));
  }
  if (message && toastText) toastText.textContent = String(message);

  if (toastHideTimer) clearTimeout(toastHideTimer);
  if (toastPopoverTimer) clearTimeout(toastPopoverTimer);
  if (toastRafId) cancelAnimationFrame(toastRafId);

  if (host && typeof host.showPopover === 'function') {
    try {
      if (host.matches(':popover-open')) host.hidePopover();
      host.showPopover();
    } catch (e) {}
  }

  toastRafId = requestAnimationFrame(() => {
    toastRafId = 0;
    toast.classList.add('active');
  });
  toastHideTimer = setTimeout(() => {
    toast.classList.remove('active');
    toastPopoverTimer = setTimeout(() => {
      if (!toast.classList.contains('active') && host && typeof host.hidePopover === 'function') {
        try {
          if (host.matches(':popover-open')) host.hidePopover();
        } catch (e) {}
      }
    }, 260);
  }, 3000);
}

function triggerHaptic(type = 'light') {
  try {
    if (!('vibrate' in navigator)) return;
    if (type === 'success') navigator.vibrate([12, 24, 18]);
    else if (type === 'warning') navigator.vibrate([22, 18, 22]);
    else navigator.vibrate(10);
  } catch (e) {}
}

function registerPeriodicTaskSync(reg) {
  if (!reg) return;
  if ('sync' in reg) reg.sync.register('check-tasks').catch(() => {});
  if ('periodicSync' in reg && typeof reg.periodicSync.register === 'function') {
    reg.periodicSync.register('check-tasks-periodic', { minInterval: 12 * 60 * 60 * 1000 }).catch(() => {});
  }
}

function autoEnableBackgroundNotifications() {
  if (navigator && navigator.serviceWorker && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      if (reg && typeof reg.update === 'function') reg.update().catch(() => {});
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        registerPeriodicTaskSync(reg);
      }
    }).catch(() => {});
  }
}

function renderPushPermissionBanner() {
  const banner = document.getElementById('notif-push-banner');
  const titleEl = document.getElementById('notif-push-title');
  const descEl = document.getElementById('notif-push-desc');
  const btnEnable = document.getElementById('btnEnablePushNotif');
  const btnTest = document.getElementById('btnTestPushNotif');
  if (!banner || !titleEl || !descEl || !btnEnable || !btnTest) return;

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') && !window.MSStream;
  const isStandalone = (window.navigator && window.navigator.standalone === true) ||
    Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

  if (typeof Notification === 'undefined') {
    if (isIOS && !isStandalone) {
      banner.classList.remove('hidden');
      titleEl.textContent = 'Cài PWA để nhận thông báo iOS';
      descEl.textContent = 'Mở Chia sẻ → Thêm vào MH chính để Safari hỗ trợ thông báo đẩy.';
      btnEnable.classList.add('hidden');
      btnTest.classList.add('hidden');
    } else {
      banner.classList.add('hidden');
    }
    return;
  }

  banner.classList.remove('hidden');
  if (Notification.permission === 'granted') {
    titleEl.textContent = 'Thông báo trình duyệt đang bật';
    descEl.textContent = 'Nhận nhắc nhở ca trực mới và đơn điều động.';
    btnEnable.classList.add('hidden');
    btnTest.classList.remove('hidden');
  } else if (Notification.permission === 'denied') {
    titleEl.textContent = 'Thông báo đang bị chặn';
    descEl.textContent = 'Hãy cấp lại quyền Thông báo trong cài đặt trình duyệt cho trang này.';
    btnEnable.classList.add('hidden');
    btnTest.classList.add('hidden');
  } else {
    titleEl.textContent = 'Bật thông báo đẩy';
    descEl.textContent = 'Nhận cảnh báo khi có ca trực mới hoặc đơn đổi ca.';
    btnEnable.classList.remove('hidden');
    btnTest.classList.add('hidden');
  }
}

async function requestBrowserNotificationPermission() {
  if (typeof Notification === 'undefined') {
    showToast('Trình duyệt hiện tại chưa hỗ trợ Web Notification.', 'warning');
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    renderPushPermissionBanner();
    if (perm === 'granted') {
      if (navigator.serviceWorker && window.location.protocol !== 'file:') {
        navigator.serviceWorker.ready.then(registerPeriodicTaskSync).catch(() => {});
      }
      showToast('Đã bật thông báo đẩy trình duyệt thành công!', 'success');
    } else if (perm === 'denied') {
      showToast('Quyền thông báo đã bị từ chối trong trình duyệt.', 'warning');
    }
  } catch (e) {
    showToast('Không thể yêu cầu quyền thông báo.', 'error');
  }
}

async function sendTestBrowserNotification() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    showToast('Vui lòng bật quyền thông báo trước khi gửi thử.', 'warning');
    return;
  }
  const title = 'SportPass • CLB Thể Thao UHD';
  const opts = {
    body: 'Thông báo đẩy đang hoạt động ổn định trên thiết bị này.',
    icon: './icon.svg',
    badge: './icon.svg',
    tag: 'sportpass-test-notif'
  };
  try {
    if (navigator.serviceWorker && window.location.protocol !== 'file:') {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, opts);
        showToast('Đã gửi thông báo thử nghiệm.', 'success');
        return;
      }
    }
    new Notification(title, opts);
    showToast('Đã gửi thông báo thử nghiệm.', 'success');
  } catch (e) {
    showToast('Không thể hiển thị thông báo trên thiết bị này.', 'error');
  }
}

function computeUnreadNotifSignature() {
  const uid = currentUser ? currentUser.id : '';
  const isAdmin = Boolean(currentUser && currentUser.isAdmin);
  const tasks = deduplicateTasks(currentTasks || []);
  const taskDigest = tasks.map((t) => {
    const mine = Boolean(uid && ([...(t.joinedMembers || []), ...(t.assignedMembers || [])].includes(uid)));
    const checked = Boolean(uid && Array.isArray(t.checkedInMembers) && t.checkedInMembers.includes(uid));
    return `${t.id}:${mine ? 1 : 0}:${checked ? 1 : 0}:${(t.checkedInMembers || []).length}`;
  }).join(';');
  const pendingSwaps = (currentSwaps || []).filter(s => s.status === 'pending' && s.taskId !== 'SHIFT_ADJUST').length;
  const pendingLeaves = (currentLeaves || []).filter(l => l.status === 'pending').length;
  return [
    taskDigest || 'NONE',
    isAdmin ? `${pendingSwaps}-${pendingLeaves}` : uid,
    (currentSwaps || []).filter(s => s.fromId === uid && s.taskId !== 'SHIFT_ADJUST' && s.status !== 'cancelled').map(s => `${s.id}:${s.status}`).join(','),
    (currentLeaves || []).filter(l => l.memberId === uid && l.status !== 'cancelled').map(l => `${l.id}:${l.status}`).join(',')
  ].join('|');
}

function markNotificationsRead() {
  const uid = currentUser ? currentUser.id : 'GUEST';
  try {
    localStorage.setItem('CLB_READ_NOTIF_SIG_' + uid, unreadNotifSignature || '');
  } catch (e) {}
  const dot = document.getElementById('notification-dot');
  if (dot) dot.classList.add('hidden');
}

function updateNotificationDotOnly() {
  const uid = currentUser ? currentUser.id : '';
  unreadNotifSignature = computeUnreadNotifSignature();
  let readSig = '';
  try { readSig = localStorage.getItem('CLB_READ_NOTIF_SIG_' + (uid || 'GUEST')) || ''; } catch (e) {}
  const dot = document.getElementById('notification-dot');
  if (dot) dot.classList.toggle('hidden', !unreadNotifSignature || unreadNotifSignature === readSig);
}

function syncNotificationsUI() {
  updateNotificationDotOnly();
  if (document.getElementById('notification-modal')?.open) {
    renderNotificationsModalList();
  }
}

function renderNotificationsModalList() {
  const listEl = document.getElementById('notification-list');
  const uid = currentUser ? currentUser.id : '';
  const isAdmin = Boolean(currentUser && currentUser.isAdmin);
  const items = [];

  const nextShift = deduplicateTasks(currentTasks || [])[0];
  if (nextShift) {
    const occupied = Array.from(new Set([...(nextShift.joinedMembers || []), ...(nextShift.assignedMembers || [])]));
    const isMine = Boolean(uid && occupied.includes(uid));
    items.push({
      highlight: true,
      iconBg: 'bg-icon-sky',
      icon: 'clock',
      title: 'Nhắc nhở ca trực sắp tới',
      time: nextShift.id,
      desc: `${nextShift.title} tại ${nextShift.location || 'SVĐ Trung Tâm'} (${nextShift.time || ''}). Nhấn để mở nhanh.`,
      onClick: () => {
        if (isMine) {
          switchSheetDialog('notification-modal', 'qr-modal', () => {
            activeQrTaskId = nextShift.id;
            startQrCountdown();
          });
        } else if (isAdmin) {
          switchSheetDialog('notification-modal', 'approve-shift-modal', () => switchApproveTab('shifts'));
        } else {
          switchSheetDialog('notification-modal', 'task-mission-modal', () => {
            switchMissionTab('shifts');
            renderMissionSheetPanels();
          });
        }
      }
    });
  }

  const pendingSwaps = (currentSwaps || []).filter(s => s.status === 'pending' && s.taskId !== 'SHIFT_ADJUST').length;
  const pendingLeaves = (currentLeaves || []).filter(l => l.status === 'pending').length;

  if (isAdmin && (pendingSwaps + pendingLeaves > 0)) {
    items.push({
      highlight: false,
      iconBg: 'bg-icon-amber',
      icon: 'alert',
      title: `Có ${pendingSwaps + pendingLeaves} yêu cầu điều động chờ duyệt`,
      time: 'Cần duyệt',
      desc: 'Nhấn để mở thẳng bảng phê duyệt đổi ca và chi viện nhân sự.',
      onClick: () => {
        switchSheetDialog('notification-modal', 'approve-shift-modal', () => {
          switchApproveTab(pendingSwaps > 0 ? 'swap' : 'leave');
        });
      }
    });
  } else if (!isAdmin && uid) {
    const mySwaps = (currentSwaps || []).filter(s => s.fromId === uid && s.taskId !== 'SHIFT_ADJUST' && s.status !== 'cancelled');
    const myLeaves = (currentLeaves || []).filter(l => l.memberId === uid && l.status !== 'cancelled');
    const myTotal = mySwaps.length + myLeaves.length;
    if (myTotal > 0) {
      const latest = mySwaps[0] || myLeaves[0];
      const stLabel = latest.status === 'approved' ? 'Đã duyệt' : (latest.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt');
      items.push({
        highlight: false,
        iconBg: 'bg-icon-amber',
        icon: 'refresh',
        title: `Đơn đổi / rút ca của bạn (${myTotal})`,
        time: stLabel,
        desc: 'Nhấn để xem trạng thái phản hồi hoặc hủy yêu cầu đang chờ duyệt.',
        onClick: () => {
          switchSheetDialog('notification-modal', 'task-mission-modal', () => {
            switchMissionTab('swap');
            renderMissionSheetPanels();
          });
        }
      });
    }
  }

  items.push({
    highlight: false,
    iconBg: 'bg-icon-emerald',
    icon: 'check',
    title: 'Thẻ điểm danh QR đang hoạt động',
    time: 'Mở QR',
    desc: `Nhấn để xuất trình mã QR cá nhân của ${currentUser ? currentUser.hoTen : 'hội viên'} (làm mới mỗi 45 giây).`,
    onClick: () => {
      switchSheetDialog('notification-modal', 'qr-modal', () => startQrCountdown());
    }
  });

  updateNotificationDotOnly();

  if (!listEl) return;
  const nodes = items.map(it =>
    el('button', {
      type: 'button',
      className: `notif-item-card interactive spring-press${it.highlight ? ' highlight' : ''}`,
      onClick: it.onClick
    },
      el('div', { className: `notif-item-icon ${it.iconBg}` }, spIconNode(it.icon, 16)),
      el('div', { style: { flex: '1', minWidth: '0' } },
        el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
          el('span', { style: { fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)' } }, it.title),
          el('span', { className: 'font-mono', style: { fontSize: '10px', color: 'var(--accent-text)', fontWeight: '600', flexShrink: '0' } }, it.time)
        ),
        el('p', { style: { margin: '4px 0 0', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5' } }, it.desc)
      )
    )
  );

  mount(listEl, nodes);
}
