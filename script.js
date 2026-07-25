// ── DARK MODE TOGGLE ──
const skyBtn = document.getElementById('sky-toggle');
const body   = document.body;

if (localStorage.getItem('dark') === 'true') body.classList.add('dark');

skyBtn.addEventListener('click', () => {
  const isDark = body.classList.contains('dark');
  if (!isDark) {
    skyBtn.classList.add('blowing');
    setTimeout(() => {
      skyBtn.classList.remove('blowing');
      body.classList.add('dark');
      localStorage.setItem('dark', 'true');
    }, 420);
  } else {
    body.classList.remove('dark');
    localStorage.setItem('dark', 'false');
  }
});

// ── P2P FILE DROP LOGIC ──
const randomId = 'neo-' + Math.random().toString(36).substr(2, 4);
const peer = new Peer(randomId);

let conn; 
let incomingFiles = {}; 
let outgoingFiles = {}; 

const myIdEl = document.getElementById('my-id');
const copyIdBtn = document.getElementById('copy-id-btn');
const targetIdInput = document.getElementById('target-id-input');
const connectBtn = document.getElementById('connect-btn');
const statusEl = document.getElementById('connection-status');
const transferSection = document.getElementById('transfer-section');
const dropText = document.getElementById('drop-text');
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const transfersContainer = document.getElementById('transfers-container');

peer.on('open', (id) => {
    myIdEl.textContent = id;
});

copyIdBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(myIdEl.textContent);
      copyIdBtn.textContent = 'tersalin!';
      setTimeout(() => { copyIdBtn.textContent = 'salin'; }, 1500);
    } catch {
      console.error('Gagal menyalin ID');
    }
});

function setConnectedUI(peerId) {
    statusEl.textContent = `🟢 Connected (${peerId})`;
    statusEl.style.color = 'var(--accent)';
    transferSection.classList.add('active');
    dropText.innerHTML = "<strong>Siap!</strong><br>Klik kotak ini atau Drag & Drop file ke sini.";
}

function formatTime(seconds) {
    if (!seconds || seconds === Infinity || isNaN(seconds)) return 'menghitung...';
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
}

