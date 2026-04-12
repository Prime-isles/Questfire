import { type ReactNode } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useWallet } from '@/contexts/WalletContext';
import { useRole } from '@/contexts/RoleContext';
import forestBg from '@/assets/forest-bg.jpg';
import foxMascot from '@/assets/fox-mascot.png';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { Wallet, LogOut, Home, ArrowLeft, LayoutDashboard } from 'lucide-react';

export default function CampLayout({ children, title }: { children: ReactNode; title?: string }) {
  const { address, isConnected, isConnecting, connect, disconnect } = useWallet();
  const { role, setRole } = useRole();
  const navigate = useNavigate();
  const location = useLocation();

  const isHome = location.pathname === '/';
  const isParticipantFeed = location.pathname === '/participant';

  const navLabel = isHome ? 'Home' : null;

  return (
    <div className="min-h-screen forest-bg relative" style={{ backgroundImage: `url(${forestBg})` }}>
      <div className="absolute inset-0 bg-background/75" />
      <div className="relative z-10">
        {/* Nav */}
        <nav className="sticky top-0 z-50 backdrop-blur-md bg-cream/80 dark:bg-background/80 border-b-2 border-wood-light shadow-sm">
          <div className="container mx-auto px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              {!isHome && (
                <button
                  onClick={() => navigate(-1)}
                  className="p-2 rounded-lg hover:bg-muted transition-colors"
                >
                  <ArrowLeft className="w-5 h-5 text-foreground" />
                </button>
              )}
              <button onClick={() => { setRole(null); navigate('/'); }} className="flex items-center gap-2">
                <img src={foxMascot} alt="Questfire" width={36} height={36} className="rounded-full" />
                <span className="font-heading text-xl font-bold text-foreground">Questfire</span>
              </button>
              {navLabel && (
                <span className="badge-wooden text-xs ml-2">{navLabel}</span>
              )}
              {!isHome && role && (
                <span className="badge-wooden text-xs ml-2 capitalize">{role}</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {/* Dashboard button - only on participant discover page */}
              {isParticipantFeed && (
                <button
                  onClick={() => navigate('/participant/dashboard')}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted transition-colors text-sm font-heading font-semibold text-foreground"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  Dashboard
                </button>
              )}
              {role && (
                <button
                  onClick={() => navigate('/')}
                  className="p-2 rounded-lg hover:bg-muted transition-colors"
                >
                  <Home className="w-5 h-5 text-foreground" />
                </button>
              )}
              <ThemeSwitcher />
              {isConnected ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-body text-muted-foreground">
                    {address?.slice(0, 6)}...{address?.slice(-4)}
                  </span>
                  <button onClick={disconnect} className="p-2 rounded-lg hover:bg-muted transition-colors">
                    <LogOut className="w-4 h-4 text-muted-foreground" />
                  </button>
                </div>
              ) : (
                <button onClick={connect} disabled={isConnecting} className="btn-camp text-sm py-2 px-4">
                  <Wallet className="w-4 h-4 mr-2" />
                  {isConnecting ? 'Connecting...' : 'Connect Wallet'}
                </button>
              )}
            </div>
          </div>
        </nav>

        {/* Content */}
        <main className="container mx-auto px-4 py-8">
          <div className="animate-page-in">
            {title && (
              <h1 className="text-3xl md:text-4xl font-heading font-bold text-foreground mb-6">
                {title}
              </h1>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
