import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import GoogleFormPortalPage from './pages/GoogleFormPortalPage';
import RegisterPage from './pages/RegisterPage';
import VerifyPassPage from './pages/VerifyPassPage';
import LoginPage from './pages/LoginPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import ScannerPwaPage from './pages/ScannerPwaPage';

export default function App() {
  const isNativeScannerApp =
    typeof window !== 'undefined' &&
    Boolean(window.Capacitor?.isNativePlatform?.());

  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col bg-[#F4FAF7]">
        <Navbar />
        <div className="flex-1">
          <Routes>
            <Route
              path="/"
              element={
                isNativeScannerApp ? (
                  <Navigate to="/scanner" replace />
                ) : (
                  <GoogleFormPortalPage />
                )
              }
            />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify/:token" element={<VerifyPassPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/admin"
              element={
                isNativeScannerApp ? (
                  <Navigate to="/scanner" replace />
                ) : (
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                )
              }
            />
            <Route
              path="/scanner"
              element={
                <ProtectedRoute allowedRoles={['scanner']}>
                  <ScannerPwaPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </BrowserRouter>
  );
}
