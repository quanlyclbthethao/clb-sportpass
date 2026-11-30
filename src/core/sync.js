// SportPass V10.0 — Token-Authenticated, Epoch-Isolated Bidirectional Sync & Batch Mutator

let syncInFlightPromise = null;
let syncAbortController = null;
let unauthorizedPromptedEpoch = -1;

function enqueueOfflineMutation(type, payload) {
  offlineMutationQueue.push({
    id: 'MUT_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    type,
    payload: payload || {},
    createdAt: Date.now()
  });
  saveLocalState();
}

function handleUnauthorizedSyncResponse(reqEpoch) {
  if (reqEpoch !== authSessionEpoch || unauthorizedPromptedEpoch === reqEpoch) return;
  unauthorizedPromptedEpoch = reqEpoch;
  if (typeof setSessionToken === 'function') setSessionToken('', false);
  if (typeof showToast === 'function') {
    showToast('Phiên máy chủ đã hết hạn. Vui lòng đăng xuất và đăng nhập lại.', 'warning');
  }
}

function reconcileMutationResponse(type, payload, data, reqEpoch) {
  if (typeof reqEpoch === 'number' && reqEpoch !== authSessionEpoch) return;
  if (data && data.code === 'UNAUTHORIZED') {
    handleUnauthorizedSyncResponse(typeof reqEpoch === 'number' ? reqEpoch : authSessionEpoch);
    return;
  }
  if (!data || data.success !== true) return;

  if ((type === 'REGISTER_MEMBER' || type === 'ADD_MEMBER') && payload && data.member) {
    const serverMem = normalizeMember(data.member);
    if (!serverMem) return;
    if (data.sessionToken && typeof setSessionToken === 'function') {
      setSessionToken(data.sessionToken, localStorage.getItem('CLB_REMEMBER_LOGIN') === 'true');
    }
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
    const counts = getMemberTaskCheckinCounts(mid);
    const taskCount = isActivity ? counts.activitiesCheckedIn : counts.shiftsCheckedIn;

    serverMemberCounters[mid] = Object.assign(
      {},
      serverMemberCounters[mid] || {},
      isActivity ? { soCaSinhHoat: serverTotal } : { soCaHoanThanh: serverTotal }
    );

    let nextOffset = 0;
    const applyOne = (m) => {
      const curRaw = isActivity ? (Number(m.soCaSinhHoat) || 0) : (Number(m.soCaHoanThanh ?? m.soCa ?? 0) || 0);
      const res = reconcileShiftAdjustOffsetPure({ curRaw, taskCount, curOffset: m[offsetKey], serverTotal });
      nextOffset = res.nextOffset;
      if (isActivity) m.soCaSinhHoat = res.serverTotal;
      else { m.soCaHoanThanh = res.serverTotal; m.soCa = res.serverTotal; }
      m[offsetKey] = nextOffset;
    };

    const dirMem = getMemberById(mid);
    if (dirMem) applyOne(dirMem);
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

const MUTATION_ACTION_SPEC = {
  DELETE_TASK: ['deleteTask', p => ({ taskId: p.taskId || '' })],
  CREATE_TASK: ['createTask', p => ({ task: JSON.stringify(p) })],
  CLAIM_TASK: ['claimTask', p => ({ taskId: p.taskId || '', memberId: p.memberId || '', waitlist: Boolean(p.waitlist) })],
  WITHDRAW_TASK: ['withdrawTask', p => ({ taskId: p.taskId || '', memberId: p.memberId || '', reason: p.reason || '' })],
  QR_CHECKIN: ['checkinMember', p => ({ taskId: p.taskId || '', memberId: p.memberId || '', adminId: p.scannerId || p.adminId || '' })],
  SHIFT_ADJUST: ['adjustMemberShifts', p => ({ memberId: p.memberId || '', delta: p.delta || 0, metric: p.metric || 'shift', reason: p.reason || '', adminActorId: p.adminActorId || '' })],
  UPDATE_ROLE: ['updateMemberRole', p => ({ memberId: p.memberId || '', isAdmin: Boolean(p.isAdmin), isShiftLeader: Boolean(p.isShiftLeader), adminActorId: p.adminActorId || '' })],
  UPDATE_PROFILE: ['updateProfile', p => ({
    memberId: p.memberId || '', adminActorId: currentUser ? currentUser.id : '',
    hoTen: p.hoTen || '', studentCode: p.studentCode || '', lop: p.lop || '',
    boMon: p.boMon || '', chucVu: p.chucVu || '', sdt: p.sdt || '', ice: p.ice || '', yTe: p.yTe || ''
  })],
  REGISTER_MEMBER: ['registerMember', p => ({ member: JSON.stringify(p) })],
  ADD_MEMBER: ['addMember', p => ({ member: JSON.stringify(p), adminActorId: p.adminActorId || '' })],
  DELETE_MEMBER: ['deleteMember', p => ({ memberId: p.memberId || '', adminActorId: p.adminActorId || '' })],
  UPDATE_PASSWORD: ['updatePassword', p => ({ memberId: p.memberId || '', oldPasswordHash: p.oldPasswordHash || '', newPasswordHash: p.newPasswordHash || '' })],
  CREATE_SWAP: ['createSwap', p => ({ swap: JSON.stringify(p) })],
  CREATE_LEAVE: ['createLeave', p => ({ leave: JSON.stringify(p) })],
  RESOLVE_SWAP: ['resolveSwap', p => ({ swapId: p.id || '', status: p.status || 'approved', resolvedBy: p.resolvedBy || '' })],
  RESOLVE_LEAVE: ['resolveLeave', p => ({ leaveId: p.id || '', status: p.status || 'approved', resolvedBy: p.resolvedBy || '' })]
};

function buildMutationUrl(mut) {
  const spec = MUTATION_ACTION_SPEC[mut?.type];
  if (!spec) return null;
  const [action, mapParams] = spec;
  const qp = mapParams(mut.payload || {});
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  const pairs = [`action=${encodeURIComponent(action)}`];
  if (tok && action !== 'registerMember') pairs.push(`sessionToken=${encodeURIComponent(tok)}`);
  for (const [k, v] of Object.entries(qp)) {
    pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  }
  return `${GAS_API_URL}?${pairs.join('&')}`;
}

function dispatchBackendMutation(type, payload) {
  const reqEpoch = authSessionEpoch;
  const url = buildMutationUrl({ type, payload });
  const sigOpt = syncAbortController ? { signal: syncAbortController.signal } : undefined;
  if (navigator.onLine && url) {
    fetch(url, sigOpt)
      .then((res) => {
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        return res.json().catch(() => null);
      })
      .then((data) => {
        if (reqEpoch !== authSessionEpoch) return;
        reconcileMutationResponse(type, payload, data, reqEpoch);
      })
      .catch(() => {
        if (reqEpoch === authSessionEpoch) enqueueOfflineMutation(type, payload);
      });
  } else {
    enqueueOfflineMutation(type, payload);
  }
}

async function syncOfflineMutations(isManual = false, signal = undefined) {
  if (!navigator.onLine || !Array.isArray(offlineMutationQueue) || offlineMutationQueue.length === 0) return;
  const reqEpoch = authSessionEpoch;
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  const batch = offlineMutationQueue.splice(0, offlineMutationQueue.length);
  saveLocalState();

  const failed = [];
  let pushedCount = 0;

  // Gom nhiều mutation offline thành 1 request batchMutate khi có token hợp lệ
  if (batch.length > 1 && tok && !batch.some(m => m && m.type === 'REGISTER_MEMBER')) {
    try {
      const packed = batch.map(m => {
        const spec = MUTATION_ACTION_SPEC[m.type];
        if (!spec) return null;
        return { id: m.id, action: spec[0], params: spec[1](m.payload || {}) };
      }).filter(Boolean);
      const res = await fetch(`${GAS_API_URL}?action=batchMutate`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'batchMutate', sessionToken: tok, mutations: packed })
      });
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
      const data = await res.json().catch(() => null);
      if (reqEpoch !== authSessionEpoch) return;
      if (data && data.success && Array.isArray(data.results)) {
        data.results.forEach((entry, idx) => {
          const orig = batch[idx];
          if (orig) reconcileMutationResponse(orig.type, orig.payload, entry.result, reqEpoch);
        });
        pushedCount = packed.length;
        if (isManual && pushedCount > 0) showToast(`Đã đẩy ${pushedCount} thay đổi lên máy chủ.`);
        return;
      }
      if (data && data.code === 'UNAUTHORIZED') {
        handleUnauthorizedSyncResponse(reqEpoch);
        offlineMutationQueue.unshift(...batch);
        saveLocalState();
        return;
      }
    } catch (e) {}
  }

  for (const mut of batch) {
    if (reqEpoch !== authSessionEpoch) {
      failed.push(mut);
      continue;
    }
    try {
      if (mut && mut.type === 'CREATE_TASK') {
        const res = await fetch(`${GAS_API_URL}?action=createTask`, {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'createTask', sessionToken: tok, task: mut.payload })
        });
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        pushedCount++;
      } else {
        const url = buildMutationUrl(mut);
        if (!url) continue;
        const res = await fetch(url, signal ? { signal } : undefined);
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
        const data = await res.json().catch(() => null);
        if (reqEpoch !== authSessionEpoch) return;
        reconcileMutationResponse(mut.type, mut.payload, data, reqEpoch);
        pushedCount++;
      }
    } catch (e) {
      failed.push(mut);
    }
  }

  if (reqEpoch === authSessionEpoch && failed.length > 0) {
    offlineMutationQueue.push(...failed);
    saveLocalState();
  }
  if (isManual && reqEpoch === authSessionEpoch && pushedCount > 0) {
    showToast(`Đã đẩy ${pushedCount} thay đổi lên máy chủ.`);
  }
}

