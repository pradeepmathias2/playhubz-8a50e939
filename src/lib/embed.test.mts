import { expect, test } from 'bun:test';
import { buildEmbedUrls } from './embed';

test('movies use Cinesrc first and VidCore as the sole backup', () => {
  expect(buildEmbedUrls({ mediaType: 'movie', id: 931285 })).toEqual([
    'https://cinesrc.st/embed/movie/931285?autoplay=true&color=%23FF4F8B',
    'https://vidcore.org/embed/movie/931285',
  ]);
});

test('TV backup uses the requested TMDB ID, season and episode', () => {
  expect(buildEmbedUrls({ mediaType: 'tv', id: 1399, season: 2, episode: 3 })).toEqual([
    'https://cinesrc.st/embed/tv/1399?s=2&e=3&autoplay=true&color=%23FF4F8B',
    'https://vidcore.org/embed/series/1399/2/3',
  ]);
});

test('TV defaults to season one episode one', () => {
  expect(buildEmbedUrls({ mediaType: 'tv', id: 1399 })[1]).toBe('https://vidcore.org/embed/series/1399/1/1');
});