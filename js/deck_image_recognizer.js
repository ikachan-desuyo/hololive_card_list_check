/**
 * ホロライブOCG デッキレシピ画像認識エンジン（ブラウザ / Node.js 共通 ES Module）
 *
 * 主な機能:
 *   1. ブシロード「デッキログ」形式（PC横長9列・スマホ縦長5列等・切り抜き）の3ゾーン検出と
 *      白枠/淡色カードに強い格子フィッティング（detectDeckCardSlots）
 *   2. 面積平均（Box integration）リサンプリング + BT.601 YCbCr 特徴量抽出
 *      （card_list_update/build_card_fingerprints.py と完全互換）
 *   3. バッジマスク除外 + マルチシフト照合（ZNCC + 勾配相関 + CbCr色差 + 輝度MAE）
 *      による全3,304種（パラレル・SYエール含む）の上位5候補マッチング（matchCardSlot）
 *   4. 外部OCR不要のマルチフォント正規化テンプレート照合による枚数バッジ数字認識（1〜50）
 *      （recognizeBadgeCount）
 */

export const CARD_ASPECT = 88 / 63; // 公式カードサイズ 63mm × 88mm ≈ 1.3968

export const FINGERPRINT_DEFAULTS = {
  gridW: 12,
  gridH: 16,
  chromaW: 6,
  chromaH: 8,
  trimX: 0.025,
  trimY: 0.025,
  badgeMaskX: 0.65,
  badgeMaskY: 0.74,
};

const TEMPLATE_W = 10;
const TEMPLATE_H = 14;

// Noto Sans JP Bold (700) / Verdana Bold / Arial Bold の正規化テンプレート（10×14、4bit hex）
// [アスペクト比 w/h, 140桁hex文字列]
const DIGIT_TEMPLATE_SETS = [
  {
    '0': [0.645, '007dfd700009fffff9003ff938ff309fe000ef90cfb000bfc0ef90009fe0ff90009ff0ff90009ff0ef90009fe0cfb000bfc09fe101ef903ffa39ff3008fffff800007dfd7000'],
    '1': [0.596, '0016ef900007ffff900008eeff90000002ff90000002ff90000002ff90000002ff90000002ff90000002ff90000002ff90000002ff90000445ffa4400ffffffff00ffffffff0'],
    '2': [0.67, '04befc60006ffffff7009f945dfe10050006ff30000005ff40000007ff2000000dfc0000006ff5000003efb000001dfd100002dfe300001dff634440bffffffff0dffffffff0'],
    '3': [0.667, '029dec81003efffffd101dc65aff60020001ff90000002ff7000035cfe10003fffc200003dfffb10000005ef90000000afe0040000aff07fa437ffb08ffffffe3005befea200'],
    '4': [0.742, '00003fff500000cfff500007fcff50002ff6ff5000afc2ff5005ff32ff502ef702ff50afe446ff84effffffffe9aaaabffc9000002ff50000002ff50000002ff500000000000'],
    '5': [0.692, '06eeeeeee207fffffff208ff44444109fe0000000afc2430000bfffffd400afdbdffe20040009ff90000001ffc0000000ffc0500005ffa7fc647eff46effffff80029dfeb400'],
    '6': [0.645, '0029ddb60003efffff901dfe759e207ff3000100bfb0000000df839a8200ffcffffe30fff836ffa0ef90009fe0cf90007ff08fd0008fe02ff813ef9006fffffe20005cfea200'],
    '7': [0.663, 'eeeeeeeee0fffffffff0555556ff7000000bfc0000005fe2000000cf90000003ff4000000afe0000000efa0000003ff70000005ff50000007ff40000008ff30000009ff30000'],
    '8': [0.641, '019dfea2001dffdffe106ff301df608fd0009f807ff300af601efe63fd1002efffe2001bfadffc108fa007ff90ef50009fe0ff50007ff0cfd303dfc04fffffff4003aefea300'],
    '9': [0.652, '02aefc50002efffff7009fe318ff30ef8000df90ff70009fc0ef80009fe0bfe537fff03effffbff0029cb38fd0000000bfb0000002ff602d835dfe109fffffe30007cfeb3000'],
  },
  {
    '0': [0.802, '0000000000018dffd8100bffffffc05ffd33dff5aff7006ffacff4003ffdeff3002ffeeff3002ffecff4003ffdaff7006ffa5ffd44dff50bffffffc0018dffd8100000000000'],
    '1': [0.678, '000dff4000028fff4000efffff4000efffff4000234fff4000002fff4000002fff4000002fff4000002fff4000002fff4000002fff4000668fff9660effffffff0effffffff0'],
    '2': [0.787, '38cefec6008fffffff908fa77dfff2520002fff5000000fff4000004ffe100001dff800001cffb00002dffa10003eff900006effc66666dffffffffedffffffffe0000000000'],
    '3': [0.769, '39cefec8109fffffffd19ea779fff7410000aff8000001cff3001ddffe60001ffffc60000446dff70000007ffc7100009ffcfea77afff8ffffffffc16adffec7100000000000'],
    '4': [0.885, '000000000000001eff600001cfff60000afdff60007fb6ff6005fc16ff603fe206ff60cfc88bffa7dffffffffe78888bffa7000006ff60000006ff6000000000000000000000'],
    '5': [0.775, '7ffffffff87ffffffff87ffb6666647ff90000007ffb6651007fffffff807fedeffff7220002cffc0000005ffe7100008ffcee977afff7efffffffb06adffeb60000000000000'],
    '6': [0.802, '00000000000017cefeb002dfffffd00cffa423505ffb000000aff8adda30cfffffffe3dff502bffacff3004ffdaff6004ffc5ffd21bff80affffffd1017cffd8100000000000'],
    '7': [0.793, 'fffffffffefffffffffe899999cffd000001eff7000009ffd000003fff600000cffc000006fff400000dffb000007fff300002eff9000009ffe100002fff6000000000000000'],
    '8': [0.824, '0000000000029dffda302effffffe28ffa11aff89ff8005ff84fffb5bfd106effffd201afdcfffe39ff303bffbdff0002ffecff9118ffb4fffffffe303adffd9200000000000'],
    '9': [0.791, '007dffc6001cffffff908ffc34eff4dff4006ffafff2003ffddff6002ffe9fffa9cffd1cffffeffc0058856ff9000001dff309557dffa00efffffb100dffeb60000000000000'],
  },
  {
    '0': [0.644, '008dfd700009fffff9004ffc7cff309ff102ff90cfd000dfc0efc000cfe0ffb000cfe0ffb000cfe0efc000cfe0cfd000dfc09ff102ff904ffc7cff3009fffff900007dfd7000'],
    '1': [0.453, '000006fd0000002efd000003dffd00009ffffd0000efbbfd0000e80bfd0000200bfd0000000bfd0000000bfd0000000bfd0000000bfd0000000bfd0000000bfd0000000bfd00'],
    '2': [0.674, '007dfea3000afffffe203ffd8bffa08ff200cfe0356000afd0000001ef9000000afe2000009ff6000009ff7000009ff7000007ff7000003fffddddc09fffffffe0efffffffe0'],
    '3': [0.667, '018dfd60000bfffff8005ffa7dff108ec005ff40001006ff2000039ef9000007ffd20000058cfe30000001efb0354000bfe0cfd000efd06ffb7bff700bfffffb00018dfd8100'],
    '4': [0.729, '000004ff3000001dff300000afff300005ffff30001efcff30009fc4ff3004fe24ff302ef504ff30bfc336ff53efffffffffefffffffff233336ff53000004ff30000004ff30'],
    '5': [0.686, '04fffffff307fffffff30affddddd30dfb0000001ff93530003ffffffc306fffffffe17ff734cff80010002ffc3560000ffdcff3004ffa6ffe89eff40bffffff80007dfec500'],
    '6': [0.667, '004cfe910006fffffb002efd7aff508ff400dd60bfe0000000efc3995000ffeffffa00fffeadff70eff301dfc0cfe000afe09ff200bfc03ffd79ff8007fffffc10006cfe9100'],
    '7': [0.671, 'ffffffffe0ffffffffe0cdddddff90000009fc0000004ff3000000bfa0000004ff2000000cf90000002ff40000007fe0000000bfb0000000ef80000001ff70000003ff600000'],
    '8': [0.667, '019efd91000cfffffb005ff728ff407ff000ff605ff102ff400cfc8dfc0003efffe3002efc8cfe209fe101efa0cfb000afd0cfc000cfc08ff727ff801cfffffd10018dfe9100'],
    '9': [0.678, '019efc50001dfffff7008ff97dff30cfa002ff80df9000efb0cfc003ffc07ffdbeffd00affffefd0005993cfc0000000efa07dc003ff706ffa7eff200dfffff50001aefc4000'],
  },
];

// デコード済み数字テンプレートをキャッシュ（起動1回のみ）
let _decodedDigitTemplates = null;
function getDigitTemplates() {
  if (_decodedDigitTemplates) return _decodedDigitTemplates;
  const len = TEMPLATE_W * TEMPLATE_H;
  _decodedDigitTemplates = [];
  for (let s = 0; s < DIGIT_TEMPLATE_SETS.length; s++) {
    const set = DIGIT_TEMPLATE_SETS[s];
    for (let d = 0; d <= 9; d++) {
      const [aspect, hex] = set[String(d)];
      const vec = new Float32Array(len);
      let sum = 0;
      let normFg = 0;
      for (let i = 0; i < len; i++) {
        const v = parseInt(hex[i], 16) / 15;
        vec[i] = v;
        sum += v;
        normFg += v * v;
      }
      const mean = sum / len;
      const zm = new Float32Array(len);
      let ss = 0;
      for (let i = 0; i < len; i++) {
        const t = vec[i] - mean;
        zm[i] = t;
        ss += t * t;
      }
      const normZm = Math.sqrt(ss) || 1;
      _decodedDigitTemplates.push({
        digit: d,
        setIdx: s,
        aspect,
        vec,
        zm,
        normZm,
        sum,
        normFg,
      });
    }
  }
  return _decodedDigitTemplates;
}

// ---------- 汎用ユーティリティ ----------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clampU8(v) {
  const iv = Math.round(v);
  return iv < 0 ? 0 : iv > 255 ? 255 : iv;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length & 1 ? s[m] : (s[m - 1] + s[m]) * 0.5;
}