async function syncTaskToBackend(task) {
  if (!task) return;
  if (!navigator.onLine) {
    enqueueOfflineMutation('CREATE_TASK', task);
    return;
  }
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  try {
    const res = await fetch(`${GAS_API_URL}?action=createTask`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'createTask', sessionToken: tok, task })
    });
    if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
  } catch (e) {
    enqueueOfflineMutation('CREATE_TASK', task);
  }
}

async function syncRealtimeData() {
  if (!currentUser || !navigator.onLine) return;
  if (syncInFlightPromise) return syncInFlightPromise;

  const reqEpoch = authSessionEpoch;
  const reqMemberId = currentUser.id;
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  const isStaleSession = () => (authSessionEpoch !== reqEpoch || !currentUser || currentUser.id !== reqMemberId);

  syncAbortController = typeof AbortController === 'function' ? new AbortController() : null;
  const activeCtrl = syncAbortController;

  let myPromise = null;
  myPromise = (async () => {
    try {
      if (offlineMutationQueue.length > 0) {
        await syncOfflineMutations(false, activeCtrl ? activeCtrl.signal : undefined);
      }
      if (isStaleSession()) return;

      const res = await fetch(
        `${GAS_API_URL}?action=syncAll&memberId=${encodeURIComponent(reqMemberId)}&sessionToken=${encodeURIComponent(tok)}`,
        activeCtrl ? { signal: activeCtrl.signal } : undefined
      );
      if (isStaleSession() || !res || !res.ok) return;
      const data = await res.json();
      if (isStaleSession() || !data) return;
      if (data.code === 'UNAUTHORIZED') {
        handleUnauthorizedSyncResponse(reqEpoch);
        return;
      }
      if (!data.success) return;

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
        currentSwaps = mergeSyncRequestsPure(currentSwaps, data.swaps, queuedSwapIds, Date.now(), true);
      }
      if (Array.isArray(data.leaves)) {
        const queuedLeaveIds = new Set(
          (offlineMutationQueue || []).filter(m => m && m.type === 'CREATE_LEAVE' && m.payload).map(m => m.payload.id)
        );
        currentLeaves = mergeSyncRequestsPure(currentLeaves, data.leaves, queuedLeaveIds, Date.now(), false);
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
      if (syncInFlightPromise === myPromise) syncInFlightPromise = null;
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
