import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './MultiSelect.css';

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectProps {
  id: string;
  values: string[];
  onChange: (values: string[]) => void;
  options: MultiSelectOption[];
  // Shown when nothing is selected, and as the "select all" row (an empty selection means no filter).
  allLabel: string;
  // Class of the page's own <select>, so the trigger looks like the neighbouring filters.
  className?: string;
  disabled?: boolean;
  // Search box; on by default for long lists.
  searchable?: boolean;
  maxVisibleOptions?: number;
}

const normalize = (value: string): string => value.toLowerCase().trim();

const MultiSelect: React.FC<MultiSelectProps> = ({
  id,
  values,
  onChange,
  options,
  allLabel,
  className,
  disabled = false,
  searchable,
  maxVisibleOptions = 100,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const showSearch = searchable ?? options.length > 8;

  const selected = useMemo(() => new Set(values), [values]);
  const labelOf = useMemo(() => {
    const labels = new Map(options.map((option) => [option.value, option.label]));
    return (value: string) => labels.get(value) ?? value;
  }, [options]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return undefined;
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    searchRef.current?.focus();
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const matchingOptions = useMemo(() => {
    const normalizedQuery = normalize(query);
    return normalizedQuery
      ? options.filter((option) => normalize(option.label).includes(normalizedQuery))
      : options;
  }, [options, query]);
  const visibleOptions = matchingOptions.slice(0, maxVisibleOptions);

  const toggle = (value: string) => {
    onChange(selected.has(value) ? values.filter((item) => item !== value) : [...values, value]);
  };

  const summary =
    values.length === 0
      ? allLabel
      : values.length === 1
        ? labelOf(values[0])
        : t('multiselect_selected', { count: values.length });

  return (
    <div className="multi-select" ref={containerRef}>
      <button
        id={id}
        type="button"
        className={`${className ?? ''} multi-select-trigger${values.length ? ' has-value' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={disabled}
        title={values.map(labelOf).join('\n') || allLabel}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setIsOpen(false);
          }
        }}
      >
        <span className="multi-select-summary">{summary}</span>
        <ChevronDown size={16} className="multi-select-chevron" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className="multi-select-panel"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setIsOpen(false);
            }
          }}
        >
          {showSearch && (
            <input
              ref={searchRef}
              type="text"
              className="multi-select-search"
              placeholder={t('multiselect_search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={t('multiselect_search')}
            />
          )}

          <div className="multi-select-list" role="listbox" aria-multiselectable="true">
            <button
              type="button"
              className={`multi-select-option multi-select-option--all${values.length === 0 ? ' is-selected' : ''}`}
              role="option"
              aria-selected={values.length === 0}
              onClick={() => onChange([])}
            >
              <span className="multi-select-check" aria-hidden="true">
                {values.length === 0 && <Check size={13} />}
              </span>
              {allLabel}
            </button>
            {visibleOptions.map((option) => {
              const isSelected = selected.has(option.value);
              return (
                <button
                  type="button"
                  key={option.value}
                  role="option"
                  aria-selected={isSelected}
                  className={`multi-select-option${isSelected ? ' is-selected' : ''}`}
                  onClick={() => toggle(option.value)}
                >
                  <span className="multi-select-check" aria-hidden="true">
                    {isSelected && <Check size={13} />}
                  </span>
                  <span>{option.label}</span>
                </button>
              );
            })}
            {visibleOptions.length === 0 && <div className="multi-select-empty">{t('multiselect_nothing_found')}</div>}
            {matchingOptions.length > visibleOptions.length && (
              <div className="multi-select-empty">
                {t('multiselect_refine', { shown: visibleOptions.length, total: matchingOptions.length })}
              </div>
            )}
          </div>

          {values.length > 0 && (
            <div className="multi-select-footer">
              <span>{t('multiselect_selected', { count: values.length })}</span>
              <button type="button" onClick={() => onChange([])}>
                <X size={13} aria-hidden="true" />
                {t('multiselect_clear')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MultiSelect;
