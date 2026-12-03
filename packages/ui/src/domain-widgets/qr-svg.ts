/**
 * Self-contained ISO/IEC 18004 QR Code (Versions 1–10, ECC Level L, Byte Mode) encoder.
 * Renders crisp inline SVG matrices locally with zero external network requests or dependencies,
 * protecting customer PII (contractCode, due amount) from third-party QR image beacons.
 */

interface QrVersionSpec {
  readonly version: number;
  readonly ecCodewordsPerBlock: number;
  readonly blocksGroup1: number;
  readonly dataCodewordsGroup1: number;
  readonly blocksGroup2: number;
  readonly dataCodewordsGroup2: number;
  readonly alignmentCenters: readonly number[];
}

const VERSION_SPECS_L: readonly QrVersionSpec[] = [
  { version: 1, ecCodewordsPerBlock: 7, blocksGroup1: 1, dataCodewordsGroup1: 19, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [] },
  { version: 2, ecCodewordsPerBlock: 10, blocksGroup1: 1, dataCodewordsGroup1: 34, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 18] },
  { version: 3, ecCodewordsPerBlock: 15, blocksGroup1: 1, dataCodewordsGroup1: 55, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 22] },
  { version: 4, ecCodewordsPerBlock: 20, blocksGroup1: 1, dataCodewordsGroup1: 80, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 26] },
  { version: 5, ecCodewordsPerBlock: 26, blocksGroup1: 1, dataCodewordsGroup1: 108, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 30] },
  { version: 6, ecCodewordsPerBlock: 18, blocksGroup1: 2, dataCodewordsGroup1: 68, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 34] },
  { version: 7, ecCodewordsPerBlock: 20, blocksGroup1: 2, dataCodewordsGroup1: 78, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 22, 38] },
  { version: 8, ecCodewordsPerBlock: 24, blocksGroup1: 2, dataCodewordsGroup1: 97, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 24, 42] },
  { version: 9, ecCodewordsPerBlock: 30, blocksGroup1: 2, dataCodewordsGroup1: 116, blocksGroup2: 0, dataCodewordsGroup2: 0, alignmentCenters: [6, 26, 46] },
  { version: 10, ecCodewordsPerBlock: 18, blocksGroup1: 2, dataCodewordsGroup1: 68, blocksGroup2: 2, dataCodewordsGroup2: 69, alignmentCenters: [6, 28, 50] },
];

function gfMul(x: number, y: number): number {
  let r = 0;
  let a = x;
  let b = y;
  for (let i = 7; i >= 0; i -= 1) {
    r = (r << 1) ^ ((r >>> 7) * 0x11d);
    r ^= ((b >>> i) & 1) * a;
  }
  return r;
}

function encodeUtf8Bytes(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    const cp = str.codePointAt(i)!;
    if (cp > 0xffff) {
      i += 1;
    }
    if (cp <= 0x7f) {
      bytes.push(cp);
    } else if (cp <= 0x7ff) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp <= 0xffff) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return bytes;
}

function reedSolomonDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = gfMul(result[j]!, root) ^ (j + 1 < degree ? result[j + 1]! : 0);
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function reedSolomonRemainder(data: readonly number[], divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (const b of data) {
    const factor = b ^ result[0]!;
    result.copyWithin(0, 1);
    result[divisor.length - 1] = 0;
    for (let i = 0; i < divisor.length; i += 1) {
      result[i] = (result[i] ?? 0) ^ gfMul(divisor[i]!, factor);
    }
  }
  return result;
}

function appendBits(val: number, len: number, bits: number[]): void {
  for (let i = len - 1; i >= 0; i -= 1) {
    bits.push((val >>> i) & 1);
  }
}

function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

function computeFormatBits(eccFormatBits: number, mask: number): number {
  const data = (eccFormatBits << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  }
  return (version << 12) | rem;
}

