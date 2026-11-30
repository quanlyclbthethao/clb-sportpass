/**
 * ==============================================================================
 * GOOGLE APPS SCRIPT BACKEND CHO CLB-SPORTPASS (MULTI-SHEET ARCHITECTURE)
 * ==============================================================================
 * Hệ thống sử dụng 7 sheet Ban chuyên môn riêng biệt + 3 sheet nghiệp vụ:
 * 1. Ban Chủ Nhiệm (9 thành viên)
 * 2. Ban Nhân Sự (3 thành viên)
 * 3. Ban Bóng Chuyền (56 thành viên)
 * 4. Ban Bóng Đá Nam (21 thành viên)
 * 5. Ban Bóng Đá Nữ (23 thành viên)
 * 6. Ban Cầu Lông (2 thành viên)
 * 7. Ban Truyền Thông (11 thành viên)
 * + Tasks (Ca trực)
 * + Swaps (Đổi ca)
 * + Leaves (Xin vắng / Chi viện)
 *
 * CẤU TRÚC 8 CỘT CHUẨN XÁC TRONG TỪNG SHEET BAN:
 * Cột 1 (A): Mã ID           ([Initials][DDMM], ví dụ: DMC0806, LDH0912, DDH1011)
 * Cột 2 (B): Họ và Tên       (Nguyễn Văn A)
 * Cột 3 (C): Lớp             (K13.GDTC, K15A.SPTOAN...)
 * Cột 4 (D): Ban chuyên môn  (Ban Chủ Nhiệm, Ban Nhân Sự, Ban Cầu Lông...)
 * Cột 5 (E): Chức vụ         (Chủ nhiệm, Trưởng ban, Phó ban, Thành viên...)
 * Cột 6 (F): Y tế            (Mặc định 'Bình thường' hoặc tiền sử dị ứng, tim mạch)
 * Cột 7 (G): Số điện thoại   (Bảo toàn số 0 ở đầu bằng Text '0xxxxxxxxx)
 * Cột 8 (H): Liên hệ khẩn cấp(SĐT người thân / ICE, bảo toàn số 0 ở đầu)
 *
 * TÍNH NĂNG ĐẶC BIỆT:
 * - Tương thích 100% với file Google Sheet mới do người dùng tạo.
 * - Người dùng có thể tự copy-paste danh sách từng ban vào từng tab tương ứng.
 * - Hoặc chạy hàm `setupMultiSheetDatabase()` để tự động dọn dẹp, tạo 7 ban và nạp
 *   toàn bộ 125 thành viên chuẩn 100% với 1 click duy nhất!
 * - Tự động bảo toàn quyền cán sự (isAdmin, isShiftLeader) và hợp nhất đa nhiệm
 *   khi thành viên kiêm nhiệm nhiều ban khác nhau.
 * ==============================================================================
 */

var DEPARTMENT_SHEETS = [
  'Ban Chủ Nhiệm',
  'Ban Nhân Sự',
  'Ban Bóng Chuyền',
  'Ban Bóng Đá Nam',
  'Ban Bóng Đá Nữ',
  'Ban Cầu Lông',
  'Ban Truyền Thông'
];

var APP_SHEETS = ['Tasks', 'Swaps', 'Leaves', 'AdminRoles', 'DeletedTombstones', 'AuthCredentials', 'ArchivedMembers', 'AuditLogs'];
var DEFAULT_PASS_HASH_HEX = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92';

function sha256HexServer(str) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str || ''), Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < raw.length; i++) {
    out += ('0' + ((raw[i] & 0xff).toString(16))).slice(-2);
  }
  return out;
}

function bytesToHex_(bytes) {
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    out += ('0' + ((bytes[i] & 0xff).toString(16))).slice(-2);
  }
  return out;
}

function getOrInitHmacSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('SP_HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + ':' + sha256HexServer(String(Date.now()) + Math.random());
    props.setProperty('SP_HMAC_SECRET', secret);
  }
  return secret;
}

function b64UrlEncode_(str) {
  return Utilities.base64EncodeWebSafe(Utilities.newBlob(String(str || ''), 'text/plain', 'UTF-8').getBytes()).replace(/=+$/, '');
}

function b64UrlDecode_(b64) {
  var clean = String(b64 || '').replace(/=+$/, '');
  var bytes = Utilities.base64DecodeWebSafe(clean);
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}

function issueSessionToken_(memberId, isAdmin) {
  var nowSec = Math.floor(Date.now() / 1000);
  var expSec = nowSec + (7 * 86400);
  var payload = {
    mid: String(memberId || '').trim(),
    adm: Boolean(isAdmin),
    iat: nowSec,
    exp: expSec
  };
  var enc = b64UrlEncode_(JSON.stringify(payload));
  var sig = bytesToHex_(Utilities.computeHmacSha256Signature(enc, getOrInitHmacSecret_()));
  return { token: enc + '.' + sig, exp: expSec * 1000 };
}

function verifySessionToken_(ss, token) {
  var raw = String(token || '').trim();
  if (!raw || raw.indexOf('.') === -1) return { valid: false, reason: 'MISSING_TOKEN' };
  var parts = raw.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { valid: false, reason: 'BAD_TOKEN' };
  var expectedSig = bytesToHex_(Utilities.computeHmacSha256Signature(parts[0], getOrInitHmacSecret_()));
  if (parts[1] !== expectedSig) return { valid: false, reason: 'BAD_SIGNATURE' };
  var payload = parseJsonSafe(b64UrlDecode_(parts[0]), null);
  if (!payload || !payload.mid || !payload.exp) return { valid: false, reason: 'BAD_PAYLOAD' };
  if (Math.floor(Date.now() / 1000) > Number(payload.exp)) return { valid: false, reason: 'EXPIRED_TOKEN' };
  var mid = String(payload.mid).trim();
  return {
    valid: true,
    memberId: mid,
    isAdmin: isActorAdminServer(ss, mid)
  };
}

function getSyncCacheKey_() {
  var cache = CacheService.getScriptCache();
  var ver = cache.get('SP_SYNC_VER');
  if (!ver) {
    ver = String(Date.now());
    try { cache.put('SP_SYNC_VER', ver, 21600); } catch (e) {}
  }
  return 'SP_SYNC_SNAP_V2_' + ver;
}

function invalidateSyncCache_() {
  try {
    CacheService.getScriptCache().put('SP_SYNC_VER', String(Date.now()) + '_' + Math.floor(Math.random() * 10000), 21600);
  } catch (e) {}
}

function isActorAuthorizedScanner_(ss, actorId) {
  if (isActorAdminServer(ss, actorId)) return true;
  var clean = String(actorId || '').trim().toUpperCase();
  if (!clean) return false;
  var rolesSheet = ss.getSheetByName('AdminRoles');
  if (rolesSheet) {
    var rRows = rolesSheet.getDataRange().getValues();
    for (var ri = 1; ri < rRows.length; ri++) {
      if (String(rRows[ri][0] || '').trim().toUpperCase() === clean) {
        var rAdmin = (rRows[ri][1] === true || String(rRows[ri][1]).toLowerCase() === 'true');
        var rLeader = (rRows[ri][2] === true || String(rRows[ri][2]).toLowerCase() === 'true');
        return rAdmin || rLeader;
      }
    }
  }
  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var sh = ss.getSheetByName(DEPARTMENT_SHEETS[d]);
    if (!sh) continue;
    var rows = sh.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim().toUpperCase() === clean) {
        var cv = String(rows[i][4] || '').toLowerCase();
        if (cv.indexOf('trưởng ban') !== -1 || cv.indexOf('phó ban') !== -1) return true;
      }
    }
  }
  return false;
}

function getAuthCredentialsMap(ss) {
  var map = {};
  try {
    var sheet = ss.getSheetByName('AuthCredentials');
    if (!sheet) return map;
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var mid = String(rows[i][0] || '').trim().toUpperCase();
      var hash = String(rows[i][1] || '').trim().toLowerCase();
      if (mid && hash) map[mid] = hash;
    }
  } catch (e) {}
  return map;
}

function upsertAuthCredential(ss, memberId, passHash) {
  if (!memberId || !passHash) return;
  var cleanId = String(memberId).trim();
  var cleanHash = String(passHash).trim().toLowerCase();
  var sheet = ss.getSheetByName('AuthCredentials');
  if (!sheet) {
    sheet = ss.insertSheet('AuthCredentials');
    sheet.appendRow(['memberId', 'passwordHash', 'updatedAt']);
    sheet.getRange(1, 1, 1, 3).setBackground('#0f172a').setFontColor('#ffffff').setFontWeight('bold');
    sheet.getRange('A:C').setNumberFormat('@');
    sheet.setFrozenRows(1);
  }
  var rows = sheet.getDataRange().getValues();
  var now = new Date().toISOString();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === cleanId.toUpperCase()) {
      sheet.getRange(i + 1, 1, 1, 3).setValues([[cleanId, cleanHash, now]]);
      return;
    }
  }
  sheet.appendRow([cleanId, cleanHash, now]);
}

function removeAuthCredential(ss, memberId) {
  if (!memberId) return;
  var cleanUpper = String(memberId).trim().toUpperCase();
  var sheet = ss.getSheetByName('AuthCredentials');
  if (!sheet) return;
  var rows = sheet.getDataRange().getValues();
  for (var i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0] || '').trim().toUpperCase() === cleanUpper) {
      sheet.deleteRow(i + 1);
    }
  }
}

function isActorAdminServer(ss, actorId) {
  var clean = String(actorId || '').trim().toUpperCase();
  if (!clean) return false;
  if (clean === 'DMC0806') return true;
  var rolesSheet = ss.getSheetByName('AdminRoles');
  if (!rolesSheet) return false;
  var rows = rolesSheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === clean) {
      var val = rows[i][1];
      return (val === true || String(val).toLowerCase() === 'true');
    }
  }
  return false;
}



function doGet(e) {
  return handleRequest(e);
}

