let dataA = null; 
let dataB = null; 
const MAKS_UKURAN = 420; 

function muatGambar(file, untukA) {
  if (!file) return;
  const img = new Image();
  img.onload = function () {
    const skala = Math.min(1, MAKS_UKURAN / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * skala);
    c.height = Math.round(img.height * skala);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height); 
    if (untukA) { dataA = data; tampilkan(data, document.getElementById("canvasA")); }
    else { dataB = data; tampilkan(data, document.getElementById("canvasB")); }
    jalankan();
  };
  img.src = URL.createObjectURL(file);
}
document.getElementById("inputGambarA").addEventListener("change", e => muatGambar(e.target.files[0], true));
document.getElementById("inputGambarB").addEventListener("change", e => muatGambar(e.target.files[0], false));

function tampilkan(data, canvas) {
  canvas.width = data.width;
  canvas.height = data.height;
  canvas.getContext("2d").putImageData(data, 0, 0);
}

const batas = v => Math.round(Math.min(255, Math.max(0, v)));       
const luminance = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;  

function petakan(data, f) {
  const hasil = new ImageData(data.width, data.height);
  const src = data.data, dst = hasil.data;
  for (let i = 0; i < src.length; i += 4) {
    const h = f(src[i], src[i + 1], src[i + 2], i);
    dst[i] = h[0]; dst[i + 1] = h[1]; dst[i + 2] = h[2]; dst[i + 3] = 255;
  }
  return hasil;
}
const keGrayscale = d => petakan(d, (r, g, b) => { const v = luminance(r, g, b); return [v, v, v]; });

function keCanvas(data) {
  const c = document.createElement("canvas");
  c.width = data.width; c.height = data.height;
  c.getContext("2d").putImageData(data, 0, 0);
  return c;
}

function samakanUkuran(data, w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.drawImage(keCanvas(data), 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

function ambilB(p) {
  return dataB ? samakanUkuran(dataB, dataA.width, dataA.height)
               : petakan(dataA, () => [p.c, p.c, p.c]);
}
function transformasi(w, h, gambarFn) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  gambarFn(ctx, keCanvas(dataA));
  return ctx.getImageData(0, 0, w, h);
}

function jalankanKonvolusi(src, kernel, pembagi = 1) {
  const w = src.width, h = src.height, n = kernel.length, r = Math.floor(n / 2);
  const hasil = new ImageData(w, h);
  const s = src.data, dst = hasil.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let R = 0, G = 0, B = 0;
      for (let ky = 0; ky < n; ky++) {
        for (let kx = 0; kx < n; kx++) {
          const px = Math.min(w - 1, Math.max(0, x + kx - r)); 
          const py = Math.min(h - 1, Math.max(0, y + ky - r));
          const offset = (py * w + px) * 4;                   
          const bobot = kernel[ky][kx];
          R += s[offset] * bobot; G += s[offset + 1] * bobot; B += s[offset + 2] * bobot;
        }
      }
      const idx = (y * w + x) * 4;
      dst[idx] = batas(R / pembagi); dst[idx + 1] = batas(G / pembagi);
      dst[idx + 2] = batas(B / pembagi); dst[idx + 3] = 255;
    }
  }
  return hasil;
}

function kernelBox(n) {                   
  return { k: Array.from({ length: n }, () => Array(n).fill(1)), pembagi: n * n };
}
function kernelGaussian(n) {            
  let baris = [1];
  for (let i = 1; i < n; i++) { const b = [1]; for (let j = 1; j < baris.length; j++) b.push(baris[j - 1] + baris[j]); b.push(1); baris = b; }
  const k = baris.map(a => baris.map(b => a * b));
  return { k, pembagi: k.flat().reduce((a, b) => a + b, 0) };
}
function ambilSmoothing(jenis, n) { return jenis === "Box Blur (Mean)" ? kernelBox(n) : kernelGaussian(n); }

const KERNEL_SHARPEN = {
  "4 tetangga (Modul 8)": [[0, -1, 0], [-1, 5, -1], [0, -1, 0]],
  "8 tetangga (lebih kuat)": [[-1, -1, -1], [-1, 9, -1], [-1, -1, -1]]
};

