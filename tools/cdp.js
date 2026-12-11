/* Minimal Chrome DevTools Protocol client (no deps, Node 22 WebSocket). */
const http = require('http');
const fs = require('fs');

function req(method, path) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: 9222, path, method }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve(data));
    });
    r.on('error', reject);
    r.end();
  });
}

class Tab {
  constructor(wsUrl, id) {
    this.wsUrl = wsUrl;
    this.id = id;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.errors = [];
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve(this);
      this.ws.onerror = (e) => reject(new Error('ws error'));
      this.ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        } else if (msg.method) {
          const cbs = this.listeners.get(msg.method) || [];
          cbs.forEach((cb) => cb(msg.params));
        }
      };
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error('timeout: ' + method));
        }
      }, 45000);
    });
  }

  async init() {
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Log.enable');
    this.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      this.errors.push('EXCEPTION: ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
    });
    this.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error' || p.type === 'warning') {
        this.errors.push(p.type.toUpperCase() + ': ' + (p.args || []).map((a) => a.value || a.description || '').join(' '));
      }
    });
    this.on('Log.entryAdded', (p) => {
      const e = p.entry || {};
      if (e.level === 'error') this.errors.push('LOG: ' + e.text + ' ' + (e.url || ''));
    });
    return this;
  }

  async goto(url, waitMs = 700) {
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, waitMs));
  }

  async eval(expr, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise,
      userGesture: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('eval error: ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
    }
    return res.result.value;
  }

  async waitFor(expr, timeoutMs = 15000, label = '') {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      try {
        const v = await this.eval(expr);
        if (v) return v;
      } catch (e) { /* page may be mid-navigation */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('waitFor timeout: ' + (label || expr));
  }

  async shot(file, width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: mobile ? 2 : 1, mobile,
    });
    await new Promise((r) => setTimeout(r, 450));
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    await this.send('Emulation.clearDeviceMetricsOverride');
    return file;
  }

  close() { try { this.ws.close(); } catch (e) { /* ignore */ } }
}

async function newTab(url = 'about:blank') {
  const raw = await req('PUT', '/json/new?' + encodeURIComponent(url));
  let info;
  try { info = JSON.parse(raw); } catch (e) { throw new Error('cannot create tab: ' + raw.slice(0, 200)); }
  const tab = new Tab(info.webSocketDebuggerUrl, info.id);
  await tab.connect();
  await tab.init();
  return tab;
}

async function closeTab(tab) {
  tab.close();
  try { await req('GET', '/json/close/' + tab.id); } catch (e) { /* ignore */ }
}

module.exports = { newTab, closeTab, req };