function doPost(e) {
  return handleRequest(e);
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function handleRequest(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var postData = null;
  if (e && e.postData && e.postData.contents) {
    try {
      postData = JSON.parse(e.postData.contents);
    } catch(err) {}
  }
  if (postData) {
    for (var key in postData) {
      if (params[key] === undefined) params[key] = postData[key];
    }
  }

  var action = params.action || '';
  var responseData = { success: false, message: 'Hành động không hợp lệ: ' + action };

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'publicTaskPing') {
      var tasksPing = getTasksList(ss);
      var latest = null;
      for (var ti = tasksPing.length - 1; ti >= 0; ti--) {
        if (tasksPing[ti] && !/^(MUT_TASK_|TASK_TEST_WITHDRAW_|TASK_ROTATION_)/.test(String(tasksPing[ti].id || ''))) {
          latest = tasksPing[ti];
          break;
        }
      }
      return createJsonResponse({
        success: true,
        latestTaskId: latest ? latest.id : '',
        latestTaskTitle: latest ? latest.title : ''
      });
    }

    if (action === 'login') {
      var rawIdent = String(params.identifier || '').trim();
      var identifier = rawIdent.toLowerCase();
      var suppliedHash = String(params.passwordHash || '').trim().toLowerCase();
      if (!identifier) {
        return createJsonResponse({ success: false, message: 'Vui lòng nhập Mã ID, MSSV hoặc Số điện thoại' });
      }
      if (!suppliedHash) {
        return createJsonResponse({ success: false, code: 'PASSWORD_REQUIRED', message: 'Vui lòng nhập mật khẩu.' });
      }
      var allMembers = (getOrBuildSyncSnapshot_(ss).membersList || []);
      var foundMember = null;
      var hasLetters = /[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF]/.test(rawIdent);
      var cleanIdentPhone = !hasLetters ? cleanPhone(rawIdent) : '';
      var byIdMatch = null, byCodeMatch = null, byPhoneMatch = null, byNameMatch = null;

      for (var i = 0; i < allMembers.length; i++) {
        var m = allMembers[i];
        var mId = String(m.id || '').trim().toLowerCase();
        var mSdt = cleanPhone(m.sdt || '');
        var mName = String(m.hoTen || '').trim().toLowerCase();
        var mMssv = String(m.studentCode || '').trim().toLowerCase();
        if (!byIdMatch && mId === identifier) byIdMatch = m;
        if (!byCodeMatch && mMssv && mMssv === identifier) byCodeMatch = m;
        if (!byPhoneMatch && cleanIdentPhone.length >= 9 && mSdt && mSdt === cleanIdentPhone) byPhoneMatch = m;
        if (!byNameMatch && mName === identifier) byNameMatch = m;
      }

      var chosen = byIdMatch || byCodeMatch || byPhoneMatch || byNameMatch;
      if (!chosen) {
        return createJsonResponse({ success: false, message: 'Không tìm thấy thành viên: ' + rawIdent });
      }
      foundMember = JSON.parse(JSON.stringify(chosen));
      var authMap = getAuthCredentialsMap(ss);
      var expectedHash = authMap[String(foundMember.id || '').toUpperCase()] || DEFAULT_PASS_HASH_HEX;
      if (suppliedHash !== expectedHash) {
        return createJsonResponse({ success: false, code: 'WRONG_PASSWORD', message: 'Mật khẩu chưa chính xác.' });
      }
      var tok = issueSessionToken_(foundMember.id, foundMember.isAdmin);
      return createJsonResponse({
        success: true,
        member: foundMember,
        sessionToken: tok.token,
        tokenExp: tok.exp
      });
    }

    if (action === 'registerMember') {
      var mObj = params.member ? parseJsonSafe(params.member, null) : params;
      responseData = withScriptLock_(function() {
        return handleAddOrRegisterMember(ss, mObj, 'register', '');
      });
      if (responseData && responseData.success && responseData.member) {
        invalidateSyncCache_();
        var regTok = issueSessionToken_(responseData.member.id, false);
        responseData.sessionToken = regTok.token;
        responseData.tokenExp = regTok.exp;
      }
      return createJsonResponse(responseData);
    }

    // Mọi thao tác còn lại yêu cầu HMAC Session Token hợp lệ
    var actor = verifySessionToken_(ss, params.sessionToken || params.token || '');
    if (!actor.valid) {
      return createJsonResponse({
        success: false,
        code: 'UNAUTHORIZED',
        message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.'
      });
    }

    if (action === 'syncAll') {
      responseData = buildSyncResponse_(ss, actor.memberId);
    } else if (action === 'batchMutate') {
      var mutList = parseJsonSafe(params.mutations, []);
      if (!Array.isArray(mutList)) mutList = [];
      responseData = withScriptLock_(function() {
        var results = [];
        for (var mi = 0; mi < mutList.length; mi++) {
          var item = mutList[mi];
          if (!item || !item.action) continue;
          var r = dispatchVerifiedAction_(ss, String(item.action), item.params || {}, actor);
          results.push({ id: item.id || '', action: item.action, result: r });
        }
        invalidateSyncCache_();
        return { success: true, results: results };
      });
    } else {
      responseData = withScriptLock_(function() {
        var res = dispatchVerifiedAction_(ss, action, params, actor);
        if (res && res.success) invalidateSyncCache_();
        return res;
      });
    }
  } catch(error) {
    responseData = { success: false, message: 'Lỗi máy chủ: ' + error.toString() };
  }

  return createJsonResponse(responseData);
}

function cachePutChunked_(cache, key, str, ttlSec) {
  if (!str) return;
  var CHUNK = 80000;
  var n = Math.ceil(str.length / CHUNK);
  if (n <= 0 || n > 10) return;
  var payload = {};
  payload[key + '__N'] = String(n);
  for (var i = 0; i < n; i++) {
    payload[key + '__' + i] = str.substring(i * CHUNK, (i + 1) * CHUNK);
  }
  cache.putAll(payload, ttlSec);
}

function cacheGetChunked_(cache, key) {
  var probeKeys = [key + '__N', key + '__0', key + '__1', key + '__2', key + '__3'];
  var map = cache.getAll(probeKeys);
  var countRaw = map[key + '__N'];
  if (!countRaw) return null;
  var n = parseInt(countRaw, 10);
  if (!n || n <= 0 || n > 10) return null;
  if (n > 4) {
    var extraKeys = [];
    for (var j = 4; j < n; j++) extraKeys.push(key + '__' + j);
    var extraMap = cache.getAll(extraKeys);
    for (var k in extraMap) map[k] = extraMap[k];
  }
  var parts = [];
  for (var i = 0; i < n; i++) {
    var chunk = map[key + '__' + i];
    if (typeof chunk !== 'string') return null;
    parts.push(chunk);
  }
  return parts.join('');
}

function getOrBuildSyncSnapshot_(ss) {
  var cache = CacheService.getScriptCache();
  var cacheKey = getSyncCacheKey_();
  var snapshot = null;
  try {
    var cachedStr = cacheGetChunked_(cache, cacheKey);
    if (cachedStr) snapshot = JSON.parse(cachedStr);
  } catch (e) {}

  if (!snapshot) {
    var taskSheet = ss.getSheetByName('Tasks');
    var rawTaskRows = taskSheet ? taskSheet.getDataRange().getValues() : null;
    var tombstones = getDeletedTombstones(ss);
    var membersList = getAllMembersFromDepartments(ss, rawTaskRows, tombstones);
    var tasksList = getTasksList(ss, rawTaskRows);
    var swapsList = getSwapsList(ss);
    var leavesList = getLeavesList(ss);
    snapshot = {
      membersList: membersList,
      tasks: tasksList,
      swaps: swapsList,
      leaves: leavesList,
      deletedTaskIds: tombstones.taskIds,
      deletedMemberIds: tombstones.memberIds
    };
    try {
      cachePutChunked_(cache, cacheKey, JSON.stringify(snapshot), 20);
    } catch (e) {}
  }
  return snapshot;
}

function buildSyncResponse_(ss, actorMemberId) {
  var snapshot = getOrBuildSyncSnapshot_(ss);

  var currentMember = null;
  var mList = snapshot.membersList || [];
  var targetUpper = String(actorMemberId || '').trim().toUpperCase();
  for (var k = 0; k < mList.length; k++) {
    if (String(mList[k].id || '').trim().toUpperCase() === targetUpper) {
      currentMember = JSON.parse(JSON.stringify(mList[k]));
      break;
    }
  }

  return {
    success: true,
    member: currentMember,
    membersList: mList,
    tasks: snapshot.tasks || [],
    swaps: snapshot.swaps || [],
    leaves: snapshot.leaves || [],
    deletedTaskIds: snapshot.deletedTaskIds || [],
    deletedMemberIds: snapshot.deletedMemberIds || []
  };
}

function dispatchVerifiedAction_(ss, action, params, actor) {
  var denyAdmin = { success: false, code: 'FORBIDDEN', message: 'Chỉ Quản trị viên mới được thực hiện thao tác này.' };
  if (action === 'claimTask') {
    var targetClaimId = (actor.isAdmin && params.memberId) ? params.memberId : actor.memberId;
    return handleClaimTask(ss, params.taskId, targetClaimId, params.waitlist === 'true' || params.waitlist === true);
  }
  if (action === 'withdrawTask') {
    var targetWithdrawId = (actor.isAdmin && params.memberId) ? params.memberId : actor.memberId;
    return handleWithdrawTask(ss, params.taskId, targetWithdrawId, params.reason || '');
  }
  if (action === 'checkinMember') {
    if (!isActorAuthorizedScanner_(ss, actor.memberId)) {
      return { success: false, code: 'FORBIDDEN', message: 'Chỉ Ban Chủ Nhiệm hoặc Trưởng/Phó ban mới được điểm danh.' };
    }
    return handleCheckinMember(ss, params.taskId, params.memberId, actor.memberId);
  }
  if (action === 'createTask') {
    if (!actor.isAdmin) return denyAdmin;
    var taskObj = params.task ? parseJsonSafe(params.task, null) : params;
    return handleCreateTask(ss, taskObj);
  }
  if (action === 'deleteTask') {
    if (!actor.isAdmin) return denyAdmin;
    return handleDeleteTask(ss, params.taskId);
  }
  if (action === 'createSwap') {
    var swapObj = params.swap ? parseJsonSafe(params.swap, null) : params;
    if (swapObj && !actor.isAdmin) swapObj.fromId = actor.memberId;
    return handleCreateSwap(ss, swapObj);
  }
  if (action === 'createLeave') {
    var leaveObj = params.leave ? parseJsonSafe(params.leave, null) : params;
    if (leaveObj && !actor.isAdmin) leaveObj.memberId = actor.memberId;
    return handleCreateLeave(ss, leaveObj);
  }
  if (action === 'resolveSwap') {
    return handleResolveSwap(ss, params.swapId || params.id, params.status, actor.memberId);
  }
  if (action === 'resolveLeave') {
    return handleResolveLeave(ss, params.leaveId || params.id, params.status, actor.memberId);
  }
  if (action === 'updateProfile') {
    var targetProfId = (actor.isAdmin && params.memberId) ? params.memberId : actor.memberId;
    return handleUpdateProfile(
      ss,
      targetProfId,
      params.lop,
      params.sdt,
      params.ice,
      params.yTe,
      params.hoTen,
      params.studentCode,
      params.chucVu,
      params.boMon,
      actor.isAdmin ? actor.memberId : ''
    );
  }
  if (action === 'updateMemberRole') {
    if (!actor.isAdmin) return denyAdmin;
    var isAdmin = params.isAdmin === 'true' || params.isAdmin === true;
    var isShiftLeader = params.isShiftLeader === 'true' || params.isShiftLeader === true;
    return handleUpdateMemberRole(ss, params.memberId, isAdmin, isShiftLeader, actor.memberId);
  }
  if (action === 'adjustMemberShifts') {
    if (!actor.isAdmin) return denyAdmin;
    return handleAdjustMemberShifts(ss, params.memberId, Number(params.delta) || 0, params.reason || '', actor.memberId, params.metric || 'shift');
  }
  if (action === 'addMember') {
    if (!actor.isAdmin) return denyAdmin;
    var mObj = params.member ? parseJsonSafe(params.member, null) : params;
    return handleAddOrRegisterMember(ss, mObj, 'add', actor.memberId);
  }
  if (action === 'deleteMember') {
    if (!actor.isAdmin) return denyAdmin;
    return handleDeleteMember(ss, params.memberId, actor.memberId);
  }
  if (action === 'updatePassword') {
    var targetPassId = (actor.isAdmin && params.memberId) ? params.memberId : actor.memberId;
    return handleUpdatePassword(ss, targetPassId, params.oldPasswordHash, params.newPasswordHash);
  }
  if (action === 'cleanupTestTasks') {
    if (!actor.isAdmin) return denyAdmin;
    return handleCleanupTestTasks(ss);
  }
  return { success: false, message: 'Hành động không hợp lệ: ' + action };
}

