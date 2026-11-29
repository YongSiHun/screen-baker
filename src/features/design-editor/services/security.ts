export const NODE_ATTRIBUTE = 'data-sb-node';
export const POLICY =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
export const MAX_BYTES = 8 * 1024 * 1024;
const tags = new Set(
  'html head body title meta style div section article main header footer nav aside address h1 h2 h3 h4 h5 h6 p span a button img hr br input textarea label select option optgroup form fieldset legend ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td strong b em i u s small sub sup blockquote pre code figure figcaption details summary progress meter svg g image textpath path rect circle ellipse line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask pattern use symbol marker filter fegaussianblur feoffset feblend fecolormatrix feflood fecomposite femerge femergenode'.split(
    ' ',
  ),
);
const attributes = new Set(
  'id class style title role lang dir hidden tabindex width height viewbox preserveaspectratio fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset fill-rule clip-rule d x y x1 y1 x2 y2 cx cy r rx ry points transform opacity fill-opacity stroke-opacity offset stop-color stop-opacity gradientunits gradienttransform patternunits patterntransform clip-path mask filter font-family font-size text-anchor dominant-baseline type value placeholder checked disabled readonly selected multiple min max step rows cols name for alt colspan rowspan scope open start reversed low high optimum maxlength'.split(
    ' ',
  ),
);
export function decodeCss(value: string): string {
  return value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(
      /\\([0-9a-f]{1,6})\s?|\\([^\r\n])/gi,
      (_, hex: string, escaped: string) =>
        hex
          ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff))
          : escaped,
    );
}

export function safeResource(value: string): boolean {
  const svg = /^data:image\/svg\+xml(?:;base64)?,/i.test(value);

  if (svg) {
    return safeSvgResource(value);
  }

  return (
    /^#[\w:.-]+$/.test(value) ||
    /^data:(image\/(png|jpeg|gif|webp|avif)|font\/(woff2?|ttf|otf)|application\/(font-woff|x-font-ttf));base64,[a-z0-9+/=\s]+$/i.test(
      value,
    )
  );
}

function safeSvgResource(value: string): boolean {
  try {
    const [header, ...data] = value.split(',');
    const content = header.endsWith(';base64')
      ? atob(data.join(','))
      : decodeURIComponent(data.join(','));
    const unsafeDeclaration = /<!DOCTYPE|<\?xml-stylesheet/i.test(content);

    if (unsafeDeclaration) {
      return false;
    }

    const svg = new DOMParser().parseFromString(content, 'image/svg+xml');

    return [...svg.querySelectorAll('*')].every(safeSvgElement);
  } catch {
    return false;
  }
}

function safeSvgElement(element: Element): boolean {
  const validTag =
    element.namespaceURI === 'http://www.w3.org/2000/svg' &&
    tags.has(element.localName.toLowerCase());
  const invalidSvgTag = !validTag;

  if (invalidSvgTag) {
    return false;
  }

  const text = element.localName === 'style' ? element.textContent || '' : '';

  return safeCss(text) && [...element.attributes].every(safeSvgAttribute);
}

function safeSvgAttribute(attribute: Attr): boolean {
  const event = /^on/i.test(attribute.name);

  if (event) {
    return false;
  }

  const resource = ['href', 'xlink:href', 'src'].includes(attribute.name);

  if (resource) {
    return /^#[\w:.-]+$/.test(attribute.value);
  }

  return safeCss(attribute.value);
}

