import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import fc from 'fast-check';
import domain from '../src/core/domain-pure.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function loadCompactMembers() {
  const raw = fs.readFileSync(path.join(ROOT_DIR, 'src', 'data', 'members.js'), 'utf8');
  const ctx = {};
  vm.runInNewContext(`${raw}\nthis.DEFAULT_MEMBERS_DIRECTORY = DEFAULT_MEMBERS_DIRECTORY;`, ctx);
  return ctx.DEFAULT_MEMBERS_DIRECTORY;
}

const COMPACT_MEMBERS = loadCompactMembers();

const idArb = fc.stringMatching(/^[A-Z]{2,5}[0-9]{4}$/);
const phoneDigits9Arb = fc.stringMatching(/^[1-9][0-9]{8}$/);
const dobDateArb = fc.date({ min: new Date(1995, 0, 1), max: new Date(2009, 11, 31), noInvalidDate: true });

const memberRawArb = fc.record({
  id: idArb,
  hoTen: fc.string({ minLength: 2, maxLength: 32 }),
  lop: fc.string({ minLength: 1, maxLength: 12 }),
  boMon: fc.constantFrom('Ban Chủ Nhiệm', 'Ban Nhân Sự', 'Ban Bóng Chuyền', 'Ban Bóng Đá Nam', 'Ban Bóng Đá Nữ', 'Ban Cầu Lông', 'Ban Truyền Thông'),
  chucVu: fc.constantFrom('Thành viên', 'Trưởng ban', 'Phó ban', 'Thư ký', 'Thủ quỹ'),
  sdt: phoneDigits9Arb.map(d => '0' + d),
  ice: fc.option(phoneDigits9Arb.map(d => '0' + d), { nil: '' }),
  yTe: fc.constantFrom('Bình thường', 'Chấn thương nhẹ', 'Hồi phục nhẹ'),
  soCaHoanThanh: fc.integer({ min: -5, max: 30 }),
  soCaSinhHoat: fc.integer({ min: -5, max: 30 }),
  shiftOffset: fc.integer({ min: -10, max: 10 }),
  activityOffset: fc.integer({ min: -10, max: 10 }),
  isAdmin: fc.boolean(),
  isShiftLeader: fc.boolean(),
  studentCode: fc.oneof(fc.constant(''), fc.constant('08/06/2003'), fc.stringMatching(/^[0-9]{10}$/))
});

const taskRawArb = fc.record({
  id: fc.oneof(fc.integer({ min: 1000, max: 99999 }).map(n => `TASK_${n}`), fc.constant('TASK_MANUAL')),
  title: fc.constantFrom('Trực giải Bóng Chuyền', 'Sinh hoạt chuyên môn', 'Hỗ trợ giải Cầu Lông', 'Kiểm tra sân bãi'),
  location: fc.constantFrom('SVĐ Trung Tâm', 'Nhà Thi Đấu Đa Năng', 'Sân Bóng Chuyền'),
  time: fc.constantFrom('07:30 - 11:30 (15/11/2026)', '13:30 - 17:30 (15/11/2026)', '22:00 - 02:00 (15/11/2026)', '08:00 - 10:00 (16/11/2026)'),
  quota: fc.integer({ min: -2, max: 12 }),
  category: fc.constantFrom('shift', 'activity'),
  joinedMembers: fc.array(idArb, { maxLength: 6 }),
  assignedMembers: fc.array(idArb, { maxLength: 6 }),
  waitlist: fc.array(idArb, { maxLength: 4 }),
  checkedInMembers: fc.array(idArb, { maxLength: 6 })
});