/**
 * Đọc tất cả thành viên từ 7 Sheet Ban chuyên môn (Khớp 100% cấu trúc 8 cột mới)
 * Cột 1: Mã ID
 * Cột 2: Họ và Tên
 * Cột 3: Lớp
 * Cột 4: Ban chuyên môn
 * Cột 5: Chức vụ
 * Cột 6: Y tế
 * Cột 7: Số điện thoại
 * Cột 8: Liên hệ khẩn cấp
 */
function getAllMembersFromDepartments(ss, optTaskRows, optTombstones) {
  var membersMap = {};
  var order = [];
  var tombstones = optTombstones || getDeletedTombstones(ss);
  var deletedMemberMap = {};
  for (var di = 0; di < (tombstones.memberIds || []).length; di++) {
    deletedMemberMap[String(tombstones.memberIds[di]).toUpperCase()] = true;
  }
  var authMap = getAuthCredentialsMap(ss);

  // Đọc danh sách ca trực (tái dùng nếu đã đọc ở syncAll) để tính số ca hoàn thành
  var taskShiftCheckins = {};
  var taskActivityCheckins = {};
  try {
    var tRows = optTaskRows || (ss.getSheetByName('Tasks') ? ss.getSheetByName('Tasks').getDataRange().getValues() : null);
    if (tRows && tRows.length > 1) {
      var checkColIdx = tRows[0].indexOf('checkedInMembers');
      var catColIdx = tRows[0].indexOf('category');
      if (checkColIdx !== -1) {
        for (var tr = 1; tr < tRows.length; tr++) {
          var isAct = catColIdx !== -1 && String(tRows[tr][catColIdx] || '').trim() === 'activity';
          var cList = parseJsonSafe(tRows[tr][checkColIdx], []);
          for (var ci = 0; ci < cList.length; ci++) {
            var cId = String(cList[ci]).trim();
            if (isAct) taskActivityCheckins[cId] = (taskActivityCheckins[cId] || 0) + 1;
            else taskShiftCheckins[cId] = (taskShiftCheckins[cId] || 0) + 1;
          }
        }
      }
    }
  } catch(tErr) {}

  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var deptName = DEPARTMENT_SHEETS[d];
    var sheet = ss.getSheetByName(deptName);
    if (!sheet) continue;

    var rows = sheet.getDataRange().getValues();
    if (rows.length <= 1) continue;

    // Header ở dòng 1: ['Mã ID', 'Họ và Tên', 'Lớp', 'Ban chuyên môn', 'Chức vụ', 'Y tế', 'Số điện thoại', 'Liên hệ khẩn cấp']
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var id = String(r[0] || '').trim();
      var hoTen = String(r[1] || '').trim();
      if (!hoTen && !id) continue;

      var lop = String(r[2] || '').trim();
      var boMon = String(r[3] || deptName).trim();
      var chucVu = String(r[4] || 'Thành viên').trim();
      var yTe = String(r[5] || 'Bình thường').trim();
      var sdt = cleanPhone(r[6]);
      var ice = cleanPhone(r[7]) || sdt;
      var hasCol9 = (r.length > 8 && r[8] !== '' && r[8] !== null && r[8] !== undefined && !isNaN(Number(r[8])));
      var hasCol10 = (r.length > 9 && r[9] !== '' && r[9] !== null && r[9] !== undefined && !isNaN(Number(r[9])));
      var soCa = hasCol9 ? Math.max(0, Number(r[8])) : 0;
      var soCaSinhHoat = hasCol10 ? Math.max(0, Number(r[9])) : 0;
      var studentCode = (r.length > 10 && String(r[10] || '').trim()) ? String(r[10]).trim() : '';

      var effectiveId = id || generateMemberIdFromInfo(hoTen, '');
      if (deletedMemberMap[String(effectiveId).toUpperCase()]) continue;
      if (studentCode && studentCode.toUpperCase() === effectiveId.toUpperCase()) studentCode = '';
      var cvLower = chucVu.toLowerCase();
      var bmLower = boMon.toLowerCase();

      // Quyền Admin mặc định duy nhất: CHỈ CÓ DUY NHẤT Đỗ Mạnh Cường (DMC0806)
      var isAdmin = (effectiveId === 'DMC0806');

      var isShiftLeader = isAdmin || 
                          cvLower.indexOf('trưởng ban') !== -1 || 
                          cvLower.indexOf('phó ban') !== -1;

      if (!membersMap[effectiveId]) {
        var initialDone = hasCol9 ? soCa : (taskShiftCheckins[effectiveId] || 0);
        var initialAct = hasCol10 ? soCaSinhHoat : (taskActivityCheckins[effectiveId] || 0);
        var storedPassHash = authMap[String(effectiveId).toUpperCase()] || '';
        membersMap[effectiveId] = {
          id: effectiveId,
          hoTen: hoTen,
          lop: lop,
          boMon: boMon || deptName,
          chucVu: chucVu,
          yTe: yTe || 'Bình thường',
          sdt: sdt,
          ice: ice,
          mssv: studentCode,
          studentCode: studentCode,
          hasCustomPassword: Boolean(storedPassHash && storedPassHash !== DEFAULT_PASS_HASH_HEX),
          donVi: 'Trường Đại học Hải Dương',
          soCa: initialDone,
          soCaHoanThanh: initialDone,
          soCaSinhHoat: initialAct,
          _hasCol9: hasCol9,
          _hasCol10: hasCol10,
          status: 'Sẵn sàng',
          theTrang: 'Khỏe mạnh (100% Sẵn sàng)',
          avatar: '',
          isAdmin: isAdmin,
          isShiftLeader: isShiftLeader,
          cacBan: [deptName]
        };
        order.push(effectiveId);
      } else {
        var existing = membersMap[effectiveId];
        if (existing.cacBan.indexOf(deptName) === -1) {
          existing.cacBan.push(deptName);
        }
        // Hợp nhất quyền hạn cán sự đa ban: luôn nâng cấp lên quyền cao nhất
        if (isAdmin && !existing.isAdmin) {
          existing.isAdmin = true;
          existing.isShiftLeader = true;
          existing.chucVu = chucVu;
          existing.boMon = boMon || deptName;
        } else if (isShiftLeader && !existing.isShiftLeader) {
          existing.isShiftLeader = true;
          existing.chucVu = chucVu;
          existing.boMon = boMon || deptName;
        } else if (existing.chucVu.toLowerCase() === 'thành viên' && cvLower !== 'thành viên') {
          existing.chucVu = chucVu;
          existing.boMon = boMon || deptName;
        }

        // Cập nhật SĐT và ICE nếu bản ghi trước đó để trống
        if (!existing.sdt && sdt) existing.sdt = sdt;
        if ((!existing.ice || existing.ice === existing.sdt) && ice) existing.ice = ice;
        if ((!existing.yTe || existing.yTe === 'Bình thường') && yTe && yTe !== 'Bình thường') existing.yTe = yTe;
        if (studentCode && !existing.studentCode) {
          existing.studentCode = studentCode;
          existing.mssv = studentCode;
        }
        if (hasCol9 && (!existing._hasCol9 || soCa > existing.soCaHoanThanh)) {
          existing.soCa = soCa;
          existing.soCaHoanThanh = soCa;
          existing._hasCol9 = true;
        }
        if (hasCol10 && (!existing._hasCol10 || soCaSinhHoat > existing.soCaSinhHoat)) {
          existing.soCaSinhHoat = soCaSinhHoat;
          existing._hasCol10 = true;
        }
      }
    }
  }

  // Hợp nhất quyền hạn quản trị tùy chỉnh từ Sheet AdminRoles (nếu có)
  var adminRolesSheet = ss.getSheetByName('AdminRoles');
  if (adminRolesSheet) {
    try {
      var rRows = adminRolesSheet.getDataRange().getValues();
      for (var ri = 1; ri < rRows.length; ri++) {
        var rId = String(rRows[ri][0] || '').trim();
        var rIsAdmin = rRows[ri][1];
        var rIsLeader = rRows[ri][2];
        if (rId && membersMap[rId]) {
          // Bảo vệ bất biến: DMC0806 luôn luôn là Admin mặc định
          if (rId === 'DMC0806') {
            membersMap[rId].isAdmin = true;
            membersMap[rId].isShiftLeader = true;
          } else {
            membersMap[rId].isAdmin = (rIsAdmin === true || String(rIsAdmin).toLowerCase() === 'true');
            membersMap[rId].isShiftLeader = membersMap[rId].isAdmin || (rIsLeader === true || String(rIsLeader).toLowerCase() === 'true');
          }
        }
      }
    } catch(rErr) {}
  }

  var mergedList = [];
  for (var k = 0; k < order.length; k++) {
    var item = membersMap[order[k]];
    delete item._hasCol9;
    delete item._hasCol10;
    mergedList.push(item);
  }
  return mergedList;
}

/**
 * Chuẩn hóa số điện thoại, bảo toàn số 0 ở đầu
 */
function cleanPhone(val) {
  if (!val) return '';
  var s = String(val).trim().replace(/[^0-9]/g, '');
  while (s.indexOf('84') === 0 && s.length >= 11) {
    s = s.substring(2);
    while (s.length > 9 && s.indexOf('0') === 0) s = s.substring(1);
    s = '0' + s;
  }
  while (s.indexOf('00') === 0 && s.length >= 11) s = s.substring(1);
  if (s.indexOf('0') !== 0 && s.length === 9) s = '0' + s;
  return s;
}

function parseJsonSafe(str, defaultVal) {
  if (!str) return defaultVal;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(str);
  } catch(e) {
    return defaultVal;
  }
}

/**
 * Tự động tạo Mã ID chuẩn [Initials][DDMM] từ Họ tên và Ngày sinh nếu cần
 */
