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
