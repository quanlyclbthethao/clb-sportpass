// SportPass V10.0 — Cached State Store, RAM Write-Through Cache, O(1) Stats Index & RBAC

const DATA_CACHE_KEY = 'CLB_SPORTPASS_DATA_CACHE';
const OVERRIDES_KEY = 'CLB_MEMBER_OVERRIDES';
const DELETED_TASKS_KEY = 'CLB_DELETED_TASK_IDS';
const DELETED_MEMBERS_KEY = 'CLB_DELETED_MEMBER_IDS';
const CUSTOM_MEMBERS_KEY = 'CLB_CUSTOM_MEMBERS';
const CUSTOM_ROLES_KEY = 'CLB_CUSTOM_ADMIN_ROLES';

const _ramStoreCache = Object.create(null);
let _crossTabSyncBound = false;

function safeStorageGet(key, fallback = null) {
  try {
    const v = localStorage.getItem(key);
    return v !== null ? v : fallback;
  } catch (e) {
    return fallback;
  }
}

function safeStorageSet(key, val) {
  try {
    localStorage.setItem(key, String(val));
    return true;
  } catch (e) {
    return false;
  }
}

function safeStorageRemove(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (e) {
    return false;
  }
}

function invalidateRamCacheKey(key = null) {
  if (key === null || key === undefined) {
    for (const k of Object.keys(_ramStoreCache)) delete _ramStoreCache[k];
    return;
  }
  delete _ramStoreCache[key];
}

function readCachedJson(key, fallbackVal) {
  if (Object.prototype.hasOwnProperty.call(_ramStoreCache, key)) {
    return _ramStoreCache[key];
  }
  try {
    const raw = safeStorageGet(key, null);
    const val = raw ? JSON.parse(raw) : fallbackVal;
    _ramStoreCache[key] = val;
    return val;
  } catch (e) {
    return fallbackVal;
  }
}

function writeCachedJson(key, val) {
  _ramStoreCache[key] = val;
  safeStorageSet(key, JSON.stringify(val));
}

function initCrossTabStorageSync() {
  if (_crossTabSyncBound || typeof window === 'undefined') return;
  _crossTabSyncBound = true;
  window.addEventListener('storage', (ev) => {
    invalidateRamCacheKey(ev.key);
    if (typeof reconcileCrossTabStorageEvent !== 'function') return;
    const outcome = reconcileCrossTabStorageEvent(ev.key, ev.newValue, currentUser ? currentUser.id : '');
    if (outcome.shouldExpireToken) {
      if (currentUser && typeof setAppSyncBannerState === 'function') {
        setAppSyncBannerState('expired');
      }
      return;
    }
    if (outcome.shouldLogout) {
      authSessionEpoch++;
      if (typeof syncAbortController !== 'undefined' && syncAbortController) {
        try { syncAbortController.abort(); } catch (e) {}
        syncAbortController = null;
      }
      currentUser = null;
      window.currentUser = null;
      if (typeof closeAllModals === 'function') closeAllModals();
      if (typeof checkStoredLoginSession === 'function') checkStoredLoginSession();
      if (typeof showToast === 'function') {
        showToast('Phiên đăng nhập đã được cập nhật từ tab khác.', 'warning');
      }
      return;
    }
    if (outcome.shouldReloadState) {
      hydrateLocalStateFromCache();
      rebuildMembersDirectory();
      if (currentUser) {
        const latest = getMemberById(currentUser.id);
        if (latest) {
          currentUser = normalizeMember(Object.assign({}, currentUser, latest));
          window.currentUser = currentUser;
        }
        if (typeof renderProfileData === 'function') renderProfileData();
        if (typeof updatePendingBadges === 'function') updatePendingBadges();
        if (document.getElementById('members-modal')?.open && typeof renderMembersModalList === 'function') {
          renderMembersModalList();
        }
        if ((document.getElementById('approve-shift-modal')?.open || document.getElementById('task-mission-modal')?.open) && typeof renderDispatchHub === 'function') {
          renderDispatchHub();
        }
        if (typeof refreshSyncBannerFromQueue === 'function') refreshSyncBannerFromQueue();
      }
    }
  });
}

let cachedStatsIndex = null;
let membersById = new Map();

function invalidateStatsIndex() {
  cachedStatsIndex = null;
}

