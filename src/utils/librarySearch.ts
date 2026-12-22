// Matching for the Library page. A search can be an artist, an album, a song, or any mix ("pink floyd money").
export const normalize = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "and").replace(/['’.]/g, "");

export interface Searchable {
  haystack: string;       // normalized "artist album"
  tracks: string[];       // titles as shown
  trackKeys: string[];    // the same titles, normalized
}

// True if every word starts a word of the title.
const hasAll = (title: string, words: string[]) => {
  const padded = " " + title.replace(/[^a-z0-9]+/g, " ");
  return words.every((w) => padded.includes(" " + w));
};

// Returns null for no match; otherwise { track } with the song to show, if the search named one.
export function matchAlbum(album: Searchable, query: string): { track?: string } | null {
  const q = normalize(query).trim();
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return {};
  const rest = words.filter((w) => !album.haystack.includes(w));   // words the artist and album don't explain

  const find = (test: (key: string) => boolean) => {
    const i = album.trackKeys.findIndex(test);
    return i < 0 ? undefined : album.tracks[i];
  };
  // The whole search as a song title ("love hurts", even on the album Love Hurts).
  const whole = q.length >= 3 ? find((k) => k === q) ?? find((k) => k.includes(q)) : undefined;
  if (whole) return { track: whole };
  if (!rest.length) return {};

  // Artist or album first, then the start of a song: don't empty the screen on the first letter.
  const song = rest.join(" ");
  if (song.length < 2) return rest.length < words.length ? {} : null;
  const track = find((k) => k === song) ?? find((k) => k.includes(song) && hasAll(k, rest)) ?? find((k) => hasAll(k, rest));
  return track ? { track } : null;
}
