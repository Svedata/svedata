import { smhi } from './sources/smhi/index.js';
import { riksbanken } from './sources/riksbanken/index.js';
import { scb } from './sources/scb/index.js';
import { riksdagen } from './sources/riksdagen/index.js';
import { nordpool } from './sources/nordpool/index.js';
import { trafikverket } from './sources/trafikverket/index.js';
import { polisen } from './sources/polisen/index.js';
import { kolada } from './sources/kolada/index.js';
import { arbetsformedlingen } from './sources/arbetsformedlingen/index.js';
import { krisinformation } from './sources/krisinformation/index.js';
import { svk } from './sources/svk/index.js';
import { skolverket } from './sources/skolverket/index.js';
import { visitsweden } from './sources/visitsweden/index.js';
import { hav } from './sources/hav/index.js';
import { livsmedelsverket } from './sources/livsmedelsverket/index.js';
import { sgu } from './sources/sgu/index.js';

export const svedata = {
  smhi,
  riksbanken,
  scb,
  riksdagen,
  nordpool,
  trafikverket,
  polisen,
  kolada,
  arbetsformedlingen,
  krisinformation,
  svk,
  skolverket,
  visitsweden,
  hav,
  livsmedelsverket,
  sgu,
} as const;

export type {
  Envelope,
  Meta,
  MetaError,
  Money,
  Lang,
  SmhiCurrentWeather,
  CurrencyCode,
  RiksbankenExchange,
  RiksbankenPolicyRate,
  RiksbankenHistory,
  RiksbankenHistoryPoint,
  ScbLang,
  ScbTableSummary,
  ScbTable,
  ScbSearchResult,
  ScbDataset,
  RiksdagenDocument,
  RiksdagenDocumentList,
  RiksdagenMember,
  RiksdagenMemberList,
  RiksdagenDocumentType,
  NordpoolArea,
  NordpoolPricePoint,
  NordpoolDailyPrices,
  TrafikverketTrainAnnouncement,
  TrafikverketTrainsResult,
  TrafikverketSituation,
  TrafikverketSituationsResult,
  PolisenEvent,
  PolisenEventsResult,
  KoladaKpi,
  KoladaKpiSearchResult,
  KoladaMunicipality,
  KoladaMunicipalityList,
  KoladaMunicipalityType,
  KoladaGender,
  KoladaDataPoint,
  KoladaData,
  ArbetsformedlingenJobAd,
  ArbetsformedlingenSearchResult,
  KrisinformationArea,
  KrisinformationLink,
  KrisinformationNews,
  KrisinformationNewsList,
  SvkFlowPoint,
  SvkFlows,
  SvkPricePoint,
  SvkDayAheadPrices,
  SvkDatasetList,
  SkolverketSchoolType,
  SkolverketPage,
  SkolverketEducation,
  SkolverketEducationList,
  SkolverketEventLocation,
  SkolverketEvent,
  SkolverketEventList,
  SkolverketProvider,
  SkolverketProviderList,
  VisitSwedenType,
  VisitSwedenItem,
  VisitSwedenSearchResult,
  HavAdvice,
  HavAbnormalSituation,
  HavBathingWater,
  HavBathingWaterList,
  HavMeasurement,
  HavSampleResult,
  HavResults,
  HavForecastPoint,
  HavForecast,
  HavForecastList,
  LivsmedelsverketLang,
  LivsmedelsverketFoodSummary,
  LivsmedelsverketFoodList,
  LivsmedelsverketNutrient,
  LivsmedelsverketFood,
  SguGroundwaterStation,
  SguGroundwaterStationList,
  SguGroundwaterLevel,
  SguGroundwaterLevels,
} from '@svedata/types';

export default svedata;
