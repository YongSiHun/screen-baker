export type PropertyGroup = { title: string; fields: string[] };
export const PROPERTY_GROUPS: PropertyGroup[] = [
  {
    title: '크기',
    fields: [
      'width',
      'height',
      'min-width',
      'max-width',
      'min-height',
      'max-height',
      'aspect-ratio',
    ],
  },
  {
    title: '위치',
    fields: ['position', 'top', 'right', 'bottom', 'left', 'z-index'],
  },
  {
    title: '여백',
    fields: [
      'margin',
      'margin-top',
      'margin-right',
      'margin-bottom',
      'margin-left',
      'padding',
      'padding-top',
      'padding-right',
      'padding-bottom',
      'padding-left',
      'gap',
      'row-gap',
      'column-gap',
    ],
  },
  {
    title: '레이아웃',
    fields: [
      'display',
      'flex-direction',
      'flex-wrap',
      'justify-content',
      'align-items',
      'align-self',
      'flex-grow',
      'flex-shrink',
      'grid-template-columns',
      'grid-template-rows',
      'grid-column',
      'grid-row',
      'overflow',
    ],
  },
  {
    title: '배경',
    fields: [
      'background-color',
      'background-image',
      'background-size',
      'background-position',
      'background-repeat',
    ],
  },
  {
    title: '텍스트',
    fields: [
      'font-family',
      'font-size',
      'font-weight',
      'color',
      'text-align',
      'line-height',
      'letter-spacing',
      'text-decoration',
    ],
  },
  {
    title: '테두리',
    fields: [
      'border-width',
      'border-color',
      'border-style',
      'border-top-width',
      'border-right-width',
      'border-bottom-width',
      'border-left-width',
      'border-top-color',
      'border-right-color',
      'border-bottom-color',
      'border-left-color',
      'border-top-style',
      'border-right-style',
      'border-bottom-style',
      'border-left-style',
      'border-radius',
      'border-top-left-radius',
      'border-top-right-radius',
      'border-bottom-left-radius',
      'border-bottom-right-radius',
    ],
  },
  {
    title: '효과 및 변형',
    fields: [
      'opacity',
      'box-shadow',
      'text-shadow',
      'filter',
      'transform',
      'rotate',
      'scale',
    ],
  },
  { title: '이미지', fields: ['object-fit', 'object-position'] },
];
export const OPTIONS: Record<string, string[]> = {
  position: ['static', 'relative', 'absolute', 'fixed', 'sticky'],
  display: [
    'block',
    'flex',
    'grid',
    'inline',
    'inline-block',
    'inline-flex',
    'none',
  ],
  'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap', 'wrap-reverse'],
  'justify-content': [
    'start',
    'center',
    'end',
    'space-between',
    'space-around',
    'space-evenly',
  ],
  'align-items': ['stretch', 'start', 'center', 'end', 'baseline'],
  'align-self': ['auto', 'stretch', 'start', 'center', 'end'],
  overflow: ['visible', 'hidden', 'auto', 'scroll', 'clip'],
  'text-align': ['left', 'center', 'right', 'justify'],
  'border-style': ['none', 'solid', 'dashed', 'dotted', 'double'],
  'object-fit': ['fill', 'contain', 'cover', 'none', 'scale-down'],
  'background-repeat': ['no-repeat', 'repeat', 'repeat-x', 'repeat-y'],
  'font-weight': ['400', '500', '600', '700', '800', '900'],
};
function activeChildren(rule: CSSRule, document: Document): CSSRule[] {
  const group = rule as CSSGroupingRule;
  const hasNoChildren = !group.cssRules;

  if (hasNoChildren) {
    return [];
  }

  const isMedia = rule.type === 4;
  const notMediaRule = !isMedia;

  if (notMediaRule) {
    return [...group.cssRules];
  }

  const matches = document.defaultView!.matchMedia(
    (rule as CSSMediaRule).conditionText,
  ).matches;

  return matches ? [...group.cssRules] : [];
}

function matchingValue(
  rule: CSSRule,
  element: HTMLElement,
  property: string,
): string {
  const style = rule as CSSStyleRule;
  const matches = style.selectorText && element.matches(style.selectorText);

  return matches ? style.style.getPropertyValue(property) : '';
}

export function authoredStyle(element: HTMLElement, property: string) {
  let value = '';
  const visit = (rule: CSSRule) => {
    value = matchingValue(rule, element, property) || value;
    activeChildren(rule, element.ownerDocument).forEach(visit);
  };

  const sheets = [...element.ownerDocument.styleSheets];
  const editor = (sheet: CSSStyleSheet) =>
    (sheet.ownerNode as Element)?.hasAttribute('data-sb-edits');
  sheets
    .filter((sheet) => !editor(sheet))
    .forEach((sheet) => [...sheet.cssRules].forEach(visit));
  value = element.style.getPropertyValue(property) || value;
  const edited = (rule: CSSRule) => {
    const selector = (rule as CSSStyleRule).selectorText || '';
    const baseline = selector.startsWith(':where(');
    const editableRule = !baseline;

    if (editableRule) {
      value = matchingValue(rule, element, property) || value;
    }

    activeChildren(rule, element.ownerDocument).forEach(edited);
  };

  sheets.filter(editor).forEach((sheet) => [...sheet.cssRules].forEach(edited));

  return value;
}

export function documentVariables(document: Document) {
  const result = new Map<string, string>();
  const visit = (rules: CSSRuleList) =>
    [...rules].forEach((rule) => {
      const declaration = (rule as CSSStyleRule).style;

      if (declaration) {
        [...declaration]
          .filter((name) => name.startsWith('--'))
          .forEach((name) =>
            result.set(name, declaration.getPropertyValue(name)),
          );
      }

      const group = rule as CSSGroupingRule;

      const hasChildRules = group.cssRules;

      if (hasChildRules) {
        visit(group.cssRules);
      }
    });
  [...document.styleSheets].forEach((sheet) => visit(sheet.cssRules));
  [...document.documentElement.style]
    .filter((name) => name.startsWith('--'))
    .forEach((name) =>
      result.set(name, document.documentElement.style.getPropertyValue(name)),
    );

  return [...result];
}

export function documentColors(document: Document) {
  return [
    ...new Set(
      document.documentElement.outerHTML.match(
        /#[\da-f]{3,8}\b|rgba?\([^()]+\)/gi,
      ) || [],
    ),
  ].slice(0, 20);
}

export function updateVariable(
  document: Document,
  name: string,
  value: string,
) {
  const visit = (rule: CSSRule) => {
    const style = (rule as CSSStyleRule).style;
    const declared = style?.getPropertyValue(name);

    if (declared) {
      style.setProperty(name, value, style.getPropertyPriority(name));
    }

    const group = rule as CSSGroupingRule;
    const hasNoChildren = group.cssRules;

    if (hasNoChildren) {
      [...group.cssRules].forEach(visit);
    }
  };

  [...document.styleSheets].forEach((sheet) => {
    [...sheet.cssRules].forEach(visit);
    (sheet.ownerNode as HTMLStyleElement).textContent = [...sheet.cssRules]
      .map((rule) => rule.cssText)
      .join('\n');
  });
  [
    document.documentElement,
    ...document.querySelectorAll<HTMLElement>('[style]'),
  ].forEach((element) => {
    const declared = element.style.getPropertyValue(name);

    if (declared) {
      element.style.setProperty(
        name,
        value,
        element.style.getPropertyPriority(name),
      );
    }
  });
}
