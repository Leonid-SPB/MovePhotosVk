import { describe, expect, it } from 'vitest';
import {
  clusterDuplicates,
  computeAverageHashFromRgba,
  computeDifferenceHashFromRgba,
  extractUrlFilename,
  hammingDistanceWords,
  HASH_DIFF_GRID_SIZE,
  HASH_GRID_SIZE,
  hexToHashWords,
  normalizedHammingDistance,
} from './perceptualHash';

function makeCheckerRgba(invert = false): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(HASH_GRID_SIZE * HASH_GRID_SIZE * 4);
  for (let y = 0; y < HASH_GRID_SIZE; y++) {
    for (let x = 0; x < HASH_GRID_SIZE; x++) {
      const idx = (y * HASH_GRID_SIZE + x) * 4;
      const bright = ((x + y) % 2 === 0) !== invert ? 240 : 20;
      buf[idx] = bright;
      buf[idx + 1] = bright;
      buf[idx + 2] = bright;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe('perceptualHash & duplicate clustering', () => {
  it('computes deterministic 256-bit hashes and exact Hamming distances', () => {
    const h1 = computeAverageHashFromRgba(makeCheckerRgba(false));
    const h2 = computeAverageHashFromRgba(makeCheckerRgba(false));
    const hInv = computeAverageHashFromRgba(makeCheckerRgba(true));

    expect(h1.hex).toBe(h2.hex);
    expect(h1.hex.length).toBe(64);
    expect(hammingDistanceWords(h1.words, h2.words)).toBe(0);
    expect(hammingDistanceWords(h1.words, hInv.words)).toBe(256);
    expect(normalizedHammingDistance(h1.words, hInv.words)).toBe(1);

    const roundTrip = hexToHashWords(h1.hex);
    expect(roundTrip).not.toBeNull();
    expect(hammingDistanceWords(h1.words, roundTrip!)).toBe(0);
  });

  it('strips query parameters when extracting VK CDN filenames', () => {
    expect(
      extractUrlFilename('https://sun9-1.userapi.com/impg/abc123.jpg?size=130x97&quality=95'),
    ).toBe('abc123.jpg');
  });

  it('clusters URL matches, exact hash matches, fuzzy matches, and transitive unions', () => {
    const baseHash = computeAverageHashFromRgba(makeCheckerRgba(false)).hex;
    // Flip exactly 1 bit in the first hex nibble (XOR with 1)
    const firstNibble = (Number.parseInt(baseHash[0] ?? '0', 16) ^ 1).toString(16);
    const nearHash = firstNibble + baseHash.slice(1);
    const diffHash = computeAverageHashFromRgba(makeCheckerRgba(true)).hex;

    const candidates = [
      // Photo 1 & 2 share URL filename (even though Photo 2 failed CORS hash)
      { id: 1, url: 'https://cdn.vk.ru/same_file.jpg?size=130', hashHex: baseHash },
      { id: 2, url: 'https://cdn.vk.ru/same_file.jpg?size=200', hashHex: null },
      // Photo 3 shares exact perceptual hash with Photo 1 (transitive union -> {1, 2, 3})
      { id: 3, url: 'https://cdn.vk.ru/reupload_copy.jpg', hashHex: baseHash },
      // Photo 4 is near-duplicate of baseHash (only joined when threshold > 0)
      { id: 4, url: 'https://cdn.vk.ru/slightly_edited.jpg', hashHex: nearHash },
      // Photo 5 is completely unique
      { id: 5, url: 'https://cdn.vk.ru/unique_img.jpg', hashHex: diffHash },
    ];

    const exactClusters = clusterDuplicates(candidates, 0);
    expect(exactClusters.length).toBe(1);
    expect(exactClusters[0]?.photoIds).toEqual([1, 2, 3]);

    const fuzzyClusters = clusterDuplicates(candidates, 0.005);
    expect(fuzzyClusters.length).toBe(1);
    expect(fuzzyClusters[0]?.photoIds).toEqual([1, 2, 3, 4]);
  });

  it('computes 256-bit 2D dHash invariant to uniform brightness shifts and avoids transitive mega-chains', () => {
    const makeGradient = (offset: number) => {
      const buf = new Uint8ClampedArray(HASH_DIFF_GRID_SIZE * HASH_DIFF_GRID_SIZE * 4);
      for (let y = 0; y < HASH_DIFF_GRID_SIZE; y++) {
        for (let x = 0; x < HASH_DIFF_GRID_SIZE; x++) {
          const idx = (y * HASH_DIFF_GRID_SIZE + x) * 4;
          const val = Math.min(255, Math.max(0, x * 8 + y * 5 + offset));
          buf[idx] = val;
          buf[idx + 1] = val;
          buf[idx + 2] = val;
          buf[idx + 3] = 255;
        }
      }
      return buf;
    };

    const hDark = computeDifferenceHashFromRgba(makeGradient(0));
    const hBright = computeDifferenceHashFromRgba(makeGradient(35));
    expect(hDark.hex.length).toBe(64);
    expect(hammingDistanceWords(hDark.words, hBright.words)).toBe(0);

    // Complete-linkage check: A (0 bits), B (2 bits from A), C (2 bits from B, 4 bits from A)
    // At threshold 0.01 (~3 bits max), A-B and B-C are <= 3 bits, but A-C is 4 bits -> must NOT chain all 3!
    const hA = '0'.repeat(64);
    const hB = '3' + '0'.repeat(63); // 2 bits different from A
    const hC = 'f' + '0'.repeat(63); // 2 bits different from B, 4 bits different from A
    const chained = clusterDuplicates(
      [
        { id: 10, url: 'https://cdn.vk.ru/a.jpg', hashHex: hA },
        { id: 11, url: 'https://cdn.vk.ru/b.jpg', hashHex: hB },
        { id: 12, url: 'https://cdn.vk.ru/c.jpg', hashHex: hC },
      ],
      0.01,
    );
    expect(chained.length).toBe(1);
    expect(chained[0]?.photoIds.length).toBe(2);
  });
});
