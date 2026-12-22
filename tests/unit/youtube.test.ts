import { describe, expect, it, vi } from 'vitest';
import {
  THUMBNAIL_QUALITIES,
  ThumbnailDownloadError,
  downloadFilename,
  fetchThumbnailBlob,
  getInitialQuality,
  isAcceptableProbe,
  thumbnailUrl,
} from '@/lib/youtube';
import { extractYouTubeId } from '@/lib/youtube/parse';

const ID = 'dQw4w9WgXcQ';

describe('YouTube link parser', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}&t=42s`,
    `https://music.youtube.com/watch?v=${ID}&list=RD${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `youtube.com/watch?v=${ID}`,
    `www.youtube.com/watch?v=${ID}&feature=share`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc123&t=7`,
    `youtu.be/${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/live/${ID}?si=xyz`,
    `https://www.youtube.com/embed/${ID}?start=20`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube.com/v/${ID}`,
    `https://www.youtube.com/watch/?v=${ID}`,
    `  https://youtu.be/${ID}  `,
    `//www.youtube.com/watch?v=${ID}`,
    ID,
    `  ${ID}  `,
  ])('accepts %s', (input) => {
    expect(extractYouTubeId(input)).toBe(ID);
  });

  it.each([
    '',
    '   ',
    'hello world',
    'https://example.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://evil.example/?next=https://youtu.be/dQw4w9WgXcQ',
    'https://youtube.com@evil.example/watch?v=dQw4w9WgXcQ',
    'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQextra',
    'https://www.youtube.com/watch?v=dQw4w9WgXc',
    'https://www.youtube.com/watch?list=PL1234567890',
    'https://www.youtube.com/watch/',
    `https://www.youtube.com/channel/${ID}`,
    `https://www.youtube.com/@handle/${ID}`,
    `https://www.youtube.com/playlist?list=${ID}`,
    `https://www.youtube.com/results?search_query=${ID}`,
    `https://www.youtube.com/embed/videoseries?list=PL1234567890`,
    `https://www.youtube.com/embed/live_stream?channel=UC1234567890`,
    `videoseries`,
    `https://youtu.be/`,
    `https://youtu.be/short`,
    `https://youtu.be/${ID}/extra`,
    `javascript:alert('${ID}')`,
    `ftp://youtube.com/watch?v=${ID}`,
    `dQw4w9WgXc!`,
    `dQw4w9WgXcQ\nmalicious`,
  ])('rejects %j', (input) => {
    expect(extractYouTubeId(input)).toBeNull();
  });

  it('handles non-string input defensively', () => {
    expect(extractYouTubeId(undefined as unknown as string)).toBeNull();
    expect(extractYouTubeId(null as unknown as string)).toBeNull();
  });
});

describe('thumbnail catalog', () => {
  it('lists HD, SD, HQ, and MQ in descending order with the documented public files', () => {
    expect(
      THUMBNAIL_QUALITIES.map((quality) => [
        quality.id,
        quality.file,
        quality.width,
        quality.height,
      ]),
    ).toEqual([
      ['hd', 'maxresdefault.jpg', 1280, 720],
      ['sd', 'sddefault.jpg', 640, 480],
      ['hq', 'hqdefault.jpg', 480, 360],
      ['mq', 'mqdefault.jpg', 320, 180],
    ]);
  });

  it('builds HTTPS image CDN URLs without touching other hosts', () => {
    const hd = THUMBNAIL_QUALITIES[0]!;
    expect(thumbnailUrl(ID, hd)).toBe(`https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`);
    expect(() => thumbnailUrl('../evil', hd)).toThrow(ThumbnailDownloadError);
    expect(() => thumbnailUrl('', hd)).toThrow(ThumbnailDownloadError);
  });

  it('creates deterministic filenames per video and quality', () => {
    expect(downloadFilename(ID, 'hd')).toBe(`youtube-${ID}-hd.jpg`);
    expect(downloadFilename(ID, 'sd')).toBe(`youtube-${ID}-sd.jpg`);
    expect(downloadFilename(ID, 'hq')).toBe(`youtube-${ID}-hq.jpg`);
    expect(downloadFilename(ID, 'mq')).toBe(`youtube-${ID}-mq.jpg`);
    expect(() => downloadFilename('bad', 'hd')).toThrow(ThumbnailDownloadError);
  });

  it('rejects placeholder or undersized images where higher resolution is promised', () => {
    const [hd, sd, hq, mq] = THUMBNAIL_QUALITIES;
    expect(isAcceptableProbe(hd!, 1280)).toBe(true);
    expect(isAcceptableProbe(hd!, 480)).toBe(false);
    expect(isAcceptableProbe(hd!, 120)).toBe(false);
    expect(isAcceptableProbe(sd!, 640)).toBe(true);
    expect(isAcceptableProbe(sd!, 120)).toBe(false);
    expect(isAcceptableProbe(hq!, 480)).toBe(true);
    expect(isAcceptableProbe(hq!, 120)).toBe(false);
    expect(isAcceptableProbe(mq!, 320)).toBe(true);
    expect(isAcceptableProbe(mq!, 120)).toBe(false);
  });

  it('selects the highest available quality and returns null when none exist', () => {
    expect(getInitialQuality(['mq', 'sd', 'hq'])).toBe('sd');
    expect(getInitialQuality(['hq', 'mq'])).toBe('hq');
    expect(getInitialQuality(['hd'])).toBe('hd');
    expect(getInitialQuality([])).toBeNull();
  });
});

describe('thumbnail download fetch', () => {
  it('requests the public CDN image with CORS and no credentials', async () => {
    const blob = new Blob([new Uint8Array([255, 216, 255])], { type: 'image/jpeg' });
    const fetcher = vi.fn(async () => new Response(blob, { status: 200 }));
    const result = await fetchThumbnailBlob(ID, 'sd', fetcher as unknown as typeof fetch);
    expect(await result.arrayBuffer()).toEqual(await blob.arrayBuffer());
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://i.ytimg.com/vi/${ID}/sddefault.jpg`);
    expect(init).toMatchObject({ mode: 'cors', credentials: 'omit' });
  });

  it('rejects HTTP errors and network failures with a typed error', async () => {
    const missing = vi.fn(async () => new Response('missing', { status: 404 }));
    await expect(
      fetchThumbnailBlob(ID, 'hd', missing as unknown as typeof fetch),
    ).rejects.toMatchObject({ name: 'ThumbnailDownloadError', code: 'http' });

    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(
      fetchThumbnailBlob(ID, 'hd', offline as unknown as typeof fetch),
    ).rejects.toMatchObject({ name: 'ThumbnailDownloadError', code: 'network' });
  });

  it('rejects empty bodies and non-image responses', async () => {
    const empty = vi.fn(async () => new Response(new Blob([]), { status: 200 }));
    await expect(
      fetchThumbnailBlob(ID, 'mq', empty as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: 'empty' });

    const html = vi.fn(
      async () =>
        new Response('<html>blocked</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    );
    await expect(
      fetchThumbnailBlob(ID, 'mq', html as unknown as typeof fetch),
    ).rejects.toMatchObject({ code: 'invalid' });
  });

  it('refuses to fetch with an invalid video ID', async () => {
    const fetcher = vi.fn(async () => new Response('x', { status: 200 }));
    await expect(
      fetchThumbnailBlob('not-an-id', 'hd', fetcher as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(ThumbnailDownloadError);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
