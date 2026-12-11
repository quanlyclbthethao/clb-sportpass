// SportPass V11.0 — Hero Pass View, Profile Grid, Edit Profile, Settings & Change Password

function populateSelectOptions(selectId, optionsList, selectedValue) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const list = Array.isArray(optionsList) ? optionsList.slice() : [];
  if (selectedValue && !list.includes(selectedValue)) {
    list.unshift(selectedValue);
  }
  mount(sel, list.map(opt => el('option', { value: opt, selected: opt === selectedValue }, opt)));
  if (selectedValue) sel.value = selectedValue;
}

async function compressImage(fileOrDataUrl, maxWidth = 320, maxHeight = 320, quality = 0.8) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width;
      let h = img.height;
      const ratio = Math.min(maxWidth / w, maxHeight / h, 1);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      try { resolve(canvas.toDataURL('image/jpeg', quality)); } catch (e) { resolve(''); }
    };
    img.onerror = () => resolve('');
    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = (ev) => { img.src = ev.target.result; };
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}

let adminPreviewRoleMode = 'admin';
let adminPreviewUserId = '';

function setAdminRolePreview(mode) {
  if (!currentUser || !currentUser.isAdmin) return;
  adminPreviewRoleMode = mode === 'member' ? 'member' : 'admin';
  adminPreviewUserId = currentUser.id || '';
  const isMemberView = adminPreviewRoleMode === 'member';
  const adminActions = document.getElementById('quick-actions-admin');
  const memberActions = document.getElementById('quick-actions-member');
  if (adminActions) adminActions.classList.toggle('hidden', isMemberView);
  if (memberActions) memberActions.classList.toggle('hidden', !isMemberView);

  const pill = document.getElementById('pill-indicator');
  const btnMem = document.getElementById('toggle-role-member');
  const btnAdm = document.getElementById('toggle-role-admin');
  if (pill) {
    pill.style.left = isMemberView ? '4px' : '88px';
    pill.style.width = isMemberView ? '84px' : '70px';
  }
  if (btnMem) {
    btnMem.classList.toggle('text-white', isMemberView);
    btnMem.classList.toggle('text-slate-600', !isMemberView);
    btnMem.style.backgroundColor = isMemberView ? '#0369a1' : 'transparent';
    btnMem.style.backgroundImage = isMemberView ? 'linear-gradient(to right, #2563eb, #0ea5e9)' : 'none';
  }
  if (btnAdm) {
    btnAdm.classList.toggle('text-white', !isMemberView);
    btnAdm.classList.toggle('text-slate-600', isMemberView);
    btnAdm.style.backgroundColor = !isMemberView ? '#0369a1' : 'transparent';
    btnAdm.style.backgroundImage = !isMemberView ? 'linear-gradient(to right, #2563eb, #0ea5e9)' : 'none';
  }
  const roleBadge = document.getElementById('role-badge');
  if (roleBadge) {
    roleBadge.textContent = isMemberView ? 'MEMBER' : 'ADMIN';
  }
}

function applyAccountRoleUI() {
  const isAdmin = Boolean(currentUser && currentUser.isAdmin);
  const toggleWrap = document.getElementById('role-view-toggle');
  if (toggleWrap) toggleWrap.classList.toggle('hidden', !isAdmin);

  if (!isAdmin) {
    adminPreviewRoleMode = 'member';
    adminPreviewUserId = currentUser ? (currentUser.id || '') : '';
    const adminActions = document.getElementById('quick-actions-admin');
    const memberActions = document.getElementById('quick-actions-member');
    if (adminActions) adminActions.classList.add('hidden');
    if (memberActions) memberActions.classList.remove('hidden');
  } else {
    if (adminPreviewUserId !== (currentUser.id || '')) {
      adminPreviewRoleMode = 'admin';
    }
    setAdminRolePreview(adminPreviewRoleMode === 'member' ? 'member' : 'admin');
  }

  const roleBadge = document.getElementById('role-badge');
  if (roleBadge && currentUser) {
    roleBadge.textContent = isAdmin ? (adminPreviewRoleMode === 'member' ? 'MEMBER' : 'ADMIN') : 'THÀNH VIÊN';
    roleBadge.classList.toggle('hidden', !isAdmin);
  }

  const addMemberBtn = document.getElementById('admin-add-member-btn');
  if (addMemberBtn) addMemberBtn.classList.toggle('hidden', !isAdmin);
}

