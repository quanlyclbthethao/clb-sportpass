// SportPass V8.8 — Global Event Binding, Public Bridge & App Bootstrapper

function bindUiListeners() {
  const on = (id, ev, fn) => {
    const node = document.getElementById(id);
    if (node) node.addEventListener(ev, fn);
  };
  const bindFormSubmit = (formId, handler) => {
    on(formId, 'submit', handler);
    on(formId, 'keydown', (e) => {
      if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
        e.preventDefault();
        handler(e);
      }
    });
  };

  // Login Gateway & Registration
  on('login-form', 'submit', handleLoginSubmit);
  on('btnTogglePass', 'click', togglePasswordVisibility);
  on('loginForgotHelpBtn', 'click', openForgotPasswordModal);
  on('forgot-modal-close', 'click', () => closeSheetDialog('forgot-password-modal'));
  on('btn-submit-forgot', 'click', submitForgotPasswordAction);
  on('btnOpenRegisterModal', 'click', openRegisterModal);
  on('register-modal-close', 'click', closeRegisterModal);
  on('reg-fullname', 'input', updateRegisterPreviewId);
  on('reg-dob', 'input', updateRegisterPreviewId);
  bindFormSubmit('register-form', submitSelfRegisterAction);
  on('btnSubmitRegister', 'click', submitSelfRegisterAction);

  // Header Controls
  on('notification-trigger', 'click', openNotificationModal);
  on('members-trigger', 'click', openMembersModal);
  on('settings-trigger', 'click', openSettingsModal);

  // Hero Card & QR & Status Popover
  on('hero-status-pill', 'click', cycleStatus);
  document.querySelectorAll('#status-dropdown .status-popover-item').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectCardStatus(btn.dataset.statusVal || 'Sẵn sàng', true);
    });
  });
  document.addEventListener('click', (e) => {
    const dd = document.getElementById('status-dropdown');
    const pill = document.getElementById('hero-status-pill');
    if (dd && !dd.classList.contains('hidden') && !dd.contains(e.target) && (!pill || !pill.contains(e.target))) {
      dd.classList.add('hidden');
      if (pill) pill.setAttribute('aria-expanded', 'false');
    }
  });
  on('hero-avatar-btn', 'click', (e) => {
    e.stopPropagation();
    document.getElementById('hero-avatar-input')?.click();
  });
  on('hero-avatar-input', 'change', handleAvatarFileSelect);
  on('btnAvatarThumbTrigger', 'click', () => document.getElementById('edit-avatar-input')?.click());
  on('btnTriggerEditAvatar', 'click', () => document.getElementById('edit-avatar-input')?.click());
  on('edit-avatar-input', 'change', handleAvatarFileSelect);
  on('qr-modal-trigger', 'click', () => openQrModal());
  on('qr-modal-close', 'click', closeQrModal);
  on('selQrPassTask', 'change', (e) => {
    activeQrTaskId = e.target.value;
    updateQrPassDisplay();
  });

  // Interactive Stats Strip & Admin Preview Toggle
  on('stat-btn-shifts', 'click', () => openStatsHistoryModal('shift'));
  on('stat-btn-activities', 'click', () => openStatsHistoryModal('activity'));
  on('stat-btn-punctuality', 'click', () => openStatsHistoryModal('all'));
  on('stats-modal-close', 'click', closeStatsHistoryModal);
  document.querySelectorAll('#stats-history-filter .filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => renderStatsHistoryList(chip.dataset.statsFilter || 'all'));
  });
  on('toggle-role-member', 'click', () => setAdminRolePreview('member'));
  on('toggle-role-admin', 'click', () => setAdminRolePreview('admin'));

  // Role-Locked Quick Actions
  on('admin-create-shift-btn', 'click', () => openCreateShiftModal(null));
  on('admin-create-activity-btn', 'click', openSinhHoatModal);
  on('sinhhoat-modal-close', 'click', closeSinhHoatModal);
  on('btn-sh-cap-minus', 'click', () => adjustSinhHoatCapacity(-2));
  on('btn-sh-cap-plus', 'click', () => adjustSinhHoatCapacity(2));
  on('btn-submit-sinhhoat', 'click', submitSinhHoatSession);
  on('admin-approve-btn', 'click', () => openApproveShiftModal('swap'));
  on('admin-quick-scan-btn', 'click', () => {
    if (document.getElementById('qr-modal')?.open) {
      switchSheetDialog('qr-modal', 'approve-shift-modal', () => switchApproveTab('scanner'));
    } else {
      openApproveShiftModal('scanner');
    }
  });
  on('member-qr-btn', 'click', () => openQrModal());
  on('member-activity-btn', 'click', () => openActivityScheduleModal('activity'));
  on('member-history-btn', 'click', () => openStatsHistoryModal('all'));
  on('profile-status-row', 'click', cycleStatus);
  on('schedule-hub-btn', 'click', () => openActivityScheduleModal('all'));
  on('member-register-btn', 'click', () => openTaskMissionModal('shifts'));
  on('member-swap-btn', 'click', () => openTaskMissionModal('swap'));
  on('member-schedule-hub-btn', 'click', () => openActivityScheduleModal('all'));
  on('schedule-modal-close', 'click', closeActivityScheduleModal);
  document.querySelectorAll('#schedule-filter-chips .filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => renderActivityScheduleList(chip.dataset.scheduleFilter || 'all'));
  });
  on('ice-modal-trigger', 'click', openIceDirectoryModal);
  on('ice-modal-close', 'click', closeIceDirectoryModal);
  on('ice-edit-personal-btn', 'click', () => {
    switchSheetDialog('ice-directory-modal', 'edit-profile-modal', () => {
      openEditProfileModal('input-ice');
    });
  });
  on('btnEditIceFromModal', 'click', () => {
    switchSheetDialog('ice-directory-modal', 'edit-profile-modal', () => {
      openEditProfileModal('input-ice');
    });
  });

  // Zeigarnik Profile Completeness CTA & Tesler/Postel Form Helpers
  on('profile-completeness-cta', 'click', (e) => {
    const fieldId = e.currentTarget?.dataset?.focusField || null;
    if (fieldId === 'btnTriggerEditAvatar') {
      openEditProfileModal('btnTriggerEditAvatar');
    } else {
      openEditProfileModal(fieldId);
    }
  });
  on('btnCopyPhoneToIce', 'click', () => {
    const phoneInput = document.getElementById('input-phone');
    const iceInput = document.getElementById('input-ice');
    if (!phoneInput || !iceInput) return;
    const raw = phoneInput.value.trim();
    const norm = normalizePhoneVN(raw);
    if (!norm) {
      showToast('Hãy nhập Số điện thoại trước.');
      phoneInput.focus();
      return;
    }
    phoneInput.value = norm;
    iceInput.value = norm;
    iceInput.focus();
    showToast('Đã điền SĐT chính vào Liên hệ khẩn.');
  });
  ['input-dob', 'reg-dob', 'add-dob'].forEach((dobId) => {
    on(dobId, 'blur', (e) => {
      const elInput = e.target;
      if (elInput && elInput.value && typeof normalizeDobInputPure === 'function') {
        elInput.value = normalizeDobInputPure(elInput.value);
      }
    });
  });
  on('input-studentId', 'blur', (e) => {
    if (e.target && e.target.value) {
      e.target.value = e.target.value.trim().replace(/\s+/g, '').toUpperCase();
    }
  });
  on('input-phone', 'blur', (e) => {
    if (e.target && e.target.value) {
      const norm = normalizePhoneVN(e.target.value);
      if (norm.length >= 9) e.target.value = norm;
    }
  });

  // Profile Inline Quick Edit
  on('display-studentId', 'click', (e) => {
    e.preventDefault();
    openEditProfileModal('input-studentId');
  });
  on('display-phone', 'click', (e) => {
    if (e.currentTarget && e.currentTarget.dataset.needsEdit === '1') {
      e.preventDefault();
      openEditProfileModal('input-phone');
    }
  });

  // Members Modal + Admin Add/Delete Modals
  on('members-modal-close-x', 'click', closeMembersModal);
  on('iptSearchMembers', 'input', (ev) => {
    const clearBtn = document.getElementById('members-search-clear');
    if (clearBtn) clearBtn.classList.toggle('hidden', !(ev?.target?.value || '').trim());
    scheduleRenderMembersModalList();
  });
  on('members-search-clear', 'click', () => {
    const ipt = document.getElementById('iptSearchMembers');
    if (ipt) {
      ipt.value = '';
      ipt.focus();
    }
    const clearBtn = document.getElementById('members-search-clear');
    if (clearBtn) clearBtn.classList.add('hidden');
    renderMembersModalList();
  });
  on('admin-add-member-btn', 'click', openAddMemberModal);
  on('add-member-close', 'click', closeAddMemberModal);
  on('add-fullname', 'input', updateAddMemberAutoId);
  on('add-dob', 'input', updateAddMemberAutoId);
  on('add-memberId', 'input', () => { isAddMemberIdManual = true; });
  bindFormSubmit('add-member-form', submitAddMemberAction);
  on('btnSubmitAddMember', 'click', submitAddMemberAction);
  on('confirm-delete-close', 'click', closeConfirmDeleteMemberModal);
  on('btnCancelDeleteMember', 'click', closeConfirmDeleteMemberModal);
  on('btnConfirmDeleteMember', 'click', confirmDeleteMemberAction);

  // Edit Profile Modal
  on('edit-profile-trigger', 'click', () => openEditProfileModal());
  on('edit-modal-close', 'click', closeEditProfileModal);
  bindFormSubmit('profile-form', saveEditProfileAction);
  on('edit-modal-save', 'click', saveEditProfileAction);

  // Notifications & Slim Settings Modals
  on('notification-modal-close', 'click', closeNotificationModal);
  on('btnEnablePushNotif', 'click', requestBrowserNotificationPermission);
  on('btnTestPushNotif', 'click', sendTestBrowserNotification);
  on('sync-banner-action-btn', 'click', () => {
    const btn = document.getElementById('sync-banner-action-btn');
    if (btn && btn.dataset.bannerAction === 'relogin') {
      executeLogoutAction();
    } else if (typeof syncRealtimeData === 'function') {
      syncRealtimeData();
    }
  });
  on('settings-modal-close', 'click', closeSettingsModal);
  on('theme-btn-light', 'click', (e) => { e.stopPropagation(); setColorScheme('light', true); });
  on('theme-btn-dark', 'click', (e) => { e.stopPropagation(); setColorScheme('dark', true); });
  on('theme-btn-system', 'click', (e) => { e.stopPropagation(); setColorScheme('system', true); });
  on('security-password-row', 'click', openChangePasswordModal);
  on('logout-btn', 'click', openLogoutConfirmModal);
  on('logout-modal-close', 'click', closeLogoutConfirmModal);
  on('btn-cancel-logout', 'click', closeLogoutConfirmModal);
  on('btn-confirm-logout', 'click', executeLogoutAction);

  // Dedicated Change Password Modal
  on('password-modal-close', 'click', closeChangePasswordModal);
  bindFormSubmit('password-form', submitChangePassword);
  on('btnSavePassword', 'click', submitChangePassword);

  // Create Shift Modal
  on('create-shift-close', 'click', closeCreateShiftModal);
  on('task-cat-shift', 'click', () => setTaskCategoryUI('shift'));
  on('task-cat-activity', 'click', () => setTaskCategoryUI('activity'));
  on('btnAddDeptQuotaRow', 'click', addDeptQuotaRow);
  on('selTaskLeader', 'change', (e) => {
    selectedShiftLeaderId = e.target.value;
    updateSelectedLeaderCard();
  });
  on('iptTaskLocation', 'input', (e) => renderAreaPresetCards(e.target.value));
  on('iptTaskTime', 'input', (e) => syncPresetTimeButtons(e.target.value));
  on('btnSubmitTask', 'click', submitCreateShiftAction);
  document.querySelectorAll('#preset-time-container .preset-time-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#preset-time-container .preset-time-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      safeSetValue('iptTaskTime', btn.dataset.time || '13:30 - 17:30');
    });
  });

  // Approve Dispatch Modal
  on('approve-shift-close', 'click', closeApproveShiftModal);
  on('approve-tab-swap', 'click', () => switchApproveTab('swap'));
  on('approve-tab-leave', 'click', () => switchApproveTab('leave'));
  on('approve-tab-shifts', 'click', () => switchApproveTab('shifts'));
  on('approve-tab-scanner', 'click', () => switchApproveTab('scanner'));
  on('btnApproveAllRequests', 'click', approveAllPendingRequests);
  on('selScanTaskId', 'change', (e) => {
    currentScanTargetTaskId = e.target.value;
    renderScannerCheckedInList();
  });
  on('btnStartCameraScan', 'click', () => startQrScanner());
  on('btnSwitchCameraScan', 'click', toggleCameraFacing);
  on('btnTorchCameraScan', 'click', toggleTorchFlash);
  on('iptQrFileUpload', 'change', handleQrFileSelected);
  on('btnManualCheckin', 'click', () => handleManualCheckin(document.getElementById('iptManualCheckinId')?.value || ''));
  on('iptManualCheckinId', 'keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleManualCheckin(document.getElementById('iptManualCheckinId')?.value || '');
    }
  });

  // Member Task Mission Modal
  on('task-mission-close-x', 'click', closeTaskMissionModal);
  on('mission-tab-shifts', 'click', () => switchMissionTab('shifts'));
  on('mission-tab-swap', 'click', () => switchMissionTab('swap'));
  on('btnSubmitMemberSwap', 'click', submitMemberSwapRequest);
  on('btnSubmitMemberLeave', 'click', submitMemberLeaveRequest);

  // Success Celebration Center Modal
  on('celebration-confirm-btn', 'click', () => closeSheetDialog('success-celebration-modal'));
}

