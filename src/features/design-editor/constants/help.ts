import { PROPERTY_GROUPS } from './properties';
export type DesignHelp = {
  description: string;
  example: string;
  category?: string;
};
const entries: Record<string, [string, string]> = {
  width: ['요소의 너비. %는 부모 너비에 비례합니다.', '240px'],
  height: ['요소의 높이. auto는 내용에 맞춥니다.', '120px'],
  'min-width': ['줄어들 수 있는 최소 너비.', '120px'],
  'max-width': ['늘어날 수 있는 최대 너비.', '640px'],
  'min-height': ['내용이 적어도 유지할 최소 높이.', '80px'],
  'max-height': ['높이의 상한. 넘치는 내용은 overflow로 조절합니다.', '320px'],
  'aspect-ratio': [
    '가로세로 비율. 한쪽 크기가 auto일 때 비율을 유지합니다.',
    '16 / 9',
  ],
  position: [
    'static은 기본 흐름, relative는 원래 자리, absolute는 위치 기준 부모, fixed는 화면 기준입니다.',
    'relative',
  ],
  top: ['위쪽 기준선과의 거리. static에서는 적용되지 않습니다.', '16px'],
  right: [
    '오른쪽 기준선과의 거리. 양쪽 지정 시 크기도 바뀔 수 있습니다.',
    '16px',
  ],
  bottom: ['아래쪽 기준선과의 거리. static에서는 적용되지 않습니다.', '16px'],
  left: ['왼쪽 기준선과의 거리. static에서는 적용되지 않습니다.', '24px'],
  translate: [
    '원래 배치에서 가로·세로로 이동한 거리입니다. 고정 위치나 도형을 드래그하면 이 값이 바뀝니다.',
    '24px 16px',
  ],
  'z-index': ['겹침 순서. 같은 쌓임 맥락에서 큰 값이 앞에 옵니다.', '10'],
  margin: [
    '요소 바깥 여백. 네 값은 위·오른쪽·아래·왼쪽 순서입니다.',
    '16px 24px',
  ],
  padding: ['테두리와 내부 내용 사이의 여백.', '16px 24px'],
  gap: ['Flex 또는 Grid 내부 요소 사이의 간격.', '16px'],
  'row-gap': ['Flex 또는 Grid 행 사이의 간격.', '24px'],
  'column-gap': ['Flex 또는 Grid 열 사이의 간격.', '16px'],
  display: [
    'flex는 한 방향, grid는 격자 배치. none은 요소를 숨깁니다.',
    'flex',
  ],
  'flex-direction': [
    'Flex 내부를 가로(row) 또는 세로(column)로 배치합니다.',
    'column',
  ],
  'flex-wrap': ['Flex 내부 요소가 다음 줄로 넘어갈지 정합니다.', 'wrap'],
  'justify-content': ['진행 방향의 공간을 배분합니다.', 'space-between'],
  'align-items': ['내부 요소를 교차 방향으로 정렬합니다.', 'center'],
  'align-self': ['선택한 자식 하나의 교차 방향 정렬입니다.', 'end'],
  'flex-grow': ['남는 공간을 나눠 갖는 비율. 0은 늘어나지 않습니다.', '1'],
  'flex-shrink': ['공간 부족 시 줄어드는 비율. 0은 줄어들지 않습니다.', '0'],
  'grid-template-columns': ['Grid 열 개수와 각 열의 크기.', 'repeat(3, 1fr)'],
  'grid-template-rows': ['Grid 행 개수와 각 행의 높이.', '80px 120px'],
  'grid-column': ['차지할 시작 열과 끝 열.', '1 / 3'],
  'grid-row': ['차지할 시작 행과 끝 행.', '1 / 3'],
  overflow: ['visible은 표시, hidden은 잘라내기, auto는 스크롤입니다.', 'auto'],
  'background-color': ['요소의 배경 색상.', '#dbeafe'],
  'background-image': [
    '배경 이미지 또는 그라데이션. 아래 편집기로 색과 각도를 조절합니다.',
    'linear-gradient(90deg, #2563eb, #a78bfa)',
  ],
  'background-size': [
    'cover는 영역 채우기, contain은 이미지 전체 맞춤입니다.',
    'cover',
  ],
  'background-position': ['배경 이미지의 기준 위치.', 'center'],
  'background-repeat': ['배경 이미지의 반복 방향.', 'no-repeat'],
  'font-family': [
    '문서에 포함되거나 기기에 설치된 글꼴을 사용합니다.',
    'Pretendard, sans-serif',
  ],
  'font-size': ['글자 크기.', '24px'],
  'font-weight': ['글자 굵기. 400은 보통, 700은 굵게입니다.', '700'],
  color: ['글자와 currentColor 아이콘의 색상.', '#2563eb'],
  'text-align': ['문단 내부 글자의 가로 정렬.', 'center'],
  'line-height': ['줄 높이. 단위 없는 값은 글자 크기의 배수입니다.', '1.6'],
  'letter-spacing': ['글자 사이의 간격.', '2px'],
  'text-decoration': ['밑줄 또는 취소선 등의 장식.', 'underline'],
  opacity: ['자식 전체를 포함한 불투명도. 0은 투명, 1은 불투명입니다.', '0.5'],
  'box-shadow': [
    '상자 그림자. 가로·세로 이동, 흐림, 색상 순서입니다.',
    '4px 8px 16px #64748b',
  ],
  'text-shadow': [
    '글자 그림자. 가로·세로 이동, 흐림, 색상 순서입니다.',
    '2px 2px 4px #64748b',
  ],
  filter: ['밝기나 흐림 등의 시각 효과.', 'blur(2px)'],
  transform: [
    '이동·회전·확대를 조합합니다. 기존 변환을 덮어씁니다.',
    'rotate(8deg)',
  ],
  rotate: ['중심 기준 회전 각도.', '15deg'],
  scale: ['표시 배율. 1은 원래 크기입니다.', '1.2'],
  'object-fit': [
    'cover는 일부를 자르고 contain은 이미지 전체를 보존합니다.',
    'contain',
  ],
  'object-position': ['이미지 상자 안에서 이미지의 기준 위치.', 'center top'],
};
const tools: Record<string, [string, string]> = {
  '색상 입력': [
    '색상 선택기를 사용하거나 HEX, RGB, RGBA 값을 입력합니다. 아래 팔레트에서 최근 색상을 다시 사용할 수 있습니다.',
    '#2563eb / rgba(37, 99, 235, 0.5)',
  ],
  '색상 투명도': [
    '색상 하나의 불투명도입니다. 0%는 투명, 100%는 불투명입니다.',
    '50%',
  ],
  '그라데이션 유형': [
    '선형은 한 방향으로, 원형은 중심에서 바깥으로 색상이 변합니다.',
    'linear-gradient(90deg, #2563eb, #a78bfa)',
  ],
  '그라데이션 각도': [
    '선형 그라데이션의 진행 방향입니다. 90도는 왼쪽에서 오른쪽입니다.',
    '90deg',
  ],
  '색상 지점 위치': [
    '각 색상이 놓이는 위치를 0~100%로 지정합니다.',
    '0% → 50% → 100%',
  ],
  '색상 지점 추가': [
    '그라데이션에 새 색상 지점을 넣습니다. 색상과 위치를 조절하세요.',
    '파랑 → 보라 → 흰색',
  ],
  '색상 지점 삭제': [
    '해당 색상 지점을 제거합니다. 최소 두 지점은 유지합니다.',
    '세 지점 → 두 지점',
  ],
  '새 그라데이션 만들기': [
    '현재 배경을 두 색상의 선형 그라데이션으로 교체합니다.',
    'linear-gradient(135deg, #2563eb, #a78bfa)',
  ],
  '편집 가이드': [
    '화면 또는 왼쪽 레이어에서 요소 선택 → 오른쪽 속성 조절 → 드래그로 이동 → 내보내기. Ctrl/Cmd+클릭은 다중 선택, Ctrl/Cmd+Z는 실행 취소입니다. Alt+드래그로 Flex/Grid 순서·칸을 바꿉니다. 색상·그라데이션 정의는 보존되며 이동 레이어에서는 제외됩니다.',
    '선택 → 수정 → 이동 → 내보내기',
  ],
  '수정 범위': [
    '선택 요소만 수정하거나 공통 클래스의 모든 요소에 적용합니다.',
    '선택한 요소만 / 클래스 .card',
  ],
  '현재 반응형 구간에만 적용': [
    '현재 너비에 맞는 미디어 구간에만 적용합니다. 다른 너비도 확인하세요.',
    '모바일 구간에서만 수정',
  ],
  '문서 CSS 변수': [
    '공유 색상·간격 변수. 사용하는 모든 요소가 함께 바뀝니다.',
    '--brand: #2563eb',
  ],
  이름: ['레이어 검색에 사용할 이름입니다.', '메인 카드'],
  텍스트: ['직접 텍스트를 수정합니다. 자식 요소는 유지됩니다.', '새로운 제목'],
  '부모 레이어': [
    '소속 컨테이너를 바꿉니다. 새 부모의 배치와 잘림 설정이 적용됩니다.',
    '카드 → 콘텐츠 영역',
  ],
  '자유 배치로 전환': [
    '문서 흐름에서 분리해 absolute로 배치합니다. 다른 화면 너비도 확인하세요.',
    '문서 흐름 → 자유 위치',
  ],
  '이전 배치로 복원': [
    '자유 배치 전 위치·크기·여백을 복원합니다.',
    '자유 위치 → 원래 배치',
  ],
  '이미지 교체': ['선택한 이미지 파일을 교체합니다.', 'PNG · JPEG · WebP'],
  '이미지 원본 비율 유지': [
    '원본 비율을 사용합니다. 너비와 높이를 모두 고정하면 비율이 달라질 수 있습니다.',
    '160 × 90 → 320 × 180',
  ],
  '배경 이미지 업로드': [
    '선택 요소에 배경 이미지를 넣습니다. 크기와 위치도 조절하세요.',
    'background-size: cover',
  ],
  '가로 →': [
    '컨테이너 내부를 가로로 나란히 배치합니다.',
    'flex-direction: row',
  ],
  '세로 ↓': [
    '컨테이너 내부를 위에서 아래로 배치합니다.',
    'flex-direction: column',
  ],
  '격자 열 수': [
    '컨테이너 내부를 같은 너비의 2~4열로 나눕니다.',
    'repeat(3, minmax(0, 1fr))',
  ],
  '너비 맞춤': [
    '두 개 이상 선택한 요소의 너비를 첫 선택 요소에 맞춥니다.',
    '120 · 180 → 120 · 120px',
  ],
  '높이 맞춤': [
    '두 개 이상 선택한 요소의 높이를 첫 선택 요소에 맞춥니다.',
    '80 · 120 → 80 · 80px',
  ],
  '스타일 복사': [
    '하나의 요소에서 색상·글꼴·테두리·효과를 복사합니다.',
    '원본 카드의 외형 복사',
  ],
  '스타일 붙여넣기': [
    '복사한 외형을 적용합니다. 위치와 내용은 유지됩니다.',
    '복사한 외형 → 선택한 카드',
  ],
};
function edgeHelp(topic: string): [string, string] {
  const margin = topic.startsWith('margin-');
  const padding = topic.startsWith('padding-');
  const spacing = margin || padding;

  if (spacing) {
    return [
      topic + ' 방향의 ' + (margin ? '바깥' : '안쪽') + ' 여백입니다.',
      '16px',
    ];
  }

  return borderHelp(topic);
}

function borderHelp(topic: string): [string, string] {
  const kind =
    ['radius', 'color', 'width'].find((suffix) => topic.endsWith(suffix)) ||
    'style';
  const descriptions: Record<string, [string, string]> = {
    radius: ['모서리의 둥근 정도입니다.', '16px'],
    color: ['테두리 색상입니다. 두께와 선 모양도 지정하세요.', '#2563eb'],
    width: ['테두리 두께입니다. 선 모양도 지정하세요.', '2px'],
    style: ['테두리 선 모양입니다.', 'solid'],
  };

  return descriptions[kind];
}

export function designHelp(topic: string): DesignHelp {
  const entry = entries[topic] || tools[topic] || edgeHelp(topic);
  const category = PROPERTY_GROUPS.find((group) =>
    group.fields.includes(topic),
  )?.title;

  return { description: entry[0], example: entry[1], category };
}
