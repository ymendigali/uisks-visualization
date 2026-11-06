import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Check, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, ShieldCheck, User, X } from 'lucide-react';
import './RegistrationPage.css';
import { ApiError } from '../api/client';
import { authApi } from '../api/services';
import type { AccountType, RegistrationPayload } from '../api/types';
import { useAccess } from '../context/AccessContext';
import { KZ_REGIONS, KZ_REGION_NAMES } from '../data/kzRegions';
import { isValidKzIdentifier } from '../utils/kzIdentifiers';
import { NcaLayerError, signWithNcaLayer } from '../utils/ncalayer';
import Select from '../components/Select/Select';

interface FormState {
  bin: string;
  organizationName: string;
  region: string;
  city: string;
  street: string;
  house: string;
  postalCode: string;
  orgPhone: string;
  orgEmail: string;
  lastName: string;
  firstName: string;
  middleName: string;
  position: string;
  phone: string;
  email: string;
  password: string;
  passwordConfirm: string;
  consent: boolean;
}

const EMPTY_FORM: FormState = {
  bin: '',
  organizationName: '',
  region: '',
  city: '',
  street: '',
  house: '',
  postalCode: '',
  orgPhone: '',
  orgEmail: '',
  lastName: '',
  firstName: '',
  middleName: '',
  position: '',
  phone: '',
  email: '',
  password: '',
  passwordConfirm: '',
  consent: false,
};

type Errors = Partial<Record<keyof FormState, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s()-]{10,20}$/;

// Same rules as the backend schema, checked as the user types.
const validate = (form: FormState, type: AccountType): Errors => {
  const errors: Errors = {};
  const required = (key: keyof FormState, message = 'Обязательное поле') => {
    if (!String(form[key]).trim()) errors[key] = message;
  };

  if (type === 'LEGAL_ENTITY') {
    if (!/^\d{12}$/.test(form.bin)) errors.bin = 'БИН — 12 цифр';
    else if (!isValidKzIdentifier(form.bin)) errors.bin = 'Неверная контрольная цифра — проверьте БИН';
    required('organizationName');
    required('region', 'Выберите регион');
    if (form.postalCode && !/^\d{6}$/.test(form.postalCode)) errors.postalCode = '6 цифр';
    if (!PHONE_RE.test(form.orgPhone)) errors.orgPhone = 'Например, +7 717 200 00 00';
    if (!EMAIL_RE.test(form.orgEmail)) errors.orgEmail = 'Некорректный e-mail';
    required('position');
  }

  if (form.lastName.trim().length < 2) errors.lastName = 'Не короче 2 символов';
  if (form.firstName.trim().length < 2) errors.firstName = 'Не короче 2 символов';
  if (!PHONE_RE.test(form.phone)) errors.phone = 'Например, +7 701 000 00 00';
  if (!EMAIL_RE.test(form.email)) errors.email = 'Некорректный e-mail';

  if (form.password.length < 8) errors.password = 'Не короче 8 символов';
  else if (!/[A-Za-zА-Яа-яЁё]/.test(form.password) || !/\d/.test(form.password))
    errors.password = 'Нужны буквы и цифры';
  if (form.passwordConfirm !== form.password) errors.passwordConfirm = 'Пароли не совпадают';
  if (!form.consent) errors.consent = 'Необходимо согласие';
  return errors;
};

const passwordStrength = (password: string): { score: number; label: string } => {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Za-zА-Яа-яЁё]/.test(password) && /\d/.test(password)) score += 1;
  if (/[^A-Za-zА-Яа-яЁё0-9]/.test(password) || (/[a-zа-яё]/.test(password) && /[A-ZА-ЯЁ]/.test(password))) score += 1;
  const labels = ['Слишком простой', 'Слабый', 'Средний', 'Хороший', 'Надёжный'];
  return { score, label: password ? labels[score] : '' };
};