function getStatsIndex() {
  if (!cachedStatsIndex) {
    cachedStatsIndex = buildMemberStatsIndex(currentTasks || [], getDeletedTaskIds());
  }
  return cachedStatsIndex;
}

function getMemberById(id) {
  const clean = String(id || '').trim();
  if (!clean) return null;
  return membersById.get(clean) || membersDirectory.find(m => m && m.id === clean) || null;
}

function safeSetText(id, text) {
  const node = document.getElementById(id);
  if (node) node.textContent = (text === undefined || text === null) ? '' : String(text);
}

function safeSetValue(id, val) {
  const node = document.getElementById(id);
  if (node) node.value = (val === undefined || val === null) ? '' : String(val);
}

function generateClientMemberId(hoTen, dob, extraReserved = []) {
  let clean = String(hoTen || '').trim().replace(/Đ/g, 'D').replace(/đ/g, 'd');
  try {
    clean = clean.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  } catch (e) {}
  const words = clean.split(/\s+/).filter(Boolean);
  let initials = words.map(w => w.charAt(0).toUpperCase()).join('');
  if (!initials) initials = 'SP';

  let ddmm = '0101';
  const m = String(dob || '').match(/(\d{1,2})[\/\-](\d{1,2})/);
  if (m) {
    ddmm = String(parseInt(m[1], 10)).padStart(2, '0') + String(parseInt(m[2], 10)).padStart(2, '0');
  }
  const baseId = `${initials}${ddmm}`.toUpperCase();
  const used = new Set([
    ...(Array.isArray(membersDirectory) ? membersDirectory : []).map(x => String(x?.id || '').toUpperCase()),
    ...getDeletedMemberIds().map(x => String(x).toUpperCase()),
    ...(Array.isArray(extraReserved) ? extraReserved : []).map(x => String(x || '').toUpperCase())
  ]);
  if (!used.has(baseId)) return baseId;
  let suffix = 2;
  while (used.has(`${baseId}${suffix}`)) suffix++;
  return `${baseId}${suffix}`;
}

function resolveAvatarUrl(member) {
  if (member && member.avatar && String(member.avatar).trim()) {
    return member.avatar;
  }
  return DEFAULT_VARSITY_AVATAR;
}

