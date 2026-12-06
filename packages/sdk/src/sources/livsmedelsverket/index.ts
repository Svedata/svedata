import type {
  Envelope,
  LivsmedelsverketFood,
  LivsmedelsverketFoodList,
  LivsmedelsverketFoodSummary,
  LivsmedelsverketLang,
  LivsmedelsverketNutrient,
} from '@svedata/types';
import { empty, makeMeta, ok } from '../../lib/envelope.js';
import { svedataFetch } from '../../lib/http.js';

const SOURCE = 'livsmedelsverket';
const BASE_URL = 'https://dataportal.livsmedelsverket.se/livsmedel/api/v1';
const TIMEOUT_MS = 30_000;
// The API has no text search. search() downloads the whole catalogue (about
// 2600 foods, 1.5 MB) page by page and filters it locally. Cache it for an
// hour so repeated searches do not hit the API again.
const PAGE_SIZE = 500;
const MAX_PAGES = 20;
const CACHE_TTL_MS = 60 * 60 * 1000;
const LANG_ID: Record<LivsmedelsverketLang, number> = { sv: 1, en: 2 };

type RawFood = {
  livsmedelsTypId?: number;
  nummer?: number;
  version?: string;
  namn?: string;
  vetenskapligtNamn?: string;
  projekt?: string;
  analys?: string;
  tillagningsmetod?: string;
};

type RawPage = {
  _meta?: { totalRecords?: number; offset?: number; count?: number };
  livsmedel?: RawFood[];
};

type RawNutrient = {
  namn?: string;
  euroFIRkod?: string;
  varde?: number;
  enhet?: string;
  matrisenhet?: string;
  vardetyp?: string;
  ursprung?: string;
  metodtyp?: string;
};

type ErrorKind = 'not_found' | 'rate_limited' | 'upstream_error';
type FetchResult<T> = { kind: 'ok'; body: T } | { kind: ErrorKind };

