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

function applyAccountRoleUI() {
  const isAdmin = Boolean(currentUser && currentUser.isAdmin);
  const adminActions = document.getElementById('quick-actions-admin');
  const memberActions = document.getElementById('quick-actions-member');
  if (adminActions) adminActions.classList.toggle('hidden', !isAdmin);
  if (memberActions) memberActions.classList.toggle('hidden', isAdmin);

  const roleBadge = document.getElementById('role-badge');
  if (roleBadge && currentUser) {
    roleBadge.textContent = isAdmin ? 'ADMIN' : 'THÀNH VIÊN';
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
  if (!card || !currentUser || typeof computeProfileCompletenessPure !== 'function') return;
  const info = computeProfileCompletenessPure(currentUser);
  const isComplete = info.percent >= 100 || !info.firstMissing;
  card.classList.toggle('hidden', isComplete);
  if (isComplete) return;
  const labelEl = document.getElementById('profile-completeness-label');
  const fillEl = document.getElementById('profile-completeness-fill');
  const ctaEl = document.getElementById('profile-completeness-cta');
  if (labelEl) labelEl.textContent = `Hồ sơ đạt ${info.percent}% (${info.doneCount}/${info.total})`;
  if (fillEl) fillEl.style.transform = `scaleX(${(info.percent / 100).toFixed(2)})`;
  if (ctaEl && info.firstMissing) {
    ctaEl.textContent = `Bổ sung ${info.firstMissing.label}`;
    ctaEl.dataset.focusField = info.firstMissing.fieldId;
  }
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

  const rowDot = document.getElementById('display-status-dot');
  const rowTxt = document.getElementById('display-status-text');
  if (rowDot) rowDot.className = `status-dot-sm is-${tone}`;
  if (rowTxt) {
    rowTxt.textContent = tone === 'busy' ? 'Đang bận / Trực ca' : (tone === 'off' ? 'Nghỉ ngơi / Tạm dừng' : 'Sẵn sàng nhận ca');
  }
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
    cards.push(el('div', { className: 'ice-contact-card' }, [
      el('div', {}, [
        el('div', { style: 'font-size:13px;font-weight:700;color:var(--text-primary);' }, 'Liên hệ khẩn cá nhân (ICE)'),
        el('div', { className: 'font-mono', style: 'font-size:12px;color:var(--text-secondary);margin-top:2px;' }, personalIce || currentUser.sdt || 'Chưa cập nhật')
      ]),
      iceDigits
        ? el('a', { href: `tel:${iceDigits}`, className: 'btn-mini btn-mini-primary', style: 'text-decoration:none;' }, 'Gọi ngay')
        : el('span', { style: 'font-size:11.5px;color:var(--text-muted);' }, 'Trống')
    ]));
    admins.slice(0, 4).forEach((adm) => {
      const tel = extractPhoneDigits(adm.sdt);
      cards.push(el('div', { className: 'ice-contact-card' }, [
        el('div', {}, [
          el('div', { style: 'font-size:13px;font-weight:700;color:var(--text-primary);' }, `${adm.hoTen} (${adm.chucVu || 'Ban Điều Hành'})`),
          el('div', { className: 'font-mono', style: 'font-size:12px;color:var(--text-secondary);margin-top:2px;' }, adm.sdt)
        ]),
        el('a', { href: `tel:${tel}`, className: 'btn-mini btn-mini-soft', style: 'text-decoration:none;' }, 'Gọi BCN')
      ]));
    });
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
  const drawer = document.getElementById('settings-pwd-drawer');
  if (!drawer) return;
  const willOpen = drawer.classList.contains('hidden');
  drawer.classList.toggle('hidden', !willOpen);
  if (willOpen) {
    safeSetValue('iptCurrentPassword', '');
    safeSetValue('iptNewPassword', '');
    safeSetValue('iptConfirmPassword', '');
    requestAnimationFrame(() => document.getElementById('iptCurrentPassword')?.focus());
  }
}

function closeChangePasswordModal() {
  const drawer = document.getElementById('settings-pwd-drawer');
  if (drawer) drawer.classList.add('hidden');
  return closeSheetDialog('settings-modal');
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