function hitungHistogram(data, kanal) {
  const h = new Array(256).fill(0);
  for (let i = 0; i < data.data.length; i += 4)
    h[kanal < 3 ? data.data[i + kanal] : batas(luminance(data.data[i], data.data[i + 1], data.data[i + 2]))]++;
  return h;
}
function hitungCDF(h) { const t = h.reduce((a, b) => a + b); let s = 0; return h.map(v => (s += v) / t); }
function hitungOtsu(data) {
  const h = hitungHistogram(data, 3), t = h.reduce((a, b) => a + b);
  let total = 0; h.forEach((v, i) => total += i * v);
  let wB = 0, sB = 0, maks = 0, T = 0;
  for (let i = 0; i < 256; i++) {
    wB += h[i]; if (!wB) continue;
    const wF = t - wB; if (!wF) break;
    sB += i * h[i];
    const sel = sB / wB - (total - sB) / wF, v = wB * wF * sel * sel;
    if (v > maks) { maks = v; T = i; }
  }
  return T;
}
function ketajaman(data) {
  const w = data.width, h = data.height, d = data.data;
  const g = i => luminance(d[4 * i], d[4 * i + 1], d[4 * i + 2]);
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, l = 4 * g(i) - g(i - 1) - g(i + 1) - g(i - w) - g(i + w);
    s += l; s2 += l * l; n++;
  }
  return s2 / n - (s / n) * (s / n);
}
function psnr(a, b) {
  let mse = 0, n = 0;
  for (let i = 0; i < a.data.length; i += 4) for (let c = 0; c < 3; c++) { const d = a.data[i + c] - b.data[i + c]; mse += d * d; n++; }
  mse /= n; return mse === 0 ? Infinity : 10 * Math.log10(255 * 255 / mse);
}
function formatPsnr(v) { return v === Infinity ? "~" : v.toFixed(2) + " dB"; }

