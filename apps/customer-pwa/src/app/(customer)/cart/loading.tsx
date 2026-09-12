import { CartSkeleton } from '@/components/cart/cart-view';

/** Shaped like the real cart, never a spinner. */
export default function CartLoading() {
  return <CartSkeleton />;
}
