// SportPass V11.0 — Members Directory, Search/Filter, Role & Count Management, Self-Register & Add/Delete

let expandedAdminMemberId = null;
let pendingDeleteMemberId = null;
let isAddMemberIdManual = false;
let membersSearchDebounceTimer = 0;

function buildDeptFilterChips(activeDept, onSelectFn) {
  const chips = [
    el('button', {
      type: 'button',
      className: `filter-chip${activeDept === 'ALL' ? ' active' : ''}`,
      'aria-pressed': String(activeDept === 'ALL'),
      onClick: () => onSelectFn('ALL')
    }, 'Tất cả')
  ];
  for (const d of ALL_DEPARTMENTS) {
    const isAct = activeDept === d;
    chips.push(
      el('button', {
        type: 'button',
        className: `filter-chip${isAct ? ' active' : ''}`,
        'aria-pressed': String(isAct),
        onClick: () => onSelectFn(d)
      }, d.replace(/^Ban\s+/i, ''))
    );
  }
  return chips;
}

function scheduleRenderMembersModalList() {
  if (membersSearchDebounceTimer) clearTimeout(membersSearchDebounceTimer);
  membersSearchDebounceTimer = setTimeout(() => {
    membersSearchDebounceTimer = 0;
    renderMembersModalList();
  }, 120);
}

function openMembersModal() {
  renderMembersModalList();
  openSheetDialog('members-modal');
}

function closeMembersModal() {
  return closeSheetDialog('members-modal');
}

function toggleMemberRole(memberId, roleType) {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Quản trị viên mới được phân quyền.');
    return;
  }
  if (memberId === 'DMC0806') {
    showToast('Quyền Quản trị gốc DMC0806 được bảo vệ vĩnh viễn.');
    return;
  }
  const target = (membersDirectory || []).find(m => m.id === memberId);
  if (!target) return;
  const nextAdmin = roleType === 'admin' ? !target.isAdmin : Boolean(target.isAdmin);
  if (roleType === 'leader' && nextAdmin && target.isShiftLeader) {
    showToast('Quản trị viên luôn có quyền Trưởng ca.');
    return;
  }
  const nextLeader = nextAdmin ? true : (roleType === 'leader' ? !target.isShiftLeader : Boolean(target.isShiftLeader));

  for (const m of (membersDirectory || [])) {
    if (m.id === memberId) {
      m.isAdmin = nextAdmin;
      m.isShiftLeader = nextLeader;
    }
  }
  const custom = getCustomAdminRoles();
  custom[memberId] = { isAdmin: nextAdmin, isShiftLeader: nextLeader };
  saveCustomAdminRoles(custom);

  dispatchBackendMutation('UPDATE_ROLE', {
    memberId,
    isAdmin: nextAdmin,
    isShiftLeader: nextLeader,
    adminActorId: currentUser.id
  });

  renderMembersModalList();
  showToast(`Đã cập nhật quyền cho ${target.hoTen}.`);
}

function adjustMemberShiftCount(memberId, delta, metric = 'shift') {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Quản trị viên mới được điều chỉnh số ca.');
    return;
  }
  const kind = metric === 'activity' ? 'activity' : 'shift';
  adjustMemberCounter(memberId, kind, delta);
  if (currentUser && currentUser.id === memberId) {
    renderProfileData();
  }
  dispatchBackendMutation('SHIFT_ADJUST', {
    memberId,
    delta,
    metric: kind,
    reason: kind === 'activity' ? 'Điều chỉnh số ca sinh hoạt' : 'Điều chỉnh số ca trực',
    adminActorId: currentUser.id
  });
  saveLocalState();
  renderMembersModalList();
  const label = kind === 'activity' ? 'ca sinh hoạt' : 'ca trực';
  showToast(`Đã điều chỉnh ${delta > 0 ? '+1' : '-1'} ${label} cho ${memberId}.`);
}

