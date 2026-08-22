/* ============================================
   QR Stream — Main Application Logic
   ============================================ */

// ============================
// GLOBAL STATE
// ============================
const AppState = {
  currentScreen: 'home',
  sender: {
    file: null,
    fileName: '',
    fileType: '',
    fileSize: 0,
    base64Data: '',
    chunks: [],
    chunkSize: 1024,
    sessionId: '',
    fps: 5,
    qrSize: 'medium',
    streaming: false,
    paused: false,
    currentChunk: 0,
    intervalId: null,
    startTime: 0,
    totalFrames: 0
  },
  receiver: {
    videoEl: null,
    stream: null,
    sessionId: '',
    totalChunks: 0,
    receivedChunks: new Map(),
    duplicateCount: 0,
    corruptedCount: 0,
    scanning: false,
    animFrameId: null,
    startTime: 0,
    lastChunkTime: 0,
    chunksPerSecond: 0,
    fileName: '',
    fileType: '',
    fileData: null,
    detector: null,
    useFallback: false
  }
};

// ============================
// INITIALIZATION
// ============================
document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  checkCapabilities();
  setupDragDrop();
  setupFileInput();
  registerServiceWorker();
});

// ============================
// SERVICE WORKER
// ============================
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js')
      .then(reg => console.log('SW registered:', reg.scope))
      .catch(err => console.warn('SW registration failed:', err));
  }
}

// ============================
// PARTICLE BACKGROUND
// ============================
function initParticles() {
  const canvas = document.getElementById('particles');
  const ctx = canvas.getContext('2d');
  let particles = [];
  const PARTICLE_COUNT = 40;

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function createParticle() {
    return {
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
      r: Math.random() * 2 + 0.5,
      alpha: Math.random() * 0.3 + 0.1
    };
  }

  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
      if (p.y < 0 || p.y > canvas.height) p.vy *= -1;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0, 212, 255, ${p.alpha})`;
      ctx.fill();
    });

    // Draw connections
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 150) {
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(0, 212, 255, ${0.05 * (1 - dist / 150)})`;
          ctx.stroke();
        }
      }
    }
    requestAnimationFrame(animate);
  }

  resize();
  window.addEventListener('resize', resize);
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push(createParticle());
  }
  animate();
}

// ============================
// CAPABILITY CHECKS
// ============================
function checkCapabilities() {
  // Offline status
  const offlineDot = document.querySelector('#status-offline .status-dot');
  if (navigator.onLine) {
    offlineDot.className = 'status-dot green';
  } else {
    offlineDot.className = 'status-dot green';
    offlineDot.title = 'App caches for offline use';
  }

  // Camera
  const cameraDot = document.querySelector('#status-camera .status-dot');
  const cameraText = document.querySelector('#status-camera span:last-child');
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.enumerateDevices().then(devices => {
      const cameras = devices.filter(d => d.kind === 'videoinput');
      if (cameras.length > 0) {
        cameraDot.className = 'status-dot green';
        cameraText.textContent = `Camera: ${cameras.length} found`;
      } else {
        cameraDot.className = 'status-dot red';
        cameraText.textContent = 'Camera: None';
      }
    }).catch(() => {
      cameraDot.className = 'status-dot yellow';
      cameraText.textContent = 'Camera: Unknown';
    });
  } else {
    cameraDot.className = 'status-dot red';
    cameraText.textContent = 'Camera: N/A';
  }

  // Storage
  const storageDot = document.querySelector('#status-storage .status-dot');
  const storageText = document.querySelector('#status-storage span:last-child');
  if ('storage' in navigator && 'estimate' in navigator.storage) {
    navigator.storage.estimate().then(est => {
      const usedMB = (est.usage / 1048576).toFixed(1);
      storageDot.className = 'status-dot green';
      storageText.textContent = `Storage: ${usedMB} MB used`;
    });
  } else {
    storageDot.className = 'status-dot yellow';
    storageText.textContent = 'Storage: Unknown';
  }
}

