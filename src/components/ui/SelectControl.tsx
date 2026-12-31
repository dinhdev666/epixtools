import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import '@/styles/pickers.css';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectControlProps {
  id?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  labelledBy?: string;
  ariaLabel?: string;
}

/** Custom accessible combobox + listbox that never opens a native select popup. */
export default function SelectControl({
  id,
  value,
  options,
  onChange,
  disabled = false,
  className,
  labelledBy,
  ariaLabel,
}: SelectControlProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const expanded = open && !disabled;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!disabled || !open) return;
    const timer = window.setTimeout(() => setOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [disabled, open]);

  useEffect(() => {
    if (!expanded) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [expanded, activeIndex]);

  function nextEnabled(start: number, direction: 1 | -1): number {
    if (options.length === 0) return 0;
    let index = start;
    for (let step = 0; step < options.length; step += 1) {
      index = (index + direction + options.length) % options.length;
      if (!options[index]?.disabled) return index;
    }
    return start;
  }

  function openMenu(initialIndex = selectedIndex) {
    if (disabled || options.length === 0) return;
    let index = Math.min(Math.max(initialIndex, 0), options.length - 1);
    if (options[index]?.disabled) index = nextEnabled(index, 1);
    setActiveIndex(index);
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    if (option.value !== value) onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu(selectedIndex);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu(selectedIndex);
        setActiveIndex(nextEnabled(selectedIndex, -1));
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => nextEnabled(index, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => nextEnabled(index, -1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(nextEnabled(-1, 1));
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(nextEnabled(options.length, -1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  const selected = options.find((option) => option.value === value);
  const activeId = expanded ? `${listId}-${activeIndex}` : undefined;

  return (
    <div ref={rootRef} className={`select-control${className ? ` ${className}` : ''}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="field-select select-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeId}
        aria-labelledby={labelledBy}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (expanded ? setOpen(false) : openMenu(selectedIndex))}
        onKeyDown={handleKeyDown}
      >
        <span className="select-value">{selected?.label ?? ''}</span>
        <ChevronDown className="select-chevron" size={16} strokeWidth={1.9} aria-hidden="true" />
      </button>
      {expanded && (
        <div id={listId} className="select-menu" role="listbox" aria-labelledby={labelledBy}>
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                className={`select-option${index === activeIndex ? ' is-active' : ''}${
                  isSelected ? ' is-selected' : ''
                }${option.disabled ? ' is-disabled' : ''}`}
                onMouseEnter={() => {
                  if (!option.disabled) setActiveIndex(index);
                }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {isSelected && <Check size={15} strokeWidth={2.2} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
