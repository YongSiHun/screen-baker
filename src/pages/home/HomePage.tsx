import { Link } from 'react-router';
import { Brand } from '../../core/components/SiteLayout';
export function HomePage() {
  return (
    <div className="baker-home">
      <header className="shell nav-inner">
        <Brand />
        <nav aria-label="서비스 안내">
          <Link to="/about">서비스 소개</Link>
          <Link to="/guide">사용 가이드</Link>
        </nav>
      </header>
      <main className="shell">
        <h1>
          앱 스크린샷 제작과
          <br />
          <em>HTML 편집을 한곳에서</em>
        </h1>
        <p className="home-intro">
          앱 화면을 스토어에 올릴 이미지로 만들거나, HTML 파일을 열어 화면
          위에서 바로 편집하세요.
        </p>
        <div className="home-tools">
          <Link to="/screenshot" className="home-tool">
            <div className="home-art screenshot-art" aria-hidden="true">
              <div>
                <i />
                <b>
                  오늘의
                  <br />할 일
                </b>
                <span />
              </div>
              <div>
                <i />
                <b>
                  한눈에 보는
                  <br />
                  이번 주
                </b>
                <span />
              </div>
            </div>
            <h2>스토어용 스크린샷</h2>
            <p>
              앱 화면에 기기 프레임과 설명을 더하세요.
              <br />
              완성한 이미지는 PNG로, 여러 장은 ZIP으로 저장할 수 있어요.
            </p>
            <strong>
              스크린샷 만들기 <span>→</span>
            </strong>
          </Link>
          <a href="/design" className="home-tool">
            <div className="home-art design-art" aria-hidden="true">
              <div>
                <span>● ● ●</span>
                <section>
                  <small>토요일 워크숍</small>
                  <b>
                    나의 첫
                    <br />
                    도자기 수업
                  </b>
                  <i>수업 일정 보기 →</i>
                </section>
                <em>↖</em>
              </div>
            </div>
            <h2>HTML 편집기</h2>
            <p>
              글자를 눌러 고치고 요소를 끌어 배치하세요.
              <br />
              편집한 화면은 HTML 파일이나 이미지로 저장할 수 있어요.
            </p>
            <strong>
              HTML 편집하기 <span>→</span>
            </strong>
          </a>
        </div>
        <p className="home-private">
          설치나 가입 없이 이용할 수 있습니다. HTML에서 함께 편집을 시작하면
          초대 링크로 같은 문서를 편집할 수 있습니다.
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
