import { describe, expect, it } from 'vitest';
import { BASE, fromLegacyHash, href, parse } from './router';

describe('router', () => {
  it('builds and parses every route', () => {
    expect(parse(href.pack())).toEqual({ name: 'pack' });
    expect(parse(href.gallery())).toEqual({ name: 'gallery', spy: false, list: null });
    const g = new URL(href.gallery(true, 'br'), 'https://x.test');
    expect(g.search).toBe('?lista=br&espiar');
    expect(parse(g.pathname, g.search)).toEqual({ name: 'gallery', spy: true, list: 'br' });
    expect(parse(href.app())).toEqual({ name: 'app' });
    const u = new URL(href.album('nirvana-nevermind', true), 'https://x.test');
    expect(parse(u.pathname, u.search)).toEqual({ name: 'album', id: 'nirvana-nevermind', spy: true });
    expect(parse(href.rate('caetano-veloso-transa'))).toEqual({ name: 'rate', id: 'caetano-veloso-transa' });
    expect(parse(`${BASE}qualquer/coisa`)).toEqual({ name: 'pack' });
  });

  it('rewrites legacy hash links', () => {
    expect(fromLegacyHash('#/disco/x?espiar')).toBe(`${BASE}disco/x?espiar`);
    expect(fromLegacyHash('#section')).toBeNull();
  });
});

describe('roadmap route', () => {
  it('parses /em-breve/ and builds its link', () => {
    expect(parse(href.roadmap())).toEqual({ name: 'roadmap' });
  });
});
