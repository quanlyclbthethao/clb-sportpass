// SportPass V11.0 — Create/Edit Shift Modal & Member Mission Sheet

const AREA_PRESETS = [
  { id: 'svd', label: 'SVĐ Trung Tâm' },
  { id: 'ntd', label: 'Nhà Thi Đấu B' },
  { id: 'sanuhd', label: 'Sân Thể Thao UHD' }
];

const DEPT_DOT_COLORS = ['#0284c7', '#10b981', '#e11d48', '#6366f1', '#f59e0b', '#0d9488', '#06b6d4'];

let currentDeptQuotaDraft = [
  { dept: 'Ban Nhân Sự', color: '#0284c7', count: 2 },
  { dept: 'Ban Bóng Chuyền', color: '#10b981', count: 1 },
  { dept: 'Ban Truyền Thông', color: '#e11d48', count: 1 }
];

let isMemberReqSubmitting = false;

function syncPresetTimeButtons(timeStr) {
  const norm = String(timeStr || '').trim();
  document.querySelectorAll('#preset-time-container .preset-time-btn').forEach((btn) => {
    btn.classList.toggle('active', String(btn.dataset.time || '').trim() === norm);
  });
}

function renderAreaPresetCards(selectedLocation) {
  const box = document.getElementById('area-cards-container');
  if (!box) return;
  const buttons = AREA_PRESETS.map((a) => {
    const active = String(selectedLocation || '').trim() === a.label;
    return el('button', {
      type: 'button',
      className: `area-pill-btn${active ? ' active' : ''}`,
      onClick: () => {
        safeSetValue('iptTaskLocation', a.label);
        renderAreaPresetCards(a.label);
      }
    }, spIconNode('map-pin', 14), el('span', {}, a.label));
  });
  mount(box, buttons);
}

function renderDeptQuotaRows() {
  const box = document.getElementById('deptQuotaContainer');
  if (!box) return;

  const rows = currentDeptQuotaDraft.map((row, idx) =>
    el('div', { className: 'quota-row' },
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: '0', flex: '1' } },
        el('span', { className: 'dept-dot', style: { backgroundColor: row.color || '#0284c7' } }),
        el('select', {
          className: 'dept-inline-select',
          'aria-label': 'Chọn ban chuyên môn',
          value: row.dept,
          onChange: (ev) => {
            currentDeptQuotaDraft[idx].dept = ev.target.value;
          }
        }, ALL_DEPARTMENTS.map(d => el('option', { value: d, selected: d === row.dept }, d)))
      ),
      el('div', { className: 'stepper-group' },
        el('button', {
          type: 'button',
          className: 'stepper-btn',
          'aria-label': `Giảm quân số ${row.dept}`,
          onClick: () => adjustDeptRowCount(idx, -1)
        }, '-'),
        el('span', { className: 'stepper-val' }, String(row.count)),
        el('button', {
          type: 'button',
          className: 'stepper-btn plus',
          'aria-label': `Tăng quân số ${row.dept}`,
          onClick: () => adjustDeptRowCount(idx, 1)
        }, '+'),
        currentDeptQuotaDraft.length > 1
          ? el('button', {
              type: 'button',
              className: 'stepper-btn',
              'aria-label': `Xóa ${row.dept}`,
              onClick: () => removeDeptRow(idx)
            }, spIconNode('trash', 12))
          : null
      )
    )
  );
  mount(box, rows);

  const total = currentDeptQuotaDraft.reduce((s, r) => s + (Number(r.count) || 0), 0);
  safeSetText('create-shift-total-pill', `${Math.max(1, total)} nhân sự`);
  safeSetValue('iptTaskQuota', String(Math.max(1, total)));
}

function adjustDeptRowCount(index, delta) {
  const item = currentDeptQuotaDraft[index];
  if (!item) return;
  item.count = Math.max(0, (Number(item.count) || 0) + Number(delta));
  renderDeptQuotaRows();
}

function removeDeptRow(index) {
  if (currentDeptQuotaDraft.length <= 1) return;
  currentDeptQuotaDraft.splice(index, 1);
  renderDeptQuotaRows();
}

function addDeptQuotaRow() {
  const used = new Set(currentDeptQuotaDraft.map(r => r.dept));
  const nextDept = ALL_DEPARTMENTS.find(d => !used.has(d)) || ALL_DEPARTMENTS[currentDeptQuotaDraft.length % ALL_DEPARTMENTS.length];
  const color = DEPT_DOT_COLORS[currentDeptQuotaDraft.length % DEPT_DOT_COLORS.length];
  currentDeptQuotaDraft.push({ dept: nextDept, color, count: 1 });
  renderDeptQuotaRows();
}