function renderMembersModalList() {
  const filterBar = document.getElementById('membersDeptFilterBar') || document.getElementById('members-dept-filter');
  const container = document.getElementById('membersModalList');
  if (filterBar) {
    const depts = ['ALL', ...ALL_DEPARTMENTS];
    const chips = depts.map((d) => {
      const active = d === currentDirDeptFilter;
      return el('button', {
        type: 'button',
        className: active
          ? 'spring-tap shrink-0 h-8 px-3 rounded-full text-[11.5px] font-bold whitespace-nowrap bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-[0_2px_8px_rgba(2,132,199,0.28)] border border-transparent transition-gpu'
          : 'spring-tap shrink-0 h-8 px-3 rounded-full text-[11.5px] font-semibold whitespace-nowrap bg-white/95 text-slate-700 border border-sky-200/80 hover:border-sky-300 shadow-[0_1px_4px_rgba(2,132,199,0.06)] transition-gpu',
        'aria-selected': String(active),
        onClick: () => {
          currentDirDeptFilter = d;
          renderMembersModalList();
        }
      }, d === 'ALL' ? 'Tất cả' : d);
    });
    mount(filterBar, chips);
  }
  if (!container) return;

  const uniqueMap = new Map();
  for (const m of (membersDirectory || [])) {
    if (m && m.id && !uniqueMap.has(m.id)) uniqueMap.set(m.id, m);
  }
  const uniqueList = Array.from(uniqueMap.values());
  if (currentUser) {
    const idx = uniqueList.findIndex(m => m.id === currentUser.id);
    if (idx > 0) {
      const me = uniqueList.splice(idx, 1)[0];
      uniqueList.unshift(me);
    }
  }

  const q = (document.getElementById('iptSearchMembers')?.value || '').trim().toLowerCase();
  const visible = uniqueList.filter((m) => {
    const inDept = currentDirDeptFilter === 'ALL' || m.boMon === currentDirDeptFilter || (Array.isArray(m.cacBan) && m.cacBan.includes(currentDirDeptFilter));
    if (!inDept) return false;
    if (!q) return true;
    return (
      String(m.hoTen || '').toLowerCase().includes(q) ||
      String(m.id || '').toLowerCase().includes(q) ||
      getDisplayStudentCode(m).toLowerCase().includes(q) ||
      String(m.lop || '').toLowerCase().includes(q) ||
      String(m.boMon || '').toLowerCase().includes(q) ||
      (Array.isArray(m.cacBan) && m.cacBan.join(' ').toLowerCase().includes(q))
    );
  });

  safeSetText('membersCountBadge', `${visible.length} / ${uniqueList.length}`);
  safeSetText('members-count-subtitle', `${visible.length} thành viên • ${ALL_DEPARTMENTS.length} ban`);

  if (visible.length === 0) {
    mount(container, el('div', { className: 'p-5 rounded-2xl border border-sky-100 bg-white/90 text-center text-[12px] text-slate-500' },
      q ? `Không tìm thấy thành viên phù hợp với "${q}".` : 'Không tìm thấy thành viên phù hợp.'
    ));
    return;
  }

  const isAdmin = Boolean(currentUser && currentUser.isAdmin);
  const avatarPalette = [
    'bg-gradient-to-br from-blue-600 via-sky-500 to-cyan-400',
    'bg-indigo-600',
    'bg-teal-600',
    'bg-amber-500',
    'bg-sky-700'
  ];
  const cards = visible.map((m, idx) => {
    const isMe = currentUser && m.id === currentUser.id;
    const isRoot = m.id === 'DMC0806';
    const mStats = computeMemberStats(m);
    const mCode = getDisplayStudentCode(m);
    const idLine = mCode ? `ID: ${m.id} · MSSV: ${mCode}` : `ID: ${m.id}`;
    const isExpanded = isAdmin && expandedAdminMemberId === m.id;
    const deptText = Array.isArray(m.cacBan) && m.cacBan.length > 1 ? m.cacBan.join(' · ') : (m.boMon || 'CLB');
    const avBg = isMe ? avatarPalette[0] : avatarPalette[idx % avatarPalette.length];

    const adminDrawer = isExpanded
      ? el('div', { className: 'member-admin-drawer pt-2 border-t border-slate-100 flex flex-wrap gap-1.5' },
          !isMe
            ? el('button', {
                type: 'button',
                className: `btn-mini ${m.isAdmin ? 'btn-mini-sky' : 'btn-mini-soft'}`,
                disabled: isRoot,
                onClick: () => toggleMemberRole(m.id, 'admin')
              }, m.isAdmin ? 'Đã cấp Admin' : 'Cấp Admin')
            : null,
          !isMe
            ? el('button', {
                type: 'button',
                className: `btn-mini ${m.isShiftLeader ? 'btn-mini-emerald' : 'btn-mini-soft'}`,
                disabled: isRoot,
                onClick: () => toggleMemberRole(m.id, 'leader')
              }, m.isShiftLeader ? 'Đang là Trưởng ca' : 'Trưởng ca')
            : null,
          el('button', { type: 'button', className: 'btn-mini btn-mini-soft', onClick: () => adjustMemberShiftCount(m.id, 1, 'shift') }, '+1 Trực'),
          el('button', { type: 'button', className: 'btn-mini btn-mini-rose', onClick: () => adjustMemberShiftCount(m.id, -1, 'shift') }, '-1 Trực'),
          el('button', { type: 'button', className: 'btn-mini btn-mini-soft', onClick: () => adjustMemberShiftCount(m.id, 1, 'activity') }, '+1 SH'),
          el('button', { type: 'button', className: 'btn-mini btn-mini-rose', onClick: () => adjustMemberShiftCount(m.id, -1, 'activity') }, '-1 SH'),
          (!isMe && !isRoot)
            ? el('button', { type: 'button', className: 'btn-mini btn-mini-rose', onClick: () => openConfirmDeleteMemberModal(m.id) }, 'Xóa thành viên')
            : null
        )
      : null;

    return el('div', { className: `member-pill-row p-3 rounded-2xl border ${isMe ? 'border-sky-200/80 bg-white/95' : 'border-sky-100 bg-white/90'} shadow-sm space-y-2`, dataset: { memberId: m.id } },
      el('div', { className: 'flex items-start justify-between gap-2' },
        el('div', { className: 'flex items-center gap-2.5 min-w-0' },
          el('div', { className: `w-9 h-9 shrink-0 rounded-xl ${avBg} text-white font-bold flex items-center justify-center text-[12px] shadow-sm` }, getSportPassInitials(m.hoTen)),
          el('div', { className: 'min-w-0' },
            el('span', { className: 'text-[13px] font-bold text-slate-900 block truncate' }, `${m.hoTen}${isMe ? ' (Bạn)' : ''}`),
            el('div', { className: 'text-[11px] text-slate-600 truncate' },
              el('span', { className: 'font-semibold text-sky-700' }, deptText),
              ` • ${m.chucVu || 'Thành viên'}`
            ),
            el('div', { className: 'font-mono text-[10.5px] text-slate-500 truncate' }, `${idLine} · ${m.lop || 'UHD'}`)
          )
        ),
        isAdmin
          ? el('button', {
              type: 'button',
              className: 'spring-tap h-7 px-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200/80 text-sky-700 text-[10.5px] font-semibold shrink-0 inline-flex items-center gap-1',
              'aria-expanded': String(isExpanded),
              onClick: () => {
                expandedAdminMemberId = isExpanded ? null : m.id;
                renderMembersModalList();
              }
            },
            el('span', {}, isExpanded ? 'Thu gọn' : 'Quản lý'),
            svgEl('svg', { className: 'member-manage-chevron', width: '11', height: '11', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
              svgEl('path', { d: 'm6 9 6 6 6-6' })
            ))
          : el('span', { className: 'px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10px] font-semibold shrink-0' }, m.status || 'Sẵn sàng')
      ),
      el('div', { className: 'grid grid-cols-2 gap-2 pt-2 border-t border-slate-100' },
        el('div', { className: 'flex items-center justify-between bg-sky-50/70 border border-sky-200/60 rounded-xl px-2 py-1' },
          el('span', { className: 'text-[10.5px] font-semibold text-slate-600' }, 'Trực:'),
          isAdmin
            ? el('div', { className: 'flex items-center gap-1' },
                el('button', { type: 'button', className: 'spring-tap w-6 h-6 rounded-md bg-white border border-sky-200 text-sky-700 font-bold text-xs flex items-center justify-center', onClick: () => adjustMemberShiftCount(m.id, -1, 'shift'), 'aria-label': `Giảm ca trực ${m.hoTen}` }, '−'),
                el('span', { className: 'text-[12px] font-bold font-mono text-slate-900 w-5 text-center' }, String(mStats.shiftsCount).padStart(2, '0')),
                el('button', { type: 'button', className: 'spring-tap w-6 h-6 rounded-md bg-gradient-to-br from-blue-600 via-sky-500 to-cyan-400 text-white font-bold text-xs flex items-center justify-center', onClick: () => adjustMemberShiftCount(m.id, 1, 'shift'), 'aria-label': `Tăng ca trực ${m.hoTen}` }, '+')
              )
            : el('span', { className: 'text-[11.5px] font-bold font-mono text-slate-900' }, `${mStats.shiftsCount} ca trực`)
        ),
        el('div', { className: 'flex items-center justify-between bg-teal-50/70 border border-teal-200/60 rounded-xl px-2 py-1' },
          el('span', { className: 'text-[10.5px] font-semibold text-slate-600' }, 'SH:'),
          isAdmin
            ? el('div', { className: 'flex items-center gap-1' },
                el('button', { type: 'button', className: 'spring-tap w-6 h-6 rounded-md bg-white border border-teal-200 text-teal-700 font-bold text-xs flex items-center justify-center', onClick: () => adjustMemberShiftCount(m.id, -1, 'activity'), 'aria-label': `Giảm ca sinh hoạt ${m.hoTen}` }, '−'),
                el('span', { className: 'text-[12px] font-bold font-mono text-slate-900 w-5 text-center' }, String(mStats.activitiesCount).padStart(2, '0')),
                el('button', { type: 'button', className: 'spring-tap w-6 h-6 rounded-md bg-teal-600 text-white font-bold text-xs flex items-center justify-center', onClick: () => adjustMemberShiftCount(m.id, 1, 'activity'), 'aria-label': `Tăng ca sinh hoạt ${m.hoTen}` }, '+')
              )
            : el('span', { className: 'text-[11.5px] font-bold font-mono text-slate-900' }, `${mStats.activitiesCount} ca sinh hoạt`)
        )
      ),
      adminDrawer
    );
  });

  mount(container, cards);
}

function normalizeInputDob(rawDob) {
  const trimmed = String(rawDob || '').trim();
  const m = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!m) return '';
  return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
}

