import { syncAdvertising } from './services/advertising';
import { syncPageMetadata } from './services/pageMetadata';
import {
  createBrowserRouter,
  Link,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router';
import { useEffect } from 'react';
import { SiteLayout } from '../core/components/SiteLayout';
import { EditorPage } from '../features/editor/screens/EditorPage';
import { HomePage } from '../pages/home/HomePage';
import { DesignPage } from '../features/design-editor/components/DesignPage';
import { INFO_ROUTES } from '../features/info/routes';
/** 경로별 메타·스크롤 갱신 */
function Root() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null;

    if (target) {
      target.scrollIntoView();

      return;
    }

    window.scrollTo(0, 0);
  }, [pathname, hash]);
  useEffect(() => {
    syncPageMetadata(pathname);
    syncAdvertising(pathname);
  }, [pathname]);

  return <Outlet />;
}

/** 로딩 오류·복귀 링크 */
function ErrorPage() {
  return (
    <main className="document-page shell">
      <h1>페이지를 불러오지 못했습니다</h1>
      <p>
        새로고침 후 다시 시도해주세요. 현재 탭의 편집 내용은 새로고침하면
        사라집니다.
      </p>
      <Link to="/" className="button">
        홈으로 이동
      </Link>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    errorElement: <ErrorPage />,
    children: [
      {
        element: <SiteLayout />,
        children: [
          ...INFO_ROUTES,
          {
            path: '*',
            element: (
              <main className="document-page shell">
                <h1>페이지를 찾을 수 없습니다</h1>
                <Link to="/" className="button">
                  홈으로 돌아가기
                </Link>
              </main>
            ),
          },
        ],
      },
      { path: '/', element: <HomePage /> },
      { path: '/screenshot', element: <EditorPage /> },
      { path: '/design', element: <DesignPage /> },
      { path: '/editor', element: <Navigate to="/screenshot" replace /> },
    ],
  },
]);