function populateTaskLeaderSelector(preferredId) {
  const sel = document.getElementById('selTaskLeader');
  const candidates = (membersDirectory || []).filter(m => m && (m.isAdmin || m.isShiftLeader));
  if (candidates.length === 0) return;
  const fallbackId = currentUser ? currentUser.id : candidates[0].id;
  selectedShiftLeaderId = candidates.some(m => m.id === preferredId) ? preferredId : fallbackId;
  if (sel) {
    mount(sel, candidates.map(m => el('option', { value: m.id, selected: m.id === selectedShiftLeaderId }, `${m.hoTen} (${getDisplayStudentCode(m) || m.id})`)));
    sel.value = selectedShiftLeaderId;
  }
  updateSelectedLeaderCard();
}

function updateSelectedLeaderCard() {
  const leader = (membersDirectory || []).find(m => m && m.id === selectedShiftLeaderId) || currentUser || DEFAULT_MEMBERS_DIRECTORY[0];
  if (!leader) return;
  selectedShiftLeaderId = leader.id;
  const img = document.getElementById('leaderPickAvatar');
  if (img) {
    img.src = resolveAvatarUrl(leader);
    img.alt = leader.hoTen || 'Trưởng ca';
  }
  safeSetText('leaderPickRole', `${leader.chucVu || 'Trưởng ca'} • ${leader.boMon || 'Ban Điều Hành'}`);
}

function setTaskCategoryUI(category) {
  const cat = category === 'activity' ? 'activity' : 'shift';
  safeSetValue('iptTaskCategory', cat);
  const bShift = document.getElementById('task-cat-shift');
  const bAct = document.getElementById('task-cat-activity');
  if (bShift) {
    bShift.classList.toggle('active', cat === 'shift');
    bShift.setAttribute('aria-selected', String(cat === 'shift'));
  }
  if (bAct) {
    bAct.classList.toggle('active', cat === 'activity');
    bAct.setAttribute('aria-selected', String(cat === 'activity'));
  }
  const tabGroup = document.querySelector('#create-shift-modal .sheet-seg-tabs');
  if (tabGroup && typeof syncSlidingTabPill === 'function') {
    syncSlidingTabPill(tabGroup, cat === 'activity' ? bAct : bShift, document.getElementById('create-shift-modal')?.open);
  }
}

function openCreateShiftModal(taskId = null, skipOpen = false) {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Admin mới có quyền tạo hoặc chỉnh sửa ca trực.');
    return;
  }
  editingTaskId = taskId;
  const existing = taskId ? (currentTasks || []).find(t => t.id === taskId) : null;
  safeSetText('create-shift-title', existing ? 'Chỉnh sửa ca trực' : 'Tạo ca trực mới');
  safeSetText('submit-task-btn-label', existing ? 'Lưu cập nhật' : 'Tạo ca trực');
  safeSetValue('iptTaskTitle', existing ? existing.title : '');
  setTaskCategoryUI(existing && existing.category === 'activity' ? 'activity' : 'shift');

  const loc = existing ? existing.location : 'SVĐ Trung Tâm';
  safeSetValue('iptTaskLocation', loc);
  renderAreaPresetCards(loc);

  const dateVal = existing && existing.date ? existing.date : formatTodayVN(1);
  safeSetValue('iptTaskDate', dateVal);

  const rawTime = existing
    ? (existing.timeRange || String(existing.time || '13:30 - 17:30').replace(/\s*\([^)]*\)\s*$/, '').trim())
    : '13:30 - 17:30';
  safeSetValue('iptTaskTime', rawTime);
  syncPresetTimeButtons(rawTime);
  safeSetValue('iptTaskNotes', existing ? (existing.notes || '') : '');

  if (existing && existing.departmentQuotas && Object.keys(existing.departmentQuotas).length > 0) {
    currentDeptQuotaDraft = Object.entries(existing.departmentQuotas).map(([dept, count], i) => ({
      dept,
      color: DEPT_DOT_COLORS[i % DEPT_DOT_COLORS.length],
      count: Number(count) || 1
    }));
  } else {
    currentDeptQuotaDraft = [
      { dept: 'Ban Nhân Sự', color: '#0284c7', count: 2 },
      { dept: 'Ban Bóng Chuyền', color: '#10b981', count: 1 },
      { dept: 'Ban Truyền Thông', color: '#e11d48', count: 1 }
    ];
  }
  renderDeptQuotaRows();

  const preferredLeader = (existing && existing.leaderId) ? existing.leaderId : (currentUser ? currentUser.id : 'DMC0806');
  populateTaskLeaderSelector(preferredLeader);
  if (!skipOpen) openSheetDialog('create-shift-modal');
}

function closeCreateShiftModal() {
  editingTaskId = null;
  return closeSheetDialog('create-shift-modal');
}

