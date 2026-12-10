// SportPass V9.0 — Top-Layer <dialog> Lifecycle, Backdrop Dismiss, Switch Token & Swipe-to-Dismiss

let celebrationTimer = null;
let supportsDisplayTransitionCache;
let activeModalSwitchToken = 0;
let isProgrammaticHistoryBack = false;

function pushModalHistoryState(id) {
  if (typeof window === 'undefined' || !window.history || typeof window.history.pushState !== 'function') return;
  if (window.location && window.location.protocol === 'file:') return;
  try {
    if (!window.history.state || window.history.state.spModalId !== id) {
      window.history.pushState({ spModalId: id }, '');
    }
  } catch (e) {}
}

function popModalHistoryState(id) {
  if (typeof window === 'undefined' || !window.history || typeof window.history.back !== 'function') return;
  if (window.location && window.location.protocol === 'file:') return;
  try {
    if (window.history.state && window.history.state.spModalId === id) {
      isProgrammaticHistoryBack = true;
      window.history.back();
      setTimeout(() => { isProgrammaticHistoryBack = false; }, 120);
    }
  } catch (e) {
    isProgrammaticHistoryBack = false;
  }
}

function resetSheetInlineStyles(dlg) {
  if (!dlg) return;
  dlg.style.transition = '';
  dlg.style.opacity = '';
  const panel = dlg.querySelector('.glass-sheet, .sheet-panel, .celebration-panel');
  if (panel) {
    panel.style.transition = '';
    panel.style.transform = '';
  }
}

function cleanupDialogState(id) {
  if (id === 'approve-shift-modal') stopQrCameraStream();
  if (id === 'qr-modal') stopQrCountdown();
  if (id === 'create-shift-modal') editingTaskId = null;
  if (id === 'confirm-delete-modal') pendingDeleteMemberId = null;
  if (id === 'success-celebration-modal' && celebrationTimer) {
    clearInterval(celebrationTimer);
    celebrationTimer = null;
  }
  const dlg = document.getElementById(id);
  if (dlg) {
    dlg.removeAttribute('data-closing');
    dlg.returnValue = '';
  }
  resetSheetInlineStyles(dlg);
}

function canTransitionDisplay() {
  if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransitionCache = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

function openSheetDialog(id, opts = {}) {
  const dlg = document.getElementById(id);
  if (!dlg) return;
  delete dlg.dataset.swipeClosingToken;
  dlg.removeAttribute('data-closing');
  dlg.returnValue = '';
  resetSheetInlineStyles(dlg);
  if (typeof dlg.showModal === 'function' && !dlg.open) {
    try { dlg.showModal(); } catch (e) {}
  }
  if (!opts.skipHistory) pushModalHistoryState(id);
  requestAnimationFrame(() => {
    dlg.querySelectorAll('.sheet-seg-tabs, .theme-seg-group').forEach((bar) => {
      const activeBtn = bar.querySelector('.active');
      if (activeBtn && typeof syncSlidingTabPill === 'function') {
        syncSlidingTabPill(bar, activeBtn, false);
      }
    });
  });
  triggerHaptic('light');
}

async function closeSheetDialog(id, opts = {}) {
  const dlg = document.getElementById(id);
  if (!dlg) return;
  if (!dlg.open) {
    cleanupDialogState(id);
    return;
  }
  if (dlg.hasAttribute('data-closing')) {
    dlg.removeAttribute('data-closing');
    try { dlg.close(); } catch (e) {}
    cleanupDialogState(id);
    if (!opts.fromPopstate) popModalHistoryState(id);
    return;
  }

  cleanupDialogState(id);
  if (!opts.fromPopstate) popModalHistoryState(id);

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    dlg.removeAttribute('data-closing');
    if (dlg.open) try { dlg.close(); } catch (e) {}
    return;
  }

  if (!supportsTopLayerExit()) {
    dlg.setAttribute('data-closing', '');
    try {
      const animations = dlg.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map(a => a.finished)),
          new Promise(r => setTimeout(r, 200))
        ]);
      }
    } finally {
      dlg.removeAttribute('data-closing');
      if (dlg.open) try { dlg.close(); } catch (e) {}
      resetSheetInlineStyles(dlg);
    }
    return;
  }

  if (dlg.open) try { dlg.close(); } catch (e) {}
  const exitAnimations = dlg.getAnimations({ subtree: true });
  if (exitAnimations.length > 0) {
    await Promise.race([
      Promise.allSettled(exitAnimations.map(a => a.finished)),
      new Promise(r => setTimeout(r, 200))
    ]);
  }
  resetSheetInlineStyles(dlg);
}

