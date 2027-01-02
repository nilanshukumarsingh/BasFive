import React, { useEffect, useRef, useState } from 'react';

/**
 * Sleek custom dropdown menu replacing native OS <select>.
 * Supports click-outside close, Escape key, active checkmark,
 * optional secondary label/meta, and Light/Dark CSS tokens.
 */
export default function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select...',
  align = 'left',
  minWidth = 156,
  compact = false,
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  const selected = options.find((opt) => opt.value === value) || null;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="cselect" ref={rootRef} style={{ minWidth }}>
      <button
        type="button"
        className={`cselect-trigger ${open ? 'is-open' : ''} ${compact ? 'is-compact' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || placeholder}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="cselect-value">
          {selected ? (
            <>
              <span className="cselect-label">{selected.label}</span>
              {selected.meta ? <span className="cselect-meta">{selected.meta}</span> : null}
            </>
          ) : (
            <span className="cselect-placeholder">{placeholder}</span>
          )}
        </span>
        <svg
          className={`cselect-chevron ${open ? 'is-open' : ''}`}
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          className={`cselect-menu ${align === 'right' ? 'align-right' : ''}`}
          role="listbox"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={`cselect-option ${active ? 'is-active' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="cselect-opt-main">
                  <span className="cselect-opt-label">{opt.label}</span>
                  {opt.meta ? <span className="cselect-opt-meta">{opt.meta}</span> : null}
                </span>
                {opt.badge !== undefined && opt.badge !== null ? (
                  <span className="cselect-opt-badge">{opt.badge}</span>
                ) : null}
                {active ? (
                  <svg
                    className="cselect-check"
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