function checkStudentCodeAndPhoneConflict(studentCode, normPhone, excludeId = '') {
  if (studentCode) {
    if (/[:·]/.test(studentCode)) return 'Mã số sinh viên không được chứa ký tự ":" hoặc "·".';
    const upper = studentCode.toUpperCase();
    const hit = (membersDirectory || []).find(m =>
      m && m.id !== excludeId && (String(m.id || '').toUpperCase() === upper || getDisplayStudentCode(m).toUpperCase() === upper)
    );
    if (hit) return `MSSV ${studentCode} đã được dùng bởi ${hit.hoTen}.`;
  }
  if (normPhone) {
    if (normPhone.length < 9) return 'Số điện thoại cần tối thiểu 9 chữ số hợp lệ.';
    const hitPhone = (membersDirectory || []).find(m => m && m.id !== excludeId && normalizePhoneVN(m.sdt) === normPhone);
    if (hitPhone) return `Số điện thoại này đã được dùng bởi ${hitPhone.hoTen}.`;
  }
  return '';
}

function updateRegisterPreviewId() {
  const name = document.getElementById('reg-fullname')?.value || '';
  const dob = document.getElementById('reg-dob')?.value || '';
  safeSetText('reg-preview-id', generateClientMemberId(name, dob));
}

function openRegisterModal() {
  safeSetValue('reg-fullname', '');
  safeSetValue('reg-dob', '');
  safeSetValue('reg-studentId', '');
  safeSetValue('reg-phone', '');
  safeSetValue('reg-faculty', '');
  safeSetValue('reg-password', '');
  safeSetValue('reg-confirm-password', '');
  populateSelectOptions('reg-department', ALL_DEPARTMENTS, 'Ban Bóng Chuyền');
  safeSetText('reg-preview-id', 'SP0101');
  openSheetDialog('register-modal');
}

