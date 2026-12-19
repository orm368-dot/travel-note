// 종이 느낌 지도 스타일 (OpenFreeMap · OpenMapTiles 데이터)
// 아이보리 땅, 하늘색 물, 연한 초록 공원, 크림색 길. 장소 이름은 한국어가 있으면 한국어로.
const NAME = ['coalesce', ['get', 'name:ko'], ['get', 'name']];
// 가게·명소 점 색 (여행 핀과 헷갈리지 않게 흐린 색): 먹을 곳 살구, 볼거리 풀색, 쇼핑 회청, 교통 갈색, 그 밖은 크래프트
export const POI_GROUPS = {
  food: ['cafe', 'restaurant', 'fast_food', 'bar', 'beer', 'ice_cream', 'bakery', 'food_court', 'pub'],
  sight: ['attraction', 'museum', 'place_of_worship', 'monument', 'castle', 'art_gallery', 'viewpoint', 'zoo', 'theatre', 'park', 'garden'],
  shop: ['shop', 'grocery', 'clothing_store', 'gift', 'books', 'convenience', 'department_store', 'alcohol_shop', 'jewelry', 'bag', 'shoes'],
  move: ['railway', 'bus', 'ferry_terminal', 'aerialway', 'harbor'],
};
const POI_COLOR = ['match', ['get', 'class'],
  POI_GROUPS.food, '#D19A7E', POI_GROUPS.sight, '#8DB39A', POI_GROUPS.shop, '#93AEC4', POI_GROUPS.move, '#8C7660', '#C2A881'];
// 멀리서는 큰 곳(순위 높은 곳)만, 가까이 갈수록 작은 가게까지
const POI_FILTER = ['all', ['has', 'name'],
  ['any', ['>=', ['zoom'], 17], ['all', ['>=', ['zoom'], 16], ['<=', ['get', 'rank'], 25]], ['<=', ['get', 'rank'], 8]]];
const LABEL = { 'text-color': '#7A6650', 'text-halo-color': '#FBF6EC', 'text-halo-width': 1.4 };

export const PAPER_STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenFreeMap © OpenStreetMap' },
  },
  layers: [
    { id: 'paper', type: 'background', paint: { 'background-color': '#F4ECDC' } },
    { id: 'landuse-town', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial']]], paint: { 'fill-color': '#EFE4CF', 'fill-opacity': 0.7 } },
    { id: 'landcover-green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'forest', 'scrub']]], paint: { 'fill-color': '#DCE7C6', 'fill-opacity': 0.8 } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#D3E4BF', 'fill-opacity': 0.85 } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#BCD8E6' } },
    { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': '#A9CCDD', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2.4] } },
    { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#E8DAC2', 'fill-outline-color': '#DCCBAE' } },
    { id: 'road-path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14, filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]], paint: { 'line-color': '#CDB58F', 'line-width': 1, 'line-dasharray': [2, 2] } },
    { id: 'road-rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 9, filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': '#B9A487', 'line-width': 1.2, 'line-dasharray': [3, 2] } },
    { id: 'road-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#DCC8A6', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 8, 1, 16, 12] } },
    { id: 'road-minor', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFDF7', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 12, 0.8, 17, 9] } },
    { id: 'road-main', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#FFFDF7', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 8, 0.5, 16, 9] } },
    { id: 'road-motorway', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#F4D9A8', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 6, 0.6, 16, 10] } },
    { id: 'label-road', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14, layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: LABEL },
    { id: 'label-water', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#5B88A6', 'text-halo-color': '#E4F0F6', 'text-halo-width': 1.2 } },
    { id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: POI_FILTER, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 3, 18, 5], 'circle-color': POI_COLOR, 'circle-stroke-color': '#FFFDF7', 'circle-stroke-width': 1.5 } },
    { id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: POI_FILTER, layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-anchor': 'top', 'text-offset': [0, 0.6], 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, paint: { ...LABEL, 'text-color': '#6B5B4A', 'text-halo-width': 1.6 } },
    { id: 'label-place-small', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter']]], layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-letter-spacing': 0.05 }, paint: LABEL },
    { id: 'label-place', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village']]], layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 12, 12, 18] }, paint: { ...LABEL, 'text-color': '#5A4632' } },
  ],
};