function exposeGlobalBridge() {
  window.DEFAULT_MEMBERS_DIRECTORY = DEFAULT_MEMBERS_DIRECTORY;
  window.ALL_DEPARTMENTS = ALL_DEPARTMENTS;
  window.STANDARD_ROLES = STANDARD_ROLES;
  window.DEFAULT_TASKS = DEFAULT_TASKS;
  Object.defineProperties(window, {
    currentUser: { configurable: true, get: () => currentUser, set: (v) => { currentUser = v; } },
    membersDirectory: { configurable: true, get: () => membersDirectory, set: (v) => { membersDirectory = v; } },
    currentTasks: { configurable: true, get: () => currentTasks, set: (v) => { currentTasks = v; } },
    currentSwaps: { configurable: true, get: () => currentSwaps, set: (v) => { currentSwaps = v; } },
    currentLeaves: { configurable: true, get: () => currentLeaves, set: (v) => { currentLeaves = v; } }
  });

  window.handleLoginSubmit = handleLoginSubmit;
  window.fallbackOfflineLogin = fallbackOfflineLogin;
  window.executeLogoutAction = executeLogoutAction;
  window.renderProfileData = renderProfileData;
  window.openMembersModal = openMembersModal;
  window.openEditProfileModal = openEditProfileModal;
  window.saveEditProfileAction = saveEditProfileAction;
  window.openRegisterModal = openRegisterModal;
  window.submitSelfRegisterAction = submitSelfRegisterAction;
  window.openAddMemberModal = openAddMemberModal;
  window.submitAddMemberAction = submitAddMemberAction;
  window.openConfirmDeleteMemberModal = openConfirmDeleteMemberModal;
  window.confirmDeleteMemberAction = confirmDeleteMemberAction;
  window.openQrModal = openQrModal;
  window.closeQrModal = closeQrModal;
  window.openCreateShiftModal = openCreateShiftModal;
  window.submitCreateShiftAction = submitCreateShiftAction;
  window.openApproveShiftModal = openApproveShiftModal;
  window.approveAllPendingRequests = approveAllPendingRequests;
  window.openTaskMissionModal = openTaskMissionModal;
  window.calculateSmartRotation = calculateSmartRotation;
  window.runSmartRotationForTask = runSmartRotationForTask;
  window.handleScanQrPayload = handleCameraQrPayload;
  window.handleCameraQrPayload = handleCameraQrPayload;
  window.handleManualCheckin = handleManualCheckin;
  window.deduplicateTasks = deduplicateTasks;
  window.setColorScheme = setColorScheme;
  window.openSuccessCelebration = openSuccessCelebration;
  window.showToast = showToast;
  window.normalizePhoneVN = normalizePhoneVN;
  window.sha256Hex = sha256Hex;
}

document.addEventListener('DOMContentLoaded', () => {
  initThemeController();
  initCrossTabStorageSync();
  initModalLifecycle();
  bindUiListeners();
  initHeroCardParallax();
  bindWaterRipples();
  autoEnableBackgroundNotifications();
  checkStoredLoginSession();
  refreshSyncBannerFromQueue();
  exposeGlobalBridge();
});
