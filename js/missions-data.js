// 기본 미션 카드 24장
// cat: obs 관찰·발견 / idea 아이디어·질문 / try 체험·도전 / feel 감성 기록
// when: 어떤 상황에 뽑힐 수 있는지 (sun 맑음, rain 비, move 이동 중, last 마지막 날, all 언제나)
export const CATS = {
  obs: { label: '관찰·발견', color: '#3E9C84', tint: 'var(--t-mint)' },
  idea: { label: '아이디어 질문', color: '#C98F1E', tint: 'var(--t-sun)' },
  try: { label: '체험·도전', color: '#D9603F', tint: 'var(--t-tom)' },
  feel: { label: '감성 기록', color: '#4F86B0', tint: 'var(--t-sky)' },
};

export const CONDS = [
  { id: 'sun', label: '맑음' },
  { id: 'rain', label: '비' },
  { id: 'move', label: '이동 중' },
  { id: 'last', label: '마지막 날' },
];

const c = (no, cat, title, where, level, time, tip, icons, when) => ({ id: `b${no}`, no, cat, title, where, level, time, tip, icons, when });

export const BASE_CARDS = [
  c(1, 'obs', '골목 고양이 찾기', '조용한 골목길', 1, '20분', '찾으면 사진 한 장', ['cat'], ['sun', 'last']),
  c(2, 'idea', '이 도시를 색 하나로?', '어디서나', 1, '5분', '그 색 물건 하나 찾기', ['palette'], ['all']),
  c(3, 'obs', '맨홀 뚜껑 무늬 모으기', '길 위 어디서나', 1, '틈틈이', '세 가지 무늬 찾기', ['camera'], ['sun', 'move']),
  c(4, 'obs', '창밖 풍경 다섯 가지', '기차·버스 창가', 1, '10분', '가장 이상한 것 하나 적기', ['train'], ['move', 'rain']),
  c(5, 'feel', '오늘의 소리 남기기', '어디서나', 1, '1분', '10초 녹음이나 글로', ['note'], ['all']),
  c(6, 'obs', '우산 색 세어 보기', '비 오는 거리', 1, '10분', '제일 많은 색은?', ['sign'], ['rain']),
  c(7, 'idea', '내가 여기 산다면?', '동네 산책길', 2, '30분', '살고 싶은 집 고르기', ['suitcase'], ['sun', 'last']),
  c(8, 'obs', '가장 오래된 간판', '오래된 상점가', 2, '30분', '간판 글씨 따라 그리기', ['sign'], ['sun', 'rain']),
  c(9, 'idea', '이 여행에 제목 붙이기', '어디서나', 1, '5분', '영화 제목처럼', ['book'], ['move', 'rain', 'last']),
  c(10, 'idea', '오늘 가장 잘한 선택', '숙소에서', 1, '5분', '내일의 나에게 한마디', ['note'], ['all']),
  c(11, 'idea', '공짜 기념품 모으기', '어디서나', 2, '틈틈이', '티켓·영수증·낙엽도 좋아요', ['suitcase'], ['all']),
  c(12, 'try', '사장님 추천 메뉴 묻기', '동네 찻집·식당', 2, '10분', '찻집 도장 받기', ['teacup', 'dango'], ['sun', 'rain']),
  c(13, 'try', '현지 말로 인사하기', '가게·숙소', 1, '틈틈이', '세 번 성공하면 쾅', ['note'], ['all']),
  c(14, 'try', '처음 보는 간식 먹기', '편의점·시장', 1, '10분', '맛을 별점으로', ['dango'], ['all']),
  c(15, 'try', '일부러 길 잃어 보기', '낯선 골목', 3, '30분', '지도 안 보고 한 블록', ['bridge'], ['sun']),
  c(16, 'try', '동네 마트 장보기', '현지 마트', 1, '20분', '제일 낯선 과일 사기', ['mug'], ['rain', 'last']),
  c(17, 'try', '버스 종점까지 타 보기', '버스·기차', 3, '1시간', '종점 풍경 한 장', ['train'], ['move']),
  c(18, 'obs', '이 동네 꽃과 나무', '공원·정원', 2, '20분', '이름 모르면 그려 두기', ['plant'], ['sun']),
  c(19, 'try', '절이나 신사 둘러보기', '가까운 절·신사', 2, '40분', '가장 조용한 곳 찾기', ['pagoda'], ['sun', 'rain']),
  c(20, 'feel', '하늘 사진 한 장', '어디서나', 1, '1분', '구름 모양 이름 짓기', ['camera'], ['sun', 'move']),
  c(21, 'feel', '엽서 한 장 쓰기', '조용한 카페', 2, '20분', '나에게 보내도 좋아요', ['mug', 'book'], ['rain', 'last']),
  c(22, 'feel', '같은 자리 아침과 밤', '숙소 근처', 2, '하루', '두 장 나란히 붙이기', ['camera'], ['sun', 'last']),
  c(23, 'feel', '대나무 숲 소리 듣기', '숲·공원', 2, '15분', '눈 감고 1분', ['bamboo'], ['sun']),
  c(24, 'feel', '떠나기 전 마지막 장면', '숙소·역', 1, '5분', '가장 아쉬운 것 적기', ['suitcase'], ['last', 'move']),
];

export const fits = (card, cond) => card.when.includes('all') || card.when.includes(cond);