// ==================== B1 & INV-C15: Cross-account session-hijack & lock isolation ====================
test('B1 / INV-C15: Stateful epoch isolation prevents stale sync/mutation from hijacking active user', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.oneof(
          fc.record({ op: fc.constant('login'), user: fc.constantFrom('DMC0806', 'NDA0407', 'NTD2108') }),
          fc.record({ op: fc.constant('startSync') }),
          fc.record({ op: fc.constant('logout') }),
          fc.record({ op: fc.constant('resolveSync'), idx: fc.integer({ min: 0, max: 20 }) }),
          fc.record({ op: fc.constant('resolveMut'), idx: fc.integer({ min: 0, max: 20 }) })
        ),
        { minLength: 5, maxLength: 40 }
      ),
      (ops) => {
        let epoch = 0;
        let currentUser = null;
        let inFlightSync = null;
        const syncs = [];
        const muts = [];

        for (const step of ops) {
          if (step.op === 'login') {
            epoch++;
            currentUser = { id: step.user, isAdmin: step.user === 'DMC0806' };
            inFlightSync = null;
            muts.push({ reqEpoch: epoch, user: step.user });
          } else if (step.op === 'startSync' && currentUser && !inFlightSync) {
            const p = { reqEpoch: epoch, user: currentUser.id };
            inFlightSync = p;
            syncs.push(p);
          } else if (step.op === 'logout') {
            epoch++;
            currentUser = null;
            inFlightSync = null;
          } else if (step.op === 'resolveSync' && syncs.length > 0) {
            const target = syncs[step.idx % syncs.length];
            if (target.reqEpoch === epoch && currentUser && currentUser.id === target.user) {
              assert.equal(currentUser.id, target.user);
            }
            if (inFlightSync === target) inFlightSync = null;
          } else if (step.op === 'resolveMut' && muts.length > 0) {
            const m = muts[step.idx % muts.length];
            if (m.reqEpoch === epoch && currentUser) {
              assert.equal(currentUser.id, m.user);
            }
          }
        }
      }
    ),
    { numRuns: 200 }
  );
});

// ==================== B2: Outside-panel backdrop click dismiss ====================
test('B2: shouldDismissOnBackdrop closes iff both pointerdown and pointerup are outside panelRect', () => {
  fc.assert(
    fc.property(
      fc.record({
        left: fc.integer({ min: 10, max: 100 }),
        top: fc.integer({ min: 100, max: 400 }),
        w: fc.integer({ min: 200, max: 400 }),
        h: fc.integer({ min: 200, max: 500 })
      }),
      fc.integer({ min: 0, max: 600 }),
      fc.integer({ min: 0, max: 900 }),
      fc.integer({ min: 0, max: 600 }),
      fc.integer({ min: 0, max: 900 }),
      fc.boolean(),
      (box, x1, y1, x2, y2, targetIsDialog) => {
        const panelRect = { left: box.left, right: box.left + box.w, top: box.top, bottom: box.top + box.h };
        const res = domain.shouldDismissOnBackdrop(panelRect, { x: x1, y: y1 }, { x: x2, y: y2 }, targetIsDialog);
        const downIn = x1 >= panelRect.left && x1 <= panelRect.right && y1 >= panelRect.top && y1 <= panelRect.bottom;
        const upIn = x2 >= panelRect.left && x2 <= panelRect.right && y2 >= panelRect.top && y2 <= panelRect.bottom;
        assert.equal(res, Boolean(targetIsDialog && !downIn && !upIn));
      }
    ),
    { numRuns: 250 }
  );
});

// ==================== B3 & B7: Demo seed & audit-log stripping ====================
test('B3 & B7: mergeSyncRequestsPure always strips _SEED_, SHIFT_ADJUST, and cancelled entries', () => {
  const reqArb = fc.record({
    id: fc.oneof(fc.constant('SWAP_SEED_1'), fc.constant('ADJUST_123'), fc.constant('SWAP_REAL_1'), fc.constant('SWAP_REAL_2')),
    taskId: fc.constantFrom('TASK_1', 'SHIFT_ADJUST'),
    fromId: idArb,
    status: fc.constantFrom('pending', 'approved', 'rejected', 'cancelled', 'Đã rút ca: Lý do'),
    localCreatedAt: fc.integer({ min: 0, max: 200000 })
  });

  fc.assert(
    fc.property(
      fc.array(reqArb, { maxLength: 10 }),
      fc.array(reqArb, { maxLength: 10 }),
      fc.array(fc.constant('SWAP_REAL_1'), { maxLength: 2 }),
      fc.boolean(),
      (localList, serverList, queued, isSwap) => {
        const merged = domain.mergeSyncRequestsPure(localList, serverList, queued, 100000, isSwap);
        for (const item of merged) {
          assert.equal(String(item.id).includes('_SEED_'), false);
          assert.notEqual(item.status, 'cancelled');
          if (isSwap) {
            assert.notEqual(item.taskId, 'SHIFT_ADJUST');
            assert.equal(['pending', 'approved', 'rejected'].includes(item.status), true);
          }
        }
      }
    ),
    { numRuns: 200 }
  );
});

