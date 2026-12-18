export type Quote = { text: string; author: string };

/** Health and encouragement quotes shown at the top of the patient sections. */
export const QUOTES: readonly Quote[] = [
  { text: "The greatest wealth is health.", author: "Virgil" },
  { text: "He who has health has hope; and he who has hope has everything.", author: "Thomas Carlyle" },
  { text: "Wherever the art of medicine is loved, there is also a love of humanity.", author: "Hippocrates" },
  { text: "The good physician treats the disease; the great physician treats the patient who has the disease.", author: "William Osler" },
  { text: "It is health that is real wealth and not pieces of gold and silver.", author: "Mahatma Gandhi" },
  { text: "Healing is a matter of time, but it is sometimes also a matter of opportunity.", author: "Hippocrates" },
  { text: "A good laugh and a long sleep are the best cures in the doctor's book.", author: "Irish proverb" },
  { text: "Hope is the thing with feathers that perches in the soul.", author: "Emily Dickinson" },
  { text: "Although the world is full of suffering, it is full also of the overcoming of it.", author: "Helen Keller" },
  { text: "Take care of your body. It's the only place you have to live.", author: "Jim Rohn" },
  { text: "Nothing in life is to be feared, it is only to be understood.", author: "Marie Curie" },
  { text: "It does not matter how slowly you go as long as you do not stop.", author: "Confucius" },
  { text: "The first wealth is health.", author: "Ralph Waldo Emerson" },
  { text: "Out of difficulties grow miracles.", author: "Jean de La Bruyère" },
];

/**
 * Starting position for this visit. It always differs from the last visit's,
 * so every section shows a different quote than it did before the reload or sign-in.
 */
export function nextQuoteStart(last: number | null, total: number, rand: number): number {
  if (total < 2) return 0;
  if (last === null || !Number.isInteger(last) || last < 0 || last >= total) return Math.floor(rand * total) % total;
  return (last + 1 + (Math.floor(rand * (total - 1)) % (total - 1))) % total;
}

/** The quote for a section (0-based) on a visit that starts at `start`; sections never share a quote. */
export function quoteFor(start: number, section: number, quotes: readonly Quote[] = QUOTES): Quote {
  const q = quotes[(start + section) % quotes.length];
  if (!q) throw new Error("No quotes available");
  return q;
}
