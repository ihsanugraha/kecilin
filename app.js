const PRESETS = {
  ringan:   { label: 'Ringan',   img: { initialQuality: 0.8,  maxWidthOrHeight: 4096 }, vid: { crf: 26, maxHeight: 1440 }, pdf: { scale: 2.0, quality: 0.82 } },
  seimbang: { label: 'Seimbang', img: { initialQuality: 0.65, maxWidthOrHeight: 2560 }, vid: { crf: 30, maxHeight: 1080 }, pdf: { scale: 1.5, quality: 0.68 } },
  maksimal: { label: 'Maksimal', img: { initialQuality: 0.5,  maxWidthOrHeight: 1920 }, vid: { crf: 34, maxHeight: 720  }, pdf: { scale: 1.1, quality: 0.5  } },
};

pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf/pdf.worker.min.js';

let activePreset = 'seimbang';
const queueEl = document.getElementById('queue');
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('fileInput');
const items = []; // { id, file, kind, status, progress, resultBlob, resultName, el }

let ffmpeg = null;
let ffmpegLoading = null;
let videoProgress = null; // satu instance ffmpeg dipakai semua video, jadi progres mengikuti video yang sedang diproses

function makeQueue() {
  let tail = Promise.resolve();
  return (task) => {
    const run = tail.then(task, task);
    tail = run.then(() => {}, () => {});
    return run;
  };
}
const queueVideo = makeQueue();
const queuePdf = makeQueue();

function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

const KIND_LABEL = { video: 'Video', image: 'Gambar', pdf: 'PDF' };

function kindOf(file) {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('image/')) return 'image';
  if (file.type === 'application/pdf') return 'pdf';
  return null;
}

document.getElementById('presets').addEventListener('click', (e) => {
  const btn = e.target.closest('.preset-btn');
  if (!btn) return;
  activePreset = btn.dataset.preset;
  document.querySelectorAll('.preset-btn').forEach(b => b.classList.toggle('active', b === btn));
});

dropzone.addEventListener('click', () => fileInput.click());
['dragenter', 'dragover'].forEach(ev => dropzone.addEventListener(ev, (e) => {
  e.preventDefault(); dropzone.classList.add('drag');
}));
['dragleave', 'drop'].forEach(ev => dropzone.addEventListener(ev, (e) => {
  e.preventDefault(); dropzone.classList.remove('drag');
}));
dropzone.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
fileInput.addEventListener('change', (e) => addFiles(e.target.files));

function addFiles(fileList) {
  [...fileList].forEach(file => {
    const kind = kindOf(file);
    if (!kind) return;
    const id = crypto.randomUUID();
    const item = { id, file, kind, status: 'wait', progress: 0 };
    items.push(item);
    renderItem(item);
    runItem(item);
  });
  fileInput.value = '';
}

function renderItem(item) {
  const el = document.createElement('div');
  el.className = 'item';
  el.id = 'item-' + item.id;
  queueEl.prepend(el);
  item.el = el;
  updateItem(item);
}

function updateItem(item) {
  const big = item.file.size > 150 * 1024 * 1024;
  const badgeMap = { wait: 'Menunggu', run: 'Memproses…', done: 'Selesai', err: 'Gagal' };
  let badgeClass = item.status;
  let badgeText = badgeMap[item.status];
  if (item.status === 'wait' && big) { badgeClass = 'big'; badgeText = 'Besar (>150MB)'; }

  let resultHtml = '';
  if (item.status === 'done') {
    if (item.keptOriginal) {
      resultHtml = `<div class="result">${fmtSize(item.file.size)} → file asli dipakai (hasil kompresi tidak lebih kecil)</div>`;
    } else {
      const pct = Math.max(0, Math.round((1 - item.resultBlob.size / item.file.size) * 100));
      resultHtml = `<div class="result">${fmtSize(item.file.size)} → ${fmtSize(item.resultBlob.size)} (hemat ${pct}%)</div>`;
      if (item.kind === 'pdf') {
        resultHtml += `<div class="item-meta">Hasil berbasis gambar per halaman — teks tidak lagi bisa disalin/dicari</div>`;
      }
    }
  } else if (item.status === 'err') {
    resultHtml = `<div class="result" style="color:var(--danger)">${item.error || 'Terjadi kesalahan'}</div>`;
  }

  item.el.innerHTML = `
    <div class="item-top">
      <div>
        <div class="item-name"></div>
        <div class="item-meta">${fmtSize(item.file.size)} · ${KIND_LABEL[item.kind]}</div>
      </div>
      <span class="badge ${badgeClass}">${badgeText}</span>
    </div>
    ${item.status === 'run' ? `<div class="bar"><div class="bar-fill" style="transform:scaleX(${item.progress / 100})"></div></div>` : ''}
    ${resultHtml}
    <div class="item-actions">
      ${item.status === 'done' ? `<button class="btn btn-primary" data-dl="${item.id}">Unduh</button>` : ''}
    </div>
  `;
  item.el.querySelector('.item-name').textContent = item.file.name;
  if (item.status === 'done') {
    item.el.querySelector('[data-dl]').addEventListener('click', () => downloadResult(item));
  }
}

