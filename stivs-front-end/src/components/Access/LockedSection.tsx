import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import './Access.css';

interface LockedSectionProps {
  title: string;
}

// Spec §4: sections closed to anonymous visitors show only the title and this message.
const LockedSection = ({ title }: LockedSectionProps) => (
  <div className="access-locked">
    <div className="access-locked-card">
      <span className="access-locked-icon" aria-hidden="true">
        <Lock size={26} />
      </span>
      <h1>{title}</h1>
      <p>Для просмотра полной информации необходимо зарегистрироваться или войти в систему.</p>
      <div className="access-locked-actions">
        <Link to="/login" className="access-button access-button--primary">
          Войти
        </Link>
        <Link to="/register" className="access-button">
          Зарегистрироваться
        </Link>
      </div>
    </div>
  </div>
);

export default LockedSection;
