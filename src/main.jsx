import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { markPressed } from './api.js';
import './styles.css';

/**
 * Buttons never lock the whole screen. A button that is still waiting for its own answer ignores a second press
 * (no double submit); every other button keeps working. Buttons marked data-allow (Close, Cancel) always work.
 * markPressed tells the api which button started the request, so only that button shows the spinner.
 */
document.addEventListener('click', (e) => {
  const btn = e.target instanceof Element ? e.target.closest('button') : null;
  if (!btn || btn.hasAttribute('data-allow')) return;
  if (btn.hasAttribute('data-loading')) { e.preventDefault(); e.stopPropagation(); return; }
  markPressed(btn);
  setTimeout(() => markPressed(null), 0);   // the click handler (and the form submit it triggers) has run by then
}, true);

// number boxes: scrolling the mouse wheel over a focused number box must never change the amount by accident
document.addEventListener('wheel', () => {
  const a = document.activeElement;
  if (a instanceof HTMLInputElement && a.type === 'number') a.blur();
}, { passive: true });

// thin progress bar at the top: visible while any request is running (CSS shows it when <body class="busy">)
const bar = document.createElement('div');
bar.className = 'topbar';
bar.setAttribute('aria-hidden', 'true');
document.body.appendChild(bar);

createRoot(document.getElementById('root')).render(<App />);
