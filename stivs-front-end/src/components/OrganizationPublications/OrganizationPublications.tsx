import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, Building2, FileText, Quote, Search, Users, X } from 'lucide-react';
import { publicationsApi } from '../../api/services';
import type { OrganizationPublication, OrganizationPublicationRegion, OrganizationPublicationsReport } from '../../api/types';
import { formatNumber } from '../../utils/metrics';
import './OrganizationPublications.css';

type Lang = 'ru' | 'kk' | 'en';
type SortKey = 'articles' | 'citations' | 'authors' | 'perArticle';

const PAGE_SIZE = 15;

const toLang = (language: string): Lang => {
  const code = language.slice(0, 2);
  return code === 'kk' || code === 'en' ? code : 'ru';
};

const orgName = (item: OrganizationPublication, lang: Lang) =>
  lang === 'kk' ? item.nameKk : lang === 'en' ? item.nameEn : item.nameRu;

const regionLabel = (item: Pick<OrganizationPublicationRegion, 'regionRu' | 'regionKk' | 'regionEn'>, lang: Lang) =>
  lang === 'kk' ? item.regionKk : lang === 'en' ? item.regionEn : item.regionRu;

const perArticle = (item: { articles: number; citations: number }) => (item.articles > 0 ? item.citations / item.articles : 0);

interface OrganizationPublicationsProps {
  // Region selected on the page map (canonical name, e.g. "Город Алматы"), or null for the whole country.
  selectedRegion: string | null;
  onSelectRegion: (region: string | null) => void;
}