// ============================
// NAVIGATION
// ============================
function switchScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const screen = document.getElementById(`${name}-screen`);
  if (screen) {
    screen.classList.add('active');
    AppState.currentScreen = name;
  }
}

// ============================
// DRAG & DROP
// ============================
function setupDragDrop() {
  const zone = document.getElementById('upload-zone');
  if (!zone) return;

  ['dragenter', 'dragover'].forEach(evt => {
    zone.addEventListener(evt, e => {
      e.preventDefault();
      zone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(evt => {
    zone.addEventListener(evt, e => {
      e.preventDefault();
      zone.classList.remove('dragover');
    });
  });

  zone.addEventListener('drop', e => {
    const files = e.dataTransfer.files;
    if (files.length > 0) handleFile(files[0]);
  });

  zone.addEventListener('click', () => {
    document.getElementById('file-input').click();
  });
}

function setupFileInput() {
  const input = document.getElementById('file-input');
  if (input) {
    input.addEventListener('change', e => {
      if (e.target.files.length > 0) handleFile(e.target.files[0]);
    });
  }
}

// ============================
// FILE HANDLING
// ============================
function handleFile(file) {
  const sender = AppState.sender;
  sender.file = file;
  sender.fileName = file.name;
  sender.fileType = file.type || 'application/octet-stream';
  sender.fileSize = file.size;

  // Show preview
  document.getElementById('upload-zone').classList.add('hidden');
  document.getElementById('file-preview').classList.remove('hidden');
  document.getElementById('preview-name').textContent = file.name;
  document.getElementById('preview-type').textContent = file.type || 'Unknown type';
  document.getElementById('preview-size').textContent = formatSize(file.size);
  document.getElementById('preview-icon').textContent = getFileEmoji(file.type);
}

function clearFile() {
  AppState.sender.file = null;
  document.getElementById('upload-zone').classList.remove('hidden');
  document.getElementById('file-preview').classList.add('hidden');
  document.getElementById('file-input').value = '';
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(2) + ' MB';
}

function getFileEmoji(type) {
  if (!type) return '📄';
  if (type.startsWith('image/')) return '🖼️';
  if (type.startsWith('video/')) return '🎬';
  if (type.startsWith('audio/')) return '🎵';
  if (type === 'application/pdf') return '📕';
  if (type.includes('zip') || type.includes('archive')) return '📦';
  if (type.includes('json') || type.includes('javascript') || type.includes('html') || type.includes('css')) return '💻';
  return '📄';
}

// ============================
// SESSION ID GENERATOR
// ============================
function generateSessionId() {
  const chars = 'ABCDEF0123456789';
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

// ============================
// SHA-256 CHECKSUM
// ============================
async function computeChecksum(data) {
  const encoder = new TextEncoder();
  const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(data));
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// ============================
// PREPARE TRANSFER
// ============================
async function prepareTransfer() {
  const sender = AppState.sender;

  // Show settings step
  showSenderStep('sender-settings');

  // Read file as base64
  const fileBuffer = await sender.file.arrayBuffer();
  const bytes = new Uint8Array(fileBuffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  sender.base64Data = btoa(binary);

  // Generate session
  sender.sessionId = generateSessionId();
  document.getElementById('sender-session').textContent = sender.sessionId;

  // Create chunks
  rebuildChunks();

  // Listen for setting changes
  document.getElementById('chunk-size-select').addEventListener('change', rebuildChunks);
  document.getElementById('fps-select').addEventListener('change', () => {
    document.getElementById('stream-fps').textContent = document.getElementById('fps-select').value + ' FPS';
  });
}

async function rebuildChunks() {
  const sender = AppState.sender;
  sender.chunkSize = parseInt(document.getElementById('chunk-size-select').value);

  const rawData = sender.base64Data;
  sender.chunks = [];
  const total = Math.ceil(rawData.length / sender.chunkSize);

  for (let i = 0; i < total; i++) {
    const slice = rawData.slice(i * sender.chunkSize, (i + 1) * sender.chunkSize);
    const checksum = await computeChecksum(slice);
    sender.chunks.push({
      version: '1',
      session: sender.sessionId,
      index: i,
      total: total,
      checksum: checksum,
      data: slice
    });
  }

  // Update summary
  const summary = document.getElementById('transfer-summary');
  const estTime = (total / parseInt(document.getElementById('fps-select').value)).toFixed(1);
  summary.innerHTML = `
    <strong>File:</strong> ${sender.fileName}<br>
    <strong>Size:</strong> ${formatSize(sender.fileSize)} (${sender.base64Data.length} Base64 chars)<br>
    <strong>Chunks:</strong> ${total} × ${sender.chunkSize} bytes<br>
    <strong>Session:</strong> <code>${sender.sessionId}</code><br>
    <strong>Est. Time:</strong> ~${estTime}s at ${document.getElementById('fps-select').value} FPS
  `;
}

// ============================
// QR CODE GENERATION
// ============================
function generateQR(text, canvas, size) {
  // Use qrcode-generator library (loaded in HTML)
  if (typeof qrcode === 'undefined') {
    console.error('QR library not loaded');
    return;
  }

  // Auto-detect best QR version for data length
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const moduleCount = qr.getModuleCount();
  const sizes = {
    small: 200,
    medium: 300,
    large: 450,
    fullscreen: Math.min(window.innerWidth - 40, window.innerHeight - 40)
  };
  const px = sizes[size] || sizes.medium;

  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, px, px);

  const cellSize = px / moduleCount;

  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(
          Math.round(col * cellSize),
          Math.round(row * cellSize),
          Math.ceil(cellSize),
          Math.ceil(cellSize)
        );
      }
    }
  }
}

// ============================
// STREAMING ENGINE
// ============================
function startStreaming() {
  const sender = AppState.sender;
  sender.streaming = true;
  sender.paused = false;
  sender.currentChunk = 0;
  sender.startTime = Date.now();
  sender.totalFrames = sender.chunks.length;

  sender.fps = parseInt(document.getElementById('fps-select').value);
  sender.qrSize = document.getElementById('qr-size-select').value;

  document.getElementById('stream-fps').textContent = sender.fps + ' FPS';
  document.getElementById('stream-session').textContent = sender.sessionId;

  // Handle fullscreen QR
  const qrContainer = document.getElementById('qr-container');
  if (sender.qrSize === 'fullscreen') {
    qrContainer.classList.add('fullscreen-mode');
    document.documentElement.requestFullscreen?.();
  } else {
    qrContainer.classList.remove('fullscreen-mode');
    document.exitFullscreen?.();
  }

  showSenderStep('sender-streaming');
  streamNextChunk();
}

function streamNextChunk() {
  const sender = AppState.sender;
  if (!sender.streaming) return;

  if (sender.paused) {
    sender.intervalId = requestAnimationFrame(() => streamNextChunk());
    return;
  }

  if (sender.currentChunk >= sender.chunks.length) {
    finishStreaming();
    return;
  }

  const chunk = sender.chunks[sender.currentChunk];
  const payload = JSON.stringify(chunk);

  const canvas = document.getElementById('qr-canvas');
  generateQR(payload, canvas, sender.qrSize);

  // Update UI
  sender.currentChunk++;
  updateStreamingUI();

  // Schedule next
  const delay = 1000 / sender.fps;
  sender.intervalId = setTimeout(() => streamNextChunk(), delay);
}

function updateStreamingUI() {
  const sender = AppState.sender;
  const total = sender.chunks.length;
  const current = sender.currentChunk;
  const pct = Math.round((current / total) * 100);

  document.getElementById('stream-chunk').textContent = `${current} / ${total}`;
  document.getElementById('stream-percent').textContent = pct + '%';

  // Progress ring
  const circumference = 2 * Math.PI * 54;
  const offset = circumference - (pct / 100) * circumference;
  document.getElementById('progress-ring-fill').style.strokeDashoffset = offset;

  // ETA
  const elapsed = (Date.now() - sender.startTime) / 1000;
  if (current > 0) {
    const rate = current / elapsed;
    const remaining = (total - current) / rate;
    document.getElementById('stream-eta').textContent = formatTime(remaining);
  }
}

function togglePause() {
  const sender = AppState.sender;
  sender.paused = !sender.paused;
  document.getElementById('btn-pause').textContent = sender.paused ? '▶ Resume' : '⏸ Pause';
}

function stopStreaming() {
  const sender = AppState.sender;
  sender.streaming = false;
  clearTimeout(sender.intervalId);
  document.exitFullscreen?.();
  showSenderStep('sender-upload');
  resetSender();
}

function finishStreaming() {
  const sender = AppState.sender;
  sender.streaming = false;
  clearTimeout(sender.intervalId);

  const elapsed = (Date.now() - sender.startTime) / 1000;
  document.getElementById('final-stats').innerHTML = `
    <strong>Session:</strong> ${sender.sessionId}<br>
    <strong>Total Chunks:</strong> ${sender.chunks.length}<br>
    <strong>Chunk Size:</strong> ${sender.chunkSize} B<br>
    <strong>Transfer Time:</strong> ${formatTime(elapsed)}<br>
    <strong>Avg FPS:</strong> ${(sender.chunks.length / elapsed).toFixed(1)}<br>
    <strong>Data Sent:</strong> ${formatSize(sender.base64Data.length)}
  `;

  document.exitFullscreen?.();
  showSenderStep('sender-complete');
}

function resetSender() {
  const sender = AppState.sender;
  sender.streaming = false;
  sender.paused = false;
  clearTimeout(sender.intervalId);
  document.exitFullscreen?.();
  showSenderStep('sender-upload');
}

function showSenderStep(stepId) {
  document.querySelectorAll('.sender-step').forEach(s => s.classList.remove('active'));
  document.getElementById(stepId)?.classList.add('active');
}

// ============================
// RECEIVER — CAMERA & SCANNING
// ============================
async function startReceiver() {
  const receiver = AppState.receiver;

  // Manual session filter
  const manualId = document.getElementById('manual-session-input').value.trim().toUpperCase();
  if (manualId) receiver.sessionId = manualId;

  try {
    const constraints = {
      video: {
        facingMode: 'environment',
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    };

    receiver.stream = await navigator.mediaDevices.getUserMedia(constraints);
    receiver.videoEl = document.getElementById('camera-video');
    receiver.videoEl.srcObject = receiver.stream;
    await receiver.videoEl.play();

    // Init detector
    if ('BarcodeDetector' in window) {
      try {
        receiver.detector = new BarcodeDetector({ formats: ['qr_code'] });
        receiver.useFallback = false;
      } catch (e) {
        receiver.useFallback = true;
      }
    } else {
      receiver.useFallback = true;
    }

    receiver.scanning = true;
    receiver.startTime = Date.now();
    receiver.receivedChunks.clear();
    receiver.duplicateCount = 0;
    receiver.corruptedCount = 0;

    showReceiverStep('receiver-scanning');
    document.getElementById('scan-status').textContent = 'Scanning for QR codes...';
    scanFrame();
  } catch (err) {
    alert('Camera access denied or unavailable:\n' + err.message);
  }
}

function scanFrame() {
  const receiver = AppState.receiver;
  if (!receiver.scanning) return;

  if (receiver.videoEl && receiver.videoEl.readyState >= 2) {
    detectQR();
  }

  receiver.animFrameId = requestAnimationFrame(scanFrame);
}

async function detectQR() {
  const receiver = AppState.receiver;
  let rawValue = null;

  try {
    if (!receiver.useFallback && receiver.detector) {
      // Native BarcodeDetector
      const barcodes = await receiver.detector.detect(receiver.videoEl);
      if (barcodes.length > 0) {
        rawValue = barcodes[0].rawValue;
      }
    } else {
      // jsQR fallback
      rawValue = scanWithFallback();
    }
  } catch (e) {
    // Detection error, continue scanning
  }

  if (rawValue) {
    processScannedData(rawValue);
  }
}

function scanWithFallback() {
  const receiver = AppState.receiver;
  const video = receiver.videoEl;
  const canvas = document.getElementById('scan-canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  if (typeof jsQR !== 'undefined') {
    const code = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'dontInvert'
    });
    if (code) return code.data;
  }

  return null;
}

function processScannedData(raw) {
  const receiver = AppState.receiver;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return; // Not valid JSON
  }

  // Validate protocol
  if (!parsed.version || !parsed.session || parsed.index === undefined || !parsed.total || !parsed.data) {
    return;
  }

  // Filter by session
  if (receiver.sessionId && parsed.session !== receiver.sessionId) {
    return;
  }

  // Auto-detect session on first valid chunk
  if (!receiver.sessionId) {
    receiver.sessionId = parsed.session;
    document.getElementById('receiver-session-display').textContent = receiver.sessionId;
  }

  // Reject wrong session
  if (parsed.session !== receiver.sessionId) return;

  receiver.totalChunks = parsed.total;

  // Duplicate check
  if (receiver.receivedChunks.has(parsed.index)) {
    receiver.duplicateCount++;
    return;
  }

  // Checksum validation
  computeChecksum(parsed.data).then(checksum => {
    if (checksum !== parsed.checksum) {
      receiver.corruptedCount++;
      return;
    }

    // Store valid chunk
    receiver.receivedChunks.set(parsed.index, parsed.data);

    // Update rate
    const now = Date.now();
    if (receiver.lastChunkTime) {
      const delta = (now - receiver.lastChunkTime) / 1000;
      receiver.chunksPerSecond = 1 / delta;
    }
    receiver.lastChunkTime = now;

    updateReceiverUI();
    checkCompletion();
  });
}

