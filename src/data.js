// 춘천 옥산포 전투 — 지도·부대·이야기 데이터
// 좌표: x 서→동(0~17), z 북→남(0~15). 북쪽이 적, 남쪽이 아군 후방.

export const W = 18, H = 16;
export const MAX_TURN = 6;
export const OBJECTIVE = { x: 10, z: 11 }; // 우편국(마을 중심)

// . 밭  R 도로  B 다리  ~ 강  f 여울  p 논(여름)  T 숲  ^ 고지(1단)  A 고지(2단)
// v 마을 길  h 초가집  P 우편국  w 돌담  t 참호  g 대전차포 진지
export const ASCII = [
  'TT.......R...^^AA^',
  'T........R....^^^.',
  '~~~~~~~~~B~~~~f~~~',
  '~~~~~~~~~B~~~~f~~~',
  'T........R....T.TT',
  'TT..pppppRpppp.TTT',
  'T...pppppRppppTTTT',
  '....pppppRpppp.TT^',
  '....ppppgRptt..T^^',
  'T......wwRwww...T^',
  'T.....hvvRvhv...T^',
  '^.....vhvRPvh...^A',
  '^^....vvhRvhv..^^A',
  '^^.......R....^^AA',
  'A^^......R...^^AAA',
  'AA^......R...^AAAA',
];

// cost: 이동 비용, veh: 차량 진입, cover: 0 없음 1 반엄폐 2 완전엄폐, conceal: 2칸 밖에서 숨음
export const TILE = {
  '.': { key: 'field', name: '밭', cost: 1, veh: true, cover: 0 },
  R: { key: 'road', name: '도로', cost: 1, veh: true, cover: 0 },
  B: { key: 'bridge', name: '다리', cost: 1, veh: true, cover: 0 },
  '~': { key: 'water', name: '소양강', cost: 99, veh: false, cover: 0, impass: true },
  f: { key: 'ford', name: '여울', cost: 4, veh: false, cover: 0, wet: true },
  p: { key: 'paddy', name: '논(여름)', cost: 2, veh: false, cover: 0 },
  T: { key: 'forest', name: '숲', cost: 2, veh: false, cover: 1, conceal: true },
  '^': { key: 'hill', name: '고지', cost: 2, veh: false, cover: 1, level: 1 },
  A: { key: 'hill2', name: '봉의산 자락', cost: 3, veh: false, cover: 1, level: 2 },
  v: { key: 'village', name: '마을 길', cost: 1, veh: true, cover: 1, conceal: true },
  h: { key: 'house', name: '초가집', cost: 2, veh: false, cover: 2, conceal: true, civil: true },
  P: { key: 'post', name: '우편국', cost: 2, veh: false, cover: 2, conceal: true, civil: true },
  w: { key: 'wall', name: '돌담', cost: 1, veh: false, cover: 1 },
  t: { key: 'trench', name: '참호', cost: 1, veh: false, cover: 2 },
  g: { key: 'gun', name: '대전차포 진지', cost: 1, veh: false, cover: 2 },
  c: { key: 'crater', name: '포탄 구덩이', cost: 2, veh: true, cover: 1, omni: true },
};

// 숲 지대 일부는 낮은 둔덕
export function baseLevel(ch, x, z) {
  const t = TILE[ch];
  if (t.level) return t.level;
  if (ch === 'T' && x >= 15 && z >= 6 && z <= 10) return 1;
  return 0;
}

// 숨은 조사 지점
export const SPOTS = [
  { x: 17, z: 12, key: 'notebook', name: '봉의산 관측 수첩', hint: '봉의산 꼭대기에 누군가 두고 간 물건이 있음' },
];

