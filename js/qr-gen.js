/**
 * ATALog — Generatore QR Code puro Vanilla JS (Byte Mode, ECC Level M, Versioni 1-6)
 * Nessuna dipendenza esterna: funziona 100% offline.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Capacità ECC Level M (Versioni 1..6): [dataBytes, ecBytesPerBlock, numBlocks, alignPos]
const QR_VERSIONS_M = {
  1: { size: 21, dataBytes: 16, ecBytes: 10, blocks: 1, align: [] },
  2: { size: 25, dataBytes: 28, ecBytes: 16, blocks: 1, align: [6, 18] },
  3: { size: 29, dataBytes: 44, ecBytes: 26, blocks: 1, align: [6, 22] },
  4: { size: 33, dataBytes: 64, ecBytes: 18, blocks: 2, align: [6, 26] },
  5: { size: 37, dataBytes: 86, ecBytes: 24, blocks: 2, align: [6, 30] },
  6: { size: 41, dataBytes: 108, ecBytes: 16, blocks: 4, align: [6, 34] }
};

function encodeBytes(text) {
  const utf8 = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 6 && utf8.length + 2 > QR_VERSIONS_M[version].dataBytes) {
    version++;
  }
  if (version > 6) {
    throw new Error('Testo troppo lungo per QR v1-v6 (max 106 byte)');
  }
  const spec = QR_VERSIONS_M[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode: Byte (0100), Count (8 bit per v1..6)
  pushBits(0b0100, 4);
  pushBits(utf8.length, 8);
  for (const b of utf8) pushBits(b, 8);

  const maxBits = spec.dataBytes * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    bytes.push(val);
  }
  let padToggle = 0;
  while (bytes.length < spec.dataBytes) {
    bytes.push(padToggle % 2 === 0 ? 0xec : 0x11);
    padToggle++;
  }

  // Suddivisione in blocchi + ECC
  const blockSize = Math.floor(spec.dataBytes / spec.blocks);
  const extraBlocks = spec.dataBytes % spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < spec.blocks; b++) {
    const len = blockSize + (b >= spec.blocks - extraBlocks ? 1 : 0);
    const slice = new Uint8Array(bytes.slice(offset, offset + len));
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecBytes));
  }

  const interleaved = [];
  const maxDataLen = blockSize + (extraBlocks > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.ecBytes; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      interleaved.push(ecBlocks[b][i]);
    }
  }

  return { version, spec, codewords: interleaved };
}

function buildMatrix(version, spec, codewords) {
  const n = spec.size;
  const mat = Array.from({ length: n }, () => new Int8Array(n).fill(-1));
  const reserved = Array.from({ length: n }, () => new Uint8Array(n));

  const setFixed = (r, c, val) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      mat[r][c] = val ? 1 : 0;
      reserved[r][c] = 1;
    }
  };

  const placeFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBlack =
          inBox &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, isBlack);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  if (spec.align.length >= 2) {
    for (const r of spec.align) {
      for (const c of spec.align) {
        if (reserved[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const isBlack = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setFixed(r + dr, c + dc, isBlack);
          }
        }
      }
    }
  }

  // Dark module & reserve format info
  setFixed(4 * version + 9, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = n - 8; i < n; i++) {
    reserved[8][i] = 1;
    reserved[i][8] = 1;
  }

  // Place data bits zigzag
  const bitStream = [];
  for (const byte of codewords) {
    for (let i = 7; i >= 0; i--) bitStream.push((byte >> i) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < n; i++) {
      const r = up ? n - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!reserved[r][c]) {
          mat[r][c] = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        }
      }
    }
    up = !up;
  }

  // Mask 0 ((r + c) % 2 === 0) + Format Info (ECC M = 00, Mask 0 = 000 -> 101010000010010)
  const MASK_ID = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!reserved[r][c] && (r + c) % 2 === 0) {
        mat[r][c] ^= 1;
      }
    }
  }

  // Format bits per ECC M (00) + Mask 0 (000) con BCH + XOR 101010000010010 = 101010000010010
  const formatBits = computeFormatBits(0b00, MASK_ID);
  for (let i = 0; i <= 5; i++) mat[8][i] = (formatBits >> (14 - i)) & 1;
  mat[8][7] = (formatBits >> 8) & 1;
  mat[8][8] = (formatBits >> 7) & 1;
  mat[7][8] = (formatBits >> 6) & 1;
  for (let i = 9; i < 15; i++) mat[14 - i][8] = (formatBits >> (14 - i)) & 1;

  for (let i = 0; i < 7; i++) mat[n - 1 - i][8] = (formatBits >> (14 - i)) & 1;
  for (let i = 7; i < 15; i++) mat[8][n - 15 + i] = (formatBits >> (14 - i)) & 1;

  return mat;
}

function computeFormatBits(ecBits, maskId) {
  const data = (ecBits << 3) | maskId;
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

export function generateQrMatrix(text) {
  const { version, spec, codewords } = encodeBytes(String(text));
  return buildMatrix(version, spec, codewords);
}

export function generateQrSvg(text, sizePx = 180) {
  const mat = generateQrMatrix(text);
  const n = mat.length;
  const quiet = 2;
  const total = n + quiet * 2;
  let paths = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Badge QR Code"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths}" fill="#0f2942"/></svg>`;
}
