export type LivsmedelsverketLang = 'sv' | 'en';

export type LivsmedelsverketFoodSummary = {
  /** Livsmedelsverket's id for the food (`nummer`). */
  number: number;
  name: string;
  /** Latin name, set for raw materials only. */
  scientific_name: string | null;
  /** `analysed` foods were measured in a lab; `calculated` ones come from recipes. */
  type: 'analysed' | 'calculated';
  /** Latest project the food was part of, e.g. '2016 Cereals'. */
  project: string | null;
  /** Which products went into the analysed sample, as free text. */
  analysis: string | null;
  /** Cooking method, for calculated foods. */
  preparation: string | null;
  /** When the record was last updated, ISO 8601 without offset (Swedish local time). */
  version: string;
};

export type LivsmedelsverketFoodList = {
  total: number;
  offset: number;
  foods: LivsmedelsverketFoodSummary[];
};

export type LivsmedelsverketNutrient = {
  name: string;
  /** EuroFIR component code. Energy in kJ and kcal share `ENERC`; tell them apart by `unit`. */
  code: string | null;
  value: number;
  unit: string;
  /** What the value refers to, e.g. '100 g ätlig del' (100 g edible part). */
  basis: string | null;
  /** How the value was obtained, e.g. 'Bästa skattning'. */
  value_type: string | null;
  origin: string | null;
  method: string | null;
};

export type LivsmedelsverketFood = LivsmedelsverketFoodSummary & {
  nutrients: LivsmedelsverketNutrient[];
};
