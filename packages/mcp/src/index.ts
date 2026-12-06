import { svedata } from '@svedata/data';

export { svedata };

export const tools = [
  {
    name: 'smhi_current',
    description: 'Hämta aktuellt väder för en svensk stad via SMHI.',
    inputSchema: {
      type: 'object',
      properties: {
        city: { type: 'string', description: 'Stadsnamn, t.ex. "Stockholm".' },
      },
      required: ['city'],
    },
  },
  {
    name: 'livsmedelsverket_search',
    description:
      'Sök livsmedel i Livsmedelsverkets livsmedelsdatabas på namn. Alla ord måste finnas i namnet. Ger nummer att använda med livsmedelsverket_food.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Ord i livsmedlets namn, t.ex. "havregryn".' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 500,
          description: 'Max antal träffar. Standard 25.',
        },
        lang: { type: 'string', enum: ['sv', 'en'], description: 'Språk. Standard "sv".' },
      },
      required: ['query'],
    },
  },
  {
    name: 'livsmedelsverket_food',
    description:
      'Hämta ett livsmedel med alla näringsvärden (per 100 g ätlig del) från Livsmedelsverket.',
    inputSchema: {
      type: 'object',
      properties: {
        number: {
          type: 'integer',
          minimum: 1,
          description: 'Livsmedlets nummer från livsmedelsverket_search.',
        },
        lang: { type: 'string', enum: ['sv', 'en'], description: 'Språk. Standard "sv".' },
      },
      required: ['number'],
    },
  },
  {
    name: 'sgu_groundwater_stations',
    description:
      'Lista SGU:s grundvattenstationer, valfritt filtrerade på län eller kommun. Ger stations-id att använda med sgu_groundwater_levels.',
    inputSchema: {
      type: 'object',
      properties: {
        county: { type: 'string', description: 'Tvåsiffrig länskod, t.ex. "12" för Skåne.' },
        municipality: {
          type: 'string',
          description: 'Fyrsiffrig kommunkod, t.ex. "1280" för Malmö.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 1000,
          description: 'Max antal stationer. Standard 100.',
        },
      },
    },
  },
  {
    name: 'sgu_groundwater_levels',
    description:
      'Hämta uppmätta grundvattennivåer för en SGU-station, nyast först. Standard är senaste 365 dagarna.',
    inputSchema: {
      type: 'object',
      properties: {
        station: {
          type: 'string',
          description: 'Stations-id från sgu_groundwater_stations, t.ex. "1000_2".',
        },
        from: { type: 'string', description: 'Första dag, ÅÅÅÅ-MM-DD.' },
        to: { type: 'string', description: 'Sista dag, ÅÅÅÅ-MM-DD.' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 1000,
          description: 'Max antal mätningar. Standard 100.',
        },
      },
      required: ['station'],
    },
  },
  {
    name: 'trafikanalys_products',
    description: 'Lista statistikprodukter hos Trafikanalys (fordon, trafik, olyckor m.m.).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'trafikanalys_structure',
    description:
      'Visa variabler, värden och mått för en Trafikanalys-produkt. Används för att bygga ett trafikanalys_data-anrop.',
    inputSchema: {
      type: 'object',
      properties: {
        product: {
          type: 'string',
          description: 'Produkt-id från trafikanalys_products, t.ex. "t10011".',
        },
      },
      required: ['product'],
    },
  },
  {
    name: 'trafikanalys_data',
    description:
      'Hämta statistik från Trafikanalys. selection listar mått och variabler, variabler kan filtreras med kolon, t.ex. ["itrfslut", "ar:2023,2024", "drivm"].',
    inputSchema: {
      type: 'object',
      properties: {
        product: { type: 'string', description: 'Produkt-id, t.ex. "t10011".' },
        selection: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          description: 'Mått och variabler, valfritt med filter ("variabel:värde1,värde2").',
        },
      },
      required: ['product', 'selection'],
    },
  },
] as const;