// Setup Event Koneksi Peer
function setupConnection() {
    conn.on('open', () => {
        setConnectedUI(conn.peer);
    });

    conn.on('data', async (data) => {
        // A. PENERIMA: Metadata Masuk
        if (data.type === 'file-meta') {
            incomingFiles[data.fileId] = {
                meta: data,
                buffers: [],
                receivedSize: 0,
                startTime: 0, 
                stream: null,
                // Buffer sementara khusus untuk mem-batch penulisan ke disk
                batchBuffer: [],
                batchSize: 0,
                writePromise: Promise.resolve()
            };
            createTransferCard(data.fileId, data.name, '⏳ Menunggu persetujuanmu...', true);
            return;
        }

        // B. PENGIRIM: Teman setuju, mulai kirim
        if (data.type === 'file-accept') {
            const file = outgoingFiles[data.fileId];
            if (file) {
                document.getElementById(`role-${data.fileId}`).textContent = '📤 Mengirim ke ' + conn.peer;
                startSendingChunks(data.fileId, file);
            }
            return;
        }

        // C. PENERIMA: Terima Chunk (Metode Batching Super Cepat)
        if (data.type === 'file-chunk') {
            const fileContext = incomingFiles[data.fileId];
            if (!fileContext) return;

            fileContext.receivedSize += data.chunk.byteLength;

            if (fileContext.stream) {
                fileContext.batchBuffer.push(data.chunk);
                fileContext.batchSize += data.chunk.byteLength;

                // Tulis ke hardisk HANYA setiap kali terkumpul 2 MB (mencegah bottleneck Disk I/O)
                if (fileContext.batchSize >= 2 * 1024 * 1024) {
                    const blobToWrite = new Blob(fileContext.batchBuffer);
                    fileContext.batchBuffer = [];
                    fileContext.batchSize = 0;

                    fileContext.writePromise = fileContext.writePromise.then(() => 
                        fileContext.stream.write(blobToWrite)
                    );
                }
            } else {
                // Fallback jika browser tidak mendukung Direct Disk Access
                fileContext.buffers.push(data.chunk);
            }
            
            const progress = Math.round((fileContext.receivedSize / fileContext.meta.size) * 100);
            const elapsedTime = (Date.now() - fileContext.startTime) / 1000;
            const speedBytesPerSec = elapsedTime > 0 ? (fileContext.receivedSize / elapsedTime) : 0;
            const speedMB = speedBytesPerSec / (1024 * 1024);
            
            const remainingBytes = fileContext.meta.size - fileContext.receivedSize;
            let etaText = 'menghitung...';
            if (speedBytesPerSec > 0) etaText = formatTime(remainingBytes / speedBytesPerSec);

            updateTransferCard(data.fileId, progress, speedMB, false, etaText);
            return;
        }

        // D. PENERIMA: File Selesai
        if (data.type === 'file-complete') {
            const fileContext = incomingFiles[data.fileId];
            if (!fileContext) return;

            if (fileContext.stream) {
                // Tulis sisa kepingan terakhir jika ada
                if (fileContext.batchBuffer.length > 0) {
                    const blobToWrite = new Blob(fileContext.batchBuffer);
                    fileContext.writePromise = fileContext.writePromise.then(() => 
                        fileContext.stream.write(blobToWrite)
                    );
                }
                
                await fileContext.writePromise; // Pastikan semua penulisan selesai
                await fileContext.stream.close(); // Tutup stream hardisk
            } else {
                // Fallback download Blob
                const completeBlob = new Blob(fileContext.buffers, { type: fileContext.meta.fileType });
                const downloadUrl = URL.createObjectURL(completeBlob);
                const a = document.createElement('a');
                a.href = downloadUrl;
                a.download = fileContext.meta.name;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }
            
            updateTransferCard(data.fileId, 100, 0, true, '');
            return;
        }
    });
}

peer.on('connection', (connection) => {
    conn = connection;
    setupConnection();
    setConnectedUI(conn.peer);
});

connectBtn.addEventListener('click', () => {
    const targetId = targetIdInput.value.trim();
    if (!targetId) return;
    if (targetId === peer.id) {
        alert('Tidak bisa konek ke ID sendiri, bro! Masukkan ID temanmu.');
        return;
    }

    statusEl.textContent = '🟡 Connecting...';
    statusEl.style.color = 'var(--ink-muted)';
    
    conn = peer.connect(targetId);
    setupConnection();
});

// ── UI HELPER ──
function createTransferCard(fileId, fileName, roleText, isIncomingMetadata = false) {
    const card = document.createElement('div');
    card.className = 'transfer-card';
    card.id = `transfer-${fileId}`;
    
    let acceptBtnHTML = '';
    if (isIncomingMetadata) {
        acceptBtnHTML = `<button id="btn-accept-${fileId}" class="btn btn-primary" style="margin-top: 10px; padding: 5px 14px; font-size: 11px;">Terima File</button>`;
    }

    card.innerHTML = `
        <div class="transfer-header">
            <span class="transfer-filename">${fileName}</span>
            <span id="role-${fileId}" style="font-size: 11px; color: var(--accent); font-weight: 500;">${roleText}</span>
        </div>
        <div class="progress-container">
            <div class="progress-bar" id="bar-${fileId}" style="width: 0%;"></div>
        </div>
        <div class="transfer-meta">
            <span id="speed-${fileId}">0.0 MB/s • Sisa waktu: --</span>
            <span id="pct-${fileId}">0%</span>
        </div>
        ${acceptBtnHTML}
    `;
    transfersContainer.prepend(card); 

    if (isIncomingMetadata) {
        const btn = document.getElementById(`btn-accept-${fileId}`);
        btn.addEventListener('click', async () => {
            btn.style.display = 'none';
            await acceptFile(fileId);
        });
    }
}

