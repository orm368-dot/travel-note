import { picto } from './picto.js';

const SOON = {
  diary: ['book', '일기는', '사진 콜라주, 오려 붙인 글자 제목, 스티커 꾸미기'],
  map: ['sign', '지도는', '장소 핀, 추천·비추천, 날짜별 곡선 경로, 지도 저장'],
  mission: ['note', '미션은', '카드 3장 중 1장 고르기, 완료 도장, 수집 모음'],
};

export function renderSoon(view, route) {
  const [icon, name, desc] = SOON[route];
  view.innerHTML = `<div class="soon"><div aria-hidden="true">${picto(icon, 88)}</div><h1>${name} 다음 단계에서 만들어요</h1><p>${desc}</p></div>`;
}