function extractPhoneDigits(text) {
  const match = String(text || '').match(/\+?\d[\d\s.-]{6,}\d/);
  return match ? match[0].replace(/[^0-9+]/g, '') : '';
}

function renderProfileData() {
  if (!currentUser) return;
  applyMemberOverrides(membersDirectory);

  const isAdmin = Boolean(currentUser.isAdmin);
  const stats = computeMemberStats(currentUser);
  const avatarSrc = resolveAvatarUrl(currentUser);
  const studentCode = getDisplayStudentCode(currentUser);
  const studentDisplay = studentCode || 'Chưa cập nhật';
  const dobText = formatMemberDob(currentUser);
  const phoneText = currentUser.sdt && String(currentUser.sdt).trim() ? String(currentUser.sdt).trim() : 'Chưa cập nhật';
  const iceText = currentUser.ice && String(currentUser.ice).trim()
    ? String(currentUser.ice).trim()
    : (currentUser.sdt && String(currentUser.sdt).trim() ? String(currentUser.sdt).trim() : 'Chưa cập nhật');

  const hdrImg = document.getElementById('settings-trigger-avatar');
  if (hdrImg) {
    hdrImg.src = avatarSrc;
    hdrImg.alt = currentUser.hoTen || 'Cài đặt tài khoản';
  }

  const heroImg = document.getElementById('hero-avatar-img');
  if (heroImg) {
    heroImg.src = avatarSrc;
    heroImg.alt = currentUser.hoTen || 'Thành viên CLB';
  }

  const kickerEl = document.getElementById('card-kicker');
  if (kickerEl) {
    kickerEl.textContent = isAdmin ? 'THÀNH VIÊN BAN ĐIỀU HÀNH' : String(currentUser.boMon || 'CLB THỂ THAO UHD').toUpperCase();
  }

  safeSetText('card-heading', String(currentUser.hoTen || 'THÀNH VIÊN CLB').toUpperCase());
  safeSetText('card-subtitle', currentUser.chucVu || 'Thành viên CLB Thể Thao');
  safeSetText('card-member-id', currentUser.id || 'SP0000');

  const cardMssvEl = document.getElementById('card-mssv');
  if (cardMssvEl) {
    cardMssvEl.textContent = studentDisplay;
    cardMssvEl.classList.toggle('is-placeholder', !studentCode);
  }

  safeSetText('stat-shifts', String(stats.shiftsCount));
  safeSetText('stat-activities', String(stats.activitiesCount));

  safeSetText('display-fullname', currentUser.hoTen || '');
  safeSetText('display-memberId', currentUser.id || '');
  const mssvEl = document.getElementById('display-studentId');
  if (mssvEl) {
    mssvEl.textContent = studentDisplay;
    mssvEl.dataset.needsEdit = studentCode ? '0' : '1';
  }
  safeSetText('display-faculty', currentUser.lop || 'K13.GDTC');
  safeSetText('display-dob', dobText);
  safeSetText('display-dutyArea', currentUser.boMon || 'Ban Nhân Sự');
  safeSetText('display-role', currentUser.chucVu || 'Thành viên');

  const phoneEl = document.getElementById('display-phone');
  if (phoneEl) {
    phoneEl.textContent = phoneText;
    const digits = extractPhoneDigits(phoneText);
    phoneEl.setAttribute('href', digits ? `tel:${digits}` : '#edit-profile-modal');
    phoneEl.dataset.needsEdit = digits ? '0' : '1';
  }

  const iceEl = document.getElementById('display-ice');
  if (iceEl) {
    iceEl.textContent = iceText;
    const iceDigits = extractPhoneDigits(iceText);
    iceEl.dataset.needsEdit = iceDigits ? '0' : '1';
  }
  const fitnessEl = document.getElementById('display-fitness');
  if (fitnessEl) {
    const rawFit = String(currentUser.yTe || '').trim();
    fitnessEl.textContent = (!rawFit || rawFit === 'Bình thường') ? '✓ Đạt chuẩn' : rawFit;
  }
  safeSetText('stat-punctuality', '100%');

  const settingsAvatar = document.getElementById('settings-avatar');
  if (settingsAvatar) {
    settingsAvatar.src = avatarSrc;
    settingsAvatar.alt = currentUser.hoTen || 'Avatar';
  }
  safeSetText('settings-role-kicker', isAdmin ? 'ĐIỀU PHỐI VIÊN' : String(currentUser.boMon || 'HỘI VIÊN CLB').toUpperCase());
  safeSetText('settings-name', currentUser.hoTen || 'Thành viên CLB');
  const submetaEl = document.getElementById('settings-submeta');
  if (submetaEl) {
    const chips = [
      el('span', { className: 'settings-meta-chip font-mono' }, currentUser.id || 'SP0000'),
      studentCode ? el('span', { className: 'settings-meta-chip font-mono' }, `MSSV ${studentCode}`) : null,
      el('span', { className: 'settings-meta-chip' }, currentUser.lop || 'UHD')
    ].filter(Boolean);
    mount(submetaEl, chips);
  }
  safeSetText('settings-grade-badge', `${stats.shiftsCount} ca · ${stats.activitiesCount} SH`);
  safeSetText('password-status-desc', hasCustomMemberPassword(currentUser) ? 'Đã thiết lập mật khẩu riêng' : 'Đang dùng mật khẩu mặc định (123456)');

  applyStatusBadgeStyle();
  applyAccountRoleUI();
  updateProfileCompletenessCard();
  if (document.getElementById('qr-modal')?.open) {
    updateQrPassDisplay();
  }
}

