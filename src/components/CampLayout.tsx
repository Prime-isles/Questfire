import { type ReactNode, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useWallet } from '@/contexts/WalletContext';
import { useRole } from '@/contexts/RoleContext';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useQuestFireIdentity } from '@/hooks/use-questfire-registry';
import WalletDropdown from '@/components/WalletDropdown';
import ProfileModal from '@/components/ProfileModal';
import IdentityCreateModal from '@/components/IdentityCreateModal';
import forestBg from '@/assets/forest-bg.jpg';
import foxMascot from '@/assets/fox-mascot.png';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { Wallet, Home, ArrowLeft, LayoutDashboard, Menu, X, Copy, LogOut, User, Check } from 'lucide-react';

export default function CampLayout({ children, title }: { children: ReactNode; title?: string }) {
  const { address, isConnected, isConnecting, connect, disconnect } = useWallet();
  const { role, setRole } = useRole();
  const { identity, createIdentity, updateIdentity } = useQuestFireIdentity();
  const { getQuest, getCampaign } = useQuestArena();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [identityCreateOpen, setIdentityCreateOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const isHome = location.pathname === '/';
  const isParticipantFeed = location.pathname === '/participant';
  const isClientDashboard = location.pathname === '/client';
  const isParticipantDashboard = location.pathname === '/participant/dashboard';

  const navLabel = isHome ? 'Home' : null;

  const handleBack = () => {
    if (isClientDashboard || isParticipantDashboard || isParticipantFeed) {
      navigate('/');
    } else if (location.pathname === '/participant/submissions') {
      navigate('/participant/dashboard');
    } else if (location.pathname.startsWith('/participant/')) {
      navigate('/participant');
    } else if (location.pathname === '/client/create') {
      const spaceId = new URLSearchParams(location.search).get('spaceId');
      navigate(spaceId ? `/client/space/${spaceId}` : '/client');
    } else if (location.pathname === '/client/fund') {
      const questId = new URLSearchParams(location.search).get('questId');
      const campaignId = new URLSearchParams(location.search).get('campaignId');
      if (campaignId && !questId) {
        const campaign = getCampaign(campaignId);
        if (campaign?.spaceId) {
          navigate(`/client/space/${campaign.spaceId}`);
          return;
        }
      }
      if (questId) {
        const quest = getQuest(questId);
        if (quest?.spaceId) {
          navigate(`/client/space/${quest.spaceId}`);
          return;
        }
      }
      navigate('/client');
    } else if (location.pathname === '/client/campaign/create') {
      const spaceId = new URLSearchParams(location.search).get('spaceId');
      navigate(spaceId ? `/client/space/${spaceId}` : '/client');
    } else if (location.pathname.startsWith('/client/quest/')) {
      const questId = location.pathname.slice('/client/quest/'.length).split('/')[0];
      if (questId) {
        const quest = getQuest(questId);
        if (quest?.spaceId) {
          navigate(`/client/space/${quest.spaceId}`);
          return;
        }
      }
      navigate('/client');
    } else if (location.pathname.startsWith('/client/quest-preview/')) {
      const questId = location.pathname.slice('/client/quest-preview/'.length).split('/')[0];
      if (questId) {
        const quest = getQuest(questId);
        if (quest?.spaceId) {
          navigate(`/client/space/${quest.spaceId}`);
          return;
        }
      }
      navigate('/client');
    } else if (location.pathname.startsWith('/client/')) {
      navigate('/client');
    } else {
      navigate('/');
    }
  };

  const copyAddress = () => {
    if (address) {
      navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const openProfileFlow = () => {
    if (identity) {
      setProfileOpen(true);
      return;
    }

    setIdentityCreateOpen(true);
  };

  return (
    <div className="min-h-screen forest-bg relative" style={{ backgroundImage: `url(${forestBg})` }}>
      <div className="absolute inset-0 bg-background/75" />
      <div className="relative z-10">
        {/* Nav */}
        <nav className="sticky top-0 z-50 backdrop-blur-md bg-cream/80 dark:bg-background/80 border-b-2 border-wood-light shadow-sm">
          <div className="container mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {!isHome && (
                <button
                  onClick={handleBack}
                  className="p-1.5 sm:p-2 rounded-lg hover:bg-muted transition-colors flex-shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 text-foreground" />
                </button>
              )}
              <button onClick={() => { setRole(null); navigate('/'); }} className="flex items-center gap-2 min-w-0">
                <img src={foxMascot} alt="Questfire" width={32} height={32} className="rounded-full flex-shrink-0 sm:w-9 sm:h-9" />
                <span className="font-heading text-lg sm:text-xl font-bold text-foreground hidden sm:block">Questfire</span>
              </button>
              {navLabel && (
                <span className="badge-wooden text-xs ml-1 sm:ml-2 hidden sm:inline-flex">{navLabel}</span>
              )}
              {!isHome && role && (
                <span className="badge-wooden text-xs ml-1 sm:ml-2 capitalize">{role}</span>
              )}
            </div>

            {/* Desktop nav actions */}
            <div className="hidden md:flex items-center gap-3">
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
                <WalletDropdown onProfileClick={openProfileFlow} />
              ) : (
                <button onClick={connect} disabled={isConnecting} className="btn-camp text-sm py-2 px-4">
                  <Wallet className="w-4 h-4 mr-2" />
                  {isConnecting ? 'Connecting...' : 'Connect Wallet'}
                </button>
              )}
            </div>

            {/* Mobile nav actions */}
            <div className="flex md:hidden items-center gap-2">
              <ThemeSwitcher />
              {isParticipantFeed && (
                <button
                  onClick={() => navigate('/participant/dashboard')}
                  className="p-2 rounded-lg hover:bg-muted transition-colors"
                >
                  <LayoutDashboard className="w-4 h-4 text-foreground" />
                </button>
              )}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-2 rounded-lg hover:bg-muted transition-colors"
              >
                {mobileMenuOpen ? <X className="w-5 h-5 text-foreground" /> : <Menu className="w-5 h-5 text-foreground" />}
              </button>
            </div>
          </div>

          {/* Mobile menu dropdown */}
          {mobileMenuOpen && (
            <div className="md:hidden border-t border-border bg-cream/95 dark:bg-background/95 backdrop-blur-md px-4 py-3 space-y-2 animate-page-in">
              {isConnected ? (
                <>
                  <div className="flex items-center justify-between px-1 py-1">
                    <span className="text-sm font-body text-muted-foreground">
                      {address?.slice(0, 6)}...{address?.slice(-4)}
                    </span>
                  </div>
                  <button
                    onClick={() => { openProfileFlow(); setMobileMenuOpen(false); }}
                    className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg hover:bg-muted transition-colors text-sm font-body text-foreground"
                  >
                    <User className="w-4 h-4 text-muted-foreground" />
                    Profile
                  </button>
                  <button
                    onClick={() => { copyAddress(); }}
                    className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg hover:bg-muted transition-colors text-sm font-body text-foreground"
                  >
                    {copied ? <Check className="w-4 h-4 text-sage" /> : <Copy className="w-4 h-4 text-muted-foreground" />}
                    {copied ? 'Copied!' : 'Copy Address'}
                  </button>
                  <div className="border-t border-border my-1" />
                  <button
                    onClick={() => { disconnect(); setMobileMenuOpen(false); }}
                    className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg hover:bg-muted transition-colors text-sm font-body text-terracotta"
                  >
                    <LogOut className="w-4 h-4" />
                    Disconnect
                  </button>
                </>
              ) : (
                <button
                  onClick={() => { connect(); setMobileMenuOpen(false); }}
                  disabled={isConnecting}
                  className="btn-camp text-sm py-2 px-4 w-full"
                >
                  <Wallet className="w-4 h-4 mr-2" />
                  {isConnecting ? 'Connecting...' : 'Connect Wallet'}
                </button>
              )}
              {role && (
                <button
                  onClick={() => { navigate('/'); setMobileMenuOpen(false); }}
                  className="flex items-center gap-2 w-full px-3 py-2 rounded-lg hover:bg-muted transition-colors text-sm font-heading font-semibold text-foreground"
                >
                  <Home className="w-4 h-4" />
                  Home
                </button>
              )}
            </div>
          )}
        </nav>

        {/* Content */}
        <main className="container mx-auto px-3 sm:px-4 py-4 sm:py-8">
          <div className="animate-page-in">
            {title && (
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-heading font-bold text-foreground mb-4 sm:mb-6">
                {title}
              </h1>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* Profile Modal */}
      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        identity={identity}
        onSave={updateIdentity}
      />
      <IdentityCreateModal
        open={identityCreateOpen}
        onClose={() => setIdentityCreateOpen(false)}
        onSubmit={async (data) => {
          await createIdentity(data);
          setIdentityCreateOpen(false);
        }}
        requireIdentity
      />
    </div>
  );
}