function closeRegisterModal() {
  return closeSheetDialog('register-modal');
}

async function submitSelfRegisterAction(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  return withSubmitLock('btnSubmitRegister', async () => {
    const hoTen = (document.getElementById('reg-fullname')?.value || '').trim();
    const dob = normalizeInputDob(document.getElementById('reg-dob')?.value || '');
    const studentCode = (document.getElementById('reg-studentId')?.value || '').trim();
    const rawPhone = (document.getElementById('reg-phone')?.value || '').trim();
    const normPhone = normalizePhoneVN(rawPhone);
    const lop = (document.getElementById('reg-faculty')?.value || '').trim();
    const boMon = (document.getElementById('reg-department')?.value || '').trim() || 'Ban Bóng Chuyền';
    const pass = (document.getElementById('reg-password')?.value || '').trim();
    const confirmPass = (document.getElementById('reg-confirm-password')?.value || '').trim();

    if (hoTen.length < 2) { showToast('Vui lòng nhập đầy đủ họ và tên.'); document.getElementById('reg-fullname')?.focus(); return; }
    if (!isValidCalendarDob(dob)) { showToast('Ngày sinh cần đúng định dạng DD/MM/YYYY.'); document.getElementById('reg-dob')?.focus(); return; }
    if (!rawPhone || normPhone.length < 9) { showToast('Vui lòng nhập số điện thoại hợp lệ (>= 9 số).'); document.getElementById('reg-phone')?.focus(); return; }
    if (!lop) { showToast('Vui lòng nhập Khoa / Lớp.'); document.getElementById('reg-faculty')?.focus(); return; }
    if (pass.length < 6) { showToast('Mật khẩu cần tối thiểu 6 ký tự.'); document.getElementById('reg-password')?.focus(); return; }
    if (pass !== confirmPass) { showToast('Xác nhận mật khẩu chưa khớp.'); document.getElementById('reg-confirm-password')?.focus(); return; }

    const dupErr = checkStudentCodeAndPhoneConflict(studentCode, normPhone);
    if (dupErr) { showToast(dupErr); return; }

    const memberId = generateClientMemberId(hoTen, dob);
    const passHash = await sha256Hex(pass);
    const newMember = normalizeMember({
      id: memberId,
      hoTen,
      ngaySinh: dob,
      studentCode,
      mssv: studentCode,
      lop,
      boMon,
      chucVu: 'Thành viên',
      sdt: normPhone,
      ice: normPhone,
      yTe: 'Bình thường',
      soCaHoanThanh: 0,
      soCaSinhHoat: 0,
      isAdmin: false,
      isShiftLeader: false,
      hasCustomPassword: passHash !== DEFAULT_PASS_HASH
    });

    setStoredPasswordHash(memberId, passHash);
    if (typeof setServerVerifiedPassHash === 'function') setServerVerifiedPassHash(memberId, passHash);
    upsertCustomMember(newMember);
    rebuildMembersDirectory();
    dispatchBackendMutation('REGISTER_MEMBER', {
      id: memberId,
      hoTen,
      ngaySinh: dob,
      studentCode,
      lop,
      boMon,
      chucVu: 'Thành viên',
      sdt: normPhone,
      ice: normPhone,
      passwordHash: passHash
    });

    await closeRegisterModal();
    await completeUserLogin(newMember, true, passHash, { silent: true, animate: false });
    openSuccessCelebration({
      kicker: '• THẺ MỚI ĐÃ KÍCH HOẠT',
      title: 'Đăng ký thành công!',
      descNodes: [
        'Chào mừng ', el('strong', {}, hoTen), '. Mã ID CLB của bạn là ',
        el('strong', {}, memberId), '. Bạn có thể đăng nhập bằng Mã ID, MSSV hoặc SĐT.'
      ]
    });
  });
}

