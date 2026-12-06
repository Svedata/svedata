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

const STATIONS = `${BASE_URL}/stationer/items`;
const LEVELS = `${BASE_URL}/nivaer/items`;

describe('svedata.sgu.groundwaterStations', () => {
  it('filtrerar på län och mappar stationer', async () => {
    server.use(
      http.get(STATIONS, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('filter')).toBe("lanskod='05'");
        expect(params.get('f')).toBe('json');
        expect(params.get('limit')).toBe('3');
        return HttpResponse.json(fixture('stations.json'));
      }),
    );
    const { data, meta } = await svedata.sgu.groundwaterStations({ county: '5', limit: 3 });
    expect(meta.source).toBe('sgu');
    expect(meta.error).toBeUndefined();
    expect(data?.total).toBe(87);
    expect(data?.stations).toHaveLength(3);
    expect(data?.stations[0]).toEqual({
      id: '1000_2',
      name: 'Ringarum_2',
      municipality: 'Valdemarsvik',
      municipality_code: '0563',
      county: 'Östergötlands län',
      county_code: '05',
      aquifer: 'jord , öppet magasin',
      soil_type: 'morän',
      // GeoJSON order is [lon, lat].
      latitude: 58.3170859,
      longitude: 16.41636393,
      started: '1996-04-29',
      ended: null,
    });
  });

  it('kombinerar län och kommun, och nollpaddar kommunkoden', async () => {
    server.use(
      http.get(STATIONS, ({ request }) => {
        expect(new URL(request.url).searchParams.get('filter')).toBe(
          "lanskod='05' AND kommunkod='0563'",
        );
        return HttpResponse.json(fixture('stations.json'));
      }),
    );
    const { data } = await svedata.sgu.groundwaterStations({ county: 5, municipality: 563 });
    expect(data?.stations.length).toBeGreaterThan(0);
  });

  it('skickar inget filter utan villkor', async () => {
    server.use(
      http.get(STATIONS, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.has('filter')).toBe(false);
        expect(params.get('limit')).toBe('100');
        return HttpResponse.json(fixture('stations.json'));
      }),
    );
    await svedata.sgu.groundwaterStations();
  });

  it('ogiltig kod ger not_found utan nätverksanrop (ingen filterinjektion)', async () => {
    for (const bad of ["05' OR 1=1 --", 'abc', '12345', '']) {
      const county = await svedata.sgu.groundwaterStations({ county: bad });
      expect(county.data).toBeNull();
      expect(county.meta.error).toBe('not_found');
    }
    const municipality = await svedata.sgu.groundwaterStations({ municipality: "1'1" });
    expect(municipality.meta.error).toBe('not_found');
  });

  it('inga träffar → not_found', async () => {
    server.use(http.get(STATIONS, () => HttpResponse.json(fixture('levels-empty.json'))));
    const { data, meta } = await svedata.sgu.groundwaterStations({ county: '99' });
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('429 → rate_limited', async () => {
    server.use(http.get(STATIONS, () => new HttpResponse(null, { status: 429 })));
    const { data, meta } = await svedata.sgu.groundwaterStations();
    expect(data).toBeNull();
    expect(meta.error).toBe('rate_limited');
    expect(meta.rate_limit_remaining).toBe(0);
  });

  it('serverfel och trasig body → upstream_error', async () => {
    server.use(http.get(STATIONS, () => new HttpResponse(null, { status: 503 })));
    expect((await svedata.sgu.groundwaterStations()).meta.error).toBe('upstream_error');
    server.use(http.get(STATIONS, () => HttpResponse.json({ nope: true })));
    expect((await svedata.sgu.groundwaterStations()).meta.error).toBe('upstream_error');
  });
});

