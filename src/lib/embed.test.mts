import { expect, test } from 'bun:test';
import { buildEmbedUrls } from './embed';

test('movies use only VidSrc.wiki without a backup', () => {
  expect(buildEmbedUrls({ mediaType: 'movie', id: 931285 })).toEqual([
    'https://vidsrc.wiki/embed/movie/931285/',
  ]);
});

test('TV uses only VidSrc.wiki with the requested season and episode', () => {
  expect(buildEmbedUrls({ mediaType: 'tv', id: 1399, season: 2, episode: 3 })).toEqual([
    'https://vidsrc.wiki/embed/tv/1399/2/3/',
  ]);
});

test('TV defaults to season one episode one', () => {
  expect(buildEmbedUrls({ mediaType: 'tv', id: 1399 })).toEqual(['https://vidsrc.wiki/embed/tv/1399/1/1/']);
});