function updateReceiverUI() {
  const receiver = AppState.receiver;
  const received = receiver.receivedChunks.size;
  const total = receiver.totalChunks;
  const missing = total > 0 ? total - received : 0;
  const pct = total > 0 ? Math.round((received / total) * 100) : 0;

  document.getElementById('recv-session').textContent = receiver.sessionId || '—';
  document.getElementById('recv-chunks').textContent = `${received} / ${total || '?'}`;
  document.getElementById('recv-missing').textContent = missing;
  document.getElementById('recv-progress').textContent = pct + '%';
  document.getElementById('recv-rate').textContent = receiver.chunksPerSecond.toFixed(1) + ' ch/s';
  document.getElementById('recv-dupes').textContent = receiver.duplicateCount;
  document.getElementById('recv-corrupted').textContent = receiver.corruptedCount;

  // Quality
  const totalAttempted = received + receiver.duplicateCount + receiver.corruptedCount;
  const quality = totalAttempted > 0 ? Math.round((received / totalAttempted) * 100) : 100;
  const qualityEl = document.getElementById('recv-quality');
  qualityEl.textContent = quality + '%';
  qualityEl.style.color = quality > 90 ? 'var(--success)' : quality > 70 ? 'var(--warning)' : 'var(--danger)';

  // Chunk visual
  updateChunkVisual();
}

