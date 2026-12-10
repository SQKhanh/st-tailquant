'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { getThemeControlAttrs, type ThemeMode } from '@/domain/shared/theme';

export type { ThemeMode };
const STORAGE_KEY = 'tq-theme';
const THEME_EVENT = 'tq-theme-change';

function subscribeTheme(callback: () => void): () => void {
  const onEvent = () => callback();
  window.addEventListener(THEME_EVENT, onEvent);
  window.addEventListener('storage', onEvent);
  return () => {
    window.removeEventListener(THEME_EVENT, onEvent);
    window.removeEventListener('storage', onEvent);
  };
}

function getThemeSnapshot(): ThemeMode {
  const attr = document.documentElement.getAttribute('data-theme');
  return attr === 'light' ? 'light' : 'dark';
}

function getServerThemeSnapshot(): ThemeMode {
  return 'dark';
}

export function applyThemeMode(next: ThemeMode): void {
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.classList.toggle('dark', next === 'dark');
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage disabled in strict private mode; DOM state remains active cleanly
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
  const attrs = getThemeControlAttrs(theme);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if ((saved === 'light' || saved === 'dark') && document.documentElement.getAttribute('data-theme') !== saved) {
        applyThemeMode(saved);
      }
    } catch {
      // ignore storage access errors in strict privacy mode
    }
  }, []);

  return (
    <button
      type="button"
      onClick={() => applyThemeMode(attrs.nextTheme)}
      aria-label={attrs.ariaLabel}
      title={attrs.title}
      aria-pressed={attrs.ariaPressed}
      data-testid="theme-toggle"
      className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition lg:min-h-0 sm:gap-1.5 sm:px-2.5 ${
        attrs.ariaPressed
          ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
          : 'border-tq-border bg-tq-surface text-tq-ink hover:border-tq-accent'
      } ${className}`}
    >
      <span className="tq-only-when-dark items-center gap-1 sm:gap-1.5">
        <Sun className="h-3.5 w-3.5 text-tq-muted" />
        <span>Light</span>
      </span>
      <span className="tq-only-when-light items-center gap-1 sm:gap-1.5">
        <Moon className="h-3.5 w-3.5 text-tq-accent" />
        <span>Dark</span>
      </span>
    </button>
  );
}
