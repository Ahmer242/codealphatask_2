'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import toast from 'react-hot-toast';
import { Trash2, Download } from 'lucide-react';

export default function InitializePage() {
  const [status, setStatus] = useState('');

  const clearLocalStorage = () => {
    if (window.confirm('Are you sure you want to clear your local cart session?')) {
      localStorage.removeItem('cart-storage');
      setStatus('🗑️ Local cart storage cleared');
      toast.success('Cart storage cleared');
    }
  };

  const viewData = async () => {
    try {
      const res = await fetch('/api/products?admin=true');
      const json = await res.json();
      const products = json.data || [];
      console.log('Database Products:', products);
      setStatus(`📊 DB Products: ${products.length} (Check browser console)`);
      toast.success('Database products logged to console');
    } catch {
      toast.error('Failed to fetch DB products');
    }
  };

  const exportData = async () => {
    try {
      const res = await fetch('/api/products?admin=true');
      const json = await res.json();
      const products = json.data || [];
      const blob = new Blob([JSON.stringify(products, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'db_products_export.json';
      a.click();
      toast.success('Database products exported!');
    } catch {
      toast.error('Failed to export DB products');
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 py-12">
      <div className="max-w-3xl mx-auto px-6">
        <Card>
          <CardContent className="p-8">
            <h1 className="text-3xl font-bold text-neutral-900 mb-2">Data Initialization</h1>
            <p className="text-neutral-600 mb-8">
              Manage your product data and localStorage
            </p>

            <div className="space-y-4">
              {/* View Data */}
              <div className="flex items-center justify-between p-4 border border-neutral-200 rounded-lg">
                <div>
                  <h3 className="font-semibold text-neutral-900">View Data</h3>
                  <p className="text-sm text-neutral-600">
                    Check what&apos;s currently in localStorage
                  </p>
                </div>
                <Button variant="outline" onClick={viewData}>
                  View
                </Button>
              </div>

              {/* Export Data */}
              <div className="flex items-center justify-between p-4 border border-neutral-200 rounded-lg">
                <div>
                  <h3 className="font-semibold text-neutral-900">Export Data</h3>
                  <p className="text-sm text-neutral-600">
                    Download localStorage data as JSON
                  </p>
                </div>
                <Button variant="outline" icon={<Download size={18} />} onClick={exportData}>
                  Export
                </Button>
              </div>

              {/* Clear Data */}
              <div className="flex items-center justify-between p-4 border border-neutral-200 rounded-lg">
                <div>
                  <h3 className="font-semibold text-neutral-900">Clear All Data</h3>
                  <p className="text-sm text-neutral-600">
                    Remove all products, variants, and cart data
                  </p>
                </div>
                <Button variant="danger" icon={<Trash2 size={18} />} onClick={clearLocalStorage}>
                  Clear
                </Button>
              </div>
            </div>

            {/* Status */}
            {status && (
              <div className="mt-6 p-4 bg-neutral-100 rounded-lg">
                <p className="text-sm font-mono text-neutral-900">{status}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}