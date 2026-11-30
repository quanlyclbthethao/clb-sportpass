// SportPass V10.0 — Offline Admin Maintenance & Sheet Beautifier (Requires scripts/gas-bootstrap.gs)\n\n/**
 * ==============================================================================
 * HÀM KHỞI TẠO VÀ DỌN DẸP TOÀN BỘ CƠ SỞ DỮ LIỆU MULTI-SHEET CHUẨN 8 CỘT
 * Chạy hàm này một lần duy nhất từ menu Trình chỉnh sửa Apps Script
 * ==============================================================================
 */
function setupMultiSheetDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var header = ['Mã ID', 'Họ và Tên', 'Lớp', 'Ban chuyên môn', 'Chức vụ', 'Y tế', 'Số điện thoại', 'Liên hệ khẩn cấp'];
  var totalSeeded = 0;

  // 1. Khởi tạo 7 Sheet Ban chuyên môn chuẩn 8 cột
  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var deptName = DEPARTMENT_SHEETS[d];
    var sheet = ss.getSheetByName(deptName);
    if (!sheet) {
      sheet = ss.insertSheet(deptName);
    }
    sheet.clear();

    // Thiết lập Header thẩm mỹ Navy sang trọng
    sheet.appendRow(header);
    var headerRange = sheet.getRange(1, 1, 1, header.length);
    headerRange.setBackground('#0f172a'); // Navy đậm sang trọng
    headerRange.setFontColor('#ffffff');
    headerRange.setFontWeight('bold');
    headerRange.setHorizontalAlignment('center');
    headerRange.setFontSize(11);
    sheet.setRowHeight(1, 30);
    sheet.setFrozenRows(1);

    // Lấy dữ liệu thành viên của Ban
    var members = SEED_DATA[deptName] || [];
    if (members.length > 0) {
      var rows = [];
      for (var m = 0; m < members.length; m++) {
        var mem = members[m];
        var sdtStr = mem.sdt ? ("'" + mem.sdt) : "";
        var iceStr = mem.ice ? ("'" + mem.ice) : (mem.sdt ? ("'" + mem.sdt) : "");
        rows.push([
          mem.id,
          mem.hoTen,
          mem.lop,
          deptName,
          mem.chucVu,
          mem.yTe || 'Bình thường',
          sdtStr,
          iceStr
        ]);
      }
      sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);

      // Căn chỉnh giao diện đẹp mắt
      sheet.getRange(2, 1, rows.length, 1).setHorizontalAlignment('center').setFontColor('#0369a1').setFontWeight('bold');
      sheet.getRange(2, 2, rows.length, 1).setHorizontalAlignment('left').setFontWeight('bold');
      sheet.getRange(2, 3, rows.length, 1).setHorizontalAlignment('center');
      sheet.getRange(2, 4, rows.length, 2).setHorizontalAlignment('left');
      sheet.getRange(2, 6, rows.length, 1).setHorizontalAlignment('center');
      sheet.getRange(2, 7, rows.length, 1).setHorizontalAlignment('center').setFontColor('#047857').setFontWeight('bold');
      sheet.getRange(2, 8, rows.length, 1).setHorizontalAlignment('center').setFontColor('#be123c').setFontWeight('bold');

      totalSeeded += rows.length;
    }

    // Định dạng Text @ cho toàn bộ các cột để người dùng thêm dòng sau không bị mất số 0
    sheet.getRange('A:A').setNumberFormat('@');
    sheet.getRange('B:B').setNumberFormat('@');
    sheet.getRange('C:C').setNumberFormat('@');
    sheet.getRange('D:D').setNumberFormat('@');
    sheet.getRange('E:E').setNumberFormat('@');
    sheet.getRange('F:F').setNumberFormat('@');
    sheet.getRange('G:G').setNumberFormat('@');
    sheet.getRange('H:H').setNumberFormat('@');

    // Đặt độ rộng cột tiêu chuẩn cho máy tính và điện thoại
    sheet.setColumnWidth(1, 110); // Mã ID
    sheet.setColumnWidth(2, 190); // Họ và Tên
    sheet.setColumnWidth(3, 130); // Lớp
    sheet.setColumnWidth(4, 160); // Ban chuyên môn
    sheet.setColumnWidth(5, 170); // Chức vụ
    sheet.setColumnWidth(6, 130); // Y tế
    sheet.setColumnWidth(7, 140); // SĐT
    sheet.setColumnWidth(8, 150); // Liên hệ khẩn cấp
  }

  // 2. Khởi tạo 3 Sheet Nghiệp vụ App (Tasks, Swaps, Leaves)
  var taskSheet = ss.getSheetByName('Tasks');
  if (!taskSheet) taskSheet = ss.insertSheet('Tasks');
  taskSheet.clear();
  var taskHeaders = ['id', 'title', 'location', 'time', 'quota', 'joinedMembers', 'assignedMembers', 'waitlist', 'leaderId', 'checkedInMembers', 'checkinLogs', 'lockDeadline', 'status', 'departmentQuotas', 'notes', 'category'];
  taskSheet.appendRow(taskHeaders);
  taskSheet.getRange(1, 1, 1, taskHeaders.length).setBackground('#3b0764').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  taskSheet.setFrozenRows(1);
  taskSheet.appendRow([
    'TASK_01',
    'Trực bàn giải Cầu lông - Tân Sinh Viên K16',
    'Nhà Thi Đấu ĐH Hải Dương',
    '14:00 - 18:00 Thứ Bảy',
    6,
    JSON.stringify(['DMC0806', 'DDH1011']),
    '[]',
    JSON.stringify(['TCT0803']),
    'LDH0912',
    '[]',
    '[]',
    '2026-10-25T14:00',
    'active',
    JSON.stringify({ 'Ban Cầu Lông': 2, 'Ban Bóng Chuyền': 2, 'Ban Truyền Thông': 2 }),
    'Trang phục CLB chỉnh tề, mang theo bảng điểm và còi',
    'shift'
  ]);
  taskSheet.appendRow([
    'TASK_02',
    'Hậu cần & Điều phối Giải Bóng Đá Nam Vòng Bảng',
    'Sân Bóng Cỏ Nhân Tạo ĐH Hải Dương',
    '08:00 - 11:30 Chủ Nhật',
    4,
    JSON.stringify(['LDH0912']),
    '[]',
    '[]',
    'DMC0806',
    '[]',
    '[]',
    '2026-10-26T08:00',
    'active',
    JSON.stringify({ 'Ban Bóng Đá Nam': 2, 'Ban Truyền Thông': 2 }),
    'Kiểm tra bóng thi đấu và nước uống cho 2 đội trước giờ bóng lăn',
    'shift'
  ]);

  var swapSheet = ss.getSheetByName('Swaps');
  if (!swapSheet) swapSheet = ss.insertSheet('Swaps');
  swapSheet.clear();
  var swapHeaders = ['id', 'taskId', 'taskTitle', 'fromId', 'fromName', 'fromClass', 'toId', 'toName', 'currentShift', 'reason', 'type', 'status', 'createdAt', 'resolvedBy', 'resolvedAt'];
  swapSheet.appendRow(swapHeaders);
  swapSheet.getRange(1, 1, 1, swapHeaders.length).setBackground('#78350f').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  swapSheet.setFrozenRows(1);

  var leaveSheet = ss.getSheetByName('Leaves');
  if (!leaveSheet) leaveSheet = ss.insertSheet('Leaves');
  leaveSheet.clear();
  var leaveHeaders = ['id', 'taskId', 'taskTitle', 'memberId', 'memberName', 'dept', 'timeLabel', 'reason', 'urgent', 'status', 'createdAt', 'resolvedBy', 'resolvedAt'];
  leaveSheet.appendRow(leaveHeaders);
  leaveSheet.getRange(1, 1, 1, leaveHeaders.length).setBackground('#92400e').setFontColor('#ffffff').setFontWeight('bold').setHorizontalAlignment('center');
  leaveSheet.setFrozenRows(1);

  // 3. Xóa bỏ sheet mặc định 'Trang tính1' hoặc 'Sheet1' nếu còn tồn tại
  var allSheets = ss.getSheets();
  var keepSheets = DEPARTMENT_SHEETS.concat(APP_SHEETS);
  for (var k = 0; k < allSheets.length; k++) {
    var sName = allSheets[k].getName();
    if (keepSheets.indexOf(sName) === -1 && allSheets.length > keepSheets.length) {
      try {
        ss.deleteSheet(allSheets[k]);
      } catch(err) {}
    }
  }

  SpreadsheetApp.flush();
  Logger.log('Đã hoàn tất dọn dẹp và khởi tạo thành công ' + totalSeeded + ' thành viên chuẩn 8 cột vào 7 sheet ban!');
}

