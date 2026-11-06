import React, { Children, isValidElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import '../MultiSelect/MultiSelect.css';
import './Select.css';

interface SelectItem {
  kind: 'option' | 'group';
  value: string;
  label: string;
  disabled: boolean;
}

const textOf = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
};

// Flattens <option>/<optgroup> children (also from maps and fragments) into list rows.
const collectItems = (children: ReactNode, items: SelectItem[] = []): SelectItem[] => {
  Children.forEach(children, (child) => {
    if (!isValidElement<{ children?: ReactNode; value?: unknown; disabled?: boolean; label?: string }>(child)) return;
    if (child.type === 'option') {
      const label = textOf(child.props.children);
      items.push({
        kind: 'option',
        value: child.props.value === undefined ? label : String(child.props.value),
        label,
        disabled: Boolean(child.props.disabled),
      });
    } else if (child.type === 'optgroup') {
      items.push({ kind: 'group', value: '', label: child.props.label ?? '', disabled: true });
      collectItems(child.props.children, items);
    } else {
      collectItems(child.props.children, items);
    }
  });
  return items;
};

const normalize = (value: string) => value.toLowerCase().trim();
const PANEL_SPACE = 340;
// Very long lists (thousands of IDs) render only the first rows; search narrows them down.
const MAX_VISIBLE = 200;

// Drop-in replacement for <select>: the field itself stays a native select (so page styles,
// labels and forms keep working), but its list opens as the same panel as MultiSelect,
// so single and multiple choice filters look alike everywhere.
const Select: React.FC<SelectHTMLAttributes<HTMLSelectElement>> = ({ children, onMouseDown, onKeyDown, ...props }) => {
  const { t } = useTranslation();
  const selectRef = useRef<HTMLSelectElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(-1);
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number; height: number; up: boolean } | null>(
    null,
  );

  const items = useMemo(() => collectItems(children), [children]);
  const optionCount = items.filter((item) => item.kind === 'option').length;
  const showSearch = optionCount > 8;
  const currentValue = props.value === undefined ? selectRef.current?.value : String(props.value);

  const matchingItems = useMemo(() => {
    const normalizedQuery = normalize(query);
    const choosable = items.filter((item) => !(item.kind === 'option' && item.disabled && item.value === ''));
    if (!normalizedQuery) return choosable;
    return choosable.filter((item) => item.kind === 'option' && normalize(item.label).includes(normalizedQuery));
  }, [items, query]);
  const visibleItems = useMemo(() => {
    if (matchingItems.length <= MAX_VISIBLE) return matchingItems;
    const head = matchingItems.slice(0, MAX_VISIBLE);
    // Keep the chosen row reachable even when it is beyond the cut.
    const chosen = matchingItems.find((item) => item.kind === 'option' && item.value === currentValue);
    return chosen && !head.includes(chosen) ? [chosen, ...head] : head;
  }, [matchingItems, currentValue]);

  const place = useCallback(() => {
    const bounds = selectRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const spaceBelow = window.innerHeight - bounds.bottom;
    setAnchor({
      top: bounds.top,
      left: bounds.left,
      width: bounds.width,
      height: bounds.height,
      up: spaceBelow < PANEL_SPACE && bounds.top > spaceBelow,
    });
  }, []);

  const open = () => {
    if (props.disabled) return;
    place();
    setQuery('');
    setIsOpen(true);
  };

  const close = (refocus = false) => {
    setIsOpen(false);
    if (refocus) selectRef.current?.focus();
  };

  // Fires a real change event, so the page's onChange receives the usual event object.
  const choose = (value: string) => {
    const select = selectRef.current;
    if (select) {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(select, value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close(true);
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    const current = visibleItems.findIndex((item) => item.kind === 'option' && item.value === currentValue);
    // While searching, Enter picks the first match.
    const first = visibleItems.findIndex((item) => item.kind === 'option' && !item.disabled);
    setHighlighted(query || current < 0 ? first : current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, query]);

  useEffect(() => {
    if (!isOpen) return undefined;
    (showSearch ? searchRef.current : listRef.current)?.focus();
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !selectRef.current?.contains(target)) close();
    };
    const handleScroll = (event: Event) => {
      if (!panelRef.current?.contains(event.target as Node)) place();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', place);
    };
  }, [isOpen, showSearch, place]);

  useEffect(() => {
    listRef.current?.querySelector('.is-highlighted')?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  const moveHighlight = (step: number) => {
    if (!visibleItems.length) return;
    let index = highlighted;
    for (let i = 0; i < visibleItems.length; i += 1) {
      index = (index + step + visibleItems.length) % visibleItems.length;
      const item = visibleItems[index];
      if (item.kind === 'option' && !item.disabled) break;
    }
    setHighlighted(index);
  };

  const handlePanelKeys = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveHighlight(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const item = visibleItems[highlighted];
      if (item?.kind === 'option' && !item.disabled) choose(item.value);
    }
  };

  return (
    <>
      <select
        {...props}
        className={`${props.className ?? ''} app-select`}
        ref={selectRef}
        onMouseDown={(event) => {
          onMouseDown?.(event);
          if (event.button !== 0) return;
          // The browser's own list is replaced by the panel below.
          event.preventDefault();
          selectRef.current?.focus();
          if (isOpen) close();
          else open();
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if ([' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            open();
          }
        }}
      >
        {children}
      </select>

      {isOpen &&
        anchor &&
        createPortal(
          <div
            className={`multi-select select-popover${anchor.up ? ' is-up' : ''}`}
            style={{ top: anchor.top, left: anchor.left, width: anchor.width, height: anchor.height }}
          >
            <div className="multi-select-panel" ref={panelRef} onKeyDown={handlePanelKeys}>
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
              <div className="multi-select-list" role="listbox" tabIndex={-1} ref={listRef}>
                {visibleItems.map((item, index) =>
                  item.kind === 'group' ? (
                    <div key={`group-${item.label}-${index}`} className="select-group-label">
                      {item.label}
                    </div>
                  ) : (
                    <button
                      type="button"
                      key={`${item.value}-${index}`}
                      role="option"
                      tabIndex={-1}
                      aria-selected={item.value === currentValue}
                      disabled={item.disabled}
                      className={`multi-select-option${item.value === currentValue ? ' is-selected' : ''}${
                        index === highlighted ? ' is-highlighted' : ''
                      }`}
                      onMouseEnter={() => setHighlighted(index)}
                      onClick={() => choose(item.value)}
                    >
                      <span className="multi-select-check" aria-hidden="true">
                        {item.value === currentValue && <Check size={13} />}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  ),
                )}
                {visibleItems.length === 0 && <div className="multi-select-empty">{t('multiselect_nothing_found')}</div>}
                {matchingItems.length > visibleItems.length && (
                  <div className="multi-select-empty">
                    {t('multiselect_refine', { shown: visibleItems.length, total: matchingItems.length })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

export default Select;
