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

var SEED_DATA = {
  "Ban Chủ Nhiệm": [
    {
      "id": "NTD2108",
      "hoTen": "Nguyễn Tiến Duy",
      "lop": "K13A.SPTOAN",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Phó chủ nhiệm",
      "yTe": "Bình thường",
      "sdt": "0399757027",
      "ice": "0399757027"
    },
    {
      "id": "LDH0912",
      "hoTen": "Lương Đình Hiếu",
      "lop": "K13.GDTC",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Trưởng ban cầu lông",
      "yTe": "Bình thường",
      "sdt": "0787246014",
      "ice": "0787246014"
    },
    {
      "id": "NLH1312",
      "hoTen": "Nguyễn Lê Hoàng",
      "lop": "K13-GDTC",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Phó chủ nhiệm",
      "yTe": "Bình thường",
      "sdt": "0827055999",
      "ice": "0827055999"
    },
    {
      "id": "TTTL1805",
      "hoTen": "Tào Thị Tuyết Linh",
      "lop": "K15D.GDTH",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Trưởng ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0394828197",
      "ice": "0394828197"
    },
    {
      "id": "HDP2106",
      "hoTen": "Hoàng Duy Phong",
      "lop": "K13B.SPTOAN",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Tổng thư ký",
      "yTe": "Bình thường",
      "sdt": "0971466280",
      "ice": "0971466280"
    },
    {
      "id": "TCT0803",
      "hoTen": "Triệu Chiến Thái",
      "lop": "K13.SPLS",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Trưởng ban Bóng Chuyền",
      "yTe": "Bình thường",
      "sdt": "0354269904",
      "ice": "0354269904"
    },
    {
      "id": "TVT3006",
      "hoTen": "Trần Văn Tiệp",
      "lop": "K13-GDTC",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Chủ nhiệm clb",
      "yTe": "Bình thường",
      "sdt": "082214976",
      "ice": "082214976"
    },
    {
      "id": "LNT1805",
      "hoTen": "Lương Nhật Tân",
      "lop": "K13-GDTC",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Thủ quỹ",
      "yTe": "Bình thường",
      "sdt": "0822131805",
      "ice": "0822131805"
    },
    {
      "id": "NQD1509",
      "hoTen": "Ngô Quang Đoàn",
      "lop": "K15C.GDTC",
      "boMon": "Ban Chủ Nhiệm",
      "chucVu": "Trưởng ban bóng đá nam",
      "yTe": "Bình thường",
      "sdt": "0867322795",
      "ice": "0867322795"
    }
  ],
  "Ban Nhân Sự": [
    {
      "id": "DMC0806",
      "hoTen": "Đỗ Mạnh Cường",
      "lop": "K13.GDTC",
      "boMon": "Ban Nhân Sự",
      "chucVu": "Trưởng ban nhân sự",
      "yTe": "Bình thường",
      "sdt": "",
      "ice": ""
    },
    {
      "id": "NHN1502",
      "hoTen": "Nguyễn Hoài Nam",
      "lop": "K13B.SPToan",
      "boMon": "Ban Nhân Sự",
      "chucVu": "Phó ban nhân sự",
      "yTe": "Bình thường",
      "sdt": "",
      "ice": ""
    },
    {
      "id": "NTDL0303",
      "hoTen": "Nguyễn Thị Diệu Linh",
      "lop": "K15A.GDTH",
      "boMon": "Ban Nhân Sự",
      "chucVu": "Phó ban nhân sự",
      "yTe": "Bình thường",
      "sdt": "0967182101",
      "ice": "0967182101"
    }
  ],
  "Ban Bóng Chuyền": [
    {
      "id": "NLA0611",
      "hoTen": "Nguyễn Long An",
      "lop": "K12NNA",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "",
      "ice": ""
    },
    {
      "id": "NDA0407",
      "hoTen": "Nguyễn Đức Anh",
      "lop": "K16-KHTN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0862020080",
      "ice": "0862020080"
    },
    {
      "id": "TMA1812",
      "hoTen": "Trần Minh Anh",
      "lop": "K15B.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0862231812",
      "ice": "0862231812"
    },
    {
      "id": "LTTB2810",
      "hoTen": "Lò Thị Thảo Biên",
      "lop": "K15C.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0333014010",
      "ice": "0333014010"
    },
    {
      "id": "VHB0201",
      "hoTen": "Vương Hoàng Bắc",
      "lop": "K16B.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành Viên",
      "yTe": "Bình thường",
      "sdt": "0356749335",
      "ice": "0356749335"
    },
    {
      "id": "BTC2907",
      "hoTen": "Bùi Thu Cúc",
      "lop": "K16A.SPDIA",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0362105729",
      "ice": "0362105729"
    },
    {
      "id": "TPD2809",
      "hoTen": "Tòng Phương Duy",
      "lop": "K15C-GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Phó ban chuyên môn",
      "yTe": "Bình thường",
      "sdt": "0829782899",
      "ice": "0829782899"
    },
    {
      "id": "HDD2302",
      "hoTen": "Hà Đức Dũng",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0338578667",
      "ice": "0338578667"
    },
    {
      "id": "TTD0302",
      "hoTen": "Trần Tiến Dũng",
      "lop": "K16.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0342344521",
      "ice": "0342344521"
    },
    {
      "id": "BTD2411",
      "hoTen": "Bùi Trịnh Dương",
      "lop": "K16. QTDVDL",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0374136827",
      "ice": "0374136827"
    },
    {
      "id": "HCTD1207",
      "hoTen": "Hoàng Châu Thái Dương",
      "lop": "K15C.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0366289127",
      "ice": "0366289127"
    },
    {
      "id": "DTBD3008",
      "hoTen": "Đinh Thị Bình Dương",
      "lop": "K48C-GDMN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0382247405",
      "ice": "0382247405"
    },
    {
      "id": "TTHG1803",
      "hoTen": "Trương Thị Hà Giang",
      "lop": "K16.Sp Toán",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0862394839",
      "ice": "0862394839"
    },
    {
      "id": "PMH2211",
      "hoTen": "Phạm Minh Hiếu",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0865789135",
      "ice": "0865789135"
    },
    {
      "id": "NTTH0403",
      "hoTen": "Nguyễn Thị Thanh Hoa",
      "lop": "K15B.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0353992007",
      "ice": "0353992007"
    },
    {
      "id": "MCH0312",
      "hoTen": "Ma Công Hoàng",
      "lop": "K14.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0325481411",
      "ice": "0325481411"
    },
    {
      "id": "LMH0208",
      "hoTen": "Lê Minh Hùng",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0837430777",
      "ice": "0837430777"
    },
    {
      "id": "PTH2409",
      "hoTen": "Phạm Thị Hạnh",
      "lop": "K16.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0392736086",
      "ice": "0392736086"
    },
    {
      "id": "DMH2510",
      "hoTen": "Đinh Minh Hằng",
      "lop": "K16B.VAN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0985983840",
      "ice": "0985983840"
    },
    {
      "id": "TCK0603",
      "hoTen": "Trần Công Kiên",
      "lop": "K14- GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0357397824",
      "ice": "0357397824"
    },
    {
      "id": "TTL3108",
      "hoTen": "Trịnh Thị Lan",
      "lop": "K16A.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0369375145",
      "ice": "0369375145"
    },
    {
      "id": "HKL2104",
      "hoTen": "Hà Khánh Linh",
      "lop": "K16D.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0982471505",
      "ice": "0982471505"
    },
    {
      "id": "VTTL1012",
      "hoTen": "Vũ Thị Thuỳ Linh",
      "lop": "K49.GDMN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0347515236",
      "ice": "0347515236"
    },
    {
      "id": "DHL3005",
      "hoTen": "Đỗ Hiền Linh",
      "lop": "K13A-SPAnh",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0386159238",
      "ice": "0386159238"
    },
    {
      "id": "GVL1911",
      "hoTen": "Giàng Văn Long",
      "lop": "K16.SP Địa",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0372084594",
      "ice": "0372084594"
    },
    {
      "id": "LTHM0803",
      "hoTen": "Lê Thị Hồng Minh",
      "lop": "K13E.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Phó ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0829488725",
      "ice": "0829488725"
    },
    {
      "id": "LTN1207",
      "hoTen": "Lê Thảo Nhi",
      "lop": "K16.SP Hoá",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0917775464",
      "ice": "0917775464"
    },
    {
      "id": "TTYN2111",
      "hoTen": "Trần Thị Yến Nhi",
      "lop": "K15A. SP Toán",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0988473222",
      "ice": "0988473222"
    },
    {
      "id": "NPN2309",
      "hoTen": "Nguyễn Phương Như",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0936536859",
      "ice": "0936536859"
    },
    {
      "id": "NTKO1901",
      "hoTen": "Nguyễn Thị Kim Oanh",
      "lop": "k16B. spvăn",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0334337410",
      "ice": "0334337410"
    },
    {
      "id": "HDP2106",
      "hoTen": "Hoàng Duy Phong",
      "lop": "K13B.SPTOAN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0971466280",
      "ice": "0971466280"
    },
    {
      "id": "LMP0308",
      "hoTen": "Lê Minh Phong",
      "lop": "k15A-SPVL",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0971154906",
      "ice": "0971154906"
    },
    {
      "id": "DTP2203",
      "hoTen": "Đặng Thanh Phong",
      "lop": "K15A.CNTT",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0564067036",
      "ice": "0564067036"
    },
    {
      "id": "DHQP2004",
      "hoTen": "Đặng Hữu Quốc Pháp",
      "lop": "K16A.SPDIA",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0356869620",
      "ice": "0356869620"
    },
    {
      "id": "HTP1608",
      "hoTen": "Hồ Tấn Phát",
      "lop": "K15.SPKHTN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0369724633",
      "ice": "0369724633"
    },
    {
      "id": "DHP2510",
      "hoTen": "Đinh Hồng Phú",
      "lop": "K16.SP Tin",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0962107151",
      "ice": "0962107151"
    },
    {
      "id": "TCS1206",
      "hoTen": "Trần Cao Sơn",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0862384582",
      "ice": "0862384582"
    },
    {
      "id": "LTTT0210",
      "hoTen": "Lê Thị Tâm Thanh",
      "lop": "K16A.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0334741502",
      "ice": "0334741502"
    },
    {
      "id": "MTT2508",
      "hoTen": "Ma Thị Thuyết",
      "lop": "K15A.GDMN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0833226289",
      "ice": "0833226289"
    },
    {
      "id": "TCT0308",
      "hoTen": "Triệu Chiến Thái",
      "lop": "K13.SPLSU",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Trưởng ban Bóng chuyền",
      "yTe": "Bình thường",
      "sdt": "0354269904",
      "ice": "0354269904"
    },
    {
      "id": "BAT1003",
      "hoTen": "Bùi Anh Thương",
      "lop": "K15C.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0349403164",
      "ice": "0349403164"
    },
    {
      "id": "HTPT1709",
      "hoTen": "Hà Thị Phương Thảo",
      "lop": "K15C.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0988852507",
      "ice": "0988852507"
    },
    {
      "id": "KVHT2207",
      "hoTen": "Kiều Vũ Hồng Thảo",
      "lop": "K15A.SP Toán",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0867733592",
      "ice": "0867733592"
    },
    {
      "id": "PMT1908",
      "hoTen": "Phùng Minh Thảo",
      "lop": "K15C.SPVAN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0386616269",
      "ice": "0386616269"
    },
    {
      "id": "LNT2108",
      "hoTen": "Lò Ngọc Thế",
      "lop": "K15A.KTD",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0914270871",
      "ice": "0914270871"
    },
    {
      "id": "MTT1209",
      "hoTen": "Mai Thị Trang",
      "lop": "K15B.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0397056215",
      "ice": "0397056215"
    },
    {
      "id": "STQT2011",
      "hoTen": "Sầm Thị Quỳnh Trang",
      "lop": "K15A. SP DIA LI",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0795110756",
      "ice": "0795110756"
    },
    {
      "id": "HNT1706",
      "hoTen": "Hoàng Ngọc Trâm",
      "lop": "K16A.SPANH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0962425044",
      "ice": "0962425044"
    },
    {
      "id": "HBT2510",
      "hoTen": "Hờ Bá Trưởng",
      "lop": "K15B-SPTOAN",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0347598476",
      "ice": "0347598476"
    },
    {
      "id": "TMT1404",
      "hoTen": "Trần Mạnh Tuấn",
      "lop": "K15B-GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0877661191",
      "ice": "0877661191"
    },
    {
      "id": "NNT3009",
      "hoTen": "Nguyễn Như Tài",
      "lop": "K16.GDTC",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0968580853",
      "ice": "0968580853"
    },
    {
      "id": "TVT0912",
      "hoTen": "Trần Văn Tài",
      "lop": "K15D.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0965554923",
      "ice": "0965554923"
    },
    {
      "id": "VQT1204",
      "hoTen": "Vì Quang Tạo",
      "lop": "K14 CNTT",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành Viên",
      "yTe": "Bình thường",
      "sdt": "0393224983",
      "ice": "0393224983"
    },
    {
      "id": "NTTV2308",
      "hoTen": "Nguyễn Thị Thảo Vân",
      "lop": "K15B.GDTH",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0856076668",
      "ice": "0856076668"
    },
    {
      "id": "MTD0212",
      "hoTen": "Mai Thế Đăng",
      "lop": "K15A-SPVL",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0399732007",
      "ice": "0399732007"
    },
    {
      "id": "LTD1409",
      "hoTen": "Lường Thành Đạt",
      "lop": "K14.GDMN.VHVL",
      "boMon": "Ban Bóng Chuyền",
      "chucVu": "Thành viên",
      "yTe": "Bình thường",
      "sdt": "0339416044",
      "ice": "0339416044"
    }
  ],
  "Ban Bóng Đá Nam": [
    {
      "id": "NQA1302",
      "hoTen": "Ngô Quốc An",
      "lop": "k15A-GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0789377952",
      "ice": "0789377952"
    },
    {
      "id": "PTA0808",
      "hoTen": "Phạm Tuấn Anh",
      "lop": "K15A GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0385202407",
      "ice": "0385202407"
    },
    {
      "id": "DPA1711",
      "hoTen": "Đoàn Phan Anh",
      "lop": "K16A.CĐT",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0835122299",
      "ice": "0835122299"
    },
    {
      "id": "LMC0801",
      "hoTen": "Lê Minh Chiến",
      "lop": "K15A.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0963230064",
      "ice": "0963230064"
    },
    {
      "id": "DDC3007",
      "hoTen": "Đặng Duy Cương",
      "lop": "K16A QTKD",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0931762637",
      "ice": "0931762637"
    },
    {
      "id": "TMH0103",
      "hoTen": "Trần Mạnh Hà",
      "lop": "K15A.Kinh tế",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0912491307",
      "ice": "0912491307"
    },
    {
      "id": "DVH1303",
      "hoTen": "Đặng Văn Hùng",
      "lop": "K16B-GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0364917959",
      "ice": "0364917959"
    },
    {
      "id": "NGH0108",
      "hoTen": "Nguyễn Gia Hưng",
      "lop": "K16A-CDT",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0972789358",
      "ice": "0972789358"
    },
    {
      "id": "LVH1810",
      "hoTen": "Lê Văn Hướng",
      "lop": "K16B-CDT",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0912296068",
      "ice": "0912296068"
    },
    {
      "id": "CSH1102",
      "hoTen": "Cao Sơn Hải",
      "lop": "K15C.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0981482364",
      "ice": "0981482364"
    },
    {
      "id": "VNH0902",
      "hoTen": "Vũ Ngọc Hải",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0982091671",
      "ice": "0982091671"
    },
    {
      "id": "TVL1408",
      "hoTen": "Trần Văn Long",
      "lop": "K15A-GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0936864936",
      "ice": "0936864936"
    },
    {
      "id": "LHTN2902",
      "hoTen": "Lưu Hữu Thiện Nhân",
      "lop": "k16A.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0916173056",
      "ice": "0916173056"
    },
    {
      "id": "VKP0310",
      "hoTen": "Vũ Kim Phúc",
      "lop": "K15A-KTĐ",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0977323116",
      "ice": "0977323116"
    },
    {
      "id": "BVQ3009",
      "hoTen": "Bùi Việt Quang",
      "lop": "K16B-GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0364036198",
      "ice": "0364036198"
    },
    {
      "id": "VVMQ1809",
      "hoTen": "Vũ Văn Minh Quân",
      "lop": "K15A.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0393902677",
      "ice": "0393902677"
    },
    {
      "id": "NQT1112",
      "hoTen": "Nguyễn Quang Thắng",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0395662248",
      "ice": "0395662248"
    },
    {
      "id": "NAT0408",
      "hoTen": "Nguyễn Anh Tuấn",
      "lop": "K16A.SPDIA",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0329055362",
      "ice": "0329055362"
    },
    {
      "id": "TMT1404",
      "hoTen": "Trần Mạnh Tuấn",
      "lop": "K15B.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Phó Ban",
      "yTe": "Bình thường",
      "sdt": "0877661191",
      "ice": "0877661191"
    },
    {
      "id": "NQD1509",
      "hoTen": "Ngô Quang Đoàn",
      "lop": "K15C.GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "Trưởng ban bóng đá nam",
      "yTe": "Bình thường",
      "sdt": "0867322795",
      "ice": "0867322795"
    },
    {
      "id": "CMD0402",
      "hoTen": "Chu Minh Đức",
      "lop": "k15A-GDTC",
      "boMon": "Ban Bóng Đá Nam",
      "chucVu": "thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0394594078",
      "ice": "0394594078"
    }
  ],
  "Ban Bóng Đá Nữ": [
    {
      "id": "TPC1107",
      "hoTen": "Trần Phương Cúc",
      "lop": "K15ASPSU",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0868208922",
      "ice": "0868208922"
    },
    {
      "id": "DTH0111",
      "hoTen": "Đồng Thanh Hiền",
      "lop": "K15C SPTOAN",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0398509120",
      "ice": "0398509120"
    },
    {
      "id": "NTNH1912",
      "hoTen": "Nguyễn Thị Ngọc Huyền",
      "lop": "K14B.NNA",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0982636974",
      "ice": "0982636974"
    },
    {
      "id": "NTHH1401",
      "hoTen": "Nguyễn Trần Huyền Hạnh",
      "lop": "K14C.GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên bóng đá nữ",
      "yTe": "Bình thường",
      "sdt": "0915748614",
      "ice": "0915748614"
    },
    {
      "id": "PTH2409",
      "hoTen": "Phạm Thị Hạnh",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0392736086",
      "ice": "0392736086"
    },
    {
      "id": "NTLH1203",
      "hoTen": "Nguyễn Thị Lâm Hằng",
      "lop": "K15B.KT",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0373256635",
      "ice": "0373256635"
    },
    {
      "id": "LTKK2504",
      "hoTen": "Lê Thị Kim Khánh",
      "lop": "K16B-GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0348135923",
      "ice": "0348135923"
    },
    {
      "id": "LTL0902",
      "hoTen": "Lương Thanh Lam",
      "lop": "k16. SP Hoá",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0829262712",
      "ice": "0829262712"
    },
    {
      "id": "NTL0912",
      "hoTen": "Nguyễn Thị Linh",
      "lop": "K16B-NNA",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0335402186",
      "ice": "0335402186"
    },
    {
      "id": "TTTL1805",
      "hoTen": "Tào Thị Tuyết Linh",
      "lop": "K15D.GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0394828197",
      "ice": "0394828197"
    },
    {
      "id": "NTKL1305",
      "hoTen": "Nguyễn Thị Khánh Ly",
      "lop": "K15G.GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0336821586",
      "ice": "0336821586"
    },
    {
      "id": "VQM1712",
      "hoTen": "Vũ Quỳnh Mai",
      "lop": "K15A-GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0865563238",
      "ice": "0865563238"
    },
    {
      "id": "TTTN1610",
      "hoTen": "Trần Thị Tuyết Nhung",
      "lop": "K16D.GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0962118003",
      "ice": "0962118003"
    },
    {
      "id": "MTMT1305",
      "hoTen": "Ma Thị Mai Thoa",
      "lop": "K16A.SPTOAN",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0962729061",
      "ice": "0962729061"
    },
    {
      "id": "LTT1001",
      "hoTen": "La Thị Thuý",
      "lop": "K15A.SP SU",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0347685459",
      "ice": "0347685459"
    },
    {
      "id": "NTT2407",
      "hoTen": "Nguyễn Thị Thuận",
      "lop": "K14G-GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0967683506",
      "ice": "0967683506"
    },
    {
      "id": "PAT2011",
      "hoTen": "Phạm Anh Thư",
      "lop": "K16A.GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0344821428",
      "ice": "0344821428"
    },
    {
      "id": "HTTT2211",
      "hoTen": "Hoàng Thị Thanh Thảo",
      "lop": "K14G-GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0354100952",
      "ice": "0354100952"
    },
    {
      "id": "NTPT2604",
      "hoTen": "Nguyễn Thị Phương Thảo",
      "lop": "K16A- GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0385256670",
      "ice": "0385256670"
    },
    {
      "id": "NBT0605",
      "hoTen": "Nguyễn Bảo Trâm",
      "lop": "K16B-GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0962857725",
      "ice": "0962857725"
    },
    {
      "id": "LTNT2912",
      "hoTen": "Lường Thị Ngọc Tuyến",
      "lop": "K14-GDCT",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0343797536",
      "ice": "0343797536"
    },
    {
      "id": "HHTV0511",
      "hoTen": "Hoàng Hà Thanh Vân",
      "lop": "K15B.GDTC",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0868057090",
      "ice": "0868057090"
    },
    {
      "id": "TTHY0308",
      "hoTen": "Trần Thị Hoa Yên",
      "lop": "K15D.GDTH",
      "boMon": "Ban Bóng Đá Nữ",
      "chucVu": "Thành viên ban bóng đá",
      "yTe": "Bình thường",
      "sdt": "0345826551",
      "ice": "0345826551"
    }
  ],
  "Ban Cầu Lông": [
    {
      "id": "LDH0912",
      "hoTen": "Lương Đình Hiếu",
      "lop": "K13.GDTC",
      "boMon": "Ban Cầu Lông",
      "chucVu": "Trưởng ban cầu lông",
      "yTe": "Bình thường",
      "sdt": "0787246014",
      "ice": "0787246014"
    },
    {
      "id": "DDH1011",
      "hoTen": "Đinh Đức Huy",
      "lop": "K15A.GDTC",
      "boMon": "Ban Cầu Lông",
      "chucVu": "Phó ban cầu lông",
      "yTe": "Bình thường",
      "sdt": "0362936958",
      "ice": "0362936958"
    }
  ],
  "Ban Truyền Thông": [
    {
      "id": "TTNA0809",
      "hoTen": "Trương Thị Ngọc Anh",
      "lop": "K15.SP Vật lí",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0944212679",
      "ice": "0944212679"
    },
    {
      "id": "PTND2909",
      "hoTen": "Phạm Thị Ngọc Duyên",
      "lop": "K15E.GDTH",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0379230662",
      "ice": "0379230662"
    },
    {
      "id": "DNHH2205",
      "hoTen": "Đỗ Nguyệt Hải Hà",
      "lop": "K15A SP Toán",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0335897056",
      "ice": "0335897056"
    },
    {
      "id": "TTTL1805",
      "hoTen": "Tào Thị Tuyết Linh",
      "lop": "K15D.GDTH",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Trưởng ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0394828197",
      "ice": "0394828197"
    },
    {
      "id": "LKN1707",
      "hoTen": "Lê Kim Ngân",
      "lop": "K15E.GDTH",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0376009544",
      "ice": "0376009544"
    },
    {
      "id": "BTP2006",
      "hoTen": "Bùi Thị Phương",
      "lop": "K48C GDMN",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0338540588",
      "ice": "0338540588"
    },
    {
      "id": "LTTP1710",
      "hoTen": "Lê Thị Thu Phương",
      "lop": "K15E.GDTH",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0362495007",
      "ice": "0362495007"
    },
    {
      "id": "VMQ2311",
      "hoTen": "Vũ Minh Quang",
      "lop": "K15.GDTC",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Phó ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0866189811",
      "ice": "0866189811"
    },
    {
      "id": "LTTT2112",
      "hoTen": "Lê Thị Thu Thương",
      "lop": "K13G.GDTH",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0704128206",
      "ice": "0704128206"
    },
    {
      "id": "NNT2202",
      "hoTen": "Nguyễn Nhật Tân",
      "lop": "K16 SP Vật Lý",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0396291862",
      "ice": "0396291862"
    },
    {
      "id": "PTD2507",
      "hoTen": "Phạm Tiến Đạt",
      "lop": "K16.GDTC",
      "boMon": "Ban Truyền Thông",
      "chucVu": "Thành viên ban truyền thông",
      "yTe": "Bình thường",
      "sdt": "0967395691",
      "ice": "0967395691"
    }
  ]
};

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
  
  // Merge params
  if (postData) {
    for (var key in postData) {
      if (params[key] === undefined) params[key] = postData[key];
    }
  }

  var action = params.action || '';
  var responseData = { success: false, message: 'Hành động không hợp lệ: ' + action };

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // 0. CHẠY THIẾT LẬP TỰ ĐỘNG TỪ XA
    if (action === 'setup') {
      setupMultiSheetDatabase();
      responseData = { success: true, message: 'Đã hoàn tất dọn dẹp và khởi tạo 7 ban cùng dữ liệu 125 thành viên chuẩn 8 cột!' };
    }
    // 1. ĐĂNG NHẬP (Tìm kiếm thông minh theo Mã ID, MSSV, SĐT đã chuẩn hóa hoặc Họ tên)
    else if (action === 'login') {
      var rawIdent = String(params.identifier || '').trim();
      var identifier = rawIdent.toLowerCase();
      if (!identifier) {
        responseData = { success: false, message: 'Vui lòng nhập Mã ID, MSSV hoặc Số điện thoại' };
      } else {
        var allMembers = getAllMembersFromDepartments(ss);
        var foundMember = null;
        var hasLetters = /[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF]/.test(rawIdent);
        var cleanIdentPhone = !hasLetters ? cleanPhone(rawIdent) : '';
        var byIdMatch = null;
        var byCodeMatch = null;
        var byPhoneMatch = null;
        var byNameMatch = null;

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
        if (chosen) {
          foundMember = JSON.parse(JSON.stringify(chosen));
        }

        if (foundMember) {
          var suppliedHash = String(params.passwordHash || '').trim().toLowerCase();
          if (suppliedHash) {
            var authMap = getAuthCredentialsMap(ss);
            var expectedHash = authMap[String(foundMember.id || '').toUpperCase()] || DEFAULT_PASS_HASH_HEX;
            if (suppliedHash !== expectedHash) {
              responseData = { success: false, code: 'WRONG_PASSWORD', message: 'Mật khẩu chưa chính xác.' };
              return createJsonResponse(responseData);
            }
          }
          responseData = { success: true, member: foundMember };
        } else {
          responseData = { success: false, message: 'Không tìm thấy thành viên: ' + rawIdent };
        }
      }
    }
    // 2. ĐỒNG BỘ TOÀN BỘ DỮ LIỆU APP (syncAll)
    else if (action === 'syncAll') {
      var memberId = (params.memberId || '').trim();
      var membersList = getAllMembersFromDepartments(ss);
      var currentMember = null;
      if (memberId) {
        for (var k = 0; k < membersList.length; k++) {
          if (membersList[k].id === memberId) {
            if (!currentMember) {
              currentMember = JSON.parse(JSON.stringify(membersList[k]));
            } else {
              if (membersList[k].isAdmin && !currentMember.isAdmin) {
                currentMember.isAdmin = true;
                currentMember.isShiftLeader = true;
                currentMember.chucVu = membersList[k].chucVu;
                currentMember.boMon = membersList[k].boMon;
              } else if (membersList[k].isShiftLeader && !currentMember.isShiftLeader) {
                currentMember.isShiftLeader = true;
                currentMember.chucVu = membersList[k].chucVu;
                currentMember.boMon = membersList[k].boMon;
              } else {
                currentMember.isAdmin = currentMember.isAdmin || membersList[k].isAdmin;
                currentMember.isShiftLeader = currentMember.isShiftLeader || membersList[k].isShiftLeader;
              }
              if (!currentMember.sdt && membersList[k].sdt) {
                currentMember.sdt = membersList[k].sdt;
                currentMember.ice = membersList[k].sdt;
              }
              if (!currentMember.ice && membersList[k].ice) {
                currentMember.ice = membersList[k].ice;
              }
            }
          }
        }
      }

      var tasksList = getTasksList(ss);
      var swapsList = getSwapsList(ss);
      var leavesList = getLeavesList(ss);
      var tombstones = getDeletedTombstones(ss);

      responseData = {
        success: true,
        member: currentMember,
        membersList: membersList,
        tasks: tasksList,
        swaps: swapsList,
        leaves: leavesList,
        deletedTaskIds: tombstones.taskIds,
        deletedMemberIds: tombstones.memberIds
      };
    }
    // 3. ĐĂNG KÝ CA TRỰC (claimTask)
    else if (action === 'claimTask') {
      responseData = withScriptLock_(function() {
        return handleClaimTask(ss, params.taskId, params.memberId, params.waitlist === 'true' || params.waitlist === true);
      });
    }
    // 4. XIN RÚT CA (withdrawTask)
    else if (action === 'withdrawTask') {
      responseData = withScriptLock_(function() {
        return handleWithdrawTask(ss, params.taskId, params.memberId, params.reason || '');
      });
    }
    // 5. ĐIỂM DANH HIỆN TRƯỜNG BẰNG QR (checkinMember)
    else if (action === 'checkinMember') {
      responseData = withScriptLock_(function() {
        return handleCheckinMember(ss, params.taskId, params.memberId, params.adminId);
      });
    }
    // 6. TẠO CA TRỰC MỚI (createTask)
    else if (action === 'createTask') {
      var taskObj = params.task ? parseJsonSafe(params.task, null) : params;
      responseData = withScriptLock_(function() {
        return handleCreateTask(ss, taskObj);
      });
    }
    // 7. XÓA LỆNH ĐIỀU ĐỘNG (deleteTask)
    else if (action === 'deleteTask') {
      responseData = withScriptLock_(function() {
        return handleDeleteTask(ss, params.taskId);
      });
    }
    // 8. ĐỒNG BỘ ĐƠN ĐỔI CA & XIN VẮNG (createSwap / createLeave / resolveSwap / resolveLeave)
    else if (action === 'createSwap') {
      var swapObj = params.swap ? parseJsonSafe(params.swap, null) : params;
      responseData = withScriptLock_(function() { return handleCreateSwap(ss, swapObj); });
    }
    else if (action === 'createLeave') {
      var leaveObj = params.leave ? parseJsonSafe(params.leave, null) : params;
      responseData = withScriptLock_(function() { return handleCreateLeave(ss, leaveObj); });
    }
    else if (action === 'resolveSwap') {
      responseData = withScriptLock_(function() {
        return handleResolveSwap(ss, params.swapId || params.id, params.status, params.resolvedBy);
      });
    }
    else if (action === 'resolveLeave') {
      responseData = withScriptLock_(function() {
        return handleResolveLeave(ss, params.leaveId || params.id, params.status, params.resolvedBy);
      });
    }
    // 10. CẬP NHẬT HỒ SƠ THÀNH VIÊN VÀ ĐỒNG BỘ GOOGLE SHEET (updateProfile)
    else if (action === 'updateProfile') {
      responseData = withScriptLock_(function() {
        return handleUpdateProfile(
          ss,
          params.memberId,
          params.lop,
          params.sdt,
          params.ice,
          params.yTe,
          params.hoTen,
          params.studentCode,
          params.chucVu,
          params.boMon,
          params.adminActorId || ''
        );
      });
    }
    // 11. CẬP NHẬT PHÂN QUYỀN ADMIN / TRƯỞNG CA (updateMemberRole)
    else if (action === 'updateMemberRole') {
      var memberId = params.memberId;
      var isAdmin = params.isAdmin === 'true' || params.isAdmin === true;
      var isShiftLeader = params.isShiftLeader === 'true' || params.isShiftLeader === true;
      var adminActorId = params.adminActorId || '';
      responseData = withScriptLock_(function() {
        return handleUpdateMemberRole(ss, memberId, isAdmin, isShiftLeader, adminActorId);
      });
    }
    // 12. ĐIỀU CHỈNH SỐ CA TRỰC / SINH HOẠT THỦ CÔNG CHO ADMIN (adjustMemberShifts)
    else if (action === 'adjustMemberShifts') {
      var memberId = params.memberId;
      var delta = Number(params.delta) || 0;
      var reason = params.reason || '';
      var adminActorId = params.adminActorId || '';
      var metric = params.metric || 'shift';
      responseData = withScriptLock_(function() {
        return handleAdjustMemberShifts(ss, memberId, delta, reason, adminActorId, metric);
      });
    }
    // 13. TỰ ĐĂNG KÝ / ADMIN THÊM THÀNH VIÊN MỚI
    else if (action === 'registerMember' || action === 'addMember') {
      var mObj = params.member ? parseJsonSafe(params.member, null) : params;
      responseData = withScriptLock_(function() {
        return handleAddOrRegisterMember(ss, mObj, action === 'addMember' ? 'add' : 'register', params.adminActorId || '');
      });
    }
    // 14. ADMIN XÓA THÀNH VIÊN KHỎI CLB (Archive + Tombstone + Xóa toàn Sheet Ban)
    else if (action === 'deleteMember') {
      responseData = withScriptLock_(function() {
        return handleDeleteMember(ss, params.memberId, params.adminActorId || '');
      });
    }
    // 15. ĐỔI MẬT KHẨU ĐỒNG BỘ XUYÊN THIẾT BỊ (AuthCredentials SHA-256)
    else if (action === 'updatePassword') {
      responseData = withScriptLock_(function() {
        return handleUpdatePassword(ss, params.memberId, params.oldPasswordHash, params.newPasswordHash);
      });
    }
    // 16. KIỂM TRA & TỐI ƯU TRÌNH BÀY GOOGLE SHEET (inspectSheets / optimizeSheets / cleanupTestTasks)
    else if (action === 'inspectSheets') {
      responseData = handleInspectSheets(ss);
    }
    else if (action === 'optimizeSheets') {
      if (!isActorAdminServer(ss, params.adminActorId || '')) {
        responseData = { success: false, message: 'Chỉ Quản trị viên mới có quyền tối ưu hóa Google Sheet.' };
      } else {
        var hideSys = params.hideSystem !== 'false' && params.hideSystem !== false;
        responseData = withScriptLock_(function() {
          return handleOptimizeAndBeautifySheets(ss, hideSys);
        });
      }
    }
    else if (action === 'cleanupTestTasks') {
      if (!isActorAdminServer(ss, params.adminActorId || '')) {
        responseData = { success: false, message: 'Chỉ Quản trị viên mới có quyền dọn dẹp dữ liệu kiểm thử.' };
      } else {
        responseData = withScriptLock_(function() {
          return handleCleanupTestTasks(ss);
        });
      }
    }

  } catch(error) {
    responseData = { success: false, message: 'Lỗi máy chủ: ' + error.toString() };
  }

  return createJsonResponse(responseData);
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
function getAllMembersFromDepartments(ss) {
  var membersMap = {};
  var order = [];
  var tombstones = getDeletedTombstones(ss);
  var deletedMemberMap = {};
  for (var di = 0; di < (tombstones.memberIds || []).length; di++) {
    deletedMemberMap[String(tombstones.memberIds[di]).toUpperCase()] = true;
  }
  var authMap = getAuthCredentialsMap(ss);

  // Đọc danh sách ca trực để tính số ca hoàn thành thực tế từ Tasks sheet
  var taskSheet = ss.getSheetByName('Tasks');
  var taskShiftCheckins = {};
  var taskActivityCheckins = {};
  if (taskSheet) {
    try {
      var tRows = taskSheet.getDataRange().getValues();
      if (tRows.length > 1) {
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
  }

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
            membersMap[rId].isShiftLeader = (rIsLeader === true || String(rIsLeader).toLowerCase() === 'true');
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
  if (s.indexOf('84') === 0 && s.length >= 11) {
    s = '0' + s.substring(2);
  } else if (s.indexOf('0') !== 0 && s.length === 9) {
    s = '0' + s;
  }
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
function getTasksList(ss) {
  var sheet = ss.getSheetByName('Tasks');
  if (!sheet) return [];
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var headers = rows[0];
  var tasks = [];
  var seenIds = {};
  var seenSemantics = {};
  for (var i = 1; i < rows.length; i++) {
    var t = rowToObject(headers, rows[i]);
    if (!t) continue;
    var tid = String(t.id || '').trim();
    var semKey = (String(t.title || '').trim().toLowerCase()) + '|' + (String(t.time || '').trim().toLowerCase()) + '|' + (String(t.location || '').trim().toLowerCase());
    if (tid && seenIds[tid]) continue;
    if (semKey && seenSemantics[semKey]) continue;
    if (tid) seenIds[tid] = true;
    if (semKey) seenSemantics[semKey] = true;

    t.quota = Number(t.quota) || 6;
    t.joinedMembers = parseJsonSafe(t.joinedMembers, []);
    t.assignedMembers = parseJsonSafe(t.assignedMembers, []);
    t.waitlist = parseJsonSafe(t.waitlist, []);
    t.checkedInMembers = parseJsonSafe(t.checkedInMembers, []);
    t.checkinLogs = parseJsonSafe(t.checkinLogs, []);
    t.departmentQuotas = parseJsonSafe(t.departmentQuotas, {});
    t.category = (String(t.category || '').trim() === 'activity') ? 'activity' : 'shift';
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

      // Nếu có người trong hàng chờ, đôn lên vị trí chính thức
      var quota = Number(rows[i][headers.indexOf('quota')]) || 6;
      if (wait.length > 0 && (joined.length + assigned.length) < quota) {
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
    quota: Number(taskObj.quota) || 6,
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
    var lastRow = sheet.getLastRow();
    if (lastRow > 501) {
      sheet.deleteRows(2, lastRow - 501);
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

    if (hoTen !== undefined && hoTen !== null && String(hoTen).trim() !== '') {
      s.getRange(rowNum, 2).setValue(String(hoTen).trim());
    }
    if (lop !== undefined && lop !== null && String(lop).trim() !== '') {
      s.getRange(rowNum, 3).setValue(String(lop).trim());
    }
    if (matchedRows.length === 1 && cleanBoMon) {
      s.getRange(rowNum, 4).setValue(cleanBoMon);
    }
    if (canEditRole && chucVu !== undefined && chucVu !== null && String(chucVu).trim() !== '') {
      s.getRange(rowNum, 5).setValue(String(chucVu).trim());
    }
    if (yTe !== undefined && yTe !== null && String(yTe).trim() !== '') {
      s.getRange(rowNum, 6).setValue(String(yTe).trim());
    }
    if (sdt !== undefined && sdt !== null) {
      s.getRange(rowNum, 7).setValue(normSdt ? ("'" + normSdt) : '');
    }
    if (ice !== undefined && ice !== null) {
      var cleanIce = String(ice).trim();
      s.getRange(rowNum, 8).setValue(cleanIce ? ("'" + cleanIce) : '');
    }
    if (studentCode !== undefined && studentCode !== null) {
      ensureDepartmentColumnsAndFormat(s, hdr);
      s.getRange(rowNum, 11).setValue(cleanCode ? ("'" + cleanCode) : '');
    }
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
  if (!memberId) {
    return { success: false, message: 'Thiếu Mã ID thành viên cần cấp quyền' };
  }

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
    if (String(rRows[i][0] || '').trim() === memberId) {
      foundRowIdx = i + 1;
      break;
    }
  }

  var now = new Date().toISOString();
  if (foundRowIdx !== -1) {
    rolesSheet.getRange(foundRowIdx, 2, 1, 4).setValues([[isAdmin, isShiftLeader, adminActorId, now]]);
  } else {
    rolesSheet.appendRow([memberId, isAdmin, isShiftLeader, adminActorId, now]);
  }

  SpreadsheetApp.flush();
  return {
    success: true,
    message: 'Đã cập nhật phân quyền thành công cho ' + memberId,
    memberId: memberId,
    isAdmin: isAdmin,
    isShiftLeader: isShiftLeader
  };
}

/**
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
