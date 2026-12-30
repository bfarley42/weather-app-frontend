import { useId, useState, type KeyboardEvent } from 'react';
import type { LocationSearchResult } from './locationSelection';

export function useWeatherSearch(
  results: LocationSearchResult[], open: boolean, setOpen: (open: boolean) => void,
  select: (result: LocationSearchResult) => void, comparisonLabel?: string,
) {
  const id = 'weather-search-' + useId();
  const list = id + '-results';
  const [index, setIndex] = useState(-1);
  const active = open && results[index] ? index : -1;

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setIndex(-1);
      if (comparisonLabel) e.currentTarget.blur();
    } else if (e.key === 'Enter' && open && results.length) {
      e.preventDefault();
      select(results[Math.max(0, active)]);
      setIndex(-1);
    } else if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setOpen(true);
      const last = results.length - 1;
      const next = e.key === 'ArrowDown' ? (active === last ? 0 : active + 1)
        : (active <= 0 ? last : active - 1);
      setIndex(next);
      requestAnimationFrame(() => document.getElementById(list + '-' + next)?.scrollIntoView({ block: 'nearest' }));
    }
  }

  return {
    input: {
      id, name: 'weather-search', type: 'search', role: 'combobox', autoComplete: 'off',
      placeholder: 'Search for a place', 'aria-label': comparisonLabel ?? 'Search for a place',
      'aria-autocomplete': 'list' as const, 'aria-expanded': open,
      'aria-controls': open ? list : undefined,
      'aria-activedescendant': active >= 0 ? list + '-' + active : undefined,
      'data-1p-ignore': 'true', 'data-lpignore': 'true', 'data-bwignore': 'true', 'data-form-type': 'other',
      onKeyDown, onInput: () => setIndex(-1), onBlur: () => setIndex(-1),
    },
    list: { id: list, role: 'listbox', 'aria-label': 'Matching places' },
    option: (i: number) => ({
      id: list + '-' + i, role: 'option', tabIndex: -1, 'aria-selected': i === active,
    }),
  };
}
