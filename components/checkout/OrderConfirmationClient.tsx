'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { CheckCircle } from 'lucide-react';
import Button from '@/components/ui/Button';
import { useCartStore } from '@/store/cartStore';

export default function OrderConfirmationPage() {
  const clearCart = useCartStore((state) => state.clearCart);

  useEffect(() => {
    clearCart();
  }, [clearCart]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center bg-neutral-50 px-4">
      <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-sm text-center">
        <div className="flex justify-center mb-6">
          <CheckCircle className="w-16 h-16 text-green-500" />
        </div>
        
        <h1 className="text-3xl font-bold text-neutral-900 mb-4">
          Order Confirmed!
        </h1>
        
        <p className="text-neutral-600 mb-8">
          Thank you for your purchase. We have received your order and are processing it now. 
          If you paid via Safepay (Credit Card, JazzCash, or EasyPaisa), your payment is secure.
        </p>
        
        <div className="space-y-4">
          <Link href="/shop" className="block">
            <Button size="lg" fullWidth>
              Continue Shopping
            </Button>
          </Link>
          <Link href="/" className="block">
            <Button variant="outline" size="lg" fullWidth>
              Return Home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