async function submitCreateShiftAction() {
  if (!currentUser || !currentUser.isAdmin) return;
  return withSubmitLock('btnSubmitTask', async () => {
    const title = (document.getElementById('iptTaskTitle')?.value || '').trim();
    const category = (document.getElementById('iptTaskCategory')?.value === 'activity') ? 'activity' : 'shift';
    const location = (document.getElementById('iptTaskLocation')?.value || '').trim() || 'SVĐ Trung Tâm';
    const dateStr = (document.getElementById('iptTaskDate')?.value || '').trim();
    const timeRange = (document.getElementById('iptTaskTime')?.value || '').trim().replace(/\s*\([^)]*\)\s*$/, '') || '13:30 - 17:30';
    const timeFull = dateStr ? `${timeRange} (${dateStr})` : timeRange;
    const quota = Math.max(1, Number(document.getElementById('iptTaskQuota')?.value) || 4);
    const notes = (document.getElementById('iptTaskNotes')?.value || '').trim();
    const wasEditing = Boolean(editingTaskId);

    if (!title) {
      showToast('Vui lòng nhập tên ca trực.');
      document.getElementById('iptTaskTitle')?.focus();
      return;
    }

    const departmentQuotas = {};
    for (const row of currentDeptQuotaDraft) {
      if (row.dept && Number(row.count) > 0) {
        departmentQuotas[row.dept] = (departmentQuotas[row.dept] || 0) + Number(row.count);
      }
    }

    let savedTask = null;
    if (editingTaskId) {
      const existingTask = (currentTasks || []).find(t => t.id === editingTaskId);
      if (existingTask) {
        existingTask.title = title;
        existingTask.category = category;
        existingTask.location = location;
        existingTask.timeRange = timeRange;
        existingTask.time = timeFull;
        existingTask.date = dateStr;
        existingTask.quota = quota;
        existingTask.notes = notes;
        existingTask.leaderId = selectedShiftLeaderId;
        existingTask.departmentQuotas = departmentQuotas;
        savedTask = existingTask;
      }
    }

    if (!savedTask) {
      savedTask = normalizeTask({
        id: 'TASK_' + Date.now(),
        title,
        category,
        location,
        timeRange,
        time: timeFull,
        date: dateStr,
        quota,
        joinedMembers: [],
        assignedMembers: [],
        waitlist: [],
        checkedInMembers: [],
        checkinLogs: [],
        leaderId: selectedShiftLeaderId,
        departmentQuotas,
        notes,
        status: 'active',
        localCreatedAt: Date.now()
      });
      currentTasks.unshift(savedTask);
    }
    currentScanTargetTaskId = savedTask.id;

    saveLocalState();
    dispatchBackendMutation('CREATE_TASK', savedTask);
    renderDispatchHub();
    syncNotificationsUI();
    await closeCreateShiftModal();

    openSuccessCelebration({
      kicker: '• SPORTPASS PRO SCHEDULE',
      title: wasEditing ? 'Cập nhật ca trực thành công!' : 'Tạo ca trực mới thành công!',
      descNodes: [
        'Ca trực ', el('strong', {}, title), ' đã được lên lịch tại ',
        el('strong', {}, location), ' và phân bổ cho ', el('strong', {}, `${quota} thành viên`), '.'
      ]
    });
  });
}

function handleClaimTask(taskId, asWaitlist = false) {
  if (!currentUser) return;
  const task = (currentTasks || []).find(t => t.id === taskId);
  if (!task) return;
  const uid = currentUser.id;
  task.joinedMembers = Array.isArray(task.joinedMembers) ? task.joinedMembers : [];
  task.assignedMembers = Array.isArray(task.assignedMembers) ? task.assignedMembers : [];
  task.waitlist = Array.isArray(task.waitlist) ? task.waitlist : [];

  if (task.joinedMembers.includes(uid) || task.assignedMembers.includes(uid)) {
    showToast('Bạn đã tham gia ca trực này rồi.');
    return;
  }

  const occupiedCount = new Set([...task.joinedMembers, ...task.assignedMembers]).size;
  const quota = Number(task.quota) || 4;
  const needsWaitlist = Boolean(asWaitlist) || occupiedCount >= quota;

  if (needsWaitlist) {
    if (task.waitlist.includes(uid)) {
      showToast('Bạn đang ở hàng chờ dự bị của ca này.');
      return;
    }
    task.waitlist.push(uid);
    saveLocalState();
    renderDispatchHub();
    syncNotificationsUI();
    dispatchBackendMutation('CLAIM_TASK', { taskId, memberId: uid, waitlist: true });
    showToast(`Đã đăng ký dự bị ca: ${task.title}`);
    return;
  }

  if (typeof hasShiftTimeConflict === 'function' && hasShiftTimeConflict(uid, task)) {
    showToast('Cảnh báo: Khung giờ ca này bị trùng với một ca bạn đã đăng ký.');
    return;
  }

  task.waitlist = task.waitlist.filter(id => id !== uid);
  task.joinedMembers.push(uid);
  saveLocalState();
  renderProfileData();
  renderDispatchHub();
  syncNotificationsUI();
  dispatchBackendMutation('CLAIM_TASK', { taskId, memberId: uid, waitlist: false });
  showToast(`Đã đăng ký ca: ${task.title}`);
}