function generateMemberIdFromInfo(name, dob) {
  if (!name) return '';
  var s = String(name).trim();
  s = s.replace(/Đ/g, 'D').replace(/đ/g, 'd');
  try {
    s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch(e) {}
  var words = s.split(/\s+/);
  var initials = '';
  for (var i = 0; i < words.length; i++) {
    if (words[i]) initials += words[i].charAt(0).toUpperCase();
  }
  
  var ddmm = '0101';
  if (dob instanceof Date) {
    ddmm = Utilities.formatDate(dob, 'Asia/Ho_Chi_Minh', 'ddMM');
  } else if (dob) {
    var m = String(dob).match(/(\d{1,2})[\/\-](\d{1,2})/);
    if (m) {
      var day = parseInt(m[1], 10);
      var month = parseInt(m[2], 10);
      ddmm = (day < 10 ? '0' + day : day) + '' + (month < 10 ? '0' + month : month);
    }
  }
  return initials + ddmm;
}

/**
 * Lấy danh sách Ca Trực
 */
function mergeUniqueArr_(a, b) {
  var seen = {};
  var out = [];
  var lists = [a || [], b || []];
  for (var li = 0; li < lists.length; li++) {
    for (var i = 0; i < lists[li].length; i++) {
      var v = String(lists[li][i] || '').trim();
      if (v && !seen[v]) {
        seen[v] = true;
        out.push(v);
      }
    }
  }
  return out;
}

function getTasksList(ss, optRows) {
  var rows = optRows;
  if (!rows) {
    var sheet = ss.getSheetByName('Tasks');
    if (!sheet) return [];
    rows = sheet.getDataRange().getValues();
  }
  if (!rows || rows.length <= 1) return [];
  var headers = rows[0];
  var tasks = [];
  var bySemKey = {};
  var seenIds = {};
  for (var i = 1; i < rows.length; i++) {
    var t = rowToObject(headers, rows[i]);
    if (!t) continue;
    var tid = String(t.id || '').trim();
    t.quota = Math.max(1, Number(t.quota) || 4);
    t.joinedMembers = parseJsonSafe(t.joinedMembers, []);
    t.assignedMembers = parseJsonSafe(t.assignedMembers, []);
    t.waitlist = parseJsonSafe(t.waitlist, []);
    t.checkedInMembers = parseJsonSafe(t.checkedInMembers, []);
    t.checkinLogs = parseJsonSafe(t.checkinLogs, []);
    t.departmentQuotas = parseJsonSafe(t.departmentQuotas, {});
    t.category = (String(t.category || '').trim() === 'activity') ? 'activity' : 'shift';

    var semKey = (String(t.title || '').trim().toLowerCase()) + '|' + (String(t.time || '').trim().toLowerCase()) + '|' + (String(t.location || '').trim().toLowerCase());
    var dup = (tid && seenIds[tid]) || (semKey && bySemKey[semKey]);
    if (dup) {
      dup.joinedMembers = mergeUniqueArr_(dup.joinedMembers, t.joinedMembers);
      dup.assignedMembers = mergeUniqueArr_(dup.assignedMembers, t.assignedMembers);
      dup.waitlist = mergeUniqueArr_(dup.waitlist, t.waitlist);
      dup.checkedInMembers = mergeUniqueArr_(dup.checkedInMembers, t.checkedInMembers);
      if (t.checkinLogs.length > dup.checkinLogs.length) dup.checkinLogs = t.checkinLogs;
      dup.quota = Math.max(dup.quota, t.quota);
      continue;
    }
    if (tid) seenIds[tid] = t;
    if (semKey) bySemKey[semKey] = t;
    tasks.push(t);
  }
  return tasks;
}

/**
 * Lấy danh sách Đổi / Rút Ca
 */
function isSwapPollutantRow_(rowObj) {
  if (!rowObj || !rowObj.id) return true;
  if (String(rowObj.taskId || '').trim() === 'SHIFT_ADJUST') return true;
  if (String(rowObj.id || '').indexOf('ADJUST_') === 0) return true;
  if (String(rowObj.status || '').indexOf('Đã rút ca') === 0) return true;
  return false;
}

function getSwapsList(ss) {
  var sheet = ss.getSheetByName('Swaps');
  if (!sheet) return [];
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var headers = rows[0];
  var swaps = [];
  for (var i = 1; i < rows.length; i++) {
    var obj = rowToObject(headers, rows[i]);
    if (isSwapPollutantRow_(obj)) continue;
    swaps.push(obj);
  }
  return swaps;
}

function appendAuditLog_(ss, logType, taskId, memberId, actorId, detail) {
  var info = ensureAppSheetWithHeaders_(
    ss,
    'AuditLogs',
    ['id', 'type', 'taskId', 'memberId', 'actorId', 'detail', 'createdAt'],
    '#334155'
  );
  info.sheet.appendRow([
    'LOG_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    String(logType || 'SYSTEM'),
    String(taskId || ''),
    String(memberId || ''),
    String(actorId || ''),
    String(detail || ''),
    new Date().toISOString()
  ]);
  try {
    if (!info.sheet.isSheetHidden()) info.sheet.hideSheet();
  } catch (e) {}
}

function handleCleanupTestTasks(ss) {
  var removedTasks = [];
  var remainingTasks = 0;
  var testTitleRe = /\b(test|e2e|demo|audit|sample|smoke)\b|kiểm thử/i;
  var taskSheet = ss.getSheetByName('Tasks');
  if (taskSheet && taskSheet.getLastRow() > 1) {
    var tRows = taskSheet.getDataRange().getValues();
    var headers = tRows[0].map(function(h) { return String(h || '').trim(); });
    var idCol = headers.indexOf('id');
    var titleCol = headers.indexOf('title');
    var timeCol = headers.indexOf('time');
    var locCol = headers.indexOf('location');
    var joinedCol = headers.indexOf('joinedMembers');
    var assignedCol = headers.indexOf('assignedMembers');
    var checkCol = headers.indexOf('checkedInMembers');

    var seenKeys = {};
    var rowsToDelete = [];
    for (var i = 1; i < tRows.length; i++) {
      var r = tRows[i];
      var tid = idCol !== -1 ? String(r[idCol] || '').trim() : '';
      var title = titleCol !== -1 ? String(r[titleCol] || '').trim() : '';
      var timeStr = timeCol !== -1 ? String(r[timeCol] || '').trim() : '';
      var locStr = locCol !== -1 ? String(r[locCol] || '').trim() : '';
      var jLen = joinedCol !== -1 ? parseJsonSafe(r[joinedCol], []).length : 0;
      var aLen = assignedCol !== -1 ? parseJsonSafe(r[assignedCol], []).length : 0;
      var cLen = checkCol !== -1 ? parseJsonSafe(r[checkCol], []).length : 0;
      var score = (cLen * 10) + jLen + aLen;

      if (!tid || testTitleRe.test(title)) {
        rowsToDelete.push({ rowNum: i + 1, id: tid });
        continue;
      }

      var dedupKey = title.toLowerCase() + '|' + timeStr.toLowerCase() + '|' + locStr.toLowerCase();
      if (seenKeys[dedupKey]) {
        var prev = seenKeys[dedupKey];
        if (score > prev.score) {
          rowsToDelete.push({ rowNum: prev.rowNum, id: prev.id });
          seenKeys[dedupKey] = { rowNum: i + 1, id: tid, score: score };
        } else {
          rowsToDelete.push({ rowNum: i + 1, id: tid });
        }
      } else {
        seenKeys[dedupKey] = { rowNum: i + 1, id: tid, score: score };
      }
    }

    rowsToDelete.sort(function(a, b) { return b.rowNum - a.rowNum; });
    for (var d = 0; d < rowsToDelete.length; d++) {
      taskSheet.deleteRow(rowsToDelete[d].rowNum);
      if (rowsToDelete[d].id) {
        removedTasks.push(rowsToDelete[d].id);
        recordDeletedTombstone(ss, rowsToDelete[d].id, 'task');
      }
    }
    remainingTasks = Math.max(0, taskSheet.getLastRow() - 1);
  }

  var cleanedSwapLogs = 0;
  var swapsSheet = ss.getSheetByName('Swaps');
  if (swapsSheet && swapsSheet.getLastRow() > 1) {
    var sRows = swapsSheet.getDataRange().getValues();
    var sHeaders = sRows[0].map(function(h) { return String(h || '').trim(); });
    for (var si = sRows.length - 1; si >= 1; si--) {
      var sObj = rowToObject(sHeaders, sRows[si]);
      if (isSwapPollutantRow_(sObj)) {
        if (sObj && (sObj.id || sObj.taskId)) {
          appendAuditLog_(
            ss,
            String(sObj.taskId || '') === 'SHIFT_ADJUST' ? 'SHIFT_ADJUST' : 'LEGACY_SWAP_LOG',
            String(sObj.taskId || ''),
            String(sObj.fromId || ''),
            String(sObj.toId || 'SYSTEM'),
            String(sObj.reason || sObj.status || sObj.currentShift || '')
          );
        }
        swapsSheet.deleteRow(si + 1);
        cleanedSwapLogs++;
      }
    }
  }

  SpreadsheetApp.flush();
  return {
    success: true,
    removedTasks: removedTasks,
    remainingTasks: remainingTasks,
    cleanedSwapLogs: cleanedSwapLogs
  };
}

/**
 * Lấy danh sách Xin Vắng / Chi Viện
 */
function getLeavesList(ss) {
  var sheet = ss.getSheetByName('Leaves');
  if (!sheet) return [];
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var headers = rows[0];
  var leaves = [];
  for (var i = 1; i < rows.length; i++) {
    var l = rowToObject(headers, rows[i]);
    if (!l || !l.id) continue;
    l.urgent = (l.urgent === true || String(l.urgent || '').toLowerCase() === 'true');
    leaves.push(l);
  }
  return leaves;
}

function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    return fn();
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function ensureAppSheetWithHeaders_(ss, sheetName, requiredHeaders, bgColor) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow(requiredHeaders);
    sheet.getRange(1, 1, 1, requiredHeaders.length).setBackground(bgColor || '#0f172a').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    return { sheet: sheet, headers: requiredHeaders.slice() };
  }
  var lastCol = Math.max(1, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim(); });
  for (var i = 0; i < requiredHeaders.length; i++) {
    if (headers.indexOf(requiredHeaders[i]) === -1) {
      headers.push(requiredHeaders[i]);
      sheet.getRange(1, headers.length).setValue(requiredHeaders[i]).setBackground(bgColor || '#0f172a').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
    }
  }
  return { sheet: sheet, headers: headers };
}

function upsertRequestRowByMap_(sheet, headers, idValue, rowMap) {
  var idCol = headers.indexOf('id');
  if (idCol === -1) idCol = 0;
  var rows = sheet.getDataRange().getValues();
  var rowIndex = -1;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idCol] || '').trim() === String(idValue).trim()) {
      rowIndex = i + 1;
      break;
    }
  }
  var rowData = [];
  for (var h = 0; h < headers.length; h++) {
    var hk = headers[h];
    rowData.push(rowMap[hk] !== undefined ? rowMap[hk] : '');
  }
  if (rowIndex !== -1) {
    sheet.getRange(rowIndex, 1, 1, rowData.length).setValues([rowData]);
  } else {
    sheet.appendRow(rowData);
  }
  SpreadsheetApp.flush();
}

function handleCreateSwap(ss, swapObj) {
  if (!swapObj || !swapObj.taskId) return { success: false, message: 'Thiếu thông tin đơn đổi ca.' };
  var reqHeaders = ['id', 'taskId', 'taskTitle', 'fromId', 'fromName', 'fromClass', 'toId', 'toName', 'currentShift', 'reason', 'type', 'status', 'createdAt', 'resolvedBy', 'resolvedAt'];
  var info = ensureAppSheetWithHeaders_(ss, 'Swaps', reqHeaders, '#78350f');
  var id = String(swapObj.id || ('SWAP_' + Date.now())).trim();
  var fromId = String(swapObj.fromId || swapObj.fromMemberId || '').trim();
  var fromName = String(swapObj.fromName || swapObj.fromMemberName || fromId).trim();
  var toId = String(swapObj.toId || swapObj.toMemberId || 'CA_DIEU_PHOI').trim();
  var rowMap = {
    id: id,
    taskId: String(swapObj.taskId || '').trim(),
    taskTitle: String(swapObj.taskTitle || swapObj.currentShift || '').trim(),
    fromId: fromId,
    fromMemberId: fromId,
    fromName: fromName,
    fromMemberName: fromName,
    fromClass: String(swapObj.fromClass || '').trim(),
    toId: toId,
    toMemberId: toId,
    toName: String(swapObj.toName || '').trim(),
    currentShift: String(swapObj.currentShift || swapObj.taskTitle || '').trim(),
    reason: String(swapObj.reason || '').trim(),
    type: String(swapObj.type || (toId.indexOf('CA_') === 0 ? 'transfer' : 'swap')).trim(),
    status: String(swapObj.status || 'pending').trim(),
    createdAt: String(swapObj.createdAt || new Date().toISOString()).trim(),
    resolvedBy: '',
    resolvedAt: ''
  };
  upsertRequestRowByMap_(info.sheet, info.headers, id, rowMap);
  return { success: true, message: 'Đã lưu đơn đổi ca lên Google Sheet.', swapId: id };
}