async function switchSheetDialog(fromId, toId, beforeOpenFn) {
  const token = ++activeModalSwitchToken;
  await closeSheetDialog(fromId, { fromPopstate: true });
  if (token !== activeModalSwitchToken) return;
  if (typeof beforeOpenFn === 'function') beforeOpenFn();
  openSheetDialog(toId);
}

function openSuccessCelebration({ kicker, title, descNodes }) {
  const dlg = document.getElementById('success-celebration-modal');
  if (!dlg) return;
  if (celebrationTimer) {
    clearInterval(celebrationTimer);
    celebrationTimer = null;
  }

  safeSetText('celebration-kicker', kicker || '• SPORTPASS PRO CLOUD');
  safeSetText('celebration-title', title || 'Thao tác thành công!');

  const descEl = document.getElementById('celebration-desc');
  if (descEl) {
    if (Array.isArray(descNodes)) {
      mount(descEl, descNodes);
    } else {
      descEl.textContent = String(descNodes || 'Thông tin đã được lưu và đồng bộ vào hệ thống SportPass.');
    }
  }

  let secs = 3;
  safeSetText('celebration-countdown', `Tự động đóng sau ${secs}s`);
  openSheetDialog('success-celebration-modal');
  triggerHaptic('success');

  celebrationTimer = setInterval(() => {
    secs--;
    if (secs <= 0) {
      clearInterval(celebrationTimer);
      celebrationTimer = null;
      closeSheetDialog('success-celebration-modal');
    } else {
      safeSetText('celebration-countdown', `Tự động đóng sau ${secs}s`);
    }
  }, 1000);
}

function closeAllModals() {
  editingTaskId = null;
  pendingDeleteMemberId = null;
  if (celebrationTimer) {
    clearInterval(celebrationTimer);
    celebrationTimer = null;
  }
  document.querySelectorAll('dialog.sp-sheet-dialog, dialog.sp-stitch-dialog').forEach((dlg) => {
    dlg.removeAttribute('data-closing');
    if (dlg.open && typeof dlg.close === 'function') {
      dlg.style.transition = 'none';
      try { dlg.close(); } catch (e) {}
      void dlg.offsetWidth;
      dlg.style.transition = '';
    }
  });
  stopQrCountdown();
  stopQrCameraStream();
}

