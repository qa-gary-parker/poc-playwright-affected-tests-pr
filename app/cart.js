import { updateTotal } from './checkout.js';

export const cart = [];

export function addToCart(product) {
  cart.push(product);
  const li = document.createElement('li');
  li.textContent = product.name;
  document.getElementById('cart-items').append(li);
  document.getElementById('cart-count').textContent = String(cart.length);
  updateTotal(cart);
}