function updateChunkVisual() {
  const receiver = AppState.receiver;
  const visual = document.getElementById('chunk-visual');
  const total = receiver.totalChunks;

  if (total === 0) return;

  // Create dots if needed
  if (visual.childElementCount !== total) {
    visual.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const dot = document.createElement('div');
      dot.className = 'chunk-dot';
      dot.title = `Chunk ${i}`;
      visual.appendChild(dot);
    }
  }

  // Update dot states
  for (let i = 0; i < total; i++) {
    const dot = visual.children[i];
    if (receiver.receivedChunks.has(i)) {
      dot.classList.add('received');
      if (i === receiver.receivedChunks.size - 1) {
        dot.classList.add('latest');
        setTimeout(() => dot.classList.remove('latest'), 300);
      }
    } else {
      dot.classList.remove('received', 'latest');
    }
  }
}

function checkCompletion() {
  const receiver = AppState.receiver;
  if (receiver.totalChunks > 0 && receiver.receivedChunks.size === receiver.totalChunks) {
    reconstructFile();
  }
}

// ============================
// FILE RECONSTRUCTION
// ============================
async function reconstructFile() {
  const receiver = AppState.receiver;
  receiver.scanning = false;
  cancelAnimationFrame(receiver.animFrameId);

  // Stop camera
  if (receiver.stream) {
    receiver.stream.getTracks().forEach(t => t.stop());
  }

  // Sort chunks by index
  const sorted = [];
  for (let i = 0; i < receiver.totalChunks; i++) {
    sorted.push(receiver.receivedChunks.get(i));
  }

  // Merge base64
  const base64 = sorted.join('');

  // Decode base64 to blob
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  // Detect file type from first chunk metadata
  // We store the filename in the first chunk or detect from data
  receiver.fileData = new Blob([bytes]);

  // Show completion
  showReceiverStep('receiver-complete');

  // Display file info
  document.getElementById('received-file-info').innerHTML = `
    <h3 style="margin-bottom: 8px;">📦 Received File</h3>
    <p><strong>Size:</strong> ${formatSize(receiver.fileData.size)}</p>
    <p><strong>Chunks:</strong> ${receiver.totalChunks} received</p>
    <p><strong>Session:</strong> ${receiver.sessionId}</p>
  `;

  // Transfer stats
  const elapsed = (Date.now() - receiver.startTime) / 1000;
  document.getElementById('transfer-stats').innerHTML = `
    <h3 style="margin-bottom: 8px;">📊 Transfer Statistics</h3>
    <p><strong>Duration:</strong> ${formatTime(elapsed)}</p>
    <p><strong>Avg Rate:</strong> ${(receiver.totalChunks / elapsed).toFixed(1)} chunks/sec</p>
    <p><strong>Duplicates:</strong> ${receiver.duplicateCount}</p>
    <p><strong>Corrupted:</strong> ${receiver.corruptedCount}</p>
    <p><strong>Data:</strong> ${formatSize(receiver.fileData.size)}</p>
  `;
}

