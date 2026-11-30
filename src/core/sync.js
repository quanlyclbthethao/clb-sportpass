// SportPass V9.0 — Session-Safe Bidirectional Google Apps Script Sync, Tombstones & Lazy Renders

let syncInFlightPromise = null;
let syncAbortController = null;

function enqueueOfflineMutation(type, payload) {
  offlineMutationQueue.push({
    id: 'MUT_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    type,
    payload: payload || {},
    createdAt: Date.now()
  });
  saveLocalState();
}

function reconcileMutationResponse(type, payload, data) {
  if (!data || data.success !== true) return;
  if ((type === 'REGISTER_MEMBER' || type === 'ADD_MEMBER') && payload && data.member) {
    const serverMem = normalizeMember(data.member);
    if (!serverMem) return;
    const prevId = String(payload.id || '').trim();
    if (prevId && serverMem.id !== prevId) {
      const oldHash = localStorage.getItem('CLB_USER_PASS_HASH_' + prevId);
      if (oldHash) {
        try {
          localStorage.setItem('CLB_USER_PASS_HASH_' + serverMem.id, oldHash);
          localStorage.removeItem('CLB_USER_PASS_HASH_' + prevId);
        } catch (e) {}
      }
      removeCustomMember(prevId);
      if (currentUser && currentUser.id === prevId) {
        currentUser = serverMem;
        window.currentUser = currentUser;
        if (typeof persistUserSession === 'function') persistUserSession(currentUser);
      }
    }
    upsertCustomMember(serverMem);
    rebuildMembersDirectory();
    if (typeof renderProfileData === 'function' && currentUser && currentUser.id === serverMem.id) renderProfileData();
    if (document.getElementById('members-modal')?.open && typeof renderMembersModalList === 'function') {
      renderMembersModalList();
    }
    return;
  }
  if (type === 'DELETE_MEMBER' && payload && payload.memberId) {
    saveDeletedMemberId(payload.memberId);
    removeCustomMember(payload.memberId);
    rebuildMembersDirectory();
    if (document.getElementById('members-modal')?.open && typeof renderMembersModalList === 'function') {
      renderMembersModalList();
    }
    return;
  }
  if (type === 'UPDATE_PROFILE' && payload && payload.memberId) {
    clearMemberOverrideKeys(payload.memberId, ['hoTen', 'studentCode', 'mssv', 'lop', 'boMon', 'cacBan', 'chucVu', 'sdt', 'ice']);
    return;
  }
  if (type === 'UPDATE_ROLE' && payload && payload.memberId) {
    const custom = getCustomAdminRoles();
    if (custom[payload.memberId]) {
      custom[payload.memberId].synced = true;
      saveCustomAdminRoles(custom);
    }
    return;
  }
  if (type === 'SHIFT_ADJUST' && payload && payload.memberId && typeof data.newShifts === 'number') {
    const mid = String(payload.memberId).trim();
    const isActivity = payload.metric === 'activity';
    const offsetKey = isActivity ? 'activityOffset' : 'shiftOffset';
    const serverTotal = Math.max(0, Number(data.newShifts) || 0);
    const delta = Number(payload.delta) || 0;
    const counts = getMemberTaskCheckinCounts(mid);
    const taskCount = isActivity ? counts.activitiesCheckedIn : counts.shiftsCheckedIn;

    serverMemberCounters[mid] = Object.assign(
      {},
      serverMemberCounters[mid] || {},
      isActivity ? { soCaSinhHoat: serverTotal } : { soCaHoanThanh: serverTotal }
    );

    let nextOffset = 0;
    const applyOne = (m) => {
      const curOffset = Number(m[offsetKey]) || 0;
      const targetDisplayed = Math.max(0, serverTotal + (curOffset - delta));
      const baseVal = Math.max(serverTotal, taskCount);
      nextOffset = targetDisplayed - baseVal;
      if (isActivity) {
        m.soCaSinhHoat = serverTotal;
      } else {
        m.soCaHoanThanh = serverTotal;
        m.soCa = serverTotal;
      }
      m[offsetKey] = nextOffset;
    };

    for (const m of (membersDirectory || [])) {
      if (m && m.id === mid) applyOne(m);
    }
    if (currentUser && currentUser.id === mid) {
      applyOne(currentUser);
      if (typeof persistUserSession === 'function') persistUserSession(currentUser);
    }

    if (nextOffset === 0) clearMemberOverrideKeys(mid, [offsetKey]);
    else saveMemberOverride(mid, { [offsetKey]: nextOffset });

    saveLocalState();
    if (currentUser && currentUser.id === mid && typeof renderProfileData === 'function') renderProfileData();
    if (document.getElementById('members-modal')?.open && typeof renderMembersModalList === 'function') renderMembersModalList();
  }
}

