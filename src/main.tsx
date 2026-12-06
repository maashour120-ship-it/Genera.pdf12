import './index.css';

import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { HeaderControls } from './components/auth/HeaderControls';
import { db, doc, getDocFromServer } from './firebase';
import { AuthProvider } from './lib/AuthContext';
import { registerHistoryGlobals } from './lib/history';
import { registerAndInitTools } from './tools';

const TemplatesPage = lazy(() => import('./components/templates/TemplatesPage'));
const PdfFormsPage = lazy(() => import('./components/pdf-forms/PdfFormsPage'));

const islandFallback = (
  <div className="ai-loading">
    <div className="spinner" />
    <p>جاري تحميل الأداة...</p>
  </div>
);

async function verifyFirebaseConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function mountReactIslands(): void {
  const templatesContainer = document.getElementById('page-templates');
  if (templatesContainer) {
    templatesContainer.innerHTML = '<div id="react-templates-root"></div>';
    const rootEl = document.getElementById('react-templates-root');
    if (rootEl) {
      createRoot(rootEl).render(
        <Suspense fallback={islandFallback}>
          <TemplatesPage />
        </Suspense>
      );
    }
  }

  const formsRootEl = document.getElementById('react-forms-root');
  if (formsRootEl) {
    createRoot(formsRootEl).render(
      <Suspense fallback={islandFallback}>
        <PdfFormsPage />
      </Suspense>
    );
  }

  const authContainer = document.getElementById('auth-container');
  if (authContainer) {
    createRoot(authContainer).render(
      <AuthProvider>
        <HeaderControls />
      </AuthProvider>
    );
  }
}

function enableLazyImageLoading(): void {
  const applyLazy = () => {
    document.querySelectorAll('img').forEach((img) => {
      if (!img.hasAttribute('loading')) {
        img.setAttribute('loading', 'lazy');
      }
    });
  };

  applyLazy();
  const observer = new MutationObserver(applyLazy);
  observer.observe(document.body, { childList: true, subtree: true });
}

function enableDeviceClassSync(): void {
  const updateDeviceClass = () => {
    const width = window.innerWidth;
    let deviceType = 'device-desktop';

    if (width < 768) {
      deviceType = 'device-mobile';
    } else if (width < 1024) {
      deviceType = 'device-tablet';
    } else if (width < 1440) {
      deviceType = 'device-laptop';
    }

    document.body.classList.remove(
      'device-mobile',
      'device-tablet',
      'device-laptop',
      'device-desktop'
    );
    document.body.classList.add(deviceType);
  };

  window.addEventListener('resize', updateDeviceClass);
  updateDeviceClass();
}

function bootstrap(): void {
  registerHistoryGlobals();
  registerAndInitTools();
  mountReactIslands();
  enableLazyImageLoading();
  enableDeviceClassSync();
  verifyFirebaseConnection();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
