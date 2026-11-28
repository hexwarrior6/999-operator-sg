import type { StyleSpecification } from 'maplibre-gl';

const source = 'singapore';
const attribution = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a> · ' +
  '<a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>';

export const dispatchMapStyle: StyleSpecification = {
  version: 8,
  glyphs: '/map/fonts/{fontstack}/{range}.pbf',
  sources: { [source]: { type: 'geojson', data: '/map/singapore.geojson', attribution, maxzoom: 14, tolerance: .15 } },
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': '#121e2d' } },
    { id: 'parks', type: 'fill', source, filter: ['==', ['get', 'kind'], 'park'],
      paint: { 'fill-color': '#19313a', 'fill-opacity': .8 } },
    { id: 'water', type: 'fill', source, filter: ['==', ['get', 'kind'], 'water'],
      paint: { 'fill-color': '#203f52' } },
    { id: 'access-streets', type: 'line', source, minzoom: 11, filter: ['==', ['get', 'kind'], 'local'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#355872', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, .45, 15, 1.85] } },
    { id: 'connections', type: 'line', source, filter: ['==', ['get', 'kind'], 'connector'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#456983', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, .32, 13, .9, 16, 2.4] } },
    { id: 'arterials', type: 'line', source, filter: ['==', ['get', 'kind'], 'arterial'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#587997', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, .65, 13, 1.65, 16, 3.2] } },
    { id: 'expressways', type: 'line', source, filter: ['==', ['get', 'kind'], 'expressway'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#7897ae', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, .9, 12, 1.65, 16, 3.7] } },
    { id: 'district-names', type: 'symbol', source, filter: ['==', ['get', 'kind'], 'place'],
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 9, 14, 14],
        'text-max-width': 9, 'text-letter-spacing': .08, 'text-transform': 'uppercase' },
      paint: { 'text-color': '#afc9d8', 'text-halo-color': '#101e2b', 'text-halo-width': 1.4 } },
  ],
};
