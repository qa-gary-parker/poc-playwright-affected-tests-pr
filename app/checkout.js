const coupons = { SAVE10: 0.1 };
let lines = [];

export function totalFor(items, coupon) {
  const subtotal = items.reduce((sum, p) => sum + p.price, 0);
  return subtotal * (1 - (coupons[coupon] ?? 0));
}

export function updateTotal(items) {
  lines = items;
  const coupon = document.getElementById('coupon').value.trim().toUpperCase();
  document.getElementById('total').textContent = `£${totalFor(lines, coupon).toFixed(2)}`;
}

document.getElementById('coupon').addEventListener('input', () => updateTotal(lines));
document.getElementById('place-order').addEventListener('click', () => {
  document.getElementById('confirmation').textContent = lines.length
    ? `Order placed: ${lines.length} items`
    : 'Your cart is empty';
});