function base64ToUint8(b64) {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node.js フォールバック
  const buf = Buffer.from(b64, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function buildMasks(cfg) {
  const { gridW, gridH, chromaW, chromaH, trimX, trimY, badgeMaskX, badgeMaskY } = cfg;
  const spanX = 1 - 2 * trimX;
  const spanY = 1 - 2 * trimY;

  // セル右下端がバッジマスク領域 (x >= badgeMaskX && y >= badgeMaskY) に踏み込むセルを除外
  const yMask = new Uint8Array(gridW * gridH);
  const yMaskAll = new Uint8Array(gridW * gridH);
  yMaskAll.fill(1);
  for (let gy = 0; gy < gridH; gy++) {
    const yEnd = trimY + ((gy + 1) / gridH) * spanY;
    for (let gx = 0; gx < gridW; gx++) {
      const xEnd = trimX + ((gx + 1) / gridW) * spanX;
      const masked = xEnd > badgeMaskX && yEnd > badgeMaskY;
      yMask[gy * gridW + gx] = masked ? 0 : 1;
    }
  }

  const cMask = new Uint8Array(chromaW * chromaH);
  const cMaskAll = new Uint8Array(chromaW * chromaH);
  cMaskAll.fill(1);
  for (let cy = 0; cy < chromaH; cy++) {
    const yEnd = trimY + ((cy + 1) / chromaH) * spanY;
    for (let cx = 0; cx < chromaW; cx++) {
      const xEnd = trimX + ((cx + 1) / chromaW) * spanX;
      const masked = xEnd > badgeMaskX && yEnd > badgeMaskY;
      cMask[cy * chromaW + cx] = masked ? 0 : 1;
    }
  }

  const yIdxMasked = [];
  const yIdxAll = [];
  for (let i = 0; i < yMask.length; i++) {
    yIdxAll.push(i);
    if (yMask[i]) yIdxMasked.push(i);
  }
  const cIdxMasked = [];
  const cIdxAll = [];
  for (let i = 0; i < cMask.length; i++) {
    cIdxAll.push(i);
    if (cMask[i]) cIdxMasked.push(i);
  }

  // 勾配ペア（横・縦ともに両端が有効セルのペアのみ）
  const buildGradPairs = (mask) => {
    const a = [];
    const b = [];
    for (let gy = 0; gy < gridH; gy++) {
      for (let gx = 0; gx < gridW; gx++) {
        const idx = gy * gridW + gx;
        if (!mask[idx]) continue;
        if (gx + 1 < gridW && mask[idx + 1]) {
          a.push(idx);
          b.push(idx + 1);
        }
        if (gy + 1 < gridH && mask[idx + gridW]) {
          a.push(idx);
          b.push(idx + gridW);
        }
      }
    }
    return {
      a: Int16Array.from(a),
      b: Int16Array.from(b),
    };
  };

  return {
    yIdxMasked: Int16Array.from(yIdxMasked),
    yIdxAll: Int16Array.from(yIdxAll),
    cIdxMasked: Int16Array.from(cIdxMasked),
    cIdxAll: Int16Array.from(cIdxAll),
    gradMasked: buildGradPairs(yMask),
    gradAll: buildGradPairs(yMaskAll),
  };
}

function precomputeVectorStats(yBytes, yIdx, gradPairs) {
  const n = yIdx.length;
  let sum = 0;
  for (let k = 0; k < n; k++) sum += yBytes[yIdx[k]];
  const mean = sum / n;
  const zmY = new Float32Array(n);
  let ss = 0;
  for (let k = 0; k < n; k++) {
    const d = yBytes[yIdx[k]] - mean;
    zmY[k] = d;
    ss += d * d;
  }
  const normY = Math.sqrt(ss) || 1;

  const gn = gradPairs.a.length;
  const grad = new Float32Array(gn);
  let gSum = 0;
  for (let k = 0; k < gn; k++) {
    const d = yBytes[gradPairs.b[k]] - yBytes[gradPairs.a[k]];
    grad[k] = d;
    gSum += d;
  }
  const gMean = gSum / gn;
  let gss = 0;
  for (let k = 0; k < gn; k++) {
    const d = grad[k] - gMean;
    grad[k] = d;
    gss += d * d;
  }
  const normG = Math.sqrt(gss) || 1;
  return { zmY, normY, grad, normG };
}

// ---------- 特徴量辞書のロード & インデックス化 ----------

/**
 * json_file/card_fingerprints.json のパース済みオブジェクトから高速照合用インデックスを構築する。
 */
export function createFingerprintIndex(rawJson) {
  if (!rawJson || !Array.isArray(rawJson.cards)) {
    throw new Error('card_fingerprints.json の形式が不正です');
  }
  const cfg = {
    gridW: rawJson.grid?.w ?? FINGERPRINT_DEFAULTS.gridW,
    gridH: rawJson.grid?.h ?? FINGERPRINT_DEFAULTS.gridH,
    chromaW: rawJson.grid?.cw ?? FINGERPRINT_DEFAULTS.chromaW,
    chromaH: rawJson.grid?.ch ?? FINGERPRINT_DEFAULTS.chromaH,
    trimX: rawJson.trim?.x ?? FINGERPRINT_DEFAULTS.trimX,
    trimY: rawJson.trim?.y ?? FINGERPRINT_DEFAULTS.trimY,
    badgeMaskX: rawJson.badgeMask?.x ?? FINGERPRINT_DEFAULTS.badgeMaskX,
    badgeMaskY: rawJson.badgeMask?.y ?? FINGERPRINT_DEFAULTS.badgeMaskY,
  };
  const categories = rawJson.categories || ['oshi', 'main', 'cheer', 'excluded'];
  const yLen = cfg.gridW * cfg.gridH;
  const cLen = cfg.chromaW * cfg.chromaH;
  const masks = buildMasks(cfg);

  const entries = [];
  const buckets = {
    oshi: [],
    main: [],
    cheer: [],
    all: [],
  };

  for (const row of rawJson.cards) {
    const [id, number, catIdx, b64] = row;
    const bytes = base64ToUint8(b64);
    if (bytes.length !== yLen + cLen * 2) continue;
    const y = bytes.subarray(0, yLen);
    const cb = bytes.subarray(yLen, yLen + cLen);
    const cr = bytes.subarray(yLen + cLen, yLen + cLen * 2);
    const category = categories[catIdx] || 'excluded';

    const maskedStats = precomputeVectorStats(y, masks.yIdxMasked, masks.gradMasked);
    const allStats = precomputeVectorStats(y, masks.yIdxAll, masks.gradAll);

    const entry = {
      id,
      number: number || id.split('_')[0],
      catIdx,
      category,
      y,
      cb,
      cr,
      maskedStats,
      allStats,
    };
    entries.push(entry);
    if (category !== 'excluded') {
      buckets.all.push(entry);
      if (buckets[category]) buckets[category].push(entry);
    }
  }

  return {
    version: rawJson.version ?? 1,
    cfg,
    masks,
    categories,
    entries,
    buckets,
  };
}

/**
 * URL から特徴量辞書JSONを読み込み、インデックスを構築して返す。
 */
export async function loadFingerprints(url = 'json_file/card_fingerprints.json') {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`特徴量辞書の読み込みに失敗: HTTP ${res.status} (${url})`);
  }
  const raw = await res.json();
  return createFingerprintIndex(raw);
}

// ---------- 面積平均リサンプリング & 特徴量抽出 ----------

/**
 * 元画像の連続矩形 [sx0, sy0) - [sx1, sy1) を厳密な面積平均（Box integration）で
 * outW × outH の RGB Float32Array（length = outW * outH * 3）へ縮小する。
 * 透過ピクセルは白背景 (#FFFFFF) へ合成する。
 */
export function resampleBoxRGB(rgba, imgW, imgH, sx0, sy0, sx1, sy1, outW, outH) {
  const out = new Float32Array(outW * outH * 3);
  const x0 = clamp(sx0, 0, imgW);
  const y0 = clamp(sy0, 0, imgH);
  const x1 = clamp(sx1, x0 + 1e-4, imgW);
  const y1 = clamp(sy1, y0 + 1e-4, imgH);

  const cellW = (x1 - x0) / outW;
  const cellH = (y1 - y0) / outH;

  for (let gy = 0; gy < outH; gy++) {
    const v0 = y0 + gy * cellH;
    const v1 = v0 + cellH;
    const iyStart = Math.max(0, Math.floor(v0));
    const iyEnd = Math.min(imgH - 1, Math.ceil(v1) - 1);

    for (let gx = 0; gx < outW; gx++) {
      const u0 = x0 + gx * cellW;
      const u1 = u0 + cellW;
      const ixStart = Math.max(0, Math.floor(u0));
      const ixEnd = Math.min(imgW - 1, Math.ceil(u1) - 1);

      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sw = 0;

      for (let iy = iyStart; iy <= iyEnd; iy++) {
        const wy = Math.min(iy + 1, v1) - Math.max(iy, v0);
        if (wy <= 0) continue;
        const rowOff = iy * imgW * 4;
        for (let ix = ixStart; ix <= ixEnd; ix++) {
          const wx = Math.min(ix + 1, u1) - Math.max(ix, u0);
          if (wx <= 0) continue;
          const wt = wx * wy;
          const p = rowOff + ix * 4;
          const a = rgba[p + 3];
          if (a === 255) {
            sr += rgba[p] * wt;
            sg += rgba[p + 1] * wt;
            sb += rgba[p + 2] * wt;
          } else {
            const af = a / 255;
            const inv = 1 - af;
            sr += (rgba[p] * af + 255 * inv) * wt;
            sg += (rgba[p + 1] * af + 255 * inv) * wt;
            sb += (rgba[p + 2] * af + 255 * inv) * wt;
          }
          sw += wt;
        }
      }

      const o = (gy * outW + gx) * 3;
      if (sw > 0) {
        out[o] = sr / sw;
        out[o + 1] = sg / sw;
        out[o + 2] = sb / sw;
      } else {
        out[o] = 255;
        out[o + 1] = 255;
        out[o + 2] = 255;
      }
    }
  }
  return out;
}

/**
 * カード矩形 rect = { x, y, w, h } から Python 辞書と完全互換の YCbCr 特徴量を抽出する。
 */
export function extractFingerprint(imageData, rect, cfg = FINGERPRINT_DEFAULTS) {
  const { width: imgW, height: imgH, data: rgba } = imageData;
  const { gridW, gridH, chromaW, chromaH, trimX, trimY } = cfg;

  const sx0 = rect.x + rect.w * trimX;
  const sy0 = rect.y + rect.h * trimY;
  const sx1 = rect.x + rect.w * (1 - trimX);
  const sy1 = rect.y + rect.h * (1 - trimY);

  const rgb = resampleBoxRGB(rgba, imgW, imgH, sx0, sy0, sx1, sy1, gridW, gridH);
  const yLen = gridW * gridH;
  const y = new Uint8Array(yLen);
  for (let i = 0; i < yLen; i++) {
    const o = i * 3;
    y[i] = clampU8(0.299 * rgb[o] + 0.587 * rgb[o + 1] + 0.114 * rgb[o + 2]);
  }

  const cLen = chromaW * chromaH;
  const cb = new Uint8Array(cLen);
  const cr = new Uint8Array(cLen);
  const stepX = Math.max(1, Math.round(gridW / chromaW));
  const stepY = Math.max(1, Math.round(gridH / chromaH));
  const invCount = 1 / (stepX * stepY);

  for (let cy = 0; cy < chromaH; cy++) {
    for (let cx = 0; cx < chromaW; cx++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let dy = 0; dy < stepY; dy++) {
        const rowOff = (cy * stepY + dy) * gridW;
        for (let dx = 0; dx < stepX; dx++) {
          const o = (rowOff + cx * stepX + dx) * 3;
          sr += rgb[o];
          sg += rgb[o + 1];
          sb += rgb[o + 2];
        }
      }
      const mr = sr * invCount;
      const mg = sg * invCount;
      const mb = sb * invCount;
      const idx = cy * chromaW + cx;
      cb[idx] = clampU8(128 - 0.168736 * mr - 0.331264 * mg + 0.5 * mb);
      cr[idx] = clampU8(128 + 0.5 * mr - 0.418688 * mg - 0.081312 * mb);
    }
  }

  return { y, cb, cr };
}

