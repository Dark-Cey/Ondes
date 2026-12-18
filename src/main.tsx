import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LanguageProvider } from './utils/i18n.tsx';
import {
  applyTypographyPreferences,
  hasCustomFontSizePreference,
} from './utils/typography.ts';
import { preloadCustomRingtone } from './utils/ringtone.ts';
import './index.css';

applyTypographyPreferences();
void preloadCustomRingtone();

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true);
  },
});

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('resize', () => {
    if (!hasCustomFontSizePreference()) {
      applyTypographyPreferences();
    }
  });

  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
  let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalLink) {
    canonicalLink = document.createElement('link');
    canonicalLink.rel = 'canonical';
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.href = canonicalUrl;

  let ogUrlMeta = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
  if (!ogUrlMeta) {
    ogUrlMeta = document.createElement('meta');
    ogUrlMeta.setAttribute('property', 'og:url');
    document.head.appendChild(ogUrlMeta);
  }
  ogUrlMeta.content = canonicalUrl;

  document.addEventListener('dragstart', (event) => {
    if (event.target instanceof HTMLImageElement) {
      event.preventDefault();
    }
  });

  document.addEventListener('contextmenu', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest('input, textarea, [contenteditable="true"]') ||
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA'
    ) {
      return;
    }
    if (target instanceof HTMLImageElement || target instanceof HTMLVideoElement) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>
);
