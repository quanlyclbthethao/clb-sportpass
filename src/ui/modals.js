// SportPass V9.0 — Top-Layer <dialog> Lifecycle, Backdrop Dismiss, Switch Token & Swipe-to-Dismiss

let celebrationTimer = null;
let supportsDisplayTransitionCache;
let activeModalSwitchToken = 0;

function resetSheetInlineStyles(dlg) {
  if (!dlg) return;
  dlg.style.transition = '';
  dlg.style.opacity = '';
  const panel = dlg.querySelector('.sheet-panel, .celebration-panel');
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
  resetSheetInlineStyles(document.getElementById(id));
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

function openSheetDialog(id) {
  const dlg = document.getElementById(id);
  if (!dlg) return;
  delete dlg.dataset.swipeClosingToken;
  dlg.removeAttribute('data-closing');
  resetSheetInlineStyles(dlg);
  if (typeof dlg.showModal === 'function' && !dlg.open) {
    try { dlg.showModal(); } catch (e) {}
  }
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

async function closeSheetDialog(id) {
  const dlg = document.getElementById(id);
  if (!dlg || !dlg.open || dlg.hasAttribute('data-closing')) return;

  cleanupDialogState(id);

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    dlg.removeAttribute('data-closing');
    if (dlg.open) try { dlg.close(); } catch (e) {}
    return;
  }

  if (!supportsTopLayerExit()) {
    dlg.setAttribute('data-closing', '');
    const animations = dlg.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map(a => a.finished)),
        new Promise(r => setTimeout(r, 450))
      ]);
    }
    if (!dlg.hasAttribute('data-closing')) return;
    dlg.removeAttribute('data-closing');
    if (dlg.open) try { dlg.close(); } catch (e) {}
    return;
  }

  if (dlg.open) try { dlg.close(); } catch (e) {}
  const exitAnimations = dlg.getAnimations({ subtree: true });
  if (exitAnimations.length > 0) {
    await Promise.race([
      Promise.allSettled(exitAnimations.map(a => a.finished)),
      new Promise(r => setTimeout(r, 320))
    ]);
  }
}

async function switchSheetDialog(fromId, toId, beforeOpenFn) {
  const token = ++activeModalSwitchToken;
  await closeSheetDialog(fromId);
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
  document.querySelectorAll('dialog.sp-sheet-dialog').forEach((dlg) => {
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
  const panel = dlg.querySelector('.sheet-panel');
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
  document.querySelectorAll('dialog.sp-sheet-dialog').forEach((dlg) => {
    dlg.addEventListener('close', () => {
      if (!dlg.open) cleanupDialogState(dlg.id);
    });

    dlg.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      closeSheetDialog(dlg.id);
    });

    let pointerDownOutside = false;
    const panel = dlg.querySelector('.sheet-panel, .celebration-panel');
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

  window.addEventListener('resize', () => {
    document.querySelectorAll('dialog.sp-sheet-dialog[open] .sheet-seg-tabs, dialog.sp-sheet-dialog[open] .theme-seg-group').forEach((bar) => {
      const activeBtn = bar.querySelector('.active');
      if (activeBtn && typeof syncSlidingTabPill === 'function') {
        syncSlidingTabPill(bar, activeBtn, false);
      }
    });
  });
}