function formatTodayVN(offsetDays = 1) {
  const d = new Date(Date.now() + Number(offsetDays || 0) * 86400000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function getMemberTaskCheckinCounts(uid) {
  const clean = String(uid || '').trim();
  if (!clean) return { shiftsCheckedIn: 0, activitiesCheckedIn: 0 };
  const entry = getStatsIndex().get(clean);
  return entry ? { ...entry } : { shiftsCheckedIn: 0, activitiesCheckedIn: 0 };
}

function computeMemberStats(member) {
  return computeMemberStatsFromIndex(member, getStatsIndex());
}

function adjustMemberCounter(memberId, metric, delta, source = 'manual') {
  const targetId = String(memberId || '').trim();
  if (!targetId) return 0;
  const isActivity = metric === 'activity';
  const d = Number(delta) || 0;
  const counts = getMemberTaskCheckinCounts(targetId);
  const taskCount = isActivity ? counts.activitiesCheckedIn : counts.shiftsCheckedIn;

  const applyToMember = (m) => {
    if (source === 'task') {
      const curRaw = isActivity ? (Number(m.soCaSinhHoat) || 0) : (Number(m.soCaHoanThanh ?? m.soCa ?? 0) || 0);
      const nextRaw = Math.max(0, curRaw + d);
      if (isActivity) {
        m.soCaSinhHoat = nextRaw;
        const nextBase = Math.max(nextRaw, taskCount);
        m.activityOffset = Math.max(-nextBase, Number(m.activityOffset) || 0);
        return {
          nextDisplayed: Math.max(0, nextBase + m.activityOffset),
          inMemPatch: { soCaSinhHoat: nextRaw, activityOffset: m.activityOffset },
          overridePatch: { activityOffset: m.activityOffset }
        };
      }
      m.soCaHoanThanh = nextRaw;
      m.soCa = nextRaw;
      const nextBase = Math.max(nextRaw, taskCount);
      m.shiftOffset = Math.max(-nextBase, Number(m.shiftOffset) || 0);
      return {
        nextDisplayed: Math.max(0, nextBase + m.shiftOffset),
        inMemPatch: { soCaHoanThanh: nextRaw, soCa: nextRaw, shiftOffset: m.shiftOffset },
        overridePatch: { shiftOffset: m.shiftOffset }
      };
    }

    const stats = computeMemberStats(m);
    const curDisplayed = isActivity ? stats.activitiesCount : stats.shiftsCount;
    const nextDisplayed = Math.max(0, curDisplayed + d);
    const curRaw = isActivity ? (Number(m.soCaSinhHoat) || 0) : (Number(m.soCaHoanThanh ?? m.soCa ?? 0) || 0);
    const baseVal = Math.max(curRaw, taskCount);
    const nextOffset = nextDisplayed - baseVal;
    if (isActivity) {
      m.activityOffset = nextOffset;
      return { nextDisplayed, inMemPatch: { activityOffset: nextOffset }, overridePatch: { activityOffset: nextOffset } };
    }
    m.shiftOffset = nextOffset;
    return { nextDisplayed, inMemPatch: { shiftOffset: nextOffset }, overridePatch: { shiftOffset: nextOffset } };
  };

  let nextVal = 0;
  let found = false;
  let savedMemPatch = null;
  let savedOverridePatch = null;

  for (const m of (membersDirectory || [])) {
    if (m && m.id === targetId) {
      const res = applyToMember(m);
      nextVal = res.nextDisplayed;
      savedMemPatch = res.inMemPatch;
      savedOverridePatch = res.overridePatch;
      found = true;
    }
  }

  if (currentUser && currentUser.id === targetId) {
    if (found && savedMemPatch) {
      Object.assign(currentUser, savedMemPatch);
    } else {
      const res = applyToMember(currentUser);
      nextVal = res.nextDisplayed;
      savedOverridePatch = res.overridePatch;
    }
    if (typeof persistUserSession === 'function') persistUserSession(currentUser);
  }

  if (savedOverridePatch) saveMemberOverride(targetId, savedOverridePatch);
  return nextVal;
}

// ==================== PERSISTENT MEMBER OVERRIDES & TOMBSTONES (RAM WRITE-THROUGH) ====================
function getMemberOverrides() {
  const raw = readCachedJson(OVERRIDES_KEY, {});
  return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
}

function saveMemberOverride(memberId, patch) {
  if (!memberId || !patch || typeof patch !== 'object') return;
  const all = Object.assign({}, getMemberOverrides());
  all[memberId] = Object.assign({}, all[memberId] || {}, patch);
  writeCachedJson(OVERRIDES_KEY, all);
}

function clearMemberOverrideKeys(memberId, keys) {
  if (!memberId || !Array.isArray(keys) || keys.length === 0) return;
  const all = Object.assign({}, getMemberOverrides());
  if (!all[memberId]) return;
  for (const k of keys) delete all[memberId][k];
  if (Object.keys(all[memberId]).length === 0) delete all[memberId];
  writeCachedJson(OVERRIDES_KEY, all);
}

function applyMemberOverrides(members) {
  const all = getMemberOverrides();
  if (Array.isArray(members)) {
    for (const m of members) {
      if (m && m.id && all[m.id]) {
        Object.assign(m, all[m.id]);
        if (m.boMon && Array.isArray(m.cacBan) && !m.cacBan.includes(m.boMon)) {
          m.cacBan.push(m.boMon);
        }
      }
    }
  }
  if (currentUser && currentUser.id && all[currentUser.id]) {
    Object.assign(currentUser, all[currentUser.id]);
    if (currentUser.boMon && Array.isArray(currentUser.cacBan) && !currentUser.cacBan.includes(currentUser.boMon)) {
      currentUser.cacBan.push(currentUser.boMon);
    }
  }
  applyCustomAdminRoles(members);
}

function getDeletedTaskIds() {
  const list = readCachedJson(DELETED_TASKS_KEY, []);
  return Array.isArray(list) ? list : [];
}

function saveDeletedTaskId(id) {
  if (!id) return;
  const list = getDeletedTaskIds().slice();
  if (!list.includes(id)) {
    list.push(id);
    writeCachedJson(DELETED_TASKS_KEY, list);
    invalidateStatsIndex();
  }
}

function getDeletedMemberIds() {
  const list = readCachedJson(DELETED_MEMBERS_KEY, []);
  return Array.isArray(list) ? list.map(x => String(x || '').trim().toUpperCase()).filter(Boolean) : [];
}

function saveDeletedMemberId(id) {
  const clean = String(id || '').trim().toUpperCase();
  if (!clean || clean === 'DMC0806') return;
  const list = getDeletedMemberIds().slice();
  if (!list.includes(clean)) {
    list.push(clean);
    writeCachedJson(DELETED_MEMBERS_KEY, list);
  }
}

function removeDeletedMemberId(id) {
  const clean = String(id || '').trim().toUpperCase();
  if (!clean) return;
  writeCachedJson(DELETED_MEMBERS_KEY, getDeletedMemberIds().filter(x => x !== clean));
}

function getCustomMembers() {
  const raw = readCachedJson(CUSTOM_MEMBERS_KEY, []);
  return Array.isArray(raw) ? raw.filter(m => m && m.id) : [];
}

function upsertCustomMember(memberObj) {
  const norm = normalizeMember(memberObj);
  if (!norm) return;
  norm.localCreatedAt = memberObj.localCreatedAt || Date.now();
  removeDeletedMemberId(norm.id);
  const list = getCustomMembers().filter(m => String(m.id || '').toUpperCase() !== norm.id.toUpperCase());
  list.unshift(norm);
  writeCachedJson(CUSTOM_MEMBERS_KEY, list);
}

function removeCustomMember(memberId) {
  const clean = String(memberId || '').trim().toUpperCase();
  if (!clean) return;
  writeCachedJson(CUSTOM_MEMBERS_KEY, getCustomMembers().filter(m => String(m.id || '').toUpperCase() !== clean));
}

function refreshMembersIndex() {
  const map = new Map();
  for (const m of (membersDirectory || [])) {
    if (m && m.id) map.set(m.id, m);
  }
  membersById = map;
}

function rebuildMembersDirectory(remoteList = null) {
  const deletedSet = new Set(getDeletedMemberIds());
  const baseList = Array.isArray(remoteList) && remoteList.length > 0
    ? remoteList
    : (typeof DEFAULT_MEMBERS_DIRECTORY !== 'undefined' ? DEFAULT_MEMBERS_DIRECTORY : []);
  const seenRemote = new Set(baseList.map(m => String(m && m.id ? m.id : '').trim().toUpperCase()).filter(Boolean));

  const customList = getCustomMembers().filter((m) => {
    const uid = String(m.id || '').trim().toUpperCase();
    if (!uid || deletedSet.has(uid)) return false;
    if (Array.isArray(remoteList) && remoteList.length > 0) {
      if (seenRemote.has(uid)) return false;
      return Boolean(m.localCreatedAt && (Date.now() - m.localCreatedAt < 90000));
    }
    return true;
  });

  const combined = [...baseList, ...customList].filter(m => m && m.id && !deletedSet.has(String(m.id).trim().toUpperCase()));
  membersDirectory = normalizeMembersDirectory(combined);
  applyServerMemberCounters(membersDirectory);
  applyMemberOverrides(membersDirectory);
  refreshMembersIndex();
  if (typeof window !== 'undefined' && Array.isArray(membersDirectory)) {
    window.membersDirectory = membersDirectory;
  }
  return membersDirectory;
}

function deduplicateTasks(tasks) {
  return deduplicateTasksPure(tasks, getDeletedTaskIds());
}

// ==================== CUSTOM RBAC & SOLE ADMIN INVARIANT ====================
function getCustomAdminRoles() {
  const val = readCachedJson(CUSTOM_ROLES_KEY, {});
  return (val && typeof val === 'object' && !Array.isArray(val)) ? val : {};
}

function saveCustomAdminRoles(roles) {
  writeCachedJson(CUSTOM_ROLES_KEY, roles || {});
}

function applyCustomAdminRoles(members) {
  if (!Array.isArray(members)) return;
  const custom = getCustomAdminRoles();

  for (const m of members) {
    if (!m) continue;
    if (m.id === 'DMC0806') {
      m.isAdmin = true;
      m.isShiftLeader = true;
      continue;
    }
    if (custom[m.id]) {
      m.isAdmin = Boolean(custom[m.id].isAdmin);
      m.isShiftLeader = m.isAdmin ? true : Boolean(custom[m.id].isShiftLeader);
    }
  }

  if (currentUser) {
    if (currentUser.id === 'DMC0806') {
      currentUser.isAdmin = true;
      currentUser.isShiftLeader = true;
    } else if (custom[currentUser.id]) {
      currentUser.isAdmin = Boolean(custom[currentUser.id].isAdmin);
      currentUser.isShiftLeader = currentUser.isAdmin ? true : Boolean(custom[currentUser.id].isShiftLeader);
    }
  }
}

function applyServerMemberCounters(members) {
  const map = serverMemberCounters || {};
  const applyOne = (m) => {
    if (!m || !m.id || !map[m.id]) return;
    const c = map[m.id];
    if (typeof c.soCaHoanThanh === 'number') {
      m.soCaHoanThanh = Math.max(0, c.soCaHoanThanh);
      m.soCa = m.soCaHoanThanh;
    }
    if (typeof c.soCaSinhHoat === 'number') {
      m.soCaSinhHoat = Math.max(0, c.soCaSinhHoat);
    }
  };
  if (Array.isArray(members)) members.forEach(applyOne);
  if (currentUser) applyOne(currentUser);
}

function hydrateLocalStateFromCache() {
  const deletedTasks = getDeletedTaskIds();
  let loadedFromCache = false;
  try {
    const raw = safeStorageGet(DATA_CACHE_KEY, null);
    if (raw) {
      const parsed = JSON.parse(raw);
      const rawTasks = Array.isArray(parsed.currentTasks) ? parsed.currentTasks : DEFAULT_TASKS;
      currentTasks = deduplicateTasks(rawTasks.filter(t => t && !deletedTasks.includes(t.id) && !isStaleRemoteTestTask(t)));
      currentSwaps = Array.isArray(parsed.currentSwaps)
        ? parsed.currentSwaps.map(normalizeSwap).filter(Boolean)
        : DEFAULT_SWAPS_SEED.map(normalizeSwap);
      currentLeaves = Array.isArray(parsed.currentLeaves)
        ? parsed.currentLeaves.map(normalizeLeave).filter(Boolean)
        : DEFAULT_LEAVES_SEED.map(normalizeLeave);
      offlineMutationQueue = Array.isArray(parsed.offlineMutationQueue) ? parsed.offlineMutationQueue : [];
      serverMemberCounters = (parsed.serverMemberCounters && typeof parsed.serverMemberCounters === 'object')
        ? parsed.serverMemberCounters
        : {};
      loadedFromCache = true;
    }
  } catch (e) {}

  if (!loadedFromCache) {
    currentTasks = deduplicateTasks(DEFAULT_TASKS.filter(t => t && !deletedTasks.includes(t.id)));
    currentSwaps = DEFAULT_SWAPS_SEED.map(normalizeSwap);
    currentLeaves = DEFAULT_LEAVES_SEED.map(normalizeLeave);
    offlineMutationQueue = [];
    serverMemberCounters = {};
  }
  applyServerMemberCounters(membersDirectory);
  invalidateStatsIndex();
}

function saveLocalState() {
  invalidateStatsIndex();
  const deletedTasks = getDeletedTaskIds();
  const cleanTasks = (currentTasks || []).filter(t => t && !deletedTasks.includes(t.id));
  safeStorageSet(DATA_CACHE_KEY, JSON.stringify({
    currentTasks: cleanTasks,
    currentSwaps: currentSwaps || [],
    currentLeaves: currentLeaves || [],
    offlineMutationQueue: offlineMutationQueue || [],
    serverMemberCounters: serverMemberCounters || {}
  }));
}

let currentUser = null;
let authSessionEpoch = 0;
let membersDirectory = normalizeMembersDirectory(typeof DEFAULT_MEMBERS_DIRECTORY !== 'undefined' ? DEFAULT_MEMBERS_DIRECTORY : []);
refreshMembersIndex();
let currentTasks = deduplicateTasks(DEFAULT_TASKS);
let currentSwaps = DEFAULT_SWAPS_SEED.map(normalizeSwap);
let currentLeaves = DEFAULT_LEAVES_SEED.map(normalizeLeave);
let offlineMutationQueue = [];
let serverMemberCounters = {};

let activeQrTaskId = null;
let unreadNotifSignature = '';
let currentApproveSubTab = 'swap'; // 'swap' | 'leave' | 'shifts' | 'scanner'
let currentMissionTab = 'shifts'; // 'shifts' | 'swap'
let currentDirDeptFilter = 'ALL';
let editingTaskId = null;
let selectedShiftLeaderId = 'DMC0806';
let currentSyncPollTimer = null;
