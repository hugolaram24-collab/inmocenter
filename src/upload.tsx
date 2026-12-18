/**
 * Subida de documentos: botón «Hacer foto» (abre la cámara del móvil) y
 * «Elegir archivo». Las fotos grandes se reducen y se giran bien antes de subirlas.
 */
import { Camera, Upload } from 'lucide-react';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PX = 2400;

/** ¿Es un móvil o tablet con pantalla táctil? (para mostrar «Hacer foto») */
export const isTouchDevice = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** Comprueba el archivo y, si es una foto grande, la reduce. Devuelve el archivo listo o un error claro. */
export async function prepareFile(file: File): Promise<{ file?: File; error?: string }> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'heic' || ext === 'heif' || /heic|heif/.test(file.type)) {
    return {
      error: 'Las fotos en formato HEIC del iPhone no se pueden leer aquí. Usa el botón «Hacer foto» o, en el iPhone, Ajustes → Cámara → Formatos → «Más compatible».'
    };
  }
  const isPdf = file.type === 'application/pdf' || ext === 'pdf';
  const isImage = ['image/jpeg', 'image/png'].includes(file.type) || ['jpg', 'jpeg', 'png'].includes(ext);
  if (!isPdf && !isImage) return { error: 'Ese tipo de archivo no se admite. Sube una foto (JPG o PNG) o un PDF.' };

  if (isImage && file.size > 1.5 * 1024 * 1024) {
    try {
      file = await shrinkImage(file);
    } catch {
      /* si no se puede reducir, se intenta con el original */
    }
  }
  if (file.size > MAX_BYTES) {
    return { error: isPdf ? 'El PDF pesa más de 10 MB. Prueba a escanearlo con menos calidad o en varias partes.' : 'La foto pesa demasiado. Vuelve a hacerla con el botón «Hacer foto».' };
  }
  return { file };
}

async function shrinkImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error())), 'image/jpeg', 0.85));
  const name = file.name.replace(/\.(png|jpe?g)$/i, '') + '.jpg';
  return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
}

type PickerProps = {
  onFile: (file: File) => void;
  label: string;
  disabled?: boolean;
  compact?: boolean;
};

/** Dos botones: «Hacer foto» (solo en móvil) y «Elegir archivo». */
export function PhotoOrFile({ onFile, label, disabled, compact }: PickerProps) {
  const touch = isTouchDevice();
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f);
  };
  return (
    <div className={'picker' + (compact ? ' compact' : '')}>
      {touch && (
        <label className="picker-btn primary">
          <input type="file" accept="image/*" capture="environment" disabled={disabled} aria-label={'Hacer foto: ' + label} onChange={take} />
          <Camera size={18} /> Hacer foto
        </label>
      )}
      <label className={'picker-btn' + (touch ? '' : ' primary')}>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={disabled} aria-label={'Elegir archivo: ' + label} onChange={take} />
        <Upload size={18} /> {touch ? 'Elegir archivo' : 'Elegir o arrastrar archivo'}
      </label>
    </div>
  );
}
