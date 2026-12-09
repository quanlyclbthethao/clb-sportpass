// SportPass V10.0 — Pure Domain Logic (Browser Bundle + Node.js Property-Test Importable)

const DOB_REGEX = /^\d{2}\/\d{2}\/\d{4}$/;

// Postel's + Tesler's Law: tolerate compact digits (08062003), dots, dashes, slashes & whitespace -> DD/MM/YYYY
function normalizeDobInputPure(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const compact = s.replace(/\s+/g, '');
  let dd = '';
  let mm = '';
  let yyyy = '';
  const sepMatch = compact.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (sepMatch) {
    dd = sepMatch[1].padStart(2, '0');
    mm = sepMatch[2].padStart(2, '0');
    yyyy = sepMatch[3];
  } else {
    const digits = compact.replace(/[^0-9]/g, '');
    if (digits.length === 8) {
      dd = digits.slice(0, 2);
      mm = digits.slice(2, 4);
      yyyy = digits.slice(4, 8);
    }
  }
  if (!dd || !mm || !yyyy) return s;
  const formatted = `${dd}/${mm}/${yyyy}`;
  return isValidCalendarDob(formatted) ? formatted : s;
}

// Zeigarnik Effect: compute profile completion milestones from the 3 actionable text fields
function computeProfileCompletenessPure(user) {
  const u = user && typeof user === 'object' ? user : {};
  const hasStudentCode = Boolean(getDisplayStudentCode(u));
  const hasPhone = normalizePhoneVN(u.sdt).length >= 9;
  const hasIce = String(u.ice || '').trim().length >= 3;
  const milestones = [
    { key: 'studentCode', label: 'MSSV', fieldId: 'input-studentId', done: hasStudentCode },
    { key: 'phone', label: 'SĐT', fieldId: 'input-phone', done: hasPhone },
    { key: 'ice', label: 'Liên hệ khẩn', fieldId: 'input-ice', done: hasIce }
  ];
  const doneCount = milestones.filter(m => m.done).length;
  const percent = Math.round((doneCount / milestones.length) * 100);
  const missing = milestones.filter(m => !m.done);
  return {
    percent,
    doneCount,
    total: milestones.length,
    missing,
    firstMissing: missing[0] || null
  };
}

