import { useState } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Upload, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const MAX_SIZE_MB = 5;
const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;

interface AvatarUploadProps {
  currentUrl?: string | null;
  onUpload: (url: string) => void;
  fallbackText: string;
  bucket?: string;
  folder?: string;
}

export function AvatarUpload({ 
  currentUrl, 
  onUpload, 
  fallbackText,
  bucket = 'avatars',
  folder = 'profiles'
}: AvatarUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentUrl || null);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    try {
      setUploading(true);

      if (!event.target.files || event.target.files.length === 0) {
        throw new Error('Você deve selecionar uma imagem para upload.');
      }

      const file = event.target.files[0];

      // Validate MIME type
      if (!ALLOWED_TYPES.includes(file.type)) {
        throw new Error('Tipo de arquivo não permitido. Use JPG, PNG, GIF ou WebP.');
      }

      // Validate file size
      if (file.size > MAX_SIZE_BYTES) {
        throw new Error(`Arquivo muito grande. Máximo ${MAX_SIZE_MB}MB.`);
      }

      // Use UUID-based safe filename to prevent path traversal
      const fileExt = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const safeExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
      const ext = safeExtensions.includes(fileExt) ? fileExt : 'png';
      const fileName = `${folder}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from(bucket)
        .getPublicUrl(fileName);

      setPreviewUrl(publicUrl);
      onUpload(publicUrl);
      toast.success('Foto atualizada com sucesso!');
    } catch (error: any) {
      toast.error(error.message || 'Erro ao fazer upload da imagem');
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = () => {
    setPreviewUrl(null);
    onUpload('');
    toast.success('Foto removida');
  };

  return (
    <div className="space-y-4">
      <Label>Foto de Perfil</Label>
      <div className="flex items-center gap-4">
        <Avatar className="h-24 w-24">
          <AvatarImage src={previewUrl || ''} />
          <AvatarFallback className="text-2xl">{fallbackText}</AvatarFallback>
        </Avatar>
        
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => document.getElementById('avatar-upload')?.click()}
          >
            {uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            <Upload className="mr-2 h-4 w-4" />
            {previewUrl ? 'Trocar Foto' : 'Upload Foto'}
          </Button>
          
          {previewUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              disabled={uploading}
            >
              <X className="mr-2 h-4 w-4" />
              Remover
            </Button>
          )}
          
          <input
            id="avatar-upload"
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            className="hidden"
            onChange={handleFileUpload}
            disabled={uploading}
          />
          
          <p className="text-xs text-muted-foreground">
            JPG, PNG, GIF ou WebP (máx. {MAX_SIZE_MB}MB)
          </p>
        </div>
      </div>
    </div>
  );
}