describe('svedata.sgu.groundwaterLevels', () => {
  it('bygger datumfilter, sorterar nyast först och mappar nivåer', async () => {
    server.use(
      http.get(LEVELS, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get('filter')).toBe(
          "platsbeteckning='1000_2' AND obsdatum>='2015-01-01' AND obsdatum<='2015-12-31'",
        );
        expect(params.get('limit')).toBe('1000');
        return HttpResponse.json(fixture('levels.json'));
      }),
    );
    const { data, meta } = await svedata.sgu.groundwaterLevels('1000_2', {
      from: '2015-01-01',
      to: '2015-12-31',
    });
    expect(meta.error).toBeUndefined();
    expect(data).toMatchObject({
      station: '1000_2',
      from: '2015-01-01',
      to: '2015-12-31',
      total: 4,
      complete: true,
    });
    // The fixture is in server order (11-13, 03-03, 04-07, 09-04); the SDK sorts.
    expect(data?.levels.map((l) => l.observed_at.slice(0, 10))).toEqual([
      '2015-11-13',
      '2015-09-04',
      '2015-04-07',
      '2015-03-03',
    ]);
    expect(data?.levels[0]).toEqual({
      observed_at: '2015-11-13T00:00:00Z',
      level_masl: 71.99,
      level_below_ground_m: 3,
      level_below_pipe_top_m: 3.01,
      method: 'klucklod',
      remark: null,
    });
  });

  it('limit kapar listan men total visar alla', async () => {
    server.use(http.get(LEVELS, () => HttpResponse.json(fixture('levels.json'))));
    const { data } = await svedata.sgu.groundwaterLevels('1000_2', {
      from: '2015-01-01',
      limit: 2,
    });
    expect(data?.levels).toHaveLength(2);
    expect(data?.total).toBe(4);
    expect(data?.to).toBeNull();
    expect(data?.levels[0]?.observed_at).toBe('2015-11-13T00:00:00Z');
  });

  it('utan from används de senaste 365 dagarna', async () => {
    let filter = '';
    server.use(
      http.get(LEVELS, ({ request }) => {
        filter = new URL(request.url).searchParams.get('filter') ?? '';
        return HttpResponse.json(fixture('levels.json'));
      }),
    );
    const { data } = await svedata.sgu.groundwaterLevels('1000_2');
    const from = /obsdatum>='(\d{4}-\d{2}-\d{2})'/.exec(filter)?.[1];
    expect(from).toBeDefined();
    expect(data?.from).toBe(from);
    const days = (Date.now() - Date.parse(`${from}T12:00:00Z`)) / 86_400_000;
    expect(days).toBeGreaterThan(363);
    expect(days).toBeLessThan(367);
  });

  it('läser flera sidor med startIndex och sorterar över alla', async () => {
    const template = (fixture('levels.json') as { features: { properties: object }[] })
      .features[0]!;
    // 2300 readings, one per hour, stored oldest first like a logger station.
    const all = Array.from({ length: 2300 }, (_, i) => ({
      ...template,
      properties: {
        ...template.properties,
        obsdatum: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString().replace('.000', ''),
      },
    }));
    const starts: (string | null)[] = [];
    server.use(
      http.get(LEVELS, ({ request }) => {
        const params = new URL(request.url).searchParams;
        starts.push(params.get('startIndex'));
        const start = Number(params.get('startIndex') ?? 0);
        const limit = Number(params.get('limit'));
        return HttpResponse.json({
          features: all.slice(start, start + limit),
          numberMatched: all.length,
        });
      }),
    );
    const { data } = await svedata.sgu.groundwaterLevels('1_7', { from: '2026-01-01', limit: 2 });
    expect(starts).toEqual([null, '1000', '2000']);
    expect(data?.total).toBe(2300);
    expect(data?.complete).toBe(true);
    // Newest of all three pages, not of the first page.
    expect(data?.levels.map((l) => l.observed_at)).toEqual([
      all[2299]!.properties.obsdatum,
      all[2298]!.properties.obsdatum,
    ]);
  });

  it('slutar efter 5 sidor och flaggar ofullständigt svar', async () => {
    const template = (fixture('levels.json') as { features: object[] }).features[0]!;
    let requests = 0;
    server.use(
      http.get(LEVELS, () => {
        requests++;
        return HttpResponse.json({
          features: Array.from({ length: 1000 }, () => template),
          numberMatched: 12000,
        });
      }),
    );
    const { data } = await svedata.sgu.groundwaterLevels('1_7', { from: '2020-01-01' });
    expect(requests).toBe(5);
    expect(data?.total).toBe(12000);
    expect(data?.complete).toBe(false);
  });

  it('tom sida trots fler träffar stoppar läsningen utan oändlig loop', async () => {
    const template = (fixture('levels.json') as { features: object[] }).features[0]!;
    let requests = 0;
    server.use(
      http.get(LEVELS, ({ request }) => {
        requests++;
        const first = !new URL(request.url).searchParams.has('startIndex');
        return HttpResponse.json({ features: first ? [template] : [], numberMatched: 50 });
      }),
    );
    const { data } = await svedata.sgu.groundwaterLevels('1_7', { from: '2020-01-01' });
    expect(requests).toBe(2);
    expect(data?.levels).toHaveLength(1);
    expect(data?.complete).toBe(false);
  });

  it('okänd station utan mätningar → not_found', async () => {
    server.use(http.get(LEVELS, () => HttpResponse.json(fixture('levels-empty.json'))));
    const { data, meta } = await svedata.sgu.groundwaterLevels('finns_inte', {
      from: '2015-01-01',
    });
    expect(data).toBeNull();
    expect(meta.error).toBe('not_found');
  });

  it('ogiltigt stations-id eller datum ger not_found utan nätverksanrop', async () => {
    const badStation = await svedata.sgu.groundwaterLevels("x' OR '1'='1");
    expect(badStation.meta.error).toBe('not_found');
    const badFrom = await svedata.sgu.groundwaterLevels('1000_2', { from: '2015-1-1' });
    expect(badFrom.meta.error).toBe('not_found');
    const badTo = await svedata.sgu.groundwaterLevels('1000_2', {
      from: '2015-01-01',
      to: "2015-12-31' OR '1'='1",
    });
    expect(badTo.meta.error).toBe('not_found');
  });

  it('mätpost utan datum → upstream_error', async () => {
    server.use(
      http.get(LEVELS, () =>
        HttpResponse.json({
          features: [{ properties: { grundvattenniva_m_o_h: 1 } }],
          numberMatched: 1,
        }),
      ),
    );
    const { data, meta } = await svedata.sgu.groundwaterLevels('1000_2', { from: '2015-01-01' });
    expect(data).toBeNull();
    expect(meta.error).toBe('upstream_error');
  });

  it('429 → rate_limited', async () => {
    server.use(http.get(LEVELS, () => new HttpResponse(null, { status: 429 })));
    const { meta } = await svedata.sgu.groundwaterLevels('1000_2', { from: '2015-01-01' });
    expect(meta.error).toBe('rate_limited');
  });
});
