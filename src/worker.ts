import { routeCollaboration } from './collaboration-worker/router';
import type { CollaborationEnv } from './collaboration-worker/platform';
export { CollaborationRoom } from './collaboration-worker/room';
interface Env extends CollaborationEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  /** HTTP → HTTPS · 정적 페이지/파일 제공 */
  fetch(request: Request, env: Env): Promise<Response> | Response {
    const url = new URL(request.url);
    const isHttp = url.protocol === 'http:';

    if (isHttp) {
      url.protocol = 'https:';

      return Response.redirect(url.href, 308);
    }

    const isUrlPathnameStartsWithApiCollaboration1 = url.pathname.startsWith(
      '/api/collaboration/',
    );

    if (isUrlPathnameStartsWithApiCollaboration1) {
      return routeCollaboration(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
