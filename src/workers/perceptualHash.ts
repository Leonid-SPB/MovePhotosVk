export const HASH_GRID_SIZE = 16;
export const HASH_BITS = HASH_GRID_SIZE * HASH_GRID_SIZE; // 256 bits
export const HASH_WORDS = HASH_BITS / 32; // 8 x 32-bit words

export interface PerceptualHashResult {
  hex: string;
  words: Uint32Array;
}

export interface DuplicateCandidate {
  id: number;
  url: string;
  hashHex: string | null;
}

export interface DuplicateCluster {
  groupId: string;
  photoIds: number[];
}

function popcount32(n: number): number {
  let x = n >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/**
 * Computes a 256-bit (16x16) grayscale average perceptual hash from RGBA pixel data.
 */
export function computeAverageHashFromRgba(
  rgba: Uint8ClampedArray,
  gridSize: number = HASH_GRID_SIZE,
): PerceptualHashResult {
  const area = gridSize * gridSize;
  if (rgba.length < area * 4) {
    throw new Error(`Expected at least ${area * 4} RGBA bytes, got ${rgba.length}`);
  }
  if (area % 32 !== 0) {
    throw new Error(`Hash area (${area}) must be a multiple of 32`);
  }

  const grays = new Uint8Array(area);
  let total = 0;
  for (let i = 0; i < area; i++) {
    const j = i * 4;
    const r = rgba[j] ?? 0;
    const g = rgba[j + 1] ?? 0;
    const b = rgba[j + 2] ?? 0;
    const gray = Math.round((r + g + b) / 3);
    grays[i] = gray;
    total += gray;
  }

  const avg = Math.round(total / area);
  const wordCount = area / 32;
  const words = new Uint32Array(wordCount);
  let hex = '';

  for (let w = 0; w < wordCount; w++) {
    let word = 0;
    const base = w * 32;
    for (let bit = 0; bit < 32; bit++) {
      if ((grays[base + bit] ?? 0) >= avg) {
        word |= 1 << bit;
      }
    }
    const unsigned = word >>> 0;
    words[w] = unsigned;
    hex += unsigned.toString(16).padStart(8, '0');
  }

  return { hex, words };
}

export function hexToHashWords(hex: string): Uint32Array | null {
  if (hex.length !== HASH_WORDS * 8 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const words = new Uint32Array(HASH_WORDS);
  for (let i = 0; i < HASH_WORDS; i++) {
    words[i] = Number.parseInt(hex.slice(i * 8, i * 8 + 8), 16) >>> 0;
  }
  return words;
}

export function hammingDistanceWords(a: Uint32Array, b: Uint32Array): number {
  const len = Math.min(a.length, b.length);
  let dist = 0;
  for (let i = 0; i < len; i++) {
    dist += popcount32(((a[i] ?? 0) ^ (b[i] ?? 0)) >>> 0);
  }
  return dist;
}

export function normalizedHammingDistance(a: Uint32Array, b: Uint32Array): number {
  return hammingDistanceWords(a, b) / HASH_BITS;
}

/**
 * Extracts normalized filename from a VK CDN URL, stripping query parameters and hashes.
 */
export function extractUrlFilename(url: string): string {
  if (!url) return '';
  const withoutQuery = url.split(/[?#]/)[0] ?? '';
  const slashIdx = withoutQuery.lastIndexOf('/');
  const filename = slashIdx >= 0 ? withoutQuery.slice(slashIdx + 1) : withoutQuery;
  return filename.trim();
}

class UnionFind {
  private readonly parent: Int32Array;
  private readonly rank: Uint8Array;

  constructor(size: number) {
    this.parent = new Int32Array(size);
    this.rank = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      this.parent[i] = i;
    }
  }

  find(x: number): number {
    let root = x;
    while ((this.parent[root] ?? root) !== root) {
      root = this.parent[root] ?? root;
    }
    let curr = x;
    while ((this.parent[curr] ?? curr) !== root) {
      const next = this.parent[curr] ?? root;
      this.parent[curr] = root;
      curr = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return;

    const rankA = this.rank[rootA] ?? 0;
    const rankB = this.rank[rootB] ?? 0;
    if (rankA < rankB) {
      this.parent[rootA] = rootB;
    } else if (rankA > rankB) {
      this.parent[rootB] = rootA;
    } else {
      this.parent[rootB] = rootA;
      this.rank[rootA] = rankA + 1;
    }
  }
}

/**
 * Clusters duplicate images using Union-Find across:
 * 1. Identical CDN filenames (catches duplicates even when image CORS download failed)
 * 2. Exact perceptual hash matches (O(N))
 * 3. Optional fuzzy Hamming-distance matches when `threshold > 0` (e.g., 0.05..0.15)
 */
export function clusterDuplicates(
  items: DuplicateCandidate[],
  threshold: number = 0,
): DuplicateCluster[] {
  const n = items.length;
  if (n < 2) return [];

  const uf = new UnionFind(n);

  // 1. Union identical URL filenames
  const byFilename = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const fname = extractUrlFilename(items[i]?.url ?? '');
    if (!fname || fname.length < 4) continue;
    const firstIdx = byFilename.get(fname);
    if (firstIdx !== undefined) {
      uf.union(firstIdx, i);
    } else {
      byFilename.set(fname, i);
    }
  }

  // 2. Union exact perceptual hashes (also deduplicates unique hashes before fuzzy pass)
  const byExactHash = new Map<string, number>();
  const uniqueHashed: Array<{ idx: number; words: Uint32Array }> = [];

  for (let i = 0; i < n; i++) {
    const hex = items[i]?.hashHex;
    if (!hex) continue;
    const firstIdx = byExactHash.get(hex);
    if (firstIdx !== undefined) {
      uf.union(firstIdx, i);
    } else {
      byExactHash.set(hex, i);
      if (threshold > 0) {
        const words = hexToHashWords(hex);
        if (words) {
          uniqueHashed.push({ idx: i, words });
        }
      }
    }
  }

  // 3. Optional fuzzy Hamming similarity pass on unique hashes
  if (threshold > 0 && uniqueHashed.length > 1) {
    const maxBitDiff = Math.floor(Math.min(1, threshold) * HASH_BITS);
    for (let i = 0; i < uniqueHashed.length; i++) {
      const a = uniqueHashed[i];
      if (!a) continue;
      for (let j = i + 1; j < uniqueHashed.length; j++) {
        const b = uniqueHashed[j];
        if (!b) continue;
        if (hammingDistanceWords(a.words, b.words) <= maxBitDiff) {
          uf.union(a.idx, b.idx);
        }
      }
    }
  }

  // Collect clusters with >= 2 items
  const groupsMap = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const item = items[i];
    if (!item) continue;
    const root = uf.find(i);
    const list = groupsMap.get(root);
    if (list) {
      list.push(item.id);
    } else {
      groupsMap.set(root, [item.id]);
    }
  }

  const clusters: DuplicateCluster[] = [];
  let groupIndex = 0;
  for (const photoIds of groupsMap.values()) {
    if (photoIds.length >= 2) {
      clusters.push({
        groupId: `dup_${++groupIndex}`,
        photoIds,
      });
    }
  }

  return clusters;
}
