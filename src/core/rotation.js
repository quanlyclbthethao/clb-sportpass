// SportPass V10.0 — Fair Shift Rotation Algorithm & Schedule Conflict Detector (O(T + M))

function hasShiftTimeConflict(memberId, targetTask) {
  return hasShiftTimeConflictPure(memberId, targetTask, currentTasks || []);
}

function calculateSmartRotation(task) {
  return calculateSmartRotationPure(
    task,
    membersDirectory || [],
    currentTasks || [],
    getStatsIndex(),
    membersById
  );
}

function runSmartRotationForTask(taskId) {
  if (!currentUser || !currentUser.isAdmin) {
    showToast('Chỉ Quản trị viên mới được điều phối xoay tua.');
    return;
  }
  const task = (currentTasks || []).find(t => t.id === taskId);
  if (!task) return;
  const picked = calculateSmartRotation(task);
  if (picked.length === 0) {
    showToast('Không còn nhân sự phù hợp (đủ quân số hoặc miễn/trùng lịch).');
    return;
  }
  task.assignedMembers = Array.isArray(task.assignedMembers) ? task.assignedMembers : [];
  for (const item of picked) {
    if (item && item.member && !task.assignedMembers.includes(item.member.id)) {
      task.assignedMembers.push(item.member.id);
    }
  }
  saveLocalState();
  dispatchBackendMutation('CREATE_TASK', task);
  renderDispatchHub();
  showToast(`Đã xoay tua phân bổ ${picked.length} thành viên vào ${task.id}!`);
}