function downloadResult(item) {
  const url = URL.createObjectURL(item.resultBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.resultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function runItem(item) {
  item.status = 'run';
  item.progress = 0;
  updateItem(item);
  try {
    const preset = PRESETS[activePreset];
    if (item.kind === 'image') {
      item.resultBlob = await compressImage(item.file, preset.img, (p) => {
        item.progress = p;
        updateItem(item);
      });
      item.resultName = renameFor(item.file.name, 'compressed', extForBlob(item.resultBlob, item.file.name));
    } else if (item.kind === 'video') {
      item.resultBlob = await queueVideo(() => compressVideo(item.file, preset.vid, (p) => {
        item.progress = p;
        updateItem(item);
      }));
      item.resultName = renameFor(item.file.name, 'compressed', 'mp4');
    } else {
      item.resultBlob = await queuePdf(() => compressPDF(item.file, preset.pdf, (p) => {
        item.progress = p;
        updateItem(item);
      }));
      item.resultName = renameFor(item.file.name, 'compressed', 'pdf');
    }
    // Pathological/incompressible input (e.g. noisy embedded images) can re-encode larger — keep the original.
    if (item.resultBlob.size >= item.file.size) {
      item.resultBlob = item.file;
      item.resultName = item.file.name;
      item.keptOriginal = true;
    }
    item.status = 'done';
  } catch (err) {
    console.error(err);
    item.status = 'err';
    item.error = err && err.message ? err.message : String(err);
  }
  updateItem(item);
}

function renameFor(originalName, suffix, ext) {
  const base = originalName.replace(/\.[^/.]+$/, '');
  return `${base}-${suffix}.${ext}`;
}

function extForBlob(blob, originalName) {
  if (blob.type === 'image/webp') return 'webp';
  if (blob.type === 'image/jpeg') return 'jpg';
  if (blob.type === 'image/png') return 'png';
  const m = originalName.match(/\.([^/.]+)$/);
  return m ? m[1] : 'jpg';
}

async function compressImage(file, opts, onProgress) {
  const result = await imageCompression(file, {
    initialQuality: opts.initialQuality,
    maxWidthOrHeight: opts.maxWidthOrHeight,
    maxSizeMB: 200, // soft cap, quality/dimension options above drive the real target
    useWebWorker: true,
    libURL: new URL('vendor/browser-image-compression.js', location.href).href, // bawaannya CDN
    onProgress,
  });
  // High-entropy/noisy PNGs can re-encode larger than the source — keep the original in that case.
  return result.size < file.size ? result : file;
}

async function getFfmpeg() {
  if (ffmpeg) return ffmpeg;
  if (ffmpegLoading) return ffmpegLoading;
  ffmpegLoading = (async () => {
    const { FFmpeg } = FFmpegWASM;
    const { toBlobURL } = FFmpegUtil;
    const instance = new FFmpeg();
    instance.on('progress', ({ progress }) => videoProgress && videoProgress(Math.min(99, Math.round(progress * 100))));
    const base = 'vendor/core';
    await instance.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
    });
    ffmpeg = instance;
    return instance;
  })();
  return ffmpegLoading;
}

async function compressVideo(file, opts, onProgress) {
  const { fetchFile } = FFmpegUtil;
  const inst = await getFfmpeg();
  videoProgress = onProgress;
  const inputName = 'input' + (file.name.match(/\.[^/.]+$/)?.[0] || '.mp4');
  const outputName = 'output.mp4';
  await inst.writeFile(inputName, await fetchFile(file));
  await inst.exec([
    '-i', inputName,
    '-vf', `scale=-2:'min(${opts.maxHeight},ih)'`,
    '-c:v', 'libx264',
    '-crf', String(opts.crf),
    '-preset', 'veryfast',
    '-c:a', 'aac',
    '-b:a', '128k',
    outputName,
  ]);
  const data = await inst.readFile(outputName);
  await inst.deleteFile(inputName);
  await inst.deleteFile(outputName);
  return new Blob([data.buffer], { type: 'video/mp4' });
}

async function compressPDF(file, opts, onProgress) {
  const { jsPDF } = window.jspdf;
  const buf = await file.arrayBuffer();
  const src = await pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise;
  let out = null;

  for (let i = 1; i <= src.numPages; i++) {
    const page = await src.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const renderVp = page.getViewport({ scale: opts.scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(renderVp.width);
    canvas.height = Math.round(renderVp.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: renderVp }).promise;
    const imgData = canvas.toDataURL('image/jpeg', opts.quality);
    canvas.width = 0;
    canvas.height = 0;

    const orientation = baseVp.width > baseVp.height ? 'l' : 'p';
    if (!out) {
      out = new jsPDF({ unit: 'pt', format: [baseVp.width, baseVp.height], orientation });
    } else {
      out.addPage([baseVp.width, baseVp.height], orientation);
    }
    out.addImage(imgData, 'JPEG', 0, 0, baseVp.width, baseVp.height);

    if (onProgress) onProgress(Math.round((i / src.numPages) * 100));
  }

  return out.output('blob');
}
