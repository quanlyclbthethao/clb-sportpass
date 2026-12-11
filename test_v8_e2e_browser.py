# -*- coding: utf-8 -*-
"""
SportPass V8.8 — Fast Login, ID/MSSV Separation, Phone/MSSV Login, Register, Admin Add/Delete Member, Dropdowns & E2E Suite
"""

import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

BASE_DIR = Path(__file__).resolve().parent
INDEX_URL = (BASE_DIR / 'index.html').as_uri()
AUDITOR_DIR = Path(r'C:\Users\Admin\.gemini\config\skills\omni-app-studio\scripts')
SHOTS_DIR = Path(os.environ.get('SPORTPASS_SHOTS_DIR', os.path.join(tempfile.gettempdir(), 'sportpass_e2e_shots')))

sys.path.insert(0, str(AUDITOR_DIR))
from live_dom_auditor import DOM_PROBE_JS, VIEWPORTS  # noqa: E402


DEFAULT_PASS_HASH = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92'


class TestSportPassV88BrowserE2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS_DIR.mkdir(parents=True, exist_ok=True)
        import subprocess
        node_code = (
            "const fs=require('fs'),vm=require('vm');"
            "const code=fs.readFileSync(process.argv[1],'utf8');"
            "const ctx={};vm.runInNewContext(code+'\\nthis.out=DEFAULT_MEMBERS_DIRECTORY;',ctx);"
            "console.log(JSON.stringify(ctx.out));"
        )
        raw = subprocess.check_output(['node', '-e', node_code, str(BASE_DIR / 'src' / 'data' / 'members.js')], text=True, encoding='utf-8')
        cls.base_members = json.loads(raw)
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True, channel='chrome')

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def _norm_phone(self, raw):
        digits = ''.join(ch for ch in str(raw or '') if ch.isdigit())
        if digits.startswith('84') and len(digits) >= 11:
            digits = '0' + digits[2:].lstrip('0')
        elif not digits.startswith('0') and len(digits) == 9:
            digits = '0' + digits
        return digits

    def _find_member_by_ident(self, ident, directory):
        q = str(ident or '').strip().lower()
        q_phone = self._norm_phone(ident)
        for m in directory:
            if not m:
                continue
            mid = str(m.get('id', '')).strip().lower()
            scode = str(m.get('studentCode') or '').strip().lower()
            phone = self._norm_phone(m.get('sdt') or '')
            name = str(m.get('hoTen') or '').strip().lower()
            if q and (q == mid or (scode and q == scode) or (len(q_phone) >= 9 and phone and q_phone == phone) or q == name):
                return m
        return None

    def _attach_gas_mock(self, ctx):
        state_members = [dict(m) for m in self.base_members]
        pass_hashes = {}

        def mock_gas(route):
            qs = parse_qs(urlparse(route.request.url).query)
            act = qs.get('action', [''])[0]
            if act == 'login':
                ident = qs.get('identifier', [''])[0]
                ph = qs.get('passwordHash', [''])[0].lower()
                found = self._find_member_by_ident(ident, state_members)
                if not found:
                    route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': False, 'message': 'Not found'}))
                    return
                expected = pass_hashes.get(found['id'], DEFAULT_PASS_HASH)
                if ph != expected:
                    route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': False, 'code': 'WRONG_PASSWORD'}))
                    return
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'member': found, 'sessionToken': 'MOCK_TOKEN'}))
                return
            if act == 'updateProfile':
                mid = qs.get('memberId', [''])[0]
                sc = qs.get('studentCode', [''])[0]
                for m in state_members:
                    if m.get('id') == mid and sc:
                        m['studentCode'] = sc
                        m['mssv'] = sc
                route.fulfill(status=200, content_type='application/json', body='{"success":true}')
                return
            if act == 'updatePassword':
                mid = qs.get('memberId', [''])[0]
                nh = qs.get('newPasswordHash', [''])[0].lower()
                if mid and nh:
                    pass_hashes[mid] = nh
                route.fulfill(status=200, content_type='application/json', body='{"success":true}')
                return
            route.fulfill(status=200, content_type='application/json', body='{"success":false,"mocked":true}')

        ctx.route('**/*script.google.com/**', mock_gas)
        ctx.route('**/*script.googleusercontent.com/**', mock_gas)

    def test_01_three_viewports_strict_dom_audit_and_single_close_modals(self):
        for vp_name, width, height in VIEWPORTS:
            ctx = self.browser.new_context(viewport={'width': width, 'height': height})
            self._attach_gas_mock(ctx)
            page = ctx.new_page()
            console_errors = []
            page_errors = []
            page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: page_errors.append(str(e)))

            page.goto(INDEX_URL, wait_until='domcontentloaded')
            page.wait_for_timeout(180)
            if vp_name == 'mobile':
                page.screenshot(path=str(SHOTS_DIR / '00_login_streamlined_mobile.png'))
                # Verify streamlined login UI & zero redundant buttons per modal
                modal_close_counts = page.evaluate('''() => {
                    return Array.from(document.querySelectorAll('dialog.sp-sheet-dialog')).map(d => ({
                        id: d.id,
                        closes: Array.from(d.querySelectorAll('button')).filter(b => {
                            const txt = (b.textContent || '').trim().toLowerCase();
                            const aria = (b.getAttribute('aria-label') || '').toLowerCase();
                            return aria === 'đóng' || txt === 'đóng' || txt === 'hủy' || txt.startsWith('đóng ');
                        }).length
                    }));
                }''')
                for mc in modal_close_counts:
                    expected = 0 if mc['id'] == 'success-celebration-modal' else (2 if mc['id'] == 'confirm-delete-modal' else 1)
                    self.assertEqual(mc['closes'], expected, f"Modal {mc['id']} has duplicate close buttons: {mc}")

            page.fill('#iptUser', 'DMC0806')
            page.fill('#iptPass', '123456')
            t0 = time.perf_counter()
            page.click('#btnLoginSubmit')
            page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
            elapsed_ms = (time.perf_counter() - t0) * 1000
            self.assertLess(elapsed_ms, 850, f'Login transition on {vp_name} took too long: {elapsed_ms:.1f}ms')
            page.wait_for_timeout(650)

            metrics = page.evaluate(DOM_PROBE_JS)
            page.screenshot(path=str(SHOTS_DIR / f'01_main_admin_{vp_name}_{width}x{height}.png'))

            self.assertEqual(len(console_errors), 0, f'{vp_name} console errors: {console_errors}')
            self.assertEqual(len(page_errors), 0, f'{vp_name} page errors: {page_errors}')
            self.assertEqual(metrics['overflowPx'], 0, f'{vp_name} overflow: {metrics["overflowPx"]}')
            self.assertEqual(metrics['brokenImages'], [], f'{vp_name} broken imgs: {metrics["brokenImages"]}')
            self.assertEqual(metrics['sub24Targets'], [], f'{vp_name} sub-24px targets: {metrics["sub24Targets"]}')
            self.assertEqual(metrics['contrastFailures'], [], f'{vp_name} contrast failures: {metrics["contrastFailures"]}')

            ctx.close()

    def test_02_fast_login_phone_mssv_id_separation_and_profile_dropdowns(self):
        ctx = self.browser.new_context(viewport={'width': 375, 'height': 812})
        state_members = [dict(m) for m in self.base_members]

        def delayed_gas_route(route):
            qs = parse_qs(urlparse(route.request.url).query)
            act = qs.get('action', [''])[0]
            if act == 'login':
                time.sleep(0.4)
                ident = qs.get('identifier', [''])[0]
                ph = qs.get('passwordHash', [''])[0].lower()
                found = self._find_member_by_ident(ident, state_members)
                if found and ph == DEFAULT_PASS_HASH:
                    route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'member': found, 'sessionToken': 'MOCK_TOKEN'}))
                    return
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': False, 'code': 'WRONG_PASSWORD'}))
                return
            if act == 'updateProfile':
                mid = qs.get('memberId', [''])[0]
                sc = qs.get('studentCode', [''])[0]
                for m in state_members:
                    if m.get('id') == mid and sc:
                        m['studentCode'] = sc
                        m['mssv'] = sc
                route.fulfill(status=200, content_type='application/json', body='{"success":true}')
                return
            route.fulfill(status=200, content_type='application/json', body='{"success":false,"mocked":true}')

        ctx.route('**/*script.google.com/**', delayed_gas_route)
        ctx.route('**/*script.googleusercontent.com/**', delayed_gas_route)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(INDEX_URL, wait_until='domcontentloaded')

        # 1. Verify Phone login works across +84 / 84 / spaces / missing leading zero formats (online-first verified)
        for phone_ident in ('+84862020080', '84 862 020 080', '862020080', '0862020080'):
            page.fill('#iptUser', phone_ident)
            page.fill('#iptPass', '123456')
            page.click('#btnLoginSubmit')
            page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
            self.assertEqual(page.text_content('#card-member-id').strip(), 'NDA0407')
            self.assertEqual(page.text_content('#card-mssv').strip(), 'Chưa cập nhật')
            self.assertEqual(page.text_content('#display-memberId').strip(), 'NDA0407')
            self.assertEqual(page.text_content('#display-studentId').strip(), 'Chưa cập nhật')

            page.click('#settings-trigger')
            page.wait_for_timeout(240)
            page.click('#logout-btn')
            page.wait_for_selector('#logout-confirm-modal[open]')
            page.click('#btn-confirm-logout')
            page.wait_for_selector('#viewLoginContainer:not(.hidden)')

        # 2. Verify regular member #input-role is locked and does NOT elevate scanner or Admin rights
        page.fill('#iptUser', 'NDA0407')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
        page.click('#edit-profile-trigger')
        page.wait_for_timeout(260)
        self.assertTrue(page.eval_on_selector('#input-memberId', 'el => el.readOnly'))
        self.assertTrue(page.eval_on_selector('#input-role', 'el => el.disabled'), '#input-role must be disabled for non-admin members')
        self.assertEqual(page.input_value('#input-studentId'), '')
        role_opts = page.eval_on_selector_all('#input-role option', 'opts => opts.map(o => o.value)')
        for required_role in ('Trưởng ban', 'Phó ban', 'Thành viên', 'Thư ký', 'Thủ quỹ'):
            self.assertIn(required_role, role_opts)
        dept_opts = page.eval_on_selector_all('#input-dutyArea option', 'opts => opts.length')
        self.assertEqual(dept_opts, 7)

        page.select_option('#input-dutyArea', 'Ban Nhân Sự')
        page.fill('#input-studentId', '2210990407')
        page.screenshot(path=str(SHOTS_DIR / '03_edit_profile_dropdowns.png'))
        page.press('#input-studentId', 'Enter')
        page.wait_for_timeout(360)
        self.assertTrue(page.eval_on_selector('#success-celebration-modal', 'el => el.open'), 'Enter submit failed on #profile-form!')
        page.click('#celebration-confirm-btn')
        page.wait_for_timeout(220)
        self.assertFalse(page.evaluate('isAuthorizedScanner(currentUser)'), 'Member illegally obtained scanner privilege!')
        self.assertEqual(page.evaluate('currentUser.chucVu'), 'Thành viên')
        self.assertEqual(page.text_content('#card-member-id').strip(), 'NDA0407')
        self.assertEqual(page.text_content('#card-mssv').strip(), '2210990407')

        # 3. Verify member CAN see shift & activity counts in #members-modal (without Admin Manage toggle)
        page.click('#members-trigger')
        page.wait_for_timeout(320)
        members_text = page.text_content('#membersModalList')
        self.assertIn('0 ca trực', members_text)
        self.assertIn('0 ca sinh hoạt', members_text)
        self.assertEqual(page.locator('#membersModalList button:has-text("Quản lý")').count(), 0)
        self.assertFalse(page.is_visible('#admin-add-member-btn'))
        page.screenshot(path=str(SHOTS_DIR / '10_member_view_members_stats.png'))
        page.click('#members-modal-close-x')
        page.wait_for_timeout(240)

        # Logout and log in using edited MSSV
        page.click('#settings-trigger')
        page.wait_for_timeout(220)
        page.click('#logout-btn')
        page.wait_for_selector('#logout-confirm-modal[open]')
        page.click('#btn-confirm-logout')
        page.wait_for_selector('#viewLoginContainer:not(.hidden)')
        page.fill('#iptUser', '2210990407')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
        self.assertEqual(page.text_content('#card-member-id').strip(), 'NDA0407')

        self.assertEqual(errors, [], f'Browser runtime errors: {errors}')
        ctx.close()

    def test_03_self_register_admin_add_delete_member_and_remote_sync(self):
        ctx = self.browser.new_context(viewport={'width': 375, 'height': 812}, reduced_motion='reduce')
        recorded_actions = []
        remote_deleted_ids = []

        dynamic_members = [
            {
                'id': 'LDH0912', 'hoTen': 'Lương Đình Hiếu', 'lop': 'K13.GDTC', 'boMon': 'Ban Chủ Nhiệm',
                'chucVu': 'Trưởng ban cầu lông', 'sdt': '0787246014', 'ice': '0787246014',
                'soCa': 1, 'soCaHoanThanh': 1, 'soCaSinhHoat': 0, 'isAdmin': True, 'isShiftLeader': True, 'studentCode': ''
            },
            *[dict(m) for m in self.base_members]
        ]

        def full_gas_route(route):
            req_url = route.request.url
            parsed = urlparse(req_url)
            qs = parse_qs(parsed.query)
            act = qs.get('action', [''])[0]
            recorded_actions.append((act, qs))

            if act == 'registerMember':
                mem = json.loads(qs['member'][0])
                dynamic_members.insert(0, mem)
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'member': mem, 'sessionToken': 'MOCK_TOKEN'}))
            elif act == 'addMember':
                mem = json.loads(qs['member'][0])
                dynamic_members.insert(0, mem)
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'member': mem}))
            elif act == 'deleteMember':
                mid = qs['memberId'][0]
                if mid not in remote_deleted_ids:
                    remote_deleted_ids.append(mid)
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'memberId': mid}))
            elif act == 'login':
                ident = qs.get('identifier', [''])[0]
                found = self._find_member_by_ident(ident, dynamic_members) or dynamic_members[0]
                route.fulfill(
                    status=200,
                    content_type='application/json',
                    body=json.dumps({'success': True, 'member': found, 'sessionToken': 'MOCK_TOKEN'})
                )
            elif act == 'syncAll':
                req_mid = qs.get('memberId', [''])[0]
                members_payload = [
                    {
                        'id': 'LDH0912', 'hoTen': 'Lương Đình Hiếu', 'lop': 'K13.GDTC', 'boMon': 'Ban Chủ Nhiệm',
                        'chucVu': 'Trưởng ban cầu lông', 'sdt': '0787246014', 'ice': '0787246014',
                        'soCa': 1, 'soCaHoanThanh': 1, 'soCaSinhHoat': 0, 'isAdmin': True, 'isShiftLeader': True, 'studentCode': ''
                    }
                ]
                mem_self = members_payload[0] if req_mid == 'LDH0912' else None
                route.fulfill(
                    status=200,
                    content_type='application/json',
                    body=json.dumps({
                        'success': True,
                        'member': mem_self,
                        'membersList': members_payload,
                        'tasks': [],
                        'swaps': [],
                        'leaves': [],
                        'deletedTaskIds': [],
                        'deletedMemberIds': remote_deleted_ids
                    })
                )
            else:
                route.fulfill(status=200, content_type='application/json', body='{"success":true}')

        ctx.route('**/*script.google.com/**', full_gas_route)
        ctx.route('**/*script.googleusercontent.com/**', full_gas_route)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(INDEX_URL, wait_until='domcontentloaded')

        # 1. Self-registration flow
        page.click('#btnOpenRegisterModal')
        page.wait_for_timeout(150)
        self.assertTrue(page.eval_on_selector('#register-modal', 'el => el.open'))
        page.fill('#reg-fullname', 'Phạm Minh Khang')
        page.fill('#reg-dob', '15/08/2006')
        self.assertEqual(page.text_content('#reg-preview-id').strip(), 'PMK1508')
        page.fill('#reg-studentId', '2410990001')
        page.fill('#reg-phone', '0912345678')
        page.fill('#reg-faculty', 'K17-CNTT')
        page.select_option('#reg-department', 'Ban Truyền Thông')
        page.fill('#reg-password', 'pass999')
        page.fill('#reg-confirm-password', 'pass999')
        page.screenshot(path=str(SHOTS_DIR / '14_register_modal.png'))
        page.click('#btnSubmitRegister')
        page.wait_for_timeout(200)
        self.assertTrue(page.eval_on_selector('#success-celebration-modal', 'el => el.open'))
        page.click('#celebration-confirm-btn')
        page.wait_for_timeout(120)

        self.assertEqual(page.text_content('#card-member-id').strip(), 'PMK1508')
        self.assertEqual(page.text_content('#card-mssv').strip(), '2410990001')
        self.assertTrue(any(a[0] == 'registerMember' for a in recorded_actions))

        # Logout & re-login using normalized registered phone + custom password
        page.click('#settings-trigger')
        page.wait_for_timeout(120)
        page.click('#logout-btn')
        page.wait_for_selector('#logout-confirm-modal[open]')
        page.click('#btn-confirm-logout')
        page.wait_for_selector('#viewLoginContainer:not(.hidden)')
        page.fill('#iptUser', '+84912345678')
        page.fill('#iptPass', 'pass999')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
        self.assertEqual(page.text_content('#card-member-id').strip(), 'PMK1508')
        page.click('#settings-trigger')
        page.wait_for_timeout(120)
        page.click('#logout-btn')
        page.wait_for_selector('#logout-confirm-modal[open]')
        page.click('#btn-confirm-logout')
        page.wait_for_selector('#viewLoginContainer:not(.hidden)')

        # 2. Admin login -> Add member -> Expand Manage drawer -> Delete newly registered member
        page.fill('#iptUser', 'DMC0806')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')

        page.click('#members-trigger')
        page.wait_for_timeout(180)
        self.assertTrue(page.is_visible('#admin-add-member-btn'))
        page.click('#admin-add-member-btn')
        page.wait_for_timeout(150)
        self.assertTrue(page.eval_on_selector('#add-member-modal', 'el => el.open'))
        page.fill('#add-fullname', 'Trần Quốc Bảo')
        page.fill('#add-dob', '19/09/2006')
        self.assertEqual(page.input_value('#add-memberId'), 'TQB1909')
        page.fill('#add-phone', '0988777666')
        page.fill('#add-faculty', 'K17-GDTC')
        page.select_option('#add-department', 'Ban Nhân Sự')
        page.select_option('#add-role', 'Thư ký')
        page.screenshot(path=str(SHOTS_DIR / '15_admin_add_member_modal.png'))
        page.click('#btnSubmitAddMember')
        page.wait_for_timeout(180)
        self.assertTrue(any(a[0] == 'addMember' for a in recorded_actions))

        # Expand Manage drawer on PMK1508 & delete
        page.fill('#iptSearchMembers', 'PMK1508')
        page.wait_for_timeout(200)
        page.locator('#membersModalList button:has-text("Quản lý")').first.click()
        page.wait_for_timeout(120)
        page.screenshot(path=str(SHOTS_DIR / '16_admin_members_manage_drawer.png'))
        page.locator('#membersModalList button:has-text("Xóa thành viên")').first.click()
        page.wait_for_timeout(140)
        self.assertTrue(page.eval_on_selector('#confirm-delete-modal', 'el => el.open'))
        page.screenshot(path=str(SHOTS_DIR / '17_confirm_delete_member.png'))
        page.click('#btnConfirmDeleteMember')
        page.wait_for_timeout(180)

        self.assertTrue(any(a[0] == 'deleteMember' and a[1].get('memberId', [''])[0] == 'PMK1508' for a in recorded_actions))
        self.assertNotIn('PMK1508', page.text_content('#membersModalList'))
        # Self DMC0806 must NOT show delete button
        page.fill('#iptSearchMembers', 'DMC0806')
        page.wait_for_timeout(200)
        page.locator('#membersModalList button:has-text("Quản lý")').first.click()
        page.wait_for_timeout(120)
        self.assertEqual(page.locator('#membersModalList button:has-text("Xóa thành viên")').count(), 0)
        page.click('#members-modal-close-x')
        page.wait_for_timeout(140)

        # 3. Remote-promoted Admin & deletedMemberIds auto-kick verification
        page.click('#settings-trigger')
        page.wait_for_timeout(100)
        page.click('#logout-btn')
        page.wait_for_selector('#logout-confirm-modal[open]')
        page.click('#btn-confirm-logout')
        page.wait_for_selector('#viewLoginContainer:not(.hidden)')
        page.fill('#iptUser', 'LDH0912')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
        page.wait_for_timeout(600)
        self.assertTrue(page.evaluate('currentUser.isAdmin'))
        self.assertTrue(page.is_visible('#role-badge'))

        # Simulate remote Admin deleting LDH0912 -> syncRealtimeData forces logout
        remote_deleted_ids.append('LDH0912')
        page.evaluate('syncRealtimeData()')
        page.wait_for_timeout(200)
        self.assertTrue(page.is_visible('#viewLoginContainer'))

        self.assertEqual(errors, [], f'Browser runtime errors: {errors}')
        ctx.close()

    def test_04_v89_popover_toast_modals_theme_and_swap_leave_sync(self):
        ctx = self.browser.new_context(viewport={'width': 1280, 'height': 680})
        recorded_actions = []

        def sync_route(route):
            qs = parse_qs(urlparse(route.request.url).query)
            act = qs.get('action', [''])[0]
            recorded_actions.append(act)
            if act == 'login':
                ident = qs.get('identifier', [''])[0]
                ph = qs.get('passwordHash', [''])[0].lower()
                found = self._find_member_by_ident(ident, self.base_members)
                if found and ph == DEFAULT_PASS_HASH:
                    route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'member': found, 'sessionToken': 'MOCK_TOKEN'}))
                    return
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': False, 'code': 'WRONG_PASSWORD'}))
                return
            if act == 'syncAll':
                route.fulfill(status=200, content_type='application/json', body='{"success":false,"mocked":true}')
                return
            route.fulfill(status=200, content_type='application/json', body='{"success":true}')

        ctx.route('**/*script.google.com/**', sync_route)
        ctx.route('**/*script.googleusercontent.com/**', sync_route)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

        page.goto(INDEX_URL, wait_until='domcontentloaded')

        # 1. Inline validation alert renders inside open <dialog> with .is-error (no floating pill toast)
        page.click('#btnOpenRegisterModal')
        page.wait_for_timeout(160)
        page.click('#btnSubmitRegister')
        page.wait_for_timeout(120)
        alert_state = page.evaluate('''() => {
            const pill = document.getElementById('toast-host');
            const alert = document.querySelector('#register-modal #sp-inline-alert-box');
            return {
                hasPill: Boolean(pill),
                hasInlineAlert: Boolean(alert),
                isError: Boolean(alert && alert.classList.contains('is-error')),
                text: alert ? alert.textContent.trim() : ''
            };
        }''')
        self.assertFalse(alert_state['hasPill'], f'Floating pill toast should be removed: {alert_state}')
        self.assertTrue(alert_state['hasInlineAlert'], f'Inline form alert missing: {alert_state}')
        self.assertTrue(alert_state['isError'], f'Inline alert missing is-error state: {alert_state}')
        self.assertTrue(len(alert_state['text']) > 0)
        page.click('#register-modal-close')
        page.wait_for_timeout(300)

        # 2. Admin login -> check Create Shift leader selector, Notification banner, Settings single active theme
        page.fill('#iptUser', 'DMC0806')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
        page.wait_for_timeout(200)

        page.click('#admin-create-shift-btn')
        page.wait_for_timeout(180)
        leader_opts = page.eval_on_selector_all('#selTaskLeader option', 'opts => opts.map(o => o.textContent)')
        self.assertTrue(any('(DMC0806)' in o for o in leader_opts), f'Missing DMC0806 ID in leader opts: {leader_opts}')
        self.assertFalse(any('()' in o for o in leader_opts), f'Empty parens found in leader opts: {leader_opts}')
        page.click('#create-shift-close')
        page.wait_for_timeout(300)

        page.click('#notification-trigger')
        page.wait_for_timeout(180)
        self.assertTrue(page.eval_on_selector('#notification-modal', 'el => el.open'))
        page.click('#notification-modal-close')
        page.wait_for_timeout(300)

        page.click('#settings-trigger')
        page.wait_for_timeout(180)
        page.click('#theme-btn-dark')
        page.wait_for_timeout(180)
        active_theme_btns = page.eval_on_selector_all('.theme-seg-btn.active', 'bs => bs.map(b => b.id)')
        self.assertEqual(active_theme_btns, ['theme-btn-dark'], f'Theme active mismatch: {active_theme_btns}')
        page.click('#settings-modal-close')
        page.wait_for_timeout(300)

        # 3. Verify swap resolution dispatches resolveSwap to GAS & empty-tasks QR scanner has placeholder option
        page.evaluate('() => { currentTasks = []; renderDispatchHub(); }')
        page.click('#admin-approve-btn')
        page.wait_for_timeout(180)
        page.locator('#approve-cards-container .btn-card-approve').first.click()
        page.wait_for_timeout(260)
        self.assertIn('resolveSwap', recorded_actions, f'resolveSwap not dispatched: {recorded_actions}')
        page.click('#approve-tab-scanner')
        page.wait_for_timeout(140)
        scan_opts = page.eval_on_selector_all('#selScanTaskId option', 'opts => opts.map(o => o.textContent)')
        self.assertGreaterEqual(len(scan_opts), 1)
        page.click('#approve-shift-close')
        page.wait_for_timeout(320)

        self.assertEqual(errors, [], f'Browser runtime errors: {errors}')
        ctx.close()

    def test_05_morph_and_bugfix_regressions(self):
        ctx = self.browser.new_context(viewport={'width': 390, 'height': 844})
        release_dmc_sync = {'ready': False}

        def route_handler(route):
            url = route.request.url
            qs = parse_qs(urlparse(url).query)
            action = (qs.get('action') or [''])[0]
            mid = (qs.get('memberId') or [''])[0]
            if action == 'login':
                ident = (qs.get('identifier') or [''])[0]
                ph = (qs.get('passwordHash') or [''])[0].lower()
                found = self._find_member_by_ident(ident, self.base_members)
                if found and ph == DEFAULT_PASS_HASH:
                    route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'member': found, 'sessionToken': 'MOCK_TOKEN'}))
                    return
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': False, 'code': 'WRONG_PASSWORD'}))
                return
            if action == 'syncAll' and mid == 'DMC0806':
                deadline = time.time() + 1.5
                while not release_dmc_sync['ready'] and time.time() < deadline:
                    time.sleep(0.05)
                route.fulfill(
                    status=200,
                    content_type='application/json',
                    body=json.dumps({
                        'success': True,
                        'member': {
                            'id': 'DMC0806', 'hoTen': 'Đỗ Mạnh Cường',
                            'boMon': 'Ban Nhân Sự', 'chucVu': 'Chủ nhiệm CLB',
                            'isAdmin': True, 'isShiftLeader': True
                        },
                        'membersList': [], 'tasks': [], 'swaps': [], 'leaves': [],
                        'deletedTaskIds': [], 'deletedMemberIds': []
                    })
                )
                return
            route.fulfill(
                status=200,
                content_type='application/json',
                body=json.dumps({'success': True, 'swaps': [], 'leaves': [], 'tasks': [], 'membersList': []})
            )

        ctx.route('**/*script.google.com/**', route_handler)
        ctx.route('**/*script.googleusercontent.com/**', route_handler)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(f'pageerror:{e}'))
        page.on('console', lambda m: errors.append(f'console:{m.text}') if m.type == 'error' else None)

        page.goto(INDEX_URL)
        page.wait_for_selector('#btnTogglePass')

        # 3. Password toggle SVG slash morph (.is-revealed + aria-pressed)
        page.fill('#iptPass', '123456')
        self.assertEqual(page.get_attribute('#btnTogglePass', 'aria-pressed'), 'false')
        page.click('#btnTogglePass')
        self.assertEqual(page.get_attribute('#btnTogglePass', 'aria-pressed'), 'true')
        self.assertTrue(page.eval_on_selector('#btnTogglePass', 'el => el.classList.contains("is-revealed")'))
        self.assertEqual(page.get_attribute('#iptPass', 'type'), 'text')
        page.click('#btnTogglePass')
        self.assertEqual(page.get_attribute('#iptPass', 'type'), 'password')

        # 3b. INV-C13: Online DMC0806 wrong password must be rejected
        page.fill('#iptUser', 'DMC0806')
        page.fill('#iptPass', '999999')
        page.click('#btnLoginSubmit')
        page.wait_for_timeout(260)
        self.assertTrue(page.is_visible('#viewLoginContainer'), 'Wrong online password was accepted!')

        # 5. Cross-account session-race regression: login DMC0806 (triggers in-flight syncAll), logout immediately, login NDA0407
        page.fill('#iptUser', 'DMC0806')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')

        page.click('#settings-trigger')
        page.wait_for_timeout(120)
        page.click('#logout-btn')
        page.wait_for_selector('#logout-confirm-modal[open]')
        page.click('#btn-confirm-logout')
        page.wait_for_selector('#viewLoginContainer:not(.hidden)')

        page.fill('#iptUser', 'NDA0407')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')
        release_dmc_sync['ready'] = True
        page.wait_for_timeout(500)
        self.assertEqual(page.evaluate('currentUser && currentUser.id'), 'NDA0407')
        self.assertFalse(page.evaluate('Boolean(currentUser && currentUser.isAdmin)'))

        # 4. Hero status pill cycles cleanly
        before_tone = page.get_attribute('#hero-status-pill', 'data-tone')
        page.click('#hero-status-pill')
        page.wait_for_timeout(260)
        after_tone = page.get_attribute('#hero-status-pill', 'data-tone')
        self.assertNotEqual(before_tone, after_tone)

        # 1 & 2. Backdrop outside-panel click closes #settings-modal + sliding .morph-pill-thumb in Theme switcher
        page.click('#settings-trigger')
        page.wait_for_timeout(220)
        thumb1 = page.eval_on_selector('#settings-modal .theme-seg-group .morph-pill-thumb', 'el => el.style.transform')
        page.click('#theme-btn-dark')
        page.wait_for_timeout(260)
        thumb2 = page.eval_on_selector('#settings-modal .theme-seg-group .morph-pill-thumb', 'el => el.style.transform')
        self.assertNotEqual(thumb1, thumb2, 'Theme .morph-pill-thumb did not move')
        # Click outside panel near top-left corner of backdrop
        page.mouse.click(16, 16)
        page.wait_for_timeout(320)
        self.assertFalse(page.eval_on_selector('#settings-modal', 'el => el.open'), 'Backdrop outside click did not close #settings-modal')

        # Switch back to Admin to test Approve Hub sliding pill & Double-click Create Shift guard + Dark Mode contrast
        page.click('#settings-trigger')
        page.wait_for_timeout(160)
        page.click('#logout-btn')
        page.wait_for_selector('#logout-confirm-modal[open]')
        page.click('#btn-confirm-logout')
        page.wait_for_selector('#viewLoginContainer:not(.hidden)')
        page.fill('#iptUser', 'DMC0806')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)')

        page.click('#admin-approve-btn')
        page.wait_for_timeout(220)
        ap1 = page.eval_on_selector('#approve-shift-modal .sheet-seg-tabs .morph-pill-thumb', 'el => el.style.left')
        page.click('#approve-tab-shifts')
        page.wait_for_timeout(260)
        ap2 = page.eval_on_selector('#approve-shift-modal .sheet-seg-tabs .morph-pill-thumb', 'el => el.style.left')
        self.assertNotEqual(ap1, ap2, 'Approve Hub .morph-pill-thumb did not slide')
        page.click('#approve-shift-close')
        page.wait_for_timeout(280)

        # 6. Double-click protection on Create Shift + 7. Dark Mode button/timer colors
        page.click('#admin-create-shift-btn')
        page.wait_for_timeout(220)
        contrast_colors = page.evaluate("""() => {
            const area = document.querySelector('#create-shift-modal .area-pill-btn.active');
            const plus = document.querySelector('#create-shift-modal .stepper-btn.plus');
            const timer = document.getElementById('qr-timer');
            return {
                areaBg: area ? getComputedStyle(area).backgroundColor : '',
                plusBg: plus ? getComputedStyle(plus).backgroundColor : '',
                timerColor: timer ? getComputedStyle(timer).color : ''
            };
        }""")
        self.assertEqual(contrast_colors['areaBg'], 'rgb(3, 105, 161)')
        self.assertEqual(contrast_colors['plusBg'], 'rgb(3, 105, 161)')
        self.assertEqual(contrast_colors['timerColor'], 'rgb(56, 189, 248)')

        before_count = page.evaluate('currentTasks.length')
        page.fill('#iptTaskTitle', 'Trực giải Double Click Guard')
        page.evaluate("""() => {
            const b = document.getElementById('btnSubmitTask');
            b.click();
            b.click();
        }""")
        page.wait_for_timeout(450)
        after_count = page.evaluate('currentTasks.length')
        self.assertEqual(after_count, before_count + 1, 'Double click created duplicate tasks!')
        page.click('#celebration-confirm-btn')
        page.wait_for_timeout(240)

        # 8. INV-C3: Forged & expired QR rejected on camera path
        checked_before = page.evaluate('(currentTasks[0]?.checkedInMembers || []).length')
        page.evaluate("""() => {
            handleCameraQrPayload(JSON.stringify({ memberId: 'DMC0806', taskId: currentTasks[0]?.id || 'TASK_01' }));
            handleCameraQrPayload('SPORTPASS:CHECKIN:TASK_01:DMC0806:100');
        }""")
        page.wait_for_timeout(120)
        checked_after = page.evaluate('(currentTasks[0]?.checkedInMembers || []).length')
        self.assertEqual(checked_after, checked_before, 'Forged or expired QR bypassed camera guard!')

        # 9. Debounced member directory search (#iptSearchMembers)
        page.click('#members-trigger')
        page.wait_for_timeout(200)
        page.fill('#iptSearchMembers', 'DMC0806')
        page.wait_for_timeout(220)
        search_txt = page.text_content('#membersModalList')
        self.assertIn('Đỗ Mạnh Cường', search_txt)
        page.click('#members-modal-close-x')
        page.wait_for_timeout(240)

        self.assertEqual(errors, [], f'Browser runtime errors: {errors}')
        ctx.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)
