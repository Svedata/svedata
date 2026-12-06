import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';
import { svedata } from '../../index.js';
import { BASE_URL } from './index.js';

const fixture = (name: string): JsonBodyType =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const STRUCTURE = `${BASE_URL}/structure`;
const DATA = `${BASE_URL}/data`;

describe('svedata.trafikanalys.products', () => {
  it('listar produkter utan query', async () => {
    server.use(
      http.get(STRUCTURE, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.has('query')).toBe(false);
        expect(params.get('lang')).toBe('sv');
        return HttpResponse.json(fixture('products.json'));
      }),
    );
    const { data, meta } = await svedata.trafikanalys.products();
    expect(meta.source).toBe('trafikanalys');
    expect(data?.products).toEqual([
      { id: 't10011', name: 'Bussar' },
      { id: 't10094', name: 'Personbilar' },
      { id: 't1004', name: 'Vägtrafikskador' },
      { id: 't0802', name: 'Sjötrafik' },
      { id: 't0604_rt_ar', name: 'Punktlighet för framförda tåg, årspublicering' },
    ]);
  });

  it('tom lista → upstream_error', async () => {
    server.use(http.get(STRUCTURE, () => HttpResponse.json({ StructureItems: [] })));
    const { data, meta } = await svedata.trafikanalys.products();
    expect(data).toBeNull();
    expect(meta.error).toBe('upstream_error');
  });

  it('429 → rate_limited', async () => {
    server.use(http.get(STRUCTURE, () => new HttpResponse(null, { status: 429 })));
    const { meta } = await svedata.trafikanalys.products();
    expect(meta.error).toBe('rate_limited');
    expect(meta.rate_limit_remaining).toBe(0);
  });
});

describe('svedata.trafikanalys.structure', () => {
  it('mappar variabler, värden och mått för en produkt', async () => {
    server.use(
      http.get(STRUCTURE, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('query')).toBe('t10011');
        expect(params.get('lang')).toBe('en');
        return HttpResponse.json(fixture('structure.json'));
      }),
    );
    const { data } = await svedata.trafikanalys.structure('t10011', { lang: 'en' });
    expect(data?.product).toEqual({ id: 't10011', name: 'Bussar' });
    expect(data?.variables.map((v) => v.id)).toEqual(['ar', 'drivm']);
    expect(data?.variables[0]).toEqual({
      id: 'ar',
      label: 'År',
      values: [
        { id: 'senaste', label: 'Senaste' },
        { id: 'forra', label: 'Föregående' },
        { id: '2001', label: '2001' },
        { id: '2002', label: '2002' },
      ],
    });
    expect(data?.measures).toEqual([
      { id: 'itrfslut', label: 'Antal i trafik', description: 'Avser i slutet av perioden' },
      { id: 'avstslut', label: 'Antal avställda', description: 'Avser i slutet av perioden' },
      { id: 'nyregunder', label: 'Antal nyregistreringar', description: 'Avser under perioden' },
      { id: 'avregunder', label: 'Antal avregistreringar', description: 'Avser under perioden' },
    ]);
  });

  it('okänd produkt (tom lista) → not_found', async () => {
    server.use(
      http.get(STRUCTURE, () =>
        HttpResponse.json({ DataCount: 0, StructureItems: [], ValidatedRequestType: 'anonymous' }),
      ),
    );
    const { data, meta } = await svedata.trafikanalys.structure('nonexistent');
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('ogiltigt produkt-id ger not_found utan nätverksanrop', async () => {
    const { meta } = await svedata.trafikanalys.structure('t10011|ar');
    expect(meta.error).toBe('not_found');
  });
});

