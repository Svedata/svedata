import type {
  Envelope,
  TrafikanalysColumn,
  TrafikanalysLang,
  TrafikanalysMeasure,
  TrafikanalysProduct,
  TrafikanalysProductList,
  TrafikanalysStructure,
  TrafikanalysTable,
  TrafikanalysVariable,
} from '@svedata/types';
import { empty, makeMeta, ok } from '../../lib/envelope.js';
import { svedataFetch } from '../../lib/http.js';

const SOURCE = 'trafikanalys';
const BASE_URL = 'https://api.trafa.se/api';
const TIMEOUT_MS = 30_000;
const ID = /^[A-Za-z0-9_]+$/;
// One selection token: `variable`, `measure` or `variable:value1,value2`.
const TOKEN = /^[A-Za-z0-9_]+(:[A-Za-z0-9_]+(,[A-Za-z0-9_]+)*)?$/;

type RawItem = {
  Name?: string;
  Label?: string;
  Type?: string;
  Selected?: boolean;
  Description?: string | null;
  StructureItems?: RawItem[];
};

type RawStructure = { StructureItems?: RawItem[] };

type RawColumn = { Name?: string; Type?: string; Value?: string; Unit?: string | null };
type RawCell = { Column?: string; IsMeasure?: boolean; Value?: string | null };
type RawData = {
  Header?: { Column?: RawColumn[] };
  Rows?: { Cell?: RawCell[] }[];
  Errors?: string[] | null;
  Name?: string | null;
  OriginalName?: string | null;
};

type ErrorKind = 'not_found' | 'rate_limited' | 'upstream_error';
type FetchResult<T> = { kind: 'ok'; body: T } | { kind: ErrorKind };

