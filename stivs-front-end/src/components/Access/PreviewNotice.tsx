import { Link } from 'react-router-dom';
import { Eye } from 'lucide-react';
import './Access.css';

interface PreviewNoticeProps {
  total?: number;
  limit?: number;
  // Lead text instead of "first N records" (e.g. on the home page).
  lead?: string;
}

// Shown above preview lists: anonymous visitors get the first 5 records only (enforced by the API).
const PreviewNotice = ({ total, limit = 5, lead }: PreviewNoticeProps) => (
  <div className="access-preview" role="status">
    <Eye size={18} aria-hidden="true" />
    <span>
      {lead ?? `Показаны первые ${limit} записей${total ? ` из ${total.toLocaleString('ru-RU')}` : ''}.`} Для просмотра полной информации
      необходимо <Link to="/register">зарегистрироваться</Link> или <Link to="/login">войти в систему</Link>.
    </span>
  </div>
);

export default PreviewNotice;
