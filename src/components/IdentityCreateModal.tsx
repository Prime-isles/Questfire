import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { User, Upload, Loader2 } from 'lucide-react';

interface IdentityCreateModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: { name: string; bio: string; imageUrl: string }) => void;
  onSkip?: () => void;
  requireIdentity?: boolean;
}

export default function IdentityCreateModal({ open, onClose, onSubmit, onSkip, requireIdentity }: IdentityCreateModalProps) {
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const inputClass = "w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    await new Promise((r) => setTimeout(r, 600));
    onSubmit({ name, bio, imageUrl: imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${name}` });
    setIsSubmitting(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <User className="w-5 h-5 text-sage" />
            Create Identity
          </DialogTitle>
          <DialogDescription className="font-body">
            {requireIdentity
              ? 'An identity is required to create quests on QuestFire.'
              : 'Set up your on-chain identity. This will be stored on the registry contract.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1">Display Name</label>
            <input
              type="text"
              required
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your display name"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1">Bio</label>
            <textarea
              rows={3}
              maxLength={200}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A short bio about yourself..."
              className={`${inputClass} resize-none`}
            />
            <p className="text-xs text-muted-foreground font-body mt-1">{bio.length}/200</p>
          </div>

          <div>
            <label className="block text-sm font-heading font-semibold text-foreground mb-1">Profile Image URL</label>
            <div className="flex gap-2">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... (optional)"
                className={inputClass}
              />
              <div className="w-10 h-10 rounded-lg bg-sage-light flex items-center justify-center flex-shrink-0">
                {imageUrl ? (
                  <img src={imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover" />
                ) : (
                  <Upload className="w-4 h-4 text-sage" />
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            {!requireIdentity && onSkip && (
              <button type="button" onClick={onSkip} className="text-sm font-body text-muted-foreground hover:text-foreground transition-colors py-2 px-4">
                Skip for Now
              </button>
            )}
            <button type="submit" disabled={isSubmitting || !name.trim()} className="btn-camp text-sm py-2 px-4">
              {isSubmitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Creating...</> : 'Create Identity'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