function buildMutationUrl(mut) {
  const p = mut.payload || {};
  if (mut.type === 'DELETE_TASK') return `${GAS_API_URL}?action=deleteTask&taskId=${encodeURIComponent(p.taskId || '')}`;
  if (mut.type === 'CREATE_TASK') return `${GAS_API_URL}?action=createTask&task=${encodeURIComponent(JSON.stringify(p))}`;
  if (mut.type === 'CLAIM_TASK') return `${GAS_API_URL}?action=claimTask&taskId=${encodeURIComponent(p.taskId || '')}&memberId=${encodeURIComponent(p.memberId || '')}&waitlist=${Boolean(p.waitlist)}`;
  if (mut.type === 'WITHDRAW_TASK') return `${GAS_API_URL}?action=withdrawTask&taskId=${encodeURIComponent(p.taskId || '')}&memberId=${encodeURIComponent(p.memberId || '')}&reason=${encodeURIComponent(p.reason || '')}`;
  if (mut.type === 'QR_CHECKIN') return `${GAS_API_URL}?action=checkinMember&taskId=${encodeURIComponent(p.taskId || '')}&memberId=${encodeURIComponent(p.memberId || '')}&adminId=${encodeURIComponent(p.scannerId || p.adminId || '')}`;
  if (mut.type === 'SHIFT_ADJUST') return `${GAS_API_URL}?action=adjustMemberShifts&memberId=${encodeURIComponent(p.memberId || '')}&delta=${encodeURIComponent(p.delta || 0)}&metric=${encodeURIComponent(p.metric || 'shift')}&reason=${encodeURIComponent(p.reason || '')}&adminActorId=${encodeURIComponent(p.adminActorId || '')}`;
  if (mut.type === 'UPDATE_ROLE') return `${GAS_API_URL}?action=updateMemberRole&memberId=${encodeURIComponent(p.memberId || '')}&isAdmin=${Boolean(p.isAdmin)}&isShiftLeader=${Boolean(p.isShiftLeader)}&adminActorId=${encodeURIComponent(p.adminActorId || '')}`;
  if (mut.type === 'UPDATE_PROFILE') return `${GAS_API_URL}?action=updateProfile&memberId=${encodeURIComponent(p.memberId || '')}&adminActorId=${encodeURIComponent(currentUser ? currentUser.id : '')}&hoTen=${encodeURIComponent(p.hoTen || '')}&studentCode=${encodeURIComponent(p.studentCode || '')}&lop=${encodeURIComponent(p.lop || '')}&boMon=${encodeURIComponent(p.boMon || '')}&chucVu=${encodeURIComponent(p.chucVu || '')}&sdt=${encodeURIComponent(p.sdt || '')}&ice=${encodeURIComponent(p.ice || '')}&yTe=${encodeURIComponent(p.yTe || '')}`;
  if (mut.type === 'REGISTER_MEMBER') return `${GAS_API_URL}?action=registerMember&member=${encodeURIComponent(JSON.stringify(p))}`;
  if (mut.type === 'ADD_MEMBER') return `${GAS_API_URL}?action=addMember&member=${encodeURIComponent(JSON.stringify(p))}&adminActorId=${encodeURIComponent(p.adminActorId || '')}`;
  if (mut.type === 'DELETE_MEMBER') return `${GAS_API_URL}?action=deleteMember&memberId=${encodeURIComponent(p.memberId || '')}&adminActorId=${encodeURIComponent(p.adminActorId || '')}`;
  if (mut.type === 'UPDATE_PASSWORD') return `${GAS_API_URL}?action=updatePassword&memberId=${encodeURIComponent(p.memberId || '')}&oldPasswordHash=${encodeURIComponent(p.oldPasswordHash || '')}&newPasswordHash=${encodeURIComponent(p.newPasswordHash || '')}`;
  if (mut.type === 'CREATE_SWAP') return `${GAS_API_URL}?action=createSwap&swap=${encodeURIComponent(JSON.stringify(p))}`;
  if (mut.type === 'CREATE_LEAVE') return `${GAS_API_URL}?action=createLeave&leave=${encodeURIComponent(JSON.stringify(p))}`;
  if (mut.type === 'RESOLVE_SWAP') return `${GAS_API_URL}?action=resolveSwap&swapId=${encodeURIComponent(p.id || '')}&status=${encodeURIComponent(p.status || 'approved')}&resolvedBy=${encodeURIComponent(p.resolvedBy || '')}`;
  if (mut.type === 'RESOLVE_LEAVE') return `${GAS_API_URL}?action=resolveLeave&leaveId=${encodeURIComponent(p.id || '')}&status=${encodeURIComponent(p.status || 'approved')}&resolvedBy=${encodeURIComponent(p.resolvedBy || '')}`;
  return null;
}

