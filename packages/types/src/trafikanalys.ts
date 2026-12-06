export type TrafikanalysLang = 'sv' | 'en';

export type TrafikanalysProduct = {
  /** Product id used in queries, e.g. 't10011'. Names are not unique: several products are called 'Bussar'. */
  id: string;
  name: string;
};

export type TrafikanalysProductList = {
  products: TrafikanalysProduct[];
};

export type TrafikanalysValue = {
  /** Code to use in a filter, e.g. '101', or a keyword such as 'senaste' (latest). */
  id: string;
  label: string;
};

export type TrafikanalysVariable = {
  /** Variable (dimension) id, e.g. 'ar' (year) or 'drivm' (fuel). */
  id: string;
  label: string;
  values: TrafikanalysValue[];
};

export type TrafikanalysMeasure = {
  /** Measure id, e.g. 'itrfslut' (number in traffic at the end of the period). */
  id: string;
  label: string;
  description: string | null;
};

export type TrafikanalysStructure = {
  product: TrafikanalysProduct;
  variables: TrafikanalysVariable[];
  measures: TrafikanalysMeasure[];
};

export type TrafikanalysColumn = {
  id: string;
  label: string;
  kind: 'dimension' | 'measure';
  unit: string | null;
};

export type TrafikanalysTable = {
  product: TrafikanalysProduct;
  columns: TrafikanalysColumn[];
  /** One object per row, keyed by column id. Dimensions are labels, measures are numbers. */
  rows: Record<string, string | number | null>[];
};