function drawFormatBits(modules: boolean[][], isFunc: boolean[][], size: number, mask: number): void {
  // ECC Level L = 0b01
  const bits = computeFormatBits(0b01, mask);
  const getBit = (idx: number): boolean => ((bits >>> idx) & 1) !== 0;

  const setMod = (r: number, c: number, dark: boolean): void => {
    modules[r]![c] = dark;
    isFunc[r]![c] = true;
  };

  // Copy 1: around top-left finder
  const copy1Row8Cols = [0, 1, 2, 3, 4, 5, 7, 8];
  for (let i = 0; i < 8; i += 1) {
    setMod(8, copy1Row8Cols[i]!, getBit(14 - i));
  }
  const copy1Col8Rows = [7, 5, 4, 3, 2, 1, 0];
  for (let i = 0; i < 7; i += 1) {
    setMod(copy1Col8Rows[i]!, 8, getBit(6 - i));
  }

  // Copy 2: bottom-left col 8 & top-right row 8
  for (let i = 0; i < 7; i += 1) {
    setMod(size - 1 - i, 8, getBit(14 - i));
  }
  for (let i = 0; i < 8; i += 1) {
    setMod(8, size - 8 + i, getBit(7 - i));
  }
  setMod(size - 8, 8, true);
}

function computePenalty(modules: readonly (readonly boolean[])[], size: number): number {
  let penalty = 0;
  for (let r = 0; r < size; r += 1) {
    let runColor = modules[r]![0]!;
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      if (modules[r]![c] === runColor) {
        runLen += 1;
        if (runLen === 5) penalty += 3;
        else if (runLen > 5) penalty += 1;
      } else {
        runColor = modules[r]![c]!;
        runLen = 1;
      }
    }
  }
  for (let c = 0; c < size; c += 1) {
    let runColor = modules[0]![c]!;
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      if (modules[r]![c] === runColor) {
        runLen += 1;
        if (runLen === 5) penalty += 3;
        else if (runLen > 5) penalty += 1;
      } else {
        runColor = modules[r]![c]!;
        runLen = 1;
      }
    }
  }
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const color = modules[r]![c]!;
      if (
        color === modules[r]![c + 1] &&
        color === modules[r + 1]![c] &&
        color === modules[r + 1]![c + 1]
      ) {
        penalty += 3;
      }
    }
  }
  return penalty;
}

