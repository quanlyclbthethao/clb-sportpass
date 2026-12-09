// SportPass V10.0 — Token-Authenticated, Epoch-Isolated Bidirectional Sync & Batch Mutator

let syncInFlightPromise = null;
let syncAbortController = null;
let unauthorizedPromptedEpoch = -1;
let inFlightMutationCount = 0;
let currentSyncStateMode = 'idle';

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (inFlightMutationCount > 0) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

function setAppSyncBannerState(mode = 'idle', text = '') {
  currentSyncStateMode = mode;
  const statsCard = document.getElementById('stats-card-root');
  if (statsCard) {
    statsCard.classList.toggle('is-syncing-skeleton', mode === 'syncing');
  }
  const banner = document.getElementById('sync-status-banner');
  const labelEl = document.getElementById('sync-banner-text');
  const actionBtn = document.getElementById('sync-banner-action-btn');
  if (!banner) return;

  const qLen = Array.isArray(offlineMutationQueue) ? offlineMutationQueue.length : 0;
  if (mode === 'idle' && qLen > 0) {
    mode = 'pending';
    text = `${qLen} thay đổi chờ đồng bộ`;
  }
  const showBanner = mode === 'offline' || mode === 'pending' || mode === 'expired' || mode === 'error';
  banner.classList.toggle('hidden', !showBanner);
  banner.dataset.syncTone = mode;
  if (labelEl) {
    if (text) labelEl.textContent = text;
    else if (mode === 'offline') labelEl.textContent = qLen > 0 ? `Đang ngoại tuyến · Đã giữ an toàn ${qLen} thay đổi, tự đồng bộ khi có mạng` : 'Đang ngoại tuyến · Dữ liệu lưu cục bộ';
    else if (mode === 'expired') labelEl.textContent = 'Phiên máy chủ hết hạn · Đăng nhập lại để tiếp tục đồng bộ';
    else if (mode === 'error') labelEl.textContent = qLen > 0 ? `Mạng chậm · Đã giữ an toàn ${qLen} thao tác chờ đẩy lại` : 'Kết nối máy chủ chậm';
    else labelEl.textContent = `${qLen} thay đổi chờ đồng bộ`;
  }
  if (actionBtn) {
    actionBtn.textContent = mode === 'expired' ? 'Đăng nhập lại' : 'Thử lại';
    actionBtn.dataset.bannerAction = mode === 'expired' ? 'relogin' : 'retry';
    actionBtn.classList.toggle('hidden', mode === 'offline' && !navigator.onLine);
  }
}

