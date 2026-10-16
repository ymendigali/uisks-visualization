import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/client';
import { authApi } from '../../api/services';
import type { AccountView } from '../../api/types';
import { useAccess } from '../../context/AccessContext';
import './AdminAccountsPanel.css';

type Filter = 'all' | 'pending' | 'legal' | 'individual';

const STATUS_LABELS: Record<AccountView['verificationStatus'], string> = {
  unverified: 'Не проверен',
  pending: 'Подписан ЭЦП, ждёт проверки',
  verified: 'Подтверждён',
  rejected: 'Отклонён',
};

const typeLabel = (account: AccountView) =>
  account.role === 'admin' || account.role === 'staff'
    ? 'Сотрудник'
    : account.accountType === 'LEGAL_ENTITY'
      ? 'Юрлицо'
      : 'Физлицо';

// Real accounts from the backend. Until ЭЦП verification is automated, an administrator
// confirms legal entities here; that is what unlocks their export rights.
const AdminAccountsPanel = () => {
  const { account: me } = useAccess();
  const isAdmin = me?.role === 'admin';
  const [accounts, setAccounts] = useState<AccountView[]>([]);
  const [filter, setFilter] = useState<Filter>('pending');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const { items } = await authApi.adminUsers();
      setAccounts(items);
    } catch (loadError) {
      setError(loadError instanceof ApiError ? loadError.message : 'Не удалось загрузить пользователей');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return accounts.filter((account) => {
      const matchesFilter =
        filter === 'all' ||
        (filter === 'pending' && account.accountType === 'LEGAL_ENTITY' && account.verificationStatus !== 'verified' && account.verificationStatus !== 'rejected') ||
        (filter === 'legal' && account.accountType === 'LEGAL_ENTITY') ||
        (filter === 'individual' && account.accountType === 'INDIVIDUAL');
      const matchesSearch =
        !query ||
        [account.name, account.email, account.organization?.name, account.organization?.bin]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      return matchesFilter && matchesSearch;
    });
  }, [accounts, filter, search]);

  const pendingCount = accounts.filter(
    (account) => account.accountType === 'LEGAL_ENTITY' && (account.verificationStatus === 'unverified' || account.verificationStatus === 'pending'),
  ).length;

  const update = async (account: AccountView, patch: Parameters<typeof authApi.updateUserAccess>[1]) => {
    setBusyId(account.id);
    setError(null);
    try {
      const { user } = await authApi.updateUserAccess(account.id, patch);
      setAccounts((prev) => prev.map((item) => (item.id === user.id ? user : item)));
    } catch (updateError) {
      setError(updateError instanceof ApiError ? updateError.message : 'Не удалось сохранить изменения');
    } finally {
      setBusyId(null);
    }
  };

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'pending', label: `Ожидают проверки (${pendingCount})` },
    { id: 'legal', label: 'Юрлица' },
    { id: 'individual', label: 'Физлица' },
    { id: 'all', label: 'Все' },
  ];

  return (
    <section className="admin-accounts">
      <div className="admin-accounts-toolbar">
        <div className="admin-accounts-filters" role="group" aria-label="Фильтр учётных записей">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-role-chip${filter === item.id ? ' is-active' : ''}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="admin-accounts-search"
          placeholder="ФИО, e-mail, организация или БИН"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error && <p className="admin-accounts-error">{error}</p>}
      {!isAdmin && <p className="admin-accounts-note">Изменять доступ может только администратор.</p>}

      <div className="admin-users-table-wrapper">
        <table className="admin-users-table">
          <thead>
            <tr>
              <th>Пользователь</th>
              <th>Тип</th>
              <th>Организация</th>
              <th>Проверка</th>
              <th>Массовая выгрузка</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="admin-accounts-empty">
                  Нет учётных записей
                </td>
              </tr>
            )}
            {visible.map((account) => {
              const isLegal = account.accountType === 'LEGAL_ENTITY';
              const busy = busyId === account.id;
              return (
                <tr key={account.id}>
                  <td>
                    <div className="admin-user-name">
                      <strong>{account.name}</strong>
                      <span>{account.email}</span>
                      {account.position && <span>{account.position}</span>}
                    </div>
                  </td>
                  <td>{typeLabel(account)}</td>
                  <td>
                    {account.organization ? (
                      <div className="admin-user-name">
                        <strong>{account.organization.name}</strong>
                        <span>БИН {account.organization.bin}</span>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <span className={`admin-verification admin-verification--${account.verificationStatus}`}>
                      {STATUS_LABELS[account.verificationStatus]}
                    </span>
                  </td>
                  <td>
                    {isLegal ? (
                      <label className="admin-accounts-toggle">
                        <input
                          type="checkbox"
                          checked={account.permissions.includes('bulk_export')}
                          disabled={!isAdmin || busy || account.verificationStatus !== 'verified'}
                          onChange={(event) => void update(account, { bulkExportAllowed: event.target.checked })}
                        />
                        <span>разрешена</span>
                      </label>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="admin-actions">
                    {isLegal && isAdmin && account.verificationStatus !== 'verified' && (
                      <button type="button" className="admin-link-button" disabled={busy} onClick={() => void update(account, { verificationStatus: 'verified' })}>
                        Подтвердить
                      </button>
                    )}
                    {isLegal && isAdmin && account.verificationStatus !== 'rejected' && (
                      <button
                        type="button"
                        className="admin-link-button muted"
                        disabled={busy}
                        onClick={() => void update(account, { verificationStatus: account.verificationStatus === 'verified' ? 'unverified' : 'rejected' })}
                      >
                        {account.verificationStatus === 'verified' ? 'Отозвать' : 'Отклонить'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default AdminAccountsPanel;