function updateAddMemberAutoId() {
  if (isAddMemberIdManual) return;
  const name = document.getElementById('add-fullname')?.value || '';
  const dob = document.getElementById('add-dob')?.value || '';
  safeSetValue('add-memberId', generateClientMemberId(name, dob));
}

function openAddMemberModal() {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Quản trị viên mới có quyền thêm thành viên.');
    return;
  }
  isAddMemberIdManual = false;
  safeSetValue('add-fullname', '');
  safeSetValue('add-dob', '');
  safeSetValue('add-memberId', '');
  safeSetValue('add-studentId', '');
  safeSetValue('add-phone', '');
  safeSetValue('add-faculty', '');
  safeSetValue('add-password', '123456');
  populateSelectOptions('add-department', ALL_DEPARTMENTS, 'Ban Nhân Sự');
  populateSelectOptions('add-role', STANDARD_ROLES, 'Thành viên');
  const addDlg = document.getElementById('add-member-modal');
  if (addDlg) addDlg.classList.toggle('sp-nested-dialog', Boolean(document.getElementById('members-modal')?.open));
  openSheetDialog('add-member-modal');
}

function closeAddMemberModal() {
  return closeSheetDialog('add-member-modal');
}

async function submitAddMemberAction(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  if (!currentUser || !currentUser.isAdmin) return;
  return withSubmitLock('btnSubmitAddMember', async () => {
    const hoTen = (document.getElementById('add-fullname')?.value || '').trim();
    const dob = normalizeInputDob(document.getElementById('add-dob')?.value || '');
    const manualId = (document.getElementById('add-memberId')?.value || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const studentCode = (document.getElementById('add-studentId')?.value || '').trim();
    const rawPhone = (document.getElementById('add-phone')?.value || '').trim();
    const normPhone = normalizePhoneVN(rawPhone);
    const lop = (document.getElementById('add-faculty')?.value || '').trim() || 'K16-GDTC';
    const boMon = (document.getElementById('add-department')?.value || '').trim() || 'Ban Nhân Sự';
    const chucVu = (document.getElementById('add-role')?.value || '').trim() || 'Thành viên';
    const initPass = (document.getElementById('add-password')?.value || '').trim() || '123456';

    if (hoTen.length < 2) { showToast('Vui lòng nhập họ và tên thành viên.'); document.getElementById('add-fullname')?.focus(); return; }
    if (!isValidCalendarDob(dob)) { showToast('Ngày sinh cần đúng định dạng DD/MM/YYYY.'); document.getElementById('add-dob')?.focus(); return; }
    if (initPass.length < 6) { showToast('Mật khẩu khởi tạo cần tối thiểu 6 ký tự.'); return; }

    const dupErr = checkStudentCodeAndPhoneConflict(studentCode, rawPhone ? normPhone : '');
    if (dupErr) { showToast(dupErr); return; }

    const memberId = manualId || generateClientMemberId(hoTen, dob);
    const idTaken = (membersDirectory || []).some(m => String(m?.id || '').toUpperCase() === memberId) ||
      getDeletedMemberIds().includes(memberId);
    if (idTaken) {
      showToast(`Mã ID ${memberId} đã tồn tại hoặc nằm trong danh sách đã xóa.`);
      document.getElementById('add-memberId')?.focus();
      return;
    }

    const passHash = await sha256Hex(initPass);
    const newMember = normalizeMember({
      id: memberId,
      hoTen,
      ngaySinh: dob,
      studentCode,
      mssv: studentCode,
      lop,
      boMon,
      chucVu,
      sdt: normPhone || rawPhone,
      ice: normPhone || rawPhone,
      yTe: 'Bình thường',
      soCaHoanThanh: 0,
      soCaSinhHoat: 0,
      isAdmin: false,
      isShiftLeader: false,
      hasCustomPassword: passHash !== DEFAULT_PASS_HASH
    });

    setStoredPasswordHash(memberId, passHash);
    if (typeof setServerVerifiedPassHash === 'function') setServerVerifiedPassHash(memberId, passHash);
    upsertCustomMember(newMember);
    rebuildMembersDirectory();
    saveLocalState();

    dispatchBackendMutation('ADD_MEMBER', {
      id: memberId,
      hoTen,
      ngaySinh: dob,
      studentCode,
      lop,
      boMon,
      chucVu,
      sdt: newMember.sdt,
      ice: newMember.ice,
      passwordHash: passHash,
      adminActorId: currentUser.id
    });

    await closeAddMemberModal();
    if (document.getElementById('members-modal')?.open) renderMembersModalList();
    showToast(`Đã thêm ${hoTen} (${memberId}) vào ${boMon}.`);
  });
}

function openConfirmDeleteMemberModal(memberId) {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Quản trị viên mới có quyền xóa thành viên.');
    return;
  }
  const cleanId = String(memberId || '').trim();
  if (!cleanId || cleanId === 'DMC0806' || cleanId === currentUser.id) {
    showToast('Không thể xóa Quản trị gốc DMC0806 hoặc tài khoản đang đăng nhập.');
    return;
  }
  const target = (membersDirectory || []).find(m => m && m.id === cleanId);
  if (!target) return;

  pendingDeleteMemberId = cleanId;
  const descEl = document.getElementById('confirm-delete-desc');
  if (descEl) {
    const code = getDisplayStudentCode(target);
    mount(descEl, [
      'Xác nhận xóa ', el('strong', {}, target.hoTen),
      ` (ID: ${target.id}${code ? ' · MSSV: ' + code : ''}) khỏi `,
      el('strong', {}, (target.cacBan || [target.boMon]).join(', ')),
      '? Dữ liệu sẽ được lưu dự phòng vào ArchivedMembers.'
    ]);
  }
  const delDlg = document.getElementById('confirm-delete-modal');
  if (delDlg) delDlg.classList.toggle('sp-nested-dialog', Boolean(document.getElementById('members-modal')?.open));
  openSheetDialog('confirm-delete-modal');
}