function refreshSyncBannerFromQueue() {
  if (!navigator.onLine) {
    setAppSyncBannerState('offline');
  } else if (Array.isArray(offlineMutationQueue) && offlineMutationQueue.length > 0) {
    setAppSyncBannerState('pending', `${offlineMutationQueue.length} thay đổi đang chờ đẩy`);
  } else {
    setAppSyncBannerState('idle');
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 25000) {
  const timeoutCtrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  let upstreamAbortHandler = null;
  const upstreamSig = options && options.signal ? options.signal : null;

  if (timeoutCtrl) {
    if (upstreamSig) {
      if (upstreamSig.aborted) {
        timeoutCtrl.abort(upstreamSig.reason);
      } else {
        upstreamAbortHandler = () => timeoutCtrl.abort(upstreamSig.reason);
        upstreamSig.addEventListener('abort', upstreamAbortHandler, { once: true });
      }
    }
    timer = setTimeout(() => {
      try { timeoutCtrl.abort(new Error('REQUEST_TIMEOUT')); } catch (e) {}
    }, timeoutMs);
  }

  try {
    const nextOpts = Object.assign({}, options || {});
    if (timeoutCtrl) nextOpts.signal = timeoutCtrl.signal;
    return await fetch(url, nextOpts);
  } finally {
    if (timer) clearTimeout(timer);
    if (upstreamSig && upstreamAbortHandler) {
      upstreamSig.removeEventListener('abort', upstreamAbortHandler);
    }
  }
}

function createOutboxEntry(type, payload) {
  const cleanPayload = payload ? (typeof structuredClone === 'function' ? structuredClone(payload) : { ...payload }) : {};
  return {
    id: 'MUT_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    type,
    payload: cleanPayload,
    createdAt: Date.now(),
    attempts: 0
  };
}

function persistNewOutboxEntry(entry) {
  // Write-Ahead Outbox: persist BEFORE HTTP dispatch so mid-flight F5 never drops mutations
  if (!Array.isArray(offlineMutationQueue)) offlineMutationQueue = [];
  offlineMutationQueue.push(entry);
  saveLocalState();
  refreshSyncBannerFromQueue();
}

function handleUnauthorizedSyncResponse(reqEpoch) {
  if (reqEpoch !== authSessionEpoch || unauthorizedPromptedEpoch === reqEpoch) return;
  unauthorizedPromptedEpoch = reqEpoch;
  if (typeof setSessionToken === 'function') setSessionToken('', false);
  setAppSyncBannerState('expired');
  if (typeof showToast === 'function') {
    showToast('Phiên máy chủ đã hết hạn. Bấm "Đăng nhập lại" để tiếp tục đồng bộ.', 'warning');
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

async function sendSingleMutationRequest(mut, signal = undefined) {
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  if (mut && mut.type === 'CREATE_TASK') {
    const res = await fetchWithTimeout(`${GAS_API_URL}?action=createTask`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'createTask', sessionToken: tok, task: mut.payload })
    }, 25000);
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }
  const url = buildMutationUrl(mut);
  if (!url) return { status: 400, data: { success: false, code: 'INVALID_ACTION', message: 'Thao tác không hợp lệ.' } };
  const res = await fetchWithTimeout(url, signal ? { signal } : {}, 25000);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function applyClassifiedMutationResult(mut, outcome, data, reqEpoch) {
  offlineMutationQueue = reconcileOutboxAfterAttempt(offlineMutationQueue, mut.id, outcome.kind);
  saveLocalState();
  if (outcome.kind === 'ok') {
    reconcileMutationResponse(mut.type, mut.payload, data, reqEpoch);
  } else if (outcome.kind === 'unauthorized') {
    handleUnauthorizedSyncResponse(reqEpoch);
  } else if (outcome.kind === 'fatal') {
    if (typeof showToast === 'function') {
      showToast(outcome.message || 'Máy chủ từ chối thao tác.', 'error');
    }
    if (currentUser && navigator.onLine) setTimeout(() => syncRealtimeData(), 150);
  }
  refreshSyncBannerFromQueue();
}

function dispatchBackendMutation(type, payload) {
  const reqEpoch = authSessionEpoch;
  const entry = createOutboxEntry(type, payload);
  persistNewOutboxEntry(entry);

  if (!navigator.onLine) {
    setAppSyncBannerState('offline');
    return;
  }

  const sig = syncAbortController ? syncAbortController.signal : undefined;
  inFlightMutationCount++;
  sendSingleMutationRequest(entry, sig)
    .then(({ status, data }) => {
      if (reqEpoch !== authSessionEpoch) return;
      const outcome = classifyHttpMutationOutcome(status, data);
      applyClassifiedMutationResult(entry, outcome, data, reqEpoch);
    })
    .catch(() => {
      if (reqEpoch !== authSessionEpoch) return;
      offlineMutationQueue = reconcileOutboxAfterAttempt(offlineMutationQueue, entry.id, 'retryable');
      saveLocalState();
      refreshSyncBannerFromQueue();
    })
    .finally(() => {
      inFlightMutationCount = Math.max(0, inFlightMutationCount - 1);
    });
}

async function syncOfflineMutations(isManual = false, signal = undefined) {
  if (!navigator.onLine || !Array.isArray(offlineMutationQueue) || offlineMutationQueue.length === 0) return;
  const reqEpoch = authSessionEpoch;
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  const batch = offlineMutationQueue.slice();
  let pushedCount = 0;

  if (batch.length > 1 && tok && !batch.some(m => m && m.type === 'REGISTER_MEMBER')) {
    inFlightMutationCount++;
    try {
      const packed = batch.map((m) => {
        const spec = MUTATION_ACTION_SPEC[m.type];
        if (!spec) return null;
        return { id: m.id, action: spec[0], params: spec[1](m.payload || {}) };
      }).filter(Boolean);
      const res = await fetchWithTimeout(`${GAS_API_URL}?action=batchMutate`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'batchMutate', sessionToken: tok, mutations: packed })
      }, 25000);
      const data = await res.json().catch(() => null);
      if (reqEpoch !== authSessionEpoch) return;

      const batchOutcome = classifyHttpMutationOutcome(res.status, data);
      if (batchOutcome.kind === 'unauthorized') {
        handleUnauthorizedSyncResponse(reqEpoch);
        return;
      }
      if (res.ok && data && data.success && Array.isArray(data.results)) {
        data.results.forEach((entry, idx) => {
          const orig = batch[idx];
          if (!orig) return;
          const itemOutcome = classifyHttpMutationOutcome(res.status, entry && entry.result ? entry.result : { success: true });
          applyClassifiedMutationResult(orig, itemOutcome, entry.result, reqEpoch);
          if (itemOutcome.kind === 'ok') pushedCount++;
        });
        if (isManual && pushedCount > 0) showToast(`Đã đẩy ${pushedCount} thay đổi lên máy chủ.`);
        return;
      }
    } catch (e) {
    } finally {
      inFlightMutationCount = Math.max(0, inFlightMutationCount - 1);
    }
  }

  for (const mut of batch) {
    if (reqEpoch !== authSessionEpoch) return;
    inFlightMutationCount++;
    try {
      const { status, data } = await sendSingleMutationRequest(mut, signal);
      if (reqEpoch !== authSessionEpoch) return;
      const outcome = classifyHttpMutationOutcome(status, data);
      applyClassifiedMutationResult(mut, outcome, data, reqEpoch);
      if (outcome.kind === 'ok') pushedCount++;
      if (outcome.kind === 'unauthorized') return;
    } catch (e) {
      if (reqEpoch !== authSessionEpoch) return;
      offlineMutationQueue = reconcileOutboxAfterAttempt(offlineMutationQueue, mut.id, 'retryable');
      saveLocalState();
      refreshSyncBannerFromQueue();
    } finally {
      inFlightMutationCount = Math.max(0, inFlightMutationCount - 1);
    }
  }

  if (isManual && reqEpoch === authSessionEpoch && pushedCount > 0) {
    showToast(`Đã đẩy ${pushedCount} thay đổi lên máy chủ.`);
  }
}

