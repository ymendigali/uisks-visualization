import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './SearchableSelect.css';

export interface SearchableSelectOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  allValue?: string;
  allLabel: string;
  placeholder?: string;
  maxVisibleOptions?: number;
}

const normalize = (value: string): string => value.toLowerCase().trim();

const PANEL_MAX_HEIGHT = 280;
const PANEL_GAP = 5;

// Where the list goes on screen: under the input, or above it when there is no room below.
type PanelPlace = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  value,
  onChange,
  options,
  allValue = 'all',
  allLabel,
  placeholder,
  maxVisibleOptions = 50,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<PanelPlace | null>(null);

  const selectedLabel = useMemo(() => {
    if (value === allValue) {
      return '';
    }
    return options.find((option) => option.value === value)?.label ?? value;
  }, [allValue, options, value]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
    }
  }, [isOpen, selectedLabel]);

  // The list is rendered in a portal on top of the page: inside the filter card it would be
  // covered by the dashboard cards below (they sit in a later stacking context).
  const updatePlace = useCallback(() => {
    const rect = inputRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - PANEL_GAP - 8;
    const above = rect.top - PANEL_GAP - 8;
    const openUp = below < Math.min(PANEL_MAX_HEIGHT, 180) && above > below;
    setPlace(
      openUp
        ? {
            left: rect.left,
            width: rect.width,
            bottom: window.innerHeight - rect.top + PANEL_GAP,
            maxHeight: Math.min(PANEL_MAX_HEIGHT, above),
          }
        : {
            left: rect.left,
            width: rect.width,
            top: rect.bottom + PANEL_GAP,
            maxHeight: Math.min(PANEL_MAX_HEIGHT, Math.max(below, 120)),
          },
    );
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    updatePlace();
    const handleScroll = (event: Event) => {
      // Scrolling the list itself must not move it.
      if (panelRef.current && event.target instanceof Node && panelRef.current.contains(event.target)) return;
      updatePlace();
    };
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', updatePlace);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', updatePlace);
    };
  }, [isOpen, updatePlace]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (containerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) {
      return options.slice(0, maxVisibleOptions);
    }
    return options
      .filter((option) => normalize(option.label).includes(normalizedQuery))
      .slice(0, maxVisibleOptions);
  }, [maxVisibleOptions, options, query]);

  const totalMatches = useMemo(() => {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) {
      return options.length;
    }
    return options.filter((option) => normalize(option.label).includes(normalizedQuery)).length;
  }, [options, query]);

  const commitSelection = (nextValue: string) => {
    onChange(nextValue);
    setQuery('');
    setIsOpen(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setIsOpen(false);
      setQuery('');
      inputRef.current?.blur();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIsOpen(true);
      setHighlightedIndex((prev) => Math.min(prev + 1, filteredOptions.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => Math.max(prev - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const option = filteredOptions[highlightedIndex];
      if (option) {
        commitSelection(option.value);
      }
    }
  };

  return (
    <div className="searchable-select" ref={containerRef}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-autocomplete="list"
        autoComplete="off"
        className="searchable-select-input"
        placeholder={placeholder}
        value={isOpen ? query : selectedLabel}
        onFocus={() => {
          setIsOpen(true);
          setQuery('');
          setHighlightedIndex(0);
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setHighlightedIndex(0);
          setIsOpen(true);
        }}
        onKeyDown={handleKeyDown}
      />
      {isOpen &&
        place &&
        createPortal(
          <div
            ref={panelRef}
            className="searchable-select-panel searchable-select-panel--floating"
            role="listbox"
            style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
          >
          <button
            type="button"
            className="searchable-select-option searchable-select-option--all"
            onMouseDown={(event) => {
              event.preventDefault();
              commitSelection(allValue);
            }}
          >
            {allLabel}
          </button>
          {filteredOptions.map((option, index) => (
            <button
              type="button"
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              className={
                index === highlightedIndex
                  ? 'searchable-select-option searchable-select-option--active'
                  : 'searchable-select-option'
              }
              onMouseEnter={() => setHighlightedIndex(index)}
              onMouseDown={(event) => {
                event.preventDefault();
                commitSelection(option.value);
              }}
            >
              {option.label}
            </button>
          ))}
          {filteredOptions.length === 0 && (
            <div className="searchable-select-empty">Ничего не найдено</div>
          )}
          {totalMatches > filteredOptions.length && (
            <div className="searchable-select-hint">
              Показаны первые {filteredOptions.length} из {totalMatches} — уточните запрос
            </div>
          )}
          </div>,
          document.body,
        )}
    </div>
  );
};

export default SearchableSelect;