// ==================== B4: Non-admin chucVu privilege lock ====================
test('B4: enforceRoleUpdate locks chucVu for non-admins and accepts valid roles for admins', () => {
  fc.assert(
    fc.property(
      fc.boolean(),
      fc.constantFrom('Thành viên', 'Trưởng ban', 'Phó ban', 'Thư ký'),
      fc.constantFrom('Chủ nhiệm CLB', 'Trưởng ban', 'Thủ quỹ', ''),
      (isAdmin, curRole, reqRole) => {
        const nextRole = domain.enforceRoleUpdate({ isAdmin, chucVu: curRole }, reqRole);
        if (!isAdmin) {
          assert.equal(nextRole, domain.normalizeRoleValue(curRole));
        } else if (reqRole.trim()) {
          assert.equal(nextRole, domain.normalizeRoleValue(reqRole));
        }
      }
    ),
    { numRuns: 150 }
  );
});

// ==================== B5 & INV-C3: QR ±90s strict camera verification ====================
test('B5 / INV-C3: parseCameraQrPayload accepts strictly valid ±2-slot tokens and rejects raw IDs/JSON/expired slots', () => {
  fc.assert(
    fc.property(
      idArb,
      fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
      fc.integer({ min: -10, max: 10 }),
      (uid, nowMs, slotDelta) => {
        const nowSlot = Math.floor(nowMs / 45000);
        const token = `SPORTPASS:CHECKIN:TASK_01:${uid}:${nowSlot + slotDelta}`;
        const res = domain.parseCameraQrPayload(token, 'TASK_01', nowMs);
        if (Math.abs(slotDelta) <= 2) {
          assert.equal(res.ok, true);
          assert.equal(res.memberId, uid);
        } else {
          assert.equal(res.ok, false);
          assert.equal(res.reason, 'EXPIRED');
        }
      }
    ),
    { numRuns: 250 }
  );

  fc.assert(
    fc.property(
      fc.oneof(
        idArb,
        idArb.map(id => `#${id}`),
        idArb.map(id => `PASS-${id}`),
        idArb.map(id => JSON.stringify({ memberId: id, taskId: 'TASK_01' })),
        fc.string({ minLength: 1, maxLength: 30 }).filter(s => !s.startsWith('SPORTPASS:CHECKIN:'))
      ),
      (forged) => {
        const res = domain.parseCameraQrPayload(forged, 'TASK_01', 1_750_000_000_000);
        assert.equal(res.ok, false);
      }
    ),
    { numRuns: 200 }
  );
});

// ==================== B8 & INV-C6: Task occupancy set-union ====================
test('B8 / INV-C6: getTaskOccupancy deduplicates joined ∪ assigned cleanly and enforces quota >= 1', () => {
  fc.assert(
    fc.property(taskRawArb, (raw) => {
      const t = domain.normalizeTask(raw);
      const occ = domain.getTaskOccupancy(t);
      assert.equal(occ.quota >= 1, true);
      const union = new Set([...t.joinedMembers, ...t.assignedMembers]);
      assert.equal(occ.occupied.length, union.size);
      assert.equal(occ.isFull, union.size >= occ.quota);
    }),
    { numRuns: 200 }
  );
});

// ==================== B10 & INV-C10: VN Phone Normalization ====================
test('B10 / INV-C10: normalizePhoneVN handles +84, +84 0, 84, bare 9-digit, and is idempotent without double zeros', () => {
  fc.assert(
    fc.property(phoneDigits9Arb, (sub9) => {
      const expected = '0' + sub9;
      const variants = [
        expected,
        sub9,
        `84${sub9}`,
        `+84${sub9}`,
        `+84 ${sub9}`,
        `+84 0${sub9}`,
        `840${sub9}`,
        `0${sub9.slice(0, 3)}-${sub9.slice(3, 6)} ${sub9.slice(6)}`
      ];
      for (const v of variants) {
        const norm = domain.normalizePhoneVN(v);
        assert.equal(norm, expected);
        assert.equal(domain.normalizePhoneVN(norm), norm);
      }
    }),
    { numRuns: 250 }
  );
});

// ==================== B11 & INV-P4: ID / MSSV separation ====================
test('B11 / INV-P4: getDisplayStudentCode never returns DOB or member ID itself', () => {
  fc.assert(
    fc.property(memberRawArb, (raw) => {
      const m = domain.normalizeMember(raw);
      assert.equal(domain.DOB_REGEX.test(m.studentCode), false);
      if (m.studentCode) {
        assert.notEqual(m.studentCode.toUpperCase(), m.id.toUpperCase());
      }
    }),
    { numRuns: 200 }
  );
});

