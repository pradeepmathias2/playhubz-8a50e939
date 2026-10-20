import { expect, test } from 'bun:test';
import { buildEmbedUrls } from './embed';

test('movies use only Cinesrc without a backup', () => {
  expect(buildEmbedUrls({ mediaType: 'movie', id: 931285 })).toEqual([
    'https://cinesrc.st/embed/movie/931285?autoplay=true&color=%23FF4F8B',
  ]);
});

test('TV uses only Cinesrc with the requested season and episode', () => {
  expect(buildEmbedUrls({ mediaType: 'tv', id: 1399, season: 2, episode: 3 })).toEqual([
    'https://cinesrc.st/embed/tv/1399?s=2&e=3&autoplay=true&color=%23FF4F8B',
  ]);
});

test('TV defaults to season one episode one', () => {
  expect(buildEmbedUrls({ mediaType: 'tv', id: 1399 })).toEqual(['https://cinesrc.st/embed/tv/1399?s=1&e=1&autoplay=true&color=%23FF4F8B']);
});