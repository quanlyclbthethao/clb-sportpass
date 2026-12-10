// SportPass V11.0 — Approve Dispatch Hub, Requests FLIP Resolution & Scanner Selector

function replayTabEntrance(elNode) {
  if (!elNode) return;
  elNode.classList.remove('tab-pane-anim');
  requestAnimationFrame(() => elNode.classList.add('tab-pane-anim'));
}

function updatePendingBadges() {
  const swapsCount = (currentSwaps || []).filter(s => s.status === 'pending').length;
  const leavesCount = (currentLeaves || []).filter(l => l.status === 'pending').length;
  const total = swapsCount + leavesCount;

  safeSetText('approve-btn-label', 'Duyệt ca');
  safeSetText('approve-header-count', `${total} đơn mới`);
  safeSetText('tab-count-swap', String(swapsCount));
  safeSetText('tab-count-leave', String(leavesCount));
  safeSetText('approve-all-btn-label', total > 0 ? `Duyệt tất cả (${total} yêu cầu)` : 'Không có đơn chờ duyệt');

  const dot = document.getElementById('approve-corner-dot');
  if (dot) {
    dot.textContent = String(total);
    dot.classList.toggle('hidden', total === 0);
  }

  const btnAll = document.getElementById('btnApproveAllRequests');
  if (btnAll) btnAll.disabled = total === 0;
}

function openApproveShiftModal(tabName = 'swap') {
  if (!currentUser || !currentUser.isAdmin) {
    openTaskMissionModal('shifts');
    return;
  }
  switchApproveTab(tabName);
  openSheetDialog('approve-shift-modal');
}

function closeApproveShiftModal() {
  return closeSheetDialog('approve-shift-modal');
}

function switchApproveTab(tabName) {
  currentApproveSubTab = tabName || 'swap';
  const tabs = ['swap', 'leave', 'shifts', 'scanner'];
  tabs.forEach((t) => {
    const btn = document.getElementById(`approve-tab-${t}`);
    if (btn) {
      const isAct = t === currentApproveSubTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    }
  });

  const tabGroup = document.querySelector('#approve-shift-modal .sheet-seg-tabs');
  const activeTabBtn = document.getElementById(`approve-tab-${currentApproveSubTab}`);
  if (tabGroup && activeTabBtn && typeof syncSlidingTabPill === 'function') {
    syncSlidingTabPill(tabGroup, activeTabBtn, document.getElementById('approve-shift-modal')?.open);
  }

  const isScanner = currentApproveSubTab === 'scanner';
  const listPanelEl = document.getElementById('approve-list-panel');
  const cardsEl = document.getElementById('approve-cards-container');
  const scanEl = document.getElementById('approve-scanner-panel');
  const footerEl = document.getElementById('approve-sheet-footer');

  if (listPanelEl) listPanelEl.classList.toggle('hidden', isScanner);
  if (cardsEl) cardsEl.classList.toggle('hidden', isScanner);
  if (scanEl) scanEl.classList.toggle('hidden', !isScanner);
  if (footerEl) footerEl.classList.toggle('hidden', currentApproveSubTab !== 'swap' && currentApproveSubTab !== 'leave');

  if (!isScanner) {
    stopQrCameraStream();
    replayTabEntrance(cardsEl);
  } else {
    populateScanTaskSelector();
    renderScannerCheckedInList();
    replayTabEntrance(scanEl);
  }

  renderDispatchHub();
}

function renderDispatchEmptyCard(title, subtitle) {
  return el('div', { className: 'empty-card' },
    el('div', { className: 'empty-card-icon', 'aria-hidden': 'true' }, spIconNode('check', 18)),
    el('div', { className: 'empty-card-title' }, title),
    el('div', { className: 'empty-card-sub' }, subtitle)
  );
}