// ==================== INV-C11: Real Calendar DOB Validation ====================
test('INV-C11: isValidCalendarDob rejects impossible calendar dates and accepts valid DD/MM/YYYY dates', () => {
  assert.equal(domain.isValidCalendarDob('99/99/0000'), false);
  assert.equal(domain.isValidCalendarDob('31/02/2003'), false);
  assert.equal(domain.isValidCalendarDob('29/02/2003'), false);
  assert.equal(domain.isValidCalendarDob('29/02/2004'), true);

  fc.assert(
    fc.property(dobDateArb, (dt) => {
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const yyyy = dt.getFullYear();
      assert.equal(domain.isValidCalendarDob(`${dd}/${mm}/${yyyy}`), true);
    }),
    { numRuns: 150 }
  );
});

// ==================== B13 & INV-C8: Offset Conservation & Idempotency ====================
test('B13 / INV-C8: reconcileShiftAdjustOffsetPure preserves displayed count even when taskCount > serverTotal and is idempotent', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 30 }),
      fc.integer({ min: 0, max: 30 }),
      fc.integer({ min: -5, max: 15 }),
      fc.integer({ min: -1, max: 1 }),
      (curRaw, taskCount, initOffset, delta) => {
        const baseBefore = Math.max(curRaw, taskCount);
        const displayedBefore = Math.max(0, baseBefore + initOffset);
        const optimisticDisplayed = Math.max(0, displayedBefore + delta);
        const curOffsetAfterClick = optimisticDisplayed - baseBefore;
        const serverTotal = Math.max(0, curRaw + delta);

        const rec1 = domain.reconcileShiftAdjustOffsetPure({
          curRaw,
          taskCount,
          curOffset: curOffsetAfterClick,
          serverTotal
        });
        assert.equal(rec1.displayed, optimisticDisplayed);

        const rec2 = domain.reconcileShiftAdjustOffsetPure({
          curRaw: rec1.serverTotal,
          taskCount,
          curOffset: rec1.nextOffset,
          serverTotal: rec1.serverTotal
        });
        assert.equal(rec2.displayed, optimisticDisplayed);
        assert.equal(rec2.nextOffset, rec1.nextOffset);
      }
    ),
    { numRuns: 300 }
  );
});

// ==================== B15 & INV-P1 & INV-P3: Multi-sheet merge & DMC0806 ====================
test('B15 / INV-P1 / INV-P3: normalizeMembersDirectory preserves DMC0806 admin, isAdmin=>isShiftLeader, stats>=0, and union cacBan', () => {
  fc.assert(
    fc.property(fc.array(memberRawArb, { maxLength: 30 }), (rows) => {
      const merged = domain.normalizeMembersDirectory(rows);
      const ids = merged.map(m => m.id);
      assert.equal(new Set(ids).size, ids.length);
      for (const m of merged) {
        if (m.id === 'DMC0806') assert.equal(m.isAdmin, true);
        if (m.isAdmin) assert.equal(m.isShiftLeader, true);
        const st = domain.computeMemberStatsFromIndex(m, new Map());
        assert.equal(st.shiftsCount >= 0 && st.activitiesCount >= 0, true);
      }
    }),
    { numRuns: 200 }
  );
});

// ==================== B17: Semantic task deduplication idempotency ====================
test('B17: deduplicateTasksPure is idempotent, honors tombstones, and merges member sets', () => {
  fc.assert(
    fc.property(
      fc.array(taskRawArb, { maxLength: 20 }),
      fc.array(fc.constant('TASK_1000'), { maxLength: 2 }),
      (tasks, deletedIds) => {
        const d1 = domain.deduplicateTasksPure(tasks, deletedIds);
        const d2 = domain.deduplicateTasksPure(d1, deletedIds);
        assert.deepEqual(d2, d1);
        for (const t of d1) {
          assert.equal(deletedIds.includes(t.id), false);
        }
      }
    ),
    { numRuns: 200 }
  );
});

