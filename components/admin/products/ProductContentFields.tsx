'use client';

import type { ProductContentFormData } from '@/lib/product-content';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';

interface ProductContentFieldsProps {
  value: ProductContentFormData;
  onChange: (field: keyof ProductContentFormData, value: string) => void;
}

const textFields: Array<{
  key: keyof ProductContentFormData;
  label: string;
  rows: number;
  helperText?: string;
}> = [
  { key: 'shortDesc', label: 'Short Description', rows: 2 },
  { key: 'benefitsText', label: 'Benefits (one per line)', rows: 3 },
  { key: 'ingredients', label: 'Full Ingredient List', rows: 4 },
  { key: 'howToUse', label: 'How to Use', rows: 3 },
  { key: 'skinTypesText', label: 'Skin Types (one per line)', rows: 2 },
  { key: 'volume', label: 'Volume / Net Contents', rows: 1 },
  { key: 'ph', label: 'pH', rows: 1 },
  { key: 'shelfLife', label: 'Shelf Life / Period After Opening', rows: 1 },
  {
    key: 'certificationsText',
    label: 'Certifications (one per line)',
    rows: 2,
    helperText: 'List only certifications that the owner can substantiate.',
  },
  { key: 'warnings', label: 'Warnings and Precautions', rows: 3 },
];

export default function ProductContentFields({ value, onChange }: ProductContentFieldsProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Product Information — Verify Before Publishing</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-neutral-600">
          Enter only owner-confirmed product facts. Leave unknown facts marked for verification; do not add unverified claims.
        </p>
        {textFields.map((field) => (
          <div key={field.key}>
            <label
              htmlFor={`product-content-${field.key}`}
              className="mb-1 block text-sm font-medium text-neutral-700"
            >
              {field.label}
            </label>
            <textarea
              id={`product-content-${field.key}`}
              rows={field.rows}
              value={value[field.key]}
              onChange={(event) => onChange(field.key, event.target.value)}
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900"
            />
            {field.helperText ? (
              <p className="mt-1 text-xs text-neutral-500">{field.helperText}</p>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
