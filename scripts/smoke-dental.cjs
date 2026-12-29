/* Local browser smoke checks for an Expo web export with EXPO_PUBLIC_ENABLE_DEMO=true.
 * Usage: node scripts/smoke-dental.cjs [export-directory]
 * CHROME_PATH overrides the Chrome executable; SMOKE_OUTPUT overrides .tmp/smoke.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const workspace = path.resolve(__dirname, '..');
const exportRoot = path.resolve(workspace, process.argv[2] || 'dist');
const outputRoot = path.resolve(workspace, process.env.SMOKE_OUTPUT || '.tmp/smoke-dental');
const chromePath = process.env.CHROME_PATH || (process.platform === 'win32'
  ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  : '/usr/bin/google-chrome');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const passed = [];
const errors = [];
let browser;
let client;
let server;

function pass(description) {
  passed.push(description);
  process.stdout.write(`PASS ${description}\n`);
}

async function until(action, description, timeout = 12000) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const result = await action();
      if (result) return result;
    } catch (error) { lastError = error; }
    await pause(120);
  }
  throw new Error(`Timed out: ${description}${lastError ? ` (${lastError.message})` : ''}`);
}

class DevTools {
  constructor(socket) {
    this.socket = socket;
    this.sequence = 0;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id) {
        const request = this.pending.get(message.id);
        if (!request) return;
        this.pending.delete(message.id);
        clearTimeout(request.timer);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result || {});
      } else if (message.method === 'Runtime.exceptionThrown') {
        const detail = message.params.exceptionDetails;
        errors.push(detail.exception?.description || detail.text);
      } else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        errors.push(message.params.entry.text);
      } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '));
      }
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new DevTools(socket);
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`DevTools timeout: ${method}`));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(fn, ...args) {
    const expression = `(${fn.toString()})(...${JSON.stringify(args)})`;
    const response = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    }
    return response.result?.value;
  }
}

function startServer() {
  const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
  };
  server = http.createServer((req, res) => {
    let requestPath;
    try { requestPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
    catch { res.writeHead(400).end(); return; }
    let file = path.resolve(exportRoot, `.${requestPath}`);
    if (file !== exportRoot && !file.startsWith(`${exportRoot}${path.sep}`)) {
      res.writeHead(403).end(); return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      if (path.extname(file)) { res.writeHead(404).end(); return; }
      file = path.join(exportRoot, 'index.html');
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

async function clickText(text, exact = true) {
  return client.evaluate((wanted, matchExactly) => {
    const candidates = [...document.querySelectorAll('[role="button"], button, a')];
    const target = candidates.find((element) => {
      const value = element.innerText.trim();
      const visible = element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().height > 0;
      return visible && (matchExactly ? value === wanted : value.includes(wanted));
    });
    if (!target) throw new Error(`Button not found: ${wanted}`);
    target.scrollIntoView({ block: 'center', inline: 'center' });
    target.click();
    return true;
  }, text, exact);
}

async function clickLabel(label) {
  return client.evaluate((wanted) => {
    const target = [...document.querySelectorAll('[aria-label]')].find((element) => element.getAttribute('aria-label') === wanted && element.getBoundingClientRect().width > 0);
    if (!target) throw new Error(`Accessible element not found: ${wanted}`);
    target.scrollIntoView({ block: 'center', inline: 'center' });
    target.click();
    return true;
  }, label);
}

async function input(label, value) {
  return client.evaluate((wanted, text) => {
    const element = [...document.querySelectorAll('input,textarea')].find((node) => node.getAttribute('aria-label') === wanted && node.getBoundingClientRect().width > 0);
    if (!element) throw new Error(`Input not found: ${wanted}`);
    element.scrollIntoView({ block: 'center' });
    element.focus();
    const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, label, value);
}

async function waitText(text) {
  return until(() => client.evaluate((wanted) => document.body.innerText.includes(wanted), text), `text: ${text}`);
}

async function screenshot(name) {
  await client.evaluate(() => {
    for (const element of document.querySelectorAll('*')) {
      if (element.scrollHeight > element.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(element).overflowY)) element.scrollTop = 0;
    }
    document.activeElement?.blur();
  });
  await pause(200);
  const result = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(outputRoot, name), Buffer.from(result.data, 'base64'));
}

async function storedState() {
  return client.evaluate(() => {
    for (let index = 0; index < localStorage.length; index += 1) {
      try {
        const value = JSON.parse(localStorage.getItem(localStorage.key(index)));
        if (value?.version === 1 && Array.isArray(value.appointments) && value.patient) return value;
      } catch { /* Ignore unrelated browser storage. */ }
    }
    return null;
  });
}

