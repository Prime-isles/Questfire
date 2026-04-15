import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWallet } from '@/contexts/WalletContext';
import { Copy, LogOut, User, Check, ChevronDown } from 'lucide-react';

interface WalletDropdownProps {
  onProfileClick?: () => void;
}

export default function WalletDropdown({ onProfileClick }: WalletDropdownProps) {
  const { address, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const copyAddress = () => {
    if (address) {
      navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-muted hover:bg-muted/80 transition-colors text-sm font-body"
      >
        <span className="text-muted-foreground">
          {address?.slice(0, 6)}...{address?.slice(-4)}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-48 py-1 rounded-lg border border-border bg-card shadow-lg z-50 animate-page-in">
          <button
            onClick={() => { onProfileClick?.(); setOpen(false); }}
            className="flex items-center gap-2 w-full px-4 py-2.5 text-sm font-body text-foreground hover:bg-muted transition-colors"
          >
            <User className="w-4 h-4 text-muted-foreground" />
            Profile
          </button>
          <button
            onClick={() => { copyAddress(); }}
            className="flex items-center gap-2 w-full px-4 py-2.5 text-sm font-body text-foreground hover:bg-muted transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-sage" /> : <Copy className="w-4 h-4 text-muted-foreground" />}
            {copied ? 'Copied!' : 'Copy Address'}
          </button>
          <div className="border-t border-border my-1" />
          <button
            onClick={() => { disconnect(); setOpen(false); }}
            className="flex items-center gap-2 w-full px-4 py-2.5 text-sm font-body text-terracotta hover:bg-muted transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
