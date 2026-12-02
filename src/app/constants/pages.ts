import { GUIDE_ARTICLES } from '../../features/info/content/guides';

export const PAGE_TITLES: Record<string, string> = {
  '/': '앱 스크린샷 제작과 HTML 편집',
  '/screenshot': '앱 스크린샷 PNG·ZIP 제작 도구',
  '/design': 'HTML 화면 디자인 편집기',
  '/editor': '앱 스크린샷 PNG·ZIP 제작 도구',
  '/about': '서비스 소개',
  '/guide': '스크린샷 제작과 디자인 편집 사용 가이드',
  '/guides': '스크린샷 제작 팁',
  '/requirements': 'App Store·Google Play 플랫폼 규격',
  '/faq': '자주 묻는 질문',
  ...Object.fromEntries(
    GUIDE_ARTICLES.map((article) => ['/guides/' + article.slug, article.title]),
  ),
  '/privacy': '개인정보처리방침',
  '/terms': '이용약관',
};
export const PAGE_DESCRIPTIONS: Record<string, string> = {
  '/': '앱 화면에 기기 프레임과 문구를 더하거나 HTML 파일의 글자, 색상, 배치를 브라우저에서 편집하세요.',
  '/screenshot':
    '브라우저에서 앱 스크린샷을 업로드하고 템플릿과 설명 문구를 편집해 PNG 또는 ZIP으로 다운로드하세요.',
  '/design':
    '단일 HTML 파일을 열고 요소별 디자인을 편집해 HTML, PNG, JPEG로 내보내세요.',
  '/about':
    '앱 소개 이미지 제작과 HTML 디자인 편집을 시작해보세요. 무료로 이용할 수 있는 Simple App Screen Baker를 소개합니다.',
  '/guide':
    '앱 스크린샷 제작과 HTML 디자인 편집, 레이어와 배치 조정, HTML·이미지 저장 방법을 안내합니다.',
  '/guides':
    '어떤 화면을 고르고 문구를 어떻게 쓸지 고민될 때 참고할 앱 소개 이미지 제작 팁을 모았습니다.',
  '/requirements':
    'App Store와 Google Play에 필요한 이미지 크기와 수량, 이 도구에서 만들 수 있는 크기를 확인하세요.',
  '/faq':
    '무료 이용, 이미지 보관과 다운로드, 홍보 이미지 사용에 관해 자주 묻는 질문에 답해드립니다.',
  ...Object.fromEntries(
    GUIDE_ARTICLES.map((article) => [
      '/guides/' + article.slug,
      article.description,
    ]),
  ),
  '/privacy':
    '편집에 사용하는 이미지와 문구, 사이트 접속 정보와 광고 관련 정보가 어떻게 처리되는지 안내합니다.',
  '/terms':
    '서비스 이용 범위와 자료의 사용 권한, 완성한 이미지의 이용 조건과 문의 방법을 안내합니다.',
};

export const INFO_PAGE_PATHS = Object.keys(PAGE_TITLES).filter(
  (path) => !['/', '/editor', '/screenshot', '/design'].includes(path),
);
