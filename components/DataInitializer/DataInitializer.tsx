    'use client';

import { useEffect } from 'react';

export default function DataInitializer() {
  useEffect(() => {
    // This component is now a no-op since all hardcoded products have been removed.
    // Products are managed through the database API or added via the admin panel.
  }, []);

  return null; // This component renders nothing
}