function renderDispatchHub() {
  updatePendingBadges();
  populateScanTaskSelector();
  renderMissionSheetPanels();
  if (document.getElementById('qr-modal')?.open) {
    updateQrPassDisplay();
  }

  const container = document.getElementById('approve-cards-container');
  if (!container) return;

  if (currentApproveSubTab === 'swap') {
    const pendingSwaps = (currentSwaps || []).filter(s => s.status === 'pending');
    if (pendingSwaps.length === 0) {
      mount(container, renderDispatchEmptyCard('Không có đơn đổi ca chờ duyệt', 'Tất cả yêu cầu đổi hoặc chuyển ca đã được xử lý gọn.'));
      return;
    }
    const cards = pendingSwaps.map((s) => {
      const fromMember = (membersDirectory || []).find(m => m && m.id === s.fromId);
      const fromCode = fromMember ? getDisplayStudentCode(fromMember) : '';
      const idSub = fromCode ? `ID: ${s.fromId} · MSSV: ${fromCode}` : `ID: ${s.fromId}`;
      return el('article', { className: 'dispatch-card', dataset: { reqId: s.id } },
        el('div', { className: 'dispatch-head' },
          el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', minWidth: '0', flex: '1' } },
            el('div', { className: 'avatar-initials-circle' }, getSportPassInitials(s.fromName)),
            el('div', { style: { minWidth: '0', flex: '1' } },
              el('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                el('span', { style: { fontSize: '13.5px', fontWeight: '700', color: 'var(--text-primary)' } }, s.fromName),
                s.fromClass ? el('span', { className: 'member-meta-tag' }, s.fromClass) : null
              ),
              el('div', { className: 'font-mono', style: { fontSize: '11px', color: 'var(--text-muted)' } }, idSub)
            )
          ),
          el('span', { className: 'role-pill-badge' }, 'Đổi ca')
        ),
        el('div', { className: 'dispatch-info-box' },
          el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
            el('span', { style: { color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: '0' } }, 'Ca hiện tại:'),
            el('strong', { style: { color: 'var(--text-primary)', textAlign: 'right' } }, s.currentShift || s.taskId)
          ),
          el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
            el('span', { style: { color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: '0' } }, s.type === 'transfer' ? 'Đề xuất chuyển:' : 'Hoán đổi với:'),
            el('strong', { style: { color: s.type === 'transfer' ? 'var(--accent-text)' : 'var(--success-text)', textAlign: 'right' } }, s.toName)
          ),
          el('div', { style: { borderTop: '1px solid var(--border-subtle)', paddingTop: '6px', marginTop: '4px', color: 'var(--text-secondary)' } },
            el('strong', {}, 'Lý do: '),
            s.reason
          )
        ),
        el('div', { className: 'dispatch-btn-pair' },
          el('button', { type: 'button', className: 'btn-card-reject', onClick: (ev) => animateAndResolveRequest(ev, 'swap', s.id, false) }, 'Từ chối'),
          el('button', { type: 'button', className: 'btn-card-approve water-ripple-target', onClick: (ev) => animateAndResolveRequest(ev, 'swap', s.id, true) },
            spIconNode('check', 14), el('span', {}, 'Phê duyệt')
          )
        )
      );
    });
    mount(container, cards);
    return;
  }

  if (currentApproveSubTab === 'leave') {
    const pendingLeaves = (currentLeaves || []).filter(l => l.status === 'pending');
    if (pendingLeaves.length === 0) {
      mount(container, renderDispatchEmptyCard('Không có đơn xin vắng hoặc chi viện', 'Nhân sự các ca trực hiện đều đang sẵn sàng.'));
      return;
    }
    const cards = pendingLeaves.map((l) =>
      el('article', { className: `dispatch-card${l.urgent ? ' urgent' : ''}`, dataset: { reqId: l.id } },
        el('div', { className: 'dispatch-head' },
          el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', minWidth: '0', flex: '1' } },
            el('div', { className: 'avatar-initials-circle amber' }, getSportPassInitials(l.memberName)),
            el('div', { style: { minWidth: '0', flex: '1' } },
              el('div', { style: { fontSize: '13.5px', fontWeight: '700', color: 'var(--text-primary)' } }, `${l.memberName}`),
              el('div', { style: { fontSize: '11px', color: 'var(--text-muted)' } }, l.timeLabel || `Ca ${l.taskId} • ${l.memberId}`)
            )
          ),
          el('span', { className: l.urgent ? 'urgent-pill-badge' : 'role-pill-badge' }, l.urgent ? 'Chi viện khẩn' : 'Xin vắng')
        ),
        el('div', { className: 'dispatch-info-box' },
          el('span', { style: { color: 'var(--text-primary)', lineHeight: '1.45' } }, l.reason)
        ),
        el('div', { className: 'dispatch-btn-pair' },
          el('button', { type: 'button', className: 'btn-card-reject', onClick: (ev) => animateAndResolveRequest(ev, 'leave', l.id, false) }, 'Từ chối'),
          el('button', { type: 'button', className: 'btn-card-approve water-ripple-target', onClick: (ev) => animateAndResolveRequest(ev, 'leave', l.id, true) },
            spIconNode('check', 14), el('span', {}, 'Phê duyệt')
          )
        )
      )
    );
    mount(container, cards);
    return;
  }

  const list = deduplicateTasks(currentTasks || []);
  currentTasks = list;
  if (list.length === 0) {
    mount(container, renderDispatchEmptyCard('Chưa có ca trực nào', 'Nhấn "Tạo ca trực" để lên lịch và phân bổ thành viên.'));
    return;
  }

  const uid = currentUser ? currentUser.id : '';
  const isAdmin = Boolean(currentUser && currentUser.isAdmin);
  const shiftCards = list.map((t) => {
    const { occupied, quota, isMine, isChecked } = getTaskOccupancy(t, uid);
    const progress = Math.min(1, occupied.length / quota);
    const catLabel = t.category === 'activity' ? 'Ca sinh hoạt' : 'Ca trực';

    const actions = [];
    if (isChecked) actions.push(el('button', { type: 'button', className: 'btn-mini btn-mini-emerald', disabled: true }, 'Đã điểm danh'));
    else if (isMine) actions.push(el('button', { type: 'button', className: 'btn-mini btn-mini-sky', onClick: () => switchSheetDialog('approve-shift-modal', 'qr-modal', () => { activeQrTaskId = t.id; startQrCountdown(); }) }, 'Mã QR vào ca'));
    else if (occupied.length < quota) actions.push(el('button', { type: 'button', className: 'btn-mini btn-mini-sky', onClick: () => handleClaimTask(t.id, false) }, 'Nhận ca trực'));

    if (isAdmin) {
      actions.push(
        el('button', { type: 'button', className: 'btn-mini btn-mini-soft', onClick: () => runSmartRotationForTask(t.id) }, 'Xoay tua'),
        el('button', { type: 'button', className: 'btn-mini btn-mini-soft', onClick: () => switchSheetDialog('approve-shift-modal', 'create-shift-modal', () => openCreateShiftModal(t.id, true)) }, 'Sửa'),
        el('button', { type: 'button', className: 'btn-mini btn-mini-rose', onClick: () => deleteShiftDirect(t.id) }, 'Xóa')
      );
    }

    return el('article', { className: 'dispatch-card', dataset: { flipKey: `TASK_${t.id}` } },
      el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
        el('span', { className: 'font-mono', style: { fontSize: '11px', color: 'var(--accent-text)', fontWeight: '600' } }, `${t.id} · ${occupied.length}/${quota} nhân sự`),
        el('span', { className: t.category === 'activity' ? 'ready-badge-pill' : 'role-pill-badge' }, catLabel)
      ),
      el('div', { style: { fontSize: '14px', fontWeight: '700', color: 'var(--text-primary)' } }, t.title),
      el('div', { className: 'shift-progress-track' }, el('div', { className: 'shift-progress-fill', style: { '--progress': String(progress) } })),
      el('div', { style: { fontSize: '12px', color: 'var(--text-secondary)' } }, `${t.location} · ${t.time}`),
      el('div', { className: 'mini-action-grid' }, actions)
    );
  });
  mount(container, shiftCards);
}