function isValidCalendarDob(str) {
  const clean = String(str || '').trim();
  if (!DOB_REGEX.test(clean)) return false;
  const parts = clean.split('/');
  const dd = parseInt(parts[0], 10);
  const mm = parseInt(parts[1], 10);
  const yyyy = parseInt(parts[2], 10);
  const maxYear = new Date().getFullYear();
  if (yyyy < 1940 || yyyy > maxYear || mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;
  const dt = new Date(yyyy, mm - 1, dd);
  return dt.getFullYear() === yyyy && (dt.getMonth() + 1) === mm && dt.getDate() === dd;
}

function getSportPassInitials(name) {
  if (!name) return 'SP';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function normalizePhoneVN(val) {
  if (val === undefined || val === null) return '';
  let digits = String(val).trim().replace(/[^0-9]/g, '');
  if (!digits) return '';
  while (digits.startsWith('84') && digits.length >= 11) {
    digits = digits.slice(2);
    while (digits.length > 9 && digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    digits = '0' + digits;
  }
  while (digits.startsWith('00') && digits.length >= 11) {
    digits = digits.slice(1);
  }
  if (!digits.startsWith('0') && digits.length === 9) {
    digits = '0' + digits;
  }
  return digits;
}

function normalizeRoleValue(rawRole) {
  const r = String(rawRole || '').trim().toLowerCase();
  if (!r) return 'Thành viên';
  if (r.includes('phó chủ nhiệm')) return 'Phó chủ nhiệm';
  if (r.includes('chủ nhiệm')) return 'Chủ nhiệm';
  if (r.includes('trưởng ban')) return 'Trưởng ban';
  if (r.includes('phó ban')) return 'Phó ban';
  if (r.includes('thư ký')) return 'Thư ký';
  if (r.includes('thủ quỹ')) return 'Thủ quỹ';
  return 'Thành viên';
}

function getDisplayStudentCode(member) {
  if (!member) return '';
  const idUpper = String(member.id || '').trim().toUpperCase();
  const candidates = [member.studentCode, member.mssv];
  for (const raw of candidates) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    if (DOB_REGEX.test(clean)) continue;
    if (idUpper && clean.toUpperCase() === idUpper) continue;
    return clean;
  }
  return '';
}

function formatMemberDob(member, fallbackDir) {
  if (!member) return '08/06/2003';
  if (member.ngaySinh && DOB_REGEX.test(String(member.ngaySinh).trim())) return String(member.ngaySinh).trim();
  if (member.mssv && DOB_REGEX.test(String(member.mssv).trim())) return String(member.mssv).trim();
  const dir = Array.isArray(fallbackDir)
    ? fallbackDir
    : (typeof DEFAULT_MEMBERS_DIRECTORY !== 'undefined' ? DEFAULT_MEMBERS_DIRECTORY : null);
  if (dir) {
    const canonical = dir.find(x => x && x.id === member.id && DOB_REGEX.test(String(x.mssv || '').trim()));
    if (canonical) return String(canonical.mssv).trim();
  }
  const m = String(member.id || '').match(/(\d{2})(\d{2})$/);
  return m ? `${m[1]}/${m[2]}/2004` : '08/06/2003';
}

function getTheTrangTheme(theTrang) {
  const raw = String(theTrang || '');
  const lower = raw.toLowerCase();
  if (lower.includes('chấn thương') || lower.includes('nghỉ') || lower.includes('miễn')) {
    return { label: raw || 'Chấn thương nhẹ (Tạm miễn trực)', tone: 'danger', exempt: true };
  }
  if (lower.includes('hồi phục') || lower.includes('nhẹ')) {
    return { label: raw || 'Hồi phục nhẹ (Hỗ trợ bàn)', tone: 'warning', exempt: false };
  }
  return { label: raw || 'Khỏe mạnh (100% Sẵn sàng)', tone: 'success', exempt: false };
}

function normalizeMember(raw, fallbackDir) {
  if (!raw) return null;
  const copy = structuredClone(raw);
  const id = String(copy.id || '').trim();
  if (!id) return null;

  const shiftsDone = Math.max(0, Number(copy.soCaHoanThanh ?? copy.soCa ?? 0) || 0);
  const activitiesDone = Math.max(0, Number(copy.soCaSinhHoat ?? 0) || 0);
  const sdt = String(copy.sdt || '').trim();
  const ice = String(copy.ice || '').trim() || sdt;
  const boMon = String(copy.boMon || 'Ban Nhân Sự').trim();
  const cacBan = Array.isArray(copy.cacBan) && copy.cacBan.length > 0
    ? Array.from(new Set(copy.cacBan.map(x => String(x || '').trim()).filter(Boolean)))
    : (boMon ? [boMon] : []);

  copy.id = id;
  copy.hoTen = String(copy.hoTen || '').trim();
  copy.lop = String(copy.lop || '').trim();
  copy.boMon = boMon;
  copy.cacBan = cacBan;
  copy.chucVu = String(copy.chucVu || 'Thành viên').trim();
  copy.sdt = sdt;
  copy.ice = ice;
  copy.yTe = String(copy.yTe || 'Bình thường').trim();
  copy.theTrang = String(copy.theTrang || 'Khỏe mạnh (100% Sẵn sàng)').trim();
  copy.status = String(copy.status || 'Sẵn sàng').trim();
  copy.ngaySinh = formatMemberDob(copy, fallbackDir);
  copy.studentCode = getDisplayStudentCode(copy);
  copy.mssv = copy.studentCode;
  copy.soCaHoanThanh = shiftsDone;
  copy.soCa = shiftsDone;
  copy.soCaSinhHoat = activitiesDone;
  copy.shiftOffset = Number(copy.shiftOffset) || 0;
  copy.activityOffset = Number(copy.activityOffset) || 0;
  copy.isAdmin = id === 'DMC0806' ? true : Boolean(copy.isAdmin);
  copy.isShiftLeader = copy.isAdmin ? true : Boolean(copy.isShiftLeader);
  copy.hasCustomPassword = Boolean(copy.hasCustomPassword);
  copy.donVi = copy.donVi || 'Trường Đại học Hải Dương';
  return copy;
}

function normalizeMembersDirectory(rawList, fallbackDir) {
  const byId = new Map();
  for (const raw of (Array.isArray(rawList) ? rawList : [])) {
    const m = normalizeMember(raw, fallbackDir);
    if (!m) continue;
    const prev = byId.get(m.id);
    if (!prev) {
      byId.set(m.id, m);
      continue;
    }
    for (const dept of m.cacBan) {
      if (!prev.cacBan.includes(dept)) prev.cacBan.push(dept);
    }
    const prevIsMemberOnly = prev.chucVu.toLowerCase().startsWith('thành viên');
    const nextIsMemberOnly = m.chucVu.toLowerCase().startsWith('thành viên');
    if ((m.isAdmin && !prev.isAdmin) || (m.isShiftLeader && !prev.isShiftLeader) || (prevIsMemberOnly && !nextIsMemberOnly)) {
      prev.chucVu = m.chucVu;
      prev.boMon = m.boMon;
    }
    prev.isAdmin = prev.isAdmin || m.isAdmin;
    prev.isShiftLeader = prev.isAdmin || prev.isShiftLeader || m.isShiftLeader;
    prev.hasCustomPassword = prev.hasCustomPassword || m.hasCustomPassword;
    if (!prev.sdt && m.sdt) prev.sdt = m.sdt;
    if ((!prev.ice || prev.ice === prev.sdt) && m.ice) prev.ice = m.ice;
    if (prev.yTe === 'Bình thường' && m.yTe && m.yTe !== 'Bình thường') prev.yTe = m.yTe;
    if (!prev.studentCode && m.studentCode) {
      prev.studentCode = m.studentCode;
      prev.mssv = m.studentCode;
    }
    prev.soCaHoanThanh = Math.max(prev.soCaHoanThanh, m.soCaHoanThanh);
    prev.soCa = prev.soCaHoanThanh;
    prev.soCaSinhHoat = Math.max(prev.soCaSinhHoat, m.soCaSinhHoat);
    if (!prev.shiftOffset && m.shiftOffset) prev.shiftOffset = m.shiftOffset;
    if (!prev.activityOffset && m.activityOffset) prev.activityOffset = m.activityOffset;
  }
  return Array.from(byId.values());
}

function normalizeTask(raw) {
  if (!raw || !raw.title) return null;
  const copy = structuredClone(raw);
  const uniq = (arr) => Array.from(new Set((Array.isArray(arr) ? arr : []).map(x => String(x || '').trim()).filter(Boolean)));
  const rawTime = String(copy.time || '').trim();
  const dateMatch = rawTime.match(/\((\d{1,2}\/\d{1,2}\/\d{4})\)\s*$/);
  copy.id = String(copy.id || ('TASK_' + Date.now())).trim();
  copy.title = String(copy.title).trim();
  copy.location = String(copy.location || 'SVĐ Trung Tâm').trim();
  copy.time = rawTime;
  copy.date = String(copy.date || (dateMatch ? dateMatch[1] : '')).trim();
  copy.timeRange = String(copy.timeRange || rawTime.replace(/\s*\([^)]*\)\s*$/, '')).trim();
  copy.quota = Math.max(1, Number(copy.quota) || 4);
  copy.category = copy.category === 'activity' ? 'activity' : 'shift';
  copy.joinedMembers = uniq(copy.joinedMembers);
  copy.assignedMembers = uniq(copy.assignedMembers);
  copy.waitlist = uniq(copy.waitlist);
  copy.checkedInMembers = uniq(copy.checkedInMembers);
  copy.checkinLogs = Array.isArray(copy.checkinLogs) ? copy.checkinLogs : [];
  copy.departmentQuotas = (copy.departmentQuotas && typeof copy.departmentQuotas === 'object') ? copy.departmentQuotas : {};
  copy.status = copy.status || 'active';
  return copy;
}

function normalizeSwap(raw) {
  if (!raw) return null;
  const copy = structuredClone(raw);
  copy.id = String(copy.id || ('SWAP_' + Date.now()));
  copy.taskId = String(copy.taskId || '');
  copy.fromId = String(copy.fromId || copy.fromMemberId || '');
  copy.fromName = String(copy.fromName || copy.fromMemberName || copy.fromId);
  copy.fromClass = String(copy.fromClass || '');
  copy.toId = String(copy.toId || copy.toMemberId || 'CA_DIEU_PHOI');
  copy.toName = String(copy.toName || (copy.toId && !copy.toId.startsWith('CA_') ? copy.toId : 'Ban Điều Phối sắp xếp'));
  copy.currentShift = String(copy.currentShift || copy.taskTitle || copy.taskId);
  copy.reason = String(copy.reason || '');
  copy.type = copy.type || (copy.toId && !copy.toId.startsWith('CA_') ? 'swap' : 'transfer');
  copy.status = copy.status || 'pending';
  return copy;
}

function normalizeLeave(raw) {
  if (!raw) return null;
  const copy = structuredClone(raw);
  copy.id = String(copy.id || ('LEAVE_' + Date.now()));
  copy.taskId = String(copy.taskId || '');
  copy.memberId = String(copy.memberId || '');
  copy.memberName = String(copy.memberName || copy.memberId);
  copy.timeLabel = String(copy.timeLabel || `Ca ${copy.taskId}`);
  copy.reason = String(copy.reason || '');
  copy.urgent = (copy.urgent === true || String(copy.urgent || '').toLowerCase() === 'true');
  copy.status = copy.status || 'pending';
  return copy;
}

function isStaleRemoteTestTask(t) {
  if (!t) return true;
  const id = String(t.id || '');
  const title = String(t.title || '');
  return id.startsWith('MUT_TASK_') || id.startsWith('TASK_TEST_WITHDRAW_') || id.startsWith('TASK_ROTATION_') || title === 'Task Test';
}

function deduplicateTasksPure(tasks, deletedTaskIds) {
  if (!Array.isArray(tasks)) return [];
  const deletedSet = new Set(Array.isArray(deletedTaskIds) ? deletedTaskIds : []);
  const map = new Map();

  for (const raw of tasks) {
    const copy = normalizeTask(raw);
    if (!copy || deletedSet.has(copy.id)) continue;

    const semKey = `${copy.title.toLowerCase()}||${copy.time.toLowerCase()}||${copy.location.toLowerCase()}`;
    if (!map.has(semKey)) {
      map.set(semKey, copy);
    } else {
      const existing = map.get(semKey);
      if (/^TASK_\d+$/i.test(copy.id) && !/^TASK_\d+$/i.test(existing.id)) {
        existing.id = copy.id;
      }
      existing.joinedMembers = Array.from(new Set([...existing.joinedMembers, ...copy.joinedMembers]));
      existing.assignedMembers = Array.from(new Set([...existing.assignedMembers, ...copy.assignedMembers]));
      existing.waitlist = Array.from(new Set([...existing.waitlist, ...copy.waitlist]));
      existing.checkedInMembers = Array.from(new Set([...existing.checkedInMembers, ...copy.checkedInMembers]));
      if (copy.checkinLogs.length > existing.checkinLogs.length) existing.checkinLogs = copy.checkinLogs;
      existing.quota = Math.max(existing.quota, copy.quota);
      if (copy.category === 'activity') existing.category = 'activity';
      if (!existing.notes && copy.notes) existing.notes = copy.notes;
      if (Object.keys(existing.departmentQuotas).length === 0 && Object.keys(copy.departmentQuotas).length > 0) {
        existing.departmentQuotas = copy.departmentQuotas;
      }
    }
  }
  return Array.from(map.values());
}

function buildMemberStatsIndex(tasks, deletedTaskIds) {
  const index = new Map();
  const cleanTasks = deduplicateTasksPure(tasks || [], deletedTaskIds || []);
  for (const t of cleanTasks) {
    if (!t || !Array.isArray(t.checkedInMembers)) continue;
    const isAct = t.category === 'activity';
    for (const rawUid of t.checkedInMembers) {
      const uid = String(rawUid || '').trim();
      if (!uid) continue;
      let entry = index.get(uid);
      if (!entry) {
        entry = { shiftsCheckedIn: 0, activitiesCheckedIn: 0 };
        index.set(uid, entry);
      }
      if (isAct) entry.activitiesCheckedIn++;
      else entry.shiftsCheckedIn++;
    }
  }
  return index;
}

function computeMemberStatsFromIndex(member, statsIndex) {
  if (!member) return { shiftsCount: 0, activitiesCount: 0 };
  const uid = String(member.id || '').trim();
  const entry = statsIndex && typeof statsIndex.get === 'function' ? statsIndex.get(uid) : null;
  const shiftsCheckedIn = entry ? entry.shiftsCheckedIn : 0;
  const activitiesCheckedIn = entry ? entry.activitiesCheckedIn : 0;
  const baseShifts = Math.max(Number(member.soCaHoanThanh ?? member.soCa ?? 0) || 0, shiftsCheckedIn);
  const baseActivities = Math.max(Number(member.soCaSinhHoat ?? 0) || 0, activitiesCheckedIn);

  return {
    shiftsCount: Math.max(0, baseShifts + (Number(member.shiftOffset) || 0)),
    activitiesCount: Math.max(0, baseActivities + (Number(member.activityOffset) || 0))
  };
}

function getTaskOccupancy(task, uid = '') {
  const occupied = Array.from(new Set([...(task?.joinedMembers || []), ...(task?.assignedMembers || [])]));
  const quota = Math.max(1, Number(task?.quota) || 4);
  return {
    occupied,
    quota,
    isFull: occupied.length >= quota,
    isMine: Boolean(uid && occupied.includes(uid)),
    isChecked: Boolean(uid && Array.isArray(task?.checkedInMembers) && task.checkedInMembers.includes(uid)),
    isWaitlisted: Boolean(uid && Array.isArray(task?.waitlist) && task.waitlist.includes(uid))
  };
}

function parseShiftTimeRange(timeStr) {
  if (!timeStr) return null;
  const m = String(timeStr).match(/(\d{1,2})[:h](\d{2})\s*[-–]\s*(\d{1,2})[:h](\d{2})(.*)$/i);
  if (!m) return null;
  const start = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  let end = parseInt(m[3], 10) * 60 + parseInt(m[4], 10);
  const overnight = end <= start;
  if (overnight) end += 1440;
  const day = String(m[5] || '').trim().replace(/^\((.*)\)$/, '$1').trim().toLowerCase();
  return { start, end, overnight, day };
}

function checkShiftTimeConflict(taskA, taskB) {
  if (!taskA || !taskB || taskA.id === taskB.id) return false;
  const rA = parseShiftTimeRange(taskA.time || taskA.timeRange);
  const rB = parseShiftTimeRange(taskB.time || taskB.timeRange);
  if (!rA || !rB) return false;
  const normDay = (v) => String(v || '').trim().replace(/^\((.*)\)$/, '$1').trim().toLowerCase();
  const dayA = normDay(taskA.date || rA.day);
  const dayB = normDay(taskB.date || rB.day);
  if ((dayA || dayB) && dayA !== dayB) return false;
  if (rA.start < rB.end && rB.start < rA.end) return true;
  if (rA.overnight && !rB.overnight && rA.start < (rB.end + 1440) && (rB.start + 1440) < rA.end) return true;
  if (rB.overnight && !rA.overnight && rB.start < (rA.end + 1440) && (rA.start + 1440) < rB.end) return true;
  return false;
}

function hasShiftTimeConflictPure(memberId, targetTask, tasks) {
  if (!memberId || !targetTask) return false;
  for (const t of (tasks || [])) {
    if (!t || t.id === targetTask.id) continue;
    const involved =
      (Array.isArray(t.joinedMembers) && t.joinedMembers.includes(memberId)) ||
      (Array.isArray(t.assignedMembers) && t.assignedMembers.includes(memberId));
    if (involved && checkShiftTimeConflict(t, targetTask)) return true;
  }
  return false;
}

function calculateSmartRotationPure(task, directory, tasks, statsIndex, membersById) {
  if (!task) return [];
  const totalQuota = Math.max(1, Number(task.quota) || 4);
  const existing = new Set([...(task.joinedMembers || []), ...(task.assignedMembers || [])]);
  const usedIds = new Set(existing);
  const picked = [];

  const deptQuotas = (task.departmentQuotas && typeof task.departmentQuotas === 'object')
    ? Object.entries(task.departmentQuotas).filter(([, q]) => Number(q) > 0)
    : [];

  const isActivity = task.category === 'activity';
  const memberMatchesDept = (m, dept) => Boolean(m && (m.boMon === dept || (Array.isArray(m.cacBan) && m.cacBan.includes(dept))));

  // Precompute conflict set & fairness scores ONCE in O(T + M) before sort
  const conflictIds = new Set();
  for (const t of (tasks || [])) {
    if (!t || t.id === task.id) continue;
    if (!checkShiftTimeConflict(t, task)) continue;
    if (Array.isArray(t.joinedMembers)) t.joinedMembers.forEach(id => conflictIds.add(id));
    if (Array.isArray(t.assignedMembers)) t.assignedMembers.forEach(id => conflictIds.add(id));
  }

  const scoreMap = new Map();
  for (const m of (directory || [])) {
    if (!m || !m.id) continue;
    const st = statsIndex ? computeMemberStatsFromIndex(m, statsIndex) : null;
    const score = st
      ? (isActivity ? st.activitiesCount : st.shiftsCount)
      : (isActivity ? (Number(m.soCaSinhHoat) || 0) : (Number(m.soCaHoanThanh ?? m.soCa ?? 0) || 0));
    scoreMap.set(m.id, score);
  }

  const getById = (id) => (membersById && membersById.get(id)) || (directory || []).find(x => x && x.id === id);

  const pickForBucket = (deptFilter, neededCount) => {
    let remaining = Number(neededCount) || 0;
    if (deptFilter) {
      let alreadyInDept = 0;
      for (const eid of existing) {
        if (memberMatchesDept(getById(eid), deptFilter)) alreadyInDept++;
      }
      remaining = Math.max(0, remaining - alreadyInDept);
    }
    if (remaining <= 0) return;

    const candidates = (directory || []).filter(m => {
      if (!m || !m.id || usedIds.has(m.id) || conflictIds.has(m.id)) return false;
      if (deptFilter && !memberMatchesDept(m, deptFilter)) return false;
      const healthSource = (m.yTe && m.yTe !== 'Bình thường') ? m.yTe : m.theTrang;
      if (getTheTrangTheme(healthSource).exempt) return false;
      return true;
    });

    candidates.sort((a, b) => (scoreMap.get(a.id) || 0) - (scoreMap.get(b.id) || 0));

    for (const m of candidates) {
      if (picked.length + existing.size >= totalQuota) break;
      if (remaining <= 0) break;
      usedIds.add(m.id);
      picked.push({ member: m, dept: deptFilter || m.boMon || 'CLB Thể Thao' });
      remaining--;
    }
  };

  if (deptQuotas.length > 0) {
    for (const [deptName, q] of deptQuotas) {
      pickForBucket(deptName, Number(q));
    }
  } else {
    pickForBucket(null, Math.max(0, totalQuota - existing.size));
  }

  return picked;
}

function parseCameraQrPayload(rawCode, fallbackTaskId, nowMs) {
  const trimmed = String(rawCode || '').trim();
  if (!trimmed.startsWith('SPORTPASS:CHECKIN:')) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }
  const parts = trimmed.split(':');
  const taskId = String(parts[2] || fallbackTaskId || '').trim();
  const memberId = String(parts[3] || '').trim();
  const scannedSlot = Number(parts[4]);
  if (parts.length !== 5 || !memberId || !Number.isInteger(scannedSlot) || scannedSlot < 0) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }
  const ts = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const nowSlot = Math.floor(ts / 45000);
  if (Math.abs(nowSlot - scannedSlot) > 2) {
    return { ok: false, reason: 'EXPIRED', taskId, memberId, scannedSlot, nowSlot };
  }
  return { ok: true, taskId, memberId, scannedSlot, nowSlot };
}

