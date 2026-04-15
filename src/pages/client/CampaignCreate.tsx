import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import { useWallet } from '@/contexts/WalletContext';
import { DEFAULT_CLIENT_ADDRESS, resolveActorAddress, type StableTokenSymbol } from '@/lib/quest-arena';
import { getSupportedStableTokens } from '@/lib/protocol/stable-tokens';
import { Loader2, ArrowRight } from 'lucide-react';

export default function CampaignCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const spaceId = searchParams.get('spaceId') ?? '';
  const { address } = useWallet();
  const supportedTokens = getSupportedStableTokens();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [rewardTokenSymbol, setRewardTokenSymbol] = useState<StableTokenSymbol>(supportedTokens[0]?.symbol ?? 'USDC');
  const [totalBudget, setTotalBudget] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const selectedToken = supportedTokens.find((t) => t.symbol === rewardTokenSymbol) ?? supportedTokens[0];
  const inputClass = "w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm";

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProcessing(true);
    await new Promise((r) => setTimeout(r, 800));
    setIsProcessing(false);
    // Navigate to fund page or space dashboard
    navigate(spaceId ? `/client/space/${spaceId}` : '/client');
  };

  return (
    <CampLayout title="Create Campaign">
      <div className="max-w-2xl mx-auto">
        <form onSubmit={handleCreate} className="wood-card p-4 sm:p-6 md:p-8 space-y-5">
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1">Campaign Name</label>
            <input type="text" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arc DeFi Summer" className={inputClass} />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1">Description</label>
            <textarea rows={4} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe this campaign..." className={`${inputClass} resize-none`} />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1">Campaign Logo URL</label>
            <input type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." className={inputClass} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Reward Token</label>
              <select value={rewardTokenSymbol} onChange={(e) => setRewardTokenSymbol(e.target.value as StableTokenSymbol)} className={inputClass}>
                {supportedTokens.map((token) => (
                  <option key={token.symbol} value={token.symbol}>{token.symbol}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Campaign Budget</label>
              <div className="relative">
                <input type="number" required min={1} step="0.01" value={totalBudget} onChange={(e) => setTotalBudget(e.target.value)} placeholder="10000" className={`${inputClass} pr-14`} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-body">{selectedToken?.symbol ?? 'USDC'}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Start Date</label>
              <input type="datetime-local" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">End Date</label>
              <input type="datetime-local" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
            </div>
          </div>

          <button type="submit" disabled={isProcessing} className="btn-terracotta w-full">
            {isProcessing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Creating...</> : <>Fund Campaign Budget <ArrowRight className="w-4 h-4 ml-2" /></>}
          </button>
        </form>
      </div>
    </CampLayout>
  );
}