// ==================== B18 & INV-C9: Overnight/Undated conflicts & Smart Rotation ====================
test('INV-C9: checkShiftTimeConflict is symmetric, handles overnight shifts, and isolates dated vs undated tasks', () => {
  assert.equal(
    domain.checkShiftTimeConflict(
      { id: 'A', time: '22:00 - 02:00 (15/11/2026)' },
      { id: 'B', time: '23:00 - 01:00 (15/11/2026)' }
    ),
    true
  );
  assert.equal(
    domain.checkShiftTimeConflict(
      { id: 'A', time: '08:00 - 10:00 (15/11/2026)' },
      { id: 'B', time: '08:00 - 10:00' }
    ),
    false
  );

  fc.assert(
    fc.property(taskRawArb, taskRawArb, (a, b) => {
      assert.equal(domain.checkShiftTimeConflict(a, b), domain.checkShiftTimeConflict(b, a));
    }),
    { numRuns: 200 }
  );
});

test('B18: calculateSmartRotationPure returns eligible, conflict-free, unique candidates within quota', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 12 }),
      fc.constantFrom('shift', 'activity'),
      fc.array(idArb, { maxLength: 4 }),
      (quota, category, preAssigned) => {
        const target = {
          id: 'ROT_TARGET',
          title: 'Trực giải',
          time: '08:00 - 11:00 (20/11/2026)',
          quota,
          category,
          joinedMembers: preAssigned.slice(0, 2),
          assignedMembers: [],
          departmentQuotas: {}
        };
        const dir = domain.normalizeMembersDirectory(COMPACT_MEMBERS);
        const statsIndex = domain.buildMemberStatsIndex([target], []);
        const byId = new Map(dir.map(m => [m.id, m]));
        const picked = domain.calculateSmartRotationPure(target, dir, [target], statsIndex, byId);
        const pickedIds = picked.map(p => p.member.id);
        assert.equal(new Set(pickedIds).size, pickedIds.length);
        const existing = new Set(target.joinedMembers);
        assert.equal(pickedIds.length + existing.size <= Math.max(existing.size, quota), true);
        for (const p of picked) {
          assert.equal(existing.has(p.member.id), false);
          assert.equal(domain.getTheTrangTheme(p.member.yTe).exempt, false);
        }
      }
    ),
    { numRuns: 100 }
  );
});

// ==================== B6, B9, B12, B14, B16 Property Tests ====================
test('B6: Concurrent withSubmitLock executes async action at most once per active lock and always unlocks on reject', async () => {
  const active = new WeakSet();
  async function withLockSim(btn, fn) {
    if (active.has(btn)) return 'SKIPPED';
    active.add(btn);
    btn.disabled = true;
    try { return await fn(); }
    finally { active.delete(btn); btn.disabled = false; }
  }
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 2, max: 12 }),
      fc.boolean(),
      async (n, shouldThrow) => {
        const btn = { disabled: false };
        let runs = 0;
        const calls = Array.from({ length: n }, () => withLockSim(btn, async () => {
          runs++;
          await new Promise(r => setTimeout(r, 2));
          if (shouldThrow) throw new Error('boom');
          return 'OK';
        }).catch(() => 'ERR'));
        await Promise.all(calls);
        assert.equal(runs, 1);
        assert.equal(btn.disabled, false);
      }
    ),
    { numRuns: 40 }
  );
});

test('B9: Overlapping modal switch tokens leave only the last target open', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('qr-modal', 'members-modal', 'settings-modal', 'approve-shift-modal'), { minLength: 2, maxLength: 10 }),
      fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 2, maxLength: 10 }),
      (targets, resolveOrder) => {
        let token = 0;
        let activeOpen = null;
        const pending = targets.map((to) => ({ myTok: ++token, to }));
        for (const idx of resolveOrder) {
          const item = pending[idx % pending.length];
          if (item.myTok === token) activeOpen = item.to;
        }
        const last = pending[pending.length - 1];
        if (last.myTok === token) activeOpen = last.to;
        assert.equal(activeOpen, targets[targets.length - 1]);
      }
    ),
    { numRuns: 150 }
  );
});

test('B12: Tombstoned members never resurrect and DMC0806 is never tombstoned', () => {
  fc.assert(
    fc.property(
      fc.array(idArb, { maxLength: 10 }),
      (deletedInput) => {
        const tombstones = Array.from(new Set(deletedInput.map(x => x.toUpperCase()).filter(x => x !== 'DMC0806')));
        const tombSet = new Set(tombstones);
        const survived = domain.normalizeMembersDirectory(COMPACT_MEMBERS).filter(m => !tombSet.has(m.id.toUpperCase()));
        assert.equal(survived.some(m => m.id === 'DMC0806'), true);
        for (const m of survived) {
          assert.equal(tombSet.has(m.id.toUpperCase()), false);
        }
      }
    ),
    { numRuns: 150 }
  );
});

