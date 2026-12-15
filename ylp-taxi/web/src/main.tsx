import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import './index.css';
import CustomerGate from './customer/CustomerGate';

const DriverApp = lazy(() => import('./driver/DriverApp'));
const AdminApp = lazy(() => import('./admin/AdminApp'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<div className="h-full grid place-items-center text-gray-500">Loading…</div>}>
        <Routes>
          <Route path="/driver/*" element={<DriverApp />} />
          <Route path="/admin/*" element={<AdminApp />} />
          <Route path="*" element={<CustomerGate />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>
);