// ---------- スロット照合（ZNCC + 勾配相関 + CbCr + 輝度） ----------

function scoreCandidate(queryFp, queryStats, entry, yIdx, cIdx) {
  const eStats = yIdx.length === entry.maskedStats.zmY.length ? entry.maskedStats : entry.allStats;
  const nY = yIdx.length;

  // 1) ZNCC(Y)
  let dotY = 0;
  let maeY = 0;
  const qZm = queryStats.zmY;
  const eZm = eStats.zmY;
  const qY = queryFp.y;
  const eY = entry.y;
  for (let k = 0; k < nY; k++) {
    dotY += qZm[k] * eZm[k];
    maeY += Math.abs(qY[yIdx[k]] - eY[yIdx[k]]);
  }
  const znccY = dotY / (queryStats.normY * eStats.normY);
  const lumaSim = 1 - Math.min(1, maeY / (nY * 128));

  // 2) 勾配相関（横・縦の一次差分）
  const qG = queryStats.grad;
  const eG = eStats.grad;
  let dotG = 0;
  for (let k = 0; k < qG.length; k++) {
    dotG += qG[k] * eG[k];
  }
  const gradCorr = dotG / (queryStats.normG * eStats.normG);

  // 3) CbCr 色差類似度（フレーム色・髪色・背景色識別）
  const nC = cIdx.length;
  let maeCbCr = 0;
  const qCb = queryFp.cb;
  const qCr = queryFp.cr;
  const eCb = entry.cb;
  const eCr = entry.cr;
  for (let k = 0; k < nC; k++) {
    const idx = cIdx[k];
    maeCbCr += Math.abs(qCb[idx] - eCb[idx]) + Math.abs(qCr[idx] - eCr[idx]);
  }
  const meanChromaDiff = maeCbCr / (nC * 2);
  const cbcrSim = 1 - Math.min(1, meanChromaDiff / 36);

  // 総合スコア [0..1] 付近（znccY/gradCorrは [-1..1]）
  const total =
    0.34 * Math.max(0, znccY) +
    0.34 * Math.max(0, gradCorr) +
    0.25 * cbcrSim +
    0.07 * lumaSim;

  return {
    score: total,
    znccY,
    gradCorr,
    cbcrSim,
    lumaSim,
  };
}

function getBucketForSection(fpIndex, section) {
  if (section === 'oshi' && fpIndex.buckets.oshi.length) return fpIndex.buckets.oshi;
  if (section === 'main' && fpIndex.buckets.main.length) return fpIndex.buckets.main;
  if (section === 'cheer' && fpIndex.buckets.cheer.length) return fpIndex.buckets.cheer;
  return fpIndex.buckets.all;
}

/**
 * 1つのカードスロットを特徴量辞書と照合し、上位候補（既定5件）を返す。
 */
export function matchCardSlot(imageData, slot, fpIndex, opts = {}) {
  const topK = opts.topK ?? 5;
  const cardMap = opts.cardMap || null;
  const section = opts.section ?? slot.section ?? 'auto';
  const useMask = opts.useBadgeMask != null ? opts.useBadgeMask : Boolean(slot.hasBadge);
  const enableMultiShift = opts.multiShift !== false;

  const { cfg, masks } = fpIndex;
  const yIdx = useMask ? masks.yIdxMasked : masks.yIdxAll;
  const cIdx = useMask ? masks.cIdxMasked : masks.cIdxAll;
  const gradPairs = useMask ? masks.gradMasked : masks.gradAll;

  const bucket = getBucketForSection(fpIndex, section);

  // 1) 中央 (0, 0) で全候補スキャン
  const centerFp = extractFingerprint(imageData, slot, cfg);
  const centerStats = precomputeVectorStats(centerFp.y, yIdx, gradPairs);

  const initial = new Array(bucket.length);
  for (let i = 0; i < bucket.length; i++) {
    const entry = bucket[i];
    const bd = scoreCandidate(centerFp, centerStats, entry, yIdx, cIdx);
    initial[i] = { entry, best: bd, dx: 0, dy: 0 };
  }
  initial.sort((a, b) => b.best.score - a.best.score);

  // 2) 上位候補に対し微小シフト照合（格子ズレ ±2% を吸収）
  const shortlistCount = Math.min(initial.length, opts.shortlist ?? 40);
  const shortlist = initial.slice(0, shortlistCount);

  if (enableMultiShift && shortlist.length > 0) {
    const shifts = [
      [-0.02, 0],
      [0.02, 0],
      [0, -0.02],
      [0, 0.02],
      [-0.03, 0],
      [0.03, 0],
      [0, -0.03],
      [0, 0.03],
    ];
    for (const [sdx, sdy] of shifts) {
      const shiftedRect = {
        x: slot.x + slot.w * sdx,
        y: slot.y + slot.h * sdy,
        w: slot.w,
        h: slot.h,
      };
      const fp = extractFingerprint(imageData, shiftedRect, cfg);
      const stats = precomputeVectorStats(fp.y, yIdx, gradPairs);
      for (let i = 0; i < shortlist.length; i++) {
        const item = shortlist[i];
        const bd = scoreCandidate(fp, stats, item.entry, yIdx, cIdx);
        if (bd.score > item.best.score) {
          item.best = bd;
          item.dx = sdx;
          item.dy = sdy;
        }
      }
    }
    shortlist.sort((a, b) => b.best.score - a.best.score);
  }

  // 別カード番号の次点とのマージンから信頼度を算出
  const topItem = shortlist[0] || null;
  let runnerUpScore = 0;
  if (topItem) {
    for (let i = 1; i < shortlist.length; i++) {
      if (shortlist[i].entry.number !== topItem.entry.number) {
        runnerUpScore = shortlist[i].best.score;
        break;
      }
    }
  }

  const calcConfidence = (score, margin) => {
    const absConf = clamp((score - 0.55) / 0.42, 0, 1);
    const marginConf = clamp(margin / 0.14, 0, 1);
    return Number(clamp(absConf * 0.65 + marginConf * 0.35, 0, 1).toFixed(3));
  };

  const candidates = shortlist.slice(0, topK).map((item, idx) => {
    const meta = cardMap ? cardMap[item.entry.id] : null;
    const margin = idx === 0 ? item.best.score - runnerUpScore : item.best.score - (topItem?.best.score ?? 0);
    return {
      id: item.entry.id,
      number: item.entry.number,
      name: meta?.name || '',
      rarity: meta?.rarity || '',
      category: item.entry.category,
      score: Number(item.best.score.toFixed(4)),
      confidence: idx === 0 ? calcConfidence(item.best.score, margin) : Number(clamp((item.best.score - 0.55) / 0.42, 0, 1).toFixed(3)),
      shift: { dx: item.dx, dy: item.dy },
      breakdown: {
        znccY: Number(item.best.znccY.toFixed(4)),
        gradCorr: Number(item.best.gradCorr.toFixed(4)),
        cbcrSim: Number(item.best.cbcrSim.toFixed(4)),
        lumaSim: Number(item.best.lumaSim.toFixed(4)),
      },
    };
  });

  const best = candidates[0] || null;
  return {
    id: best?.id || null,
    number: best?.number || null,
    name: best?.name || '',
    category: best?.category || null,
    score: best?.score ?? 0,
    confidence: best?.confidence ?? 0,
    margin: Number(((topItem?.best.score ?? 0) - runnerUpScore).toFixed(4)),
    candidates,
  };
}

// ---------- デッキログ画像 3ゾーン＆カード枠格子検出 ----------

function getPixelLuma(data, imgW, x, y) {
  const i = (y * imgW + x) * 4;
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
}

/**
 * 背景色（通常は白 #FFFFFF 付近）を画像四隅から推定する。
 */
function estimateBackground(imageData) {
  const { width: W, height: H, data } = imageData;
  const rs = [];
  const gs = [];
  const bs = [];
  const sampleBand = Math.max(2, Math.min(12, Math.floor(Math.min(W, H) * 0.02)));
  const step = Math.max(1, Math.floor(W / 60));

  for (let x = 0; x < W; x += step) {
    for (let y = 0; y < sampleBand; y += 2) {
      const i = (y * W + x) * 4;
      rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]);
      const j = ((H - 1 - y) * W + x) * 4;
      rs.push(data[j]); gs.push(data[j + 1]); bs.push(data[j + 2]);
    }
  }
  const r = median(rs);
  const g = median(gs);
  const b = median(bs);
  return { r, g, b, luma: 0.299 * r + 0.587 * g + 0.114 * b };
}

/**
 * 水平方向の濃紺区切り線（デッキログの 推し|メイン / メイン|エール 区切り）を検出する。
 */