const R = (k, l, a, b, v, s) => [k, l, a, b, v, s || 1];
const OPERASI = [

  ["Konversi Warna", "Grayscale", [],
    () => ({ gambar: [["Grayscale", keGrayscale(dataA)]] }),
    "Y = 0.299R + 0.587G + 0.114B. Bobot hijau terbesar karena mata paling sensitif terhadap hijau."],
  ["Konversi Warna", "Biner (Threshold)", [R("t", "Threshold", 0, 255, 128)],
    p => ({ gambar: [["Biner T=" + p.t, petakan(dataA, (r, g, b) => { const v = luminance(r, g, b) >= p.t ? 255 : 0; return [v, v, v]; })]] }),
    "g(x,y) = 255 jika gray(x,y) >= T, selain itu 0."],
  ["Konversi Warna", "HSV", [["m", "Kanal", ["H", "S", "V"]]],
    p => ({ gambar: [["Kanal " + p.m, petakan(dataA, (r, g, b) => {
      r /= 255; g /= 255; b /= 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      let H = 0;
      if (d) { H = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; H *= 60; if (H < 0) H += 360; }
      const nilai = p.m === "H" ? H / 360 * 255 : p.m === "S" ? (mx ? d / mx : 0) * 255 : mx * 255;
      return [nilai, nilai, nilai];
    })]] }),
    "V = max(R,G,B); S = (V - min)/V; H = sudut warna 0-360 derajat. Memisahkan informasi warna dari kecerahan."],
  ["Konversi Warna", "YCbCr", [["m", "Kanal", ["Y", "Cb", "Cr"]]],
    p => ({ gambar: [["Kanal " + p.m, petakan(dataA, (r, g, b) => {
      const v = p.m === "Y" ? luminance(r, g, b) : p.m === "Cb" ? 128 - 0.168736 * r - 0.331264 * g + 0.5 * b : 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      return [batas(v), batas(v), batas(v)];
    })]] }),
    "Y = 0.299R+0.587G+0.114B; Cb = 128 - 0.1687R - 0.3313G + 0.5B; Cr = 128 + 0.5R - 0.4187G - 0.0813B."],

  ["Operasi Piksel", "Aritmetika", [["m", "Operasi", ["Penjumlahan", "Pengurangan", "Perkalian", "Pembagian"]], R("c", "Konstanta (jika B kosong)", 0, 255, 60)],
    p => {
      const b = ambilB(p).data, hasil = new ImageData(dataA.width, dataA.height);
      for (let i = 0; i < dataA.data.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const x = dataA.data[i + c], y = b[i + c];
          hasil.data[i + c] = batas(p.m === "Penjumlahan" ? x + y : p.m === "Pengurangan" ? x - y : p.m === "Perkalian" ? x * y / 255 : x / Math.max(y, 1) * 64);
        }
        hasil.data[i + 3] = 255;
      }
      return { gambar: [[p.m, hasil]] };
    },
    "A+B, A-B (clamping 0-255), A*B/255, A/B*64 (dinormalisasi). Citra B diskalakan ke ukuran A."],
  ["Operasi Piksel", "Logika", [["m", "Operasi", ["AND", "OR", "XOR", "NOT"]], R("c", "Konstanta (jika B kosong)", 0, 255, 170)],
    p => {
      const b = ambilB(p).data, hasil = new ImageData(dataA.width, dataA.height);
      for (let i = 0; i < dataA.data.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const x = dataA.data[i + c], y = b[i + c];
          hasil.data[i + c] = p.m === "AND" ? x & y : p.m === "OR" ? x | y : p.m === "XOR" ? x ^ y : 255 - x;
        }
        hasil.data[i + 3] = 255;
      }
      return { gambar: [[p.m, hasil]] };
    },
    "Operasi bitwise per kanal pada nilai 8-bit. NOT = 255 - nilai."],
  ["Operasi Piksel", "Intensitas", [["m", "Operasi", ["Brightness", "Contrast", "Negative"]], R("v", "Nilai", -100, 100, 30)],
    p => ({ gambar: [[p.m, petakan(dataA, (r, g, b) => [r, g, b].map(x =>
      batas(p.m === "Brightness" ? x + p.v : p.m === "Contrast" ? (x - 128) * Math.max(0.1, (p.v + 100) / 100 * 1.5) + 128 : 255 - x)))]] }),
    "Brightness: s = r + b. Contrast: s = a(r-128)+128. Negative: s = 255 - r."],
  ["Operasi Piksel", "Ambang (Global/Adaptif)", [["m", "Metode", ["Global", "Global (Otsu)", "Adaptif (mean)"]], R("t", "T global", 0, 255, 128), R("w", "Ukuran blok (adaptif)", 3, 51, 15, 2), R("C", "Konstanta C", -20, 40, 8)],
    p => {
      const gray = keGrayscale(dataA);
      if (p.m === "Adaptif (mean)") {
        const kb = kernelBox(p.w), rata = jalankanKonvolusi(gray, kb.k, kb.pembagi); // T lokal = rata-rata tetangga
        return { gambar: [["Adaptif", petakan(gray, (r, g, b, i) => { const v = r > rata.data[i] - p.C ? 255 : 0; return [v, v, v]; })]] };
      }
      const T = p.m === "Global" ? p.t : hitungOtsu(dataA);
      return { gambar: [["Global T=" + T, petakan(gray, r => { const v = r >= T ? 255 : 0; return [v, v, v]; })]], info: "T = " + T };
    },
    "Global: satu T untuk seluruh citra (Otsu memaksimalkan varians antar-kelas). Adaptif: T lokal = rata-rata blok - C."],

  ["Histogram", "Analisis Histogram", [["m", "Jenis", ["Grayscale", "RGB", "Normalisasi"]]],
    p => {
      const norm = h => { const t = h.reduce((a, b) => a + b); return h.map(v => v / t); };
      let hist;
      if (p.m === "RGB") hist = [["Histogram RGB", [hitungHistogram(dataA, 0), hitungHistogram(dataA, 1), hitungHistogram(dataA, 2)], ["#e33", "#2a2", "#35e"]]];
      else if (p.m === "Grayscale") hist = [["Histogram Grayscale h(rk)=nk", [hitungHistogram(dataA, 3)], ["#555"]]];
      else hist = [["Histogram Normalisasi p(rk)=nk/MN", [norm(hitungHistogram(dataA, 3))], ["#555"]]];
      return { gambar: [["Citra", dataA]], histogram: hist };
    },
    "h(rk) = nk = jumlah piksel berintensitas rk. Normalisasi: p(rk) = nk/(M*N), total = 1."],
  ["Histogram", "Stretching", [R("lo", "Persentil bawah %", 0, 20, 1), R("hi", "Persentil atas %", 80, 100, 99)],
    p => {
      const hasil = new ImageData(new Uint8ClampedArray(dataA.data), dataA.width, dataA.height);
      const bawah = [], atas = [];
      for (let c = 0; c < 3; c++) {
        const q = hitungCDF(hitungHistogram(dataA, c));
        let a = q.findIndex(v => v >= p.lo / 100), b = q.findIndex(v => v >= p.hi / 100);
        if (b <= a) b = a + 1; bawah.push(a); atas.push(b);
      }
      for (let i = 0; i < hasil.data.length; i += 4) for (let c = 0; c < 3; c++)
        hasil.data[i + c] = batas((dataA.data[i + c] - bawah[c]) / (atas[c] - bawah[c]) * 255);
      return { gambar: [["Asli", dataA], ["Stretching", hasil]], histogram: [["Histogram asli", [hitungHistogram(dataA, 3)], ["#555"]], ["Histogram stretching", [hitungHistogram(hasil, 3)], ["#555"]]] };
    },
    "s = (r - rmin)/(rmax - rmin) x 255. Persentil dipakai agar tahan terhadap outlier."],
  ["Histogram", "Matching (Specification)", [],
    () => {
      if (!dataB) return { info: "Unggah Citra B sebagai citra referensi." };
      const hasil = new ImageData(dataA.width, dataA.height), lut = [];
      for (let c = 0; c < 3; c++) {
        const a = hitungCDF(hitungHistogram(dataA, c)), b = hitungCDF(hitungHistogram(dataB, c)), tabel = [];
        let j = 0;
        for (let v = 0; v < 256; v++) { while (j < 255 && b[j] < a[v]) j++; tabel.push(j); }
        lut.push(tabel);
      }
      for (let i = 0; i < hasil.data.length; i += 4) { for (let c = 0; c < 3; c++) hasil.data[i + c] = lut[c][dataA.data[i + c]]; hasil.data[i + 3] = 255; }
      return { gambar: [["A", dataA], ["Referensi B", dataB], ["Hasil matching", hasil]],
        histogram: [["Hist A", [hitungHistogram(dataA, 3)], ["#555"]], ["Hist B", [hitungHistogram(dataB, 3)], ["#555"]], ["Hist hasil", [hitungHistogram(hasil, 3)], ["#555"]]] };
    },
    "Untuk tiap nilai v dicari j terkecil dengan CDF_B(j) >= CDF_A(v), sehingga histogram A mendekati histogram B."],

  ["Geometri", "Translasi", [R("x", "Geser X", -300, 300, 40), R("y", "Geser Y", -300, 300, 30)],
    p => ({ gambar: [["Translasi", transformasi(dataA.width, dataA.height, (ctx, s) => {
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, dataA.width, dataA.height); ctx.drawImage(s, p.x, p.y);
    })]] }),
    "x' = x + tx, y' = y + ty."],
  ["Geometri", "Rotasi", [R("a", "Sudut (derajat)", -180, 180, 30)],
    p => {
      const t = p.a * Math.PI / 180, W = dataA.width, H = dataA.height;
      const w = Math.ceil(Math.abs(W * Math.cos(t)) + Math.abs(H * Math.sin(t)));
      const h = Math.ceil(Math.abs(W * Math.sin(t)) + Math.abs(H * Math.cos(t)));
      return { gambar: [["Rotasi " + p.a + " derajat", transformasi(w, h, (ctx, s) => {
        ctx.translate(w / 2, h / 2); ctx.rotate(t); ctx.drawImage(s, -W / 2, -H / 2);
      })]] };
    },
    "x' = x cos(t) - y sin(t), y' = x sin(t) + y cos(t) terhadap titik pusat. Kanvas diperbesar agar tidak terpotong."],
  ["Geometri", "Scaling", [R("x", "Skala X", 0.2, 3, 1.5, 0.1), R("y", "Skala Y", 0.2, 3, 1.5, 0.1)],
    p => {
      const w = Math.round(dataA.width * p.x), h = Math.round(dataA.height * p.y);
      return { gambar: [["Scaling", transformasi(w, h, (ctx, s) => ctx.drawImage(s, 0, 0, w, h))]] };
    },
    "x' = Sx * x, y' = Sy * y (interpolasi bilinear bawaan canvas)."],
  ["Geometri", "Flipping", [["m", "Arah", ["Horizontal", "Vertikal", "Keduanya"]]],
    p => ({ gambar: [["Flip " + p.m, transformasi(dataA.width, dataA.height, (ctx, s) => {
      const hor = p.m !== "Vertikal", ver = p.m !== "Horizontal";
      ctx.translate(hor ? dataA.width : 0, ver ? dataA.height : 0);
      ctx.scale(hor ? -1 : 1, ver ? -1 : 1);
      ctx.drawImage(s, 0, 0);
    })]] }),
    "Horizontal: x' = W-1-x. Vertikal: y' = H-1-y."],

  ["Perbaikan Citra", "Smoothing", [["j", "Jenis", ["Box Blur (Mean)", "Gaussian Blur"]], ["n", "Ukuran kernel", ["3", "5", "7"]]],
    p => {
      const ks = ambilSmoothing(p.j, +p.n), hasil = jalankanKonvolusi(dataA, ks.k, ks.pembagi);
      return { gambar: [["Asli", dataA], ["Smoothing " + p.j + " " + p.n + "x" + p.n, hasil]],
        info: "Kernel: " + JSON.stringify(ks.k) + " / " + ks.pembagi + "\nKetajaman asli = " + ketajaman(dataA).toFixed(1) + " -> hasil = " + ketajaman(hasil).toFixed(1) };
    },
    "Smoothing = Low-Pass Filter. Box: semua bobot sama, dibagi n*n. Gaussian: bobot terbesar di pusat (3x3: [1 2 1; 2 4 2; 1 2 1]/16) sehingga lebih halus dan alami. Efek: noise berkurang, tepi memburam."],
  ["Perbaikan Citra", "Sharpening", [["j", "Jenis kernel", Object.keys(KERNEL_SHARPEN)]],
    p => {
      const hasil = jalankanKonvolusi(dataA, KERNEL_SHARPEN[p.j], 1);
      return { gambar: [["Asli", dataA], ["Sharpening", hasil]],
        info: "Kernel: " + JSON.stringify(KERNEL_SHARPEN[p.j]) + "\nKetajaman asli = " + ketajaman(dataA).toFixed(1) + " -> hasil = " + ketajaman(hasil).toFixed(1) };
    },
    "Sharpening = High-Pass Filter. Bobot pusat positif besar dan tetangga negatif (jumlah bobot = 1 sehingga kecerahan rata-rata tetap). Efek: tepi dan detail lebih tegas, noise ikut menguat."],
  ["Perbaikan Citra", "Perbandingan", [["j", "Jenis smoothing", ["Box Blur (Mean)", "Gaussian Blur"]], ["n", "Ukuran kernel", ["3", "5", "7"]], ["s", "Kernel sharpening", Object.keys(KERNEL_SHARPEN)]],
    p => {
      const ks = ambilSmoothing(p.j, +p.n);
      const sm = jalankanKonvolusi(dataA, ks.k, ks.pembagi);
      const sh = jalankanKonvolusi(dataA, KERNEL_SHARPEN[p.s], 1);
      const smsh = jalankanKonvolusi(sm, KERNEL_SHARPEN[p.s], 1); 
      const baris = (nama, d) => nama.padEnd(26) + "ketajaman = " + ketajaman(d).toFixed(1).padStart(9) + "   PSNR vs asli = " + formatPsnr(psnr(dataA, d));
      return {
        gambar: [["Asli", dataA], ["Smoothing", sm], ["Sharpening", sh], ["Smoothing lalu Sharpening", smsh]],
        histogram: [["Hist asli", [hitungHistogram(dataA, 3)], ["#555"]], ["Hist smoothing", [hitungHistogram(sm, 3)], ["#555"]], ["Hist sharpening", [hitungHistogram(sh, 3)], ["#555"]]],
        info: baris("Asli", dataA) + "\n" + baris("Smoothing", sm) + "\n" + baris("Sharpening", sh) + "\n" + baris("Smoothing + Sharpening", smsh) +
          "\n\nAnalisis: Smoothing menurunkan ketajaman (Variance of Laplacian turun) karena frekuensi tinggi diredam. Sharpening menaikkannya karena tepi dipertegas, tetapi noise ikut menguat. Kombinasi smoothing lalu sharpening mengurangi noise sambil mengembalikan sebagian ketegasan tepi."
      };
    },
    "Membandingkan dua metode perbaikan kualitas visual. Variance of Laplacian: makin besar makin tajam. PSNR terhadap citra asli: makin tinggi makin mirip dengan citra asli (perubahan kecil)."]
];