function dispatchBackendMutation(type, payload) {
  const url = buildMutationUrl({ type, payload });
  if (navigator.onLine && url) {
    fetch(url)
      .then((res) => {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        return res.json().catch(() => null);
      })
      .then((data) => reconcileMutationResponse(type, payload, data))
      .catch(() => enqueueOfflineMutation(type, payload));
  } else {
    enqueueOfflineMutation(type, payload);
  }
}

async function syncOfflineMutations(isManual = false) {
  if (!navigator.onLine || !Array.isArray(offlineMutationQueue) || offlineMutationQueue.length === 0) return;
  const batch = offlineMutationQueue.splice(0, offlineMutationQueue.length);
  saveLocalState();

  const failed = [];
  let pushedCount = 0;

  for (const mut of batch) {
    try {
      if (mut && mut.type === 'CREATE_TASK') {
        const res = await fetch(`${GAS_API_URL}?action=createTask`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'createTask', task: mut.payload })
        });
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        pushedCount++;
      } else {
        const url = buildMutationUrl(mut);
        if (!url) continue;
        const res = await fetch(url);
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        const data = await res.json().catch(() => null);
        reconcileMutationResponse(mut.type, mut.payload, data);
        pushedCount++;
      }
    } catch (e) {
      failed.push(mut);
    }
  }

  if (failed.length > 0) {
    offlineMutationQueue.push(...failed);
    saveLocalState();
  }
  if (isManual && pushedCount > 0) showToast(`Đã đẩy ${pushedCount} thay đổi lên máy chủ.`);
}

async function syncTaskToBackend(task) {
  if (!task) return;
  if (!navigator.onLine) {
    enqueueOfflineMutation('CREATE_TASK', task);
    return;
  }
  try {
    await fetch(`${GAS_API_URL}?action=createTask`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'createTask', task })
    });
  } catch (e) {
    enqueueOfflineMutation('CREATE_TASK', task);
  }
}