async function acceptFile(fileId) {
    const fileContext = incomingFiles[fileId];
    document.getElementById(`role-${fileId}`).textContent = '📥 Menerima dari ' + conn.peer;
    
    try {
        if (window.showSaveFilePicker) {
            const handle = await window.showSaveFilePicker({ suggestedName: fileContext.meta.name });
            fileContext.stream = await handle.createWritable();
        } else {
            console.warn("Browser tidak support File System API. Memakai fallback RAM.");
        }
    } catch (err) {
        console.error('Batal menyimpan file', err);
        document.getElementById(`role-${fileId}`).textContent = '❌ Dibatalkan';
        return;
    }

    fileContext.startTime = Date.now();
    conn.send({ type: 'file-accept', fileId: fileId });
}

function updateTransferCard(fileId, percent, speed, isComplete, etaText) {
    const bar = document.getElementById(`bar-${fileId}`);
    const pct = document.getElementById(`pct-${fileId}`);
    const spd = document.getElementById(`speed-${fileId}`);

    if (bar) bar.style.width = `${percent}%`;
    if (pct) pct.textContent = `${percent}%`;
    if (spd) {
        if (isComplete) {
            spd.textContent = 'Selesai ✓';
            spd.style.color = 'var(--accent)';
        } else {
            spd.textContent = `${speed.toFixed(1)} MB/s • Sisa: ${etaText}`;
            spd.style.color = 'var(--ink-soft)';
        }
    }
}

// ── PENGIRIMAN FILE (PENGIRIM OPTIMIZED) ──
dropZone.addEventListener('click', () => {
    if (transferSection.classList.contains('active')) {
        fileInput.click();
    }
});

fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) sendFile(file);
});

dropZone.addEventListener('dragover', (e) => { e.preventDefault(); });
dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    if (transferSection.classList.contains('active') && e.dataTransfer.files.length > 0) {
        sendFile(e.dataTransfer.files[0]);
    }
});

async function sendFile(file) {
    if (!conn || conn.open === false) {
        alert('Koneksi belum terhubung!');
        return;
    }

    const fileId = 'file-' + Math.random().toString(36).substr(2, 6);
    outgoingFiles[fileId] = file;
    
    createTransferCard(fileId, file.name, '⏳ Menunggu teman menerima...');

    conn.send({
        type: 'file-meta',
        fileId: fileId,
        name: file.name,
        size: file.size,
        fileType: file.type
    });
}

// Pengiriman cepat tanpa setTimeout berlebih
async function startSendingChunks(fileId, file) {
    const CHUNK_SIZE = 256 * 1024; // Naik ke 256 KB per keping
    let offset = 0;
    const startTime = Date.now();

    while (offset < file.size) {
        // Kontrol buffer cerdas: Hanya pause sebentar KALAU buffer WebRTC benar-benar penuh (> 2MB)
        if (conn.dataChannel && conn.dataChannel.bufferedAmount > 2 * 1024 * 1024) {
            await new Promise(resolve => setTimeout(resolve, 5));
            continue;
        }

        const slice = file.slice(offset, offset + CHUNK_SIZE);
        const arrayBuffer = await slice.arrayBuffer();
        
        conn.send({
            type: 'file-chunk',
            fileId: fileId,
            chunk: arrayBuffer
        });
        
        offset += arrayBuffer.byteLength;
        
        const percent = Math.round((offset / file.size) * 100);
        const elapsedTime = (Date.now() - startTime) / 1000;
        const speedBytesPerSec = elapsedTime > 0 ? (offset / elapsedTime) : 0;
        const speedMB = speedBytesPerSec / (1024 * 1024);
        
        const remainingBytes = file.size - offset;
        let etaText = 'menghitung...';
        if (speedBytesPerSec > 0) {
            etaText = formatTime(remainingBytes / speedBytesPerSec);
        }

        updateTransferCard(fileId, percent, speedMB, false, etaText);
    }

    conn.send({ type: 'file-complete', fileId: fileId });
    updateTransferCard(fileId, 100, 0, true, '');
}