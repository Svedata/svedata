export type SguGroundwaterStation = {
  /** SGU's station id (`platsbeteckning`), e.g. '1000_2'. Use it with `groundwaterLevels()`. */
  id: string;
  name: string;
  municipality: string | null;
  /** Four-digit municipality code, e.g. '0563'. */
  municipality_code: string | null;
  county: string | null;
  /** Two-digit county code, e.g. '05'. */
  county_code: string | null;
  /** Aquifer type, e.g. 'jord , öppet magasin' (soil, unconfined). */
  aquifer: string | null;
  /** Soil type around the pipe, e.g. 'morän' (till). */
  soil_type: string | null;
  /** WGS84. Null if SGU publishes no position. */
  latitude: number | null;
  longitude: number | null;
  /** First day of measurements, YYYY-MM-DD. */
  started: string | null;
  /** Last day of measurements, YYYY-MM-DD. Null while the station is active. */
  ended: string | null;
};

export type SguGroundwaterStationList = {
  /** Number of stations that match the filter. */
  total: number;
  stations: SguGroundwaterStation[];
};

export type SguGroundwaterLevel = {
  /** Time of the measurement, ISO 8601 UTC. Manual readings are at 00:00:00Z. */
  observed_at: string;
  /** Level in metres above sea level (RH2000 where SGU has it). */
  level_masl: number | null;
  /** Depth to the water in metres below ground. */
  level_below_ground_m: number | null;
  /** Depth to the water in metres below the top of the pipe. */
  level_below_pipe_top_m: number | null;
  /** Measurement method, e.g. 'klucklod' (water-level tape) or 'tryckgivare' (pressure sensor). */
  method: string | null;
  /** SGU's quality remark, e.g. 'kontrollerad ingen anm' (checked, no remark). */
  remark: string | null;
};

export type SguGroundwaterLevels = {
  station: string;
  /** First day of the queried range, YYYY-MM-DD. */
  from: string;
  /** Last day of the queried range, YYYY-MM-DD, if one was set. */
  to: string | null;
  /** Number of measurements in the range. */
  total: number;
  /**
   * False when the range holds more measurements than svedata reads (5000).
   * The server does not sort, so `levels` is then an arbitrary subset:
   * narrow the range with `from` and `to`.
   */
  complete: boolean;
  /** Newest first. */
  levels: SguGroundwaterLevel[];
};
