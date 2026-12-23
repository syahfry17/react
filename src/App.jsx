import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Worker from './pages/Worker';
import Admin from './pages/Admin';

// Pakai HashRouter (URL jadi .../#/worker dsb) supaya deploy ke GitHub Pages
// tidak butuh konfigurasi server/redirect tambahan untuk client-side routing.
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/worker" element={<Worker />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </HashRouter>
  );
}
