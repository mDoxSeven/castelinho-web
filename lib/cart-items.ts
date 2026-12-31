import { MAX_ORDER_QUANTITY, type CartItem } from './domain';

export function groupCartProducts(items: CartItem[]): CartItem[] {
  const grouped: CartItem[] = [];
  const lastRowByProduct = new Map<string, number>();

  for (const item of items) {
    if (item.kind === 'pizza') {
      grouped.push(item);
      continue;
    }

    let remaining = item.quantity;
    const index = lastRowByProduct.get(item.productId);
    if (index !== undefined) {
      const last = grouped[index];
      const added = Math.min(remaining, MAX_ORDER_QUANTITY - last.quantity);
      grouped[index] = { ...last, quantity: last.quantity + added };
      remaining -= added;
    }

    if (remaining > 0) {
      lastRowByProduct.set(item.productId, grouped.length);
      grouped.push({ ...item, quantity: remaining });
    }
  }

  return grouped;
}