function reconcileShiftAdjustOffsetPure({ curRaw, taskCount, curOffset, serverTotal }) {
  const prevBase = Math.max(Number(curRaw) || 0, Number(taskCount) || 0);
  const displayedBefore = Math.max(0, prevBase + (Number(curOffset) || 0));
  const cleanServer = Math.max(0, Number(serverTotal) || 0);
  const nextBase = Math.max(cleanServer, Number(taskCount) || 0);
  return {
    displayed: displayedBefore,
    nextOffset: displayedBefore - nextBase,
    serverTotal: cleanServer
  };
}

function mergeSyncRequestsPure(localList, serverList, queuedIds, nowMs, isSwap) {
  const normalizer = isSwap ? normalizeSwap : normalizeLeave;
  const queuedSet = queuedIds instanceof Set ? queuedIds : new Set(queuedIds || []);
  const ts = typeof nowMs === 'number' ? nowMs : Date.now();
  const validSwapStatus = new Set(['pending', 'approved', 'rejected']);

  const serverClean = (Array.isArray(serverList) ? serverList : [])
    .map(normalizer)
    .filter((item) => {
      if (!item || !item.id || String(item.id).includes('_SEED_')) return false;
      if (isSwap) {
        return item.taskId !== 'SHIFT_ADJUST' && validSwapStatus.has(String(item.status || '').trim().toLowerCase());
      }
      return item.status !== 'cancelled';
    });

  const serverIds = new Set(serverClean.map(x => x.id));
  const preservedLocal = (Array.isArray(localList) ? localList : []).filter((item) => {
    if (!item || !item.id || String(item.id).includes('_SEED_') || serverIds.has(item.id)) return false;
    if (item.status === 'cancelled') return false;
    if (isSwap && (item.taskId === 'SHIFT_ADJUST' || !validSwapStatus.has(String(item.status || '').trim().toLowerCase()))) return false;
    return queuedSet.has(item.id) || Boolean(item.localCreatedAt && (ts - item.localCreatedAt < 60000));
  });

  return [...serverClean, ...preservedLocal];
}