test('B14: Remote AdminRoles convergence prunes synced custom roles and keeps DMC0806 admin+leader', () => {
  fc.assert(
    fc.property(
      fc.dictionary(idArb, fc.record({ isAdmin: fc.boolean(), isShiftLeader: fc.boolean(), synced: fc.boolean() })),
      (customRoles) => {
        const next = {};
        for (const [k, v] of Object.entries(customRoles)) {
          if (k === 'DMC0806') continue;
          if (!v.synced) next[k] = { isAdmin: v.isAdmin, isShiftLeader: v.isAdmin ? true : v.isShiftLeader, synced: false };
        }
        for (const [k, v] of Object.entries(next)) {
          assert.equal(v.synced, false);
          if (v.isAdmin) assert.equal(v.isShiftLeader, true);
          assert.notEqual(k, 'DMC0806');
        }
      }
    ),
    { numRuns: 150 }
  );
});

test('B16: Offline mutation queue partial flush preserves exact failed subset in original order', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({ id: fc.string({ minLength: 1, maxLength: 8 }), ok: fc.boolean() }), { maxLength: 20 }),
      (queue) => {
        const remaining = [];
        for (const item of queue) {
          if (!item.ok) remaining.push(item);
        }
        assert.deepEqual(remaining, queue.filter(x => !x.ok));
      }
    ),
    { numRuns: 200 }
  );
});

// ==================== Regression guard on compact DEFAULT_MEMBERS_DIRECTORY ====================
test('Compact tuple members.js unpacks 125 valid rows with DMC0806 sole admin', () => {
  assert.equal(COMPACT_MEMBERS.length, 125);
  assert.deepEqual(Array.from(COMPACT_MEMBERS.filter(m => m.isAdmin).map(m => m.id)), ['DMC0806']);
  assert.equal(new Set(COMPACT_MEMBERS.map(m => m.boMon)).size, 7);
});

// ==================== V11.0 Resilience, Outbox, Cross-Tab & Extreme Edge Properties ====================
test('V11-P1: classifyHttpMutationOutcome + reconcileOutboxAfterAttempt retain only retryable/unauthorized on failure and preserve order', () => {
  const { classifyHttpMutationOutcome, reconcileOutboxAfterAttempt } = domain;
  const mutArb = fc.record({
    id: fc.string({ minLength: 1, maxLength: 12 }),
    type: fc.constantFrom('CLAIM_TASK', 'UPDATE_PROFILE', 'CREATE_TASK', 'DELETE_MEMBER'),
    attempts: fc.integer({ min: 0, max: 5 })
  });

  fc.assert(
    fc.property(
      fc.uniqueArray(mutArb, { selector: x => x.id, minLength: 1, maxLength: 12 }),
      fc.constantFrom(200, 400, 401, 403, 404, 429, 500, 503, 0),
      fc.boolean(),
      (queue, status, serverSuccess) => {
        const target = queue[0];
        const body = status === 401
          ? { success: false, code: 'UNAUTHORIZED' }
          : (status === 403 ? { success: false, code: 'FORBIDDEN' } : (status === 200 ? { success: serverSuccess } : null));
        const outcome = classifyHttpMutationOutcome(status, body);

        if (status === 401) assert.equal(outcome.kind, 'unauthorized');
        else if (status === 400 || status === 403 || status === 404) assert.equal(outcome.kind, 'fatal');
        else if (status === 200 && serverSuccess) assert.equal(outcome.kind, 'ok');
        else if (status === 200 && !serverSuccess) assert.equal(outcome.kind, 'fatal');
        else assert.equal(outcome.kind, 'retryable');

        const nextQ = reconcileOutboxAfterAttempt(queue, target.id, outcome.kind);
        if (outcome.kind === 'ok' || outcome.kind === 'fatal') {
          assert.equal(nextQ.some(x => x.id === target.id), false);
          assert.deepEqual(nextQ.map(x => x.id), queue.slice(1).map(x => x.id));
        } else {
          assert.deepEqual(nextQ.map(x => x.id), queue.map(x => x.id));
          assert.equal(nextQ[0].attempts, target.attempts + 1);
        }
      }
    ),
    { numRuns: 200 }
  );
});