function updateProfileCompletenessCard() {
  const card = document.getElementById('profile-completeness-card');
  if (card) card.classList.add('hidden');
}

function applyStatusBadgeStyle() {
  if (!currentUser) return;
  const st = currentUser.status || 'Sẵn sàng';
  const pill = document.getElementById('hero-status-pill');
  const txt = document.getElementById('hero-status-text');
  if (txt) txt.textContent = st;
  const low = st.toLowerCase();
  const tone = low.includes('bận') ? 'busy' : (low.includes('nghỉ') ? 'off' : 'ready');
  if (pill) pill.dataset.tone = tone;

  const fullText = tone === 'busy' ? 'Đang trực ca' : (tone === 'off' ? 'Nghỉ ngơi' : 'Sẵn sàng nhận ca');
  const rowDot = document.getElementById('display-status-dot') || document.getElementById('field-status-dot');
  const rowTxt = document.getElementById('display-status-text') || document.getElementById('field-status-txt');
  if (rowDot) {
    rowDot.className = tone === 'busy'
      ? 'w-2 h-2 rounded-full bg-amber-500'
      : (tone === 'off' ? 'w-2 h-2 rounded-full bg-slate-400' : 'w-2 h-2 rounded-full bg-emerald-500');
  }
  if (rowTxt) rowTxt.textContent = fullText;
}

function selectCardStatus(next, closeDropdown = true) {
  if (!currentUser || !next) return;
  const pill = document.getElementById('hero-status-pill');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const beforeRect = pill && !reduce ? pill.getBoundingClientRect() : null;

  currentUser.status = next;
  saveMemberOverride(currentUser.id, { status: next });
  persistUserSession(currentUser);
  applyStatusBadgeStyle();

  if (pill && beforeRect && beforeRect.width > 0) {
    const afterRect = pill.getBoundingClientRect();
    const sx = beforeRect.width / Math.max(afterRect.width, 1);
    if (Math.abs(1 - sx) > 0.01) {
      pill.style.transition = 'none';
      pill.style.transformOrigin = 'right center';
      pill.style.transform = `scaleX(${sx.toFixed(4)})`;
      void pill.offsetWidth;
      pill.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      pill.style.transform = '';
      setTimeout(() => { pill.style.transition = ''; pill.style.transformOrigin = ''; }, 240);
    }
  }

  if (closeDropdown) {
    const dd = document.getElementById('status-dropdown');
    if (dd) dd.classList.add('hidden');
    if (pill) pill.setAttribute('aria-expanded', 'false');
  }
  if (document.getElementById('members-modal')?.open) renderMembersModalList();
  showToast(`Trạng thái: ${next}`);
}

