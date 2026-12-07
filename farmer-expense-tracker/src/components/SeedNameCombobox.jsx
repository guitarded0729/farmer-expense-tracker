import { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Search, Sprout, X } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';

/**
 * Mobile & Desktop friendly Searchable Seed Name Dropdown (Combobox).
 * Only displays actual seed names/varieties from existing project/DB records.
 * Displays a graceful empty state when no seed records exist.
 */
export default function SeedNameCombobox({
  value = '',
  onChange,
  options = [],
  placeholder,
  disabled = false,
  compact = false,
  inputId,
}) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setHighlightIdx(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const filteredOptions = useMemo(() => {
    const query = (value || '').trim().toLowerCase();
    if (!query) return options;
    return options.filter((opt) => (opt.name || '').toLowerCase().includes(query));
  }, [options, value]);

  const handleSelect = (opt) => {
    if (onChange) {
      onChange(opt.name, opt);
    }
    setIsOpen(false);
    setHighlightIdx(-1);
  };

  const handleKeyDown = (e) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => (filteredOptions.length > 0 ? Math.min(prev + 1, filteredOptions.length - 1) : -1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && highlightIdx >= 0 && filteredOptions[highlightIdx]) {
      e.preventDefault();
      handleSelect(filteredOptions[highlightIdx]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setHighlightIdx(-1);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 10,
            color: 'var(--primary)',
            pointerEvents: 'none',
            flexShrink: 0,
          }}
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          className="form-input"
          disabled={disabled}
          value={value}
          placeholder={placeholder || t('expenses.seed_search_placeholder') || 'Search or enter seed name...'}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            if (onChange) onChange(e.target.value, null);
            setIsOpen(true);
            setHighlightIdx(-1);
          }}
          onKeyDown={handleKeyDown}
          style={{
            paddingLeft: 32,
            paddingRight: value ? 62 : 34,
            minHeight: compact ? 40 : 44,
            height: compact ? 40 : undefined,
            fontSize: compact ? 14 : 16,
            borderRadius: 'var(--radius-md)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            right: 4,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
          }}
        >
          {value && !disabled && (
            <button
              type="button"
              onClick={() => {
                if (onChange) onChange('', null);
                setIsOpen(true);
                inputRef.current?.focus();
              }}
              aria-label={t('common.clear') || 'Clear'}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--text-soft)',
                cursor: 'pointer',
                padding: 4,
                minWidth: 28,
                minHeight: 28,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 4,
              }}
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setIsOpen((prev) => !prev)}
            aria-label={t('expenses.toggle_seed_list') || 'Toggle seed list'}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--text-soft)',
              cursor: 'pointer',
              padding: 4,
              minWidth: 28,
              minHeight: 28,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 4,
            }}
          >
            <ChevronDown
              size={16}
              style={{
                transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.15s ease',
              }}
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-lg)',
            zIndex: 1200,
            maxHeight: 230,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {options.length === 0 ? (
            <div
              style={{
                padding: '14px 12px',
                textAlign: 'center',
                color: 'var(--text-soft)',
                fontSize: 12,
                lineHeight: 1.45,
              }}
            >
              <Sprout size={18} style={{ color: 'var(--primary)', marginBottom: 4 }} />
              <div style={{ fontWeight: 600, color: 'var(--text)' }}>
                {t('expenses.no_seeds_title') || 'No saved seed varieties found'}
              </div>
              <div style={{ marginTop: 2 }}>
                {t('expenses.no_seeds_desc') || 'Type the seed name above to record it for this expense.'}
              </div>
            </div>
          ) : filteredOptions.length === 0 ? (
            <div
              style={{
                padding: '12px',
                fontSize: 12,
                color: 'var(--text-soft)',
                lineHeight: 1.4,
              }}
            >
              {t('expenses.no_matching_seeds', { query: value }) || `No saved seed matching "${value}". You can keep this name as entered.`}
            </div>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isHighlighted = idx === highlightIdx;
              const isSelected = (value || '').trim().toLowerCase() === opt.name.toLowerCase();
              return (
                <button
                  key={opt.name}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    // Keep input focus cleanly until click completes
                    e.preventDefault();
                  }}
                  onClick={() => handleSelect(opt)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 12px',
                    minHeight: 42,
                    border: 'none',
                    borderBottom: idx < filteredOptions.length - 1 ? '1px solid var(--line)' : 'none',
                    backgroundColor: isSelected
                      ? 'var(--primary-soft)'
                      : isHighlighted
                        ? 'var(--bg-dark)'
                        : 'transparent',
                    color: isSelected ? 'var(--primary-dark)' : 'var(--text)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 13,
                    fontWeight: isSelected ? 700 : 500,
                    fontFamily: 'inherit',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, wordBreak: 'break-word' }}>
                    <Sprout size={14} color="var(--primary)" style={{ flexShrink: 0 }} />
                    <span>{opt.name}</span>
                  </span>
                  {opt.crop && opt.crop.toLowerCase() !== opt.name.toLowerCase() && (
                    <span className="badge badge-neutral" style={{ fontSize: 10, flexShrink: 0 }}>
                      {opt.crop}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