export const ITEMS = {
  mine: { name: '옥산포의 대전차 지뢰', text: '자주포 2대를 모두 멈춰 세우고 격파함. 대전차 무기가 모자랐던 개전 초, 대전차포와 육박 공격으로 자주포를 막은 기록을 기림.' },
  notebook: { name: '봉의산 관측 수첩', text: '봉의산 꼭대기에서 찾은 포병 관측 수첩. 이 전투에서 아군 포병 명중이 50%에서 65%로 오름.' },
  scope: { name: '낡은 정찰 망원경', text: '물러나던 적 정찰대장이 떨어뜨린 망원경. 렌즈 덮개 안쪽에 평양의 학교 이름이 새겨져 있음.' },
};

// 무기
export const WEAPON = {
  carbine: { name: 'M1 카빈', acc: 70, pow: 3, eff: 3, ammo: 8, supp: 3 },
  garand: { name: 'M1 개런드', acc: 75, pow: 4, eff: 4, ammo: 8, supp: 3 },
  mg: { name: 'M1919 기관총', acc: 60, pow: 3, eff: 5, ammo: 10, supp: 6, mg: true, noMoveFire: true },
  sniper: { name: 'M1903A4', acc: 90, pow: 7, eff: 8, ammo: 6, supp: 3 },
  atgun: { name: '57mm 대전차포', acc: 70, pow: 6, eff: 5, ammo: 4, supp: 3, at: true },
  none: { name: '무기 없음', acc: 0, pow: 0, eff: 0, ammo: 0 },
  mosin: { name: '모신나강', acc: 70, pow: 4, eff: 4, ammo: 99, supp: 3 },
  ppsh: { name: 'PPSh-41', acc: 70, pow: 4, eff: 2, ammo: 99, supp: 3, smg: true },
  dp27: { name: 'DP-27 경기관총', acc: 60, pow: 3, eff: 5, ammo: 99, supp: 5, mg: true, lmg: true },
  su76: { name: '76mm 포', acc: 60, pow: 5, eff: 5, ammo: 99, supp: 3, vehGun: true },
  tt33: { name: 'TT-33 권총', acc: 65, pow: 3, eff: 2, ammo: 99, supp: 2 },
  mortar: { name: '82mm 박격포', acc: 0, pow: 4, eff: 12, ammo: 4 },
};

// 아군 부대원
export const ALLIES = [
  {
    key: 'han', name: '한도윤', rank: '소위', role: '지휘', short: '도윤', color: '#3f7fd6',
    x: 8, z: 9, facing: 0, hp: 10, thr: 5, move: 4, weapon: 'carbine', leader: true,
    skill: { name: '불새의 깃발', text: '주변 3칸 아군 제압 −3, 그중 1명 다시 행동' },
    trait: '원칙주의 — 민간인 피해가 없으면 전공 가산',
    line: '한 명도 빠짐없이. 대답은 크게!',
  },
  {
    key: 'kang', name: '강철수', rank: '상사', role: '기관총', short: '철수', color: '#6b8f3a',
    x: 11, z: 8, facing: 0, hp: 10, thr: 7, move: 3, weapon: 'mg',
    skill: { name: '철벽', text: '경계 중 다가오는 적 2명까지 제압 사격 (상시)' },
    trait: '고참 — 제압 문턱 7, 대신 이동 3',
    line: '여기서부턴 못 지나간다.',
  },
  {
    key: 'jang', name: '장태호', rank: '병장', role: '대전차', short: '태호', color: '#c0662e',
    x: 8, z: 8, facing: 0, hp: 10, thr: 5, move: 4, weapon: 'garand', gunner: true,
    skill: { name: '전차 사냥', text: '자주포 뒤에서 육박 공격하면 피해 2배 (상시)' },
    trait: '다혈질 — 자주포가 보이면 이동 +1, 경계는 못 함',
    line: '마, 내 뒤에 서라!',
  },
  {
    key: 'baek', name: '백도진', rank: '일병', role: '저격', short: '도진', color: '#7a6bb0',
    x: 16, z: 8, facing: 0, hp: 10, thr: 5, move: 4, weapon: 'sniper', sniper: true,
    skill: { name: '한 발', text: '적 정찰대장을 쓰러뜨리면 적 전체 제압 문턱 −1 (상시)' },
    trait: '사냥꾼 — 숨은 채 쏜 첫 발은 위치가 안 드러남, 바로 옆에 아군이 있으면 명중 −10',
    line: '…바람이 바뀐다.',
  },
  {
    key: 'ma', name: '마영숙', rank: '민간인', role: '통신·관측', short: '영숙', color: '#c94f7c',
    x: 10, z: 11, facing: 0, hp: 8, thr: 5, move: 4, weapon: 'none', observer: true,
    skill: { name: '좌표 하달', text: '포병 사격을 다음 턴이 아니라 바로 떨어뜨림 (1회)' },
    trait: '꼼꼼함 — 적 행동 예고가 한 단계 자세해짐, 무기는 없음',
    line: '들리면 두 번 응답하세요.',
  },
  {
    key: 'yoon', name: '윤서하', rank: '소위', role: '의무', short: '서하', color: '#2f9a8f',
    x: 8, z: 11, facing: 0, hp: 10, thr: 5, move: 4, weapon: 'none', medic: true,
    skill: { name: '야전 수술', text: '바로 옆 전투 불능 부대원 1명을 체력 5로 복귀 (1회)' },
    trait: '단호함 — 응급 치료 2회(체력 +4, 제압 −3), 사격은 못 함',
    line: '누워요. 명령입니다.',
  },
];