async function fetchJson<T>(
  endpoint: 'structure' | 'data',
  query: string,
  lang: TrafikanalysLang,
): Promise<FetchResult<T>> {
  const params = new URLSearchParams({ lang });
  if (query) params.set('query', query);
  let res: Response;
  try {
    res = await svedataFetch(`${BASE_URL}/${endpoint}?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'upstream_error' };
  }
  if (res.status === 404) return { kind: 'not_found' };
  if (res.status === 429) return { kind: 'rate_limited' };
  // A filter value the API does not know, such as `ar:1900`, makes it answer
  // 500 with a stack trace. The body is never passed on.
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

const text = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);

function toProduct(item: RawItem | undefined): TrafikanalysProduct | null {
  if (!item || typeof item.Name !== 'string' || typeof item.Label !== 'string') return null;
  return { id: item.Name, name: item.Label.trim() };
}

export type TrafikanalysOptions = {
  /** Language of labels. Default 'sv'. With 'en' the API shortens some labels to ids, e.g. 'Ar'. */
  lang?: TrafikanalysLang;
};

export const trafikanalys = {
  /** All statistics products Trafikanalys publishes through its API. */
  async products(options: TrafikanalysOptions = {}): Promise<Envelope<TrafikanalysProductList>> {
    const result = await fetchJson<RawStructure>('structure', '', options.lang ?? 'sv');
    if (result.kind !== 'ok') return emptyFor(result.kind);
    const items = result.body?.StructureItems;
    if (!Array.isArray(items)) return emptyFor('upstream_error');
    const products: TrafikanalysProduct[] = [];
    for (const item of items) {
      if (item?.Type !== 'P') continue;
      const product = toProduct(item);
      if (!product) return emptyFor('upstream_error');
      products.push(product);
    }
    if (products.length === 0) return emptyFor('upstream_error');
    return ok({ products }, makeMeta(SOURCE));
  },

  /**
   * The variables, their values and the measures of one product, e.g.
   * `structure('t10011')`. Use it to build a `data()` selection.
   */
  async structure(
    product: string,
    options: TrafikanalysOptions = {},
  ): Promise<Envelope<TrafikanalysStructure>> {
    if (!ID.test(product)) return emptyFor('not_found');
    const result = await fetchJson<RawStructure>('structure', product, options.lang ?? 'sv');
    if (result.kind !== 'ok') return emptyFor(result.kind);
    const items = result.body?.StructureItems;
    if (!Array.isArray(items)) return emptyFor('upstream_error');
    // The API lists every product as a `P` item and flags the one asked for.
    // An unknown product comes back as an empty list.
    if (items.length === 0) return emptyFor('not_found');
    const selected = toProduct(items.find((i) => i.Type === 'P' && i.Selected));
    if (!selected) return emptyFor('upstream_error');

    const variables: TrafikanalysVariable[] = [];
    const measures: TrafikanalysMeasure[] = [];
    for (const item of items) {
      if (typeof item?.Name !== 'string' || typeof item.Label !== 'string') continue;
      if (item.Type === 'D') {
        variables.push({
          id: item.Name,
          label: item.Label.trim(),
          values: (item.StructureItems ?? [])
            // 'DV' is a value, 'F' a keyword filter such as 'senaste'.
            .filter((v) => (v.Type === 'DV' || v.Type === 'F') && v.Name && v.Label)
            .map((v) => ({ id: v.Name!, label: v.Label!.trim() })),
        });
      } else if (item.Type === 'M') {
        measures.push({
          id: item.Name,
          label: item.Label.trim(),
          description: text(item.Description),
        });
      }
    }
    return ok({ product: selected, variables, measures }, makeMeta(SOURCE));
  },

  /**
   * Query a product. `selection` lists the measures and variables to include,
   * each variable optionally filtered: `data('t10011', ['itrfslut', 'ar:2023,2024', 'drivm'])`.
   * Look the ids up with `structure()`. At least one measure is needed for rows.
   * An unknown variable value (e.g. `ar:1900`) makes the API fail with a 500,
   * which becomes `upstream_error`.
   */
  async data(
    product: string,
    selection: string[],
    options: TrafikanalysOptions = {},
  ): Promise<Envelope<TrafikanalysTable>> {
    if (!ID.test(product) || selection.length === 0 || !selection.every((t) => TOKEN.test(t))) {
      return emptyFor('not_found');
    }
    const query = [product, ...selection].join('|');
    const result = await fetchJson<RawData>('data', query, options.lang ?? 'sv');
    if (result.kind !== 'ok') return emptyFor(result.kind);
    const body = result.body;
    if (!body || !Array.isArray(body.Header?.Column) || !Array.isArray(body.Rows)) {
      return emptyFor('upstream_error');
    }
    // Unknown products and variables are reported in `Errors` with HTTP 200.
    if (Array.isArray(body.Errors) && body.Errors.length > 0) return emptyFor('not_found');

    const columns: TrafikanalysColumn[] = [];
    for (const c of body.Header.Column) {
      if (typeof c?.Name !== 'string' || typeof c.Value !== 'string') {
        return emptyFor('upstream_error');
      }
      if (c.Type !== 'D' && c.Type !== 'M') return emptyFor('upstream_error');
      columns.push({
        id: c.Name,
        label: c.Value,
        kind: c.Type === 'M' ? 'measure' : 'dimension',
        unit: text(c.Unit),
      });
    }

    const rows: Record<string, string | number | null>[] = [];
    for (const raw of body.Rows) {
      if (!Array.isArray(raw?.Cell)) return emptyFor('upstream_error');
      const row: Record<string, string | number | null> = {};
      for (const cell of raw.Cell) {
        if (typeof cell?.Column !== 'string') return emptyFor('upstream_error');
        if (cell.IsMeasure) {
          const n =
            cell.Value === null || cell.Value === undefined || cell.Value.trim() === ''
              ? Number.NaN
              : Number(cell.Value);
          row[cell.Column] = Number.isFinite(n) ? n : null;
        } else {
          row[cell.Column] = cell.Value ?? null;
        }
      }
      rows.push(row);
    }
    if (rows.length === 0) return emptyFor('not_found');

    return ok(
      { product: { id: product, name: text(body.Name) ?? product }, columns, rows },
      makeMeta(SOURCE),
    );
  },
};

export { BASE_URL };