function detectHorizontalDividers(imageData, bg) {
  const { width: W, height: H, data } = imageData;
  const rawRows = [];

  for (let y = 0; y < H; y++) {
    let navyCount = 0;
    let uniformDarkCount = 0;
    let minX = W;
    let maxX = -1;
    let prevLuma = null;
    let smoothPairs = 0;
    const rowOff = y * W * 4;

    for (let x = 0; x < W; x++) {
      const i = rowOff + x * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      const isNavy = b > r + 10 && b > g + 6 && l < 135;
      const isDarkLine = bg.luma > 200 && l < 120;
      if (isNavy) navyCount++;
      if (isDarkLine) {
        uniformDarkCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      if (isDarkLine && prevLuma !== null && Math.abs(l - prevLuma) < 18) {
        smoothPairs++;
      }
      prevLuma = isDarkLine ? l : null;
    }

    const spanOk = maxX > minX && maxX - minX + 1 >= W * 0.55;
    const isNavyRow = navyCount >= W * 0.45 && spanOk;
    const isFlatDarkRow =
      uniformDarkCount >= W * 0.65 &&
      spanOk &&
      smoothPairs >= uniformDarkCount * 0.85;

    if (isNavyRow || isFlatDarkRow) {
      // 上下いずれかに白背景の余白帯があることを確認（濃いカード行の誤検出を防止）
      const checkMarginWhite = (yy) => {
        if (yy < 0 || yy >= H) return true;
        let wcnt = 0;
        const step = Math.max(1, Math.floor((maxX - minX) / 80));
        let total = 0;
        for (let x = minX; x <= maxX; x += step) {
          const l = getPixelLuma(data, W, x, yy);
          if (l > 215) wcnt++;
          total++;
        }
        return total > 0 && wcnt / total >= 0.72;
      };
      const whiteAbove = checkMarginWhite(y - 5) || checkMarginWhite(y - 7);
      const whiteBelow = checkMarginWhite(y + 5) || checkMarginWhite(y + 7);
      if (whiteAbove || whiteBelow) {
        rawRows.push({ y, x0: minX, x1: maxX, isNavy: isNavyRow });
      }
    }
  }

  // 近接する行を1本の区切り帯にまとめる
  const bands = [];
  for (const row of rawRows) {
    const last = bands[bands.length - 1];
    if (last && row.y <= last.y1 + 4) {
      last.y1 = row.y;
      last.x0 = Math.min(last.x0, row.x0);
      last.x1 = Math.max(last.x1, row.x1);
      last.isNavy = last.isNavy || row.isNavy;
    } else {
      bands.push({ y0: row.y, y1: row.y, x0: row.x0, x1: row.x1, isNavy: row.isNavy });
    }
  }

  const maxThickness = Math.max(14, Math.round(H * 0.025));
  const filtered = bands
    .filter((b) => b.y1 - b.y0 + 1 <= maxThickness)
    .map((b) => ({
      ...b,
      yMid: (b.y0 + b.y1) * 0.5,
      thickness: b.y1 - b.y0 + 1,
    }));

  // 濃紺の正規区切り線が2本以上ある場合は、バッジ行などの非濃紺誤検出を排除
  const navyOnly = filtered.filter((b) => b.isNavy);
  if (navyOnly.length >= 2) return navyOnly;

  // 非濃紺の線は「途中が連続しているか」（バッジ行のような白隙間が挟まらないか）を厳密確認
  return filtered.filter((b) => {
    if (b.isNavy) return true;
    const y = Math.round(b.yMid);
    let dark = 0;
    const span = b.x1 - b.x0 + 1;
    for (let x = b.x0; x <= b.x1; x++) {
      if (getPixelLuma(data, W, x, y) < 125) dark++;
    }
    return span > 0 && dark / span >= 0.9;
  });
}

/**
 * ゾーン内の純黒に近い枚数バッジ連結成分を検出する。
 * 暗色イラストが左側に連結していても右端 (maxx)・下端 (maxy) は正確に保持される。
 */
function detectBadgeComponents(imageData, y0, y1) {
  const { width: W, height: H, data } = imageData;
  const ry0 = clamp(Math.floor(y0), 0, H - 1);
  const ry1 = clamp(Math.ceil(y1), ry0, H - 1);
  const zh = ry1 - ry0 + 1;
  if (zh < 16) return [];

  const isDark = new Uint8Array(W * zh);
  for (let ry = 0; ry < zh; ry++) {
    const rowOff = (ry0 + ry) * W * 4;
    const mOff = ry * W;
    for (let x = 0; x < W; x++) {
      const i = rowOff + x * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      // JPEG圧縮で純黒が浮く場合も吸収しつつ濃紺・濃色イラストを抑える
      if (l <= 52 && Math.max(r, g, b) <= 68) {
        isDark[mOff + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(W * zh);
  const minW = Math.max(10, Math.round(W * 0.012));
  const maxW = Math.max(90, Math.round(W * 0.16));
  const minH = Math.max(10, Math.round(Math.min(W, H) * 0.014));
  const maxH = Math.max(70, Math.round(Math.min(W, H) * 0.12));

  const stack = new Int32Array(Math.min(W * zh, 200000));
  const candidates = [];

  for (let ry = 0; ry < zh; ry++) {
    const mOff = ry * W;
    for (let x = 0; x < W; x++) {
      const idx = mOff + x;
      if (!isDark[idx] || visited[idx]) continue;

      // 4近傍フラッドフィル
      let sp = 0;
      stack[sp++] = idx;
      visited[idx] = 1;
      let minx = x, maxx = x, miny = ry, maxy = ry, count = 0;
      let overflow = false;

      while (sp > 0) {
        const cur = stack[--sp];
        const cy = (cur / W) | 0;
        const cx = cur - cy * W;
        count++;
        if (cx < minx) minx = cx;
        if (cx > maxx) maxx = cx;
        if (cy < miny) miny = cy;
        if (cy > maxy) maxy = cy;

        if (sp + 4 >= stack.length) {
          overflow = true;
          continue;
        }
        if (cx > 0 && isDark[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; stack[sp++] = cur - 1; }
        if (cx + 1 < W && isDark[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; stack[sp++] = cur + 1; }
        if (cy > 0 && isDark[cur - W] && !visited[cur - W]) { visited[cur - W] = 1; stack[sp++] = cur - W; }
        if (cy + 1 < zh && isDark[cur + W] && !visited[cur + W]) { visited[cur + W] = 1; stack[sp++] = cur + W; }
      }

      if (overflow) continue;
      const bw = maxx - minx + 1;
      const bh = maxy - miny + 1;
      if (bw < minW || bw > maxW || bh < minH || bh > maxH) continue;
      const aspect = bw / bh;
      if (aspect < 0.7 || aspect > 3.2) continue;
      const fill = count / (bw * bh);
      if (fill < 0.38) continue;

      // バッジ内部に白い数字ピクセルがあることを確認（かつ下端2行はしっかり黒い）
      const by0 = ry0 + miny;
      const by1 = ry0 + maxy;
      const ix0 = minx + Math.max(1, Math.floor(bw * 0.12));
      const ix1 = maxx - Math.max(1, Math.floor(bw * 0.12));
      const iy0 = by0 + Math.max(1, Math.floor(bh * 0.1));
      const iy1 = by1 - Math.max(1, Math.floor(bh * 0.1));
      let bright = 0;
      let totalIn = 0;
      for (let yy = iy0; yy <= iy1; yy++) {
        for (let xx = ix0; xx <= ix1; xx++) {
          if (getPixelLuma(data, W, xx, yy) >= 165) bright++;
          totalIn++;
        }
      }
      if (totalIn === 0) continue;
      const brightRatio = bright / totalIn;
      if (brightRatio < 0.04 || brightRatio > 0.58) continue;

      // 下端2行の黒率（暗色キャラ部分での誤検出を抑制）
      let botDark = 0;
      let botTotal = 0;
      for (let yy = Math.max(by0, by1 - 1); yy <= by1; yy++) {
        for (let xx = minx + Math.floor(bw * 0.15); xx <= maxx - Math.floor(bw * 0.1); xx++) {
          if (getPixelLuma(data, W, xx, yy) < 70) botDark++;
          botTotal++;
        }
      }
      if (botTotal === 0 || botDark / botTotal < 0.72) continue;

      // 右端外側に背景（白）または隙間があるか（背景暗画像以外は厳しめ確認）
      candidates.push({
        x0: minx,
        y0: by0,
        x1: maxx,
        y1: by1,
        w: bw,
        h: bh,
        fill,
        brightRatio,
      });
    }
  }

  return candidates;
}

/**
 * 近い座標値をクラスタリングして代表値（中央値）配列を返す。
 */
function clusterValues(values, tolerance) {
  if (!values.length) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const groups = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const g = groups[groups.length - 1];
    if (sorted[i] - g[g.length - 1] <= tolerance) {
      g.push(sorted[i]);
    } else {
      groups.push([sorted[i]]);
    }
  }
  return groups.map((g) => ({
    center: median(g),
    count: g.length,
    values: g,
  }));
}

/**
 * バッジ高さの最頻クラスタでノイズ連結成分を除去し、さらに格子整合性（同行・同列支持）で絞り込む。
 */
function filterConsistentBadges(rawBadges) {
  if (rawBadges.length < 2) return [];
  // 高さクラスタの最頻グループ（実バッジは全カードで同一高さになる）
  const hTol = Math.max(3, median(rawBadges.map((b) => b.h)) * 0.16);
  const hClusters = clusterValues(rawBadges.map((b) => b.h), hTol);
  hClusters.sort((a, b) => b.count - a.count || b.center - a.center);
  const modeH = hClusters[0].center;

  const sizeFiltered = rawBadges.filter((b) => b.h >= modeH * 0.78 && b.h <= modeH * 1.38);
  if (sizeFiltered.length < 2) return [];

  // 各候補の「同じ y1（行）」または「同じ x1（列）」に仲間がいるかを確認
  const yTol = Math.max(4, modeH * 0.22);
  const xTol = Math.max(5, modeH * 0.28);
  const aligned = sizeFiltered.filter((b) => {
    const sameRow = sizeFiltered.filter((o) => o !== b && Math.abs(o.y1 - b.y1) <= yTol).length;
    const sameCol = sizeFiltered.filter((o) => o !== b && Math.abs(o.x1 - b.x1) <= xTol).length;
    return sameRow >= 1 || sameCol >= 1;
  });
  return aligned;
}

/**
 * クラスタ重み付きで基本グリッドピッチを推定する（ノイズクラスタや欠落列/行に頑健）。
 */
function inferWeightedPitch(clusters, minPitch = 40) {
  if (clusters.length < 2) return 0;
  // 強いクラスタ（複数のカードが同じ列右端に揃っている列）を優先
  const maxCnt = Math.max(...clusters.map((c) => c.count));
  const strong = clusters.filter((c) => c.count >= Math.min(2, maxCnt));
  const use = strong.length >= 2 ? strong : clusters;

  const pairs = [];
  for (let i = 0; i < use.length; i++) {
    for (let j = i + 1; j < use.length; j++) {
      const d = use[j].center - use[i].center;
      if (d >= minPitch) {
        pairs.push({ d, w: use[i].count * use[j].count });
      }
    }
  }
  if (!pairs.length) return 0;

  // 各候補ピッチ（隣接間隔クラス）に対して、他ペアが整数倍に一致する重み合計で最良ピッチを選出
  const candSet = [];
  for (const p of pairs) {
    if (p.d <= Math.max(minPitch * 4, pairs[0].d * 2.5)) candSet.push(p.d);
  }
  let bestPitch = use[1].center - use[0].center;
  let bestScore = -1;
  for (const cand of candSet) {
    let score = 0;
    let num = 0;
    let den = 0;
    for (const p of pairs) {
      const k = Math.max(1, Math.round(p.d / cand));
      const err = Math.abs(p.d - k * cand) / cand;
      if (err <= 0.08) {
        // 小さい整数倍（特に k=1 隣接）を優遇して「倍ピッチ」より基本ピッチを選ぶ
        score += p.w / Math.sqrt(k);
        num += p.w * p.d * k;
        den += p.w * k * k;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestPitch = den > 0 ? num / den : cand;
    }
  }
  return bestPitch;
}

/**
 * 列ピッチとバッジ群からカードの実際の幅 (cardW) を推定する。
 * 隣接列間の「白い隙間」を全行平均で測定するため、白枠カードがあっても影響を受けにくい。
 */
function estimateCardWidth(imageData, colRights, rowBottoms, pitchX, bg, fallbackH) {
  const { width: W, height: H, data } = imageData;
  if (pitchX <= 0) {
    return fallbackH > 0 ? fallbackH / CARD_ASPECT : W * 0.1;
  }

  // 各列間のギャップ幅を計測
  const gapWidths = [];
  const estH = pitchX * 0.94 * CARD_ASPECT;
  const bgLuma = bg.luma;

  for (let c = 0; c + 1 < colRights.length; c++) {
    const rx = Math.round(colRights[c]);
    const nx = Math.round(colRights[c + 1]);
    if (Math.abs(nx - rx - pitchX) > pitchX * 0.18) continue;

    const searchMax = Math.min(nx - rx - 1, Math.max(10, Math.round(pitchX * 0.22)));
    const scores = [];
    for (let dx = 1; dx <= searchMax; dx++) {
      const xx = rx + dx;
      if (xx >= W) break;
      let nonBg = 0;
      let total = 0;
      for (const rb of rowBottoms) {
        const yy0 = Math.max(0, Math.round(rb - estH * 0.85));
        const yy1 = Math.min(H - 1, Math.round(rb - estH * 0.08));
        const stepY = Math.max(1, Math.floor((yy1 - yy0) / 30));
        for (let yy = yy0; yy <= yy1; yy += stepY) {
          const i = (yy * W + xx) * 4;
          const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
          if (diff > 28) nonBg++;
          total++;
        }
      }
      scores.push(total > 0 ? nonBg / total : 1);
    }
    // 非背景率が低い（純背景帯）幅を計測（1px程度のエッジハローを跨いで計測）
    if (bgLuma > 200) {
      let gap = 0;
      let started = false;
      for (const s of scores) {
        if (s < 0.25) {
          gap++;
          started = true;
        } else if (started) {
          break;
        }
      }
      if (gap >= 1 && gap <= pitchX * 0.22) gapWidths.push(gap);
    }
  }

  let cardW;
  if (gapWidths.length > 0) {
    const medGap = median(gapWidths);
    cardW = pitchX - medGap;
  } else {
    cardW = pitchX * 0.945;
  }
  return clamp(cardW, pitchX * 0.84, pitchX * 0.99);
}

/**
 * 1行ぶんのカード上端 Y を複数列の非背景投影で精密化し、標準比率 cardW * 88/63 にスナップする。
 */
function refineRowTop(imageData, rowBottom, colRights, cardW, bg, minY = 0) {
  const { width: W, height: H, data } = imageData;
  const aspectH = cardW * CARD_ASPECT;
  const estTop = rowBottom - aspectH;
  const yStart = Math.max(Math.floor(minY) + 1, Math.floor(estTop - aspectH * 0.08));
  const yEnd = Math.min(H - 1, Math.ceil(estTop + aspectH * 0.08));

  const rowFracs = [];
  for (let y = yStart; y <= yEnd; y++) {
    let nonBg = 0;
    let total = 0;
    for (const cr of colRights) {
      const x0 = Math.max(0, Math.round(cr - cardW * 0.92));
      const x1 = Math.min(W - 1, Math.round(cr - cardW * 0.08));
      const step = Math.max(1, Math.floor((x1 - x0) / 14));
      for (let x = x0; x <= x1; x += step) {
        const i = (y * W + x) * 4;
        const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
        if (diff > 32) nonBg++;
        total++;
      }
    }
    rowFracs.push(total > 0 ? nonBg / total : 0);
  }

  let bestTop = estTop;
  let bestHit = 0;
  // 区切り線直下の1px JPEGリンギング等を避けるため、3行連続でカード領域が続く開始Yを採用
  for (let i = 0; i + 2 < rowFracs.length; i++) {
    if (rowFracs[i] >= 0.2 && rowFracs[i + 1] >= 0.25 && rowFracs[i + 2] >= 0.3) {
      bestTop = yStart + i;
      bestHit = rowFracs[i + 2];
      break;
    }
  }

  // 検出上端が標準比率と ±5% 以内なら採用（外れている場合は標準比率を優先）
  if (bestHit >= 0.3 && Math.abs(bestTop - estTop) <= aspectH * 0.05) {
    return bestTop;
  }
  return estTop;
}

/**
 * カード矩形が実際にカードで埋まっているか（空白セルでないか）を判定する。
 * 白枠サポートカード・OUR・白エールでも十分な色差/輝度差を持つため高精度に区別できる。
 */
function measureSlotOccupancy(imageData, rect, bg) {
  const { width: W, height: H, data } = imageData;
  const x0 = clamp(Math.floor(rect.x + rect.w * 0.05), 0, W - 1);
  const x1 = clamp(Math.ceil(rect.x + rect.w * 0.95), x0, W - 1);
  const y0 = clamp(Math.floor(rect.y + rect.h * 0.05), 0, H - 1);
  const y1 = clamp(Math.ceil(rect.y + rect.h * 0.95), y0, H - 1);
  const stepX = Math.max(1, Math.floor((x1 - x0) / 24));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 32));

  let nonBg = 0;
  let total = 0;
  for (let y = y0; y <= y1; y += stepY) {
    for (let x = x0; x <= x1; x += stepX) {
      const i = (y * W + x) * 4;
      const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
      if (diff > 24) nonBg++;
      total++;
    }
  }
  return total > 0 ? nonBg / total : 0;
}

/**
 * 指定カード右下コーナーに黒い枚数バッジが存在するかを確認し、クリーンな badgeRect を返す。
 */
function checkAndBuildBadgeRect(imageData, cardRect, medBadgeW, medBadgeH, anchorRight = null, anchorBottom = null) {
  const { width: W, height: H, data } = imageData;
  const bx1 = clamp(Math.round(anchorRight != null ? anchorRight : cardRect.x + cardRect.w - 1), 0, W - 1);
  const by1 = clamp(Math.round(anchorBottom != null ? anchorBottom : cardRect.y + cardRect.h - 1), 0, H - 1);

  const bw = Math.round(medBadgeW || cardRect.w * 0.27);
  const bh = Math.round(medBadgeH || cardRect.h * 0.16);
  const bx0 = clamp(bx1 - bw + 1, 0, bx1);
  const by0 = clamp(by1 - bh + 1, 0, by1);

  // 上端・下端それぞれにしっかりした黒縁行があることを確認
  // （低解像度・重JPEG圧縮で「2」の下バーが by1-2 に迫っても、外周1pxのハローがあっても安定検出）
  const rowDarkFrac = (yy, thresh) => {
    let d = 0, t = 0;
    const xStart = bx0 + Math.floor(bw * 0.12);
    const xEnd = Math.max(xStart, bx1 - 1);
    for (let x = xStart; x <= xEnd; x++) {
      if (getPixelLuma(data, W, x, yy) < thresh) d++;
      t++;
    }
    return t > 0 ? d / t : 0;
  };
  let bestDarkBot = 0;
  for (let y = Math.max(by0, by1 - 2); y <= by1; y++) {
    bestDarkBot = Math.max(bestDarkBot, rowDarkFrac(y, 88));
  }
  let bestDarkTop = 0;
  for (let y = by0; y <= Math.min(by1, by0 + 2); y++) {
    bestDarkTop = Math.max(bestDarkTop, rowDarkFrac(y, 92));
  }
  let darkRight = 0, totalRight = 0;
  for (let y = by0 + 1; y <= Math.max(by0 + 1, by1 - 1); y++) {
    const x = Math.max(bx0, bx1 - 1);
    if (getPixelLuma(data, W, x, y) < 88) darkRight++;
    totalRight++;
  }
  let brightIn = 0, totalIn = 0;
  for (let y = by0 + Math.floor(bh * 0.15); y <= by1 - Math.floor(bh * 0.15); y++) {
    for (let x = bx0 + Math.floor(bw * 0.12); x <= bx1 - Math.floor(bw * 0.12); x++) {
      if (getPixelLuma(data, W, x, y) >= 165) brightIn++;
      totalIn++;
    }
  }
  const hasBadge =
    bestDarkBot >= 0.78 &&
    bestDarkTop >= 0.72 &&
    totalRight > 0 &&
    darkRight / totalRight >= 0.7 &&
    totalIn > 0 &&
    brightIn / totalIn >= 0.03;

  // 2桁数字などでバッジが左に広い場合に拡張探索（最大カード幅48%まで）
  let extX0 = bx0;
  if (hasBadge) {
    const maxLeft = clamp(Math.round(cardRect.x + cardRect.w * 0.5), 0, bx0);
    // 左方向に「上端・下端とも黒」が途切れる位置まで確認（ただし背景黒カードは過度に広げない）
    let streak = 0;
    let lastValidX0 = bx0;
    for (let x = bx0 - 1; x >= maxLeft; x--) {
      const topL = getPixelLuma(data, W, x, Math.min(by1, by0 + 2));
      const botL = getPixelLuma(data, W, x, Math.max(by0, by1 - 2));
      if (topL < 68 && botL < 68) {
        lastValidX0 = x;
        streak++;
      } else {
        break;
      }
    }
    // 拡張領域に実際に白文字ピクセルが存在する場合のみ左へ拡張
    if (streak >= 2) {
      let hasLeftWhite = false;
      for (let x = lastValidX0; x < bx0; x++) {
        for (let y = by0 + Math.floor(bh * 0.18); y <= by1 - Math.floor(bh * 0.18); y++) {
          if (getPixelLuma(data, W, x, y) > 165) {
            hasLeftWhite = true;
            break;
          }
        }
        if (hasLeftWhite) break;
      }
      if (hasLeftWhite) extX0 = lastValidX0;
    }
  }

  return {
    hasBadge,
    badgeRect: {
      x: extX0,
      y: by0,
      w: bx1 - extX0 + 1,
      h: by1 - by0 + 1,
      anchorRight: bx1,
      anchorBottom: by1,
    },
  };
}

/**
 * 推しゾーンなどバッジが無い領域のカード枠を検出する。
 * 淡色 OUR カード・白枠カードでもカード幅・高さの事前知識を使って正確にスライディング検出する。
 */
function detectUnbadgedZoneCards(imageData, y0, y1, refCardW, refCardH, refCol0X, bg) {
  const { width: W, height: H, data } = imageData;
  const ry0 = clamp(Math.floor(y0), 0, H - 1);
  const ry1 = clamp(Math.ceil(y1), ry0, H - 1);
  const zh = ry1 - ry0 + 1;
  if (zh < 40) return [];

  // 行ごとの非背景ピクセル数を算出し、ヘッダーロゴ帯を除外してカード帯を探す
  const rowCounts = new Int32Array(zh);
  for (let ry = 0; ry < zh; ry++) {
    const rowOff = (ry0 + ry) * W * 4;
    let cnt = 0;
    for (let x = 0; x < W; x++) {
      const i = rowOff + x * 4;
      const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
      if (diff > 18) cnt++;
    }
    rowCounts[ry] = cnt;
  }

  const minRowPx = Math.max(8, Math.round(W * 0.01));
  const yGroups = [];
  let inSeg = false;
  let segStart = 0;
  for (let ry = 0; ry < zh; ry++) {
    if (rowCounts[ry] >= minRowPx && !inSeg) {
      segStart = ry;
      inSeg = true;
    } else if (rowCounts[ry] < minRowPx && inSeg) {
      // 1-2pxの薄い隙間は無視して結合
      if (ry + 3 < zh && (rowCounts[ry + 1] >= minRowPx || rowCounts[ry + 2] >= minRowPx)) {
        continue;
      }
      yGroups.push([ry0 + segStart, ry0 + ry - 1]);
      inSeg = false;
    }
  }
  if (inSeg) yGroups.push([ry0 + segStart, ry1]);

  if (!yGroups.length) return [];

  // 参照カード高さ refCardH が既知の場合、それに最も近い（かつ区切り線に近い下側）帯を選ぶ
  let chosenBand = null;
  if (refCardH > 20) {
    const matched = yGroups.filter(([a, b]) => {
      const gh = b - a + 1;
      return gh >= refCardH * 0.65 && gh <= refCardH * 1.45;
    });
    chosenBand = matched.length ? matched[matched.length - 1] : yGroups[yGroups.length - 1];
  } else {
    chosenBand = yGroups.reduce((best, g) => ((g[1] - g[0]) > (best[1] - best[0]) ? g : best), yGroups[0]);
  }

  const [bandY0, bandY1] = chosenBand;
  const bandH = bandY1 - bandY0 + 1;

  // 列プロファイルでカードX区間を抽出
  const colCounts = new Int32Array(W);
  for (let x = 0; x < W; x++) {
    let cnt = 0;
    for (let y = bandY0; y <= bandY1; y++) {
      const i = (y * W + x) * 4;
      const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
      if (diff > 18) cnt++;
    }
    colCounts[x] = cnt;
  }

  const minColPx = Math.max(6, Math.round(bandH * 0.08));
  const xSegs = [];
  let inX = false;
  let xs = 0;
  for (let x = 0; x < W; x++) {
    if (colCounts[x] >= minColPx && !inX) {
      xs = x;
      inX = true;
    } else if (colCounts[x] < minColPx && inX) {
      if (x + 2 < W && colCounts[x + 1] >= minColPx) continue;
      if (x - xs >= Math.max(20, (refCardW || 40) * 0.5)) {
        xSegs.push([xs, x - 1]);
      }
      inX = false;
    }
  }
  if (inX && W - xs >= Math.max(20, (refCardW || 40) * 0.5)) {
    xSegs.push([xs, W - 1]);
  }

  if (!xSegs.length && refCol0X != null && refCardW > 0) {
    xSegs.push([Math.round(refCol0X), Math.round(refCol0X + refCardW)]);
  }

  const slots = [];
  for (let idx = 0; idx < xSegs.length; idx++) {
    let [sx0, sx1] = xSegs[idx];
    const sw = sx1 - sx0 + 1;
    let cx = sx0;
    let cw = refCardW > 0 && Math.abs(sw - refCardW) <= refCardW * 0.14 ? refCardW : sw;
    // 参照列0と近い場合は左端を微補正して淡色カードの縁欠けを防止
    if (idx === 0 && refCol0X != null && refCardW > 0 && Math.abs(sx0 - refCol0X) <= refCardW * 0.12) {
      cx = refCol0X;
      cw = refCardW;
    } else if (refCardW > 0 && sw < refCardW * 0.96) {
      // 中央揃えで微調整
      const center = (sx0 + sx1) * 0.5;
      cx = center - refCardW * 0.5;
      cw = refCardW;
    }

    const ch = refCardH > 0 ? refCardH : cw * CARD_ASPECT;
    // 淡色OUR推しカードは上端が白背景に溶け込むことがあるため、
    // bandY1（下端）を基準に ch 分を上へ取るか、bandY0..bandY1 中央揃えと整合を取る
    let cy;
    if (bandH <= ch * 1.06 && bandH >= ch * 0.85) {
      // 上端が欠けやすいので下端寄り・エネルギー最大位置へ
      cy = bandY1 - ch;
      if (cy < ry0) cy = bandY0;
    } else {
      cy = bandY0 + (bandH - ch) * 0.5;
    }

    // 淡色カードの微ズレ補正: 下端がほぼ正確なので +0..-4px 内で上端エッジが合う位置を探索
    const rect = {
      x: clamp(cx, 0, Math.max(0, W - cw)),
      y: clamp(cy, ry0, Math.max(ry0, ry1 - ch)),
      w: Math.min(cw, W),
      h: Math.min(ch, H),
    };
    if (measureSlotOccupancy(imageData, rect, bg) >= 0.08) {
      slots.push({
        row: 0,
        col: idx,
        ...rect,
        hasBadge: false,
        badgeRect: null,
      });
    }
  }

  return slots;
}

/**
 * 区切り線なし＆バッジなしの汎用グリッド画像用フォールバック検出。
 */
function detectGenericGridSlots(imageData, bg) {
  const { width: W, height: H, data } = imageData;
  const rowCounts = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    const rowOff = y * W * 4;
    let cnt = 0;
    for (let x = 0; x < W; x++) {
      const i = rowOff + x * 4;
      const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
      if (diff > 22) cnt++;
    }
    rowCounts[y] = cnt;
  }

  const minRow = Math.max(12, Math.round(W * 0.03));
  const rowBands = [];
  let inR = false, rs = 0;
  for (let y = 0; y < H; y++) {
    if (rowCounts[y] >= minRow && !inR) { rs = y; inR = true; }
    else if (rowCounts[y] < minRow && inR) {
      if (y + 3 < H && rowCounts[y + 1] >= minRow) continue;
      if (y - rs >= 30) rowBands.push([rs, y - 1]);
      inR = false;
    }
  }
  if (inR && H - rs >= 30) rowBands.push([rs, H - 1]);

  const slots = [];
  for (let r = 0; r < rowBands.length; r++) {
    const [ry0, ry1] = rowBands[r];
    const rh = ry1 - ry0 + 1;
    const colCounts = new Int32Array(W);
    for (let x = 0; x < W; x++) {
      let cnt = 0;
      for (let y = ry0; y <= ry1; y++) {
        const i = (y * W + x) * 4;
        const diff = Math.abs(data[i] - bg.r) + Math.abs(data[i + 1] - bg.g) + Math.abs(data[i + 2] - bg.b);
        if (diff > 22) cnt++;
      }
      colCounts[x] = cnt;
    }
    const minCol = Math.max(8, Math.round(rh * 0.08));
    const estW = rh / CARD_ASPECT;
    const xSegs = [];
    let inX = false, xs = 0;
    for (let x = 0; x < W; x++) {
      if (colCounts[x] >= minCol && !inX) { xs = x; inX = true; }
      else if (colCounts[x] < minCol && inX) {
        if (x + 2 < W && colCounts[x + 1] >= minCol) continue;
        if (x - xs >= estW * 0.55) xSegs.push([xs, x - 1]);
        inX = false;
      }
    }
    if (inX && W - xs >= estW * 0.55) xSegs.push([xs, W - 1]);

    let colIdx = 0;
    for (const [sx0, sx1] of xSegs) {
      const sw = sx1 - sx0 + 1;
      const nCards = Math.max(1, Math.round(sw / estW));
      if (nCards > 1 && Math.abs(sw / nCards - estW) < estW * 0.28) {
        const cw = sw / nCards;
        for (let k = 0; k < nCards; k++) {
          const rect = { x: sx0 + k * cw, y: ry0, w: cw, h: rh };
          if (measureSlotOccupancy(imageData, rect, bg) >= 0.1) {
            slots.push({ section: 'auto', row: r, col: colIdx++, ...rect, hasBadge: false, badgeRect: null });
          }
        }
      } else {
        const rect = { x: sx0, y: ry0, w: sw, h: rh };
        if (measureSlotOccupancy(imageData, rect, bg) >= 0.1) {
          slots.push({ section: 'auto', row: r, col: colIdx++, ...rect, hasBadge: false, badgeRect: null });
        }
      }
    }
  }
  return slots;
}

/**
 * デッキ画像全体から 推し / メイン / エール の3ゾーンと全カードスロット矩形を検出する。
 */
export function detectDeckCardSlots(imageData, opts = {}) {
  const { width: W, height: H } = imageData;
  const bg = estimateBackground(imageData);
  let dividers = detectHorizontalDividers(imageData, bg);

  // 3本以上ある場合、最上部ヘッダー装飾線・最下部フッター線を除外して主要2本を採用
  if (dividers.length > 2) {
    dividers = dividers.filter((d) => d.yMid > H * 0.08 && d.yMid < H * 0.96);
    if (dividers.length > 2) {
      // 最下部2本がメイン/エール区切りであることが多い
      dividers = dividers.slice(-2);
    }
  }

  // ゾーン境界を構築
  let zones;
  let mode;
  if (dividers.length === 2) {
    mode = 'decklog-3zone';
    zones = [
      { section: 'oshi', y0: 0, y1: dividers[0].y0 - 1 },
      { section: 'main', y0: dividers[0].y1 + 1, y1: dividers[1].y0 - 1 },
      { section: 'cheer', y0: dividers[1].y1 + 1, y1: H - 1 },
    ];
  } else if (dividers.length === 1) {
    mode = 'decklog-2zone';
    zones = [
      { section: 'auto_top', y0: 0, y1: dividers[0].y0 - 1 },
      { section: 'auto_bottom', y0: dividers[0].y1 + 1, y1: H - 1 },
    ];
  } else {
    mode = 'grid-no-dividers';
    zones = [{ section: 'auto', y0: 0, y1: H - 1 }];
  }

  // 各ゾーンの黒バッジ候補を収集し、高さ最頻値＋行/列整列性でイラスト内暗部ノイズを除去
  const rawZoneBadges = zones.map((z) => detectBadgeComponents(imageData, z.y0, z.y1));
  const consistentSet = new Set(filterConsistentBadges(rawZoneBadges.flat()));
  const zoneBadges = rawZoneBadges.map((arr) => arr.filter((b) => consistentSet.has(b)));
  const allBadges = zoneBadges.flat();

  // バッジが見つからない場合は汎用グリッド検出へフォールバック
  if (allBadges.length === 0) {
    const slots = detectGenericGridSlots(imageData, bg);
    return {
      width: W,
      height: H,
      mode: 'grid-no-badges',
      columns: slots.reduce((m, s) => Math.max(m, s.col + 1), 0),
      cardSize: slots.length ? { w: median(slots.map((s) => s.w)), h: median(slots.map((s) => s.h)) } : null,
      dividers,
      slots,
    };
  }

  // 全ゾーンのバッジ右端・サイズから共通グリッド格子を推定
  // 外れ値（暗色イラスト連結で極端に横長になった幅など）を中央値ベースで除外
  const medBadgeH = median(allBadges.map((b) => b.h));
  const normalWidthBadges = allBadges.filter((b) => b.w <= medBadgeH * 1.48);
  const medBadgeW = median((normalWidthBadges.length ? normalWidthBadges : allBadges).map((b) => b.w));

  const xClusterTol = Math.max(8, medBadgeH * 0.45);
  const allColClusters = clusterValues(allBadges.map((b) => b.x1), xClusterTol);
  // 1件だけの孤立列で他の行と全く整列しない外れ値を除外
  const maxColCnt = Math.max(...allColClusters.map((c) => c.count));
  const yRowTolGlobal = Math.max(6, medBadgeH * 0.35);
  const colClusters = allColClusters.filter((cl) => {
    if (cl.count >= 2 || maxColCnt <= 1) return true;
    // 1件だけの列は、そのバッジが他カードの行(y1)と厳密に一致している場合のみ残す
    const xVal = cl.center;
    const b = allBadges.find((bb) => Math.abs(bb.x1 - xVal) <= xClusterTol);
    if (!b) return false;
    return allBadges.filter((o) => o !== b && Math.abs(o.y1 - b.y1) <= yRowTolGlobal).length >= 1;
  });

  const minPitchX = Math.max(40, medBadgeW * 2.15, medBadgeH * 2.5);
  const pitchX = inferWeightedPitch(colClusters, minPitchX);

  // 推定ピッチと矛盾する孤立ノイズ列（実列間の途中にある暗部パッチ）を除去して格子構築
  let colRights = colClusters.map((c) => c.center);
  if (pitchX > 0 && colClusters.length >= 2) {
    // 最も支持数の多いクラスタを位相アンカーにする
    const anchor = colClusters.reduce((best, cl) => (cl.count > best.count ? cl : best), colClusters[0]);
    const aligned = colClusters.filter((cl) => {
      const k = Math.round((cl.center - anchor.center) / pitchX);
      return Math.abs(cl.center - (anchor.center + k * pitchX)) <= pitchX * 0.14;
    });
    const xStart = aligned[0].center;
    const xEnd = aligned[aligned.length - 1].center;
    const nCols = Math.max(1, Math.round((xEnd - xStart) / pitchX) + 1);
    const refined = [];
    for (let c = 0; c < nCols; c++) {
      const expected = xStart + c * pitchX;
      const hit = aligned.find((cl) => Math.abs(cl.center - expected) <= pitchX * 0.14);
      refined.push(hit ? hit.center : expected);
    }
    colRights = refined;
  }

  // 全ゾーンの行下端を収集してカード幅を推定
  const allRowBottoms = [];
  const zoneRows = zoneBadges.map((badges) => {
    if (!badges.length) return [];
    // 列格子に一致するバッジのみで各行の y1 を確定（行間ノイズを完全除去）
    const onGrid = pitchX > 0
      ? badges.filter((b) => colRights.some((cr) => Math.abs(b.x1 - cr) <= Math.max(10, pitchX * 0.12)))
      : badges;
    const src = onGrid.length ? onGrid : badges;
    const yTol = Math.max(8, medBadgeH * 0.5);
    const rc = clusterValues(src.map((b) => b.y1), yTol);
    const centers = rc.map((c) => c.center);
    allRowBottoms.push(...centers);
    return centers;
  });

  const cardW = estimateCardWidth(
    imageData,
    colRights,
    allRowBottoms,
    pitchX,
    bg,
    medBadgeH / 0.158
  );
  const cardH = cardW * CARD_ASPECT;
  const col0X = colRights.length ? colRights[0] - cardW : null;

  // 2ゾーン画像のセクション推測（上段にバッジ無し→推し+メイン、両方バッジあり→メイン+エール）
  if (mode === 'decklog-2zone') {
    if (zoneBadges[0].length === 0 && zoneBadges[1].length > 0) {
      zones[0].section = 'oshi';
      zones[1].section = 'main';
    } else if (zoneRows[0].length >= 1 && zoneRows[1].length === 1 && zoneBadges[0].length >= zoneBadges[1].length) {
      zones[0].section = 'main';
      zones[1].section = 'cheer';
    } else {
      zones[0].section = 'auto';
      zones[1].section = 'auto';
    }
  }

  // 各ゾーンの全スロットを生成
  const slots = [];
  for (let zi = 0; zi < zones.length; zi++) {
    const z = zones[zi];
    const badges = zoneBadges[zi];
    const rowBottoms = zoneRows[zi];

    if (badges.length === 0) {
      // 推しゾーン（またはバッジ無しゾーン）
      const unbadged = detectUnbadgedZoneCards(imageData, z.y0, z.y1, cardW, cardH, col0X, bg);
      for (const s of unbadged) {
        slots.push({
          section: z.section === 'auto' ? 'auto' : z.section,
          ...s,
        });
      }
      continue;
    }

    // バッジありゾーン: 格子 × 全行を走査してカード有無を判定
    for (let r = 0; r < rowBottoms.length; r++) {
      const rb = rowBottoms[r];
      const minY = r === 0 ? z.y0 : rowBottoms[r - 1] + 1;
      const topY = refineRowTop(imageData, rb, colRights, cardW, bg, minY);
      const actualH = clamp(rb - topY + 1, cardH * 0.92, cardH * 1.08);
      for (let c = 0; c < colRights.length; c++) {
        const cr = colRights[c];
        const rect = {
          x: clamp(cr - cardW + 1, 0, Math.max(0, W - cardW)),
          y: clamp(rb - actualH + 1, z.y0, Math.max(z.y0, H - actualH)),
          w: Math.min(cardW, W),
          h: Math.min(actualH, H),
        };
        const occ = measureSlotOccupancy(imageData, rect, bg);
        const badgeInfo = checkAndBuildBadgeRect(imageData, rect, medBadgeW, medBadgeH, cr, rb);
        // バッジがある、または非背景占有率が十分高い場合はカードスロットと認定
        if (badgeInfo.hasBadge || occ >= 0.22) {
          slots.push({
            section: z.section,
            row: r,
            col: c,
            ...rect,
            hasBadge: badgeInfo.hasBadge,
            badgeRect: badgeInfo.hasBadge ? badgeInfo.badgeRect : null,
          });
        }
      }
    }

    // バッジが抜けた「隠し行」（たとえば 0 バッジ行が上に混ざっている切り抜き画像）対策
    if (mode === 'grid-no-dividers' && rowBottoms.length > 0) {
      const firstRowTop = rowBottoms[0] - cardH;
      if (firstRowTop - z.y0 >= cardH * 0.85) {
        const extra = detectUnbadgedZoneCards(imageData, z.y0, firstRowTop - 4, cardW, cardH, col0X, bg);
        for (const s of extra) {
          slots.unshift({ section: 'auto', ...s, row: -1 });
        }
      }
    }
  }

  return {
    width: W,
    height: H,
    mode,
    columns: colRights.length,
    cardSize: { w: Number(cardW.toFixed(2)), h: Number(cardH.toFixed(2)) },
    pitchX: Number(pitchX.toFixed(2)),
    badgeSize: { w: Number(medBadgeW.toFixed(2)), h: Number(medBadgeH.toFixed(2)) },
    dividers,
    slots,
  };
}

// ---------- 枚数バッジ数字認識（外部OCR不要・マルチテンプレート） ----------

function fitGlyphToTemplate(normGrid, gw, gh, x0, y0, x1, y1) {
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const aspect = cw / Math.max(1, ch);
  const scale = Math.min(TEMPLATE_W / cw, TEMPLATE_H / ch);
  const nw = Math.max(1, Math.round(cw * scale));
  const nh = Math.max(1, Math.round(ch * scale));
  const ox = (TEMPLATE_W - nw) * 0.5;
  const oy = (TEMPLATE_H - nh) * 0.5;

  const out = new Float32Array(TEMPLATE_W * TEMPLATE_H);
  // 面積平均でリサンプリングしつつ中央配置
  for (let ty = 0; ty < TEMPLATE_H; ty++) {
    const fy0 = ty - oy;
    const fy1 = fy0 + 1;
    if (fy1 <= 0 || fy0 >= nh) continue;
    const sy0 = y0 + (Math.max(0, fy0) / nh) * ch;
    const sy1 = y0 + (Math.min(nh, fy1) / nh) * ch;
    const iy0 = Math.max(y0, Math.floor(sy0));
    const iy1 = Math.min(y1, Math.ceil(sy1) - 1);

    for (let tx = 0; tx < TEMPLATE_W; tx++) {
      const fx0 = tx - ox;
      const fx1 = fx0 + 1;
      if (fx1 <= 0 || fx0 >= nw) continue;
      const sx0 = x0 + (Math.max(0, fx0) / nw) * cw;
      const sx1 = x0 + (Math.min(nw, fx1) / nw) * cw;
      const ix0 = Math.max(x0, Math.floor(sx0));
      const ix1 = Math.min(x1, Math.ceil(sx1) - 1);

      let s = 0;
      let wt = 0;
      for (let iy = iy0; iy <= iy1; iy++) {
        const wy = Math.min(iy + 1, sy1) - Math.max(iy, sy0);
        if (wy <= 0) continue;
        for (let ix = ix0; ix <= ix1; ix++) {
          const wx = Math.min(ix + 1, sx1) - Math.max(ix, sx0);
          if (wx <= 0) continue;
          const w = wx * wy;
          s += normGrid[iy * gw + ix] * w;
          wt += w;
        }
      }
      out[ty * TEMPLATE_W + tx] = wt > 0 ? s / wt : 0;
    }
  }
  return { vec: out, aspect };
}

function classifySingleDigit(normGrid, gw, gh, box) {
  const templates = getDigitTemplates();
  const { vec, aspect } = fitGlyphToTemplate(normGrid, gw, gh, box.x0, box.y0, box.x1, box.y1);
  const len = vec.length;

  let sum = 0;
  let normFg = 0;
  for (let i = 0; i < len; i++) {
    sum += vec[i];
    normFg += vec[i] * vec[i];
  }
  const mean = sum / len;
  const zm = new Float32Array(len);
  let ss = 0;
  for (let i = 0; i < len; i++) {
    const t = vec[i] - mean;
    zm[i] = t;
    ss += t * t;
  }
  const normZm = Math.sqrt(ss) || 1;

  // 各数字ごとに最高スコアのフォントテンプレートを採用
  const bestByDigit = new Float32Array(10).fill(-999);
  for (const tmpl of templates) {
    let dotZm = 0;
    let dotFg = 0;
    for (let i = 0; i < len; i++) {
      dotZm += zm[i] * tmpl.zm[i];
      dotFg += vec[i] * tmpl.vec[i];
    }
    const zncc = dotZm / (normZm * tmpl.normZm);
    const dice = (2 * dotFg) / (normFg + tmpl.normFg + 1e-6);
    const aspectPenalty = Math.min(0.28, Math.abs(aspect - tmpl.aspect) * 0.45);
    const score = 0.62 * zncc + 0.38 * dice - aspectPenalty;
    if (score > bestByDigit[tmpl.digit]) {
      bestByDigit[tmpl.digit] = score;
    }
  }

  let bestDigit = 0;
  let bestScore = -999;
  let secondScore = -999;
  for (let d = 0; d <= 9; d++) {
    if (bestByDigit[d] > bestScore) {
      secondScore = bestScore;
      bestScore = bestByDigit[d];
      bestDigit = d;
    } else if (bestByDigit[d] > secondScore) {
      secondScore = bestByDigit[d];
    }
  }
  return {
    digit: bestDigit,
    score: bestScore,
    margin: bestScore - secondScore,
    aspect,
  };
}

/**
 * 右下の黒バッジ矩形から白文字の1桁〜2桁の枚数（1〜50）を認識する。
 * バッジが無い場合は count=1, confidence=1 を返す。
 */
export function recognizeBadgeCount(imageData, badgeRect, slotRect = null, opts = {}) {
  if (!badgeRect) {
    return { count: 1, confidence: 1, raw: '', digits: [] };
  }
  const { width: W, height: H, data } = imageData;

  // 外周の枠線・カード縁ノイズを落とすため数ピクセル内側をROIとする
  const insetX = Math.max(1, Math.round(badgeRect.w * 0.06));
  const insetY = Math.max(1, Math.round(badgeRect.h * 0.08));
  const rx0 = clamp(Math.floor(badgeRect.x + insetX), 0, W - 1);
  const ry0 = clamp(Math.floor(badgeRect.y + insetY), 0, H - 1);
  const rx1 = clamp(Math.ceil(badgeRect.x + badgeRect.w - 1 - insetX), rx0, W - 1);
  const ry1 = clamp(Math.ceil(badgeRect.y + badgeRect.h - 1 - insetY), ry0, H - 1);
  const gw = rx1 - rx0 + 1;
  const gh = ry1 - ry0 + 1;
  if (gw < 6 || gh < 6) {
    return { count: 1, confidence: 0, raw: '', digits: [] };
  }

  const luma = new Float32Array(gw * gh);
  const sorted = [];
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const l = getPixelLuma(data, W, rx0 + x, ry0 + y);
      luma[y * gw + x] = l;
      sorted.push(l);
    }
  }
  sorted.sort((a, b) => a - b);
  const bgBlack = sorted[Math.floor(sorted.length * 0.15)];
  const fgPeak = sorted[Math.floor(sorted.length * 0.97)];
  if (fgPeak - bgBlack < 60) {
    return { count: 1, confidence: 0, raw: '', digits: [] };
  }

  const span = Math.max(60, fgPeak - bgBlack);
  const norm = new Float32Array(gw * gh);
  const bin = new Uint8Array(gw * gh);
  for (let i = 0; i < luma.length; i++) {
    const v = clamp((luma[i] - bgBlack) / span, 0, 1);
    norm[i] = v;
    if (v >= 0.42) bin[i] = 1;
  }

  // 連結成分を抽出し、ノイズ・外周接壌成分（「×」マークや上端白線など）を除外
  const visited = new Uint8Array(gw * gh);
  const comps = [];
  const stack = [];
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = y * gw + x;
      if (!bin[idx] || visited[idx]) continue;
      stack.length = 0;
      stack.push(idx);
      visited[idx] = 1;
      let minx = x, maxx = x, miny = y, maxy = y, cnt = 0;
      while (stack.length) {
        const cur = stack.pop();
        const cy = (cur / gw) | 0;
        const cx = cur - cy * gw;
        cnt++;
        if (cx < minx) minx = cx;
        if (cx > maxx) maxx = cx;
        if (cy < miny) miny = cy;
        if (cy > maxy) maxy = cy;
        if (cx > 0 && bin[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; stack.push(cur - 1); }
        if (cx + 1 < gw && bin[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; stack.push(cur + 1); }
        if (cy > 0 && bin[cur - gw] && !visited[cur - gw]) { visited[cur - gw] = 1; stack.push(cur - gw); }
        if (cy + 1 < gh && bin[cur + gw] && !visited[cur + gw]) { visited[cur + gw] = 1; stack.push(cur + gw); }
      }
      const bw = maxx - minx + 1;
      const bh = maxy - miny + 1;
      // 枠線に接する極端な細長ノイズや微小ドットを除外
      if (cnt < Math.max(4, Math.floor(gh * 0.25))) continue;
      if (bh < gh * 0.28) continue;
      if (bw > gw * 0.95 && bh < gh * 0.35) continue;
      // 上端のみに張り付いたカード外枠ゴミを除外
      if (miny === 0 && maxy < gh * 0.4) continue;
      comps.push({ x0: minx, y0: miny, x1: maxx, y1: maxy, w: bw, h: bh, px: cnt });
    }
  }

  if (!comps.length) {
    return { count: 1, confidence: 0, raw: '', digits: [] };
  }

  // 最大高さの70%以上の成分を「主数字候補」として抽出（「×」等の小さい記号は自動スキップ）
  comps.sort((a, b) => a.x0 - b.x0);
  const maxCompH = Math.max(...comps.map((c) => c.h));
  let mainComps = comps.filter((c) => c.h >= maxCompH * 0.72);
  if (!mainComps.length) mainComps = comps;

  // 2桁の数字が分離していればそのまま使用、1連結成分で横長なら谷間で2分割
  let digitBoxes = [];
  if (mainComps.length === 2) {
    digitBoxes = mainComps.map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }));
  } else if (mainComps.length > 2) {
    // 稀にJPEGで1文字が欠けた場合は右端2クラスタまたは全体統合
    digitBoxes = mainComps.slice(-2).map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }));
  } else {
    const c = mainComps[0];
    const ratio = c.w / Math.max(1, c.h);
    if (ratio > 0.96) {
      // 2桁がくっついている場合: 中央 [25%..75%] の列射影最小値で分割
      const s = c.x0 + Math.floor(c.w * 0.25);
      const e = c.x0 + Math.ceil(c.w * 0.75);
      let splitX = Math.floor((c.x0 + c.x1) * 0.5);
      let minMass = Infinity;
      for (let x = s; x <= e; x++) {
        let mass = 0;
        for (let y = c.y0; y <= c.y1; y++) mass += norm[y * gw + x];
        if (mass < minMass) {
          minMass = mass;
          splitX = x;
        }
      }
      // 各半分の上下トリム
      const trimBox = (bx0, bx1) => {
        let ty0 = c.y1, ty1 = c.y0, tx0 = bx1, tx1 = bx0;
        for (let y = c.y0; y <= c.y1; y++) {
          for (let x = bx0; x <= bx1; x++) {
            if (norm[y * gw + x] >= 0.35) {
              if (y < ty0) ty0 = y;
              if (y > ty1) ty1 = y;
              if (x < tx0) tx0 = x;
              if (x > tx1) tx1 = x;
            }
          }
        }
        return ty1 >= ty0 && tx1 >= tx0 ? { x0: tx0, y0: ty0, x1: tx1, y1: ty1 } : { x0: bx0, y0: c.y0, x1: bx1, y1: c.y1 };
      };
      digitBoxes = [trimBox(c.x0, splitX), trimBox(Math.min(c.x1, splitX + 1), c.x1)];
    } else {
      digitBoxes = [{ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }];
    }
  }

  const results = digitBoxes.map((b) => classifySingleDigit(norm, gw, gh, b));
  const raw = results.map((r) => String(r.digit)).join('');
  let count = parseInt(raw, 10);
  const avgScore = results.reduce((s, r) => s + r.score, 0) / results.length;
  const minMargin = Math.min(...results.map((r) => r.margin));
  const confidence = Number(clamp((avgScore - 0.35) / 0.55 * 0.7 + clamp(minMargin / 0.25, 0, 1) * 0.3, 0, 1).toFixed(3));

  if (!Number.isFinite(count) || count <= 0) count = 1;
  if (count > 50 && opts.maxCount !== Infinity) {
    // 誤認識ガード（デッキ最大枚数を超えた場合はconfidence低下させて警告に出す）
    return { count, confidence: Number(Math.min(confidence, 0.25).toFixed(3)), raw, digits: results };
  }
  return { count, confidence, raw, digits: results };
}

