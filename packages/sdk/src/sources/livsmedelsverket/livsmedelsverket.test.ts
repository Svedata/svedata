import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { svedata } from '../../index.js';
import { BASE_URL, clearLivsmedelsverketCache } from './index.js';

const fixture = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')) as T;

type RawFood = Record<string, unknown> & { nummer: number };
const catalogue = fixture<{ _meta: Record<string, number>; livsmedel: RawFood[] }>('catalog.json');

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => clearLivsmedelsverketCache());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

/** Serve `foods` the way the API pages them. */
const serveCatalogue = (foods: RawFood[], onRequest?: (url: URL) => void) =>
  http.get(`${BASE_URL}/livsmedel`, ({ request }) => {
    const url = new URL(request.url);
    onRequest?.(url);
    const offset = Number(url.searchParams.get('offset'));
    const limit = Number(url.searchParams.get('limit'));
    const page = foods.slice(offset, offset + limit);
    return HttpResponse.json({
      _meta: { totalRecords: foods.length, offset, limit, count: page.length },
      livsmedel: page,
    });
  });

describe('svedata.livsmedelsverket.foods', () => {
  it('returnerar en sida och mappar fälten', async () => {
    server.use(
      serveCatalogue(catalogue.livsmedel, (url) => {
        expect(url.searchParams.get('offset')).toBe('2');
        expect(url.searchParams.get('limit')).toBe('3');
        expect(url.searchParams.get('sprak')).toBe('1');
      }),
    );
    const { data, meta } = await svedata.livsmedelsverket.foods({ limit: 3, offset: 2 });
    expect(meta.source).toBe('livsmedelsverket');
    expect(meta.cached).toBe(false);
    expect(data?.total).toBe(catalogue.livsmedel.length);
    expect(data?.offset).toBe(2);
    expect(data?.foods).toHaveLength(3);
    expect(data?.foods[0]).toEqual({
      number: 123,
      name: 'Mjölk fett 3% berikad',
      scientific_name: 'Bos taurus',
      type: 'analysed',
      project: expect.any(String),
      analysis: null,
      preparation: null,
      version: expect.stringMatching(/^2026-/),
    });
  });

  it('skickar sprak=2 för engelska och klämmer limit till 500', async () => {
    server.use(
      serveCatalogue(catalogue.livsmedel, (url) => {
        expect(url.searchParams.get('sprak')).toBe('2');
        expect(url.searchParams.get('limit')).toBe('500');
      }),
    );
    const { data } = await svedata.livsmedelsverket.foods({ lang: 'en', limit: 99999 });
    expect(data?.foods.length).toBeGreaterThan(0);
  });

  it('429 → rate_limited', async () => {
    server.use(http.get(`${BASE_URL}/livsmedel`, () => new HttpResponse(null, { status: 429 })));
    const { data, meta } = await svedata.livsmedelsverket.foods();
    expect(data).toBeNull();
    expect(meta.error).toBe('rate_limited');
    expect(meta.rate_limit_remaining).toBe(0);
  });

  it('okänd livsmedelstyp → upstream_error', async () => {
    const bad = { ...catalogue.livsmedel[0]!, livsmedelsTypId: 9 };
    server.use(serveCatalogue([bad]));
    const { data, meta } = await svedata.livsmedelsverket.foods();
    expect(data).toBeNull();
    expect(meta.error).toBe('upstream_error');
  });
});

