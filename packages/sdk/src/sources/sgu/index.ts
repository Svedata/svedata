import type {
  Envelope,
  SguGroundwaterLevel,
  SguGroundwaterLevels,
  SguGroundwaterStation,
  SguGroundwaterStationList,
} from '@svedata/types';
import { empty, makeMeta, ok } from '../../lib/envelope.js';
import { svedataFetch } from '../../lib/http.js';

const SOURCE = 'sgu';
const BASE_URL =
  'https://api.sgu.se/oppnadata/grundvattennivaer-observerade/ogc/features/v1/collections';
// Date filters on the 10-million-row level table can take 15 s or more.
const TIMEOUT_MS = 60_000;
// The server returns features in storage order, not by date, and ignores
// `sortby`. To find the newest readings svedata reads the whole date range
// (default a year, about 2200 rows for a 4-hourly logger) and sorts locally.
// Reads stop at MAX_LEVEL_PAGES pages; `complete` is then false.
const LEVELS_PAGE = 1000;
const MAX_LEVEL_PAGES = 5;
const DEFAULT_LEVEL_DAYS = 365;
const STATION_ID = /^[A-Za-z0-9_.-]{1,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type RawStationProps = {
  platsbeteckning?: string;
  obsplatsnamn?: string;
  kommun?: string | null;
  kommunkod?: string | null;
  lan?: string | null;
  lanskod?: string | null;
  akvifer_tx?: string | null;
  jordart_tx?: string | null;
  fdat?: string | null;
  tdat?: string | null;
};

type RawLevelProps = {
  obsdatum?: string;
  grundvattenniva_m_o_h?: number | null;
  grundvattenniva_m_u_markyta?: number | null;
  grundvattenniva_m_urok?: number | null;
  metod_for_matning?: string | null;
  nivaanmarkning?: string | null;
};

type RawFeature<P> = {
  geometry?: { type?: string; coordinates?: unknown } | null;
  properties?: P;
};

type RawCollection<P> = {
  features?: RawFeature<P>[];
  numberMatched?: number;
};

type ErrorKind = 'not_found' | 'rate_limited' | 'upstream_error';
type FetchResult<T> = { kind: 'ok'; body: T } | { kind: ErrorKind };

async function fetchItems<P>(
  collection: 'stationer' | 'nivaer',
  limit: number,
  filter: string | null,
  startIndex = 0,
): Promise<FetchResult<RawCollection<P>>> {
  const params = new URLSearchParams({ f: 'json', limit: String(limit) });
  if (filter) params.set('filter', filter);
  if (startIndex > 0) params.set('startIndex', String(startIndex));
  let res: Response;
  try {
    res = await svedataFetch(`${BASE_URL}/${collection}/items?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'upstream_error' };
  }
  if (res.status === 404) return { kind: 'not_found' };
  if (res.status === 429) return { kind: 'rate_limited' };
  if (!res.ok) return { kind: 'upstream_error' };
  try {
    const body = (await res.json()) as RawCollection<P>;
    if (!body || !Array.isArray(body.features) || typeof body.numberMatched !== 'number') {
      return { kind: 'upstream_error' };
    }
    return { kind: 'ok', body };
  } catch {
    return { kind: 'upstream_error' };
  }
}

function emptyFor<T>(kind: ErrorKind): Envelope<T> {
  return empty(makeMeta(SOURCE, kind === 'rate_limited' ? 0 : null, false, kind));
}

const text = (v: string | null | undefined): string | null => (v && v.trim() ? v : null);
const num = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
// SGU writes dates as '1996-04-29Z'.
const day = (v: string | null | undefined): string | null => (v ? v.slice(0, 10) : null);

function mapStation(f: RawFeature<RawStationProps>): SguGroundwaterStation | null {
  const p = f?.properties;
  if (!p || typeof p.platsbeteckning !== 'string' || typeof p.obsplatsnamn !== 'string') {
    return null;
  }
  const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
  const [lon, lat] = Array.isArray(coords) ? coords : [];
  return {
    id: p.platsbeteckning,
    name: p.obsplatsnamn,
    municipality: text(p.kommun),
    municipality_code: text(p.kommunkod),
    county: text(p.lan),
    county_code: text(p.lanskod),
    aquifer: text(p.akvifer_tx),
    soil_type: text(p.jordart_tx),
    latitude: num(lat),
    longitude: num(lon),
    started: day(p.fdat),
    ended: day(p.tdat),
  };
}

function mapLevel(f: RawFeature<RawLevelProps>): SguGroundwaterLevel | null {
  const p = f?.properties;
  if (!p || typeof p.obsdatum !== 'string') return null;
  return {
    observed_at: p.obsdatum,
    level_masl: num(p.grundvattenniva_m_o_h),
    level_below_ground_m: num(p.grundvattenniva_m_u_markyta),
    level_below_pipe_top_m: num(p.grundvattenniva_m_urok),
    method: text(p.metod_for_matning),
    remark: text(p.nivaanmarkning),
  };
}

function digits(value: string | number, length: number): string | null {
  const s = String(value).trim();
  return /^\d{1,4}$/.test(s) && s.length <= length ? s.padStart(length, '0') : null;
}

function stockholmDay(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm' }).format(d);
}

export type SguStationsOptions = {
  /** Two-digit county code, e.g. '12' for Skåne. */
  county?: string | number;
  /** Four-digit municipality code, e.g. '1280' for Malmö. Leading zeros are optional. */
  municipality?: string | number;
  /** Maximum number of stations, 1–1000. Default 100. */
  limit?: number;
};

export type SguLevelsOptions = {
  /** First day, YYYY-MM-DD. Default: 365 days ago (Europe/Stockholm). */
  from?: string;
  /** Last day, YYYY-MM-DD, inclusive. Default: no upper bound. */
  to?: string;
  /** Maximum number of measurements returned, newest first, 1–1000. Default 100. */
  limit?: number;
};

function clampLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(1000, Math.max(1, Math.trunc(value)));
}

export const sgu = {
  /**
   * SGU's national groundwater monitoring stations ("Grundvattennivåer,
   * observerade"). Filter by county and/or municipality code.
   */
  async groundwaterStations(
    options: SguStationsOptions = {},
  ): Promise<Envelope<SguGroundwaterStationList>> {
    const clauses: string[] = [];
    if (options.county !== undefined) {
      const code = digits(options.county, 2);
      if (!code) return emptyFor('not_found');
      clauses.push(`lanskod='${code}'`);
    }
    if (options.municipality !== undefined) {
      const code = digits(options.municipality, 4);
      if (!code) return emptyFor('not_found');
      clauses.push(`kommunkod='${code}'`);
    }
    const limit = clampLimit(options.limit, 100);
    const result = await fetchItems<RawStationProps>(
      'stationer',
      limit,
      clauses.length ? clauses.join(' AND ') : null,
    );
    if (result.kind !== 'ok') return emptyFor(result.kind);
    const stations: SguGroundwaterStation[] = [];
    for (const feature of result.body.features!) {
      const station = mapStation(feature);
      if (!station) return emptyFor('upstream_error');
      stations.push(station);
    }
    if (stations.length === 0) return emptyFor('not_found');
    return ok({ total: result.body.numberMatched!, stations }, makeMeta(SOURCE));
  },

  /**
   * Groundwater level measurements for one station, newest first. SGU's API
   * cannot sort or page by date, so svedata asks for a date range (default
   * the last 365 days) and sorts locally.
   */
  async groundwaterLevels(
    station: string,
    options: SguLevelsOptions = {},
  ): Promise<Envelope<SguGroundwaterLevels>> {
    if (!STATION_ID.test(station)) return emptyFor('not_found');
    const from = options.from ?? stockholmDay(-DEFAULT_LEVEL_DAYS);
    if (!DAY.test(from)) return emptyFor('not_found');
    if (options.to !== undefined && !DAY.test(options.to)) return emptyFor('not_found');
    const limit = clampLimit(options.limit, 100);

    const clauses = [`platsbeteckning='${station}'`, `obsdatum>='${from}'`];
    if (options.to) clauses.push(`obsdatum<='${options.to}'`);
    const where = clauses.join(' AND ');

    const levels: SguGroundwaterLevel[] = [];
    let matched = 0;
    for (let page = 0; page < MAX_LEVEL_PAGES; page++) {
      const result = await fetchItems<RawLevelProps>('nivaer', LEVELS_PAGE, where, levels.length);
      if (result.kind !== 'ok') return emptyFor(result.kind);
      matched = result.body.numberMatched!;
      const features = result.body.features!;
      for (const feature of features) {
        const level = mapLevel(feature);
        if (!level) return emptyFor('upstream_error');
        levels.push(level);
      }
      if (features.length === 0 || levels.length >= matched) break;
    }
    if (levels.length === 0) return emptyFor('not_found');
    levels.sort((a, b) => b.observed_at.localeCompare(a.observed_at));
    return ok(
      {
        station,
        from,
        to: options.to ?? null,
        total: matched,
        complete: matched <= levels.length,
        levels: levels.slice(0, limit),
      },
      makeMeta(SOURCE),
    );
  },
};

export { BASE_URL };
