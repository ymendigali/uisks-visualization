import { useEffect } from 'react';
import type { FC } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from './Header';
import './Layout.css';

const currentYear = new Date().getFullYear();

// Surfaces that get a soft light following the cursor (see .spotlight in motion.css).
const SPOTLIGHT_SELECTOR =
  '.header, .home-filter-bar, .map-info, .stat-card, .publications-chart-card, .finances-chart-card, .publications-filters-panel';

// One listener for the whole page: tells the surface under the cursor where to draw its light.
const useCursorSpotlight = () => {
  useEffect(() => {
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      const target = last?.target instanceof Element ? last.target.closest<HTMLElement>(SPOTLIGHT_SELECTOR) : null;
      if (!target || !last) {
        return;
      }
      const bounds = target.getBoundingClientRect();
      target.style.setProperty('--spot-x', `${last.clientX - bounds.left}px`);
      target.style.setProperty('--spot-y', `${last.clientY - bounds.top}px`);
    };
    const handleMove = (event: PointerEvent) => {
      last = event;
      if (!frame) {
        frame = requestAnimationFrame(apply);
      }
    };
    document.addEventListener('pointermove', handleMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', handleMove);
      cancelAnimationFrame(frame);
    };
  }, []);
};

const Layout: FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  useCursorSpotlight();

  return (
    <div className="layout">
      {/* Decorative background: drifting aurora blobs over a faint dot grid. */}
      <div className="app-backdrop" aria-hidden="true">
        <span className="app-backdrop-blob app-backdrop-blob--one" />
        <span className="app-backdrop-blob app-backdrop-blob--two" />
        <span className="app-backdrop-blob app-backdrop-blob--three" />
      </div>
      <div className="scroll-progress" aria-hidden="true" />
      <Header />
      <main className="main-content">
        {/* Keyed by route so the entrance animation replays when a section opens. */}
        <div className="container page-transition" key={pathname}>
          <Outlet />
        </div>
      </main>
      <footer className="footer">
        <div className="container footer-content">
          <p>{t('footer_copyright', { year: currentYear })}</p>
          <Link to="/team" className="footer-link">
            <span>{t('footer_about_button')}</span>
            <span aria-hidden="true" className="footer-link-arrow">↗</span>
          </Link>
        </div>
      </footer>
    </div>
  );
};

export default Layout;