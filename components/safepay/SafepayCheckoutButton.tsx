'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { CreditCard } from 'lucide-react';

interface SafepayCheckoutButtonProps {
  trackerId: string;
  amount: number;
}

export default function SafepayCheckoutButton({ trackerId, amount }: SafepayCheckoutButtonProps) {
  const [isRedirecting, setIsRedirecting] = useState(false);

  const handlePayment = () => {
    setIsRedirecting(true);
    
    // Determine the correct environment based on the API key or env var
    // Typically, the frontend checks NEXT_PUBLIC_SAFEPAY_API_KEY
    const isProd = process.env.NEXT_PUBLIC_SAFEPAY_API_KEY?.startsWith('sec_live_');
    
    const baseUrl = isProd 
      ? 'https://api.getsafepay.com/checkout/pay'
      : 'https://sandbox.api.getsafepay.com/checkout/pay';
      
    const envString = isProd ? 'production' : 'sandbox';

    const checkoutUrl = `${baseUrl}?env=${envString}&tracker=${trackerId}`;
    
    window.location.href = checkoutUrl;
  };

  return (
    <div className="flex flex-col items-center justify-center p-4">
      <p className="text-sm text-neutral-600 mb-4 text-center">
        Your order is placed securely. Please complete the payment to confirm it.
      </p>
      
      <Button 
        onClick={handlePayment} 
        isLoading={isRedirecting}
        size="lg"
        icon={<CreditCard size={18} />}
        className="w-full sm:w-auto px-8"
      >
        {isRedirecting ? 'Redirecting to Safepay...' : 'Pay securely with Safepay'}
      </Button>
    </div>
  );
}
