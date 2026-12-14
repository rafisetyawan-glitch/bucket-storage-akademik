import { useEffect, useState, type FormEvent } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { fetchFileBlobApi } from '../api/storageClient';
import {
  formatBytes,
  formatShortDate,
  type BucketItem,
  type FileItem,
  type FolderItem,
} from '../utils/storageRules';

function useEscapeKey(isActive: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isActive) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isActive, onClose]);
}

interface CreateBucketModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (name: string, description: string) => Promise<string | null>;
}

export function CreateBucketModal({
  isOpen,
  isSubmitting,
  onClose,
  onSubmit,
}: CreateBucketModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errMsg = await onSubmit(name, description);
    if (errMsg) {
      setError(errMsg);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-create-bucket-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/35 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="modal-create-bucket-title"
              className="text-[17px] font-semibold tracking-[-0.01em] text-[#111827]"
            >
              Buat Bucket Baru
            </h2>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              Gunakan huruf kecil, angka, dan tanda hubung.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog buat bucket"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-neutral-100 hover:text-[#111827]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="bucket-name-input"
              className="block text-[13px] font-medium text-[#111827]"
            >
              Nama Bucket
            </label>
            <input
              id="bucket-name-input"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="contoh: bucket-ujian"
              className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-[13.5px] text-[#111827] placeholder:text-neutral-400 focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="bucket-desc-input"
              className="block text-[13px] font-medium text-[#111827]"
            >
              Fungsi Penyimpanan (Opsional)
            </label>
            <input
              id="bucket-desc-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="contoh: Dokumen ujian akhir semester"
              className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-[13.5px] text-[#111827] placeholder:text-neutral-400 focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-[13px] font-medium text-[#DC2626]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-neutral-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[40px] whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? 'Menyimpan...' : 'Simpan Bucket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CreateFolderModalProps {
  isOpen: boolean;
  isSubmitting: boolean;
  targetPathLabel: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<string | null>;
}

export function CreateFolderModal({
  isOpen,
  isSubmitting,
  targetPathLabel,
  onClose,
  onSubmit,
}: CreateFolderModalProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errMsg = await onSubmit(name);
    if (errMsg) {
      setError(errMsg);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-create-folder-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/35 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="modal-create-folder-title"
              className="text-[17px] font-semibold tracking-[-0.01em] text-[#111827]"
            >
              Buat Folder Baru
            </h2>
            <p className="mt-1 text-[12.5px] text-[#6B7280]">
              Lokasi: {targetPathLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog buat folder"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-neutral-100 hover:text-[#111827]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="folder-name-input"
              className="block text-[13px] font-medium text-[#111827]"
            >
              Nama Folder
            </label>
            <input
              id="folder-name-input"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="contoh: Data_Mahasiswa"
              className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-[13.5px] text-[#111827] placeholder:text-neutral-400 focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-[13px] font-medium text-[#DC2626]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-neutral-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[40px] whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
            >
              {isSubmitting ? 'Menyimpan...' : 'Buat Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmDeleteModalProps {
  target:
    | { type: 'bucket'; bucket: BucketItem; fileCount: number }
    | { type: 'folder'; folder: FolderItem }
    | { type: 'file'; file: FileItem }
    | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  target,
  isSubmitting,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEscapeKey(Boolean(target), onClose);

  if (!target) return null;

  let title = '';
  let message = '';
  let confirmLabel = 'Hapus';

  if (target.type === 'bucket') {
    title = `Hapus bucket "${target.bucket.name}"?`;
    message = `Seluruh folder dan ${target.fileCount} dokumen di dalam bucket ini akan dihapus secara permanen.`;
    confirmLabel = 'Hapus Bucket';
  } else if (target.type === 'folder') {
    title = `Hapus folder "${target.folder.name}"?`;
    message = 'Semua sub-folder dan dokumen di dalam folder ini akan ikut terhapus.';
    confirmLabel = 'Hapus Folder';
  } else {
    title = `Hapus file "${target.file.name}"?`;
    message = 'Dokumen yang dihapus tidak dapat dipulihkan kembali.';
    confirmLabel = 'Hapus File';
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-confirm-delete-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/35 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
        <h2
          id="modal-confirm-delete-title"
          className="text-[17px] font-semibold tracking-[-0.01em] text-[#111827]"
        >
          {title}
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[#4B5563]">
          {message}
        </p>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-neutral-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="min-h-[40px] whitespace-nowrap rounded-lg bg-[#DC2626] px-4 py-2 text-[13px] font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            {isSubmitting ? 'Menghapus...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface PreviewFileModalProps {
  file: FileItem | null;
  onDownloadFile: (file: FileItem) => void;
  onClose: () => void;
}

export function PreviewFileModal({ file, onDownloadFile, onClose }: PreviewFileModalProps) {
  useEscapeKey(Boolean(file), onClose);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  const supportsInlinePreview = file?.extension === 'JPG' || file?.extension === 'PDF';

  useEffect(() => {
    if (!file || !supportsInlinePreview) {
      setPreviewUrl(null);
      setPreviewError(null);
      setIsLoadingPreview(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setIsLoadingPreview(true);
    setPreviewError(null);
    setPreviewUrl(null);

    fetchFileBlobApi(file.id, true)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreviewError(err instanceof Error ? err.message : 'Gagal memuat pratinjau dokumen.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPreview(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [file, supportsInlinePreview]);

  if (!file) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-preview-file-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-neutral-200 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="modal-preview-file-title"
              className="truncate text-[16px] font-semibold tracking-[-0.01em] text-[#111827]"
            >
              {file.name}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[#6B7280] tabular-nums">
              <span className="font-mono">{file.extension}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{formatBytes(file.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {file.bucketId}{file.folderPath ? ` / ${file.folderPath}` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatShortDate(file.uploadedAt)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau dokumen"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] hover:bg-neutral-100 hover:text-[#111827]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-[#F9FAFB] p-6">
          {supportsInlinePreview ? (
            isLoadingPreview ? (
              <div className="flex h-[320px] items-center justify-center rounded-xl border border-neutral-200 bg-white text-[13.5px] text-[#6B7280]">
                Memuat pratinjau dokumen...
              </div>
            ) : previewError ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-white px-6 py-12 text-center">
                <p className="text-[14px] font-medium text-[#DC2626]">{previewError}</p>
              </div>
            ) : previewUrl && file.extension === 'JPG' ? (
              <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-neutral-200 bg-white p-4">
                <img
                  src={previewUrl}
                  alt={file.name}
                  className="max-h-[420px] max-w-full rounded object-contain"
                />
              </div>
            ) : previewUrl && file.extension === 'PDF' ? (
              <iframe
                src={previewUrl}
                title={`Pratinjau ${file.name}`}
                className="h-[420px] w-full rounded-xl border border-neutral-200 bg-white"
              />
            ) : null
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white px-6 py-12 text-center">
              <FileText className="h-10 w-10 text-[#2563EB]" aria-hidden="true" />
              <p className="mt-3 text-[15px] font-semibold text-[#111827]">
                Pratinjau langsung tidak tersedia untuk format {file.extension}
              </p>
              <p className="mt-1 text-[13px] text-[#6B7280]">
                Unduh file untuk membuka dokumen pada aplikasi perkantoran Anda.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 bg-white px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-4 py-2 text-[13px] font-medium text-[#374151] hover:bg-neutral-50"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => onDownloadFile(file)}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-neutral-800"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Unduh File</span>
          </button>
        </div>
      </div>
    </div>
  );
}