async function syncRealtimeData() {
  if (!currentUser) return;
  if (!navigator.onLine) {
    setAppSyncBannerState('offline');
    return;
  }
  if (syncInFlightPromise) return syncInFlightPromise;

  const reqEpoch = authSessionEpoch;
  const reqMemberId = currentUser.id;
  const tok = typeof getSessionToken === 'function' ? getSessionToken() : '';
  const isStaleSession = () => (authSessionEpoch !== reqEpoch || !currentUser || currentUser.id !== reqMemberId);

  syncAbortController = typeof AbortController === 'function' ? new AbortController() : null;
  const activeCtrl = syncAbortController;

  const myPromise = (async () => {
    try {
      if (offlineMutationQueue.length > 0) {
        await syncOfflineMutations(false, activeCtrl ? activeCtrl.signal : undefined);
      }
      if (isStaleSession()) return;

      const res = await fetchWithTimeout(
        `${GAS_API_URL}?action=syncAll&memberId=${encodeURIComponent(reqMemberId)}&sessionToken=${encodeURIComponent(tok)}`,
        activeCtrl ? { signal: activeCtrl.signal } : {},
        25000
      );
      if (isStaleSession()) return;
      const data = res ? await res.json().catch(() => null) : null;
      if (isStaleSession()) return;

      if ((res && res.status === 401) || (data && data.code === 'UNAUTHORIZED')) {
        handleUnauthorizedSyncResponse(reqEpoch);
        return;
      }
      if (!res || !res.ok || !data || !data.success) {
        setAppSyncBannerState(navigator.onLine ? 'error' : 'offline');
        return;
      }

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
      refreshSyncBannerFromQueue();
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
      if (!isStaleSession()) {
        setAppSyncBannerState(navigator.onLine ? 'error' : 'offline');
      }
    } finally {
      if (syncAbortController === activeCtrl) syncAbortController = null;
      if (syncInFlightPromise === myPromise) syncInFlightPromise = null;
    }
  })();

  syncInFlightPromise = myPromise;
  return myPromise;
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
  refreshSyncBannerFromQueue();
  if (currentUser) syncRealtimeData();
});

window.addEventListener('offline', () => {
  setAppSyncBannerState('offline');
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentUser && navigator.onLine) {
    syncRealtimeData();
  }
});
