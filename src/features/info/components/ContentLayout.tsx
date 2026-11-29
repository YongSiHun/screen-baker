import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { ContentLink } from '../types/content';

export function InfoLink({ href, label }: ContentLink) {
  const isPageLink = href.startsWith('/') && !href.startsWith('/fonts/');

  if (isPageLink) {
    return <Link to={href}>{label}</Link>;
  }

  return (
    <a href={href} target="_blank" rel="noreferrer">
      {label} <span aria-hidden="true">↗</span>
    </a>
  );
}

export function ContentLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main id="main-content" className="document-page shell">
      <h1>{title}</h1>
      {children}
    </main>
  );
}

export function ToolLink() {
  return (
    <div className="content-tool-link">
      <p>앱 스크린샷을 만들거나 HTML 디자인을 편집해보세요.</p>
      <Link to="/" className="button">
        제작 도구 열기 →
      </Link>
    </div>
  );
}