let kategoriAktif = OPERASI[0][0];
let operasiAktif = OPERASI[0];

function buatMenu() {
  const menuKategori = document.getElementById("menuKategori");
  const menuOperasi = document.getElementById("menuOperasi");
  const panel = document.getElementById("panelParameter");
  menuKategori.innerHTML = ""; menuOperasi.innerHTML = ""; panel.innerHTML = "";

  [...new Set(OPERASI.map(o => o[0]))].forEach(kat => {
    const b = document.createElement("button");
    b.textContent = kat; b.className = kat === kategoriAktif ? "aktif" : "";
    b.onclick = () => { kategoriAktif = kat; operasiAktif = OPERASI.find(o => o[0] === kat); buatMenu(); };
    menuKategori.append(b);
  });
  OPERASI.filter(o => o[0] === kategoriAktif).forEach(op => {
    const b = document.createElement("button");
    b.textContent = op[1]; b.className = op === operasiAktif ? "aktif" : "";
    b.onclick = () => { operasiAktif = op; buatMenu(); };
    menuOperasi.append(b);
  });
  operasiAktif[2].forEach(q => {
    const d = document.createElement("label"); d.className = "kontrol";
    if (Array.isArray(q[2])) {
      d.innerHTML = q[1] + '<select id="p_' + q[0] + '">' + q[2].map(x => "<option>" + x + "</option>").join("") + "</select>";
      d.querySelector("select").onchange = jalankan;
    } else {
      d.innerHTML = q[1] + ': <b>' + q[4] + '</b><input type="range" id="p_' + q[0] + '" min="' + q[2] + '" max="' + q[3] + '" value="' + q[4] + '" step="' + q[5] + '">';
      const r = d.querySelector("input");
      r.oninput = () => { d.querySelector("b").textContent = r.value; jalankan(); };
    }
    panel.append(d);
  });
  jalankan();
}

