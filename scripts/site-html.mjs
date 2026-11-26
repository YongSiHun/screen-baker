import { loadEnv } from 'vite';

export function siteOrigin(value) {
  const isUnset = !value;

  if (isUnset) {
    return undefined;
  }

  const url = new URL(value);
  const valid =
    url.protocol === 'https:' && url.pathname === '/' && hasNoUrlExtras(url);

  const isInvalid = !valid;

  if (isInvalid) {
    throw new Error(
      'SITE_URL must be an HTTPS origin, without a path, credentials, query or hash.',
    );
  }

  return url.origin;
}

export function siteHtml() {
  let origin;

  return {
    name: 'site-html',
    configResolved(config) {
      origin = siteOrigin(loadEnv(config.mode, config.root, '').SITE_URL);
    },
    transformIndexHtml(html) {
      const tags = [];

      if (origin) {
        tags.push({
          tag: 'link',
          attrs: { rel: 'canonical', href: origin + '/' },
          injectTo: 'head',
        });
        tags.push({
          tag: 'meta',
          attrs: { property: 'og:url', content: origin + '/' },
          injectTo: 'head',
        });
      }

      return {
        html: origin
          ? html.replaceAll(
              'content="/social-preview.png"',
              'content="' + origin + '/social-preview.png"',
            )
          : html,
        tags,
      };
    },
  };
}

function hasNoUrlExtras(url) {
  return ![url.search, url.hash, url.username, url.password].some(Boolean);
}
