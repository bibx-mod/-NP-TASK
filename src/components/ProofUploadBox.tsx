import React, { useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, RefreshCw, UploadCloud, X } from 'lucide-react';
import { useSettings } from '../contexts/SettingsContext';
import { uploadScreenshotToImgBB, type ImgBBUploadResult } from '../lib/imgbb';

interface ProofUploadBoxProps {
  label: string;
  value: ImgBBUploadResult | null;
  onChange: (result: ImgBBUploadResult | null) => void;
}

export const ProofUploadBox: React.FC<ProofUploadBoxProps> = ({ label, value, onChange }) => {
  const { integrations } = useSettings();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const handleUpload = async (file: File) => {
    setSelectedFile(file);
    setError('');
    setUploading(true);
    setProgress(5);
    try {
      const result = await uploadScreenshotToImgBB(file, {
        apiKey: integrations.imgbbApiKey,
        endpoint: integrations.imgbbEndpoint,
        onProgress: setProgress,
      });
      onChange(result);
    } catch (err: any) {
      setError(err?.message || 'Screenshot upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleUpload(file);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
        {label}
      </label>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />

      {value ? (
        <div className="relative rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-3">
          <div className="flex items-center gap-3">
            <img
              src={value.thumbUrl || value.url}
              alt="Uploaded screenshot proof"
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Screenshot compressed &amp; uploaded</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                {value.url}
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="mt-1.5 text-xs font-semibold text-[#003893] dark:text-blue-400 hover:underline"
              >
                Replace screenshot
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setSelectedFile(null);
                setProgress(0);
              }}
              aria-label="Remove uploaded screenshot"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#003893] dark:hover:border-blue-500 bg-slate-50/60 dark:bg-slate-900/50 p-5 text-center transition min-h-[120px] flex flex-col items-center justify-center gap-2"
        >
          {uploading ? (
            <>
              <UploadCloud className="w-7 h-7 text-[#003893] dark:text-blue-400 animate-bounce" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Compressing &amp; Uploading... {progress}%
              </p>
              <progress
                value={progress}
                max={100}
                className="w-48 h-2 rounded-full overflow-hidden appearance-none bg-slate-200 dark:bg-slate-800 [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-[#003893] dark:[&::-webkit-progress-value]:bg-blue-500 [&::-moz-progress-bar]:bg-[#003893]"
              />
            </>
          ) : (
            <>
              <ImagePlus className="w-7 h-7 text-slate-400" />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Tap to choose screenshot (JPG, PNG, WEBP)
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Automatically compressed for fast Nepali mobile upload
              </span>
            </>
          )}
        </button>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          <span>{error}</span>
          {selectedFile && (
            <button
              type="button"
              onClick={() => void handleUpload(selectedFile)}
              className="inline-flex items-center gap-1 font-semibold underline shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
};
