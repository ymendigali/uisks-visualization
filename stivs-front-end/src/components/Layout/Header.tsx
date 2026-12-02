import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, LogOut, User } from 'lucide-react';
import { useAccess } from '../../context/AccessContext';
import { useTranslation } from 'react-i18next';
import './Header.css';

const Header: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { account, can, signOut } = useAccess();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMenuOpen) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setIsMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [isMenuOpen]);

  // Sections closed to anonymous visitors (spec §4) get a lock in the menu.
  const lockedPaths = new Set(['/finances', '/publications', '/metrics', '/assistant']);

  const accountTypeLabel = account
    ? account.role === 'admin' || account.role === 'staff'
      ? 'Сотрудник'
      : account.accountType === 'LEGAL_ENTITY'
        ? 'Юридическое лицо'
        : 'Физическое лицо'
    : '';

  const handleSignOut = async () => {
    setIsMenuOpen(false);
    await signOut();
    navigate('/');
  };

  const navigationItems = useMemo(() => [
    { path: '/', label: t('home_page_title') },
    { path: '/projects', label: t('projects_page_title') },
    { path: '/employees', label: t('employees_page_title') },
    { path: '/finances', label: t('finances_page_title') },
    { path: '/publications', label: t('publications_page_title') },
    { path: '/metrics', label: t('metrics_page_title') },
    { path: '/procurement', label: t('procurement_page_title') },
    // «AI-справки» is hidden for now; to bring it back, restore this item and the route in App.tsx:
    // { path: '/assistant', label: t('llm_chat_nav_label') },
  ], [t]);

  const changeLanguage = (lng: string) => {
    i18n.changeLanguage(lng);
  };

  return (
    <header className="header">
      <div className="header-content">
        <div className="header-top-row">
          <div className="header-left">
            <div className="logo">
              <Link to="/" className="app-logo-link"> 
                <h1>{t('app_name')}</h1>
              </Link>
              <span className="logo-subtitle">{t('app_title_full')}</span>
            </div>
          </div>

          <div className="header-right">
            <div className="language-selector">
              <button
                type="button"
                className={`lang-option ${i18n.language === 'kk' ? 'active' : ''}`}
                onClick={() => changeLanguage('kk')}
              >
                {t('kaz_label')}
              </button>
              <button
                type="button"
                className={`lang-option ${i18n.language === 'ru' ? 'active' : ''}`}
                onClick={() => changeLanguage('ru')}
              >
                {t('rus_label')}
              </button>
              <button
                type="button"
                className={`lang-option ${i18n.language === 'en' ? 'active' : ''}`}
                onClick={() => changeLanguage('en')}
              >
                EN
              </button>
            </div>
            
            <div className="user-menu" ref={menuRef}>
              {account ? (
                <>
                  <button
                    type="button"
                    className="user-avatar user-avatar--signed"
                    onClick={() => setIsMenuOpen((value) => !value)}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    title={account.name}
                  >
                    {account.name.trim().charAt(0).toUpperCase() || <User size={20} />}
                  </button>
                  {isMenuOpen && (
                    <div className="user-dropdown" role="menu">
                      <div className="user-dropdown-head">
                        <strong>{account.name}</strong>
                        <span>{account.email}</span>
                      </div>
                      <div className="user-dropdown-badges">
                        <span className="user-badge">{accountTypeLabel}</span>
                        {account.pendingVerification && <span className="user-badge user-badge--pending">Ожидает проверки</span>}
                      </div>
                      {account.organization && (
                        <div className="user-dropdown-org">
                          {account.organization.name}
                          <small>БИН {account.organization.bin}</small>
                        </div>
                      )}
                      <button type="button" className="user-dropdown-item" role="menuitem" onClick={() => void handleSignOut()}>
                        <LogOut size={16} /> Выйти
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <Link to="/login" className="user-login-link">
                  <User size={18} />
                  <span>Войти</span>
                </Link>
              )}
            </div>
          </div>
        </div>

        <nav className="navigation">
          {navigationItems.map((item) => {
            const isActive = item.path === '/'
              ? location.pathname === '/'
              : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`nav-link ${isActive ? 'active' : ''}`}
              >
              {item.label}
              {!can('view_full') && lockedPaths.has(item.path) && <Lock size={12} className="nav-lock" aria-label="Нужен вход" />}
            </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
};

export default Header;