describe('svedata.livsmedelsverket.search', () => {
  it('hittar på alla ord, oavsett versaler', async () => {
    server.use(serveCatalogue(catalogue.livsmedel));
    const { data } = await svedata.livsmedelsverket.search('havregrynsgröt MJÖLK');
    expect(data?.foods.map((f) => f.number)).toEqual([2124]);
    expect(data?.foods[0]?.type).toBe('calculated');
    expect(data?.foods[0]?.preparation).toBe('Kokning');
    expect(data?.foods[0]?.scientific_name).toBeNull();
  });

  it('begränsar med limit men rapporterar total', async () => {
    server.use(serveCatalogue(catalogue.livsmedel));
    const { data } = await svedata.livsmedelsverket.search('mjölk', { limit: 2 });
    expect(data?.foods).toHaveLength(2);
    expect(data!.total).toBeGreaterThan(2);
  });

  it('läser flera sidor och cachar katalogen', async () => {
    // 1200 foods → 3 pages of 500. Re-number so the pages are distinguishable.
    const many = Array.from({ length: 1200 }, (_, i) => ({
      ...catalogue.livsmedel[i % catalogue.livsmedel.length]!,
      nummer: i + 1,
      namn: `Sak ${i + 1}`,
    }));
    let requests = 0;
    server.use(serveCatalogue(many, () => requests++));
    const first = await svedata.livsmedelsverket.search('Sak 1199');
    expect(first.data?.foods.map((f) => f.number)).toEqual([1199]);
    expect(first.meta.cached).toBe(false);
    expect(requests).toBe(3);

    const second = await svedata.livsmedelsverket.search('Sak 1200');
    expect(second.data?.foods.map((f) => f.number)).toEqual([1200]);
    expect(second.meta.cached).toBe(true);
    expect(requests).toBe(3);
  });

  it('inga träffar → not_found', async () => {
    server.use(serveCatalogue(catalogue.livsmedel));
    const { data, meta } = await svedata.livsmedelsverket.search('xyzzy');
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('ofullständig katalog → upstream_error, ingenting cachas', async () => {
    let calls = 0;
    server.use(
      http.get(`${BASE_URL}/livsmedel`, () => {
        calls++;
        // Claims 2606 foods but returns an empty page.
        return HttpResponse.json({
          _meta: { totalRecords: 2606, offset: 0, limit: 500, count: 0 },
          livsmedel: [],
        });
      }),
    );
    const { data, meta } = await svedata.livsmedelsverket.search('mjölk');
    expect(data).toBeNull();
    expect(meta.error).toBe('upstream_error');
    await svedata.livsmedelsverket.search('mjölk');
    expect(calls).toBe(2);
  });
});

describe('svedata.livsmedelsverket.food', () => {
  it('slår ihop livsmedel och näringsvärden', async () => {
    server.use(
      http.get(`${BASE_URL}/livsmedel/702`, () => HttpResponse.json(fixture('food-702.json'))),
      http.get(`${BASE_URL}/livsmedel/702/naringsvarden`, () =>
        HttpResponse.json(fixture('nutrients-702.json')),
      ),
    );
    const { data, meta } = await svedata.livsmedelsverket.food(702);
    expect(meta.error).toBeUndefined();
    expect(data).toMatchObject({
      number: 702,
      name: 'Havregryn fullkorn',
      scientific_name: 'Avena sativa L.',
      type: 'analysed',
      preparation: null,
    });
    expect(data?.nutrients).toHaveLength(9);
    const kcal = data?.nutrients.find((n) => n.code === 'ENERC' && n.unit === 'kcal');
    expect(kcal).toEqual({
      name: 'Energi (kcal)',
      code: 'ENERC',
      value: 375,
      unit: 'kcal',
      basis: '100 g ätlig del',
      value_type: 'Bästa skattning',
      origin: expect.any(String),
      method: expect.any(String),
    });
    // Zero is a real value ("Logisk nolla"), not a missing one.
    expect(data?.nutrients.find((n) => n.name === 'Avfall (skal etc.)')?.value).toBe(0);
  });

  it('beräknat livsmedel har tillagningsmetod och tom vetenskaplig namn → null', async () => {
    server.use(
      http.get(`${BASE_URL}/livsmedel/2124`, () => HttpResponse.json(fixture('food-2124.json'))),
      http.get(`${BASE_URL}/livsmedel/2124/naringsvarden`, () => HttpResponse.json([])),
    );
    const { data } = await svedata.livsmedelsverket.food(2124);
    expect(data?.type).toBe('calculated');
    expect(data?.preparation).toBe('Kokning');
    expect(data?.scientific_name).toBeNull();
    expect(data?.analysis).toBeNull();
    expect(data?.nutrients).toEqual([]);
  });

  it('okänt nummer (404) → not_found', async () => {
    server.use(
      http.get(`${BASE_URL}/livsmedel/99999999`, () =>
        HttpResponse.json({ title: 'Not Found', status: 404 }, { status: 404 }),
      ),
      http.get(`${BASE_URL}/livsmedel/99999999/naringsvarden`, () =>
        HttpResponse.json({ title: 'Not Found', status: 404 }, { status: 404 }),
      ),
    );
    const { data, meta } = await svedata.livsmedelsverket.food(99999999);
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('ogiltigt nummer ger not_found utan nätverksanrop', async () => {
    // No handlers registered: an unhandled request would fail the test.
    for (const bad of [0, -5, 1.5, Number.NaN]) {
      const { data, meta } = await svedata.livsmedelsverket.food(bad);
      expect(data).toBeNull();
      expect(meta.error).toBe('not_found');
    }
  });

  it('nätverksfel → upstream_error', async () => {
    server.use(http.get(`${BASE_URL}/livsmedel/702`, () => HttpResponse.error()));
    server.use(http.get(`${BASE_URL}/livsmedel/702/naringsvarden`, () => HttpResponse.error()));
    const { data, meta } = await svedata.livsmedelsverket.food(702);
    expect(data).toBeNull();
    expect(meta.error).toBe('upstream_error');
  });

  it('näringsvärde utan siffra → upstream_error', async () => {
    server.use(
      http.get(`${BASE_URL}/livsmedel/702`, () => HttpResponse.json(fixture('food-702.json'))),
      http.get(`${BASE_URL}/livsmedel/702/naringsvarden`, () =>
        HttpResponse.json([{ namn: 'Protein', varde: '9,5', enhet: 'g' }]),
      ),
    );
    const { data, meta } = await svedata.livsmedelsverket.food(702);
    expect(data).toBeNull();
    expect(meta.error).toBe('upstream_error');
  });
});
