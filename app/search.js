import { addToCart } from './cart.js';

const products = [
  { id: 'mug', name: 'Coffee mug', price: 8.5 },
  { id: 'tee', name: 'T-shirt', price: 15 },
  { id: 'cap', name: 'Baseball cap', price: 12 },
  { id: 'pen', name: 'Fountain pen', price: 24 },
];

export function search(query) {
  const q = query.trim().toLowerCase();
  return q ? products.filter((p) => p.name.toLowerCase().includes(q)) : products;
}

function render(list) {
  const results = document.getElementById('results');
  results.replaceChildren(...list.map((p) => {
    const li = document.createElement('li');
    const add = document.createElement('button');
    add.textContent = `Add ${p.name}`;
    add.addEventListener('click', () => addToCart(p));
    li.append(`${p.name} £${p.price.toFixed(2)} `, add);
    return li;
  }));
}

document.getElementById('search').addEventListener('click', () => render(search(document.getElementById('query').value)));
render(products);