// 적 부대 — wave: 등장하는 적 턴(0 = 시작부터)
export const ENEMIES = [
  { key: 'su1', name: '자주포 1호', kind: 'veh', x: 9, z: 1, facing: 2, hp: 14, thr: 6, move: 5, weapon: 'su76', armor: [2, 1, 0], wave: 0 },
  { key: 'su2', name: '자주포 2호', kind: 'veh', x: 9, z: 0, facing: 2, hp: 14, thr: 6, move: 5, weapon: 'su76', armor: [2, 1, 0], wave: 0 },
  { key: 'r1', name: '소총분대', kind: 'inf', x: 14, z: 4, facing: 2, hp: 10, thr: 5, move: 4, weapon: 'mosin', wave: 0 },
  { key: 'r2', name: '소총분대', kind: 'inf', x: 15, z: 4, facing: 2, hp: 10, thr: 5, move: 4, weapon: 'mosin', wave: 0 },
  { key: 'lee', name: '리명준', title: '정찰대장', kind: 'inf', x: 12, z: 1, facing: 2, hp: 10, thr: 6, move: 5, weapon: 'tt33', named: true, observer: true, wave: 0 },
  { key: 'mortar', name: '박격포조', kind: 'static', x: 15, z: 0, facing: 2, hp: 8, thr: 6, move: 0, weapon: 'mortar', wave: 0 },
  { key: 'r3', name: '소총분대', kind: 'inf', x: 8, z: 0, facing: 2, hp: 10, thr: 5, move: 4, weapon: 'mosin', wave: 2 },
  { key: 'lmg', name: '경기관총조', kind: 'inf', x: 11, z: 1, facing: 2, hp: 10, thr: 5, move: 4, weapon: 'dp27', wave: 2 },
  { key: 'smg', name: '기관단총분대', kind: 'inf', x: 17, z: 5, facing: 3, hp: 10, thr: 5, move: 4, weapon: 'ppsh', wave: 3, flank: true },
  { key: 'r5', name: '소총분대', kind: 'inf', x: 17, z: 6, facing: 3, hp: 10, thr: 5, move: 4, weapon: 'mosin', wave: 3, flank: true },
];