function applySwapApproval(swap) {
  if (!swap) return;
  swap.status = 'approved';
  const task = (currentTasks || []).find(t => t.id === swap.taskId);
  if (task) {
    task.joinedMembers = (task.joinedMembers || []).filter(id => id !== swap.fromId);
    task.assignedMembers = (task.assignedMembers || []).filter(id => id !== swap.fromId);
    task.waitlist = (Array.isArray(task.waitlist) ? task.waitlist : []).filter(id => id !== swap.fromId);
    if (Array.isArray(task.checkedInMembers) && task.checkedInMembers.includes(swap.fromId)) {
      task.checkedInMembers = task.checkedInMembers.filter(id => id !== swap.fromId);
      adjustMemberCounter(swap.fromId, task.category === 'activity' ? 'activity' : 'shift', -1, 'task');
    }
    if (swap.toId && !swap.toId.startsWith('CA_')) {
      const targetExists = (membersDirectory || []).some(m => m && m.id === swap.toId);
      if (targetExists && !task.joinedMembers.includes(swap.toId) && !task.assignedMembers.includes(swap.toId)) {
        task.joinedMembers.push(swap.toId);
        task.waitlist = task.waitlist.filter(id => id !== swap.toId);
      }
    } else {
      const { occupied, quota } = getTaskOccupancy(task);
      if (task.waitlist.length > 0 && occupied.length < quota) {
        const promoted = task.waitlist.shift();
        if (promoted && !task.joinedMembers.includes(promoted)) task.joinedMembers.push(promoted);
      }
    }
    dispatchBackendMutation('CREATE_TASK', task);
  }
}

