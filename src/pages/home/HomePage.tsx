import { Link } from 'react-router';
import { Brand } from '../../core/components/SiteLayout';
export function HomePage() {
  return (
    <div className="baker-home">
      <header className="shell nav-inner">
        <Brand />
        <nav aria-label="서비스 안내">
          <Link to="/about">서비스 소개</Link>
          <Link to="/guide">사용 가이드 ↗</Link>
        </nav>
      </header>
      <main className="shell">
        <span className="home-eyebrow">YOUR IDEAS, FRESHLY BAKED</span>
        <h1>
          좋은 화면을 만드는
          <br />
          <em>두 가지 방법.</em>
        </h1>
        <p className="home-intro">
          앱 스크린샷부터 HTML 디자인까지.
          <br />
          브라우저에서 다듬고, 완성된 디자인을 가져가세요.
        </p>
        <div className="home-tools">
          <Link to="/screenshot" className="home-tool">
            <div className="home-art screenshot-art" aria-hidden="true">
              <div>
                <i />
                <b>
                  Make it
                  <br />
                  stand out.
                </b>
                <span />
              </div>
              <div>
                <i />
                <b>
                  Your next
                  <br />
                  big idea.
                </b>
                <span />
              </div>
            </div>
            <span className="home-eyebrow">01 / SCREENSHOT</span>
            <h2>애플리케이션 스크린샷</h2>
            <p>
              앱 화면에 기기 프레임과 문구를 더해
              <br />
              스토어에 어울리는 소개 이미지를 만드세요.
            </p>
            <strong>
              스크린샷 제작 시작 <span>↗</span>
            </strong>
          </Link>
          <a href="/design" className="home-tool">
            <div className="home-art design-art" aria-hidden="true">
              <div>
                <span>● ● ●</span>
                <section>
                  <small>Made for your ideas</small>
                  <b>
                    A little more
                    <br />
                    possibility.
                  </b>
                  <i>Get started →</i>
                </section>
                <em>↖</em>
              </div>
            </div>
            <span className="home-eyebrow">02 / HTML DESIGN</span>
            <h2>화면 디자인</h2>
            <p>
              HTML 파일을 열고 요소를 선택해
              <br />
              레이아웃, 색상, 텍스트를 직접 다듬으세요.
            </p>
            <strong>
              화면 디자인 시작 <span>↗</span>
            </strong>
          </a>
        </div>
        <p className="home-private">
          설치도, 가입도 필요 없이. 디자인 파일은 브라우저 안에서만 처리됩니다.
        </p>
      </main>
      <footer className="shell">
        <Brand />
        <Link to="/privacy">개인정보처리방침</Link>
        <Link to="/terms">이용약관</Link>
      </footer>
    </div>
  );
}