function handleCreateLeave(ss, leaveObj) {
  if (!leaveObj || !leaveObj.taskId) return { success: false, message: 'Thiếu thông tin đơn xin vắng.' };
  var reqHeaders = ['id', 'taskId', 'taskTitle', 'memberId', 'memberName', 'dept', 'timeLabel', 'reason', 'urgent', 'status', 'createdAt', 'resolvedBy', 'resolvedAt'];
  var info = ensureAppSheetWithHeaders_(ss, 'Leaves', reqHeaders, '#92400e');
  var id = String(leaveObj.id || ('LEAVE_' + Date.now())).trim();
  var rowMap = {
    id: id,
    taskId: String(leaveObj.taskId || '').trim(),
    taskTitle: String(leaveObj.taskTitle || '').trim(),
    memberId: String(leaveObj.memberId || '').trim(),
    memberName: String(leaveObj.memberName || '').trim(),
    dept: String(leaveObj.dept || '').trim(),
    timeLabel: String(leaveObj.timeLabel || '').trim(),
    reason: String(leaveObj.reason || '').trim(),
    urgent: leaveObj.urgent ? 'TRUE' : 'FALSE',
    status: String(leaveObj.status || 'pending').trim(),
    createdAt: String(leaveObj.createdAt || new Date().toISOString()).trim(),
    resolvedBy: '',
    resolvedAt: ''
  };
  upsertRequestRowByMap_(info.sheet, info.headers, id, rowMap);
  return { success: true, message: 'Đã lưu đơn xin vắng lên Google Sheet.', leaveId: id };
}

function updateRequestStatusById_(ss, sheetName, reqId, status, resolvedBy) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return { success: false, message: 'Chưa có sheet ' + sheetName };
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return { success: false, message: 'Không tìm thấy đơn ' + reqId };
  var headers = rows[0].map(function(h) { return String(h || '').trim(); });
  var idCol = headers.indexOf('id');
  var statusCol = headers.indexOf('status');
  if (idCol === -1 || statusCol === -1) return { success: false, message: 'Thiếu cột id/status trong ' + sheetName };

  var ownerCol = headers.indexOf(sheetName === 'Swaps' ? 'fromId' : 'memberId');
  var nextStatus = String(status || 'approved').trim();
  var actorId = String(resolvedBy || '').trim();
  var isAdminActor = isActorAdminServer(ss, actorId);

  if (nextStatus !== 'cancelled' && !isAdminActor) {
    return { success: false, message: 'Chỉ Quản trị viên mới có quyền phê duyệt hoặc từ chối đơn.' };
  }

  var resolvedByCol = headers.indexOf('resolvedBy');
  if (resolvedByCol === -1) {
    headers.push('resolvedBy');
    resolvedByCol = headers.length - 1;
    sheet.getRange(1, resolvedByCol + 1).setValue('resolvedBy').setFontWeight('bold');
  }
  var resolvedAtCol = headers.indexOf('resolvedAt');
  if (resolvedAtCol === -1) {
    headers.push('resolvedAt');
    resolvedAtCol = headers.length - 1;
    sheet.getRange(1, resolvedAtCol + 1).setValue('resolvedAt').setFontWeight('bold');
  }

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idCol] || '').trim() === String(reqId || '').trim()) {
      if (nextStatus === 'cancelled' && !isAdminActor) {
        var rowOwner = ownerCol !== -1 ? String(rows[i][ownerCol] || '').trim() : '';
        if (!actorId || actorId !== rowOwner) {
          return { success: false, message: 'Bạn chỉ được phép hủy đơn do chính mình gửi.' };
        }
      }
      sheet.getRange(i + 1, statusCol + 1).setValue(nextStatus);
      sheet.getRange(i + 1, resolvedByCol + 1).setValue(actorId);
      sheet.getRange(i + 1, resolvedAtCol + 1).setValue(new Date().toISOString());
      SpreadsheetApp.flush();
      return { success: true, id: reqId, status: nextStatus };
    }
  }
  return { success: false, message: 'Không tìm thấy đơn ' + reqId };
}

function handleResolveSwap(ss, swapId, status, resolvedBy) {
  return updateRequestStatusById_(ss, 'Swaps', swapId, status, resolvedBy);
}

function handleResolveLeave(ss, leaveId, status, resolvedBy) {
  return updateRequestStatusById_(ss, 'Leaves', leaveId, status, resolvedBy);
}

function rowToObject(headers, row) {
  var obj = {};
  for (var i = 0; i < headers.length; i++) {
    var key = String(headers[i]).trim();
    obj[key] = row[i];
  }
  return obj;
}

/**
 * Xử lý đăng ký ca trực
 */
function handleClaimTask(ss, taskId, memberId, waitlist) {
  var sheet = ss.getSheetByName('Tasks');
  if (!sheet) return { success: false, message: 'Chưa có sheet Tasks' };
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0];
  var idCol = headers.indexOf('id');
  var joinedCol = headers.indexOf('joinedMembers');
  var assignedCol = headers.indexOf('assignedMembers');
  var waitlistCol = headers.indexOf('waitlist');
  var quotaCol = headers.indexOf('quota');

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idCol]) === String(taskId)) {
      var joined = joinedCol !== -1 ? parseJsonSafe(rows[i][joinedCol], []) : [];
      var assigned = assignedCol !== -1 ? parseJsonSafe(rows[i][assignedCol], []) : [];
      var wait = waitlistCol !== -1 ? parseJsonSafe(rows[i][waitlistCol], []) : [];
      var quota = Number(rows[i][quotaCol]) || 6;

      if (joined.indexOf(memberId) !== -1 || assigned.indexOf(memberId) !== -1 || wait.indexOf(memberId) !== -1) {
        return { success: false, message: 'Bạn đã đăng ký hoặc được phân công trong ca này rồi!' };
      }

      var occupiedMap = {};
      for (var ji = 0; ji < joined.length; ji++) occupiedMap[String(joined[ji])] = true;
      for (var ai = 0; ai < assigned.length; ai++) occupiedMap[String(assigned[ai])] = true;
      var occupiedCount = Object.keys(occupiedMap).length;

      if (waitlist || occupiedCount >= quota) {
        wait.push(memberId);
        if (waitlistCol !== -1) sheet.getRange(i + 1, waitlistCol + 1).setValue(JSON.stringify(wait));
        return { success: true, message: 'Đã vào hàng chờ dự bị!', waitlist: true };
      } else {
        joined.push(memberId);
        if (joinedCol !== -1) sheet.getRange(i + 1, joinedCol + 1).setValue(JSON.stringify(joined));
        return { success: true, message: 'Đăng ký ca trực thành công!', waitlist: false };
      }
    }
  }
  return { success: false, message: 'Không tìm thấy ca trực: ' + taskId };
}

/**
 * Xử lý rút ca trực (Tự động hoàn tác/trừ ca nếu đã được điểm danh trước đó)
 */
function handleWithdrawTask(ss, taskId, memberId, reason) {
  var sheet = ss.getSheetByName('Tasks');
  if (!sheet) return { success: false, message: 'Chưa có sheet Tasks' };
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return { success: false, message: 'Không có dữ liệu ca trực' };
  var headers = rows[0];
  var idCol = headers.indexOf('id');
  var joinedCol = headers.indexOf('joinedMembers');
  var assignedCol = headers.indexOf('assignedMembers');
  var waitlistCol = headers.indexOf('waitlist');
  var checkCol = headers.indexOf('checkedInMembers');

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idCol]) === String(taskId)) {
      var joined = joinedCol !== -1 ? parseJsonSafe(rows[i][joinedCol], []) : [];
      var assigned = assignedCol !== -1 ? parseJsonSafe(rows[i][assignedCol], []) : [];
      var wait = waitlistCol !== -1 ? parseJsonSafe(rows[i][waitlistCol], []) : [];
      var checked = checkCol !== -1 ? parseJsonSafe(rows[i][checkCol], []) : [];

      var jIdx = joined.indexOf(memberId);
      var aIdx = assigned.indexOf(memberId);
      var wIdx = wait.indexOf(memberId);
      var cIdx = checked.indexOf(memberId);

      if (jIdx === -1 && aIdx === -1 && wIdx === -1 && cIdx === -1) {
        return { success: false, message: 'Bạn chưa tham gia ca trực này' };
      }

      if (jIdx !== -1) joined.splice(jIdx, 1);
      if (aIdx !== -1) assigned.splice(aIdx, 1);
      if (wIdx !== -1) wait.splice(wIdx, 1);

      // Nếu đã được điểm danh trước đó, tự động hoàn tác/trừ lại 1 ca đã tích lũy
      if (cIdx !== -1) {
        checked.splice(cIdx, 1);
        if (checkCol !== -1) {
          sheet.getRange(i + 1, checkCol + 1).setValue(JSON.stringify(checked));
        }
        var catCol = headers.indexOf('category');
        var withdrawMetric = (catCol !== -1 && String(rows[i][catCol] || '').trim() === 'activity') ? 'activity' : 'shift';
        decrementMemberCompletedShifts(ss, memberId, withdrawMetric);
      }

      // Nếu có người trong hàng chờ, đôn lên vị trí chính thức (hợp tập joined U assigned)
      var quota = Math.max(1, Number(rows[i][headers.indexOf('quota')]) || 4);
      var occMap = {};
      for (var oj = 0; oj < joined.length; oj++) occMap[String(joined[oj])] = true;
      for (var oa = 0; oa < assigned.length; oa++) occMap[String(assigned[oa])] = true;
      if (wait.length > 0 && Object.keys(occMap).length < quota) {
        var promoted = wait.shift();
        joined.push(promoted);
      }

      if (joinedCol !== -1) sheet.getRange(i + 1, joinedCol + 1).setValue(JSON.stringify(joined));
      if (assignedCol !== -1) sheet.getRange(i + 1, assignedCol + 1).setValue(JSON.stringify(assigned));
      if (waitlistCol !== -1) sheet.getRange(i + 1, waitlistCol + 1).setValue(JSON.stringify(wait));

      // Ghi nhận nhật ký vào sheet AuditLogs ẩn (không làm bẩn sheet Swaps)
      appendAuditLog_(
        ss,
        'WITHDRAW',
        taskId,
        memberId,
        memberId,
        'Đã rút ca' + (cIdx !== -1 ? ' (Sau điểm danh - Đã trừ 1 ca): ' : ': ') + (reason || '')
      );

      SpreadsheetApp.flush();
      return { success: true, message: 'Đã rút ca trực thành công' + (cIdx !== -1 ? ' (Đã hoàn tác 1 ca hoàn thành)' : '') };
    }
  }
  return { success: false, message: 'Không tìm thấy ca trực: ' + taskId };
}

