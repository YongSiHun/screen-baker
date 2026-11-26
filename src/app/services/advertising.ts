const ADSENSE_SRC =
  'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7225723390864149';
/** HTML 편집 문서에는 제3자 광고 스크립트를 로드하지 않는다. */
export function syncAdvertising(pathname: string) {
  const development = !import.meta.env.PROD;

  if (development) {
    return;
  }

  const existing = document.querySelector('script[data-baker-advertising]');
  const design = pathname.replace(/\/+$/, '') === '/design';

  if (design) {
    isolateDesign(existing);

    return;
  }

  if (existing) {
    return;
  }

  const script = document.createElement('script');
  script.src = ADSENSE_SRC;
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.setAttribute('data-baker-advertising', '');
  document.head.append(script);
}

function isolateDesign(existing: Element | null) {
  const thirdPartyLoaded = Boolean(existing);

  if (thirdPartyLoaded) {
    window.location.replace(window.location.href);
  }
}
