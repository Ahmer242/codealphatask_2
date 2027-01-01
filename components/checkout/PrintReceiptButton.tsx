'use client';

import { Printer } from 'lucide-react';
import Button from '@/components/ui/Button';

export default function PrintReceiptButton() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.print()}
      className="print:hidden"
    >
      <Printer size={16} className="mr-2" aria-hidden="true" />
      Print Receipt
    </Button>
  );
}