/**
 * Xử lý điểm danh hiện trường bằng QR
 */
function handleCheckinMember(ss, taskId, memberId, adminId) {
  var sheet = ss.getSheetByName('Tasks');
  if (!sheet) return { success: false, message: 'Chưa có sheet Tasks' };
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0];
  var idCol = headers.indexOf('id');
  var joinedCol = headers.indexOf('joinedMembers');
  var assignedCol = headers.indexOf('assignedMembers');
  var waitlistCol = headers.indexOf('waitlist');
  var checkCol = headers.indexOf('checkedInMembers');
  var logsCol = headers.indexOf('checkinLogs');

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][idCol]) === String(taskId)) {
      var joined = joinedCol !== -1 ? parseJsonSafe(rows[i][joinedCol], []) : [];
      var assigned = assignedCol !== -1 ? parseJsonSafe(rows[i][assignedCol], []) : [];
      var wait = waitlistCol !== -1 ? parseJsonSafe(rows[i][waitlistCol], []) : [];
      var checked = checkCol !== -1 ? parseJsonSafe(rows[i][checkCol], []) : [];
      var logs = logsCol !== -1 ? parseJsonSafe(rows[i][logsCol], []) : [];

      if (joined.indexOf(memberId) === -1 && assigned.indexOf(memberId) === -1) {
        joined.push(memberId);
        if (joinedCol !== -1) sheet.getRange(i + 1, joinedCol + 1).setValue(JSON.stringify(joined));
      }
      var wIdx = wait.indexOf(memberId);
      if (wIdx !== -1) {
        wait.splice(wIdx, 1);
        if (waitlistCol !== -1) sheet.getRange(i + 1, waitlistCol + 1).setValue(JSON.stringify(wait));
      }

      if (checked.indexOf(memberId) === -1) {
        checked.push(memberId);
        logs.push({
          memberId: memberId,
          adminId: adminId,
          time: new Date().toISOString()
        });
        if (checkCol !== -1) sheet.getRange(i + 1, checkCol + 1).setValue(JSON.stringify(checked));
        if (logsCol !== -1) sheet.getRange(i + 1, logsCol + 1).setValue(JSON.stringify(logs));
        
        // Tăng số ca đã làm cho thành viên trong Sheet của Ban tương ứng
        var catCol = headers.indexOf('category');
        var checkinMetric = (catCol !== -1 && String(rows[i][catCol] || '').trim() === 'activity') ? 'activity' : 'shift';
        incrementMemberCompletedShifts(ss, memberId, checkinMetric);

        return { success: true, message: 'Điểm danh thành công cho: ' + memberId };
      } else {
        return { success: true, message: 'Thành viên ' + memberId + ' đã được điểm danh trước đó!' };
      }
    }
  }
  return { success: false, message: 'Không tìm thấy ca trực: ' + taskId };
}

function countTaskCheckinsForMember(ss, memberId, metric) {
  var isActivity = (metric === 'activity');
  var taskSheet = ss.getSheetByName('Tasks');
  if (!taskSheet) return 0;
  var count = 0;
  try {
    var tRows = taskSheet.getDataRange().getValues();
    if (tRows.length > 1) {
      var checkColIdx = tRows[0].indexOf('checkedInMembers');
      var catColIdx = tRows[0].indexOf('category');
      if (checkColIdx !== -1) {
        for (var tr = 1; tr < tRows.length; tr++) {
          var isAct = catColIdx !== -1 && String(tRows[tr][catColIdx] || '').trim() === 'activity';
          if (isAct !== isActivity) continue;
          var cList = parseJsonSafe(tRows[tr][checkColIdx], []);
          for (var ci = 0; ci < cList.length; ci++) {
            if (String(cList[ci]).trim() === String(memberId).trim()) {
              count++;
              break;
            }
          }
        }
      }
    }
  } catch (e) {}
  return count;
}

function updateMemberCounterAcrossSheets(ss, memberId, metric, delta, alreadyAppliedInTasks) {
  var isActivity = (metric === 'activity');
  var colIdx = isActivity ? 10 : 9;
  var headerLabel = isActivity ? 'Số ca sinh hoạt' : 'Số ca hoàn thành';
  var targets = [];
  var bestCur = null;

  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var sheet = ss.getSheetByName(DEPARTMENT_SHEETS[d]);
    if (!sheet) continue;
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === String(memberId).trim()) {
        var rawCell = rows[i].length >= colIdx ? rows[i][colIdx - 1] : '';
        var hasVal = (rawCell !== '' && rawCell !== null && rawCell !== undefined && !isNaN(Number(rawCell)));
        if (hasVal) {
          var v = Math.max(0, Number(rawCell));
          if (bestCur === null || v > bestCur) bestCur = v;
        }
        targets.push({ sheet: sheet, rowNum: i + 1, needsHeader: (rows[0].length < colIdx || !rows[0][colIdx - 1]) });
      }
    }
  }
  if (targets.length === 0) return { found: false, nextVal: 0 };

  var applied = Number(alreadyAppliedInTasks) || 0;
  var cur = bestCur !== null ? bestCur : Math.max(0, countTaskCheckinsForMember(ss, memberId, metric) - applied);
  var nextVal = Math.max(0, cur + delta);
  for (var t = 0; t < targets.length; t++) {
    if (targets[t].needsHeader) {
      targets[t].sheet.getRange(1, colIdx).setValue(headerLabel).setFontWeight('bold');
    }
    targets[t].sheet.getRange(targets[t].rowNum, colIdx).setValue(nextVal);
  }
  return { found: true, nextVal: nextVal };
}

/**
 * Tăng số ca trực hoàn thành trong sheet tương ứng (Cột 1 là Mã ID, Cột 9 là Số Ca, Cột 10 là Số SH)
 */
function incrementMemberCompletedShifts(ss, memberId, metric) {
  var res = updateMemberCounterAcrossSheets(ss, memberId, metric, 1, 1);
  return res.nextVal;
}

/**
 * Trừ số ca trực hoàn thành khi rút ca sau điểm danh hoặc khi Admin điều chỉnh
 */
function decrementMemberCompletedShifts(ss, memberId, metric) {
  var res = updateMemberCounterAcrossSheets(ss, memberId, metric, -1, -1);
  return res.nextVal;
}

/**
 * Admin điều chỉnh số ca trực thủ công (+1 / -1 / tuỳ biến) cho thành viên
 */
function handleAdjustMemberShifts(ss, memberId, delta, reason, adminActorId, metric) {
  if (!memberId) return { success: false, message: 'Thiếu mã thành viên' };
  var isActivity = (metric === 'activity');
  var res = updateMemberCounterAcrossSheets(ss, memberId, metric, delta, 0);
  var found = res.found;
  var newCount = res.nextVal;

  // Ghi nhật ký vào sheet AuditLogs ẩn (không làm bẩn sheet Swaps)
  appendAuditLog_(
    ss,
    'SHIFT_ADJUST',
    'SHIFT_ADJUST',
    memberId,
    adminActorId || 'Admin',
    'Admin điều chỉnh: ' + (delta >= 0 ? '+' + delta : delta) + (isActivity ? ' sinh hoạt' : ' ca') + ' (Mới: ' + String(newCount) + ') - ' + (reason || 'Điều chỉnh số ca cống hiến')
  );

  if (found) {
    return { success: true, message: 'Đã điều chỉnh thành công! Số ca mới: ' + newCount, memberId: memberId, newShifts: newCount, metric: metric || 'shift' };
  } else {
    return { success: false, message: 'Không tìm thấy thành viên: ' + memberId };
  }
}

/**
 * Xử lý tạo mới hoặc cập nhật ca trực (Lưu vào Google Sheet Tasks)
 */
function handleCreateTask(ss, taskObj) {
  var sheet = ss.getSheetByName('Tasks');
  if (!sheet) {
    sheet = ss.insertSheet('Tasks');
  }

  var taskHeaders = ['id', 'title', 'location', 'time', 'quota', 'joinedMembers', 'assignedMembers', 'waitlist', 'leaderId', 'checkedInMembers', 'checkinLogs', 'lockDeadline', 'status', 'departmentQuotas', 'notes', 'category'];
  var rows = sheet.getDataRange().getValues();
  if (rows.length === 0 || rows[0].length === 0 || !rows[0][0]) {
    sheet.appendRow(taskHeaders);
    sheet.getRange(1, 1, 1, taskHeaders.length).setBackground('#3b0764').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    rows = [taskHeaders];
  } else if (rows[0].indexOf('category') === -1) {
    var newCatCol = rows[0].length + 1;
    sheet.getRange(1, newCatCol).setValue('category').setBackground('#3b0764').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
    rows[0].push('category');
  }

  var id = (taskObj && taskObj.id) ? taskObj.id : ('TASK_' + Date.now());
  var headers = rows[0];
  var idCol = headers.indexOf('id');
  if (idCol === -1) idCol = 0;
  var titleCol = headers.indexOf('title');
  var timeCol = headers.indexOf('time');
  var locCol = headers.indexOf('location');
  var targetTitle = String(taskObj.title || '').trim().toLowerCase();
  var targetTime = String(taskObj.time || '').trim().toLowerCase();
  var targetLoc = String(taskObj.location || '').trim().toLowerCase();

  var rowIndex = -1;
  for (var i = 1; i < rows.length; i++) {
    var rowId = String(rows[i][idCol]).trim();
    if (rowId === String(id).trim()) {
      rowIndex = i + 1;
      break;
    }
    if (targetTitle && titleCol !== -1) {
      var rTitle = String(rows[i][titleCol]).trim().toLowerCase();
      var rTime = timeCol !== -1 ? String(rows[i][timeCol]).trim().toLowerCase() : '';
      var rLoc = locCol !== -1 ? String(rows[i][locCol]).trim().toLowerCase() : '';
      if (rTitle === targetTitle && rTime === targetTime && rLoc === targetLoc) {
        rowIndex = i + 1;
        id = rowId; // Bảo toàn ID chuẩn đã tồn tại
        break;
      }
    }
  }

  var rowMap = {
    id: id,
    title: taskObj.title || 'Ca trực mới',
    location: taskObj.location || 'Sân trường',
    time: taskObj.time || '',
    quota: Math.max(1, Number(taskObj.quota) || 4),
    joinedMembers: typeof taskObj.joinedMembers === 'string' ? taskObj.joinedMembers : JSON.stringify(taskObj.joinedMembers || []),
    assignedMembers: typeof taskObj.assignedMembers === 'string' ? taskObj.assignedMembers : JSON.stringify(taskObj.assignedMembers || []),
    waitlist: typeof taskObj.waitlist === 'string' ? taskObj.waitlist : JSON.stringify(taskObj.waitlist || []),
    leaderId: taskObj.leaderId || '',
    checkedInMembers: typeof taskObj.checkedInMembers === 'string' ? taskObj.checkedInMembers : JSON.stringify(taskObj.checkedInMembers || []),
    checkinLogs: typeof taskObj.checkinLogs === 'string' ? taskObj.checkinLogs : JSON.stringify(taskObj.checkinLogs || []),
    lockDeadline: taskObj.lockDeadline || '',
    status: taskObj.status || 'active',
    departmentQuotas: typeof taskObj.departmentQuotas === 'string' ? taskObj.departmentQuotas : JSON.stringify(taskObj.departmentQuotas || {}),
    notes: taskObj.notes || '',
    category: taskObj.category === 'activity' ? 'activity' : 'shift'
  };
  var rowData = [];
  for (var h = 0; h < headers.length; h++) {
    var hk = String(headers[h] || '').trim();
    rowData.push(rowMap[hk] !== undefined ? rowMap[hk] : '');
  }

  if (rowIndex !== -1) {
    sheet.getRange(rowIndex, 1, 1, rowData.length).setValues([rowData]);
    SpreadsheetApp.flush();
    return { success: true, message: 'Cập nhật lệnh điều động thành công!', taskId: id };
  } else {
    sheet.appendRow(rowData);
    SpreadsheetApp.flush();
    return { success: true, message: 'Ban hành lệnh điều động mới thành công!', taskId: id };
  }
}