function withdrawFromWaitlist(taskId) {
  if (!currentUser) return;
  const task = (currentTasks || []).find(t => t.id === taskId);
  if (!task) return;
  task.waitlist = (task.waitlist || []).filter(id => id !== currentUser.id);
  saveLocalState();
  renderDispatchHub();
  dispatchBackendMutation('CREATE_TASK', task);
  showToast('Đã rút khỏi danh sách dự bị.');
}

function deleteShiftDirect(taskId) {
  if (!currentUser || !currentUser.isAdmin) return;
  saveDeletedTaskId(taskId);
  currentTasks = (currentTasks || []).filter(t => t.id !== taskId);
  saveLocalState();
  renderProfileData();
  renderDispatchHub();
  syncNotificationsUI();
  dispatchBackendMutation('DELETE_TASK', { taskId });
  showToast('Đã xóa ca trực thành công.');
}

function openTaskMissionModal(tabName = 'shifts', preselectTaskId = null) {
  switchMissionTab(tabName);
  renderMissionSheetPanels(preselectTaskId);
  openSheetDialog('task-mission-modal');
}

function closeTaskMissionModal() {
  return closeSheetDialog('task-mission-modal');
}

function switchMissionTab(tabName) {
  currentMissionTab = tabName === 'swap' ? 'swap' : 'shifts';
  const b0 = document.getElementById('mission-tab-shifts');
  const b1 = document.getElementById('mission-tab-swap');
  const p0 = document.getElementById('mission-panel-shifts');
  const p1 = document.getElementById('mission-panel-swap');
  if (b0) {
    b0.classList.toggle('active', currentMissionTab === 'shifts');
    b0.setAttribute('aria-selected', String(currentMissionTab === 'shifts'));
  }
  if (b1) {
    b1.classList.toggle('active', currentMissionTab === 'swap');
    b1.setAttribute('aria-selected', String(currentMissionTab === 'swap'));
  }
  const tabGroup = document.querySelector('#task-mission-modal .sheet-seg-tabs');
  if (tabGroup && typeof syncSlidingTabPill === 'function') {
    syncSlidingTabPill(tabGroup, currentMissionTab === 'swap' ? b1 : b0, document.getElementById('task-mission-modal')?.open);
  }
  if (p0) {
    p0.classList.toggle('hidden', currentMissionTab !== 'shifts');
    if (currentMissionTab === 'shifts') replayTabEntrance(p0);
  }
  if (p1) {
    p1.classList.toggle('hidden', currentMissionTab !== 'swap');
    if (currentMissionTab === 'swap') replayTabEntrance(p1);
  }
}

function cancelMemberRequest(kind, reqId) {
  if (!currentUser) return;
  if (kind === 'swap') {
    currentSwaps = (currentSwaps || []).filter(s => !(s.id === reqId && s.fromId === currentUser.id && s.status === 'pending'));
  } else {
    currentLeaves = (currentLeaves || []).filter(l => !(l.id === reqId && l.memberId === currentUser.id && l.status === 'pending'));
  }
  dispatchBackendMutation(kind === 'swap' ? 'RESOLVE_SWAP' : 'RESOLVE_LEAVE', {
    id: reqId,
    status: 'cancelled',
    resolvedBy: currentUser.id
  });
  saveLocalState();
  renderDispatchHub();
  syncNotificationsUI();
  showToast('Đã hủy yêu cầu chờ duyệt.');
}

