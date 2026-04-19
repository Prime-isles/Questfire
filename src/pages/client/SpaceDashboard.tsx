import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import CampLayout from '@/components/CampLayout';
import ImageUploadField from '@/components/ImageUploadField';
import QuestCard from '@/components/QuestCard';
import { toast } from '@/components/ui/sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useQuestArena } from '@/contexts/QuestArenaContext';
import {
  useFundQuestFireSpacePlan,
  useInviteQuestFireSpaceMember,
  useQuestFireRefundAppeals,
  useUpdateQuestFireSpace,
  useQuestFireSpace,
  useQuestFireSpacePlanPayment,
  useSubmitQuestFireSpacePlanRefundAppeal,
} from '@/hooks/use-questfire-registry';
import { QUEST_TRACKS, type QuestTrack } from '@/lib/types/platform';
import { Crown, Loader2, PlusCircle, Receipt, Settings, UserPlus, Users } from 'lucide-react';

export default function SpaceDashboard() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { quests, campaigns } = useQuestArena();
  const { space, creatorIdentity, memberIdentities, isLoading } = useQuestFireSpace(id);
  const { payment } = useQuestFireSpacePlanPayment(id);
  const { appeals } = useQuestFireRefundAppeals();
  const fundSpacePlanMutation = useFundQuestFireSpacePlan();
  const inviteMemberMutation = useInviteQuestFireSpaceMember();
  const submitRefundAppealMutation = useSubmitQuestFireSpacePlanRefundAppeal();
  const updateSpaceMutation = useUpdateQuestFireSpace();
  const [refundReason, setRefundReason] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteWallet, setInviteWallet] = useState('');
  const [name, setName] = useState('');
  const [introduction, setIntroduction] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [xAccountUrl, setXAccountUrl] = useState('');
  const [categories, setCategories] = useState<QuestTrack[]>([]);
  const [tokenInfo, setTokenInfo] = useState('');
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [proPlanDialogOpen, setProPlanDialogOpen] = useState(false);

  const inputClass = 'w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm';

  const activeRefundAppeal = useMemo(
    () => appeals.find((appeal) => appeal.spaceId === id && appeal.status === 'pending') ?? null,
    [appeals, id],
  );
  const spaceQuests = useMemo(
    () => quests.filter((quest) => quest.spaceId === id),
    [id, quests],
  );
  const spaceCampaigns = useMemo(
    () => campaigns.filter((campaign) => campaign.spaceId === id),
    [campaigns, id],
  );

  useEffect(() => {
    if (!space) {
      return;
    }

    setName(space.name);
    setIntroduction(space.introduction);
    setLogoUrl(space.logoUrl);
    setXAccountUrl(space.xAccountUrl);
    setCategories(space.categories);
    setTokenInfo(space.tokenInfo ?? '');
  }, [space]);

  const toggleCategory = (category: QuestTrack) => {
    setCategories((current) => (
      current.includes(category) ? current.filter((entry) => entry !== category) : [...current, category]
    ));
  };

  if (isLoading) {
    return (
      <CampLayout>
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <Loader2 className="w-12 h-12 text-sage mx-auto animate-spin" />
          <p className="text-sm text-muted-foreground font-body">Loading space…</p>
        </div>
      </CampLayout>
    );
  }

  if (!space) {
    return (
      <CampLayout>
        <div className="max-w-md mx-auto paper-card p-8 text-center space-y-4">
          <h2 className="font-heading text-xl font-bold text-foreground">Space Not Found</h2>
          <p className="text-sm text-muted-foreground font-body">No registry space was found for ID {id}.</p>
          <button onClick={() => navigate('/client')} className="btn-camp">Back to Dashboard</button>
        </div>
      </CampLayout>
    );
  }

  const handleUpgradeToPro = async () => {
    await fundSpacePlanMutation.mutateAsync({ spaceId: space.id, plan: 'pro' });
  };

  const handleSubmitRefundAppeal = async () => {
    await submitRefundAppealMutation.mutateAsync({
      spaceId: space.id,
      reason: refundReason,
    });
    setRefundReason('');
    setProPlanDialogOpen(false);
  };

  const handleEditSpace = async () => {
    if (categories.length === 0) {
      toast.error('Select at least one category before saving the space.');
      return;
    }

    await updateSpaceMutation.mutateAsync({
      spaceId: space.id,
      creatorIdentityId: space.creatorIdentityId,
      name: name.trim(),
      introduction: introduction.trim(),
      logoUrl: logoUrl.trim(),
      xAccountUrl: xAccountUrl.trim(),
      categories,
      tokenInfo: tokenInfo.trim(),
    });

    setEditOpen(false);
  };

  const handleInviteMember = async () => {
    await inviteMemberMutation.mutateAsync({
      spaceId: space.id,
      creatorIdentityId: space.creatorIdentityId,
      walletAddress: inviteWallet,
    });

    setInviteWallet('');
    setInviteOpen(false);
  };

  return (
    <CampLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="wood-card p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <img
              src={space.logoUrl || `https://api.dicebear.com/7.x/shapes/svg?seed=${space.id}`}
              alt={space.name}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-border"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h1 className="text-xl sm:text-2xl font-heading font-bold text-foreground truncate">{space.name}</h1>
                <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
                  space.plan === 'pro' ? 'bg-terracotta-light text-terracotta' : 'bg-muted text-muted-foreground'
                }`}>
                  {space.plan === 'pro' ? 'Pro' : 'Free'}
                </span>
              </div>
              <p className="text-sm text-muted-foreground font-body mb-3">{space.introduction}</p>
              <div className="flex flex-wrap gap-1.5">
                {space.categories.length > 0 ? (
                  space.categories.map((category) => (
                    <span key={category} className="px-2 py-0.5 rounded bg-sage-light text-sage text-xs font-body">{category}</span>
                  ))
                ) : (
                  <span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs font-body">
                    No categories selected
                  </span>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-border/60 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-body text-muted-foreground">
                <span>
                  Plan:{' '}
                  <span className="font-heading font-semibold text-foreground capitalize">{space.plan}</span>
                </span>
                {space.plan === 'pro' && payment && (
                  <>
                    <span className="hidden sm:inline text-border">|</span>
                    <span>Paid {new Date(payment.paidAt).toLocaleDateString()}</span>
                    {payment.refundedAt && (
                      <>
                        <span className="hidden sm:inline text-border">|</span>
                        <span>Refunded {new Date(payment.refundedAt).toLocaleDateString()}</span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="p-2 rounded-lg hover:bg-muted transition-colors flex-shrink-0"
            >
              <Settings className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button onClick={() => navigate(`/client/create?spaceId=${space.id}`)} className="btn-camp text-sm py-2 px-4">
            <PlusCircle className="w-4 h-4 mr-2" /> New Quest
          </button>
          {space.plan === 'pro' ? (
            <button onClick={() => navigate(`/client/campaign/create?spaceId=${space.id}`)} className="btn-terracotta text-sm py-2 px-4">
              <Crown className="w-4 h-4 mr-2" /> New Campaign
            </button>
          ) : (
            <button
              onClick={handleUpgradeToPro}
              disabled={fundSpacePlanMutation.isPending}
              className="btn-terracotta text-sm py-2 px-4"
            >
              {fundSpacePlanMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Crown className="w-4 h-4 mr-2" />}
              Upgrade to Pro
            </button>
          )}
          <button type="button" onClick={() => setInviteOpen(true)} className="btn-camp text-sm py-2 px-4">
            <UserPlus className="w-4 h-4 mr-2" /> Invite Member
          </button>
          {space.plan === 'pro' && (
            <button
              type="button"
              onClick={() => setProPlanDialogOpen(true)}
              className="btn-camp text-sm py-2 px-4 border-2 border-border bg-cream/80"
            >
              <Receipt className="w-4 h-4 mr-2" />
              Plan & billing
              {activeRefundAppeal && (
                <span className="ml-2 text-[10px] font-heading uppercase tracking-wide rounded bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200 px-1.5 py-0.5">
                  Appeal pending
                </span>
              )}
            </button>
          )}
        </div>

        <div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-4">Active Quests</h2>
          {spaceQuests.length === 0 ? (
            <div className="paper-card p-8 text-center">
              <p className="text-muted-foreground font-body">No quests in this space yet. Create one to get started.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {spaceQuests.map((quest) => (
                <QuestCard
                  key={quest.id}
                  quest={quest}
                  linkBase="/client/quest"
                  linkTo={quest.status === 'draft' ? `/client/fund?questId=${quest.id}` : undefined}
                />
              ))}
            </div>
          )}
        </div>

        {space.plan === 'pro' && (
          <div>
            <h2 className="text-lg font-heading font-bold text-foreground mb-4">Campaigns</h2>
            {spaceCampaigns.length === 0 ? (
              <div className="paper-card p-8 text-center">
                <p className="text-muted-foreground font-body">No campaigns yet. Create a campaign to run long-term quest programs.</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {spaceCampaigns.map((campaign) => (
                  <button
                    key={campaign.id}
                    type="button"
                    onClick={() => navigate(`/client/campaign/${campaign.id}`)}
                    className="wood-card p-4 sm:p-5 text-left w-full hover:shadow-xl hover:-translate-y-1 active:translate-y-0 active:scale-[0.99]"
                  >
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div>
                        <p className="text-xs font-body font-medium text-muted-foreground uppercase tracking-wide">Campaign</p>
                        <h3 className="font-heading text-base sm:text-lg font-bold text-foreground">{campaign.name}</h3>
                      </div>
                      <span className={`text-xs font-heading font-semibold px-2 py-0.5 rounded-md ${
                        campaign.status === 'active' ? 'bg-sage-light text-sage' : 'bg-muted text-muted-foreground'
                      }`}>
                        {campaign.status}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground font-body line-clamp-2 mb-4">
                      {campaign.description}
                    </p>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground font-body flex-wrap">
                      <span>{campaign.totalBudget} {campaign.rewardTokenSymbol}</span>
                      <span>{new Date(campaign.endDate).toLocaleDateString()}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-4">
            <Users className="w-5 h-5 inline mr-2" />
            Members
          </h2>
          <div className="space-y-2">
            {space.members.map((member) => {
              const memberIdentity = memberIdentities[member.identityId];
              return (
                <div key={member.identityId} className="paper-card p-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-sage-light flex items-center justify-center">
                      <span className="text-xs font-heading font-bold text-sage">
                        {(memberIdentity?.name ?? member.identityId).slice(0, 1)}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-heading font-semibold text-foreground">{memberIdentity?.name ?? `Identity ${member.identityId}`}</p>
                      <p className="text-xs text-muted-foreground font-body capitalize">{member.role}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground font-body truncate max-w-[220px]">
                    {memberIdentity?.walletAddress ?? creatorIdentity?.walletAddress ?? 'Registry wallet unavailable'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading">Edit Space</DialogTitle>
          </DialogHeader>
          <div className="space-y-5 max-h-[80vh] overflow-y-auto pr-1">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Space Name</label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your space name"
                className={inputClass}
              />
              <p className="text-xs text-muted-foreground font-body mt-1">{name.length}/80</p>
            </div>

            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Introduction</label>
              <textarea
                rows={4}
                maxLength={500}
                value={introduction}
                onChange={(event) => setIntroduction(event.target.value)}
                placeholder="Describe your space..."
                className={`${inputClass} resize-none`}
              />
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
              <input
                type="url"
                value={xAccountUrl}
                onChange={(event) => setXAccountUrl(event.target.value)}
                placeholder="https://x.com/yourspace"
                className={inputClass}
              />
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
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">
                Token Info <span className="text-xs text-muted-foreground font-normal">(optional)</span>
              </label>
              <textarea
                rows={2}
                value={tokenInfo}
                onChange={(event) => setTokenInfo(event.target.value)}
                placeholder="Provide accurate token information..."
                className={`${inputClass} resize-none`}
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="btn-camp flex-1 opacity-80"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleEditSpace}
                disabled={!name.trim() || !introduction.trim() || categories.length === 0 || updateSpaceMutation.isPending}
                className="btn-camp flex-1"
              >
                {updateSpaceMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : 'Save Changes'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={categoryPickerOpen} onOpenChange={setCategoryPickerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Select Categories</DialogTitle>
          </DialogHeader>
          <div className="flex flex-wrap gap-2 max-h-80 overflow-y-auto">
            {QUEST_TRACKS.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => toggleCategory(category)}
                className={`px-3 py-1.5 rounded-lg text-xs font-body transition-colors ${
                  categories.includes(category) ? 'bg-sage text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setCategoryPickerOpen(false)} className="btn-camp w-full text-sm mt-2">
            Done ({categories.length} selected)
          </button>
        </DialogContent>
      </Dialog>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Invite Member</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Wallet Address</label>
              <input
                type="text"
                value={inviteWallet}
                onChange={(event) => setInviteWallet(event.target.value)}
                placeholder="0x..."
                className={inputClass}
              />
              <p className="text-xs text-muted-foreground font-body mt-2">
                The invited wallet must already have an Arc identity. New members are added as moderators.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="btn-camp flex-1 opacity-80"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleInviteMember}
                disabled={!inviteWallet.trim() || inviteMemberMutation.isPending}
                className="btn-camp flex-1"
              >
                {inviteMemberMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Inviting...</> : 'Invite Member'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={proPlanDialogOpen} onOpenChange={setProPlanDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading">Pro plan & billing</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
            {payment ? (
              <div className="text-sm font-body text-muted-foreground space-y-1">
                <p>
                  Paid from{' '}
                  <span className="text-foreground font-mono text-xs break-all">{payment.payer}</span>
                </p>
                <p>Paid on {new Date(payment.paidAt).toLocaleString()}</p>
                {payment.refundedAt && (
                  <p>Refunded on {new Date(payment.refundedAt).toLocaleString()}</p>
                )}
              </div>
            ) : (
              <p className="text-sm font-body text-muted-foreground">No payment record for this space.</p>
            )}
            <div className="space-y-3 pt-2 border-t border-border">
              <p className="text-sm font-heading font-semibold text-foreground">Refund appeal</p>
              {activeRefundAppeal ? (
                <div className="rounded-lg border border-border bg-muted/50 p-3 text-sm font-body text-muted-foreground">
                  Appeal pending.
                  <div className="mt-2 text-foreground">{activeRefundAppeal.reason}</div>
                </div>
              ) : (
                <>
                  <textarea
                    rows={3}
                    value={refundReason}
                    onChange={(event) => setRefundReason(event.target.value)}
                    placeholder="Reason for refund request"
                    className="w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm resize-none"
                  />
                  <button
                    type="button"
                    onClick={handleSubmitRefundAppeal}
                    disabled={!refundReason.trim() || submitRefundAppealMutation.isPending}
                    className="btn-camp text-sm py-2 px-4 w-full"
                  >
                    {submitRefundAppealMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin inline" /> : null}
                    Submit appeal
                  </button>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </CampLayout>
  );
}
