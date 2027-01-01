import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { anon, rpc } = vi.hoisted(() => ({
  anon: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('next/cache', () => ({
  unstable_cache: (callback: () => Promise<unknown>) => callback,
}));

vi.mock('@/lib/supabase/server', () => ({
  getAnonSupabase: anon,
  getServiceSupabase: () => ({ rpc }),
}));

import { deleteProduct, getProductBySlug } from '@/lib/supabase/db';

describe('deleteProduct', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    rpc.mockReset();
    anon.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('uses the atomic history-preserving database function', async () => {
    rpc.mockResolvedValue({ error: null });

    await expect(deleteProduct('product-id')).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith('delete_product_preserving_order_history', {
      p_product_id: 'product-id',
    });
  });

  it('fails explicitly when the database function has not been installed', async () => {
    rpc.mockResolvedValue({
      error: { code: 'PGRST202', message: 'function not found' },
    });

    await expect(deleteProduct('product-id')).rejects.toThrow(
      'Product deletion is unavailable because the database function has not been installed.',
    );
  });

  it('does not report success when the database rejects deletion', async () => {
    rpc.mockResolvedValue({
      error: { code: '23503', message: 'foreign key constraint violation' },
    });

    await expect(deleteProduct('product-id')).rejects.toThrow(
      'Product deletion failed. Please try again or contact support.',
    );
  });

  it('uses the anon client and active-product filter for public UUID lookups', async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    const from = vi.fn().mockReturnValue(query);
    anon.mockReturnValue({ from });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await getProductBySlug('6f2d5a74-93bc-4acd-9746-61d0bff8a6ac');

    expect(anon).toHaveBeenCalledOnce();
    expect(query.eq).toHaveBeenCalledWith('is_active', true);
    expect(from).toHaveBeenCalledTimes(2);
  });
});
