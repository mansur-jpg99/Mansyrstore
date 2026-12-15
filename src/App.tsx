import { StoreProvider, useStore } from './context/StoreContext.tsx';
import { Navbar } from './components/Navbar.tsx';
import { HomePage } from './components/HomePage.tsx';
import { CatalogPage } from './components/CatalogPage.tsx';
import { ProductDetailPage } from './components/ProductDetailPage.tsx';
import { CheckoutPage } from './components/CheckoutPage.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { Footer } from './components/Footer.tsx';
import { LoadingScreen } from './components/LoadingScreen.tsx';
import { ProductDetailModal } from './components/ProductDetailModal.tsx';

function StoreShell() {
  const { route, authLoading, catalogLoading } = useStore();

  if (authLoading && catalogLoading) {
    return <LoadingScreen />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFFFF] text-[#111111] dark:bg-[#111111] dark:text-[#FFFFFF] transition-colors duration-200">
      <Navbar />
      <ProductDetailModal />
      <main className="flex-1">
        {route === 'home' && <HomePage />}
        {route === 'catalog' && <CatalogPage />}
        {route === 'product' && <ProductDetailPage />}
        {route === 'checkout' && <CheckoutPage />}
        {route === 'auth' && <AuthPage />}
        {route === 'dashboard' && <CustomerDashboard />}
        {route === 'admin' && <AdminDashboard />}
      </main>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <StoreShell />
    </StoreProvider>
  );
}
