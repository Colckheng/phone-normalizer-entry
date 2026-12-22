import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Calling code table: [code, trunkZero, allowed national lengths, keepLeadingZero]
const CODES = [
  [1, 0, [10]],
  [20, 1, [8, 9, 10]],
  [27, 1, [9]],
  [30, 0, [10]],
  [31, 1, [9]],
  [32, 1, [8, 9]],
  [33, 1, [9]],
  [34, 0, [9]],
  [39, 0, [6, 7, 8, 9, 10, 11], 1],
  [40, 1, [9]],
  [41, 1, [9]],
  [44, 1, [9, 10]],
  [45, 0, [8]],
  [46, 1, [7, 8, 9]],
  [47, 0, [8]],
  [48, 0, [9]],
  [49, 1, [6, 7, 8, 9, 10, 11]],
  [51, 1, [8, 9]],
  [52, 0, [10]],
  [55, 1, [10, 11]],
  [56, 0, [9]],
  [60, 1, [8, 9, 10]],
  [61, 1, [9]],
  [64, 1, [8, 9, 10]],
  [65, 0, [8]],
  [66, 1, [8, 9]],
  [81, 1, [9, 10]],
  [82, 1, [8, 9, 10]],
  [84, 1, [9, 10]],
  [86, 1, [10, 11]],
  [90, 1, [10]],
  [91, 1, [10]],
  [92, 1, [9, 10]],
  [94, 1, [9]],
  [212, 1, [9]],
  [234, 1, [8, 10]],
  [254, 1, [9]],
  [351, 0, [9]],
  [353, 1, [7, 8, 9]],
  [380, 1, [9]],
  [420, 0, [9]],
  [852, 0, [8]],
  [886, 1, [8, 9]],
  [966, 1, [9]],
  [971, 1, [8, 9]],
  [972, 1, [8, 9]],
];

// Packed entry: bits 0..11 length mask, bits 12..13 code length,
// bit 14 trunk zero, bit 15 allow leading zero (Italy).
const LUT = new Uint16Array(1000);
for (let i = 0; i < CODES.length; i++) {
  const item = CODES[i];
  const code = item[0];
  const trunk = item[1];
  const lens = item[2];
  const keepZero = item[3] || 0;
  let mask = 0;
  for (let k = 0; k < lens.length; k++) mask |= 1 << lens[k];
  let codeLen, from, to;
  if (code < 10) {
    codeLen = 1;
    from = code * 100;
    to = from + 100;
  } else if (code < 100) {
    codeLen = 2;
    from = code * 10;
    to = from + 10;
  } else {
    codeLen = 3;
    from = code;
    to = code + 1;
  }
  const packed = mask | (codeLen << 12) | (trunk << 14) | (keepZero << 15);
  for (let idx = from; idx < to; idx++) LUT[idx] = packed;
}

// Byte classes for the number part: 0..9 digit value, 10 noise,
// 11 '+', 12 letter or '#', 13 anything else.
const CLS = new Uint8Array(256).fill(13);
for (let c = 48; c <= 57; c++) CLS[c] = c - 48;
CLS[32] = 10;
CLS[9] = 10;
CLS[45] = 10;
CLS[46] = 10;
CLS[47] = 10;
CLS[40] = 10;
CLS[41] = 10;
CLS[43] = 11;
CLS[35] = 12;
for (let c = 65; c <= 90; c++) CLS[c] = 12;
for (let c = 97; c <= 122; c++) CLS[c] = 12;

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const entries = readdirSync(inputDir);
let inName = entries[0];
for (let i = 0; i < entries.length; i++) {
  if (entries[i].endsWith(".in")) {
    inName = entries[i];
    break;
  }
}
const outName = inName.slice(0, inName.length - 3) + ".out";

const input = readFileSync(inputDir + "/" + inName);
const inLen = input.length;
let outCap = inLen * 8 + 64;
let out = Buffer.allocUnsafe(outCap);
const digits = new Uint8Array(72);

// Validate an extension tail starting at the first letter or '#'.
function tailOk(buf, start, end) {
  let markLen = 0;
  const first = buf[start] | 32;
  if (buf[start] === 35 || first === 120) {
    markLen = 1;
  } else if (first === 101) {
    if (start + 2 < end && (buf[start + 1] | 32) === 120 && (buf[start + 2] | 32) === 116) {
      if (start + 3 < end && buf[start + 3] === 46) {
        markLen = 4;
      } else if (
        start + 8 < end &&
        (buf[start + 3] | 32) === 101 &&
        (buf[start + 4] | 32) === 110 &&
        (buf[start + 5] | 32) === 115 &&
        (buf[start + 6] | 32) === 105 &&
        (buf[start + 7] | 32) === 111 &&
        (buf[start + 8] | 32) === 110
      ) {
        markLen = 9;
      } else if (start + 3 >= end || (buf[start + 3] | 32) !== 101) {
        markLen = 3;
      }
    }
  }
  if (markLen === 0) return 0;
  let k = start + markLen;
  while (k < end && (buf[k] === 32 || buf[k] === 9)) k++;
  let count = 0;
  while (k < end && buf[k] >= 48 && buf[k] <= 57) {
    count++;
    k++;
  }
  if (count < 1 || count > 6) return 0;
  while (k < end && (buf[k] === 32 || buf[k] === 9)) k++;
  return k === end ? 1 : 0;
}

