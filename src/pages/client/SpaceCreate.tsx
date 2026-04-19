import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import IdentityCreateModal from '@/components/IdentityCreateModal';
import ImageUploadField from '@/components/ImageUploadField';
import { useCreateQuestFireSpace, useFundQuestFireSpacePlan, useQuestFireIdentity } from '@/hooks/use-questfire-registry';
import { QUEST_TRACKS, type QuestTrack, type SpacePlan } from '@/lib/types/platform';
import { toast } from '@/components/ui/sonner';
import { ArrowRight, Crown, Info, Loader2, Shield, Wallet } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const steps = ['info', 'plan', 'payment'] as const;
type Step = typeof steps[number];

export default function SpaceCreate() {
  const navigate = useNavigate();
  const { identity, createIdentity, isLoading: isIdentityLoading } = useQuestFireIdentity();
  const createSpaceMutation = useCreateQuestFireSpace();
  const fundSpacePlanMutation = useFundQuestFireSpacePlan();
  const [step, setStep] = useState<Step>('info');
  const [name, setName] = useState('');
  const [introduction, setIntroduction] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [xAccountUrl, setXAccountUrl] = useState('');
  const [categories, setCategories] = useState<QuestTrack[]>([]);
  const [tokenInfo, setTokenInfo] = useState('');
  const [plan, setPlan] = useState<SpacePlan>('free');
  const [showPlanInfo, setShowPlanInfo] = useState<SpacePlan | null>(null);
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);

  const inputClass = 'w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm';

  const toggleCategory = (category: QuestTrack) => {
    setCategories((current) => (
      current.includes(category) ? current.filter((entry) => entry !== category) : [...current, category]
    ));
  };

  const handleCreateSpace = async () => {
    if (!identity) {
      setIdentityModalOpen(true);
      return;
    }

    const result = await createSpaceMutation.mutateAsync({
      creatorIdentityId: identity.id,
      name: name.trim(),
      introduction: introduction.trim(),
      logoUrl: logoUrl.trim(),
      xAccountUrl: xAccountUrl.trim(),
      categories,
      tokenInfo: tokenInfo.trim(),
      plan: plan === 'pro' ? 'free' : plan,
    });

    if (plan === 'pro' && result.spaceId) {
      try {
        await fundSpacePlanMutation.mutateAsync({
          spaceId: result.spaceId,
          plan: 'pro',
        });
      } catch {
        toast.error('The space was created, but the 100 USDC Pro plan funding did not complete. It remains on the Free plan until the upgrade succeeds.');
        navigate(`/client/space/${result.spaceId}`);
        return;
      }
    }

    navigate(result.spaceId ? `/client/space/${result.spaceId}` : '/client');
  };

  if (isIdentityLoading) {
    return (
      <CampLayout title="Create Space">
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <Loader2 className="w-12 h-12 text-sage mx-auto animate-spin" />
          <p className="text-sm text-muted-foreground font-body">Loading your Arc identity...</p>
        </div>
      </CampLayout>
    );
  }

  if (!identity) {
    return (
      <CampLayout title="Create Space">
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <Wallet className="w-12 h-12 text-sage mx-auto" />
          <h2 className="font-heading text-xl font-bold text-foreground">Create Your Arc Identity First</h2>
          <p className="text-sm text-muted-foreground font-body">Spaces are created directly from your registry identity on Arc.</p>
          <button onClick={() => setIdentityModalOpen(true)} className="btn-camp">
            Create Identity
          </button>
          <button onClick={() => navigate('/client')} className="btn-camp opacity-80">
            Back to Dashboard
          </button>
        </div>
        <IdentityCreateModal
          open={identityModalOpen}
          onClose={() => setIdentityModalOpen(false)}
          onSubmit={async (data) => {
            await createIdentity(data);
            setIdentityModalOpen(false);
          }}
          requireIdentity
        />
      </CampLayout>
    );
  }

  return (
    <CampLayout title="Create Space">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-2 mb-6">
          {steps.map((currentStep, index) => (
            <div key={currentStep} className="flex items-center gap-2 flex-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-heading font-bold ${
                step === currentStep ? 'bg-sage text-primary-foreground' : steps.indexOf(step) > index ? 'bg-sage-light text-sage' : 'bg-muted text-muted-foreground'
              }`}>
                {index + 1}
              </div>
              <span className="text-xs font-body text-muted-foreground capitalize hidden sm:inline">
                {currentStep === 'info' ? 'Space Info' : currentStep === 'plan' ? 'Choose Plan' : 'Payment'}
              </span>
              {index < steps.length - 1 && <div className="flex-1 h-px bg-border" />}
            </div>
          ))}
        </div>

        <div className="wood-card p-4 sm:p-6 md:p-8">
          {step === 'info' && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1">Space Name</label>
                <input type="text" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Your space name" className={inputClass} />
                <p className="text-xs text-muted-foreground font-body mt-1">{name.length}/80</p>
              </div>

              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1">Introduction</label>
                <textarea rows={4} maxLength={500} value={introduction} onChange={(event) => setIntroduction(event.target.value)} placeholder="Describe your space..." className={`${inputClass} resize-none`} />
                <p className="text-xs text-muted-foreground font-body mt-1">{introduction.length}/500</p>
              </div>

              <ImageUploadField
                label="Space Logo"
                value={logoUrl}
                onChange={setLogoUrl}
                placeholder="https://... (optional)"
                previewAlt={name}
                helperText="Square image recommended. Max 5MB."
              />

              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1">Official X Account</label>
                <input type="url" value={xAccountUrl} onChange={(event) => setXAccountUrl(event.target.value)} placeholder="https://x.com/yourspace" className={inputClass} />
              </div>

              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1">Categories</label>
                <button type="button" onClick={() => setCategoryPickerOpen(true)} className={`${inputClass} text-left`}>
                  {categories.length > 0 ? `${categories.length} selected` : 'Select categories...'}
                </button>
                {categories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {categories.map((category) => (
                      <span key={category} className="px-2 py-1 rounded-md bg-sage-light text-sage text-xs font-body">{category}</span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-heading font-semibold text-foreground mb-1">Token Info <span className="text-xs text-muted-foreground font-normal">(optional)</span></label>
                <textarea rows={2} value={tokenInfo} onChange={(event) => setTokenInfo(event.target.value)} placeholder="Provide accurate token information..." className={`${inputClass} resize-none`} />
                <p className="text-xs text-muted-foreground font-body mt-1">Inaccurate information may affect the space.</p>
              </div>

              <button onClick={() => setStep('plan')} disabled={!name.trim() || !introduction.trim() || categories.length === 0} className="btn-camp w-full">
                Next <ArrowRight className="w-4 h-4 ml-2" />
              </button>
            </div>
          )}

          {step === 'plan' && (
            <div className="space-y-5">
              <h2 className="text-lg font-heading font-bold text-foreground">Choose a Plan</h2>

              <div className="grid sm:grid-cols-2 gap-4">
                <button
                  onClick={() => setPlan('free')}
                  className={`paper-card p-5 text-left border-2 transition-all ${plan === 'free' ? 'border-sage bg-sage-light/30' : 'border-border hover:border-sage/50'}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Shield className="w-5 h-5 text-sage" />
                      <span className="font-heading font-bold text-foreground">Free</span>
                    </div>
                    <button type="button" onClick={(event) => { event.stopPropagation(); setShowPlanInfo('free'); }} className="p-1 rounded-full hover:bg-muted transition-colors">
                      <Info className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </div>
                  <p className="text-2xl font-heading font-bold text-foreground mb-2">$0</p>
                  <ul className="space-y-1.5 text-xs font-body text-muted-foreground">
                    <li>- Host quests on QuestFire</li>
                    <li>- Invite collaborators</li>
                    <li>- Manual review only</li>
                  </ul>
                </button>

                <button
                  onClick={() => setPlan('pro')}
                  className={`paper-card p-5 text-left border-2 transition-all ${plan === 'pro' ? 'border-terracotta bg-terracotta-light/30' : 'border-border hover:border-terracotta/50'}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Crown className="w-5 h-5 text-terracotta" />
                      <span className="font-heading font-bold text-foreground">Pro</span>
                    </div>
                    <button type="button" onClick={(event) => { event.stopPropagation(); setShowPlanInfo('pro'); }} className="p-1 rounded-full hover:bg-muted transition-colors">
                      <Info className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </div>
                  <p className="text-2xl font-heading font-bold text-foreground mb-2">100 USDC</p>
                  <ul className="space-y-1.5 text-xs font-body text-muted-foreground">
                    <li>- Everything in Free</li>
                    <li>- Automated or manual review</li>
                    <li>- Featured quest placement</li>
                    <li>- Campaign mode</li>
                  </ul>
                </button>
              </div>

              <div className="flex gap-3">
                <button onClick={() => setStep('info')} className="btn-camp flex-1 opacity-80">Back</button>
                <button onClick={() => setStep('payment')} className="btn-camp flex-1">
                  {plan === 'free' ? 'Create Space' : 'Continue to Payment'}
                </button>
              </div>
            </div>
          )}

          {step === 'payment' && (
            <div className="space-y-5">
              <h2 className="text-lg font-heading font-bold text-foreground">
                {plan === 'free' ? 'Confirm Space Creation' : 'Payment'}
              </h2>

              <div className="paper-card p-4 space-y-3">
                <div className="flex items-center gap-3">
                  {logoUrl && <img src={logoUrl} alt={name} className="w-12 h-12 rounded-xl object-cover border border-border" />}
                  <div>
                    <p className="font-heading font-bold text-foreground">{name}</p>
                    <p className="text-xs text-muted-foreground font-body capitalize">{plan} Plan</p>
                  </div>
                </div>

                {plan === 'pro' && (
                  <div className="border-t border-border pt-3">
                    <div className="flex justify-between text-sm font-body">
                      <span className="text-muted-foreground">Pro Plan Fee</span>
                      <span className="font-heading font-bold text-foreground">100 USDC</span>
                    </div>
                    <p className="text-xs text-muted-foreground font-body mt-1">
                      This uses two Arc transactions: create the space first, then approve and fund 100 USDC into escrow so the registry can activate Pro permanently.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <button onClick={() => setStep('plan')} className="btn-camp flex-1 opacity-80">Back</button>
                <button onClick={handleCreateSpace} disabled={createSpaceMutation.isPending || fundSpacePlanMutation.isPending} className="btn-terracotta flex-1">
                  {createSpaceMutation.isPending || fundSpacePlanMutation.isPending
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Processing...</>
                    : plan === 'pro' ? 'Create Space & Fund 100 USDC' : 'Create Space'}
                </button>
              </div>
            </div>
          )}
        </div>

        <Dialog open={categoryPickerOpen} onOpenChange={setCategoryPickerOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="font-heading">Select Categories</DialogTitle>
            </DialogHeader>
            <div className="flex flex-wrap gap-2 max-h-80 overflow-y-auto">
              {QUEST_TRACKS.map((category) => (
                <button
                  key={category}
                  onClick={() => toggleCategory(category)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-body transition-colors ${
                    categories.includes(category) ? 'bg-sage text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  {category}
                </button>
              ))}
            </div>
            <button onClick={() => setCategoryPickerOpen(false)} className="btn-camp w-full text-sm mt-2">
              Done ({categories.length} selected)
            </button>
          </DialogContent>
        </Dialog>

        <Dialog open={!!showPlanInfo} onOpenChange={(open) => { if (!open) setShowPlanInfo(null); }}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-heading capitalize">{showPlanInfo} Plan Details</DialogTitle>
            </DialogHeader>
            {showPlanInfo === 'free' ? (
              <div className="space-y-2 text-sm font-body text-muted-foreground">
                <p>The Free plan lets you get started with QuestFire spaces at no cost.</p>
                <ul className="space-y-1.5">
                  <li>[x] Host unlimited quests</li>
                  <li>[x] Invite collaborators to manage quests</li>
                  <li>[x] Manual submission review</li>
                  <li>[ ] No automated verification</li>
                  <li>[ ] Quests are not featured</li>
                </ul>
              </div>
            ) : (
              <div className="space-y-2 text-sm font-body text-muted-foreground">
                <p>The Pro plan unlocks the full QuestFire infrastructure for your organization.</p>
                <ul className="space-y-1.5">
                  <li>[x] Everything in Free</li>
                  <li>[x] Choose automated, manual, or hybrid review</li>
                  <li>[x] Campaign mode for multi-quest programs</li>
                  <li>[x] Featured quest placement on the discover page</li>
                  <li>[x] Priority support</li>
                </ul>
                <p className="font-heading font-semibold text-foreground">Cost: 100 USDC (one-time)</p>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
      <IdentityCreateModal
        open={identityModalOpen}
        onClose={() => setIdentityModalOpen(false)}
        onSubmit={async (data) => {
          await createIdentity(data);
          setIdentityModalOpen(false);
        }}
        requireIdentity
      />
    </CampLayout>
  );
}