function shouldDismissOnBackdrop(panelRect, downPt, upPt, targetIsDialog) {
  if (!targetIsDialog || !panelRect || !downPt || !upPt) return false;
  const isOutside = (pt) => (
    pt.x < panelRect.left || pt.x > panelRect.right || pt.y < panelRect.top || pt.y > panelRect.bottom
  );
  return isOutside(downPt) && isOutside(upPt);
}

function enforceRoleUpdate(user, requestedRole) {
  if (!user) return 'Thành viên';
  if (!user.isAdmin) return normalizeRoleValue(user.chucVu);
  const clean = String(requestedRole || '').trim();
  return clean ? normalizeRoleValue(clean) : normalizeRoleValue(user.chucVu);
}

function classifyHttpMutationOutcome(httpStatus, jsonBody) {
  const status = Number(httpStatus) || 0;
  const code = String(jsonBody && jsonBody.code ? jsonBody.code : '').trim().toUpperCase();
  const msg = String(jsonBody && jsonBody.message ? jsonBody.message : '').trim();
  if (status === 401 || code === 'UNAUTHORIZED') {
    return { kind: 'unauthorized', code: 'UNAUTHORIZED', message: msg || 'Phiên đăng nhập đã hết hạn.' };
  }
  if (status === 400 || status === 403 || status === 404 || code === 'FORBIDDEN' || code === 'WRONG_PASSWORD') {
    return { kind: 'fatal', code: code || `HTTP_${status}`, message: msg || 'Thao tác không hợp lệ hoặc không đủ quyền.' };
  }
  if (status >= 200 && status < 300 && jsonBody) {
    if (jsonBody.success === true) return { kind: 'ok', code: 'OK', message: msg };
    if (jsonBody.success === false) {
      return { kind: 'fatal', code: code || 'REJECTED', message: msg || 'Máy chủ từ chối yêu cầu.' };
    }
  }
  return { kind: 'retryable', code: code || `HTTP_${status || 'NET'}`, message: msg || 'Mạng gián đoạn, sẽ tự động thử lại.' };
}