/**
 * Đọc thống kê toàn bộ các tab hiện có trong Google Sheet (chỉ đọc)
 */
function handleInspectSheets(ss) {
  var opsSheets = ['Tasks', 'Swaps', 'Leaves'];
  var sysSheets = ['AdminRoles', 'ArchivedMembers', 'AuthCredentials', 'DeletedTombstones', 'AuditLogs'];
  var sheets = ss.getSheets();
  var list = [];
  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    var name = s.getName();
    var cat = 'unknown';
    if (DEPARTMENT_SHEETS.indexOf(name) !== -1) cat = 'department';
    else if (opsSheets.indexOf(name) !== -1) cat = 'ops';
    else if (sysSheets.indexOf(name) !== -1) cat = 'system';
    else if (name === 'Posts' || name === 'Sheet1' || name === 'Trang tính1') cat = 'redundant';

    list.push({
      index: i + 1,
      name: name,
      category: cat,
      lastRow: s.getLastRow(),
      lastCol: s.getLastColumn(),
      maxRows: s.getMaxRows(),
      maxCols: s.getMaxColumns(),
      isHidden: s.isSheetHidden(),
      tabColor: s.getTabColor() || ''
    });
  }
  return { success: true, totalSheets: list.length, sheets: list };
}

function trimBlankTail_(sheet, keepCols, minKeepRows) {
  var lastRow = sheet.getLastRow();
  var maxRows = sheet.getMaxRows();
  var targetRows = Math.max(lastRow + 15, minKeepRows || 25);
  if (maxRows > targetRows) {
    try { sheet.deleteRows(targetRows + 1, maxRows - targetRows); } catch (e) {}
  }

  var maxCols = sheet.getMaxColumns();
  if (maxCols > keepCols) {
    var canDropCols = true;
    if (lastRow > 0) {
      var extraVals = sheet.getRange(1, keepCols + 1, lastRow, maxCols - keepCols).getValues();
      for (var r = 0; r < extraVals.length && canDropCols; r++) {
        for (var c = 0; c < extraVals[r].length; c++) {
          if (String(extraVals[r][c] || '').trim() !== '') {
            canDropCols = false;
            break;
          }
        }
      }
    }
    if (canDropCols) {
      try { sheet.deleteColumns(keepCols + 1, maxCols - keepCols); } catch (e) {}
    }
  }
}

