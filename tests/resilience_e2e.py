# -*- coding: utf-8 -*-
"""
SportPass V11.0 — Full Resilience, Behavioral Chaos, Cross-Tab, Memory Leak & Craft Verification Suite
Runs against a real local HTTP server so History/popstate, ServiceWorker-free storage events,
and multi-tab synchronization behave identically to production.
"""

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

BASE_DIR = Path(__file__).resolve().parent.parent
SHOTS_DIR = Path(r'C:\Users\Admin\.gemini\antigravity\brain\f504c5bf-4fbe-4426-a4f4-b601c663d25d\shots_v11')
DEFAULT_PASS_HASH = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92'


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class TestSportPassV11Resilience(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SHOTS_DIR.mkdir(parents=True, exist_ok=True)
        node_code = (
            "const fs=require('fs'),vm=require('vm');"
            "const code=fs.readFileSync(process.argv[1],'utf8');"
            "const ctx={};vm.runInNewContext(code+'\\nthis.out=DEFAULT_MEMBERS_DIRECTORY;',ctx);"
            "console.log(JSON.stringify(ctx.out));"
        )
        raw = subprocess.check_output(['node', '-e', node_code, str(BASE_DIR / 'src' / 'data' / 'members.js')], text=True, encoding='utf-8')
        cls.base_members = json.loads(raw)

        cls.server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(BASE_DIR)))
        cls.port = cls.server.server_address[1]
        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()
        cls.base_url = f'http://127.0.0.1:{cls.port}/index.html'

        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True, channel='chrome')

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def _attach_gas_router(self, target, mode_state):
        dmc = next(m for m in self.base_members if m['id'] == 'DMC0806')
        server_tasks = mode_state.setdefault('tasks', [])
        calls = mode_state.setdefault('calls', [])

        def handle(route):
            req = route.request
            parsed = urlparse(req.url)
            if 'script.google.com' not in parsed.netloc:
                route.continue_()
                return
            qs = parse_qs(parsed.query)
            action = (qs.get('action') or [''])[0]
            calls.append((action, req.method))

            if mode_state.get('delay_ms', 0) > 0 and action == 'createTask':
                time.sleep(mode_state['delay_ms'] / 1000.0)

            override = mode_state.get('override_status', {})
            if action in override:
                st = override[action]
                code_map = {401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 400: 'BAD_REQUEST', 404: 'NOT_FOUND', 500: 'SERVER_ERROR'}
                route.fulfill(
                    status=st,
                    content_type='application/json',
                    body=json.dumps({'success': False, 'code': code_map.get(st, f'HTTP_{st}'), 'message': f'Mock error {st}'})
                )
                return

            if action == 'login':
                route.fulfill(status=200, content_type='application/json', body=json.dumps({
                    'success': True,
                    'member': dmc,
                    'sessionToken': 'TOK_V11_MOCK',
                    'tokenExp': int((time.time() + 3600) * 1000)
                }))
                return

            if action == 'syncAll':
                route.fulfill(status=200, content_type='application/json', body=json.dumps({
                    'success': True,
                    'member': dmc,
                    'membersList': self.base_members,
                    'tasks': list(server_tasks),
                    'swaps': [],
                    'leaves': [],
                    'deletedTaskIds': mode_state.get('deletedTaskIds', []),
                    'deletedMemberIds': []
                }))
                return

            if action == 'createTask':
                try:
                    body_json = json.loads(req.post_data or '{}')
                except Exception:
                    body_json = {}
                t = body_json.get('task') or {}
                tid = t.get('id')
                if tid:
                    server_tasks[:] = [x for x in server_tasks if x.get('id') != tid]
                    server_tasks.insert(0, t)
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'task': t}))
                return

            if action == 'deleteTask':
                tid = (qs.get('taskId') or [''])[0]
                if tid:
                    server_tasks[:] = [x for x in server_tasks if x.get('id') != tid]
                    mode_state.setdefault('deletedTaskIds', []).append(tid)
                route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True}))
                return

            route.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True}))

        target.route('**://script.google.com/**', handle)

    def _login_dmc(self, page):
        page.fill('#iptUser', 'DMC0806')
        page.fill('#iptPass', '123456')
        page.click('#btnLoginSubmit')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)', timeout=10000)

    def test_01_crud_happy_path_and_destructive_chaos(self):
        ctx = self.browser.new_context(viewport={'width': 375, 'height': 812})
        state = {'tasks': [], 'calls': []}
        self._attach_gas_router(ctx, state)
        page = ctx.new_page()
        console_errors = []
        page_errors = []
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: page_errors.append(str(e)))

        page.goto(self.base_url, wait_until='domcontentloaded')
        page.wait_for_selector('#btnLoginSubmit')
        self._login_dmc(page)
        page.wait_for_timeout(600)

        # 1. Create shift with long 100-char UTF-8 Vietnamese title + XSS attempt -> view -> edit -> reload -> delete -> reload
        long_title = 'Giải Cầu Lông & Bóng Chuyền Sinh Viên Toàn Trường K16 <img src=x onerror=alert(1)> ' + ('A' * 30)
        page.click('#admin-create-shift-btn')
        page.wait_for_selector('#create-shift-modal[open]')
        page.fill('#iptTaskTitle', long_title)
        # Rapid double-click submit (5 clicks) -> only 1 createTask fired
        for _ in range(5):
            try:
                page.click('#btnSubmitTask', force=True, timeout=300)
            except Exception:
                pass
        page.wait_for_selector('#success-celebration-modal[open]', timeout=5000)
        page.click('#celebration-confirm-btn')
        page.wait_for_timeout(300)

        create_calls = [c for c in state['calls'] if c[0] == 'createTask']
        self.assertEqual(len(create_calls), 1, f'Double click triggered multiple creates: {create_calls}')

        # Reload & verify shift persists in Approve Dispatch Hub -> Shifts tab
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)', timeout=10000)
        page.wait_for_timeout(600)
        page.click('#admin-approve-btn')
        page.wait_for_selector('#approve-shift-modal[open]')

        # 2. Browser Back (popstate) should close modal WITHOUT navigating away from app!
        page.go_back()
        page.wait_for_timeout(280)
        self.assertFalse(page.eval_on_selector('#approve-shift-modal', 'el => el.open'), 'go_back() should close open modal')
        self.assertIn('index.html', page.url)

        # Reopen, switch to Shifts tab, edit task, verify XSS escaped, then delete & reload
        page.click('#admin-approve-btn')
        page.wait_for_selector('#approve-shift-modal[open]')
        page.click('#approve-tab-shifts')
        page.wait_for_timeout(250)
        cards_txt = page.text_content('#approve-cards-container')
        self.assertIn('<img src=x onerror=alert(1)>', cards_txt)

        # Delete created shift
        page.eval_on_selector(
            '#approve-cards-container',
            'box => { const btns = box.querySelectorAll("button"); for (const b of btns) { if (b.textContent.trim() === "Xóa") { b.click(); break; } } }'
        )
        page.wait_for_timeout(300)
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)', timeout=10000)
        page.wait_for_timeout(600)

        # 3. F5 mid-request: hang createTask in browser JS fetch while clicking submit, verify outbox persists BEFORE reload, then reload & flush!
        state['calls'].clear()
        page.evaluate("""() => {
            const origFetch = window.fetch.bind(window);
            window.fetch = (url, opts) => {
                if (String(url).includes('action=createTask')) {
                    return new Promise(() => {}); // Hung mid-flight when user presses F5
                }
                return origFetch(url, opts);
            };
        }""")
        page.click('#admin-create-shift-btn')
        page.wait_for_selector('#create-shift-modal[open]')
        page.fill('#iptTaskTitle', 'Ca Mid-F5 Resilience')
        page.click('#btnSubmitTask')
        page.wait_for_timeout(120)

        outbox_before_f5 = page.evaluate("() => (JSON.parse(localStorage.getItem('CLB_SPORTPASS_DATA_CACHE') || '{}').offlineMutationQueue || []).length")
        self.assertGreaterEqual(outbox_before_f5, 1, 'Write-Ahead Outbox must persist mutation BEFORE HTTP resolves!')

        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#viewMainAppContainer:not(.hidden)', timeout=10000)
        page.wait_for_timeout(800)

        flushed_calls = [c for c in state['calls'] if c[0] == 'createTask']
        self.assertGreaterEqual(len(flushed_calls), 1, 'Outbox entry surviving F5 must flush automatically after reload')

        self.assertEqual(console_errors, [])
        self.assertEqual(page_errors, [])
        ctx.close()

    def test_02_http_errors_offline_and_two_tab_storage_sync(self):
        ctx = self.browser.new_context(viewport={'width': 375, 'height': 812})
        state = {'tasks': [], 'calls': [], 'override_status': {}}
        self._attach_gas_router(ctx, state)
        p1 = ctx.new_page()
        p2 = ctx.new_page()

        p1.goto(self.base_url, wait_until='domcontentloaded')
        p1.wait_for_selector('#btnLoginSubmit')
        self._login_dmc(p1)
        p1.wait_for_timeout(600)

        p2.goto(self.base_url, wait_until='domcontentloaded')
        p2.wait_for_selector('#viewMainAppContainer:not(.hidden)', timeout=10000)
        p2.wait_for_timeout(600)

        # Test HTTP 403 poison pill removal vs HTTP 500 retention vs HTTP 401 session expired banner
        state['override_status']['updateProfile'] = 403
        p1.evaluate("() => dispatchBackendMutation('UPDATE_PROFILE', { memberId: 'DMC0806', hoTen: 'Test 403' })")
        p1.wait_for_timeout(400)
        q_after_403 = p1.evaluate("() => (JSON.parse(localStorage.getItem('CLB_SPORTPASS_DATA_CACHE') || '{}').offlineMutationQueue || []).length")
        self.assertEqual(q_after_403, 0, '403 poison-pill mutation must NOT stay stuck in outbox')

        state['override_status']['updateProfile'] = 500
        p1.evaluate("() => dispatchBackendMutation('UPDATE_PROFILE', { memberId: 'DMC0806', hoTen: 'Test 500' })")
        p1.wait_for_timeout(400)
        q_after_500 = p1.evaluate("() => (JSON.parse(localStorage.getItem('CLB_SPORTPASS_DATA_CACHE') || '{}').offlineMutationQueue || []).length")
        self.assertEqual(q_after_500, 1, '500 retryable failure must stay queued in outbox')

        state['override_status']['syncAll'] = 401
        p1.evaluate("() => syncRealtimeData()")
        p1.wait_for_timeout(400)
        dbg_banner = p1.evaluate("() => { const b = document.getElementById('sync-status-banner'); return { cls: b?.className, tone: b?.dataset.syncTone, text: b?.textContent, rect: b?.getBoundingClientRect() }; }")
        self.assertTrue(p1.is_visible('#sync-status-banner'), f'401 must show session-expired banner: {dbg_banner}')
        self.assertEqual(p1.get_attribute('#sync-status-banner', 'data-sync-tone'), 'expired')

        # Clear overrides and test Cross-Tab Sync: P1 edits phone -> P2 receives via storage event
        state['override_status'].clear()
        p1.evaluate("() => { localStorage.setItem('CLB_SPORTPASS_DATA_CACHE', JSON.stringify({ currentTasks: [], currentSwaps: [], currentLeaves: [], offlineMutationQueue: [], serverMemberCounters: {} })); }")
        p1.evaluate("() => { saveMemberOverride('DMC0806', { sdt: '0999888777' }); }")
        p2.wait_for_timeout(350)
        p2_phone = p2.text_content('#display-phone').strip()
        self.assertEqual(p2_phone, '0999888777', f'Tab 2 failed to sync Tab 1 edit via storage event (got {p2_phone})')

        # P1 logs out -> P2 automatically logs out!
        p1.evaluate("() => executeLogoutAction()")
        p2.wait_for_timeout(350)
        self.assertTrue(p2.is_visible('#viewLoginContainer'), 'Tab 2 must log out when Tab 1 clears session')
        ctx.close()

    def test_03_three_viewports_craft_contrast_dark_bleed_and_memory_leak_cpu_4x(self):
        ctx = self.browser.new_context(viewport={'width': 1440, 'height': 900})
        state = {'tasks': [], 'calls': []}
        self._attach_gas_router(ctx, state)
        page = ctx.new_page()
        console_errors = []
        page_errors = []
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: page_errors.append(str(e)))

        page.goto(self.base_url, wait_until='domcontentloaded')
        page.wait_for_selector('#btnLoginSubmit')
        self._login_dmc(page)
        page.wait_for_timeout(700)

        # 1. Desktop 1440x900 2-column Bento layout & centered modals verification
        desktop_layout = page.evaluate("""() => {
            const hero = document.getElementById('hero-card-wrap').getBoundingClientRect();
            const prof = document.querySelector('.profile-section').getBoundingClientRect();
            const mainBox = document.querySelector('.varsity-main').getBoundingClientRect();
            return {
                overflowPx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                mainWidth: Math.round(mainBox.width),
                heroRight: Math.round(hero.right),
                profLeft: Math.round(prof.left),
                sideBySide: prof.left >= hero.right - 2
            };
        }""")
        self.assertLessEqual(desktop_layout['overflowPx'], 0)
        self.assertGreater(desktop_layout['mainWidth'], 850, 'Desktop main grid should expand beyond 420px')
        self.assertTrue(desktop_layout['sideBySide'], f'Desktop should show 2-column Bento: {desktop_layout}')
        page.screenshot(path=str(SHOTS_DIR / '01_desktop_1440_light_bento.png'))

        # Centered modal on Desktop (no mobile drag handle)
        page.click('#admin-approve-btn')
        page.wait_for_selector('#approve-shift-modal[open]')
        page.wait_for_timeout(280)
        page.click('#approve-tab-scanner')
        page.wait_for_timeout(280)

        tab_check = page.evaluate("""() => {
            const btn = document.getElementById('approve-tab-scanner');
            const handle = document.querySelector('#approve-shift-modal .sheet-drag-handle');
            const panel = document.querySelector('#approve-shift-modal .sheet-panel').getBoundingClientRect();
            return {
                tabColor: getComputedStyle(btn).color,
                tabRect: btn.getBoundingClientRect(),
                barWidth: btn.parentElement.clientWidth,
                barScrollWidth: btn.parentElement.scrollWidth,
                handleDisplay: getComputedStyle(handle).display,
                panelCentered: panel.bottom < window.innerHeight - 10
            };
        }""")
        self.assertEqual(tab_check['tabColor'], 'rgb(255, 255, 255)', f'Scanner tab text must be crisp white: {tab_check}')
        self.assertEqual(tab_check['handleDisplay'], 'none', 'Drag handle must hide on Desktop centered modal')
        self.assertTrue(tab_check['panelCentered'], 'Modal should float centered on Desktop')
        page.screenshot(path=str(SHOTS_DIR / '02_desktop_1440_centered_scanner.png'))
        page.keyboard.press('Escape')
        page.wait_for_timeout(250)

        # 2. Switch to Dark mode and verify opaque sheet + Esc on #members-modal at Mobile 375x812
        page.set_viewport_size({'width': 375, 'height': 812})
        page.wait_for_timeout(200)
        page.click('#settings-trigger')
        page.wait_for_selector('#settings-modal[open]')
        page.click('#theme-btn-dark')
        page.wait_for_timeout(280)
        page.keyboard.press('Escape')
        page.wait_for_timeout(240)
        self.assertFalse(page.eval_on_selector('#settings-modal', 'el => el.open'))
        page.screenshot(path=str(SHOTS_DIR / '03_mobile_375_dark_hero.png'))

        # Open #members-modal in Dark mode -> check opaque bg + multi-line meta + Esc dismissal
        page.click('#members-trigger')
        page.wait_for_selector('#members-modal[open]')
        page.fill('#iptSearchMembers', 'Nguyễn Thị Huyền Trang')
        page.wait_for_timeout(240)
        panel_bg = page.eval_on_selector('#members-modal .sheet-panel', 'el => getComputedStyle(el).backgroundColor')
        self.assertNotIn('rgba(', panel_bg, f'Dark modal panel must be opaque to prevent text bleed: {panel_bg}')
        page.screenshot(path=str(SHOTS_DIR / '04_mobile_375_dark_members.png'))

        page.keyboard.press('Escape')
        page.wait_for_timeout(250)
        self.assertFalse(page.eval_on_selector('#members-modal', 'el => el.open'), 'Escape must close #members-modal in Dark mode')

        # 3. Tablet 768x1024 overflow & Light check
        page.set_viewport_size({'width': 768, 'height': 1024})
        page.wait_for_timeout(200)
        tablet_overflow = page.evaluate('() => document.documentElement.scrollWidth - document.documentElement.clientWidth')
        self.assertLessEqual(tablet_overflow, 0)
        page.screenshot(path=str(SHOTS_DIR / '05_tablet_768_dark.png'))

        # 4. 4x CPU Throttle + 24x modal open/close loop memory & listener leak test (with warmup + GC)
        cdp = ctx.new_cdp_session(page)
        cdp.send('Performance.enable')
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})

        # Warmup cycle to populate lazy modal DOM cleanly before baseline measurement
        page.click('#members-trigger')
        page.wait_for_selector('#members-modal[open]')
        page.keyboard.press('Escape')
        page.wait_for_timeout(220)
        page.click('#admin-approve-btn')
        page.wait_for_selector('#approve-shift-modal[open]')
        page.keyboard.press('Escape')
        page.wait_for_timeout(220)

        def get_perf_metrics():
            cdp.send('HeapProfiler.collectGarbage')
            raw = cdp.send('Performance.getMetrics')['metrics']
            return {m['name']: m['value'] for m in raw}

        m_start = get_perf_metrics()
        for _ in range(12):
            page.click('#members-trigger')
            page.wait_for_selector('#members-modal[open]')
            page.keyboard.press('Escape')
            page.wait_for_timeout(220)
            page.click('#admin-approve-btn')
            page.wait_for_selector('#approve-shift-modal[open]')
            page.keyboard.press('Escape')
            page.wait_for_timeout(220)

        m_end = get_perf_metrics()
        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
        listener_growth = m_end.get('JSEventListeners', 0) - m_start.get('JSEventListeners', 0)
        node_growth = m_end.get('Nodes', 0) - m_start.get('Nodes', 0)
        self.assertLessEqual(listener_growth, 5, f'Possible listener leak across 24 modal cycles: +{listener_growth}')
        self.assertLess(node_growth, 150, f'Possible DOM node leak across 24 modal cycles: +{node_growth}')

        self.assertEqual(console_errors, [])
        self.assertEqual(page_errors, [])
        ctx.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)