function reconcileOutboxAfterAttempt(queue, attemptedId, outcomeKind) {
  const list = Array.isArray(queue) ? queue : [];
  if (!attemptedId) return list.map(item => (item ? { ...item } : item)).filter(Boolean);
  if (outcomeKind === 'ok' || outcomeKind === 'fatal') {
    return list.filter(item => item && item.id !== attemptedId).map(item => ({ ...item }));
  }
  return list
    .filter(Boolean)
    .map(item => (item.id === attemptedId ? { ...item, attempts: (Number(item.attempts) || 0) + 1 } : { ...item }));
}

function reconcileCrossTabStorageEvent(changedKey, newValue, activeUserId) {
  const key = changedKey === null || changedKey === undefined ? '' : String(changedKey);
  if (!key) {
    return { invalidateAll: true, invalidateKey: null, shouldLogout: !newValue, shouldExpireToken: false, shouldReloadState: true };
  }
  const curId = String(activeUserId || '').trim().toUpperCase();
  if (key === 'CLB_SPORTPASS_AUTH_SESSION') {
    let nextId = '';
    if (newValue) {
      try {
        const parsed = JSON.parse(newValue);
        nextId = String(parsed && parsed.id ? parsed.id : '').trim().toUpperCase();
      } catch (e) {}
    }
    const removed = !newValue;
    const switchedUser = Boolean(nextId && curId && nextId !== curId);
    return {
      invalidateAll: false,
      invalidateKey: null,
      shouldLogout: Boolean(curId && (removed || switchedUser)),
      shouldExpireToken: false,
      shouldReloadState: false
    };
  }
  if (key === 'CLB_SESSION_TOKEN_V10') {
    return {
      invalidateAll: false,
      invalidateKey: null,
      shouldLogout: false,
      shouldExpireToken: Boolean(curId && !newValue),
      shouldReloadState: false
    };
  }
  const stateKeys = new Set([
    'CLB_SPORTPASS_DATA_CACHE',
    'CLB_MEMBER_OVERRIDES',
    'CLB_DELETED_TASK_IDS',
    'CLB_DELETED_MEMBER_IDS',
    'CLB_CUSTOM_MEMBERS',
    'CLB_CUSTOM_ADMIN_ROLES'
  ]);
  if (stateKeys.has(key)) {
    return { invalidateAll: false, invalidateKey: key, shouldLogout: false, shouldExpireToken: false, shouldReloadState: true };
  }
  return { invalidateAll: false, invalidateKey: null, shouldLogout: false, shouldExpireToken: false, shouldReloadState: false };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DOB_REGEX,
    isValidCalendarDob,
    normalizeDobInputPure,
    computeProfileCompletenessPure,
    getSportPassInitials,
    normalizePhoneVN,
    normalizeRoleValue,
    getDisplayStudentCode,
    formatMemberDob,
    getTheTrangTheme,
    normalizeMember,
    normalizeMembersDirectory,
    normalizeTask,
    normalizeSwap,
    normalizeLeave,
    isStaleRemoteTestTask,
    deduplicateTasksPure,
    buildMemberStatsIndex,
    computeMemberStatsFromIndex,
    getTaskOccupancy,
    parseShiftTimeRange,
    checkShiftTimeConflict,
    hasShiftTimeConflictPure,
    calculateSmartRotationPure,
    parseCameraQrPayload,
    reconcileShiftAdjustOffsetPure,
    mergeSyncRequestsPure,
    shouldDismissOnBackdrop,
    enforceRoleUpdate,
    classifyHttpMutationOutcome,
    reconcileOutboxAfterAttempt,
    reconcileCrossTabStorageEvent
  };
}
