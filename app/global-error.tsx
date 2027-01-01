'use client';

import { useEffect } from 'react';
import { getSafeErrorInfo, reportError } from '@/lib/observability';

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  const { digest } = getSafeErrorInfo(error);

  useEffect(() => {
    reportError(error, { route: 'global', source: 'global-error-boundary', digest });
  }, [error, digest]);

  const handleRetry = () => {
    if (typeof retry === 'function') {
      retry();
      return;
    }
    if (typeof reset === 'function') {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <html lang="en">
      <head>
        <title>Error | MIVESSORA</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#F8FCFF',
          color: '#163B66',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          padding: '24px',
        }}
      >
        <main
          role="alert"
          style={{
            width: '100%',
            maxWidth: '480px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #DCEAF1',
            borderRadius: '16px',
            padding: '32px 24px',
            textAlign: 'center',
            boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
          }}
        >
          <p
            style={{
              margin: '0 0 8px 0',
              fontSize: '12px',
              fontWeight: 700,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: '#163B66',
            }}
          >
            MIVESSORA
          </p>
          <h1 style={{ margin: '0 0 12px 0', fontSize: '24px', fontWeight: 700 }}>
            Something went wrong
          </h1>
          <p style={{ margin: '0 0 20px 0', fontSize: '15px', lineHeight: 1.6, color: '#395C78' }}>
            We hit an unexpected issue while loading the storefront. Please try again.
          </p>
          {digest ? (
            <p
              style={{
                margin: '0 0 20px 0',
                padding: '8px 12px',
                borderRadius: '8px',
                backgroundColor: '#F8FCFF',
                border: '1px solid #DCEAF1',
                fontSize: '12px',
                color: '#395C78',
              }}
            >
              Support reference: <strong>{digest}</strong>
            </p>
          ) : null}
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleRetry}
              style={{
                minHeight: '44px',
                padding: '10px 20px',
                borderRadius: '8px',
                border: '1px solid #B9CCDB',
                backgroundColor: '#C6D8E6',
                color: '#163B66',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              style={{
                minHeight: '44px',
                padding: '10px 20px',
                borderRadius: '8px',
                border: '2px solid #C9DCE5',
                backgroundColor: '#FFFFFF',
                color: '#163B66',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Return Home
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