function bindSwipeToDismissSheet(dlg) {
  if (!dlg || dlg.classList.contains('sp-center-dialog')) return;
  const panel = dlg.querySelector('.glass-sheet, .sheet-panel');
  const handle = dlg.querySelector('.sheet-drag-handle');
  const header = dlg.querySelector('.sheet-header');
  const targets = [handle, header].filter(Boolean);
  if (!panel || targets.length === 0) return;

  let activePid = null;
  let startY = 0;
  let lastY = 0;
  let lastTs = 0;
  let velocity = 0;
  let curDy = 0;
  let dragging = false;

  const onMove = (e) => {
    if (activePid !== e.pointerId) return;
    const rawDy = e.clientY - startY;
    if (!dragging) {
      if (rawDy < 4) return;
      dragging = true;
      panel.style.transition = 'none';
    }
    curDy = Math.max(0, rawDy);
    const now = performance.now();
    const dt = Math.max(1, now - lastTs);
    velocity = (e.clientY - lastY) / dt;
    lastY = e.clientY;
    lastTs = now;
    panel.style.transform = `translate3d(0, ${curDy.toFixed(1)}px, 0)`;
    dlg.style.opacity = String(Math.max(0.25, 1 - (curDy / 420)));
  };

  const finishDrag = (e, cancelled = false) => {
    if (activePid !== e.pointerId) return;
    const target = e.currentTarget;
    if (target && typeof target.releasePointerCapture === 'function') {
      try { target.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    const wasDragging = dragging;
    const dy = curDy;
    const vel = velocity;
    activePid = null;
    dragging = false;
    curDy = 0;

    if (!wasDragging) return;

    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!cancelled && (dy > 96 || (dy > 32 && vel > 0.55))) {
      cleanupDialogState(dlg.id);
      if (reduce) {
        if (dlg.open) try { dlg.close(); } catch (err) {}
        return;
      }
      const swipeToken = String(++activeModalSwitchToken);
      dlg.dataset.swipeClosingToken = swipeToken;
      panel.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
      panel.style.transform = 'translate3d(0, 100%, 0)';
      dlg.style.transition = 'opacity 190ms ease-out';
      dlg.style.opacity = '0';
      setTimeout(() => {
        if (dlg.dataset.swipeClosingToken !== swipeToken) return;
        delete dlg.dataset.swipeClosingToken;
        if (dlg.open) {
          dlg.style.transition = 'none';
          try { dlg.close(); } catch (err) {}
          void dlg.offsetWidth;
        }
        resetSheetInlineStyles(dlg);
      }, 200);
    } else {
      panel.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
      panel.style.transform = 'translate3d(0, 0, 0)';
      dlg.style.transition = 'opacity 200ms ease';
      dlg.style.opacity = '1';
      setTimeout(() => {
        if (dlg.open) resetSheetInlineStyles(dlg);
      }, 250);
    }
  };

  targets.forEach((zone) => {
    zone.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target && e.target.closest && e.target.closest('button, input, select, a, textarea')) return;
      const scrollBody = panel.querySelector('.sheet-scroll-body');
      if (zone === header && scrollBody && scrollBody.scrollTop > 2) return;
      activePid = e.pointerId;
      startY = e.clientY;
      lastY = e.clientY;
      lastTs = performance.now();
      velocity = 0;
      curDy = 0;
      dragging = false;
      if (typeof zone.setPointerCapture === 'function') {
        try { zone.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });
    zone.addEventListener('pointermove', onMove);
    zone.addEventListener('pointerup', (e) => finishDrag(e, false));
    zone.addEventListener('pointercancel', (e) => finishDrag(e, true));
  });
}

function initModalLifecycle() {
  document.querySelectorAll('dialog.sp-sheet-dialog, dialog.sp-stitch-dialog').forEach((dlg) => {
    dlg.addEventListener('close', () => {
      dlg.returnValue = '';
      dlg.removeAttribute('data-closing');
      if (!dlg.open) cleanupDialogState(dlg.id);
    });

    dlg.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      dlg.removeAttribute('data-closing');
      closeSheetDialog(dlg.id);
    });

    let pointerDownOutside = false;
    const panel = dlg.querySelector('.glass-sheet, .sheet-panel, .celebration-panel');
    const isOutsidePanel = (e) => {
      if (!panel) return e.target === dlg;
      const r = panel.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    dlg.addEventListener('pointerdown', (e) => {
      pointerDownOutside = (e.target === dlg || isOutsidePanel(e));
    });
    dlg.addEventListener('pointerup', (e) => {
      if (pointerDownOutside && (e.target === dlg || isOutsidePanel(e))) {
        closeSheetDialog(dlg.id);
      }
      pointerDownOutside = false;
    });

    bindSwipeToDismissSheet(dlg);
  });

  window.addEventListener('popstate', () => {
    if (isProgrammaticHistoryBack) {
      isProgrammaticHistoryBack = false;
      return;
    }
    const openDialogs = Array.from(document.querySelectorAll('dialog.sp-sheet-dialog[open], dialog.sp-stitch-dialog[open]'));
    if (openDialogs.length > 0) {
      const topDlg = openDialogs[openDialogs.length - 1];
      closeSheetDialog(topDlg.id, { fromPopstate: true });
    }
  });

  window.addEventListener('resize', () => {
    document.querySelectorAll('dialog.sp-sheet-dialog[open] .sheet-seg-tabs, dialog.sp-sheet-dialog[open] .theme-seg-group, dialog.sp-stitch-dialog[open] .sheet-seg-tabs, dialog.sp-stitch-dialog[open] .theme-seg-group').forEach((bar) => {
      const activeBtn = bar.querySelector('.active');
      if (activeBtn && typeof syncSlidingTabPill === 'function') {
        syncSlidingTabPill(bar, activeBtn, false);
      }
    });
  });
}
