import { appEnv } from '@/lib/env';

const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export function isImageUploadConfigured() {
  return Boolean(appEnv.media.cloudinaryCloudName && appEnv.media.cloudinaryUploadPreset);
}

export function validateImageFile(file: File) {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files can be uploaded.');
  }

  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    throw new Error('Image must be 5MB or smaller.');
  }
}

export async function uploadImageFile(file: File) {
  if (!isImageUploadConfigured()) {
    throw new Error('Image upload is not configured yet.');
  }

  validateImageFile(file);

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', appEnv.media.cloudinaryUploadPreset);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${appEnv.media.cloudinaryCloudName}/image/upload`,
    {
      method: 'POST',
      body: formData,
    },
  );

  const payload = await response.json().catch(() => null) as { error?: { message?: string }; secure_url?: string } | null;

  if (!response.ok) {
    throw new Error(payload?.error?.message || 'Image upload failed.');
  }

  if (!payload?.secure_url) {
    throw new Error('Upload completed without a usable image URL.');
  }

  return payload.secure_url;
}