function downloadFile() {
  const receiver = AppState.receiver;
  if (!receiver.fileData) return;

  const url = URL.createObjectURL(receiver.fileData);
  const a = document.createElement('a');
  a.href = url;
  a.download = receiver.fileName || 'received-file';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function previewFile() {
  const receiver = AppState.receiver;
  if (!receiver.fileData) return;

  const url = URL.createObjectURL(receiver.fileData);
  window.open(url, '_blank');
}

function stopReceiver() {
  const receiver = AppState.receiver;
  receiver.scanning = false;
  cancelAnimationFrame(receiver.animFrameId);
  if (receiver.stream) {
    receiver.stream.getTracks().forEach(t => t.stop());
  }
}

function resetReceiver() {
  const receiver = AppState.receiver;
  receiver.sessionId = '';
  receiver.totalChunks = 0;
  receiver.receivedChunks.clear();
  receiver.duplicateCount = 0;
  receiver.corruptedCount = 0;
  receiver.fileData = null;
  receiver.chunksPerSecond = 0;
  document.getElementById('manual-session-input').value = '';
  document.getElementById('receiver-session-display').textContent = '—';
  showReceiverStep('receiver-setup');
}

function showReceiverStep(stepId) {
  document.querySelectorAll('.receiver-step').forEach(s => s.classList.remove('active'));
  document.getElementById(stepId)?.classList.add('active');
}

// ============================
// UTILITIES
// ============================
function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '—';
  if (seconds < 60) return Math.round(seconds) + 's';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}