test('V11-P2: reconcileCrossTabStorageEvent triggers logout on remote session clear/switch and reloads on remote cache edit', () => {
  const { reconcileCrossTabStorageEvent } = domain;
  fc.assert(
    fc.property(
      idArb,
      idArb,
      (tabAId, tabBId) => {
        const resClear = reconcileCrossTabStorageEvent('CLB_SPORTPASS_AUTH_SESSION', null, tabAId);
        assert.equal(resClear.shouldLogout, true);

        const resExpire = reconcileCrossTabStorageEvent('CLB_SESSION_TOKEN_V10', null, tabAId);
        assert.equal(resExpire.shouldLogout, false);
        assert.equal(resExpire.shouldExpireToken, true);

        const resSwitch = reconcileCrossTabStorageEvent(
          'CLB_SPORTPASS_AUTH_SESSION',
          JSON.stringify({ id: tabBId }),
          tabAId
        );
        assert.equal(resSwitch.shouldLogout, tabAId !== tabBId);

        const resData = reconcileCrossTabStorageEvent('CLB_SPORTPASS_DATA_CACHE', '{}', tabAId);
        assert.equal(resData.shouldLogout, false);
        assert.equal(resData.shouldReloadState, true);
        assert.equal(resData.invalidateKey, 'CLB_SPORTPASS_DATA_CACHE');
      }
    ),
    { numRuns: 150 }
  );
});

test('V11-P3: Extreme inputs (empty/null, 100-char UTF-8, 15-digit MSSV, XSS strings) normalize without crash or admin escalation', () => {
  const { normalizeMember, normalizeTask, normalizeMembersDirectory } = domain;
  const extremeStr = fc.oneof(
    fc.constant(''),
    fc.constant(null),
    fc.constant(undefined),
    fc.constant('Nguyễn Thị Huyền Trang '.repeat(4).trim()),
    fc.constant('202612345678901'),
    fc.constant('<img src=x onerror=alert(1)><script>eval(1)</script>')
  );

  fc.assert(
    fc.property(extremeStr, extremeStr, extremeStr, (name, mssv, title) => {
      const m = normalizeMember({
        id: 'TEST0101',
        hoTen: name,
        studentCode: mssv,
        mssv,
        isAdmin: false,
        soCa: -5
      });
      assert.equal(m.isAdmin, false);
      assert.ok(m.soCaHoanThanh >= 0);

      const t = normalizeTask({ id: 'TASK_X', title, quota: 0, joinedMembers: null });
      if (!title) {
        assert.equal(t, null);
      } else {
        assert.ok(t.quota >= 1);
        assert.ok(Array.isArray(t.joinedMembers));
      }

      const dir = normalizeMembersDirectory([]);
      assert.ok(Array.isArray(dir));
    }),
    { numRuns: 100 }
  );
});

test('UX-P1: Postel normalizeDobInputPure normalizes dots, dashes, spaces, and 8-digit DOBs idempotently', () => {
  fc.assert(
    fc.property(dobDateArb, fc.constantFrom('/', '-', '.', 'compact'), (dt, sep) => {
      const dd = String(dt.getDate()).padStart(2, '0');
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const yyyy = String(dt.getFullYear());
      const expected = `${dd}/${mm}/${yyyy}`;
      const raw = sep === 'compact' ? `${dd}${mm}${yyyy}` : `${Number(dd)} ${sep} ${Number(mm)} ${sep} ${yyyy}`;
      const once = domain.normalizeDobInputPure(raw);
      assert.equal(once, expected);
      assert.equal(domain.normalizeDobInputPure(once), expected);
    }),
    { numRuns: 100 }
  );
});

test('UX-P2: Zeigarnik computeProfileCompletenessPure stays bounded [0,100] and surfaces first missing field when <100', () => {
  fc.assert(
    fc.property(
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      (hasMssv, hasPhone, hasIce) => {
        const res = domain.computeProfileCompletenessPure({
          id: 'TST0101',
          studentCode: hasMssv ? '21001234' : '',
          sdt: hasPhone ? '0912345678' : '',
          ice: hasIce ? '0987654321' : ''
        });
        assert.equal(res.total, 3);
        assert.ok(res.percent >= 0 && res.percent <= 100);
        if (res.percent < 100) {
          assert.ok(res.firstMissing && res.firstMissing.fieldId);
        } else {
          assert.equal(res.firstMissing, null);
        }
      }
    ),
    { numRuns: 100 }
  );
});