async function fetchJson<T>(path: string, lang: LivsmedelsverketLang): Promise<FetchResult<T>> {
  const sep = path.includes('?') ? '&' : '?';
  let res: Response;
  try {
    res = await svedataFetch(`${BASE_URL}${path}${sep}sprak=${LANG_ID[lang]}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'upstream_error' };
  }
  // The API answers 404 for an unknown food and 400 for a non-numeric id.
  if (res.status === 404 || res.status === 400) return { kind: 'not_found' };
  if (res.status === 429) return { kind: 'rate_limited' };
  if (!res.ok) return { kind: 'upstream_error' };
  try {
    return { kind: 'ok', body: (await res.json()) as T };
  } catch {
    return { kind: 'upstream_error' };
  }
}

function emptyFor<T>(kind: ErrorKind): Envelope<T> {
  return empty(makeMeta(SOURCE, kind === 'rate_limited' ? 0 : null, false, kind));
}

function mapFood(raw: RawFood | null | undefined): LivsmedelsverketFoodSummary | null {
  if (!raw || typeof raw.nummer !== 'number' || typeof raw.namn !== 'string') return null;
  if (typeof raw.version !== 'string') return null;
  // 1 = analysed, 2 = calculated. Anything else means the schema changed.
  const type =
    raw.livsmedelsTypId === 1 ? 'analysed' : raw.livsmedelsTypId === 2 ? 'calculated' : null;
  if (!type) return null;
  const text = (v: string | undefined): string | null => (v && v.trim() ? v : null);
  return {
    number: raw.nummer,
    name: raw.namn,
    scientific_name: text(raw.vetenskapligtNamn),
    type,
    project: text(raw.projekt),
    analysis: text(raw.analys),
    preparation: text(raw.tillagningsmetod),
    version: raw.version,
  };
}

function mapFoods(raws: RawFood[]): LivsmedelsverketFoodSummary[] | null {
  const foods: LivsmedelsverketFoodSummary[] = [];
  for (const raw of raws) {
    const food = mapFood(raw);
    if (!food) return null;
    foods.push(food);
  }
  return foods;
}

function mapNutrients(raws: RawNutrient[]): LivsmedelsverketNutrient[] | null {
  const out: LivsmedelsverketNutrient[] = [];
  for (const r of raws) {
    if (!r || typeof r.namn !== 'string' || typeof r.varde !== 'number') return null;
    if (typeof r.enhet !== 'string') return null;
    out.push({
      name: r.namn,
      code: r.euroFIRkod ?? null,
      value: r.varde,
      unit: r.enhet,
      basis: r.matrisenhet ?? null,
      value_type: r.vardetyp ?? null,
      origin: r.ursprung ?? null,
      method: r.metodtyp ?? null,
    });
  }
  return out;
}

type Catalogue = { at: number; foods: LivsmedelsverketFoodSummary[] };
const catalogueCache = new Map<LivsmedelsverketLang, Catalogue>();

/** Test helper: forget the cached catalogue. Not part of the public API. */
export function clearLivsmedelsverketCache(): void {
  catalogueCache.clear();
}

async function loadCatalogue(
  lang: LivsmedelsverketLang,
): Promise<
  { kind: 'ok'; foods: LivsmedelsverketFoodSummary[]; cached: boolean } | { kind: ErrorKind }
> {
  const hit = catalogueCache.get(lang);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return { kind: 'ok', foods: hit.foods, cached: true };
  }
  const foods: LivsmedelsverketFoodSummary[] = [];
  let total = Infinity;
  for (let page = 0; foods.length < total && page < MAX_PAGES; page++) {
    const result = await fetchJson<RawPage>(
      `/livsmedel?offset=${foods.length}&limit=${PAGE_SIZE}`,
      lang,
    );
    if (result.kind !== 'ok') return result;
    const { body } = result;
    if (!Array.isArray(body?.livsmedel) || typeof body._meta?.totalRecords !== 'number') {
      return { kind: 'upstream_error' };
    }
    const mapped = mapFoods(body.livsmedel);
    if (!mapped || mapped.length === 0) return { kind: 'upstream_error' };
    foods.push(...mapped);
    total = body._meta.totalRecords;
  }
  // Do not cache or return a partial catalogue.
  if (foods.length < total) return { kind: 'upstream_error' };
  catalogueCache.set(lang, { at: Date.now(), foods });
  return { kind: 'ok', foods, cached: false };
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export type LivsmedelsverketOptions = {
  /** Language of names and descriptions. Default 'sv'. */
  lang?: LivsmedelsverketLang;
};

export type LivsmedelsverketFoodsOptions = LivsmedelsverketOptions & {
  /** Page size, 1–500. Default 50. */
  limit?: number;
  /** Zero-based offset. Default 0. */
  offset?: number;
};

export type LivsmedelsverketSearchOptions = LivsmedelsverketOptions & {
  /** Maximum number of hits, 1–500. Default 25. */
  limit?: number;
};

export const livsmedelsverket = {
  /** One page of the food catalogue, in the order Livsmedelsverket lists it. */
  async foods(
    options: LivsmedelsverketFoodsOptions = {},
  ): Promise<Envelope<LivsmedelsverketFoodList>> {
    const lang = options.lang ?? 'sv';
    const limit = clampInt(options.limit, 50, 1, PAGE_SIZE);
    const offset = clampInt(options.offset, 0, 0, Number.MAX_SAFE_INTEGER);
    const result = await fetchJson<RawPage>(`/livsmedel?offset=${offset}&limit=${limit}`, lang);
    if (result.kind !== 'ok') return emptyFor(result.kind);
    const { body } = result;
    if (!Array.isArray(body?.livsmedel) || typeof body._meta?.totalRecords !== 'number') {
      return emptyFor('upstream_error');
    }
    const foods = mapFoods(body.livsmedel);
    if (!foods) return emptyFor('upstream_error');
    return ok({ total: body._meta.totalRecords, offset, foods }, makeMeta(SOURCE));
  },

  /**
   * Find foods by name. Every word in `query` must appear in the name,
   * ignoring case. The API has no search endpoint, so this filters the full
   * catalogue locally; the first call downloads about 1.5 MB, later calls
   * within an hour use the cached copy (`meta.cached` is then true).
   */
  async search(
    query: string,
    options: LivsmedelsverketSearchOptions = {},
  ): Promise<Envelope<LivsmedelsverketFoodList>> {
    const lang = options.lang ?? 'sv';
    const limit = clampInt(options.limit, 25, 1, PAGE_SIZE);
    const words = query
      .toLocaleLowerCase(lang)
      .split(/\s+/)
      .filter((w) => w.length > 0);
    const catalogue = await loadCatalogue(lang);
    if (catalogue.kind !== 'ok') return emptyFor(catalogue.kind);
    const hits = catalogue.foods.filter((f) => {
      const name = f.name.toLocaleLowerCase(lang);
      return words.every((w) => name.includes(w));
    });
    if (hits.length === 0) return emptyFor('not_found');
    return ok(
      { total: hits.length, offset: 0, foods: hits.slice(0, limit) },
      makeMeta(SOURCE, null, catalogue.cached),
    );
  },

  /** One food with all its nutrient values (per 100 g edible part unless `basis` says otherwise). */
  async food(
    number: number,
    options: LivsmedelsverketOptions = {},
  ): Promise<Envelope<LivsmedelsverketFood>> {
    const lang = options.lang ?? 'sv';
    if (!Number.isInteger(number) || number <= 0) return emptyFor('not_found');
    const [food, nutrients] = await Promise.all([
      fetchJson<RawFood>(`/livsmedel/${number}`, lang),
      fetchJson<RawNutrient[]>(`/livsmedel/${number}/naringsvarden`, lang),
    ]);
    if (food.kind !== 'ok') return emptyFor(food.kind);
    if (nutrients.kind !== 'ok') return emptyFor(nutrients.kind);
    const summary = mapFood(food.body);
    if (!summary || !Array.isArray(nutrients.body)) return emptyFor('upstream_error');
    const mapped = mapNutrients(nutrients.body);
    if (!mapped) return emptyFor('upstream_error');
    return ok({ ...summary, nutrients: mapped }, makeMeta(SOURCE));
  },
};

export { BASE_URL };