function styleGenericTableSheet_(sheet, headers, colWidths, headerBg, tabColor) {
  var colCount = headers.length;
  var existingCols = Math.max(colCount, sheet.getLastColumn());
  var firstRow = sheet.getRange(1, 1, 1, colCount).getValues()[0];
  var headerNeedsWrite = false;
  for (var h = 0; h < colCount; h++) {
    if (!String(firstRow[h] || '').trim()) {
      headerNeedsWrite = true;
      break;
    }
  }
  if (sheet.getLastRow() === 0 || headerNeedsWrite) {
    for (var hi = 0; hi < colCount; hi++) {
      if (!String(firstRow[hi] || '').trim()) {
        sheet.getRange(1, hi + 1).setValue(headers[hi]);
      }
    }
  }

  trimBlankTail_(sheet, existingCols > colCount ? existingCols : colCount, 25);
  var lastRow = sheet.getLastRow();
  var styledCols = Math.max(colCount, sheet.getLastColumn());

  var hdrRange = sheet.getRange(1, 1, 1, styledCols);
  hdrRange
    .setBackground(headerBg)
    .setFontColor('#ffffff')
    .setFontFamily('Be Vietnam Pro')
    .setFontSize(10)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
  sheet.setRowHeight(1, 36);
  sheet.setFrozenRows(1);

  if (lastRow > 1) {
    var dataRows = lastRow - 1;
    var dataRange = sheet.getRange(2, 1, dataRows, styledCols);
    dataRange
      .setFontFamily('Be Vietnam Pro')
      .setFontSize(10)
      .setFontColor('#0f172a')
      .setVerticalAlignment('middle')
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    var bgs = [];
    for (var r = 0; r < dataRows; r++) {
      var rowBg = (r % 2 === 1) ? '#f8fafc' : '#ffffff';
      var line = [];
      for (var c = 0; c < styledCols; c++) line.push(rowBg);
      bgs.push(line);
    }
    dataRange.setBackgrounds(bgs);
    sheet.setRowHeights(2, dataRows, 30);
  }

  sheet.getRange(1, 1, Math.max(1, lastRow), styledCols)
    .setBorder(true, true, true, true, true, true, '#e2e8f0', SpreadsheetApp.BorderStyle.SOLID);

  for (var w = 0; w < colWidths.length && w < styledCols; w++) {
    sheet.setColumnWidth(w + 1, colWidths[w]);
  }
  sheet.setTabColor(tabColor);
}