function renderMissionSheetPanels(preselectTaskId = null) {
  const uid = currentUser ? currentUser.id : '';
  const activeTasks = deduplicateTasks(currentTasks || []);
  const listBox = document.getElementById('mission-panel-shifts');
  if (listBox) {
    const cards = activeTasks.map((t) => {
      const { occupied, quota, isFull, isMine, isChecked, isWaitlisted } = getTaskOccupancy(t, uid);
      const catLabel = t.category === 'activity' ? 'Ca sinh hoạt' : 'Ca trực';

      let footerNode = null;
      if (isChecked) {
        footerNode = el('span', { className: 'ready-badge-pill', style: { alignSelf: 'flex-start' } }, 'Đã điểm danh');
      } else if (isMine) {
        footerNode = el('div', { className: 'mini-action-grid' },
          el('span', { className: 'ready-badge-pill' }, 'Đã đăng ký'),
          el('button', {
            type: 'button',
            className: 'btn-mini btn-mini-sky',
            onClick: () => switchSheetDialog('task-mission-modal', 'qr-modal', () => {
              activeQrTaskId = t.id;
              startQrCountdown();
            })
          }, 'Mã QR điểm danh'),
          el('button', {
            type: 'button',
            className: 'btn-mini btn-mini-soft',
            onClick: () => {
              switchMissionTab('swap');
              renderMissionSheetPanels(t.id);
            }
          }, 'Đổi / Rút ca')
        );
      } else if (isWaitlisted) {
        footerNode = el('div', { className: 'mini-action-grid' },
          el('span', { className: 'role-pill-badge' }, 'Đang ở hàng chờ dự bị'),
          el('button', { type: 'button', className: 'btn-mini btn-mini-rose', onClick: () => withdrawFromWaitlist(t.id) }, 'Rút dự bị')
        );
      } else if (isFull) {
        footerNode = el('button', { type: 'button', className: 'btn-mini btn-mini-amber', onClick: () => handleClaimTask(t.id, true) }, `Đăng ký dự bị (${occupied.length}/${quota})`);
      } else {
        footerNode = el('button', { type: 'button', className: 'btn-card-approve', onClick: () => handleClaimTask(t.id, false) }, 'Đăng ký nhận ca này');
      }

      return el('div', { className: 'dispatch-card' },
        el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
          el('div', { style: { fontSize: '13.5px', fontWeight: '700', color: 'var(--text-primary)' } }, t.title),
          el('span', { className: t.category === 'activity' ? 'ready-badge-pill' : 'role-pill-badge' }, catLabel)
        ),
        el('div', { style: { fontSize: '12px', color: 'var(--text-secondary)' } }, `${t.location} · ${t.time} (${occupied.length}/${quota})`),
        footerNode
      );
    });
    mount(listBox, cards.length ? cards : el('div', { className: 'empty-card' },
      el('div', { className: 'empty-card-title' }, 'Chưa có ca trực khả dụng'),
      el('div', { className: 'empty-card-sub' }, 'Khi Ban Điều Hành mở ca mới, ca sẽ xuất hiện tại đây.')
    ));
  }

  const myTasks = activeTasks.filter(t => {
    const occ = getTaskOccupancy(t, uid);
    return occ.isMine && !occ.isChecked;
  });

  const selTask = document.getElementById('selMissionTaskId');
  const btnSwap = document.getElementById('btnSubmitMemberSwap');
  const btnLeave = document.getElementById('btnSubmitMemberLeave');

  if (selTask) {
    if (myTasks.length > 0) {
      mount(selTask, myTasks.map(t => el('option', { value: t.id }, `${t.title} (${t.time})`)));
      if (preselectTaskId && myTasks.some(t => t.id === preselectTaskId)) {
        selTask.value = preselectTaskId;
      }
      if (btnSwap) btnSwap.disabled = false;
      if (btnLeave) btnLeave.disabled = false;
    } else {
      mount(selTask, el('option', { value: '' }, '-- Bạn chưa đăng ký ca trực nào --'));
      if (btnSwap) btnSwap.disabled = true;
      if (btnLeave) btnLeave.disabled = true;
    }
  }

  const selMem = document.getElementById('selMissionTargetMember');
  if (selMem) {
    const others = (membersDirectory || []).filter(m => m && m.id && m.id !== uid);
    mount(selMem, [
      el('option', { value: '' }, '-- Để Ban Điều Phối sắp xếp --'),
      ...others.map((m) => {
        const sc = getDisplayStudentCode(m);
        return el('option', { value: m.id }, `${m.hoTen} (${sc ? m.id + ' · ' + sc : m.id})`);
      })
    ]);
  }

  const reqBox = document.getElementById('memberMyRequestsList');
  if (reqBox && uid) {
    const normalizeReqStatus = (raw) => {
      const s = String(raw || 'pending').trim().toLowerCase();
      if (s === 'approved' || s.startsWith('đã rút')) return 'approved';
      if (s === 'rejected') return 'rejected';
      return 'pending';
    };
    const mine = [
      ...(currentSwaps || [])
        .filter(s => s.fromId === uid && s.taskId !== 'SHIFT_ADJUST')
        .map(s => ({ kind: 'swap', id: s.id, title: `Đổi ca: ${s.currentShift || s.taskId}`, sub: `${s.toName || 'Chờ điều phối'} · ${s.reason}`, status: normalizeReqStatus(s.status) })),
      ...(currentLeaves || [])
        .filter(l => l.memberId === uid)
        .map(l => ({ kind: 'leave', id: l.id, title: `Xin rút ca: ${l.taskId}`, sub: l.reason, status: normalizeReqStatus(l.status) }))
    ];
    if (mine.length === 0) {
      mount(reqBox, el('div', { className: 'empty-card', style: { padding: '12px' } }, 'Bạn chưa gửi yêu cầu đổi hoặc rút ca nào.'));
    } else {
      mount(reqBox, [
        el('div', { className: 'field-label-mono', style: { marginTop: '4px' } }, 'Yêu cầu bạn đã gửi'),
        ...mine.map(r => {
          const stText = r.status === 'approved' ? 'Đã duyệt' : (r.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt');
          const stClass = r.status === 'approved' ? 'ready-badge-pill' : (r.status === 'rejected' ? 'btn-mini btn-mini-rose' : 'role-pill-badge');
          return el('div', { className: 'dispatch-card', style: { padding: '12px', gap: '6px' } },
            el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
              el('span', { style: { fontSize: '12.5px', fontWeight: '700', color: 'var(--text-primary)' } }, r.title),
              el('span', { className: stClass, style: { flexShrink: '0', whiteSpace: 'nowrap' } }, stText)
            ),
            el('div', { style: { fontSize: '11.5px', color: 'var(--text-secondary)' } }, r.sub),
            r.status === 'pending'
              ? el('button', { type: 'button', className: 'btn-mini btn-mini-rose', style: { alignSelf: 'flex-start' }, onClick: () => cancelMemberRequest(r.kind, r.id) }, 'Hủy đơn')
              : null
          );
        })
      ]);
    }
  }
}