// ---------- 画像入力の ImageData 変換 ----------

function toImageData(source, maxWidth = 2400) {
  if (!source) throw new Error('画像ソースが空です');
  // 既に { width, height, data } (ImageData 互換) ならそのまま使用
  if (
    typeof source.width === 'number' &&
    typeof source.height === 'number' &&
    source.data &&
    source.data.length === source.width * source.height * 4
  ) {
    return source;
  }

  // ブラウザ環境（HTMLImageElement / HTMLCanvasElement / ImageBitmap）
  if (typeof document === 'undefined') {
    throw new Error('Node.js環境では { width, height, data } 形式のImageDataを渡してください');
  }
  const natW = source.naturalWidth || source.videoWidth || source.width;
  const natH = source.naturalHeight || source.videoHeight || source.height;
  if (!natW || !natH) throw new Error('画像サイズの取得に失敗しました');

  const scale = natW > maxWidth ? maxWidth / natW : 1;
  const W = Math.max(1, Math.round(natW * scale));
  const H = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(source, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H);
}

// ---------- エンドツーエンド デッキ画像認識 ----------

/**
 * デッキレシピ画像を解析し、推し/メイン/エール各スロットのカード候補・枚数・deckMap・警告を返す。
 */
export function recognizeDeckImage(source, fpIndex, opts = {}) {
  if (!fpIndex) throw new Error('fpIndex（特徴量インデックス）が必要です');
  const imageData = toImageData(source, opts.maxWidth ?? 2400);
  const layout = detectDeckCardSlots(imageData, opts);
  const cardMap = opts.cardMap || null;

  const oshiSlots = [];
  const main = [];
  const cheer = [];
  const allSlots = [];
  const deckMap = {};
  const warnings = [];

  for (let i = 0; i < layout.slots.length; i++) {
    const slot = layout.slots[i];
    const matchSection =
      slot.section === 'oshi' || slot.section === 'main' || slot.section === 'cheer'
        ? slot.section
        : 'auto';
    const match = matchCardSlot(imageData, slot, fpIndex, {
      section: matchSection,
      topK: opts.topK ?? 5,
      cardMap,
      useBadgeMask: slot.hasBadge,
      multiShift: opts.multiShift !== false,
    });

    const badge = slot.hasBadge
      ? recognizeBadgeCount(imageData, slot.badgeRect, slot, opts)
      : { count: 1, confidence: 1, raw: '', digits: [] };

    // セクション未確定（区切り線なし画像等）の場合は1位候補のカテゴリで自動振り分け
    let resolvedSection = matchSection;
    if (resolvedSection === 'auto') {
      resolvedSection = match.category === 'oshi' ? 'oshi' : match.category === 'cheer' ? 'cheer' : 'main';
    }

    const result = {
      index: i,
      section: resolvedSection,
      detectedSection: slot.section,
      row: slot.row,
      col: slot.col,
      rect: {
        x: Math.round(slot.x),
        y: Math.round(slot.y),
        w: Math.round(slot.w),
        h: Math.round(slot.h),
      },
      hasBadge: slot.hasBadge,
      badgeRect: slot.badgeRect ? { ...slot.badgeRect } : null,
      count: badge.count,
      badgeConfidence: badge.confidence,
      badgeRaw: badge.raw,
      id: match.id,
      number: match.number,
      name: match.name,
      category: match.category,
      score: match.score,
      confidence: match.confidence,
      margin: match.margin,
      candidates: match.candidates,
    };

    allSlots.push(result);
    if (resolvedSection === 'oshi') oshiSlots.push(result);
    else if (resolvedSection === 'cheer') cheer.push(result);
    else main.push(result);

    if (result.id) {
      deckMap[result.id] = (deckMap[result.id] || 0) + result.count;
    }

    if (result.confidence < 0.5) {
      warnings.push(
        `${resolvedSection} (${slot.row + 1}段目・${slot.col + 1}列目): 識別信頼度が低いです（${result.number || '不明'} / conf=${result.confidence}）`
      );
    }
    if (slot.hasBadge && badge.confidence < 0.5) {
      warnings.push(
        `${resolvedSection} (${slot.row + 1}段目・${slot.col + 1}列目): 枚数バッジ「${badge.raw || '?'}」の確認を推奨します`
      );
    }
  }

  const totals = {
    oshi: oshiSlots.reduce((s, r) => s + r.count, 0),
    main: main.reduce((s, r) => s + r.count, 0),
    cheer: cheer.reduce((s, r) => s + r.count, 0),
    uniqueSlots: allSlots.length,
  };

  if (totals.oshi !== 1) {
    warnings.push(`推しホロメンの合計枚数が ${totals.oshi} 枚です（標準: 1枚）`);
  }
  if (totals.main !== 50) {
    warnings.push(`メインデッキの合計枚数が ${totals.main} 枚です（標準: 50枚）`);
  }
  if (totals.cheer !== 20) {
    warnings.push(`エールデッキの合計枚数が ${totals.cheer} 枚です（標準: 20枚）`);
  }

  return {
    layout: {
      width: layout.width,
      height: layout.height,
      mode: layout.mode,
      columns: layout.columns,
      cardSize: layout.cardSize,
      badgeSize: layout.badgeSize || null,
      dividers: layout.dividers,
    },
    oshi: oshiSlots[0] || null,
    oshiSlots,
    main,
    cheer,
    slots: allSlots,
    deckMap,
    totals,
    warnings,
  };
}