/**
 * Ghi nhận ID đã xóa vào sheet DeletedTombstones để đồng bộ hai chiều triệt để
 */
function recordDeletedTombstone(ss, id, type) {
  if (!id) return;
  try {
    var sheet = ss.getSheetByName('DeletedTombstones');
    if (!sheet) {
      sheet = ss.insertSheet('DeletedTombstones');
      sheet.appendRow(['ID', 'Type', 'DeletedAt']);
      sheet.setFrozenRows(1);
    }
    sheet.appendRow([String(id).trim(), String(type).trim(), new Date().toISOString()]);
    var rows = sheet.getDataRange().getValues();
    var taskRows = [];
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][1] || '').trim().toLowerCase() === 'task') {
        taskRows.push(i + 1);
      }
    }
    // Chỉ dọn bớt tombstone dạng task quá 500 dòng; giữ vĩnh viễn toàn bộ member tombstones
    if (taskRows.length > 500) {
      var excess = taskRows.slice(0, taskRows.length - 500).reverse();
      for (var k = 0; k < excess.length; k++) {
        sheet.deleteRow(excess[k]);
      }
    }
  } catch (e) {
    Logger.log('Error recording tombstone: ' + e);
  }
}

/**
 * Lấy danh sách ID các ca trực và bài đăng đã bị xóa khỏi hệ thống
 */
function getDeletedTombstones(ss) {
  var result = { taskIds: [], memberIds: [] };
  try {
    var sheet = ss.getSheetByName('DeletedTombstones');
    if (!sheet) return result;
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var id = String(rows[i][0]).trim();
      var type = String(rows[i][1]).trim().toLowerCase();
      if (!id) continue;
      if (type === 'task') {
        if (result.taskIds.indexOf(id) === -1) result.taskIds.push(id);
      } else if (type === 'member') {
        if (result.memberIds.indexOf(id) === -1) result.memberIds.push(id);
      }
    }
  } catch (e) {
    Logger.log('Error reading tombstones: ' + e);
  }
  return result;
}

/**
 * Xóa vĩnh viễn lệnh điều động khỏi sheet Tasks và ghi nhận tombstone
 */
function handleDeleteTask(ss, taskId) {
  var sheet = ss.getSheetByName('Tasks');
  if (!sheet) return { success: false, message: 'Chưa có sheet Tasks' };
  recordDeletedTombstone(ss, taskId, 'task');
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === String(taskId).trim()) {
      sheet.deleteRow(i + 1);
      return { success: true, message: 'Đã xóa lệnh điều động thành công', taskId: taskId };
    }
  }
  return { success: true, message: 'Lệnh không tồn tại hoặc đã được xóa trước đó', taskId: taskId };
}

/**
 * Đảm bảo đủ 11 tiêu đề cột + định dạng chuẩn Text ('@') & Số nguyên ('0') cho Sheet Ban
 */
function ensureDepartmentColumnsAndFormat(sheet, headerRow) {
  if (!sheet) return;
  var hdr = headerRow || sheet.getRange(1, 1, 1, Math.max(11, sheet.getLastColumn())).getValues()[0] || [];
  if (hdr.length < 9 || !hdr[8]) sheet.getRange(1, 9).setValue('Số ca hoàn thành').setFontWeight('bold');
  if (hdr.length < 10 || !hdr[9]) sheet.getRange(1, 10).setValue('Số ca sinh hoạt').setFontWeight('bold');
  if (hdr.length < 11 || !hdr[10]) sheet.getRange(1, 11).setValue('MSSV').setFontWeight('bold');
  sheet.getRange('A:H').setNumberFormat('@');
  sheet.getRange('I:J').setNumberFormat('0');
  sheet.getRange('K:K').setNumberFormat('@');
}

/**
 * Cập nhật thông tin cá nhân của thành viên trực tiếp vào Sheet Ban tương ứng
 */