async function submitMemberRequest(kind) {
  if (!currentUser || isMemberReqSubmitting) return;
  const isSwap = kind === 'swap';
  const taskId = document.getElementById('selMissionTaskId')?.value || '';
  if (!taskId) {
    showToast(isSwap ? 'Vui lòng đăng ký nhận ca trước khi gửi đơn đổi ca.' : 'Vui lòng đăng ký nhận ca trước khi xin rút ca.');
    return;
  }
  isMemberReqSubmitting = true;
  try {
    return await withSubmitLock(isSwap ? 'btnSubmitMemberSwap' : 'btnSubmitMemberLeave', async () => {
      const task = (currentTasks || []).find(t => t.id === taskId);
      const rawReason = (document.getElementById('iptMissionReason')?.value || '').trim();
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      if (isSwap) {
        const toId = document.getElementById('selMissionTargetMember')?.value || '';
        const target = toId ? getMemberById(toId) : null;
        const swapObj = {
          id: 'SWAP_' + nowMs, taskId, taskTitle: task ? task.title : taskId,
          fromId: currentUser.id, fromName: currentUser.hoTen, fromClass: currentUser.lop,
          toId: toId || 'CA_DIEU_PHOI', toName: target ? target.hoTen : 'Ban Điều Phối sắp xếp',
          currentShift: task ? `${task.location} (${task.time})` : taskId,
          reason: rawReason || 'Đổi lịch cá nhân', type: target ? 'swap' : 'transfer',
          status: 'pending', createdAt: nowIso, localCreatedAt: nowMs
        };
        currentSwaps.unshift(swapObj);
        dispatchBackendMutation('CREATE_SWAP', swapObj);
      } else {
        const leaveObj = {
          id: 'LEAVE_' + nowMs, taskId, taskTitle: task ? task.title : taskId,
          memberId: currentUser.id, memberName: currentUser.hoTen, dept: currentUser.boMon || '',
          timeLabel: task ? `${task.location} · ${task.time}` : `Ca ${taskId}`,
          reason: rawReason || 'Xin vắng có lý do', urgent: false,
          status: 'pending', createdAt: nowIso, localCreatedAt: nowMs
        };
        currentLeaves.unshift(leaveObj);
        dispatchBackendMutation('CREATE_LEAVE', leaveObj);
      }
      safeSetValue('iptMissionReason', '');
      saveLocalState();
      renderDispatchHub();
      syncNotificationsUI();
      await closeTaskMissionModal();
      showToast(isSwap ? 'Đã gửi yêu cầu đổi ca tới Ban Điều Phối!' : 'Đã gửi đơn xin rút ca chờ duyệt!');
    });
  } finally {
    isMemberReqSubmitting = false;
  }
}

function submitMemberSwapRequest() { return submitMemberRequest('swap'); }
function submitMemberLeaveRequest() { return submitMemberRequest('leave'); }

let activeScheduleFilter = 'all';