function closeConfirmDeleteMemberModal() {
  pendingDeleteMemberId = null;
  return closeSheetDialog('confirm-delete-modal');
}

async function confirmDeleteMemberAction() {
  if (!currentUser || !currentUser.isAdmin || !pendingDeleteMemberId) return;
  return withSubmitLock('btnConfirmDeleteMember', async () => {
    const targetId = pendingDeleteMemberId;
    if (targetId === 'DMC0806' || targetId === currentUser.id) return;

    saveDeletedMemberId(targetId);
    removeCustomMember(targetId);
    const customRoles = getCustomAdminRoles();
    if (customRoles[targetId]) {
      delete customRoles[targetId];
      saveCustomAdminRoles(customRoles);
    }
    const overrides = getMemberOverrides();
    if (overrides[targetId]) {
      delete overrides[targetId];
      writeCachedJson(OVERRIDES_KEY, overrides);
    }
    safeStorageRemove('CLB_USER_PASS_HASH_' + targetId);
    safeStorageRemove('CLB_USER_PASS_' + targetId);

    for (const t of (currentTasks || [])) {
      if (!t) continue;
      t.joinedMembers = (t.joinedMembers || []).filter(x => x !== targetId);
      t.assignedMembers = (t.assignedMembers || []).filter(x => x !== targetId);
      t.waitlist = (t.waitlist || []).filter(x => x !== targetId);
    }

    if (expandedAdminMemberId === targetId) expandedAdminMemberId = null;
    rebuildMembersDirectory();
    saveLocalState();

    dispatchBackendMutation('DELETE_MEMBER', {
      memberId: targetId,
      adminActorId: currentUser.id
    });

    await closeConfirmDeleteMemberModal();
    if (document.getElementById('members-modal')?.open) renderMembersModalList();
    updatePendingBadges();
    showToast(`Đã xóa thành viên ${targetId} và đồng bộ Google Sheet.`);
  });
}
