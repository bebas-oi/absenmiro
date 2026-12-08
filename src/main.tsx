import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const rootElement = document.getElementById('root');

function renderFatalBootFallback(message: string) {
  if (!rootElement) return;
  rootElement.innerHTML = '';
  const wrapper = document.createElement('div');
  wrapper.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;background:#f1f5f9;font-family:sans-serif;';
  const card = document.createElement('div');
  card.style.cssText =
    'max-width:420px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:20px;padding:24px;text-align:center;box-shadow:0 10px 25px rgba(15,23,42,0.08);';
  const title = document.createElement('h1');
  title.textContent = 'Gagal Memuat Aplikasi';
  title.style.cssText = 'margin:0 0 8px;font-size:18px;font-weight:800;color:#0f172a;';
  const desc = document.createElement('p');
  desc.textContent =
    message || 'Browser mengalami kendala saat memuat aplikasi. Silakan muat ulang halaman.';
  desc.style.cssText = 'margin:0 0 16px;font-size:13px;color:#475569;line-height:1.5;';
  const btn = document.createElement('button');
  btn.textContent = 'Muat Ulang Halaman';
  btn.style.cssText =
    'padding:10px 18px;border:none;border-radius:12px;background:#059669;color:#fff;font-weight:700;font-size:12px;cursor:pointer;';
  btn.onclick = () => window.location.reload();
  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(btn);
  wrapper.appendChild(card);
  rootElement.appendChild(wrapper);
}

if (rootElement) {
  try {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>
    );
  } catch (err) {
    renderFatalBootFallback(err instanceof Error ? err.message : String(err));
  }
}
