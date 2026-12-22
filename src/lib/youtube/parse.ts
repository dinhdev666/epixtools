export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
]);

const ID_PATHS = new Set(['shorts', 'live', 'embed', 'v']);
// These 11-character path keywords are playlist/embed directives, not video IDs.
const RESERVED_EMBED_NAMES = new Set(['videoseries', 'live_stream']);

function validVideoId(value: string | null | undefined): string | null {
  return value && YOUTUBE_ID_PATTERN.test(value) && !RESERVED_EMBED_NAMES.has(value) ? value : null;
}

/**
 * Extract a video ID only from recognized YouTube video URL shapes.
 * Unknown hosts and non-video paths are rejected rather than guessed.
 */
export function extractYouTubeId(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const bare = validVideoId(trimmed);
  if (bare) return bare;

  let candidate = trimmed;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (!/^[a-z][a-z\d+.-]*:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    return segments.length === 1 ? validVideoId(segments[0]) : null;
  }

  if (segments.length === 1 && segments[0] === 'watch') {
    const id = url.searchParams.get('v');
    return validVideoId(id);
  }

  if (segments.length === 2 && ID_PATHS.has(segments[0]!)) {
    const id = segments[1]!;
    return validVideoId(id);
  }

  return null;
}