// Collect the digits of the number part. Returns -1 if invalid,
// otherwise (digitCount << 1) | plusFlag.
function scanNumber(buf, cls, start, end, dig) {
  let n = 0;
  let plus = 0;
  let j = start;
  while (j < end) {
    const k = cls[buf[j]];
    if (k < 10) {
      dig[n++] = k;
      j++;
    } else if (k === 10) {
      j++;
    } else if (k === 11) {
      if (plus || n > 0) return -1;
      plus = 1;
      j++;
    } else if (k === 12) {
      if (!tailOk(buf, j, end)) return -1;
      break;
    } else {
      return -1;
    }
  }
  return (n << 1) | plus;
}

// Process one line and write its answer at outPos; returns the new outPos.
function processLine(buf, cls, lut, start, end, dig, out, outPos) {
  const res = scanNumber(buf, cls, start, end, dig);
  const n = res < 0 ? 0 : res >> 1;
  let ok = res >= 0 && n > 0;

  if (ok) {
    const plus = res & 1;
    let s = 0;
    let northAmerica = 0;

    if (!plus) {
      if (dig[0] === 0) {
        if (n >= 2 && dig[1] === 0) {
          s = 2;
        } else if (n >= 3 && dig[1] === 1 && dig[2] === 1) {
          s = 3;
        } else {
          ok = false;
        }
      } else if (n === 10 && dig[0] >= 2) {
        northAmerica = true;
      }
    }

    if (northAmerica) {
      out[outPos++] = 43;
      out[outPos++] = 49;
      for (let q = 0; q < 10; q++) out[outPos++] = dig[q] + 48;
      out[outPos++] = 10;
    } else {
      const m = n - s;
      let packed = m >= 3 ? lut[dig[s] * 100 + dig[s + 1] * 10 + dig[s + 2]] : 0;
      if (packed === 0) {
        ok = false;
      } else {
        const codeLen = (packed >>> 12) & 3;
        if (codeLen > m) {
          ok = false;
        } else {
          const trunk = (packed >>> 14) & 1;
          let natStart = s + codeLen;
          let natLen = m - codeLen;
          if (trunk && dig[natStart] === 0) {
            natStart++;
            natLen--;
          }
          if (natLen > 11 || ((packed >>> natLen) & 1) === 0) {
            ok = false;
          } else {
            const firstDigit = dig[natStart];
            if (firstDigit === 0) {
              if ((packed & 0x8000) === 0) ok = false;
            } else if (codeLen === 1 && firstDigit === 1) {
              ok = false;
            }
            if (ok) {
              out[outPos++] = 43;
              for (let q = s; q < s + codeLen; q++) out[outPos++] = dig[q] + 48;
              for (let q = natStart; q < natStart + natLen; q++) out[outPos++] = dig[q] + 48;
              out[outPos++] = 10;
            }
          }
        }
      }
    }
  }

  if (!ok) {
    out[outPos++] = 73;
    out[outPos++] = 78;
    out[outPos++] = 86;
    out[outPos++] = 65;
    out[outPos++] = 76;
    out[outPos++] = 73;
    out[outPos++] = 68;
    out[outPos++] = 10;
  }
  return outPos;
}

let pos = 0;
let outPos = 0;
while (pos < inLen) {
  let lf = pos;
  while (lf < inLen && input[lf] !== 10) lf++;
  let end, nextPos;
  if (lf === inLen) {
    end = inLen;
    nextPos = inLen;
  } else {
    nextPos = lf + 1;
    end = lf > pos && input[lf - 1] === 13 ? lf - 1 : lf;
  }
  if (outPos + 20 > outCap) {
    let cap = outCap * 2;
    while (cap < outPos + 20) cap *= 2;
    const next = Buffer.allocUnsafe(cap);
    out.copy(next, 0, 0, outPos);
    out = next;
    outCap = cap;
  }
  outPos = processLine(input, CLS, LUT, pos, end, digits, out, outPos);
  pos = nextPos;
}

writeFileSync(outputDir + "/" + outName, out.subarray(0, outPos));