async function checkMobileLayout(width, height, screenshotName) {
  await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  await pause(250);
  const geometry = await client.evaluate(() => {
    const elements = [...document.querySelectorAll('*')];
    const tabs = ['Trang chủ', 'Bác sĩ', 'Lịch hẹn', 'Cá nhân'].map((label) => {
      const element = elements.find((node) => node.children.length === 0 && node.textContent.trim() === label && node.getBoundingClientRect().width > 0);
      if (!element) return { label, missing: true };
      const rect = element.getBoundingClientRect();
      return { label, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
    });
    const overflowingText = elements.filter((element) => {
      if (element.children.length || !element.textContent.trim()) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      if (!rect.width || !rect.height || style.visibility === 'hidden' || /ionicons/i.test(style.fontFamily)) return false;
      if (rect.left >= -1 && rect.right <= innerWidth + 1) return false;
      // Horizontal specialty lists intentionally extend beyond their scroll viewport.
      for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (ancestor.scrollWidth > ancestor.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(ancestor).overflowX)) return false;
      }
      return true;
    }).map((element) => {
      const rect = element.getBoundingClientRect();
      return { text: element.textContent.trim().slice(0, 120), left: rect.left, right: rect.right };
    });
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, tabs, overflowingText };
  });
  fs.writeFileSync(path.join(outputRoot, `layout-${width}.json`), JSON.stringify(geometry, null, 2));
  await screenshot(screenshotName);
  assert.equal(geometry.width, width);
  assert.ok(geometry.scrollWidth <= width + 1, `Horizontal document overflow: ${JSON.stringify(geometry)}`);
  assert.deepEqual(geometry.overflowingText, [], `Text outside horizontal viewport: ${JSON.stringify(geometry.overflowingText)}`);
  for (const tab of geometry.tabs) {
    assert.ok(!tab.missing && tab.top >= 0 && tab.bottom <= height && tab.left >= 0 && tab.right <= width,
      `Tab label outside viewport: ${JSON.stringify(tab)}`);
  }
  pass(`Home ${width}×${height}: no document/text horizontal overflow; all four tab labels inside viewport`);
}

async function contentLayout(name) {
  for (const width of [390, 320]) {
    await client.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    await pause(180);
    const geometry = await client.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      overflow: [...document.querySelectorAll('input,textarea,[role="button"]')].filter(element => {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || (rect.left >= -1 && rect.right <= innerWidth + 1)) return false;
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
          if (['auto', 'scroll'].includes(getComputedStyle(ancestor).overflowX)) return false;
        }
        return true;
      }).map(element => element.innerText || element.getAttribute('aria-label')) }));
    assert.ok(geometry.scrollWidth <= width + 1, `${name}: document overflow ${JSON.stringify(geometry)}`);
    assert.deepEqual(geometry.overflow, [], `${name}: controls outside viewport`);
    await screenshot(`${name}-${width}.png`);
  }
  pass(`${name} fits mobile widths 320 and 390`);
}

async function buttons() {
  return client.evaluate(() => [...document.querySelectorAll('[role="button"],button')]
    .filter(element => element.getBoundingClientRect().width > 0).map(element => element.innerText.trim()));
}

