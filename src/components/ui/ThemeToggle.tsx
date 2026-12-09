'use client';

import React, { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';

export type ThemeMode = 'dark' | 'light';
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
  const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      onClick={() => applyThemeMode(next)}
      aria-label="Toggle color theme"
      title={`Switch to ${next} mode`}
      aria-pressed={theme === 'light'}
      data-testid="theme-toggle"
      className={`inline-flex items-center gap-1.5 rounded-md border border-tq-border bg-tq-surface px-2.5 py-1 text-[11px] font-medium text-tq-ink hover:border-cyan-500/50 ${className}`}
    >
      {theme === 'dark' ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span>Light</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-cyan-700" />
          <span>Dark</span>
        </>
      )}
    </button>
  );
}
