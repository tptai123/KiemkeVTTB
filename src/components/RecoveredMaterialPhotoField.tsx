import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, ImageOff, Upload, X } from 'lucide-react';

const photoButton = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50';
const photoPanelButton = 'inline-flex flex-1 items-center justify-center gap-1 rounded-lg border bg-white px-1.5 py-1 text-xs font-semibold whitespace-nowrap shadow-2xs disabled:opacity-50';

function encodePhoto(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const scale = Math.min(1, 1200 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return Promise.reject(new Error('Không thể xử lý hình ảnh.'));
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Không thể lưu hình ảnh.')), 'image/jpeg', 0.82);
  });
}

function PhotoCamera({ onPhoto, onClose }: { onPhoto: (photo: Blob) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let stream: MediaStream | undefined;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((camera) => {
        if (!active || !videoRef.current) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = camera;
        videoRef.current.srcObject = camera;
      })
      .catch((problem: DOMException) => {
        if (!active) return;
        setError(problem.name === 'NotAllowedError' ? 'Vui lòng cấp quyền camera để chụp ảnh.' : 'Không mở được camera. Bạn có thể dùng nút Tải ảnh.');
      });
    return () => { active = false; stream?.getTracks().forEach((track) => track.stop()); };
  }, []);

  const capture = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth || capturing) return;
    setCapturing(true);
    try {
      onPhoto(await encodePhoto(video, video.videoWidth, video.videoHeight));
    } catch {
      setError('Không thể lưu ảnh vừa chụp. Vui lòng thử lại.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
      <video ref={videoRef} aria-label="Hình ảnh trực tiếp từ camera" autoPlay muted playsInline onPlaying={(event) => {
        const video = event.currentTarget;
        if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(() => setReady(true));
        else setReady(true);
      }} className="mx-auto max-h-52 w-full rounded-lg bg-slate-900 object-contain" hidden={Boolean(error) && !ready} />
      {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={photoButton} disabled={!ready || capturing} onClick={capture}><Camera size={15} aria-hidden="true" /> Chụp</button>
        <button type="button" className={photoButton} disabled={capturing} onClick={onClose}>Đóng camera</button>
      </div>
    </div>
  );
}

export function RecoveredMaterialPhotoField({ image, photo, disabled, onChange, onPending }: {
  image: string;
  photo: Blob | null;
  disabled: boolean;
  onChange: (photo: Blob | null) => void;
  onPending: (pending: boolean) => void;
}) {
  const uploadInput = useRef<HTMLInputElement>(null);
  const captureInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const selectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setError('');
    setProcessing(true);
    onPending(true);
    const url = URL.createObjectURL(file);
    try {
      const source = new Image();
      source.src = url;
      await source.decode();
      onChange(await encodePhoto(source, source.naturalWidth, source.naturalHeight));
    } catch {
      setError('Không đọc được ảnh. Hãy chọn ảnh JPEG, PNG hoặc WebP.');
    } finally {
      URL.revokeObjectURL(url);
      setProcessing(false);
      onPending(false);
    }
  };

  const openCamera = () => {
    setError('');
    if (window.matchMedia('(pointer: coarse)').matches) {
      captureInput.current?.click();
    } else if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
      onPending(true);
      setCameraOpen(true);
    } else {
      setError('Trình duyệt chỉ cho phép mở camera trên HTTPS hoặc localhost. Bạn có thể dùng nút Tải ảnh.');
    }
  };

  const closeCamera = () => { setCameraOpen(false); onPending(false); };
  const source = photo ? preview || image : image;

  return (
    <fieldset className="min-w-0 shrink-0 sm:w-60">
      <legend className="mb-1 text-xs font-semibold text-slate-700">Hình ảnh</legend>
      <input ref={uploadInput} type="file" accept="image/*" hidden onChange={selectPhoto} />
      <input ref={captureInput} type="file" accept="image/*" capture="environment" hidden onChange={selectPhoto} />
      {cameraOpen ? (
        <PhotoCamera onClose={closeCamera} onPhoto={(captured) => { onChange(captured); closeCamera(); }} />
      ) : (
        <div className="flex min-h-32 flex-col overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50">
          <div className="relative flex min-h-20 flex-1 items-center justify-center px-2 py-1.5">
            {source ? <img src={source} alt="Ảnh vật tư xem trước" referrerPolicy="no-referrer" className="max-h-24 max-w-full rounded object-contain sm:max-h-28" /> : (
              <span className="flex items-center gap-1.5 text-xs text-slate-500"><ImageOff size={16} aria-hidden="true" /> Chưa có hình ảnh</span>
            )}
            {photo && <button type="button" className="absolute top-1.5 right-1.5 rounded-lg border border-slate-200 bg-white/95 p-1 text-red-600 hover:bg-red-50 disabled:opacity-50" disabled={disabled || processing} onClick={() => onChange(null)}
              aria-label={image ? 'Bỏ ảnh mới' : 'Bỏ ảnh'} title={image ? 'Bỏ ảnh mới' : 'Bỏ ảnh'}><X size={15} aria-hidden="true" /></button>}
          </div>
          <div className="flex gap-1.5 border-t border-slate-200 bg-slate-100 p-1.5">
            <button type="button" className={`${photoPanelButton} border-blue-200 text-blue-700 hover:bg-blue-50`} disabled={disabled || processing} onClick={() => uploadInput.current?.click()}><Upload size={14} aria-hidden="true" /> Tải ảnh</button>
            <button type="button" className={`${photoPanelButton} border-emerald-200 text-emerald-700 hover:bg-emerald-50`} disabled={disabled || processing} onClick={openCamera}><Camera size={14} aria-hidden="true" /> Chụp ảnh</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </fieldset>
  );
}
