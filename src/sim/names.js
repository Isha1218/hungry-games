// Original invented names, 24 per gender.
export const NAMES = {
  boy: [
    'Aldric', 'Bram', 'Corvin', 'Dorian', 'Edric', 'Fenwick', 'Garrick', 'Hale',
    'Ivor', 'Jasper', 'Kellan', 'Lorcan', 'Merrick', 'Nolan', 'Orrin', 'Perrin',
    'Quillon', 'Roderick', 'Soren', 'Tobin', 'Ulric', 'Varen', 'Wystan', 'Yorick',
  ],
  girl: [
    'Alara', 'Briony', 'Calla', 'Delphine', 'Elowen', 'Fiora', 'Gwenna', 'Hestia',
    'Isolde', 'Junia', 'Kestrel', 'Liora', 'Marisol', 'Nerys', 'Odalys', 'Petra',
    'Quilla', 'Rowena', 'Sabine', 'Tamsin', 'Una', 'Vesper', 'Willa', 'Ysolde',
  ],
};

// Returns n unique names for a gender, chosen with rng (partial Fisher-Yates).
export function pickNames(rng, gender, n) {
  const pool = [...NAMES[gender]];
  const count = Math.min(n, pool.length);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