// Access by account type (spec §7), shown next to the form.
const ACCESS_ROWS: Array<{ label: string; individual: boolean; legal: boolean }> = [
  { label: 'Все разделы, поиск и фильтры', individual: true, legal: true },
  { label: 'Графики и дашборды', individual: true, legal: true },
  { label: 'Скачать график как PNG/JPEG', individual: true, legal: true },
  { label: 'Экспорт таблиц в PDF', individual: false, legal: true },
  { label: 'Массовая выгрузка (по разрешению)', individual: false, legal: true },
];

const RegistrationPage: React.FC = () => {
  const navigate = useNavigate();
  const { signIn } = useAccess();
  const [accountType, setAccountType] = useState<AccountType>('LEGAL_ENTITY');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [touched, setTouched] = useState<Partial<Record<keyof FormState, boolean>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [submitState, setSubmitState] = useState<'idle' | 'signing' | 'submitting'>('idle');
  const [formError, setFormError] = useState<string | null>(null);
  const [orgLookup, setOrgLookup] = useState<'idle' | 'loading' | 'found' | 'new'>('idle');
  const [registered, setRegistered] = useState<{ signed: boolean; type: AccountType } | null>(null);

  const isLegal = accountType === 'LEGAL_ENTITY';
  const errors = useMemo(() => validate(form, accountType), [form, accountType]);
  const strength = passwordStrength(form.password);
  const cities = form.region ? KZ_REGIONS[form.region] ?? [] : [];

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value, ...(key === 'region' ? { city: '' } : {}) }));
  };
  const touch = (key: keyof FormState) => setTouched((prev) => ({ ...prev, [key]: true }));
  const errorOf = (key: keyof FormState) => (touched[key] ? errors[key] : undefined);

  // Spec §5: a BIN already registered fills the organization card (fewer duplicates and typos).
  useEffect(() => {
    if (!isLegal || !isValidKzIdentifier(form.bin)) {
      setOrgLookup('idle');
      return;
    }
    let cancelled = false;
    setOrgLookup('loading');
    authApi
      .lookupOrganization(form.bin)
      .then((result) => {
        if (cancelled) return;
        if (result.found && result.organization) {
          const org = result.organization;
          setForm((prev) => ({
            ...prev,
            organizationName: org.name,
            region: org.region ?? prev.region,
            city: org.city ?? prev.city,
            street: org.street ?? prev.street,
            house: org.house ?? prev.house,
            postalCode: org.postalCode ?? prev.postalCode,
          }));
          setOrgLookup('found');
        } else {
          setOrgLookup('new');
        }
      })
      .catch(() => !cancelled && setOrgLookup('idle'));
    return () => {
      cancelled = true;
    };
  }, [form.bin, isLegal]);

  const buildPayload = (): RegistrationPayload => ({
    accountType,
    email: form.email.trim(),
    password: form.password,
    lastName: form.lastName.trim(),
    firstName: form.firstName.trim(),
    middleName: form.middleName.trim() || undefined,
    phone: form.phone.trim(),
    consent: true,
    ...(isLegal
      ? {
          position: form.position.trim(),
          organization: {
            bin: form.bin,
            name: form.organizationName.trim(),
            region: form.region,
            city: form.city || undefined,
            street: form.street.trim() || undefined,
            house: form.house.trim() || undefined,
            postalCode: form.postalCode.trim() || undefined,
            phone: form.orgPhone.trim(),
            email: form.orgEmail.trim(),
          },
        }
      : {}),
  });

  const submit = async (withEcp: boolean) => {
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      setTouched(Object.fromEntries(Object.keys(form).map((key) => [key, true])));
      setFormError('Проверьте выделенные поля');
      return;
    }
    const payload = buildPayload();
    try {
      if (withEcp) {
        setSubmitState('signing');
        // The signed document: the registration data plus time, so a signature can't be replayed.
        const signedData = JSON.stringify({
          purpose: 'ЕИСНК: регистрация учётной записи',
          accountType,
          email: payload.email,
          bin: payload.organization?.bin,
          fullName: [payload.lastName, payload.firstName, payload.middleName].filter(Boolean).join(' '),
          signedAt: new Date().toISOString(),
        });
        const signature = await signWithNcaLayer(signedData, accountType);
        payload.ecp = { signature, signedData };
      }
      setSubmitState('submitting');
      const response = await authApi.register(payload);
      await signIn(response);
      setRegistered({ signed: withEcp, type: accountType });
    } catch (error) {
      if (error instanceof NcaLayerError || error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('Не удалось завершить регистрацию. Попробуйте ещё раз.');
      }
    } finally {
      setSubmitState('idle');
    }
  };

  const field = (
    key: keyof FormState,
    label: string,
    options: { type?: string; placeholder?: string; optional?: boolean; inputMode?: 'numeric' | 'tel' | 'email'; maxLength?: number; autoComplete?: string } = {},
  ) => (
    <label className={`reg-field${errorOf(key) ? ' reg-field--error' : ''}`}>
      <span className="reg-label">
        {label}
        {options.optional && <em>необязательно</em>}
      </span>
      <input
        type={options.type ?? 'text'}
        value={String(form[key])}
        placeholder={options.placeholder}
        inputMode={options.inputMode}
        maxLength={options.maxLength}
        autoComplete={options.autoComplete}
        onChange={(event) => update(key, event.target.value as never)}
        onBlur={() => touch(key)}
      />
      {errorOf(key) && <span className="reg-error">{errorOf(key)}</span>}
    </label>
  );

  if (registered) {
    const pendingLegal = registered.type === 'LEGAL_ENTITY';
    return (
      <div className="reg-page">
        <div className="reg-success">
          <CheckCircle2 size={48} className="reg-success-icon" />
          <h1>Учётная запись создана</h1>
          {pendingLegal ? (
            <p>
              {registered.signed
                ? 'Заявка подписана ЭЦП и передана на проверку сведений об организации и полномочиях.'
                : 'Заявка передана на проверку сведений об организации и полномочиях.'}{' '}
              До подтверждения доступны просмотр, поиск, графики и скачивание графиков как изображений. Экспорт данных
              откроется после проверки.
            </p>
          ) : (
            <p>Доступны все разрешённые разделы, поиск, фильтры, графики и скачивание графиков как изображений.</p>
          )}
          <button type="button" className="reg-primary" onClick={() => navigate('/')}>
            Перейти к данным
          </button>
        </div>
      </div>
    );
  }

  const busy = submitState !== 'idle';

  return (
    <div className="reg-page">
      <div className="reg-layout">
        <div className="reg-main">
          <header className="reg-header">
            <h1>Регистрация</h1>
            <p>
              Уже есть учётная запись? <Link to="/login">Войти</Link>
            </p>
          </header>

          <div className="reg-type" role="radiogroup" aria-label="Тип учётной записи">
            {(
              [
                { type: 'LEGAL_ENTITY', title: 'Юридическое лицо', text: 'Полный доступ и экспорт PDF', Icon: Building2 },
                { type: 'INDIVIDUAL', title: 'Физическое лицо', text: 'Просмотр и графики, без выгрузки', Icon: User },
              ] as const
            ).map(({ type, title, text, Icon }) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={accountType === type}
                className={`reg-type-option${accountType === type ? ' is-active' : ''}`}
                onClick={() => {
                  setAccountType(type);
                  setFormError(null);
                }}
              >
                <Icon size={22} />
                <span>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
              </button>
            ))}
          </div>

          <form className="reg-form" onSubmit={(event) => event.preventDefault()} noValidate>
            <section className="reg-card">
              <h2>Способ идентификации</h2>
              <div className="reg-methods">
                <div className="reg-method is-available">
                  <KeyRound size={20} />
                  <div>
                    <strong>{isLegal ? 'ЭЦП уполномоченного представителя юридического лица' : 'ЭЦП физического лица'}</strong>
                    <small>Подписание через NCALayer при отправке заявки</small>
                  </div>
                </div>
                <div className="reg-method is-soon">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>{isLegal ? 'Через АИС НЦГНТЭ' : 'ЦНП Astana Hub'}</strong>
                    <small>Интеграция в разработке</small>
                  </div>
                </div>
              </div>
            </section>

            {isLegal && (
              <section className="reg-card">
                <h2>Организация</h2>
                <div className="reg-grid reg-grid--bin">
                  <label className={`reg-field${errorOf('bin') ? ' reg-field--error' : ''}`}>
                    <span className="reg-label">БИН</span>
                    <div className="reg-bin">
                      <input
                        value={form.bin}
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="12 цифр"
                        onChange={(event) => update('bin', event.target.value.replace(/\D/g, '').slice(0, 12))}
                        onBlur={() => touch('bin')}
                      />
                      <span className="reg-bin-status" aria-live="polite">
                        {orgLookup === 'loading' && <Loader2 size={16} className="reg-spin" />}
                        {isValidKzIdentifier(form.bin) && orgLookup !== 'loading' && <Check size={16} />}
                      </span>
                    </div>
                    {errorOf('bin') && <span className="reg-error">{errorOf('bin')}</span>}
                    {orgLookup === 'found' && (
                      <span className="reg-hint reg-hint--ok">Организация уже зарегистрирована — данные заполнены</span>
                    )}
                  </label>
                  {field('organizationName', 'Наименование организации', { placeholder: 'Полное наименование' })}
                </div>
                <div className="reg-grid">
                  <label className={`reg-field${errorOf('region') ? ' reg-field--error' : ''}`}>
                    <span className="reg-label">Регион</span>
                    <Select value={form.region} onChange={(event) => update('region', event.target.value)} onBlur={() => touch('region')}>
                      <option value="">Выберите регион</option>
                      {KZ_REGION_NAMES.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </Select>
                    {errorOf('region') && <span className="reg-error">{errorOf('region')}</span>}
                  </label>
                  <label className="reg-field">
                    <span className="reg-label">
                      Город / район <em>необязательно</em>
                    </span>
                    <Select value={form.city} disabled={!form.region} onChange={(event) => update('city', event.target.value)}>
                      <option value="">{form.region ? 'Выберите город/район' : 'Сначала выберите регион'}</option>
                      {cities.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                <div className="reg-grid reg-grid--address">
                  {field('street', 'Улица', { optional: true })}
                  {field('house', 'Дом', { optional: true })}
                  {field('postalCode', 'Индекс', { optional: true, inputMode: 'numeric', maxLength: 6 })}
                </div>
                <div className="reg-grid">
                  {field('orgPhone', 'Телефон организации', { inputMode: 'tel', placeholder: '+7 717 200 00 00' })}
                  {field('orgEmail', 'E-mail организации', { inputMode: 'email', placeholder: 'info@org.kz' })}
                </div>
              </section>
            )}

            <section className="reg-card">
              <h2>{isLegal ? 'Уполномоченный представитель' : 'Личные данные'}</h2>
              <div className="reg-grid reg-grid--name">
                {field('lastName', 'Фамилия', { autoComplete: 'family-name' })}
                {field('firstName', 'Имя', { autoComplete: 'given-name' })}
                {field('middleName', 'Отчество', { optional: true, autoComplete: 'additional-name' })}
              </div>
              <div className="reg-grid">
                {isLegal && field('position', 'Должность', { placeholder: 'Например, руководитель отдела' })}
                {field('phone', 'Телефон', { inputMode: 'tel', placeholder: '+7 701 000 00 00', autoComplete: 'tel' })}
              </div>
            </section>

            <section className="reg-card">
              <h2>Вход в систему</h2>
              <div className="reg-grid">
                {field('email', isLegal ? 'E-mail представителя (логин)' : 'E-mail (логин)', {
                  inputMode: 'email',
                  autoComplete: 'email',
                })}
              </div>
              <div className="reg-grid">
                <label className={`reg-field${errorOf('password') ? ' reg-field--error' : ''}`}>
                  <span className="reg-label">Пароль</span>
                  <div className="reg-password">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      autoComplete="new-password"
                      onChange={(event) => update('password', event.target.value)}
                      onBlur={() => touch('password')}
                    />
                    <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  {form.password && (
                    <span className="reg-strength" data-score={strength.score}>
                      <span className="reg-strength-bar">
                        <span style={{ width: `${(strength.score / 4) * 100}%` }} />
                      </span>
                      {strength.label}
                    </span>
                  )}
                  {errorOf('password') && <span className="reg-error">{errorOf('password')}</span>}
                </label>
                <label className={`reg-field${errorOf('passwordConfirm') ? ' reg-field--error' : ''}`}>
                  <span className="reg-label">Повторите пароль</span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={form.passwordConfirm}
                    autoComplete="new-password"
                    onChange={(event) => update('passwordConfirm', event.target.value)}
                    onBlur={() => touch('passwordConfirm')}
                  />
                  {errorOf('passwordConfirm') && <span className="reg-error">{errorOf('passwordConfirm')}</span>}
                </label>
              </div>
            </section>

            <label className={`reg-consent${errorOf('consent') ? ' reg-field--error' : ''}`}>
              <input type="checkbox" checked={form.consent} onChange={(event) => update('consent', event.target.checked)} onBlur={() => touch('consent')} />
              <span>
                Я соглашаюсь с <Link to="/privacy-policy">политикой конфиденциальности</Link> и обработкой персональных данных
              </span>
            </label>

            {formError && (
              <p className="reg-form-error" role="alert">
                {formError}
              </p>
            )}

            <div className="reg-actions">
              <button type="button" className="reg-primary" disabled={busy} onClick={() => void submit(true)}>
                {submitState === 'signing' ? (
                  <>
                    <Loader2 size={18} className="reg-spin" /> Подпишите в окне NCALayer…
                  </>
                ) : submitState === 'submitting' ? (
                  <>
                    <Loader2 size={18} className="reg-spin" /> Отправляем…
                  </>
                ) : (
                  <>
                    <KeyRound size={18} /> Подписать ЭЦП и зарегистрироваться
                  </>
                )}
              </button>
              <button type="button" className="reg-secondary" disabled={busy} onClick={() => void submit(false)}>
                Зарегистрироваться без ЭЦП
              </button>
            </div>
            <p className="reg-note">
              {isLegal
                ? 'Без ЭЦП учётная запись создаётся сразу, а экспорт данных откроется после проверки сведений об организации.'
                : 'Без ЭЦП учётная запись создаётся сразу с правами физического лица.'}
            </p>
          </form>
        </div>

        <aside className="reg-aside" aria-label="Что даёт регистрация">
          <h2>Что даёт регистрация</h2>
          <table className="reg-access">
            <thead>
              <tr>
                <th />
                <th className={!isLegal ? 'is-current' : ''}>Физлицо</th>
                <th className={isLegal ? 'is-current' : ''}>Юрлицо</th>
              </tr>
            </thead>
            <tbody>
              {ACCESS_ROWS.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  {[row.individual, row.legal].map((allowed, index) => (
                    <td key={index} className={(index === 1) === isLegal ? 'is-current' : ''}>
                      {allowed ? <Check size={16} className="reg-yes" /> : <X size={16} className="reg-no" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p>Без регистрации все разделы доступны для просмотра. Регистрация нужна, чтобы скачивать графики и выгружать данные.</p>
        </aside>
      </div>
    </div>
  );
};

export default RegistrationPage;