/**
 * Dọn các sheet thừa, quy chuẩn lại toàn bộ 11 cột Ban + Nghiệp vụ + Hệ thống và trình bày sạch đẹp
 */
function handleOptimizeAndBeautifySheets(ss, hideSystemSheets) {
  var deptHeaders = ['Mã ID', 'Họ và Tên', 'Lớp', 'Ban chuyên môn', 'Chức vụ', 'Y tế', 'Số điện thoại', 'Liên hệ khẩn cấp', 'Số ca hoàn thành', 'Số ca sinh hoạt', 'MSSV'];
  var deptWidths = [105, 195, 120, 155, 165, 120, 130, 135, 130, 125, 130];
  var deptColors = ['#0f172a', '#0369a1', '#0284c7', '#0d9488', '#059669', '#4f46e5', '#7c3aed'];

  var opsSchemas = {
    'Tasks': {
      headers: ['id', 'title', 'location', 'time', 'quota', 'joinedMembers', 'assignedMembers', 'waitlist', 'leaderId', 'checkedInMembers', 'checkinLogs', 'lockDeadline', 'status', 'departmentQuotas', 'notes', 'category'],
      widths: [110, 230, 175, 165, 70, 150, 150, 120, 100, 150, 180, 135, 85, 170, 200, 85],
      headerBg: '#1e3a8a',
      tabColor: '#1d4ed8'
    },
    'Swaps': {
      headers: ['id', 'taskId', 'taskTitle', 'fromId', 'fromName', 'fromClass', 'toId', 'toName', 'currentShift', 'reason', 'type', 'status', 'createdAt', 'resolvedBy', 'resolvedAt'],
      widths: [130, 105, 180, 95, 155, 105, 95, 155, 165, 190, 85, 95, 145, 100, 145],
      headerBg: '#92400e',
      tabColor: '#d97706'
    },
    'Leaves': {
      headers: ['id', 'taskId', 'taskTitle', 'memberId', 'memberName', 'dept', 'timeLabel', 'reason', 'urgent', 'status', 'createdAt', 'resolvedBy', 'resolvedAt'],
      widths: [130, 105, 180, 95, 155, 140, 160, 200, 75, 95, 145, 100, 145],
      headerBg: '#9a3412',
      tabColor: '#ea580c'
    }
  };

  var sysSchemas = {
    'AdminRoles': {
      headers: ['memberId', 'isAdmin', 'isShiftLeader', 'updatedBy', 'updatedAt'],
      widths: [110, 85, 110, 110, 170]
    },
    'ArchivedMembers': {
      headers: ['Mã ID', 'Họ và Tên', 'Sheet gốc', 'Dữ liệu JSON', 'Người xóa', 'Thời gian xóa'],
      widths: [105, 185, 150, 320, 110, 170]
    },
    'AuthCredentials': {
      headers: ['Mã ID', 'PasswordHash', 'UpdatedAt'],
      widths: [110, 320, 170]
    },
    'DeletedTombstones': {
      headers: ['ID', 'Type', 'DeletedAt'],
      widths: [150, 100, 170]
    },
    'AuditLogs': {
      headers: ['id', 'type', 'taskId', 'memberId', 'actorId', 'detail', 'createdAt'],
      widths: [160, 120, 140, 110, 110, 280, 170]
    }
  };

  var opsOrder = ['Tasks', 'Swaps', 'Leaves'];
  var sysOrder = ['AdminRoles', 'ArchivedMembers', 'AuthCredentials', 'DeletedTombstones', 'AuditLogs'];
  var knownSet = {};
  DEPARTMENT_SHEETS.concat(opsOrder).concat(sysOrder).forEach(function(n) { knownSet[n] = true; });

  // Đảm bảo sheet nghiệp vụ có đủ nếu chưa tồn tại (không xóa dữ liệu cũ)
  for (var oi = 0; oi < opsOrder.length; oi++) {
    var oname = opsOrder[oi];
    if (!ss.getSheetByName(oname)) {
      var osCreated = ss.insertSheet(oname);
      osCreated.appendRow(opsSchemas[oname].headers);
    }
  }

  // 1. Dọn sheet thừa (chỉ xóa Posts / Sheet1 / Trang tính1 hoặc sheet rỗng <= 1 dòng)
  var deletedSheets = [];
  var keptUnknownSheets = [];
  var allSheets = ss.getSheets();
  for (var i = 0; i < allSheets.length; i++) {
    var sh = allSheets[i];
    var sName = sh.getName();
    if (knownSet[sName]) continue;
    var lRow = sh.getLastRow();
    var isDeadName = (sName === 'Posts' || sName === 'Sheet1' || sName === 'Trang tính1');
    if (isDeadName || lRow <= 1) {
      if (ss.getSheets().length > 1) {
        try {
          ss.deleteSheet(sh);
          deletedSheets.push({ name: sName, lastRow: lRow, reason: isDeadName ? 'dead_or_default_sheet' : 'empty_sheet' });
        } catch (delErr) {
          keptUnknownSheets.push({ name: sName, lastRow: lRow, error: delErr.toString() });
        }
      }
    } else {
      keptUnknownSheets.push({ name: sName, lastRow: lRow });
    }
  }

  // 2. Quy chuẩn & làm đẹp 7 Sheet Ban chuyên môn
  var formattedDepartments = [];
  for (var d = 0; d < DEPARTMENT_SHEETS.length; d++) {
    var dName = DEPARTMENT_SHEETS[d];
    var dSheet = ss.getSheetByName(dName);
    if (!dSheet) {
      dSheet = ss.insertSheet(dName);
      dSheet.appendRow(deptHeaders);
    }
    try { dSheet.showSheet(); } catch (e) {}

    // Đảm bảo 11 tiêu đề chuẩn ở dòng 1 và định dạng text/number trước khi chuẩn hóa SĐT
    dSheet.getRange(1, 1, 1, deptHeaders.length).setValues([deptHeaders]);
    dSheet.getRange('A:H').setNumberFormat('@');
    dSheet.getRange('I:J').setNumberFormat('0');
    dSheet.getRange('K:K').setNumberFormat('@');
    trimBlankTail_(dSheet, deptHeaders.length, 30);

    var dLastRow = dSheet.getLastRow();
    var hdrRange = dSheet.getRange(1, 1, 1, deptHeaders.length);
    hdrRange
      .setBackground('#0f172a')
      .setFontColor('#ffffff')
      .setFontFamily('Be Vietnam Pro')
      .setFontSize(10)
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle')
      .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    dSheet.setRowHeight(1, 38);
    dSheet.setFrozenRows(1);

    if (dLastRow > 1) {
      var count = dLastRow - 1;
      var dataRange = dSheet.getRange(2, 1, count, deptHeaders.length);
      var vals = dataRange.getValues();

      // Chuẩn hóa cột SĐT (G) & ICE (H) giữ nguyên số 0 đầu, không làm mất dữ liệu dòng
      var phoneVals = [];
      for (var r = 0; r < count; r++) {
        var pG = cleanPhone(vals[r][6]);
        var pH = cleanPhone(vals[r][7]) || pG;
        phoneVals.push([pG ? ("'" + pG) : '', pH ? ("'" + pH) : '']);
      }
      dSheet.getRange(2, 7, count, 2).setValues(phoneVals);

      // Style đồng bộ theo bảng (batch matrix)
      var bgs = [];
      var fColors = [];
      var fWeights = [];
      for (var ri = 0; ri < count; ri++) {
        var rowBg = (ri % 2 === 1) ? '#f8fafc' : '#ffffff';
        var roleLower = String(vals[ri][4] || '').toLowerCase();
        var isOfficer = roleLower.indexOf('chủ nhiệm') !== -1 || roleLower.indexOf('trưởng ban') !== -1 || roleLower.indexOf('phó ban') !== -1;

        bgs.push([rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg, rowBg]);
        fColors.push([
          '#0369a1',
          '#0f172a',
          '#334155',
          '#334155',
          isOfficer ? '#0369a1' : '#0f172a',
          '#475569',
          '#047857',
          '#be123c',
          '#0369a1',
          '#0f766e',
          '#334155'
        ]);
        fWeights.push([
          'bold',
          'bold',
          'normal',
          'normal',
          isOfficer ? 'bold' : 'normal',
          'normal',
          'bold',
          'normal',
          'bold',
          'bold',
          'normal'
        ]);
      }

      dataRange
        .setFontFamily('Be Vietnam Pro')
        .setFontSize(10)
        .setVerticalAlignment('middle')
        .setBackgrounds(bgs)
        .setFontColors(fColors)
        .setFontWeights(fWeights);

      dSheet.getRange(2, 1, count, 1).setHorizontalAlignment('center');
      dSheet.getRange(2, 2, count, 1).setHorizontalAlignment('left').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
      dSheet.getRange(2, 3, count, 1).setHorizontalAlignment('center');
      dSheet.getRange(2, 4, count, 2).setHorizontalAlignment('left').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
      dSheet.getRange(2, 6, count, 6).setHorizontalAlignment('center');
      dSheet.setRowHeights(2, count, 30);
    }

    dSheet.getRange(1, 1, Math.max(1, dLastRow), deptHeaders.length)
      .setBorder(true, true, true, true, true, true, '#e2e8f0', SpreadsheetApp.BorderStyle.SOLID);

    var oldFilter = dSheet.getFilter();
    if (oldFilter) {
      try { oldFilter.remove(); } catch (e) {}
    }
    try {
      dSheet.getRange(1, 1, Math.max(1, dLastRow), deptHeaders.length).createFilter();
    } catch (e) {}

    for (var wi = 0; wi < deptWidths.length; wi++) {
      dSheet.setColumnWidth(wi + 1, deptWidths[wi]);
    }
    dSheet.setTabColor(deptColors[d % deptColors.length]);
    formattedDepartments.push({ name: dName, rows: Math.max(0, dLastRow - 1) });
  }

  // 3. Quy chuẩn & làm đẹp 3 Sheet Nghiệp vụ
  var formattedOps = [];
  for (var ok = 0; ok < opsOrder.length; ok++) {
    var opName = opsOrder[ok];
    var opSheet = ss.getSheetByName(opName);
    if (opSheet) {
      try { opSheet.showSheet(); } catch (e) {}
      var opConf = opsSchemas[opName];
      styleGenericTableSheet_(opSheet, opConf.headers, opConf.widths, opConf.headerBg, opConf.tabColor);
      formattedOps.push({ name: opName, rows: Math.max(0, opSheet.getLastRow() - 1) });
    }
  }

  // 4. Chuẩn hóa & ẩn gọn 4 Sheet Hệ thống
  var hiddenSystemSheets = [];
  for (var sk = 0; sk < sysOrder.length; sk++) {
    var sysName = sysOrder[sk];
    var sysSheet = ss.getSheetByName(sysName);
    if (sysSheet) {
      var sysConf = sysSchemas[sysName];
      styleGenericTableSheet_(sysSheet, sysConf.headers, sysConf.widths, '#334155', '#64748b');
      if (hideSystemSheets) {
        try { sysSheet.hideSheet(); } catch (e) {}
        hiddenSystemSheets.push(sysName);
      } else {
        try { sysSheet.showSheet(); } catch (e) {}
      }
    }
  }

  // 5. Sắp xếp lại thứ tự tab chuẩn: 7 Ban -> 3 Nghiệp vụ -> 4 Hệ thống
  var desiredOrder = DEPARTMENT_SHEETS.concat(opsOrder).concat(sysOrder);
  var pos = 1;
  for (var p = 0; p < desiredOrder.length; p++) {
    var tSheet = ss.getSheetByName(desiredOrder[p]);
    if (tSheet) {
      try {
        ss.setActiveSheet(tSheet);
        ss.moveActiveSheet(pos);
        pos++;
      } catch (e) {}
    }
  }

  SpreadsheetApp.flush();
  var finalOrder = ss.getSheets().map(function(s) {
    return { name: s.getName(), rows: Math.max(0, s.getLastRow() - 1), hidden: s.isSheetHidden() };
  });

  return {
    success: true,
    message: 'Đã dọn sheet thừa, quy chuẩn 11 cột và trình bày lại toàn bộ Google Sheet.',
    deletedSheets: deletedSheets,
    keptUnknownSheets: keptUnknownSheets,
    formattedDepartments: formattedDepartments,
    formattedOps: formattedOps,
    hiddenSystemSheets: hiddenSystemSheets,
    finalSheetOrder: finalOrder
  };
}