describe('svedata.trafikanalys.data', () => {
  it('bygger query med | och returnerar tal för mått', async () => {
    server.use(
      http.get(DATA, ({ request }) => {
        expect(new URL(request.url).searchParams.get('query')).toBe(
          't10011|itrfslut|nyregunder|ar:2023,2024',
        );
        return HttpResponse.json(fixture('data-measures.json'));
      }),
    );
    const { data, meta } = await svedata.trafikanalys.data('t10011', [
      'itrfslut',
      'nyregunder',
      'ar:2023,2024',
    ]);
    expect(meta.error).toBeUndefined();
    expect(data?.product).toEqual({ id: 't10011', name: 'Bussar' });
    expect(data?.columns).toEqual([
      { id: 'ar', label: 'År', kind: 'dimension', unit: null },
      { id: 'itrfslut', label: 'Antal i trafik', kind: 'measure', unit: null },
      { id: 'nyregunder', label: 'Antal nyregistreringar', kind: 'measure', unit: null },
    ]);
    // The API formats numbers with a no-break space ("14 322"); `Value` is plain.
    expect(data?.rows).toEqual([
      { ar: '2023', itrfslut: 14322, nyregunder: 1228 },
      { ar: '2024', itrfslut: 14178, nyregunder: 913 },
    ]);
  });

  it('dimensioner kommer som etiketter, inte koder', async () => {
    server.use(http.get(DATA, () => HttpResponse.json(fixture('data-dimension.json'))));
    const { data } = await svedata.trafikanalys.data('t10011', [
      'itrfslut',
      'ar:2024',
      'drivm:101,102',
    ]);
    expect(data?.rows).toEqual([
      { ar: '2024', drivm: 'Bensin', itrfslut: 32 },
      { ar: '2024', drivm: 'Diesel', itrfslut: 10086 },
    ]);
  });

  it('okänd variabel (Errors med HTTP 200) → not_found', async () => {
    server.use(http.get(DATA, () => HttpResponse.json(fixture('data-error.json'))));
    const { data, meta } = await svedata.trafikanalys.data('t10011', [
      'itrfslut',
      'ar:2024',
      'xxx',
    ]);
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('inga rader → not_found', async () => {
    server.use(http.get(DATA, () => HttpResponse.json(fixture('data-no-selection.json'))));
    const { data, meta } = await svedata.trafikanalys.data('t10011', ['ar']);
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('okänt filtervärde (HTTP 500) → upstream_error utan att läcka stack trace', async () => {
    server.use(
      http.get(DATA, () =>
        HttpResponse.json(
          { Message: 'An error has occurred.', StackTrace: 'at Trafa.Statistics.Api...' },
          { status: 500 },
        ),
      ),
    );
    const result = await svedata.trafikanalys.data('t10011', ['itrfslut', 'ar:1900']);
    expect(result.data).toBeNull();
    expect(result.meta.error).toBe('upstream_error');
    expect(JSON.stringify(result)).not.toContain('Trafa.Statistics');
  });

  it('mått utan siffra blir null', async () => {
    const raw = structuredClone(fixture('data-measures.json')) as {
      Rows: { Cell: { Column: string; Value: string }[] }[];
    };
    raw.Rows[0]!.Cell.find((c) => c.Column === 'nyregunder')!.Value = '';
    server.use(http.get(DATA, () => HttpResponse.json(raw)));
    const { data } = await svedata.trafikanalys.data('t10011', ['itrfslut', 'nyregunder', 'ar']);
    expect(data?.rows[0]).toEqual({ ar: '2023', itrfslut: 14322, nyregunder: null });
    expect(data?.rows[1]?.nyregunder).toBe(913);
  });

  it('ogiltig produkt eller markör ger not_found utan nätverksanrop', async () => {
    for (const [product, selection] of [
      ['t10011|x', ['itrfslut']],
      ['t10011', []],
      ['t10011', ['itrfslut|ar:2024']],
      ['t10011', ['ar:2024&lang=en']],
      ['t10011', ['ar:']],
    ] as const) {
      const { data, meta } = await svedata.trafikanalys.data(product, [...selection]);
      expect(data).toBeNull();
      expect(meta.error).toBe('not_found');
    }
  });

  it('nätverksfel → upstream_error', async () => {
    server.use(http.get(DATA, () => HttpResponse.error()));
    const { meta } = await svedata.trafikanalys.data('t10011', ['itrfslut', 'ar:2024']);
    expect(meta.error).toBe('upstream_error');
  });
});