function cycleStatus(ev) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  if (!currentUser) return;
  const states = ['Sẵn sàng', 'Đang bận', 'Tạm nghỉ'];
  const cur = currentUser.status || 'Sẵn sàng';
  const next = states[(states.indexOf(cur) + 1) % states.length];
  selectCardStatus(next, false);
  const dd = document.getElementById('status-dropdown');
  const pill = document.getElementById('hero-status-pill');
  if (dd) dd.classList.remove('hidden');
  if (pill) pill.setAttribute('aria-expanded', 'true');
}

function openIceDirectoryModal() {
  if (!currentUser) return;
  const listEl = document.getElementById('ice-directory-list');
  if (listEl) {
    const admins = (membersDirectory || []).filter(m => m && m.isAdmin && extractPhoneDigits(m.sdt));
    const cards = [];
    const personalIce = String(currentUser.ice || '').trim();
    const iceDigits = extractPhoneDigits(personalIce || currentUser.sdt);
    admins.slice(0, 3).forEach((adm) => {
      const tel = extractPhoneDigits(adm.sdt);
      cards.push(el('div', { className: 'p-4 rounded-2xl bg-gradient-to-r from-sky-500/10 via-sky-50/70 to-white border border-sky-200/70 flex items-center justify-between shadow-sm' }, [
        el('div', { className: 'flex items-center gap-3 min-w-0' }, [
          el('div', { className: 'w-10 h-10 shrink-0 rounded-xl bg-gradient-to-br from-blue-600 via-sky-500 to-cyan-400 text-white flex items-center justify-center shadow-md', 'aria-hidden': 'true' },
            svgEl('svg', { className: 'w-5 h-5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', viewBox: '0 0 24 24' },
              svgEl('path', { d: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z' })
            )
          ),
          el('div', { className: 'min-w-0' }, [
            el('h4', { className: 'text-[13.5px] font-bold text-slate-900 truncate' }, `${adm.hoTen} (${adm.chucVu || 'BCN'})`),
            el('p', { className: 'text-[11px] text-slate-500 font-mono' }, adm.sdt)
          ])
        ]),
        el('a', { href: `tel:${tel}`, className: 'spring-tap shrink-0 text-[12px] font-bold text-white bg-gradient-to-r from-blue-600 via-sky-600 to-cyan-500 px-3.5 py-2 rounded-xl shadow-sm flex items-center gap-1.5' }, 'Gọi BCN')
      ]));
    });
    cards.push(el('div', { className: 'p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-50/60 to-white border border-amber-200/70 flex items-center justify-between shadow-sm' }, [
      el('div', { className: 'flex items-center gap-3 min-w-0' }, [
        el('div', { className: 'w-10 h-10 shrink-0 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-md', 'aria-hidden': 'true' },
          svgEl('svg', { className: 'w-5 h-5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', viewBox: '0 0 24 24' },
            svgEl('path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }),
            svgEl('circle', { cx: '12', cy: '7', r: '4' })
          )
        ),
        el('div', { className: 'min-w-0' }, [
          el('h4', { className: 'text-[13.5px] font-bold text-slate-900 truncate' }, 'Liên hệ gia đình (ICE)'),
          el('p', { className: 'text-[11px] text-slate-500 font-mono truncate' }, personalIce || currentUser.sdt || 'Chưa cập nhật')
        ])
      ]),
      iceDigits
        ? el('a', { href: `tel:${iceDigits}`, className: 'spring-tap shrink-0 text-[12px] font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300 border border-amber-300/80 px-3.5 py-2 rounded-xl shadow-sm flex items-center gap-1.5' }, 'Gọi ngay')
        : el('span', { className: 'text-[11px] text-slate-400 shrink-0' }, 'Trống')
    ]));
    mount(listEl, cards);
  }
  openSheetDialog('ice-directory-modal');
}

function closeIceDirectoryModal() {
  return closeSheetDialog('ice-directory-modal');
}

async function handleAvatarFileSelect(event) {
  const inputEl = event && event.target ? event.target : null;
  const file = inputEl && inputEl.files ? inputEl.files[0] : null;
  if (!file || !currentUser) {
    if (inputEl) inputEl.value = '';
    return;
  }
  const compressed = await compressImage(file, 320, 320, 0.8);
  if (inputEl) inputEl.value = '';
  if (!compressed) {
    showToast('Không thể đọc ảnh đại diện đã chọn.');
    return;
  }
  currentUser.avatar = compressed;
  for (const m of (membersDirectory || [])) {
    if (m.id === currentUser.id) m.avatar = compressed;
  }
  saveMemberOverride(currentUser.id, { avatar: compressed });
  persistUserSession(currentUser);
  saveLocalState();
  renderProfileData();
  const editPrev = document.getElementById('edit-avatar-preview');
  if (editPrev) editPrev.src = compressed;
  showToast('Đã cập nhật ảnh đại diện thành viên!');
}

function openEditProfileModal(focusFieldId = null) {
  if (!currentUser) return;
  const previewImg = document.getElementById('edit-avatar-preview');
  if (previewImg) {
    previewImg.src = resolveAvatarUrl(currentUser);
    previewImg.alt = currentUser.hoTen || 'Ảnh đại diện hồ sơ';
  }
  safeSetValue('input-fullname', currentUser.hoTen || '');
  safeSetValue('input-memberId', currentUser.id || '');
  safeSetValue('input-studentId', getDisplayStudentCode(currentUser));
  safeSetValue('input-faculty', currentUser.lop || '');
  safeSetValue('input-dob', formatMemberDob(currentUser));
  populateSelectOptions('input-dutyArea', ALL_DEPARTMENTS, currentUser.boMon || 'Ban Nhân Sự');
  populateSelectOptions('input-role', STANDARD_ROLES, normalizeRoleValue(currentUser.chucVu));
  const roleSelect = document.getElementById('input-role');
  if (roleSelect) {
    roleSelect.disabled = !currentUser.isAdmin;
    roleSelect.title = currentUser.isAdmin ? '' : 'Chỉ Quản trị viên mới có quyền đổi chức vụ';
  }
  safeSetValue('input-phone', currentUser.sdt || '');
  safeSetValue('input-ice', currentUser.ice || currentUser.sdt || '');
  openSheetDialog('edit-profile-modal');
  if (focusFieldId && typeof focusFieldId === 'string') {
    setTimeout(() => document.getElementById(focusFieldId)?.focus(), 100);
  }
}

function closeEditProfileModal() {
  return closeSheetDialog('edit-profile-modal');
}

async function saveEditProfileAction() {
  if (!currentUser) return;
  return withSubmitLock('edit-modal-save', async () => {
    const newName = (document.getElementById('input-fullname')?.value || '').trim();
    const rawStudentCode = (document.getElementById('input-studentId')?.value || '').trim();
    const newStudentCode = rawStudentCode ? rawStudentCode.replace(/\s+/g, '').toUpperCase() : '';
    const newFaculty = (document.getElementById('input-faculty')?.value || '').trim();
    let newDob = normalizeDobInputPure(document.getElementById('input-dob')?.value || '');
    const newArea = (document.getElementById('input-dutyArea')?.value || '').trim();
    const requestedRole = (document.getElementById('input-role')?.value || '').trim();
    const newRole = currentUser.isAdmin ? requestedRole : normalizeRoleValue(currentUser.chucVu);
    const newPhone = (document.getElementById('input-phone')?.value || '').trim();
    const rawIce = (document.getElementById('input-ice')?.value || '').trim();
    const newIce = (/^(?:\+?84[\d\s.\-]{8,}|0[\d\s.\-]{8,}|\d{9})$/.test(rawIce)) ? normalizePhoneVN(rawIce) : rawIce;

    if (!newName) {
      showToast('Vui lòng nhập họ và tên.');
      document.getElementById('input-fullname')?.focus();
      return;
    }

    if (newStudentCode) {
      if (/[:·]/.test(newStudentCode)) {
        showToast('Mã số sinh viên không được chứa ký tự ":" hoặc "·".');
        document.getElementById('input-studentId')?.focus();
        return;
      }
      const codeUpper = newStudentCode.toUpperCase();
      const conflict = (membersDirectory || []).find(m =>
        m && m.id !== currentUser.id && (
          String(m.id || '').toUpperCase() === codeUpper ||
          getDisplayStudentCode(m).toUpperCase() === codeUpper
        )
      );
      if (conflict) {
        showToast(`Mã số sinh viên ${newStudentCode} đã được dùng bởi ${conflict.hoTen}.`);
        document.getElementById('input-studentId')?.focus();
        return;
      }
    }

    const normPhone = normalizePhoneVN(newPhone);
    if (newPhone) {
      if (normPhone.length < 9) {
        showToast('Số điện thoại cần tối thiểu 9 chữ số hợp lệ.');
        document.getElementById('input-phone')?.focus();
        return;
      }
      const phoneConflict = (membersDirectory || []).find(m =>
        m && m.id !== currentUser.id && normalizePhoneVN(m.sdt) === normPhone
      );
      if (phoneConflict) {
        showToast(`Số điện thoại này đã được dùng bởi ${phoneConflict.hoTen}.`);
        document.getElementById('input-phone')?.focus();
        return;
      }
    }

    if (newDob) {
      if (!isValidCalendarDob(newDob)) {
        showToast('Ngày sinh cần đúng định dạng DD/MM/YYYY (ví dụ: 08/06/2003).');
        document.getElementById('input-dob')?.focus();
        return;
      }
    }

    currentUser.hoTen = newName;
    currentUser.studentCode = newStudentCode;
    currentUser.mssv = newStudentCode;
    if (newFaculty) currentUser.lop = newFaculty;
    if (newDob) currentUser.ngaySinh = newDob;
    if (newArea) {
      currentUser.boMon = newArea;
      if (!Array.isArray(currentUser.cacBan) || currentUser.cacBan.length <= 1) {
        currentUser.cacBan = [newArea];
      } else if (!currentUser.cacBan.includes(newArea)) {
        currentUser.cacBan.push(newArea);
      }
    }
    if (newRole) currentUser.chucVu = newRole;
    currentUser.sdt = normPhone || newPhone;
    currentUser.ice = newIce;

    const patch = {
      hoTen: currentUser.hoTen,
      studentCode: newStudentCode,
      mssv: newStudentCode,
      lop: currentUser.lop,
      ngaySinh: currentUser.ngaySinh,
      boMon: currentUser.boMon,
      cacBan: Array.isArray(currentUser.cacBan) ? currentUser.cacBan.slice() : [currentUser.boMon],
      chucVu: currentUser.chucVu,
      sdt: currentUser.sdt,
      ice: currentUser.ice
    };

    for (const m of (membersDirectory || [])) {
      if (m.id === currentUser.id) Object.assign(m, patch);
    }

    saveMemberOverride(currentUser.id, patch);
    persistUserSession(currentUser);
    saveLocalState();
    renderProfileData();
    if (document.getElementById('members-modal')?.open) renderMembersModalList();
    if (document.getElementById('approve-shift-modal')?.open || document.getElementById('task-mission-modal')?.open) {
      renderDispatchHub();
    }
    dispatchBackendMutation('UPDATE_PROFILE', {
      memberId: currentUser.id,
      hoTen: currentUser.hoTen || '',
      studentCode: newStudentCode,
      lop: currentUser.lop || '',
      boMon: currentUser.boMon || '',
      chucVu: currentUser.chucVu || '',
      sdt: currentUser.sdt || '',
      ice: currentUser.ice || '',
      yTe: currentUser.yTe || 'Bình thường',
      adminActorId: currentUser.isAdmin ? currentUser.id : ''
    });

    await closeEditProfileModal();
    openSuccessCelebration({
      kicker: '• SPORTPASS PRO CLOUD',
      title: 'Cập nhật hồ sơ thành công!',
      descNodes: [
        'Thông tin hồ sơ của ',
        el('strong', {}, currentUser.hoTen),
        ' đã được lưu và đồng bộ vào hệ thống SportPass.'
      ]
    });
  });
}

function openSettingsModal() {
  renderProfileData();
  syncThemeControlUI();
  openSheetDialog('settings-modal');
}

function closeSettingsModal() {
  return closeSheetDialog('settings-modal');
}

function openNotificationModal() {
  if (typeof renderPushPermissionBanner === 'function') renderPushPermissionBanner();
  renderNotificationsModalList();
  markNotificationsRead();
  openSheetDialog('notification-modal');
}

function closeNotificationModal() {
  return closeSheetDialog('notification-modal');
}

function openChangePasswordModal() {
  switchSheetDialog('settings-modal', 'password-modal', () => {
    safeSetValue('iptCurrentPassword', '');
    safeSetValue('iptNewPassword', '');
    safeSetValue('iptConfirmPassword', '');
    requestAnimationFrame(() => document.getElementById('iptCurrentPassword')?.focus());
  });
}

function closeChangePasswordModal() {
  return closeSheetDialog('password-modal');
}

let activeStatsHistoryFilter = 'all';

function renderStatsHistoryList(filter = activeStatsHistoryFilter) {
  activeStatsHistoryFilter = filter || 'all';
  document.querySelectorAll('#stats-history-filter .filter-chip').forEach((chip) => {
    const isAct = chip.dataset.statsFilter === activeStatsHistoryFilter;
    chip.classList.toggle('is-active', isAct);
    chip.setAttribute('aria-selected', String(isAct));
  });
  const listEl = document.getElementById('stats-history-list');
  if (!listEl || !currentUser) return;
  const uid = currentUser.id;
  const mine = (currentTasks || []).filter((t) => {
    if (!t) return false;
    const occ = getTaskOccupancy(t, uid);
    const inChecked = Array.isArray(t.checkedInMembers) && t.checkedInMembers.includes(uid);
    if (!occ.isMine && !inChecked) return false;
    if (activeStatsHistoryFilter === 'all') return true;
    return (t.category || 'shift') === activeStatsHistoryFilter;
  });
  if (mine.length === 0) {
    mount(listEl, el('div', { className: 'empty-box' }, 'Chưa có lịch sử ca tham gia trong mục này.'));
    return;
  }
  const nodes = mine.map((t) => {
    const isAct = (t.category || 'shift') === 'activity';
    const checkedIn = Array.isArray(t.checkedInMembers) && t.checkedInMembers.includes(uid);
    return el('div', { className: `p-3 rounded-2xl bg-white/70 backdrop-blur-md border ${isAct ? 'border-teal-100/90' : 'border-sky-100/90'} shadow-xs flex items-center justify-between gap-2` }, [
      el('div', { className: 'min-w-0' }, [
        el('div', { className: 'flex items-center gap-1.5 mb-0.5' }, [
          el('span', { className: isAct ? 'text-[10px] font-bold text-teal-700 bg-teal-100 px-2 py-0.5 rounded-full font-mono' : 'text-[10px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full font-mono' }, isAct ? 'Ca sinh hoạt' : 'Ca trực'),
          el('span', { className: 'text-[10.5px] font-mono text-slate-500' }, `${t.date || 'Linh hoạt'} • ${t.time || ''}`)
        ]),
        el('h4', { className: 'text-[13px] font-bold text-slate-900 truncate' }, t.title || 'Ca hoạt động'),
        el('p', { className: 'text-[11px] text-slate-500 truncate' }, `${t.location || 'Sân CLB'} • ${checkedIn ? 'Điểm danh QR' : 'Đã đăng ký'}`)
      ]),
      el('span', { className: checkedIn ? 'shrink-0 text-[10.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-lg' : 'shrink-0 text-[10.5px] font-bold text-sky-700 bg-sky-50 border border-sky-200/80 px-2 py-0.5 rounded-lg' }, checkedIn ? 'Đúng giờ' : 'Sắp tới')
    ]);
  });
  mount(listEl, nodes);
}

function openStatsHistoryModal(filter = 'all') {
  if (!currentUser) return;
  const stats = computeMemberStats(currentUser);
  safeSetText('stats-modal-shifts', String(stats.shiftsCount));
  safeSetText('stats-modal-activities', String(stats.activitiesCount));
  safeSetText('stats-modal-punctuality', '100%');
  renderStatsHistoryList(filter);
  openSheetDialog('stats-history-modal');
}

function closeStatsHistoryModal() {
  return closeSheetDialog('stats-history-modal');
}

function openLogoutConfirmModal() {
  if (!currentUser) {
    executeLogoutAction();
    return;
  }
  const av = document.getElementById('logout-user-avatar');
  if (av) av.src = resolveAvatarUrl(currentUser);
  safeSetText('logout-user-name', currentUser.hoTen || 'Thành viên CLB');
  const code = getDisplayStudentCode(currentUser);
  safeSetText('logout-user-meta', code ? `MSSV: ${code} • v14.0` : `ID: ${currentUser.id} • v14.0`);
  if (document.getElementById('settings-modal')?.open) {
    switchSheetDialog('settings-modal', 'logout-confirm-modal');
  } else {
    openSheetDialog('logout-confirm-modal');
  }
}

function closeLogoutConfirmModal() {
  return closeSheetDialog('logout-confirm-modal');
}

function openForgotPasswordModal() {
  safeSetValue('fp-mssv', (document.getElementById('iptUser')?.value || '').trim());
  safeSetValue('fp-email', '');
  openSheetDialog('forgot-password-modal');
}

async function submitForgotPasswordAction() {
  const idVal = (document.getElementById('fp-mssv')?.value || '').trim();
  const contactVal = (document.getElementById('fp-email')?.value || '').trim();
  if (!idVal) {
    showToast('Vui lòng nhập Mã ID CLB hoặc MSSV để gửi yêu cầu.', 'error');
    return;
  }
  await closeSheetDialog('forgot-password-modal');
  openSuccessCelebration({
    kicker: '• HỖ TRỢ TÀI KHOẢN CLB',
    title: 'Đã ghi nhận yêu cầu!',
    descNodes: [
      'Ban Chủ Nhiệm sẽ kiểm tra và đặt lại mật khẩu cho ',
      el('strong', {}, idVal),
      contactVal ? ` (liên hệ: ${contactVal}). Mật khẩu mặc định là 123456.` : '. Mật khẩu mặc định là 123456.'
    ]
  });
}

async function submitChangePassword(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  if (!currentUser) return;
  return withSubmitLock('btnSavePassword', async () => {
    const curPass = (document.getElementById('iptCurrentPassword')?.value || '').trim();
    const newPass = (document.getElementById('iptNewPassword')?.value || '').trim();
    const confirmPass = (document.getElementById('iptConfirmPassword')?.value || '').trim();

    const curHash = await sha256Hex(curPass);
    if (!(await verifyMemberPasswordHash(currentUser.id, curHash))) {
      showToast('Mật khẩu hiện tại chưa chính xác.');
      return;
    }
    if (newPass.length < 6) {
      showToast('Mật khẩu mới cần tối thiểu 6 ký tự.');
      return;
    }
    if (newPass !== confirmPass) {
      showToast('Xác nhận mật khẩu chưa khớp.');
      return;
    }

    const newHash = await sha256Hex(newPass);
    setStoredPasswordHash(currentUser.id, newHash);
    currentUser.hasCustomPassword = (newHash !== DEFAULT_PASS_HASH);
    persistUserSession(currentUser);
    renderProfileData();
    dispatchBackendMutation('UPDATE_PASSWORD', {
      memberId: currentUser.id,
      oldPasswordHash: curHash,
      newPasswordHash: newHash
    });
    await closeChangePasswordModal();
    openSuccessCelebration({
      kicker: '• SPORTPASS PRO SECURITY',
      title: 'Đổi mật khẩu thành công!',
      descNodes: ['Mật khẩu tài khoản ', el('strong', {}, currentUser.id), ' đã được cập nhật và đồng bộ an toàn.']
    });
  });
}