// 이야기 대사 — who: 아군 key 또는 'narr'(해설)·'lee'(적)
export const STORY = {
  intro: [
    { who: 'narr', text: '1950년 6월 25일 새벽, 춘천 옥산포. 소양강에 짙은 안개가 내려앉아 있음.' },
    { who: 'narr', text: '일요일이라 외출·외박을 나간 장병이 많았음. 남은 병력으로 강을 건너오는 적을 막아야 함. (기록)' },
    { who: 'han', text: '강 건너에서 쇳소리가 들립니다. 전원, 제자리.' },
    { who: 'ma', text: '여기는 우편국 교환대. 포대와 선이 이어졌어요. 호출부호는… \'불새\'로 할게요.' },
    { who: 'kang', text: '불새라. 타고 남은 데서 다시 난다는 새지. 나쁘지 않군.' },
    { who: 'jang', text: '마, 저기 쇳덩어리 온다! …근데 저걸 진짜 이 포로 세우나.' },
    { who: 'narr', text: '목표: 6턴 동안 우편국(마을 중심)을 지킬 것. 한도윤이 쓰러지면 패배.' },
    { who: 'narr', text: '자주포는 대전차포로 궤도를 맞혀 세운 뒤에만 수류탄 묶음 육박 공격으로 잡을 수 있음. 여름 논에는 차량이 들어가지 못함.' },
  ],
  t1hint: [
    { who: 'narr', text: '부대원을 누르면 갈 수 있는 칸이 표시됨. 적을 누르면 명중률 예측창이 뜨고, 확정을 누르면 사격함.' },
    { who: 'narr', text: '붉은 화살표는 적의 다음 행동 예고임. 지휘점으로 결사 사수·재행동·포병 사격을 쓸 수 있음.' },
  ],
  suSighted: [
    { who: 'jang', text: '…손이, 손이 안 움직인다. 저게 자주포가.' },
    { who: 'kang', text: '쇳덩어리라도 궤도는 끊어진다. 숨 쉬고 쏴라.' },
  ],
  immobilized: [{ who: 'jang', text: '궤도 끊었다! 이제 뒤로 돌아가서 묶음 던지면 된다!' }],
  vehKilled: [{ who: 'jang', text: '하나 잡았다…! 손 떨리는 건 나중에 떨자.' }],
  leeSeen: [{ who: 'lee', text: '강 건너 마을 북쪽. 저기 대전차포가 있다. 박격포, 좌표 받아라.' }],
  leeGone: [
    { who: 'lee', text: '…안경 쓴 소대장이라. 기억해 두지.' },
    { who: 'narr', text: '적 정찰대장이 물러남. 관측병을 잃은 적 박격포는 더 이상 쏘지 못함.' },
  ],
  flank: [{ who: 'ma', text: '동쪽 숲에서 발소리가 들려요. 강을 따라 돌아온 것 같아요.' }],
  flankNoMa: [{ who: 'han', text: '동쪽 숲이 수상하다. 측면을 조심해라.' }],
  fogLift: [{ who: 'narr', text: '안개가 걷힘. 시야가 3칸에서 5칸으로 넓어짐.' }],
  wave2: [{ who: 'baek', text: '다리 건너 더 온다. 기관총도 하나.' }],
  down: { who: 'yoon', text: '쓰러졌어요! 옆으로 가면 데려올 수 있어요.' },
  victory: [
    { who: 'narr', text: '해가 높이 뜰 무렵, 옥산포의 적은 더 나아가지 못함.' },
    { who: 'narr', text: '실제로 6사단은 춘천에서 사흘 넘게 버텨 북한 2군단의 서울 동남쪽 우회 포위 계획을 무산시킴. (기록)' },
    { who: 'han', text: '…전원, 이름 부른다. 대답은 크게.' },
  ],
  defeat: [{ who: 'narr', text: '옥산포가 뚫림. 다시 작전을 짜서 도전할 수 있음.' }],
};

export const PEOPLE = {
  narr: { name: '', color: '#8a8270' },
  lee: { name: '리명준 (적 정찰대장)', short: '명준', color: '#9b3b32' },
};