export function safeCss(value: string): boolean {
  const decoded = decodeCss(value);
  const unsafeSyntax =
    /<\/style|<script|<!--|@import|@namespace|expression\s*\(|javascript\s*:|(?:-moz-binding|behavior)\s*:|image-set\s*\(/i.test(
      decoded,
    );
  const urls = [...decoded.matchAll(/url\s*\(\s*(['"]?)(.*?)\1\s*\)/gi)];
  const hasMalformedUrl = /url\s*\(/i.test(
    decoded.replace(/url\s*\(\s*(['"]?)(.*?)\1\s*\)/gi, ''),
  );

  return (
    !unsafeSyntax &&
    !hasMalformedUrl &&
    urls.every((match) => safeResource(match[2].trim()))
  );
}

function isOrdinaryAttribute(name: string) {
  return (
    attributes.has(name) ||
    name.startsWith('aria-') ||
    (name.startsWith('data-') && !name.startsWith('data-sb-'))
  );
}

function cleanAttribute(
  element: Element,
  attribute: Attr,
  warnings: Set<string>,
) {
  const name = attribute.name.toLowerCase();
  const allowedResource =
    resourceAttribute(name, attribute.value) ||
    svgAttribute(element, attribute);
  const allowed =
    isOrdinaryAttribute(name) ||
    allowedResource ||
    metaAttribute(element, name);
  const unsafeStyle = unsafePresentation(name, attribute.value);
  const remove = !allowed || unsafeStyle;

  if (remove) {
    element.removeAttribute(attribute.name);
    warnings.add('스크립트, 이동 링크 또는 외부 리소스 속성을 제거했습니다.');
  }
}

function cleanElement(element: Element, warnings: Set<string>) {
  const tag = element.localName.toLowerCase();
  const forbidden = !tags.has(tag) || forbiddenMeta(element);

  if (forbidden) {
    element.remove();
    warnings.add(
      '실행 코드, 외부 의존성 또는 지원하지 않는 요소를 제거했습니다.',
    );

    return;
  }

  [...element.attributes].forEach((attribute) =>
    cleanAttribute(element, attribute, warnings),
  );
  const unsafeSheet = tag === 'style' && !safeCss(element.textContent || '');

  if (unsafeSheet) {
    element.textContent = '';
    warnings.add(
      '외부 URL 또는 지원하지 않는 CSS가 포함된 스타일 시트를 제거했습니다. 해당 스타일은 내장 리소스로 바꿔 주세요.',
    );
  }
}

export function identify(document: Document) {
  [document.body, ...document.body.querySelectorAll('*')].forEach((element) => {
    const needsId = !element.hasAttribute(NODE_ATTRIBUTE);

    if (needsId) {
      element.setAttribute(NODE_ATTRIBUTE, crypto.randomUUID());
    }
  });
}

/** HTML을 보안 검증하고 필요한 편집 식별자를 준비한다. */
export function parseHtml(source: string, collaboration = false) {
  const tooLarge = new Blob([source]).size > MAX_BYTES;

  if (tooLarge) {
    throw new Error('HTML 파일은 8MB 이하여야 합니다.');
  }

  const document = new DOMParser().parseFromString(source, 'text/html');
  const elements = [...document.querySelectorAll('*')];
  const tooMany = elements.length > 10000;

  if (tooMany) {
    throw new Error('요소가 10,000개를 초과합니다. 문서를 나누어 열어 주세요.');
  }

  const warnings = new Set<string>();
  elements.forEach((element) => {
    const internal = collaboration
      ? [...element.attributes].filter((a) =>
          /^data-sb-(node|edits|name|free|priority|collaboration)$/.test(
            a.name,
          ),
        )
      : [];
    cleanElement(element, warnings);
    internal.forEach((a) => element.setAttribute(a.name, a.value));
  });
  document
    .querySelectorAll('meta[charset]')
    .forEach((element) => element.remove());
  const policy = document.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = POLICY;
  policy.setAttribute(NODE_ATTRIBUTE, 'sb-policy');
  document.head.prepend(policy);
  const charset = document.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  charset.setAttribute(NODE_ATTRIBUTE, 'sb-charset');
  document.head.prepend(charset);
  identify(document);

  return {
    html: '<!DOCTYPE html>\n' + document.documentElement.outerHTML,
    warnings: [...warnings],
  };
}

function resourceAttribute(name: string, value: string) {
  return (
    ['src', 'href', 'xlink:href', 'poster'].includes(name) &&
    safeResource(value)
  );
}

function forbiddenMeta(element: Element) {
  const meta = element.localName === 'meta';
  const allowed =
    element.hasAttribute('charset') ||
    element.getAttribute('name') === 'viewport';

  return meta && !allowed;
}

function metaAttribute(element: Element, name: string) {
  return element.localName === 'meta' && ['charset', 'content'].includes(name);
}

function unsafePresentation(name: string, value: string) {
  return (
    ['style', 'fill', 'stroke', 'filter', 'clip-path', 'mask'].includes(name) &&
    !safeCss(value)
  );
}

function svgAttribute(element: Element, attribute: Attr) {
  const svg = element.namespaceURI === 'http://www.w3.org/2000/svg';
  const reserved = /^(?:on|href$|xlink:href$|src$|xml:base$|data-sb-)/i.test(
    attribute.name,
  );

  return svg && !reserved && safeCss(attribute.value);
}