async function main() {
  assert.ok(fs.existsSync(path.join(exportRoot, 'index.html')), 'Build a demo web export before running this smoke check.');
  assert.ok(fs.existsSync(chromePath), `Chrome executable missing: ${chromePath}`);
  fs.mkdirSync(outputRoot, { recursive: true });
  const profile = path.join(outputRoot, `chrome-${Date.now()}-${process.pid}`);
  fs.mkdirSync(profile);
  const appPort = await startServer();
  const origin = `http://127.0.0.1:${appPort}`;
  browser = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-extensions',
    '--disable-component-update', '--disable-sync', '--disable-gpu', '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling', '--mute-audio', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let spawnError;
  browser.once('error', error => { spawnError = error; });
  const devtoolsPort = await until(() => {
    if (spawnError) throw spawnError;
    const activePort = path.join(profile, 'DevToolsActivePort');
    return fs.existsSync(activePort) ? Number(fs.readFileSync(activePort, 'utf8').split(/\r?\n/)[0]) : false;
  }, 'Chrome debugging endpoint', 20000);
  const targets = await fetch(`http://127.0.0.1:${devtoolsPort}/json/list`).then(response => response.json());
  client = await DevTools.connect(targets.find(item => item.type === 'page').webSocketDebuggerUrl);
  await client.send('Browser.getVersion');
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Log.enable');
  await client.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Ho_Chi_Minh' });
  await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await client.send('Page.navigate', { url: origin });
  await waitText('Chào bạn trở lại');
  await contentLayout('login');
  assert.ok(!(await buttons()).includes('Mở phiên kiểm thử'));
  await client.send('Page.navigate', { url: `${origin}/login?preview=1` });
  await waitText('Kiểm thử nội bộ');
  await clickText('Khách hàng');
  await clickText('Mở phiên kiểm thử');
  await waitText('Nụ cười khỏe mỗi ngày');
  await until(storedState, 'patient demo state persisted');
  await checkMobileLayout(390, 844, 'patient-home.png');
  await checkMobileLayout(320, 844, 'patient-home-320.png');
  const home = await client.evaluate(() => document.body.innerText);
  assert.ok(!home.includes('Bảo hiểm y tế') && !home.includes('Giấy khám sức khỏe'));
  await clickLabel('Xem hồ sơ Nguyễn Minh Anh');
  await waitText('Hồ sơ bác sĩ');
  await waitText('Dịch vụ phụ trách');
  await contentLayout('doctor-profile');
  await clickText('Đặt lịch khám', false);
  await waitText('Chọn thời gian phù hợp với bạn');
  await clickLabel('Chọn dịch vụ nha khoa. Đang chọn Khám răng miệng tổng quát');
  await client.evaluate(() => {
    const option = [...document.querySelectorAll('[role="radio"]')].find(element => element.innerText.includes('Tư vấn kế hoạch điều trị'));
    if (!option) throw new Error('The expanded service picker is missing an alternate service.');
    option.click();
  });
  await until(() => client.evaluate(() => !!document.querySelector('[aria-label="Chọn dịch vụ nha khoa. Đang chọn Tư vấn kế hoạch điều trị"]')), 'alternate service selected');
  await clickLabel('Quay lại');
  await waitText('Hồ sơ bác sĩ');
  await clickLabel('Quay lại');
  await waitText('Nụ cười khỏe mỗi ngày');
  pass('Doctor profile opens booking, permits changing service, and returns to the home screen');
  await clickText('Dịch vụ & bảng giá', false);
  await waitText('30 dịch vụ nha khoa');
  await input('Tìm dịch vụ nha khoa', 'Chăm sóc nha chu');
  await waitText('1 dịch vụ phù hợp');
  await contentLayout('dental-price-list');
  await clickText('Chọn lịch hẹn', false);
  await waitText('Chọn thời gian phù hợp với bạn');
  assert.ok((await client.evaluate(() => document.body.innerText)).includes('Chăm sóc nha chu'));
  await client.evaluate(() => {
    const days = [...document.querySelectorAll('[role="radio"][aria-label]')]
      .filter(element => !element.getAttribute('aria-label').startsWith('Khám lúc '));
    (days[2] || days[1] || days[0]).click();
  });
  await until(() => client.evaluate(() => Boolean(document.querySelector('[aria-label^="Khám lúc "]'))), 'future dental slot');
  await client.evaluate(() => document.querySelector('[aria-label^="Khám lúc "]').click());
  await clickText('Tiếp tục', false);
  await until(() => client.evaluate(() => [...document.querySelectorAll('[aria-live="polite"]')].some(element => {
    const bounds = element.getBoundingClientRect();
    return element.textContent.includes('nhập ít nhất 5 ký tự') && bounds.top >= 0 && bounds.bottom <= window.innerHeight;
  })), 'booking validation message visible without scrolling');
  pass('Booking validation stays visible beside the continue button');
  const reason = `Kiểm tra nha chu qua browser smoke ${Date.now()}`;
  await input('Tình trạng răng miệng *', reason);
  await contentLayout('dental-booking');
  await clickText('Tiếp tục', false);
  await waitText('Kiểm tra lịch hẹn');
  await waitText('60 phút');
  await clickText('Lưu lịch hẹn', false);
  await waitText('Đã lưu lịch hẹn trên thiết bị.');
  const booking = await until(async () => (await storedState())?.appointments.find(item => item.reason === reason), 'dental booking persisted');
  assert.equal(booking.serviceId, 'sv-10');
  assert.equal(booking.doctorId, '5');
  assert.equal(booking.durationMinutes, 60);
  assert.equal(booking.fee, 500000);
  assert.equal(booking.status, 'pending');
  pass('Selected dental service persists with correct doctor, price, duration and pending status');
  await client.send('Page.navigate', { url: `${origin}/staff` });
  await waitText('Nụ cười khỏe mỗi ngày');
  assert.ok(!(await buttons()).includes('Hồ sơ điều trị'));
  pass('Patient cannot open staff area by direct URL');

  async function enterRole(label) {
    await client.evaluate(() => localStorage.removeItem('@an-tam/auth/session/v1'));
    await client.send('Page.navigate', { url: `${origin}/login?preview=1` });
    await waitText('Kiểm thử nội bộ');
    await clickText(label);
    await clickText('Mở phiên kiểm thử');
    await waitText('Đăng xuất');
  }
  await enterRole('Lễ tân');
  let choices = await buttons();
  assert.ok(choices.includes('Lịch hẹn') && choices.includes('Hóa đơn'));
  assert.ok(!choices.includes('Hồ sơ điều trị') && !choices.includes('Quản lý') && !choices.includes('Thống kê'));
  await contentLayout('reception-appointments');
  await clickText('Xác nhận lịch', false);
  await clickText('Lưu thay đổi', false);
  await waitText('Đã cập nhật lịch hẹn.');
  await clickText('Hóa đơn');
  await waitText('Danh sách hóa đơn');
  assert.ok(!(await client.evaluate(() => document.body.innerText)).includes('Chẩn đoán'));
  await contentLayout('reception-invoices');
  pass('Receptionist sees appointments and billing while clinical and administration modules stay unavailable');

  await enterRole('Bác sĩ');
  choices = await buttons();
  assert.ok(choices.includes('Lịch hẹn') && choices.includes('Hồ sơ điều trị'));
  assert.ok(!choices.includes('Hóa đơn') && !choices.includes('Quản lý') && !choices.includes('Thống kê'));
  await clickText('Hồ sơ điều trị');
  await waitText('Ghi phiếu điều trị');
  await contentLayout('doctor-treatments');
  await clickText('Trần Minh Ngọc', false);
  await input('Chẩn đoán', 'Dữ liệu kiểm thử giao diện nha khoa, không phải hồ sơ thực tế.');
  await clickText('Khám răng miệng tổng quát', false);
  await input('Số lượng · Khám răng miệng tổng quát', '2');
  await input('Số răng / vùng điều trị', 'Toàn hàm');
  await input('Ghi chú điều trị', 'Phiếu kiểm thử tự động bằng dữ liệu giả lập.');
  await input('Chỉ định tái khám', 'Theo lịch phòng khám minh họa');
  await clickText('Lưu phiếu và hoàn tất khám', false);
  await waitText('Đã lưu phiếu điều trị và hoàn tất lượt khám.');
  pass('Doctor sees treatment module without billing or management actions');

  await enterRole('Quản trị viên');
  choices = await buttons();
  for (const label of ['Lịch hẹn', 'Hồ sơ điều trị', 'Hóa đơn', 'Quản lý', 'Thống kê']) assert.ok(choices.includes(label), `Admin missing ${label}`);
  await clickText('Hồ sơ điều trị');
  await clickText('Trần Minh Ngọc', false);
  await input('Chẩn đoán', 'Phiếu điều trị minh họa kiểm tra luồng hóa đơn.');
  await clickText('Khám răng miệng tổng quát', false);
  await clickText('Lưu phiếu và hoàn tất khám', false);
  await waitText('Đã lưu phiếu điều trị và hoàn tất lượt khám.');
  await clickText('Hóa đơn');
  await clickText('Xem các dòng tính tiền', false);
  await clickText('Lập hóa đơn dịch vụ', false);
  await waitText('Đã lập hóa đơn theo các dịch vụ trong phiếu điều trị.');
  await clickText('Ghi nhận thanh toán', false);
  await clickText('Xác nhận đã thu tiền', false);
  await waitText('Đã ghi nhận thanh toán.');
  pass('Treatment completion creates a service invoice and payment requires confirmation');
  await clickText('Quản lý');
  await contentLayout('admin-management');
  await clickText('Bác sĩ');
  await clickText('Thêm bác sĩ', false);
  await input('Họ tên', 'Nguyễn Kiểm Thử');
  await input('Chuyên môn nha khoa', 'Nha khoa tổng quát');
  await clickText('Nha khoa tổng quát');
  await clickText('Lưu bác sĩ', false);
  await waitText('Đã lưu thông tin bác sĩ.');
  await clickText('Lịch làm việc');
  await clickText('Nguyễn Kiểm Thử', false);
  await input('Ngày làm việc (YYYY-MM-DD)', '2090-12-30');
  await clickText('Lưu ca làm việc', false);
  await waitText('Đã thêm ca làm việc.');
  await clickText('Chỉnh giờ', false);
  await input('Bắt đầu (HH:mm)', '09:00');
  await clickText('Lưu ca làm việc', false);
  await waitText('Đã cập nhật ca làm việc.');
  await clickText('Gỡ ca');
  await clickText('Xác nhận gỡ ca', false);
  await waitText('Đã gỡ ca làm việc.');
  pass('Administrator can add an assigned doctor and create, edit and remove a future shift');
  await clickText('Thống kê');
  await contentLayout('admin-statistics');
  await input('Từ ngày (YYYY-MM-DD)', '2020-01-01');
  await input('Đến ngày (YYYY-MM-DD)', '2090-12-31');
  await clickText('Xem theo kỳ', false);
  await waitText('Kỳ 2020-01-01 đến 2090-12-31');
  await clickText('Đăng xuất', false);
  await waitText('Chào bạn trở lại');
  pass('Administrator can access all five modules and logout returns to login');
  assert.deepEqual(errors, [], `Browser runtime errors: ${errors.join('\n')}`);
  pass('No browser runtime or console errors during dental role flows');
  process.stdout.write(`\n${passed.length} dental browser checks passed. Artifacts: ${outputRoot}\n`);
}

main().catch(async error => {
  process.stderr.write(`FAIL ${error.stack}\n`);
  if (client) {
    try {
      await screenshot('failure.png');
      fs.writeFileSync(path.join(outputRoot, 'failure.json'), JSON.stringify({ error: error.message, browserErrors: errors,
        ...(await client.evaluate(() => ({ url: location.href, text: document.body.innerText }))) }, null, 2));
    } catch { /* Keep original failure. */ }
  }
  process.exitCode = 1;
}).finally(async () => {
  if (client) { try { await client.send('Browser.close'); } catch { /* Browser already closed. */ } client.socket.close(); }
  if (browser && browser.exitCode === null) browser.kill();
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

