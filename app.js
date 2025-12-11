(() => {
    const supportsSerial = 'serial' in navigator;

    const ui = {
        requestPort: document.getElementById('requestPort'),
        refreshPorts: document.getElementById('refreshPorts'),
        portSelect: document.getElementById('portSelect'),
        baudRate: document.getElementById('baudRate'),
        customBaud: document.getElementById('customBaud'),
        dataBits: document.getElementById('dataBits'),
        stopBits: document.getElementById('stopBits'),
        parity: document.getElementById('parity'),
        connect: document.getElementById('connect'),
        disconnect: document.getElementById('disconnect'),
        virtualDevice: document.getElementById('virtualDevice'),
        baudQuickList: document.getElementById('baudQuickList'),
        statusDot: document.getElementById('statusDot'),
        statusText: document.getElementById('statusText'),
        bytesReceived: document.getElementById('bytesReceived'),
        bytesSent: document.getElementById('bytesSent'),
        speed: document.getElementById('speed'),
        sendTextarea: document.getElementById('sendTextarea'),
        sendData: document.getElementById('sendData'),
        clearSend: document.getElementById('clearSend'),
        hexMode: document.getElementById('hexMode'),
        lineEnding: document.getElementById('lineEnding'),
        sendInterval: document.getElementById('sendInterval'),
        autoSendToggle: document.getElementById('autoSendToggle'),
        historyBtn: document.getElementById('historyBtn'),
        historyPanel: document.getElementById('historyPanel'),
        historyList: document.getElementById('historyList'),
        macroBtn: document.getElementById('macroBtn'),
        textView: document.getElementById('textView'),
        hexView: document.getElementById('hexView'),
        textTab: document.getElementById('textTab'),
        hexTab: document.getElementById('hexTab'),
        encodingSelect: document.getElementById('encodingSelect'),
        timestampToggle: document.getElementById('timestampToggle'),
        highlightToggle: document.getElementById('highlightToggle'),
        autoScrollToggle: document.getElementById('autoScrollToggle'),
        filterInput: document.getElementById('filterInput'),
        filterClear: document.getElementById('filterClear'),
        pauseResume: document.getElementById('pauseResume'),
        receiveClear: document.getElementById('receiveClear'),
        exportData: document.getElementById('exportData'),
        waveformCanvas: document.getElementById('waveformCanvas'),
        waveformMode: document.getElementById('waveformMode'),
        waveformClear: document.getElementById('waveformClear')
    };

    const state = {
        availablePorts: new Map(),
        portIdCounter: 0,
        port: null,
        reader: null,
        writer: null,
        connected: false,
        paused: false,
        encoding: 'utf-8',
        decoder: new TextDecoder('utf-8'),
        autoSendTimer: null,
        sendHistory: [],
        receivedEntries: [],
        maxEntries: 1000,
        bytesReceived: 0,
        bytesSent: 0,
        bytesSinceLastSpeedCalc: 0,
        speedTimer: null,
        lastReadAt: performance.now(),
        virtualTimer: null,
        waveformPoints: [],
        maxWaveformPoints: 300,
        waveformCtx: ui.waveformCanvas.getContext('2d')
    };

    const textEncoder = new TextEncoder();

    if (!supportsSerial) {
        disableSerialUI();
        ui.statusText.textContent = '浏览器不支持 Web Serial API';
        ui.statusDot.classList.remove('connected');
        return;
    }

    function bindBaudQuickList() {
        if (!ui.baudQuickList) return;
        const buttons = Array.from(ui.baudQuickList.querySelectorAll('.baud-chip'));
        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                const value = btn.dataset.baud;
                ui.customBaud.value = '';
                ui.baudRate.value = value;
                updateBaudChipState(value);
            });
        });
        updateBaudChipState(ui.baudRate.value);
    }

    function handleBaudSelectChange() {
        ui.customBaud.value = '';
        updateBaudChipState(ui.baudRate.value);
    }

    function handleCustomBaudInput() {
        if (ui.customBaud.value) {
            updateBaudChipState(null);
        } else {
            updateBaudChipState(ui.baudRate.value);
        }
    }

    function updateBaudChipState(activeValue) {
        if (!ui.baudQuickList) return;
        ui.baudQuickList.querySelectorAll('.baud-chip').forEach(btn => {
            const isActive = activeValue && btn.dataset.baud === String(activeValue);
            btn.classList.toggle('active', !!isActive);
        });
    }

    init();

    function init() {
        bindEvents();
        populatePorts();
        startSpeedTimer();
        setupVisibilityHandler();
        drawWaveformGrid();
    }

    function disableSerialUI() {
        [
            ui.requestPort,
            ui.refreshPorts,
            ui.connect,
            ui.sendData
        ].forEach(btn => btn && (btn.disabled = true));
    }

    function bindEvents() {
        ui.requestPort.addEventListener('click', handleRequestPort);
        ui.refreshPorts.addEventListener('click', populatePorts);
        ui.connect.addEventListener('click', connectPort);
        ui.disconnect.addEventListener('click', disconnectPort);
        ui.virtualDevice.addEventListener('click', toggleVirtualDevice);
        ui.baudRate.addEventListener('change', handleBaudSelectChange);
        ui.customBaud.addEventListener('input', handleCustomBaudInput);
        bindBaudQuickList();
        ui.sendData.addEventListener('click', handleSend);
        ui.clearSend.addEventListener('click', () => ui.sendTextarea.value = '');
        ui.sendTextarea.addEventListener('input', toggleSendAvailability);
        ui.autoSendToggle.addEventListener('change', handleAutoSendToggle);
        ui.historyBtn.addEventListener('click', () => ui.historyPanel.classList.toggle('visible'));
        ui.historyList.addEventListener('click', handleHistoryClick);
        ui.macroBtn.addEventListener('click', handleMacroInsert);
        ui.textTab.addEventListener('click', () => switchView('text'));
        ui.hexTab.addEventListener('click', () => switchView('hex'));
        ui.encodingSelect.addEventListener('change', handleEncodingChange);
        ui.filterInput.addEventListener('input', renderReceiveView);
        ui.filterClear.addEventListener('click', clearFilter);
        ui.timestampToggle.addEventListener('change', renderReceiveView);
        ui.highlightToggle.addEventListener('change', renderReceiveView);
        ui.autoScrollToggle.addEventListener('change', () => {
            if (ui.autoScrollToggle.checked) {
                scrollReceiveView();
            }
        });
        ui.pauseResume.addEventListener('click', togglePause);
        ui.receiveClear.addEventListener('click', clearReceiveBuffers);
        ui.exportData.addEventListener('click', exportReceiveData);
        navigator.serial.addEventListener('connect', populatePorts);
        navigator.serial.addEventListener('disconnect', handlePortDisconnect);
        ui.waveformClear.addEventListener('click', () => {
            state.waveformPoints = [];
            drawWaveformGrid();
        });
    }

    async function handleRequestPort() {
        try {
            const port = await navigator.serial.requestPort();
            registerPort(port);
        } catch (error) {
            console.warn('Port request cancelled', error);
        }
    }

    async function populatePorts() {
        const ports = await navigator.serial.getPorts();
        state.availablePorts.clear();
        resetPortSelect();
        ports.forEach(port => registerPort(port));
    }

    function resetPortSelect() {
        ui.portSelect.innerHTML = '';
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '点击下方按钮扫描端口';
        placeholder.disabled = true;
        placeholder.selected = true;
        ui.portSelect.appendChild(placeholder);
    }

    function registerPort(port) {
        const info = port.getInfo ? port.getInfo() : {};
        const label = formatPortLabel(info);
        const portId = `port-${++state.portIdCounter}`;
        state.availablePorts.set(portId, port);
        const option = document.createElement('option');
        option.value = portId;
        option.textContent = label;
        ui.portSelect.appendChild(option);
        ui.portSelect.value = portId;
    }

    function formatPortLabel(info = {}) {
        if (info.usbVendorId && info.usbProductId) {
            return `USB ${info.usbVendorId.toString(16)}:${info.usbProductId.toString(16)}`;
        }
        if (info.bluetoothServiceClassId) {
            return `蓝牙串口 (${info.bluetoothServiceClassId})`;
        }
        return `串口设备 #${state.portIdCounter + 1}`;
    }

    async function connectPort() {
        if (state.connected) return;
        const selectedId = ui.portSelect.value;
        const selectedPort = state.availablePorts.get(selectedId);
        if (!selectedPort) {
            alert('请先扫描并选择串口设备');
            return;
        }
        const baudRate = Number(ui.customBaud.value) || Number(ui.baudRate.value);
        const options = {
            baudRate,
            dataBits: Number(ui.dataBits.value),
            stopBits: Number(ui.stopBits.value),
            parity: ui.parity.value
        };

        try {
            await selectedPort.open(options);
            state.port = selectedPort;
            state.writer = selectedPort.writable.getWriter();
            state.connected = true;
            ui.connect.disabled = true;
            ui.disconnect.disabled = false;
            ui.sendData.disabled = !ui.sendTextarea.value.trim();
            updateStatusUI(true);
            startReadLoop();
        } catch (error) {
            console.error(error);
            alert(`连接失败：${error.message}`);
        }
    }

    async function disconnectPort() {
        if (!state.port) return;
        stopAutoSend();
        try {
            if (state.reader) {
                await state.reader.cancel();
                state.reader.releaseLock();
            }
            if (state.writer) {
                await state.writer.close();
            }
            await state.port.close();
        } catch (error) {
            console.error('断开连接失败', error);
        } finally {
            state.port = null;
            state.reader = null;
            state.writer = null;
            state.connected = false;
            ui.connect.disabled = false;
            ui.disconnect.disabled = true;
            ui.sendData.disabled = true;
            updateStatusUI(false);
        }
    }

    function updateStatusUI(connected) {
        ui.statusDot.classList.toggle('connected', connected);
        ui.statusText.textContent = connected ? '已连接' : '未连接';
    }

    async function startReadLoop() {
        if (!state.port) return;
        state.reader = state.port.readable.getReader();
        while (state.connected) {
            try {
                const { value, done } = await state.reader.read();
                if (done || !value) break;
                handleIncomingChunk(value);
            } catch (error) {
                console.error('读取串口数据时出错', error);
                break;
            }
        }
        await disconnectPort();
    }

    function handleIncomingChunk(value) {
        state.bytesReceived += value.length;
        state.bytesSinceLastSpeedCalc += value.length;
        const timestamp = Date.now();
        const rawCopy = value.slice();
        const hexString = Array.from(rawCopy).map(b => b.toString(16).padStart(2, '0')).join(' ').toUpperCase();
        state.receivedEntries.push({ raw: rawCopy, timestamp, hex: hexString });
        if (state.receivedEntries.length > state.maxEntries) {
            state.receivedEntries.shift();
        }
        updateStatsUI();
        if (!state.paused) {
            renderReceiveView();
        }
        updateWaveform(rawCopy);
    }

    function updateStatsUI() {
        ui.bytesReceived.textContent = `${state.bytesReceived} 字节`;
        ui.bytesSent.textContent = `${state.bytesSent} 字节`;
    }

    function startSpeedTimer() {
        state.speedTimer = setInterval(() => {
            const elapsed = (performance.now() - state.lastReadAt) / 1000;
            const speed = elapsed > 0 ? (state.bytesSinceLastSpeedCalc / elapsed) : 0;
            ui.speed.textContent = `${speed.toFixed(1)} B/s`;
            state.bytesSinceLastSpeedCalc = 0;
            state.lastReadAt = performance.now();
        }, 1000);
    }

    function toggleVirtualDevice() {
        if (state.virtualTimer) {
            clearInterval(state.virtualTimer);
            state.virtualTimer = null;
            ui.virtualDevice.textContent = '虚拟设备';
            return;
        }
        ui.virtualDevice.textContent = '停止虚拟设备';
        state.virtualTimer = setInterval(() => {
            const mode = ui.waveformMode.value;
            const now = Date.now() / 1000;
            let value;
            switch (mode) {
                case 'square':
                    value = Math.sin(now * Math.PI * 2) > 0 ? 1 : -1;
                    break;
                case 'saw':
                    value = ((now % 1) * 2) - 1;
                    break;
                default:
                    value = Math.sin(now * 2);
            }
            const scaled = Math.round((value + 1) * 500);
            const payload = `VIRTUAL:${scaled}\n`;
            handleIncomingChunk(textEncoder.encode(payload));
        }, 500);
    }

    function handleAutoSendToggle() {
        if (ui.autoSendToggle.checked) {
            startAutoSend();
        } else {
            stopAutoSend();
        }
    }

    function startAutoSend() {
        stopAutoSend();
        if (!state.connected) {
            ui.autoSendToggle.checked = false;
            alert('请先连接串口设备');
            return;
        }
        state.autoSendTimer = setInterval(handleSend, Math.max(50, Number(ui.sendInterval.value) || 1000));
    }

    function stopAutoSend() {
        if (state.autoSendTimer) {
            clearInterval(state.autoSendTimer);
            state.autoSendTimer = null;
        }
    }

    async function handleSend() {
        if (!state.connected || !state.writer) return;
        const text = ui.sendTextarea.value;
        if (!text.trim()) return;
        try {
            const payload = preparePayload(text);
            await state.writer.write(payload);
            state.bytesSent += payload.length;
            updateStatsUI();
            appendHistoryEntry(text);
        } catch (error) {
            console.error('发送数据失败', error);
            alert(`发送失败：${error.message}`);
        }
    }

    function preparePayload(text) {
        let content = text;
        const ending = ui.lineEnding.value;
        if (ending === 'rn') content += '\r\n';
        if (ending === 'n') content += '\n';
        if (ending === 'r') content += '\r';

        if (ui.hexMode.checked) {
            const hex = content.replace(/\s+/g, '');
            if (hex.length % 2 !== 0) {
                throw new Error('HEX 模式下请输入偶数个字符');
            }
            const buffer = new Uint8Array(hex.length / 2);
            for (let i = 0; i < hex.length; i += 2) {
                buffer[i / 2] = parseInt(hex.slice(i, i + 2), 16);
            }
            return buffer;
        }
        return textEncoder.encode(content);
    }

    function appendHistoryEntry(text) {
        state.sendHistory.unshift({ text, at: new Date() });
        if (state.sendHistory.length > 10) state.sendHistory.pop();
        renderHistory();
    }

    function renderHistory() {
        ui.historyList.innerHTML = '';
        state.sendHistory.forEach(item => {
            const li = document.createElement('li');
            li.textContent = `[${item.at.toLocaleTimeString()}] ${item.text}`;
            li.dataset.payload = item.text;
            ui.historyList.appendChild(li);
        });
    }

    function handleHistoryClick(event) {
        if (event.target.tagName !== 'LI') return;
        ui.sendTextarea.value = event.target.dataset.payload || '';
        toggleSendAvailability();
    }

    function toggleSendAvailability() {
        ui.sendData.disabled = !state.connected || !ui.sendTextarea.value.trim();
    }

    function handleMacroInsert() {
        const macro = prompt('输入或选择宏指令，例如 AT+VERSION?');
        if (macro) {
            ui.sendTextarea.value = macro;
            toggleSendAvailability();
        }
    }

    function switchView(target) {
        if (target === 'text') {
            ui.textTab.classList.add('active');
            ui.hexTab.classList.remove('active');
            ui.textView.classList.remove('hidden');
            ui.hexView.classList.add('hidden');
        } else {
            ui.hexTab.classList.add('active');
            ui.textTab.classList.remove('active');
            ui.hexView.classList.remove('hidden');
            ui.textView.classList.add('hidden');
        }
        renderReceiveView();
    }

    function handleEncodingChange() {
        state.encoding = ui.encodingSelect.value;
        try {
            state.decoder = new TextDecoder(state.encoding);
        } catch (error) {
            state.decoder = new TextDecoder('utf-8');
        }
        renderReceiveView();
    }

    function renderReceiveView() {
        if (!state.receivedEntries.length) {
            setReceiveViewEmpty(true);
            return;
        }
        const filter = ui.filterInput.value.trim();
        const filterLower = filter.toLowerCase();
        const shouldHighlight = ui.highlightToggle.checked && filter;
        let textHTML = '';
        let hexHTML = '';
        const timestampEnabled = ui.timestampToggle.checked;
        const escape = (str) => str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        const highlight = (str) => {
            if (!filter) return str;
            const pattern = new RegExp(`(${escapeRegExp(filter)})`, 'gi');
            return str.replace(pattern, '<mark>$1</mark>');
        };

        state.receivedEntries.forEach(entry => {
            const decoded = safeDecode(entry.raw);
            const baseText = decoded || '';
            const matches = !filter || baseText.toLowerCase().includes(filterLower) || entry.hex.includes(filterLower);
            if (!matches) return;
            let displayText = escape(baseText);
            if (shouldHighlight) {
                displayText = highlight(displayText);
            }
            if (timestampEnabled) {
                displayText = `<span style="color:#7b88a8;">[${formatTime(entry.timestamp)}]</span> ${displayText}`;
            }
            textHTML += `${displayText}\n`;

            let hexLine = entry.hex;
            if (shouldHighlight) {
                hexLine = highlight(hexLine);
            }
            if (timestampEnabled) {
                hexLine = `[${formatTime(entry.timestamp)}] ${hexLine}`;
            }
            hexHTML += `${hexLine}\n`;
        });

        ui.textView.innerHTML = textHTML || '<span style="opacity:.6;">暂无匹配数据</span>';
        ui.hexView.innerHTML = hexHTML || '<span style="opacity:.6;">暂无匹配数据</span>';
        ui.textView.classList.toggle('empty', !textHTML);
        ui.hexView.classList.toggle('empty', !hexHTML);
        scrollReceiveView();
    }

    function setReceiveViewEmpty(isEmpty) {
        ui.textView.classList.toggle('empty', isEmpty);
        ui.hexView.classList.toggle('empty', isEmpty);
        if (isEmpty) {
            ui.textView.innerHTML = '等待数据接收...';
            ui.hexView.innerHTML = '等待数据接收...';
        }
    }

    function scrollReceiveView() {
        if (!ui.autoScrollToggle.checked) return;
        const activeView = ui.textTab.classList.contains('active') ? ui.textView : ui.hexView;
        activeView.scrollTop = activeView.scrollHeight;
    }

    function clearFilter() {
        ui.filterInput.value = '';
        renderReceiveView();
    }

    function togglePause() {
        state.paused = !state.paused;
        ui.pauseResume.textContent = state.paused ? '继续' : '暂停';
        if (!state.paused) {
            renderReceiveView();
        }
    }

    function clearReceiveBuffers() {
        state.receivedEntries = [];
        state.bytesReceived = 0;
        updateStatsUI();
        setReceiveViewEmpty(true);
    }

    function exportReceiveData() {
        if (!state.receivedEntries.length) {
            alert('暂无可导出的数据');
            return;
        }
        const lines = state.receivedEntries.map(entry => {
            const text = safeDecode(entry.raw);
            return `[${formatTime(entry.timestamp)}] ${text}`;
        }).join('\n');
        const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `serial-log-${Date.now()}.txt`;
        anchor.click();
        URL.revokeObjectURL(url);
    }

    function handlePortDisconnect(event) {
        const disconnectedPort = event.target;
        [...state.availablePorts.entries()].forEach(([id, port]) => {
            if (port === disconnectedPort) {
                state.availablePorts.delete(id);
            }
        });
        populatePorts();
        if (state.port === disconnectedPort) {
            disconnectPort();
        }
    }

    function setupVisibilityHandler() {
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                stopAutoSend();
            }
        });
    }

    function safeDecode(raw) {
        try {
            return state.decoder.decode(raw);
        } catch (error) {
            return new TextDecoder('utf-8').decode(raw);
        }
    }

    function formatTime(timestamp) {
        return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false });
    }

    function escapeRegExp(str) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function updateWaveform(bytes) {
        const text = safeDecode(bytes);
        const matches = text.match(/-?\d+(\.\d+)?/g);
        if (matches) {
            matches.forEach(num => {
                const value = Number(num);
                if (Number.isFinite(value)) {
                    state.waveformPoints.push(value);
                }
            });
        } else {
            Array.from(bytes).forEach(b => state.waveformPoints.push(b));
        }
        if (state.waveformPoints.length > state.maxWaveformPoints) {
            state.waveformPoints.splice(0, state.waveformPoints.length - state.maxWaveformPoints);
        }
        drawWaveform();
    }

    function drawWaveformGrid() {
        const { width, height } = ui.waveformCanvas;
        const ctx = state.waveformCtx;
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#0f1116';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#1f2a37';
        ctx.lineWidth = 1;
        const stepX = width / 20;
        const stepY = height / 10;
        ctx.globalAlpha = 0.35;
        for (let x = 0; x <= width; x += stepX) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }
        for (let y = 0; y <= height; y += stepY) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
    }

    function drawWaveform() {
        drawWaveformGrid();
        const ctx = state.waveformCtx;
        const { width, height } = ui.waveformCanvas;
        if (!state.waveformPoints.length) return;
        const maxVal = Math.max(...state.waveformPoints);
        const minVal = Math.min(...state.waveformPoints);
        const range = maxVal - minVal || 1;
        ctx.strokeStyle = '#2f74ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        state.waveformPoints.forEach((value, index) => {
            const x = (index / (state.waveformPoints.length - 1)) * width;
            const normalized = (value - minVal) / range;
            const y = height - normalized * height;
            if (index === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        });
        ctx.stroke();
    }
})();
