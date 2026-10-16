import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import './LoginPage.css';
import { ApiError } from '../api/client';
import { authApi } from '../api/services';
import { useAccess } from '../context/AccessContext';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { signIn } = useAccess();

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setIsSubmitting(true);
    try {
      const response = await authApi.login(email, password);
      await signIn(response);
      navigate('/');
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Не удалось выполнить вход.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-page-container">
      <div className="login-form-card">
        <h2>Вход в личный кабинет</h2>
        <p className="login-subtitle">Полный доступ к данным ЕИСНК</p>
        {formError && (
          <p className="form-error" role="alert">
            {formError}
          </p>
        )}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="email">E-mail</label>
            <input
              type="email"
              id="email"
              autoComplete="email"
              placeholder="name@example.kz"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Пароль</label>
            <div className="login-password">
              <input
                type={showPassword ? 'text' : 'password'}
                id="password"
                autoComplete="current-password"
                placeholder="Введите пароль"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div className="form-options">
            <Link to="/forgot-password" className="forgot-password-link">
              Забыли пароль?
            </Link>
          </div>

          <button type="submit" className="login-button" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 size={18} className="login-spin" /> : <LogIn size={18} />}
            {isSubmitting ? 'Входим…' : 'Войти'}
          </button>
        </form>

        <p className="privacy-policy-text">
          Нажимая «Войти», я соглашаюсь с <Link to="/privacy-policy">политикой конфиденциальности</Link> и обработкой
          персональных данных.
        </p>

        <div className="register-link-container">
          <span>Нет учётной записи?</span>
          <Link to="/register" className="register-link">
            Зарегистрироваться
          </Link>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