function jalankan() {
  const hasilDiv = document.getElementById("hasil");
  const histDiv = document.getElementById("hasilHistogram");
  const teori = document.getElementById("teori");
  hasilDiv.innerHTML = ""; histDiv.innerHTML = "";
  if (!dataA) { hasilDiv.innerHTML = '<span class="kecil">Unggah Citra A terlebih dahulu.</span>'; teori.textContent = "Teori: " + operasiAktif[4]; return; }

  const p = {};
  operasiAktif[2].forEach(q => { const e = document.getElementById("p_" + q[0]); p[q[0]] = Array.isArray(q[2]) ? e.value : +e.value; });
  const hasil = operasiAktif[3](p);

  (hasil.gambar || []).forEach(([judul, data]) => {
    const f = document.createElement("figure"), c = document.createElement("canvas");
    tampilkan(data, c); f.append(c);
    f.insertAdjacentHTML("beforeend", "<figcaption>" + judul + " (" + data.width + "x" + data.height + ")</figcaption>");
    hasilDiv.append(f);
  });
  (hasil.histogram || []).forEach(([judul, daftar, warna]) => {
    const f = document.createElement("figure"), c = document.createElement("canvas");
    c.width = 256; c.height = 100;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 256, 100);
    const nmax = Math.max(...daftar.map(h => Math.max(...h)));
    daftar.forEach((h, idx) => {
      ctx.fillStyle = warna[idx]; ctx.globalAlpha = daftar.length > 1 ? 0.7 : 1;
      h.forEach((nk, k) => { const tinggi = Math.round(nk / nmax * (c.height - 10)); ctx.fillRect(k, c.height - tinggi, 1, tinggi); });
    });
    f.append(c);
    f.insertAdjacentHTML("beforeend", "<figcaption>" + judul + "</figcaption>");
    histDiv.append(f);
  });
  teori.textContent = "Teori: " + operasiAktif[4] + (hasil.info ? "\n\nHasil:\n" + hasil.info : "");
}

buatMenu();