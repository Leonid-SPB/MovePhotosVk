export const HASH_GRID_SIZE = 16;
export const HASH_DIFF_GRID_SIZE = 17;
export const HASH_BITS = HASH_GRID_SIZE * HASH_GRID_SIZE; // 256 bits
export const HASH_WORDS = HASH_BITS / 32; // 8 x 32-bit words
export const MAX_SIMILARITY_THRESHOLD = 0.08; // 8% max (20 bits out of 256)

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

/**
 * Computes a 256-bit 2D structural difference hash (128 horizontal + 128 vertical gradient bits)
 * from a 17x17 RGBA bitmap. Much more resistant to lighting/contrast false positives than aHash.
 */
export function computeDifferenceHashFromRgba(
  rgba: Uint8ClampedArray,
  gridSize: number = HASH_DIFF_GRID_SIZE,
): PerceptualHashResult {
  const area = gridSize * gridSize;
  if (rgba.length < area * 4) {
    throw new Error(`Expected at least ${area * 4} RGBA bytes, got ${rgba.length}`);
  }

  const grays = new Uint8Array(area);
  for (let i = 0; i < area; i++) {
    const j = i * 4;
    const r = rgba[j] ?? 0;
    const g = rgba[j + 1] ?? 0;
    const b = rgba[j + 2] ?? 0;
    // Perceptual luminance approximation (Rec. 601)
    grays[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }

  const bits = new Uint8Array(HASH_BITS);
  let bitIdx = 0;

  // 128 horizontal gradient bits (16 rows x 8 pairs across 17px width)
  for (let y = 0; y < 16; y++) {
    const rowOffset = y * gridSize;
    for (let cx = 0; cx < 8; cx++) {
      const x = cx * 2;
      const left = grays[rowOffset + x] ?? 0;
      const right = grays[rowOffset + x + 2] ?? 0;
      bits[bitIdx++] = left >= right ? 1 : 0;
    }
  }

  // 128 vertical gradient bits (8 row-pairs x 16 cols across 17px height)
  for (let cy = 0; cy < 8; cy++) {
    const topOffset = cy * 2 * gridSize;
    const bottomOffset = (cy * 2 + 2) * gridSize;
    for (let x = 0; x < 16; x++) {
      const top = grays[topOffset + x] ?? 0;
      const bottom = grays[bottomOffset + x] ?? 0;
      bits[bitIdx++] = top >= bottom ? 1 : 0;
    }
  }

  const words = new Uint32Array(HASH_WORDS);
  let hex = '';
  for (let w = 0; w < HASH_WORDS; w++) {
    let word = 0;
    const base = w * 32;
    for (let bit = 0; bit < 32; bit++) {
      if (bits[base + bit] === 1) {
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

  // 3. Optional fuzzy Hamming similarity pass on unique hashes using complete-linkage
  // clustering (prevents transitive chain explosions of unrelated photos)
  if (threshold > 0 && uniqueHashed.length > 1) {
    const clampedThreshold = Math.min(1, threshold);
    const maxBitDiff = Math.max(1, Math.round(clampedThreshold * HASH_BITS));

    const edges: Array<{ u: number; v: number; dist: number }> = [];
    for (let i = 0; i < uniqueHashed.length; i++) {
      const a = uniqueHashed[i];
      if (!a) continue;
      for (let j = i + 1; j < uniqueHashed.length; j++) {
        const b = uniqueHashed[j];
        if (!b) continue;
        const dist = hammingDistanceWords(a.words, b.words);
        if (dist <= maxBitDiff) {
          edges.push({ u: i, v: j, dist });
        }
      }
    }

    // Merge closest pairs first, only if all pairwise distances across both clusters stay <= maxBitDiff
    edges.sort((e1, e2) => e1.dist - e2.dist);

    const clusterHashes = new Map<number, number[]>();
    for (let i = 0; i < uniqueHashed.length; i++) {
      const root = uf.find(uniqueHashed[i]!.idx);
      const list = clusterHashes.get(root);
      if (list) {
        list.push(i);
      } else {
        clusterHashes.set(root, [i]);
      }
    }

    for (const edge of edges) {
      const itemU = uniqueHashed[edge.u];
      const itemV = uniqueHashed[edge.v];
      if (!itemU || !itemV) continue;

      const rootU = uf.find(itemU.idx);
      const rootV = uf.find(itemV.idx);
      if (rootU === rootV) continue;

      const listU = clusterHashes.get(rootU) ?? [edge.u];
      const listV = clusterHashes.get(rootV) ?? [edge.v];

      let withinDiameter = true;
      for (const aIdx of listU) {
        const aWords = uniqueHashed[aIdx]?.words;
        if (!aWords) continue;
        for (const bIdx of listV) {
          const bWords = uniqueHashed[bIdx]?.words;
          if (!bWords) continue;
          if (hammingDistanceWords(aWords, bWords) > maxBitDiff) {
            withinDiameter = false;
            break;
          }
        }
        if (!withinDiameter) break;
      }

      if (withinDiameter) {
        uf.union(rootU, rootV);
        const newRoot = uf.find(rootU);
        const merged = [...listU, ...listV];
        clusterHashes.delete(rootU);
        clusterHashes.delete(rootV);
        clusterHashes.set(newRoot, merged);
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