function renderActivityScheduleList(filter = activeScheduleFilter) {
  activeScheduleFilter = filter || 'all';
  document.querySelectorAll('#schedule-filter-chips .filter-chip').forEach((chip) => {
    const active = chip.dataset.scheduleFilter === activeScheduleFilter;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const container = document.getElementById('activity-schedule-list');
  if (!container) return;
  const list = (currentTasks || []).filter((t) => {
    if (!t) return false;
    if (activeScheduleFilter === 'all') return true;
    return (t.category || 'shift') === activeScheduleFilter;
  });
  if (list.length === 0) {
    mount(container, el('div', { className: 'empty-box' }, 'Chưa có lịch ca trực hoặc sinh hoạt nào trong mục này.'));
    return;
  }
  const nodes = list.map((t) => {
    const occ = getTaskOccupancy(t, currentUser ? currentUser.id : '');
    const isAct = (t.category || 'shift') === 'activity';
    const joined = occ.isMine;
    const deptCount = Array.isArray(t.deptQuotas) && t.deptQuotas.length > 0 ? t.deptQuotas.length : 1;
    const occStr = `${String(occ.occupied.length).padStart(2, '0')}/${String(occ.quota).padStart(2, '0')}`;
    const cardBorder = isAct
      ? 'border-teal-100/90 shadow-[0_2px_12px_rgba(13,148,136,0.06)]'
      : 'border-sky-100/90 shadow-[0_2px_12px_rgba(2,132,199,0.06)]';
    const badgeCls = isAct
      ? 'text-[10.5px] font-bold text-teal-700 bg-teal-100 px-2.5 py-0.5 rounded-full font-mono'
      : 'text-[10.5px] font-bold text-sky-700 bg-sky-100 px-2.5 py-0.5 rounded-full font-mono';
    const countCls = isAct ? 'text-teal-700 font-mono' : 'text-sky-700 font-mono';
    const actionEl = currentUser && currentUser.isAdmin
      ? el('button', {
          type: 'button',
          className: 'spring-tap text-[11px] font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 px-3 py-1 rounded-lg shadow-xs',
          onClick: () => switchSheetDialog('activity-schedule-modal', 'approve-shift-modal', () => switchApproveTab('shifts'))
        }, 'Điều phối')
      : joined
        ? el('span', { className: 'text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-1 rounded-lg' }, 'Đã nhận ca')
        : el('button', {
            type: 'button',
            className: isAct
              ? 'spring-tap text-[11px] font-semibold text-white bg-gradient-to-r from-teal-600 to-cyan-500 px-3 py-1 rounded-lg shadow-xs'
              : 'spring-tap text-[11px] font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 px-3 py-1 rounded-lg shadow-xs',
            onClick: () => switchSheetDialog('activity-schedule-modal', 'task-mission-modal', () => openTaskMissionModal('shifts'))
          }, isAct ? 'Đăng ký' : 'Nhận ca');

    return el('div', { className: `schedule-item-card p-3.5 rounded-2xl bg-white/95 border ${cardBorder} space-y-2` }, [
      el('div', { className: 'flex items-center justify-between gap-2' }, [
        el('span', { className: badgeCls }, isAct ? 'Ca sinh hoạt' : 'Ca trực'),
        el('span', { className: 'text-[11px] font-mono font-semibold text-slate-500' }, `${t.date || 'Linh hoạt'} • ${t.time || ''}`)
      ]),
      el('div', {}, [
        el('h4', { className: 'text-[13.5px] font-bold text-slate-900' }, t.title || 'Ca hoạt động'),
        el('p', { className: 'text-[11.5px] text-slate-500 mt-0.5' }, `${t.location || 'Sân CLB'}${t.leaderName ? ` • Phụ trách: ${t.leaderName}` : ''}`)
      ]),
      el('div', { className: 'flex items-center justify-between pt-2 border-t border-slate-100' }, [
        el('span', { className: 'text-[11px] font-medium text-slate-600' }, [
          `${deptCount} ban • `,
          el('strong', { className: countCls }, occStr),
          ' người'
        ]),
        actionEl
      ])
    ]);
  });
  mount(container, nodes);
}

function openActivityScheduleModal(filter = 'all') {
  renderActivityScheduleList(filter);
  openSheetDialog('activity-schedule-modal');
}

function closeActivityScheduleModal() {
  return closeSheetDialog('activity-schedule-modal');
}

// ==================== STITCH V14 DEDICATED CA SINH HOẠT MODAL ====================
let activeSinhHoatDept = 'Ban Nhân Sự';
let activeSinhHoatCapacity = 20;

function renderSinhHoatDeptChips() {
  const box = document.getElementById('sh-dept-selector');
  if (!box) return;
  const chips = ALL_DEPARTMENTS.map((dept) => {
    const active = dept === activeSinhHoatDept;
    return el('button', {
      type: 'button',
      className: active
        ? 'spring-tap h-8 px-3 rounded-full text-[11.5px] font-bold bg-gradient-to-r from-teal-600 to-cyan-500 text-white shadow-[0_2px_8px_rgba(13,148,136,0.28)] border border-transparent transition-gpu'
        : 'spring-tap h-8 px-3 rounded-full text-[11.5px] font-semibold bg-white/95 text-slate-700 border border-teal-200/80 hover:border-teal-300 shadow-[0_1px_4px_rgba(13,148,136,0.06)] transition-gpu',
      onClick: () => selectSinhHoatDept(dept)
    }, dept);
  });
  mount(box, chips);
}

function selectSinhHoatDept(dept) {
  activeSinhHoatDept = dept || ALL_DEPARTMENTS[0] || 'Ban Nhân Sự';
  safeSetText('sh-active-dept-badge', activeSinhHoatDept);
  safeSetText('sh-scope-note', `Mở đăng ký riêng cho ${activeSinhHoatDept}`);
  safeSetText('btn-submit-sinhhoat', `+ Mở Ca Sinh Hoạt • ${activeSinhHoatDept}`);
  renderSinhHoatDeptChips();
}

function adjustSinhHoatCapacity(delta) {
  activeSinhHoatCapacity = Math.max(2, Math.min(100, activeSinhHoatCapacity + Number(delta || 0)));
  safeSetText('sh-capacity', String(activeSinhHoatCapacity));
}

function openSinhHoatModal() {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Admin mới có quyền mở ca sinh hoạt.', 'error');
    return;
  }
  activeSinhHoatDept = currentUser.boMon || ALL_DEPARTMENTS[0] || 'Ban Nhân Sự';
  activeSinhHoatCapacity = 20;
  safeSetValue('sh-name', '');
  safeSetValue('sh-location', 'Sân Thể Thao UHD');
  safeSetValue('sh-time', '17:30 - 19:30');
  safeSetValue('sh-pic', currentUser.hoTen || 'Ban Chủ Nhiệm');
  safeSetText('sh-pic-avatar', getSportPassInitials(currentUser.hoTen || 'PT'));
  safeSetText('sh-capacity', String(activeSinhHoatCapacity));
  selectSinhHoatDept(activeSinhHoatDept);
  openSheetDialog('sinhhoat-modal');
}

function closeSinhHoatModal() {
  return closeSheetDialog('sinhhoat-modal');
}

async function submitSinhHoatSession() {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Admin mới có quyền mở ca sinh hoạt.', 'error');
    return;
  }
  return withSubmitLock('btn-submit-sinhhoat', async () => {
    const title = (document.getElementById('sh-name')?.value || '').trim();
    const location = (document.getElementById('sh-location')?.value || '').trim() || 'Sân Thể Thao UHD';
    const timeStr = (document.getElementById('sh-time')?.value || '').trim() || '17:30 - 19:30';
    const pic = (document.getElementById('sh-pic')?.value || '').trim() || currentUser.hoTen || 'Ban Chủ Nhiệm';
    if (!title) {
      showToast('Vui lòng nhập nội dung / tên ca sinh hoạt.', 'error');
      document.getElementById('sh-name')?.focus();
      return;
    }
    const now = new Date();
    const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const newId = `SH_${Date.now().toString(36).toUpperCase()}`;
    const taskObj = {
      id: newId,
      title,
      category: 'activity',
      date: dateStr,
      time: timeStr,
      location,
      quota: activeSinhHoatCapacity,
      leaderId: currentUser.id,
      leaderName: pic,
      deptQuotas: [{ dept: activeSinhHoatDept, count: activeSinhHoatCapacity }],
      joinedMembers: [],
      assignedMembers: [],
      checkedInMembers: [],
      waitlistMembers: [],
      status: 'open'
    };
    currentTasks = deduplicateTasks([taskObj, ...(currentTasks || [])]);
    saveLocalState();
    renderDispatchHub();
    dispatchBackendMutation('CREATE_TASK', {
      taskId: newId,
      title,
      category: 'activity',
      date: dateStr,
      time: timeStr,
      location,
      quota: activeSinhHoatCapacity,
      leaderId: currentUser.id,
      leaderName: pic,
      deptQuotas: JSON.stringify(taskObj.deptQuotas),
      adminActorId: currentUser.id
    });
    await closeSinhHoatModal();
    openSuccessCelebration({
      kicker: '• CA SINH HOẠT RIÊNG BAN',
      title: 'Đã mở ca sinh hoạt!',
      descNodes: ['Đã phát hành ', el('strong', {}, title), ` cho ${activeSinhHoatDept} (${activeSinhHoatCapacity} nhân sự).`]
    });
  });
}