async function syncRealtimeData() {
  if (!currentUser || !navigator.onLine) return;
  if (syncInFlightPromise) return syncInFlightPromise;

  const reqEpoch = authSessionEpoch;
  const reqMemberId = currentUser.id;
  const isStaleSession = () => (authSessionEpoch !== reqEpoch || !currentUser || currentUser.id !== reqMemberId);

  syncAbortController = typeof AbortController === 'function' ? new AbortController() : null;
  const activeCtrl = syncAbortController;

  syncInFlightPromise = (async () => {
    try {
      if (offlineMutationQueue.length > 0) {
        await syncOfflineMutations(false);
      }
      if (isStaleSession()) return;

      const res = await fetch(
        `${GAS_API_URL}?action=syncAll&memberId=${encodeURIComponent(reqMemberId)}`,
        activeCtrl ? { signal: activeCtrl.signal } : undefined
      );
      if (isStaleSession() || !res || !res.ok) return;
      const data = await res.json();
      if (isStaleSession() || !data || !data.success) return;

      if (Array.isArray(data.deletedTaskIds)) {
        data.deletedTaskIds.forEach(id => saveDeletedTaskId(id));
      }

      if (Array.isArray(data.deletedMemberIds) && data.deletedMemberIds.length > 0) {
        data.deletedMemberIds.forEach((id) => {
          saveDeletedMemberId(id);
          removeCustomMember(id);
        });
        const deletedUpper = data.deletedMemberIds.map(x => String(x || '').trim().toUpperCase());
        if (currentUser && deletedUpper.includes(String(currentUser.id || '').toUpperCase())) {
          executeLogoutAction();
          showToast('Tài khoản của bạn đã được xóa khỏi CLB.');
          return;
        }
      }

      if (Array.isArray(data.membersList) && data.membersList.length > 0) {
        rebuildMembersDirectory(data.membersList);
        const nextServerCounters = {};
        const customRoles = getCustomAdminRoles();
        let rolesChanged = false;
        for (const m of membersDirectory) {
          if (!m || !m.id) continue;
          nextServerCounters[m.id] = {
            soCaHoanThanh: Math.max(0, Number(m.soCaHoanThanh) || 0),
            soCaSinhHoat: Math.max(0, Number(m.soCaSinhHoat) || 0)
          };
          if (customRoles[m.id] && customRoles[m.id].synced) {
            delete customRoles[m.id];
            rolesChanged = true;
          }
        }
        serverMemberCounters = nextServerCounters;
        if (rolesChanged) saveCustomAdminRoles(customRoles);
        applyMemberOverrides(membersDirectory);
      }

      if (data.member) {
        const preservedAvatar = currentUser.avatar || '';
        const preservedStudentCode = getDisplayStudentCode(currentUser);
        const preservedDob = currentUser.ngaySinh || '';
        const remoteStudentCode = getDisplayStudentCode(data.member);
        currentUser = normalizeMember(Object.assign({}, currentUser, data.member));
        if (!currentUser.avatar && preservedAvatar) currentUser.avatar = preservedAvatar;
        if (!remoteStudentCode && preservedStudentCode) {
          const hasPendingProfile = (offlineMutationQueue || []).some(q => q && q.type === 'UPDATE_PROFILE' && q.payload && q.payload.memberId === currentUser.id);
          if (hasPendingProfile) {
            currentUser.studentCode = preservedStudentCode;
            currentUser.mssv = preservedStudentCode;
          }
        }
        if ((!data.member.ngaySinh || !DOB_REGEX.test(String(data.member.ngaySinh).trim())) && preservedDob) {
          currentUser.ngaySinh = preservedDob;
        }
        serverMemberCounters[currentUser.id] = {
          soCaHoanThanh: Math.max(0, Number(currentUser.soCaHoanThanh) || 0),
          soCaSinhHoat: Math.max(0, Number(currentUser.soCaSinhHoat) || 0)
        };
        applyMemberOverrides(membersDirectory);
        window.currentUser = currentUser;
      }

      const deletedTasks = getDeletedTaskIds();
      const serverTasks = (data.tasks || []).filter(t => t && !deletedTasks.includes(t.id) && !isStaleRemoteTestTask(t));
      const serverTaskMap = new Map(serverTasks.map(t => [t.id, t]));

      const mergedTasks = [...serverTasks];
      if (Array.isArray(currentTasks)) {
        for (const localTask of currentTasks) {
          if (!localTask || !localTask.id || serverTaskMap.has(localTask.id) || deletedTasks.includes(localTask.id)) continue;
          const hasPendingCreate = (offlineMutationQueue || []).some(
            m => m && m.type === 'CREATE_TASK' && m.payload && m.payload.id === localTask.id
          );
          if (hasPendingCreate || (localTask.localCreatedAt && (Date.now() - localTask.localCreatedAt < 30000))) {
            mergedTasks.push(localTask);
          } else if (!String(localTask.id).startsWith('TASK_0')) {
            saveDeletedTaskId(localTask.id);
          }
        }
      }

      currentTasks = deduplicateTasks(mergedTasks);
      if (Array.isArray(data.swaps)) {
        const queuedSwapIds = new Set(
          (offlineMutationQueue || []).filter(m => m && m.type === 'CREATE_SWAP' && m.payload).map(m => m.payload.id)
        );
        const validStatus = new Set(['pending', 'approved', 'rejected']);
        const serverSwaps = data.swaps
          .map(normalizeSwap)
          .filter(s => s && s.taskId !== 'SHIFT_ADJUST' && validStatus.has(String(s.status || '').trim().toLowerCase()));
        const serverIds = new Set(serverSwaps.map(s => s.id));
        const preservedLocal = (currentSwaps || []).filter(s =>
          s && s.id && !String(s.id).includes('_SEED_') && !serverIds.has(s.id) &&
          s.status !== 'cancelled' &&
          (queuedSwapIds.has(s.id) || (s.localCreatedAt && (Date.now() - s.localCreatedAt < 60000)))
        );
        currentSwaps = [...serverSwaps, ...preservedLocal];
      }
      if (Array.isArray(data.leaves)) {
        const queuedLeaveIds = new Set(
          (offlineMutationQueue || []).filter(m => m && m.type === 'CREATE_LEAVE' && m.payload).map(m => m.payload.id)
        );
        const serverLeaves = data.leaves.map(normalizeLeave).filter(l => l && l.status !== 'cancelled');
        const serverIds = new Set(serverLeaves.map(l => l.id));
        const preservedLocal = (currentLeaves || []).filter(l =>
          l && l.id && !String(l.id).includes('_SEED_') && !serverIds.has(l.id) &&
          l.status !== 'cancelled' &&
          (queuedLeaveIds.has(l.id) || (l.localCreatedAt && (Date.now() - l.localCreatedAt < 60000)))
        );
        currentLeaves = [...serverLeaves, ...preservedLocal];
      }

      if (isStaleSession()) return;
      saveLocalState();
      renderProfileData();
      updatePendingBadges();
      syncNotificationsUI();
      if (document.getElementById('approve-shift-modal')?.open || document.getElementById('task-mission-modal')?.open) {
        renderDispatchHub();
      }
      if (document.getElementById('members-modal')?.open) {
        renderMembersModalList();
      }
    } catch (err) {
      // Stay resilient offline
    } finally {
      if (syncAbortController === activeCtrl) syncAbortController = null;
      syncInFlightPromise = null;
    }
  })();

  return syncInFlightPromise;
}

function restartAdaptivePolling() {
  if (currentSyncPollTimer) {
    clearInterval(currentSyncPollTimer);
    currentSyncPollTimer = null;
  }
  currentSyncPollTimer = setInterval(() => {
    if (currentUser && navigator.onLine && document.visibilityState === 'visible') {
      syncRealtimeData();
    }
  }, 20000);
}

window.addEventListener('online', () => {
  if (currentUser) syncRealtimeData();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentUser && navigator.onLine) {
    syncRealtimeData();
  }
});