export function encodeQrMatrix(text: string): readonly (readonly boolean[])[] {
  const utf8Bytes = encodeUtf8Bytes(text);
  let chosenSpec: QrVersionSpec | undefined;

  for (const spec of VERSION_SPECS_L) {
    const totalDataCodewords =
      spec.blocksGroup1 * spec.dataCodewordsGroup1 + spec.blocksGroup2 * spec.dataCodewordsGroup2;
    const countIndicatorBits = spec.version <= 9 ? 8 : 16;
    const neededBits = 4 + countIndicatorBits + utf8Bytes.length * 8;
    if (neededBits <= totalDataCodewords * 8) {
      chosenSpec = spec;
      break;
    }
  }

  if (!chosenSpec) {
    throw new RangeError(`QR payload exceeds Version 10-L capacity (${utf8Bytes.length} bytes).`);
  }

  const totalDataCodewords =
    chosenSpec.blocksGroup1 * chosenSpec.dataCodewordsGroup1 +
    chosenSpec.blocksGroup2 * chosenSpec.dataCodewordsGroup2;
  const capacityBits = totalDataCodewords * 8;
  const bits: number[] = [];

  // Byte mode indicator = 0b0100
  appendBits(0b0100, 4, bits);
  appendBits(utf8Bytes.length, chosenSpec.version <= 9 ? 8 : 16, bits);
  for (const b of utf8Bytes) {
    appendBits(b, 8, bits);
  }

  appendBits(0, Math.min(4, capacityBits - bits.length), bits);
  appendBits(0, (8 - (bits.length % 8)) % 8, bits);

  for (let padByte = 0xec; bits.length < capacityBits; padByte ^= 0xec ^ 0x11) {
    appendBits(padByte, 8, bits);
  }

  const dataCodewords: number[] = new Array<number>(totalDataCodewords).fill(0);
  for (let i = 0; i < bits.length; i += 1) {
    dataCodewords[i >>> 3] = (dataCodewords[i >>> 3]! << 1) | bits[i]!;
  }

  // Split into Reed-Solomon blocks & interleave
  const rsDiv = reedSolomonDivisor(chosenSpec.ecCodewordsPerBlock);
  const blocksData: number[][] = [];
  const blocksEc: Uint8Array[] = [];
  let offset = 0;

  for (let b = 0; b < chosenSpec.blocksGroup1; b += 1) {
    const slice = dataCodewords.slice(offset, offset + chosenSpec.dataCodewordsGroup1);
    offset += chosenSpec.dataCodewordsGroup1;
    blocksData.push(slice);
    blocksEc.push(reedSolomonRemainder(slice, rsDiv));
  }
  for (let b = 0; b < chosenSpec.blocksGroup2; b += 1) {
    const slice = dataCodewords.slice(offset, offset + chosenSpec.dataCodewordsGroup2);
    offset += chosenSpec.dataCodewordsGroup2;
    blocksData.push(slice);
    blocksEc.push(reedSolomonRemainder(slice, rsDiv));
  }

  const allCodewords: number[] = [];
  const maxDataBlockLen = Math.max(chosenSpec.dataCodewordsGroup1, chosenSpec.dataCodewordsGroup2);
  for (let i = 0; i < maxDataBlockLen; i += 1) {
    for (const blk of blocksData) {
      if (i < blk.length) allCodewords.push(blk[i]!);
    }
  }
  for (let i = 0; i < chosenSpec.ecCodewordsPerBlock; i += 1) {
    for (const ec of blocksEc) {
      allCodewords.push(ec[i]!);
    }
  }

  const size = chosenSpec.version * 4 + 17;
  const baseModules: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false),
  );
  const isFunc: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false),
  );

  const setFunc = (r: number, c: number, dark: boolean): void => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      baseModules[r]![c] = dark;
      isFunc[r]![c] = true;
    }
  };

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // 3 Finder patterns + separators
  const drawFinder = (centerR: number, centerC: number): void => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs( dx ), Math.abs( dy ));
        setFunc(centerR + dy, centerC + dx, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(3, size - 4);
  drawFinder(size - 4, 3);

  // Alignment patterns
  const centers = chosenSpec.alignmentCenters;
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === centers.length - 1) ||
        (i === centers.length - 1 && j === 0)
      ) {
        continue;
      }
      const cr = centers[i]!;
      const cc = centers[j]!;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunc(cr + dy, cc + dx, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Reserve format info cells
  drawFormatBits(baseModules, isFunc, size, 0);

  // Version info (v >= 7)
  if (chosenSpec.version >= 7) {
    const vBits = computeVersionBits(chosenSpec.version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  // Zig-zag codeword placement
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFunc[r]![c]) {
          let dark = false;
          if (bitIdx < allCodewords.length * 8) {
            dark = (((allCodewords[bitIdx >>> 3]! >>> (7 - (bitIdx & 7))) & 1) !== 0);
          }
          baseModules[r]![c] = dark;
          bitIdx += 1;
        }
      }
    }
  }

  // Choose lowest-penalty mask (0..7)
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestMatrix: boolean[][] = baseModules;

  for (let m = 0; m < 8; m += 1) {
    const candidate = baseModules.map((row, r) =>
      row.map((cell, c) => (!isFunc[r]![c] && maskBit(m, r, c) ? !cell : cell)),
    );
    drawFormatBits(candidate, isFunc, size, m);
    const score = computePenalty(candidate, size);
    if (score < bestPenalty) {
      bestPenalty = score;
      bestMask = m;
      bestMatrix = candidate;
    }
  }

  drawFormatBits(bestMatrix, isFunc, size, bestMask);
  return bestMatrix;
}

export interface QrSvgMarkup {
  readonly viewBoxSize: number;
  readonly pathData: string;
  readonly svgMarkup: string;
  readonly dataUrl: string;
}

export function renderQrCodeSvg(
  payload: string,
  options?: { readonly marginModules?: number; readonly darkColor?: string; readonly lightColor?: string },
): QrSvgMarkup {
  const matrix = encodeQrMatrix(payload);
  const margin = options?.marginModules ?? 2;
  const darkColor = options?.darkColor ?? '#0F172A';
  const lightColor = options?.lightColor ?? '#FFFFFF';
  const n = matrix.length;
  const viewBoxSize = n + margin * 2;

  const pathCmds: string[] = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r]![c]) {
        pathCmds.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }

  const pathData = pathCmds.join('');
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${lightColor}"/><path d="${pathData}" fill="${darkColor}"/></svg>`;
  const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`;

  return { viewBoxSize, pathData, svgMarkup, dataUrl };
}
