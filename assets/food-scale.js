(() => {
  'use strict';

  const get = id => document.getElementById('scale-' + id);
  const dialog = get('dialog');
  const mode = get('mode');
  const setup = get('custom');
  const format = get('format');
  const deviceActions = get('device-actions');
  const keyboard = get('keyboard');
  const connect = get('connect');
  const disconnect = get('disconnect');
  const read = get('read');
  const apply = get('apply');
  const status = get('status');
  const reading = get('reading');
  const scaleService = '0000181d-0000-1000-8000-00805f9b34fb';
  const weightMeasurement = '00002a9d-0000-1000-8000-00805f9b34fb';
  const supportsBluetooth = window.isSecureContext && typeof navigator.bluetooth?.requestDevice === 'function';
  const maxAge = 30_000;
  const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const textDecoder = new TextDecoder('utf-8', { fatal: true });

  let active;
  let latest;
  let expiry;
  let target;
  let opener;
  let message = '';

  function uuid(value) {
    const text = value.trim().toLowerCase().replace(/^0x/, '');
    if (/^[0-9a-f]{4}$/.test(text)) return '0000' + text + '-0000-1000-8000-00805f9b34fb';
    if (/^[0-9a-f]{8}$/.test(text)) return text + '-0000-1000-8000-00805f9b34fb';
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(text)) return text;
    throw new Error('请输入设备文档里的服务 UUID 和特征 UUID。');
  }

  function parseText(value) {
    const match = /^([-+]?\d+(?:\.\d+)?)\s*(g|grams?|克|kg|千克|公斤|lb|lbs|磅|oz|盎司)?$/iu.exec(value.normalize('NFKC').trim());
    if (!match) throw new Error('重量文本格式有误。请检查设备是否发送类似 180.5 g 的读数。');
    const unit = (match[2] || 'g').toLowerCase();
    const multiplier = /^(kg|千克|公斤)$/.test(unit) ? 1000
      : /^(lbs?|磅)$/.test(unit) ? 453.59237
      : /^(oz|盎司)$/.test(unit) ? 28.349523125 : 1;
    return Number(match[1]) * multiplier;
  }

  function parseStandard(data) {
    if (data.byteLength < 3) throw new Error('标准重量数据不完整，请重新称重。');
    const flags = data.getUint8(0);
    const length = 3 + (flags & 2 ? 7 : 0) + (flags & 4 ? 1 : 0) + (flags & 8 ? 4 : 0);
    if (data.byteLength < length) throw new Error('标准重量数据不完整，请重新称重。');
    const value = data.getUint16(1, true);
    if (value === 0xffff) throw new Error('秤报告本次测量失败，请重新称重。');
    let measuredAt = null;
    if (flags & 2) {
      const year = data.getUint16(3, true);
      const month = data.getUint8(5);
      const day = data.getUint8(6);
      const hour = data.getUint8(7);
      const minute = data.getUint8(8);
      const second = data.getUint8(9);
      const date = new Date(year, month - 1, day, hour, minute, second);
      if (year >= 1582 && year <= 9999 && date.getMonth() === month - 1 && date.getDate() === day &&
          date.getHours() === hour && date.getMinutes() === minute && date.getSeconds() === second) {
        measuredAt = date;
      }
    }
    return { grams: value * (flags & 1 ? 4.5359237 : 5), measuredAt };
  }

  function configuration() {
    if (mode.value === 'standard') {
      return { service: scaleService, characteristic: weightMeasurement, parse: parseStandard };
    }
    const service = uuid(get('service').value);
    const characteristic = uuid(get('characteristic').value);
    if (format.value === 'text') {
      return { service, characteristic, parse: data => ({ grams: parseText(textDecoder.decode(data)) }) };
    }
    const offset = get('offset').valueAsNumber;
    const factor = get('factor').valueAsNumber;
    if (!Number.isInteger(offset) || offset < 0 || offset > 508 || !Number.isFinite(factor) || factor <= 0) {
      throw new Error('请核对字节偏移和克数换算系数。');
    }
    const littleEndian = get('endian').value === 'le';
    const [bytes, getter] = {
      uint16: [2, 'getUint16'],
      int32: [4, 'getInt32'],
      float32: [4, 'getFloat32'],
    }[format.value];
    return {
      service, characteristic,
      parse(data) {
        if (data.byteLength < offset + bytes) throw new Error('设备数据长度与设置不符，请核对字节偏移和数据类型。');
        return { grams: data[getter](offset, littleEndian) * factor };
      },
    };
  }

  function cleanGrams(grams) {
    if (!Number.isFinite(grams) || Math.abs(grams) > 100_000) throw new Error('重量读数无效或超出范围，请检查设备设置。');
    return grams;
  }

  function applyValue() {
    if (!target?.isConnected || target.matches(':disabled')) return null;
    let grams;
    if (mode.value === 'keyboard') {
      try { grams = cleanGrams(parseText(keyboard.value)); } catch { return null; }
    } else {
      if (!latest || Date.now() - latest.receivedAt > maxAge) return null;
      grams = latest.grams;
    }
    const rounded = Math.round(grams * 100) / 100;
    const min = target.min === '' ? 0 : Number(target.min);
    const max = target.max === '' ? Infinity : Number(target.max);
    return rounded > 0 && rounded >= min && rounded <= max ? rounded : null;
  }

  function render() {
    const isKeyboard = mode.value === 'keyboard';
    const isCustom = mode.value === 'custom';
    setup.hidden = !isCustom;
    get('binary').hidden = !isCustom || format.value === 'text';
    get('keyboard-field').hidden = !isKeyboard;
    deviceActions.hidden = isKeyboard;
    get('bluetooth-help').hidden = isKeyboard || supportsBluetooth;
    connect.disabled = !supportsBluetooth || Boolean(active);
    disconnect.hidden = !active?.ready;
    read.hidden = !active?.ready || !active.channel?.properties.read;
    read.disabled = Boolean(active?.reading);
    apply.disabled = applyValue() === null;
    reading.textContent = latest ? number.format(latest.grams) + ' 克' : '— 克';
    status.textContent = message;
  }

  function clearReading() {
    clearTimeout(expiry);
    latest = null;
  }

  function receive(session, data) {
    if (active !== session) return;
    clearReading();
    try {
      const { grams, measuredAt } = session.parse(data);
      const now = Date.now();
      if (measuredAt && now - measuredAt.getTime() > 120_000) {
        throw new Error('收到秤里的历史重量。请重新称重，并核对秤的时钟。');
      }
      latest = { grams: cleanGrams(grams), receivedAt: now };
      message = grams <= 0 ? '请先去皮，再放上食物。'
        : measuredAt ? '已收到秤的读数。秤记录时间 ' + measuredAt.toLocaleTimeString('zh-CN') + '。'
        : '已收到秤的读数。请核对秤屏上的稳定重量。';
      expiry = setTimeout(() => {
        clearReading();
        message = '读数已超过 30 秒，请重新称重。';
        render();
      }, maxAge);
    } catch (error) {
      message = error.message;
    }
    render();
  }

  function release(notice = '') {
    const old = active;
    active = null;
    clearReading();
    old?.device?.removeEventListener('gattserverdisconnected', old.onDisconnect);
    old?.channel?.removeEventListener('characteristicvaluechanged', old.onValue);
    if (old?.device?.gatt?.connected) old.device.gatt.disconnect();
    message = notice;
    render();
  }

  async function chooseDevice() {
    if (!supportsBluetooth || active) return;
    let config;
    try {
      config = configuration();
    } catch (error) {
      message = error.message;
      render();
      return;
    }

    const session = { parse: config.parse };
    active = session;
    message = '请在浏览器的蓝牙列表中选择食物秤。';
    render();
    try {
      const options = {
        optionalServices: [config.service],
        ...(mode.value === 'custom' || get('show-all').checked
          ? { acceptAllDevices: true } : { filters: [{ services: [config.service] }] }),
      };
      const device = await navigator.bluetooth.requestDevice(options);
      if (active !== session) return;
      session.device = device;
      session.onDisconnect = () => {
        if (active === session) release('蓝牙已断开。请确认秤已唤醒，再重新连接。');
      };
      device.addEventListener('gattserverdisconnected', session.onDisconnect);
      message = '正在读取秤的重量服务…';
      render();
      const server = await device.gatt.connect();
      if (active !== session) {
        if (active?.device !== device && device.gatt.connected) device.gatt.disconnect();
        return;
      }
      const service = await server.getPrimaryService(config.service);
      if (active !== session) return;
      const channel = await service.getCharacteristic(config.characteristic);
      if (active !== session) return;
      session.channel = channel;
      const pushes = channel.properties.notify || channel.properties.indicate;
      if (!pushes && !channel.properties.read) throw new Error('所选特征无法读取重量。请核对秤的协议。');
      const name = device.name || '食物秤';
      session.onValue = event => receive(session, event.target.value);
      if (pushes) {
        channel.addEventListener('characteristicvaluechanged', session.onValue);
        await channel.startNotifications();
      }
      if (active !== session) return;
      session.ready = true;
      if (!latest) message = name + ' 已连接。' + (pushes ? '请称重，等待读数。' : '称重后点「读取一次」。');
      render();
    } catch (error) {
      if (active !== session) return;
      const chosen = Boolean(session.device);
      const notice = error.name === 'NotFoundError'
        ? (chosen ? '这台秤未提供所选重量服务或特征。请用其他模式，或查阅设备协议。' : '未选中设备。请唤醒秤后重试。')
        : error.name === 'NetworkError' ? '无法连接食物秤。请靠近设备并断开它与其他应用的连接。'
        : error.name === 'SecurityError' || error.name === 'NotAllowedError' ? '浏览器未授予蓝牙权限。请检查设备权限。'
        : error.message || '连接失败，请核对设备协议和浏览器权限。';
      release(notice);
    }
  }

  async function readOnce() {
    const session = active;
    if (!session?.ready || !session.channel.properties.read || session.reading) return;
    session.reading = true;
    render();
    try {
      const data = await session.channel.readValue();
      receive(session, data);
    } catch {
      if (active === session) {
        clearReading();
        message = '读取失败，请先确认秤的显示，再重试。';
      }
    } finally {
      if (active === session) {
        session.reading = false;
        render();
      }
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-scale-input]');
    if (!button || dialog.open) return;
    const field = button.dataset.scaleInput
      ? document.getElementById(button.dataset.scaleInput)
      : button.closest('.photo-review-card')?.querySelector('[data-scale-weight]');
    if (!field || field.matches(':disabled')) return;
    target = field;
    opener = button;
    keyboard.value = '';
    render();
    dialog.showModal();
  });

  connect.addEventListener('click', chooseDevice);
  read.addEventListener('click', readOnce);
  disconnect.addEventListener('click', () => release('已断开连接。'));
  mode.addEventListener('change', () => {
    keyboard.value = '';
    release();
  });
  format.addEventListener('change', () => release());
  for (const id of ['service', 'characteristic', 'offset', 'factor', 'endian']) {
    get(id).addEventListener('change', () => release());
  }

  keyboard.addEventListener('input', () => {
    message = '';
    if (keyboard.value.trim()) {
      try {
        const grams = cleanGrams(parseText(keyboard.value));
        message = grams > 0 ? '已收到 ' + number.format(grams) + ' 克。请与秤屏核对。' : '请先去皮，再放上食物。';
      } catch (error) {
        message = error.message;
      }
    }
    render();
  });
  keyboard.addEventListener('keydown', event => {
    if (event.key === 'Enter') event.preventDefault();
  });

  apply.addEventListener('click', () => {
    const grams = applyValue();
    if (grams === null) {
      message = '当前读数无法填入这个份量框，请核对重量。';
      render();
      return;
    }
    target.value = String(grams);
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    dialog.close();
  });
  get('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (active && !active.ready) release();
    target = null;
    opener?.focus({ preventScroll: true });
    opener = null;
  });
  render();
})();
