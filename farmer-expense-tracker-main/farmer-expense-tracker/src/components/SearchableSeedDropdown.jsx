import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, X, Sprout } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';

export default function SearchableSeedDropdown({
  value = '',
  onChange,
  seedOptions = [],
  placeholder,
  id
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const filteredOptions = useMemo(() => {
    const q = (value || '').trim().toLowerCase();
    if (!q) return seedOptions;
    return seedOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [seedOptions, value]);

  const handleSelect = (opt) => {
    onChange(opt);
    setOpen(false);
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Search
          size={15}
          style={{
            position: 'absolute',
            left: 11,
            color: 'var(--text-soft)',
            pointerEvents: 'none'
          }}
        />
        <input
          id={id}
          type="text"
          className="form-input"
          style={{
            paddingLeft: 34,
            paddingRight: value ? 62 : 34,
            borderRadius: 'var(--radius-md)'
          }}
          placeholder={placeholder || t('expenses.seed_search_placeholder')}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          autoComplete="off"
          aria-expanded={open}
          aria-autocomplete="list"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setOpen(true);
            }}
            aria-label={t('common.clear')}
            style={{
              position: 'absolute',
              right: 30,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 6,
              color: 'var(--text-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={t('expenses.toggle_seed_list')}
          style={{
            position: 'absolute',
            right: 6,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 6,
            color: 'var(--text-soft)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <ChevronDown size={16} />
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 60,
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-lg)',
            maxHeight: 220,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch'
          }}
        >
          {seedOptions.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-soft)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sprout size={15} color="var(--primary)" style={{ flexShrink: 0 }} />
              <span>{t('expenses.seed_empty_state')}</span>
            </div>
          ) : filteredOptions.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-soft)' }}>
              {t('expenses.seed_no_match')}
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = value.trim().toLowerCase() === opt.toLowerCase();
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(opt)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '10px 14px',
                    minHeight: 44,
                    border: 'none',
                    borderBottom: '1px solid var(--line)',
                    backgroundColor: isSelected ? 'var(--primary-soft)' : 'transparent',
                    color: isSelected ? 'var(--primary-dark)' : 'var(--text)',
                    fontWeight: isSelected ? 700 : 500,
                    fontSize: 14,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  <span>🌱</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opt}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