function handleUpdateProfile(ss, memberId, lop, sdt, ice, yTe, hoTen, studentCode, chucVu, boMon, adminActorId) {
  if (!memberId) return { success: false, message: 'Thiếu Mã ID thành viên' };
  var cleanMemberId = String(memberId).trim();
  var cleanCode = (studentCode !== undefined && studentCode !== null) ? String(studentCode).trim() : '';
  var normSdt = (sdt !== undefined && sdt !== null && String(sdt).trim() !== '') ? cleanPhone(sdt) : '';
  var canEditRole = isActorAdminServer(ss, adminActorId || '');

  var existingMembers = getAllMembersFromDepartments(ss);
  var codeUpper = cleanCode.toUpperCase();
  for (var cIdx = 0; cIdx < existingMembers.length; cIdx++) {
    var em = existingMembers[cIdx];
    if (!em || em.id === cleanMemberId) continue;
    if (cleanCode && (String(em.id || '').toUpperCase() === codeUpper || String(em.studentCode || '').toUpperCase() === codeUpper)) {
      return { success: false, message: 'Mã số sinh viên ' + cleanCode + ' đã được dùng bởi ' + em.hoTen };
    }
    if (normSdt && normSdt.length >= 9 && cleanPhone(em.sdt || '') === normSdt) {
      return { success: false, message: 'Số điện thoại này đã được dùng bởi ' + em.hoTen };
    }
  }

  var matchedRows = [];
  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var deptName = DEPARTMENT_SHEETS[d];
    var sheet = ss.getSheetByName(deptName);
    if (!sheet) continue;
    var rows = sheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === cleanMemberId) {
        matchedRows.push({ sheet: sheet, rowNum: i + 1, headerRow: rows[0] || [], rowData: rows[i] });
      }
    }
  }

  if (matchedRows.length === 0) {
    return { success: false, message: 'Không tìm thấy thành viên: ' + memberId };
  }

  var cleanBoMon = (boMon !== undefined && boMon !== null) ? String(boMon).trim() : '';
  var shouldMoveSheet = (
    matchedRows.length === 1 &&
    cleanBoMon &&
    DEPARTMENT_SHEETS.indexOf(cleanBoMon) !== -1 &&
    matchedRows[0].sheet.getName() !== cleanBoMon
  );

  for (var m = 0; m < matchedRows.length; m++) {
    var entry = matchedRows[m];
    var s = entry.sheet;
    var rowNum = entry.rowNum;
    var hdr = entry.headerRow;
    if (studentCode !== undefined && studentCode !== null) {
      ensureDepartmentColumnsAndFormat(s, hdr);
    }
    var targetCols = Math.max(11, entry.rowData.length);
    var rowVals = entry.rowData.slice(0, targetCols);
    while (rowVals.length < targetCols) rowVals.push('');

    if (hoTen !== undefined && hoTen !== null && String(hoTen).trim() !== '') rowVals[1] = String(hoTen).trim();
    if (lop !== undefined && lop !== null && String(lop).trim() !== '') rowVals[2] = String(lop).trim();
    if (cleanBoMon && (matchedRows.length === 1 || s.getName() === cleanBoMon || m === 0)) rowVals[3] = cleanBoMon;
    if (canEditRole && chucVu !== undefined && chucVu !== null && String(chucVu).trim() !== '') rowVals[4] = String(chucVu).trim();
    if (yTe !== undefined && yTe !== null && String(yTe).trim() !== '') rowVals[5] = String(yTe).trim();

    if (sdt !== undefined && sdt !== null) rowVals[6] = normSdt ? ("'" + normSdt) : '';
    else if (rowVals[6]) rowVals[6] = "'" + cleanPhone(rowVals[6]);

    if (ice !== undefined && ice !== null) {
      var cleanIce = String(ice).trim();
      rowVals[7] = cleanIce ? ("'" + cleanIce) : '';
    } else if (rowVals[7]) {
      rowVals[7] = "'" + String(rowVals[7]).replace(/^'/, '');
    }

    if (studentCode !== undefined && studentCode !== null) {
      rowVals[10] = cleanCode ? ("'" + cleanCode) : '';
    } else if (rowVals[10]) {
      rowVals[10] = "'" + String(rowVals[10]).replace(/^'/, '');
    }

    s.getRange(rowNum, 1, 1, rowVals.length).setValues([rowVals]);
  }

  if (shouldMoveSheet) {
    var srcEntry = matchedRows[0];
    var updatedVals = srcEntry.sheet.getRange(srcEntry.rowNum, 1, 1, Math.max(11, srcEntry.sheet.getLastColumn())).getValues()[0];
    while (updatedVals.length < 11) updatedVals.push('');
    var targetSheet = ss.getSheetByName(cleanBoMon);
    if (!targetSheet) targetSheet = ss.insertSheet(cleanBoMon);
    ensureDepartmentColumnsAndFormat(targetSheet);
    if (updatedVals[6]) updatedVals[6] = "'" + cleanPhone(updatedVals[6]);
    if (updatedVals[7]) updatedVals[7] = "'" + String(updatedVals[7]).replace(/^'/, '');
    if (updatedVals[10]) updatedVals[10] = "'" + String(updatedVals[10]).replace(/^'/, '');
    targetSheet.appendRow(updatedVals.slice(0, 11));
    srcEntry.sheet.deleteRow(srcEntry.rowNum);
  }

  SpreadsheetApp.flush();
  var allMembers = getAllMembersFromDepartments(ss);
  var updatedMember = null;
  for (var mIdx = 0; mIdx < allMembers.length; mIdx++) {
    if (allMembers[mIdx] && allMembers[mIdx].id === cleanMemberId) {
      updatedMember = allMembers[mIdx];
      break;
    }
  }
  return { success: true, message: 'Đã cập nhật hồ sơ thành công vào Google Sheet', member: updatedMember };
}

/**
 * Tự đăng ký tài khoản mới hoặc Admin thêm thành viên đồng bộ Google Sheet + AuthCredentials
 */
function handleAddOrRegisterMember(ss, payload, mode, adminActorId) {
  if (!payload || typeof payload !== 'object') {
    return { success: false, message: 'Thiếu dữ liệu thành viên.' };
  }
  if (mode === 'add' && !isActorAdminServer(ss, adminActorId)) {
    return { success: false, message: 'Chỉ Quản trị viên mới có quyền thêm thành viên.' };
  }

  var hoTen = String(payload.hoTen || '').trim();
  if (!hoTen) return { success: false, message: 'Thiếu họ và tên thành viên.' };

  var boMon = String(payload.boMon || 'Ban Nhân Sự').trim();
  if (DEPARTMENT_SHEETS.indexOf(boMon) === -1) boMon = 'Ban Nhân Sự';

  var chucVu = (mode === 'register') ? 'Thành viên' : (String(payload.chucVu || 'Thành viên').trim() || 'Thành viên');
  var lop = String(payload.lop || 'K16-GDTC').trim();
  var yTe = String(payload.yTe || 'Bình thường').trim();
  var normPhone = cleanPhone(payload.sdt || '');
  var rawIce = String(payload.ice || normPhone || '').trim();
  var cleanCode = String(payload.studentCode || '').trim();
  var ngaySinh = String(payload.ngaySinh || '').trim();

  var existingMembers = getAllMembersFromDepartments(ss);
  var tombstones = getDeletedTombstones(ss);
  var takenIds = {};
  for (var ti = 0; ti < (tombstones.memberIds || []).length; ti++) {
    takenIds[String(tombstones.memberIds[ti]).toUpperCase()] = true;
  }
  for (var i = 0; i < existingMembers.length; i++) {
    var em = existingMembers[i];
    if (!em) continue;
    takenIds[String(em.id || '').toUpperCase()] = true;
    if (cleanCode && (String(em.id || '').toUpperCase() === cleanCode.toUpperCase() || String(em.studentCode || '').toUpperCase() === cleanCode.toUpperCase())) {
      return { success: false, message: 'Mã số sinh viên ' + cleanCode + ' đã tồn tại.' };
    }
    if (normPhone && normPhone.length >= 9 && cleanPhone(em.sdt || '') === normPhone) {
      return { success: false, message: 'Số điện thoại này đã được đăng ký cho ' + em.hoTen };
    }
  }

  var requestedId = String(payload.id || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  var finalId = requestedId || generateMemberIdFromInfo(hoTen, ngaySinh).toUpperCase();
  if (takenIds[finalId]) {
    var base = generateMemberIdFromInfo(hoTen, ngaySinh).toUpperCase();
    var suffix = 2;
    while (takenIds[base + suffix]) suffix++;
    finalId = base + suffix;
  }

  var sheet = ss.getSheetByName(boMon);
  if (!sheet) {
    sheet = ss.insertSheet(boMon);
    sheet.appendRow(['Mã ID', 'Họ và Tên', 'Lớp', 'Ban chuyên môn', 'Chức vụ', 'Y tế', 'Số điện thoại', 'Liên hệ khẩn cấp']);
    sheet.setFrozenRows(1);
  }
  ensureDepartmentColumnsAndFormat(sheet);

  sheet.appendRow([
    finalId,
    hoTen,
    lop,
    boMon,
    chucVu,
    yTe,
    normPhone ? ("'" + normPhone) : '',
    rawIce ? ("'" + rawIce) : '',
    0,
    0,
    cleanCode ? ("'" + cleanCode) : ''
  ]);

  var passHash = String(payload.passwordHash || '').trim().toLowerCase();
  if (passHash && passHash !== DEFAULT_PASS_HASH_HEX) {
    upsertAuthCredential(ss, finalId, passHash);
  }

  SpreadsheetApp.flush();
  var refreshed = getAllMembersFromDepartments(ss);
  var createdMember = null;
  for (var ri = 0; ri < refreshed.length; ri++) {
    if (refreshed[ri] && refreshed[ri].id === finalId) {
      createdMember = refreshed[ri];
      break;
    }
  }
  return {
    success: true,
    message: mode === 'add' ? 'Đã thêm thành viên vào CLB.' : 'Đăng ký tài khoản thành công.',
    member: createdMember
  };
}

/**
 * Admin xóa thành viên khỏi toàn bộ Sheet Ban, AdminRoles & AuthCredentials; lưu dự phòng ArchivedMembers & ghi Tombstone
 */
function handleDeleteMember(ss, memberId, adminActorId) {
  var cleanId = String(memberId || '').trim();
  if (!cleanId) return { success: false, message: 'Thiếu Mã ID thành viên cần xóa.' };
  if (!isActorAdminServer(ss, adminActorId)) {
    return { success: false, message: 'Chỉ Quản trị viên mới có quyền xóa thành viên.' };
  }
  var cleanUpper = cleanId.toUpperCase();
  if (cleanUpper === 'DMC0806' || cleanUpper === String(adminActorId || '').trim().toUpperCase()) {
    return { success: false, message: 'Không thể xóa Quản trị gốc DMC0806 hoặc chính tài khoản đang thao tác.' };
  }

  var archiveSheet = ss.getSheetByName('ArchivedMembers');
  if (!archiveSheet) {
    archiveSheet = ss.insertSheet('ArchivedMembers');
    archiveSheet.appendRow(['Mã ID', 'Họ và Tên', 'Sheet gốc', 'Dữ liệu JSON', 'Người xóa', 'Thời gian xóa']);
    archiveSheet.getRange(1, 1, 1, 6).setBackground('#7f1d1d').setFontColor('#ffffff').setFontWeight('bold');
    archiveSheet.getRange('A:F').setNumberFormat('@');
    archiveSheet.setFrozenRows(1);
  }

  var nowIso = new Date().toISOString();
  var removedRows = 0;
  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var deptName = DEPARTMENT_SHEETS[d];
    var sheet = ss.getSheetByName(deptName);
    if (!sheet) continue;
    var rows = sheet.getDataRange().getValues();
    for (var i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0] || '').trim().toUpperCase() === cleanUpper) {
        archiveSheet.appendRow([
          cleanId,
          String(rows[i][1] || ''),
          deptName,
          JSON.stringify(rows[i]),
          String(adminActorId || ''),
          nowIso
        ]);
        sheet.deleteRow(i + 1);
        removedRows++;
      }
    }
  }

  var rolesSheet = ss.getSheetByName('AdminRoles');
  if (rolesSheet) {
    var rRows = rolesSheet.getDataRange().getValues();
    for (var ri = rRows.length - 1; ri >= 1; ri--) {
      if (String(rRows[ri][0] || '').trim().toUpperCase() === cleanUpper) {
        rolesSheet.deleteRow(ri + 1);
      }
    }
  }

  removeAuthCredential(ss, cleanId);
  recordDeletedTombstone(ss, cleanId, 'member');

  // Gỡ thành viên đã xóa khỏi mọi ca trực trong Tasks (chặn hồi sinh quota ở syncAll sau)
  var taskSheet = ss.getSheetByName('Tasks');
  if (taskSheet && taskSheet.getLastRow() > 1) {
    var tRows = taskSheet.getDataRange().getValues();
    var tHdr = tRows[0];
    var jCol = tHdr.indexOf('joinedMembers');
    var aCol = tHdr.indexOf('assignedMembers');
    var wCol = tHdr.indexOf('waitlist');
    for (var ti = 1; ti < tRows.length; ti++) {
      var scrub = function(colIdx) {
        if (colIdx === -1) return;
        var arr = parseJsonSafe(tRows[ti][colIdx], []);
        if (!Array.isArray(arr) || arr.length === 0) return;
        var filtered = arr.filter(function(x) { return String(x || '').trim().toUpperCase() !== cleanUpper; });
        if (filtered.length !== arr.length) {
          taskSheet.getRange(ti + 1, colIdx + 1).setValue(JSON.stringify(filtered));
        }
      };
      scrub(jCol);
      scrub(aCol);
      scrub(wCol);
    }
  }

  SpreadsheetApp.flush();

  return {
    success: true,
    message: 'Đã xóa thành viên ' + cleanId + ' (' + removedRows + ' dòng) và lưu dự phòng vào ArchivedMembers.',
    memberId: cleanId
  };
}

/**
 * Cập nhật mật khẩu SHA-256 trên sheet AuthCredentials
 */
function handleUpdatePassword(ss, memberId, oldPasswordHash, newPasswordHash) {
  var cleanId = String(memberId || '').trim();
  var oldH = String(oldPasswordHash || '').trim().toLowerCase();
  var newH = String(newPasswordHash || '').trim().toLowerCase();
  if (!cleanId || !oldH || !newH) {
    return { success: false, message: 'Thiếu thông tin xác thực đổi mật khẩu.' };
  }
  var authMap = getAuthCredentialsMap(ss);
  var expected = authMap[cleanId.toUpperCase()] || DEFAULT_PASS_HASH_HEX;
  if (oldH !== expected) {
    return { success: false, code: 'WRONG_PASSWORD', message: 'Mật khẩu hiện tại chưa chính xác.' };
  }
  upsertAuthCredential(ss, cleanId, newH);
  SpreadsheetApp.flush();
  return { success: true, message: 'Đã cập nhật mật khẩu vào AuthCredentials.' };
}

/**
 * Xử lý cập nhật quyền Admin / Trưởng ca từ xa và lưu vào Sheet AdminRoles
 */
function handleUpdateMemberRole(ss, memberId, isAdmin, isShiftLeader, adminActorId) {
  if (!isActorAdminServer(ss, adminActorId)) {
    return { success: false, code: 'FORBIDDEN', message: 'Chỉ Quản trị viên mới được phép thay đổi phân quyền.' };
  }
  var cleanTarget = String(memberId || '').trim();
  if (!cleanTarget) {
    return { success: false, message: 'Thiếu Mã ID thành viên cần cấp quyền' };
  }
  if (cleanTarget.toUpperCase() === 'DMC0806') {
    return { success: false, message: 'Quyền Quản trị gốc DMC0806 được bảo vệ vĩnh viễn.' };
  }
  var nextAdmin = Boolean(isAdmin);
  var nextLeader = nextAdmin ? true : Boolean(isShiftLeader);

  var rolesSheet = ss.getSheetByName('AdminRoles');
  if (!rolesSheet) {
    rolesSheet = ss.insertSheet('AdminRoles');
    rolesSheet.appendRow(['memberId', 'isAdmin', 'isShiftLeader', 'updatedBy', 'updatedAt']);
    rolesSheet.getRange(1, 1, 1, 5).setBackground('#4c1d95').setFontColor('#ffffff').setFontWeight('bold');
    rolesSheet.setFrozenRows(1);
  }

  var rRows = rolesSheet.getDataRange().getValues();
  var foundRowIdx = -1;
  for (var i = 1; i < rRows.length; i++) {
    if (String(rRows[i][0] || '').trim().toUpperCase() === cleanTarget.toUpperCase()) {
      foundRowIdx = i + 1;
      break;
    }
  }

  var now = new Date().toISOString();
  if (foundRowIdx !== -1) {
    rolesSheet.getRange(foundRowIdx, 2, 1, 4).setValues([[nextAdmin, nextLeader, adminActorId, now]]);
  } else {
    rolesSheet.appendRow([cleanTarget, nextAdmin, nextLeader, adminActorId, now]);
  }

  SpreadsheetApp.flush();
  return {
    success: true,
    message: 'Đã cập nhật phân quyền thành công cho ' + cleanTarget,
    memberId: cleanTarget,
    isAdmin: nextAdmin,
    isShiftLeader: nextLeader
  };
}

