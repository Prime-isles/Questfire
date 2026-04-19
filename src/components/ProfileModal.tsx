import { useEffect, useState } from 'react';
import ImageUploadField from '@/components/ImageUploadField';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { User, Loader2 } from 'lucide-react';
import type { Identity } from '@/lib/types/platform';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  identity: Identity | null;
  onSave: (data: { name: string; bio: string; imageUrl: string }) => Promise<void> | void;
}

export default function ProfileModal({ open, onClose, identity, onSave }: ProfileModalProps) {
  const [name, setName] = useState(identity?.name ?? '');
  const [bio, setBio] = useState(identity?.bio ?? '');
  const [imageUrl, setImageUrl] = useState(identity?.imageUrl ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const inputClass = "w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm";

  useEffect(() => {
    setName(identity?.name ?? '');
    setBio(identity?.bio ?? '');
    setImageUrl(identity?.imageUrl ?? '');
    setIsSaving(false);
  }, [identity, open]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave({ name, bio, imageUrl });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading flex items-center gap-2">
            <User className="w-5 h-5 text-sage" />
            {identity ? 'Edit Identity' : 'No Identity'}
          </DialogTitle>
        </DialogHeader>

        {identity ? (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex items-center gap-4 mb-2">
              <img
                src={imageUrl || `https://api.dicebear.com/7.x/identicon/svg?seed=${identity.walletAddress}`}
                alt={name}
                className="w-16 h-16 rounded-xl object-cover border-2 border-border"
              />
              <div className="min-w-0">
                <p className="font-heading font-bold text-foreground truncate">{name || identity.name}</p>
                <p className="text-xs text-muted-foreground font-body truncate">{identity.walletAddress}</p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Display Name</label>
              <input type="text" required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </div>

            <div>
              <label className="block text-sm font-heading font-semibold text-foreground mb-1">Bio</label>
              <textarea rows={3} maxLength={200} value={bio} onChange={(e) => setBio(e.target.value)} className={`${inputClass} resize-none`} />
            </div>

            <ImageUploadField
              label="Profile Image"
              value={imageUrl}
              onChange={setImageUrl}
              placeholder="https://..."
              previewAlt={name || identity.name}
              helperText="Upload a new image or paste a public image URL."
            />

            <DialogFooter>
              <button type="button" onClick={onClose} className="text-sm font-body text-muted-foreground hover:text-foreground py-2 px-4">Cancel</button>
              <button type="submit" disabled={isSaving} className="btn-camp text-sm py-2 px-4">
                {isSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving...</> : 'Save Changes'}
              </button>
            </DialogFooter>
          </form>
        ) : (
          <div className="text-center py-6">
            <p className="text-muted-foreground font-body">You haven't created an identity yet.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
