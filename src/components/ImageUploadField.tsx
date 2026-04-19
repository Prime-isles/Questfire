import { useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { ImagePlus, Link2, Loader2, Upload, X } from 'lucide-react';
import { toast } from '@/components/ui/sonner';
import { isImageUploadConfigured, uploadImageFile } from '@/lib/media-upload';

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  previewAlt?: string;
  helperText?: string;
}

export default function ImageUploadField({
  label,
  value,
  onChange,
  placeholder = 'https://...',
  previewAlt = '',
  helperText,
}: ImageUploadFieldProps) {
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadConfigured = useMemo(() => isImageUploadConfigured(), []);
  const inputClass = 'w-full px-3 py-2.5 rounded-lg border-2 border-border bg-cream font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sage transition-colors text-sm';

  const handleFile = async (file: File) => {
    setIsUploading(true);
    try {
      const uploadedUrl = await uploadImageFile(file);
      onChange(uploadedUrl);
      toast.success('Image uploaded.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Image upload failed.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handlePaste = async (event: ClipboardEvent<HTMLDivElement>) => {
    const pastedFile = Array.from(event.clipboardData.items)
      .map((item) => (item.kind === 'file' ? item.getAsFile() : null))
      .find((file): file is File => Boolean(file));

    if (!pastedFile || !uploadConfigured) {
      return;
    }

    event.preventDefault();
    await handleFile(pastedFile);
  };

  return (
    <div className="space-y-3">
      <label className="block text-sm font-heading font-semibold text-foreground">{label}</label>

      <div
        onPaste={handlePaste}
        className="paper-card p-4 border-2 border-dashed border-border/80"
      >
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-xl bg-sage-light/40 border border-border flex items-center justify-center overflow-hidden flex-shrink-0">
            {value ? (
              <img src={value} alt={previewAlt} className="w-full h-full object-cover" />
            ) : (
              <ImagePlus className="w-6 h-6 text-sage" />
            )}
          </div>

          <div className="flex-1 space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={!uploadConfigured || isUploading}
                className="btn-camp text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Uploading...</> : <><Upload className="w-4 h-4 mr-2" /> Upload Image</>}
              </button>
              {value && (
                <button
                  type="button"
                  onClick={() => onChange('')}
                  className="btn-camp text-sm py-2 px-4 opacity-80"
                >
                  <X className="w-4 h-4 mr-2" /> Remove
                </button>
              )}
            </div>

            <p className="text-xs text-muted-foreground font-body">
              {uploadConfigured
                ? 'Upload or paste an image; the URL is filled in for you.'
                : 'Configure upload env vars, or paste a public image URL below.'}
            </p>

            {helperText && (
              <p className="text-xs text-muted-foreground font-body">{helperText}</p>
            )}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void handleFile(file);
            }
          }}
        />
      </div>

      <div>
        <div className="flex items-center gap-2 mb-1">
          <Link2 className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-heading font-semibold text-foreground">Image URL</span>
        </div>
        <input
          type="url"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className={inputClass}
        />
      </div>
    </div>
  );
}