function applyLeaveApproval(leave) {
  if (!leave) return;
  leave.status = 'approved';
  const task = (currentTasks || []).find(t => t.id === leave.taskId);
  if (task) {
    task.joinedMembers = (task.joinedMembers || []).filter(id => id !== leave.memberId);
    task.assignedMembers = (task.assignedMembers || []).filter(id => id !== leave.memberId);
    task.waitlist = (task.waitlist || []).filter(id => id !== leave.memberId);

    if (Array.isArray(task.checkedInMembers) && task.checkedInMembers.includes(leave.memberId)) {
      task.checkedInMembers = task.checkedInMembers.filter(id => id !== leave.memberId);
      adjustMemberCounter(leave.memberId, task.category === 'activity' ? 'activity' : 'shift', -1, 'task');
    }

    const { occupied, quota } = getTaskOccupancy(task);
    if (task.waitlist.length > 0 && occupied.length < quota) {
      const promoted = task.waitlist.shift();
      if (promoted && !task.joinedMembers.includes(promoted)) {
        task.joinedMembers.push(promoted);
      }
    }
    dispatchBackendMutation('CREATE_TASK', task);
  }
}

function animateAndResolveRequest(ev, kind, reqId, isApproved) {
  if (!currentUser || !currentUser.isAdmin) return;
  const card = ev && ev.currentTarget ? ev.currentTarget.closest('.dispatch-card') : null;
  if (card) {
    if (card.dataset.resolving === '1') return;
    card.dataset.resolving = '1';
    card.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    card.classList.add('dismissing');
  }
  setTimeout(() => resolveRequestAction(kind, reqId, isApproved), card ? 200 : 0);
}

function resolveRequestAction(kind, reqId, isApproved) {
  if (!currentUser || !currentUser.isAdmin) return;
  const isSwap = kind === 'swap';
  const item = (isSwap ? currentSwaps : currentLeaves || []).find(x => x.id === reqId);
  if (!item || item.status !== 'pending') return;
  if (isApproved) {
    if (isSwap) applySwapApproval(item);
    else applyLeaveApproval(item);
  } else {
    item.status = 'rejected';
  }
  dispatchBackendMutation(isSwap ? 'RESOLVE_SWAP' : 'RESOLVE_LEAVE', {
    id: item.id,
    status: isApproved ? 'approved' : 'rejected',
    resolvedBy: currentUser.id
  });
  saveLocalState();
  renderProfileData();
  const cardsContainer = document.getElementById('approve-cards-container');
  if (cardsContainer && typeof playFlipReflow === 'function') {
    playFlipReflow(cardsContainer, () => renderDispatchHub());
  } else {
    renderDispatchHub();
  }
  syncNotificationsUI();
  const who = isSwap ? item.fromName : item.memberName;
  showToast(isApproved ? `Đã phê duyệt yêu cầu của ${who}.` : `Đã từ chối đơn của ${who}.`);
}

async function approveAllPendingRequests() {
  if (!currentUser || !currentUser.isAdmin) return;
  return withSubmitLock('btnApproveAllRequests', async () => {
    const pendingSwaps = (currentSwaps || []).filter(s => s.status === 'pending');
    const pendingLeaves = (currentLeaves || []).filter(l => l.status === 'pending');
    const count = pendingSwaps.length + pendingLeaves.length;
    if (count === 0) return;

    pendingSwaps.forEach((s) => {
      applySwapApproval(s);
      dispatchBackendMutation('RESOLVE_SWAP', { id: s.id, status: 'approved', resolvedBy: currentUser.id });
    });
    pendingLeaves.forEach((l) => {
      applyLeaveApproval(l);
      dispatchBackendMutation('RESOLVE_LEAVE', { id: l.id, status: 'approved', resolvedBy: currentUser.id });
    });

    saveLocalState();
    renderProfileData();
    renderDispatchHub();
    syncNotificationsUI();
    await closeApproveShiftModal();

    openSuccessCelebration({
      kicker: '• SPORTPASS PRO DISPATCH',
      title: `Đã phê duyệt ${count} yêu cầu điều động!`,
      descNodes: ['Các ca trực đã được cập nhật lịch trình và đồng bộ tự động tới các thành viên liên quan.']
    });
  });
}

function populateScanTaskSelector() {
  const sel = document.getElementById('selScanTaskId');
  if (!sel) return;
  const preferred = currentScanTargetTaskId || sel.value;
  const activeTasks = deduplicateTasks(currentTasks || []);
  if (activeTasks.length === 0) {
    currentScanTargetTaskId = '';
    mount(sel, el('option', { value: '', disabled: true, selected: true }, 'Chưa có ca trực nào — tạo ca trước khi quét'));
    return;
  }
  const opts = activeTasks.map(t => el('option', { value: t.id }, `${t.id} — ${t.title}`));
  mount(sel, opts);
  if (preferred && activeTasks.some(t => t.id === preferred)) {
    sel.value = preferred;
    currentScanTargetTaskId = preferred;
  } else if (sel.options.length > 0) {
    sel.value = sel.options[0].value;
    currentScanTargetTaskId = sel.options[0].value;
  }
}