// "Статьи и цитирования организаций": totals, a region ranking and a searchable, sortable
// organization table. Follows the region selected on the page map.
const OrganizationPublications: React.FC<OrganizationPublicationsProps> = ({ selectedRegion, onSelectRegion }) => {
  const { t, i18n } = useTranslation();
  const lang = toLang(i18n.language);
  const [report, setReport] = useState<OrganizationPublicationsReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('articles');
  const [visible, setVisible] = useState(PAGE_SIZE);

  useEffect(() => {
    const controller = new AbortController();
    publicationsApi
      .organizations(controller.signal)
      .then(setReport)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => setVisible(PAGE_SIZE), [query, sortKey, selectedRegion]);

  const decimal = (value: number) => {
    const text = value.toFixed(2);
    return lang === 'en' ? text : text.replace('.', ',');
  };

  const regionRow = useMemo(
    () => report?.regions.find((region) => region.region === selectedRegion) ?? null,
    [report, selectedRegion],
  );

  const totals = regionRow
    ? { organizations: regionRow.organizations, articles: regionRow.articles, citations: regionRow.citations, authors: regionRow.authors }
    : report?.totals;

  const rows = useMemo(() => {
    if (!report) return [];
    const needle = query.trim().toLowerCase();
    const filtered = report.items.filter(
      (item) =>
        (!selectedRegion || item.region === selectedRegion) &&
        (!needle || [item.nameRu, item.nameKk, item.nameEn].some((name) => name.toLowerCase().includes(needle))),
    );
    const value = (item: OrganizationPublication) => (sortKey === 'perArticle' ? perArticle(item) : item[sortKey]);
    return [...filtered].sort((a, b) => value(b) - value(a) || b.articles - a.articles);
  }, [report, query, selectedRegion, sortKey]);

  const maxRegionArticles = Math.max(1, ...(report?.regions.map((region) => region.articles) ?? [1]));

  if (failed) {
    return null;
  }

  const kpis = [
    { id: 'organizations', Icon: Building2, value: totals?.organizations ?? 0 },
    { id: 'articles', Icon: FileText, value: totals?.articles ?? 0 },
    { id: 'citations', Icon: Quote, value: totals?.citations ?? 0 },
    { id: 'authors', Icon: Users, value: totals?.authors ?? 0 },
  ];

  const sortHeader = (key: SortKey, label: string, hint?: string) => (
    <th scope="col" className="orgpub-num" aria-sort={sortKey === key ? 'descending' : 'none'}>
      <button
        type="button"
        className={sortKey === key ? 'orgpub-sort is-active' : 'orgpub-sort'}
        onClick={() => setSortKey(key)}
        title={hint ?? label}
      >
        {label}
        <ArrowDown size={13} aria-hidden="true" />
      </button>
    </th>
  );

  return (
    <section className="publications-chart-card orgpub" aria-labelledby="orgpub-title">
      <header className="orgpub-header">
        <div>
          <h3 id="orgpub-title">{t('orgpub_title')}</h3>
          <p>{t('orgpub_subtitle', { period: report?.period || '—' })}</p>
        </div>
        {regionRow && (
          <button type="button" className="orgpub-region-chip" onClick={() => onSelectRegion(null)}>
            {regionLabel(regionRow, lang)}
            <X size={14} aria-label={t('orgpub_clear_region')} />
          </button>
        )}
      </header>

      <dl className="orgpub-kpis">
        {kpis.map(({ id, Icon, value }) => (
          <div key={id} className={`orgpub-kpi orgpub-kpi--${id}`}>
            <dt>
              <Icon size={16} aria-hidden="true" />
              {t(`orgpub_kpi_${id}`)}
            </dt>
            <dd>{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>

      {!report ? (
        <div className="publications-chart-empty">{t('publications_priority_loading')}</div>
      ) : (
        <div className="orgpub-body">
          <div className="orgpub-regions">
            <h4>{t('orgpub_regions_title')}</h4>
            <ol>
              {report.regions.map((region) => {
                const isActive = region.region === selectedRegion;
                return (
                  <li key={region.region}>
                    <button
                      type="button"
                      className={isActive ? 'orgpub-region is-active' : 'orgpub-region'}
                      aria-pressed={isActive}
                      onClick={() => onSelectRegion(isActive ? null : region.region)}
                    >
                      <span className="orgpub-region-name">{regionLabel(region, lang)}</span>
                      <span className="orgpub-region-value">{formatNumber(region.articles)}</span>
                      <span className="orgpub-region-bar" aria-hidden="true">
                        <span style={{ width: `${(region.articles / maxRegionArticles) * 100}%` }} />
                      </span>
                      <span className="orgpub-region-meta">
                        {t('orgpub_region_meta', {
                          organizations: formatNumber(region.organizations),
                          citations: formatNumber(region.citations),
                        })}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="orgpub-table-wrap">
            <div className="orgpub-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('orgpub_search_placeholder')}
                aria-label={t('orgpub_search_placeholder')}
              />
              {query && (
                <button type="button" className="orgpub-search-clear" onClick={() => setQuery('')} aria-label={t('orgpub_search_clear')}>
                  <X size={15} />
                </button>
              )}
            </div>

            {rows.length === 0 ? (
              <div className="publications-chart-empty">{t('orgpub_nothing_found')}</div>
            ) : (
              <>
                <div className="orgpub-table-scroll">
                  <table className="orgpub-table">
                    <thead>
                      <tr>
                        <th scope="col" className="orgpub-rank">
                          №
                        </th>
                        <th scope="col">{t('orgpub_col_organization')}</th>
                        {sortHeader('articles', t('orgpub_kpi_articles'))}
                        {sortHeader('citations', t('orgpub_kpi_citations'))}
                        {sortHeader('authors', t('orgpub_kpi_authors'))}
                        {sortHeader('perArticle', t('orgpub_col_per_article_short'), t('orgpub_col_per_article'))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, visible).map((item, index) => (
                        <tr key={item.id}>
                          <td className="orgpub-rank">{index + 1}</td>
                          <td>
                            <span className="orgpub-org-name">{orgName(item, lang)}</span>
                            {!selectedRegion && <span className="orgpub-org-region">{regionLabel(item, lang)}</span>}
                          </td>
                          <td className="orgpub-num">{formatNumber(item.articles)}</td>
                          <td className="orgpub-num">{formatNumber(item.citations)}</td>
                          <td className="orgpub-num">{formatNumber(item.authors)}</td>
                          <td className="orgpub-num">{decimal(perArticle(item))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="orgpub-table-footer">
                  <span>{t('orgpub_shown', { shown: formatNumber(Math.min(visible, rows.length)), total: formatNumber(rows.length) })}</span>
                  {visible < rows.length && (
                    <button type="button" className="orgpub-more" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
                      {t('orgpub_show_more')}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default OrganizationPublications;
