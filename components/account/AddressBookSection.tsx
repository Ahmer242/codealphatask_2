'use client';

import { useEffect, useState } from 'react';
import { Check, MapPin, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { addressInputSchema } from '@/lib/auth-validation';

export interface SavedAddress {
  id: string;
  label?: string | null;
  first_name: string;
  last_name: string;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  phone: string;
  is_default: boolean;
  created_at?: string;
}

interface AddressBookSectionProps {
  onAddressesUpdated?: (addresses: SavedAddress[]) => void;
}

const INITIAL_FORM = {
  label: 'Home',
  first_name: '',
  last_name: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'PK',
  phone: '',
  is_default: false,
};

export default function AddressBookSection({ onAddressesUpdated }: AddressBookSectionProps) {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const syncAddresses = (next: SavedAddress[]) => {
    setAddresses(next);
    onAddressesUpdated?.(next);
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await fetch('/api/account/addresses');
        const json = (await res.json()) as {
          success?: boolean;
          data?: SavedAddress[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !json.success) {
          setLoadError(json.error || 'Failed to load addresses.');
          return;
        }
        syncAddresses(json.data ?? []);
      } catch {
        if (!cancelled) setLoadError('Unable to load addresses right now.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const parsed = addressInputSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'general');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFormErrors(nextErrors);
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/account/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: SavedAddress;
        error?: string;
      };

      if (!res.ok || !json.success || !json.data) {
        setFormErrors({ general: json.error || 'Could not save address.' });
        return;
      }

      const created = json.data;
      const updatedList = created.is_default
        ? [created, ...addresses.map((a) => ({ ...a, is_default: false }))]
        : [...addresses, created];

      syncAddresses(updatedList);
      setForm(INITIAL_FORM);
      setIsFormOpen(false);
      toast.success('Shipping address saved');
    } catch {
      setFormErrors({ general: 'Could not save address. Please try again.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch('/api/account/addresses', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, is_default: true }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || 'Could not update default address');
        return;
      }
      syncAddresses(
        addresses.map((a) => ({
          ...a,
          is_default: a.id === id,
        })),
      );
      toast.success('Default address updated');
    } catch {
      toast.error('Unable to update default address');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/account/addresses?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || 'Could not delete address');
        return;
      }
      syncAddresses(addresses.filter((a) => a.id !== id));
      toast.success('Address removed');
    } catch {
      toast.error('Unable to delete address');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">Saved Shipping Addresses</h2>
          <p className="text-sm text-neutral-600">
            Manage delivery addresses across Pakistan for faster checkout.
          </p>
        </div>
        <Button
          type="button"
          variant={isFormOpen ? 'outline' : 'primary'}
          size="md"
          onClick={() => {
            setFormErrors({});
            setIsFormOpen((prev) => !prev);
          }}
        >
          <Plus size={18} aria-hidden="true" />
          <span>{isFormOpen ? 'Cancel' : 'Add New Address'}</span>
        </Button>
      </div>

      {isFormOpen && (
        <Card className="border-neutral-200">
          <CardHeader className="bg-neutral-50 border-b border-neutral-200">
            <CardTitle className="text-base">New Shipping Address</CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            {formErrors.general && (
              <div role="alert" className="mb-4 p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {formErrors.general}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Label"
                  placeholder="Home or Office"
                  value={form.label}
                  onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                  error={formErrors.label}
                />
                <Input
                  label="First Name"
                  required
                  value={form.first_name}
                  onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))}
                  error={formErrors.first_name}
                />
                <Input
                  label="Last Name"
                  required
                  value={form.last_name}
                  onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))}
                  error={formErrors.last_name}
                />
              </div>

              <Input
                label="Street Address"
                required
                placeholder="House #, Street, Sector / Block"
                value={form.address_line1}
                onChange={(e) => setForm((f) => ({ ...f, address_line1: e.target.value }))}
                error={formErrors.address_line1}
              />

              <Input
                label="Apartment / Landmark (optional)"
                placeholder="Near mosque, floor, or suite"
                value={form.address_line2}
                onChange={(e) => setForm((f) => ({ ...f, address_line2: e.target.value }))}
                error={formErrors.address_line2}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="City"
                  required
                  placeholder="Lahore, Karachi, Islamabad..."
                  value={form.city}
                  onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                  error={formErrors.city}
                />
                <Input
                  label="Province / State"
                  required
                  placeholder="Punjab, Sindh, KPK..."
                  value={form.state}
                  onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                  error={formErrors.state}
                />
                <Input
                  label="Postal Code"
                  required
                  placeholder="54000"
                  value={form.postal_code}
                  onChange={(e) => setForm((f) => ({ ...f, postal_code: e.target.value }))}
                  error={formErrors.postal_code}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Phone Number"
                  type="tel"
                  required
                  placeholder="03001234567"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  error={formErrors.phone}
                />
                <Input
                  label="Country"
                  value={form.country}
                  onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                  error={formErrors.country}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
                  className="w-4 h-4 rounded border-neutral-300"
                />
                <span>Set as my default shipping address</span>
              </label>

              <div className="pt-2">
                <Button type="submit" isLoading={isSaving} disabled={isSaving}>
                  Save Address
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <p className="text-sm text-neutral-600">Loading saved addresses...</p>
      ) : loadError ? (
        <div role="alert" className="p-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {loadError}
        </div>
      ) : addresses.length === 0 ? (
        <Card className="p-8 text-center border-neutral-200">
          <MapPin size={32} className="mx-auto mb-3 text-neutral-400" aria-hidden="true" />
          <p className="font-semibold text-neutral-900">No saved addresses yet</p>
          <p className="text-sm text-neutral-600 mt-1">
            Add your home or office delivery address to speed up future orders.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {addresses.map((addr) => (
            <Card key={addr.id} className="border-neutral-200">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-neutral-900">
                      {addr.label || 'Saved Address'}
                    </span>
                    {addr.is_default && (
                      <Badge className="bg-green-100 text-green-800">Default</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!addr.is_default && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(addr.id)}
                        disabled={busyId === addr.id}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 text-xs font-medium rounded-lg border border-neutral-300 text-neutral-700 hover:bg-neutral-100"
                      >
                        <Check size={14} aria-hidden="true" />
                        <span>Set default</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(addr.id)}
                      disabled={busyId === addr.id}
                      aria-label={`Remove address ${addr.label || addr.address_line1}`}
                      className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="text-sm text-neutral-700 space-y-0.5">
                  <p className="font-medium text-neutral-900">
                    {addr.first_name} {addr.last_name}
                  </p>
                  <p>{addr.address_line1}</p>
                  {addr.address_line2 && <p>{addr.address_line2}</p>}
                  <p>
                    {addr.city}, {addr.state} {addr.postal_code}
                  </p>
                  <p>{addr.country || 'PK'}</p>
                  <p className="text-xs text-neutral-600 pt-1">Phone: {addr.phone}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
