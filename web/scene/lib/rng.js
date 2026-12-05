// Seeded generators. `rng` is a Park-Miller stream; `hashSeed` turns a string id into a 31-bit seed.
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function hashSeed(str, salt = '') {
  let h = 2166136261 >>> 0;
  const s = salt + '|' + str;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return (h % 2147483646) + 1;
}
