import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Cloud,
  CloudUpload,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createBucketApi,
  createFolderApi,
  deleteBucketApi,
  deleteFileApi,
  deleteFolderApi,
  downloadFileApi,
  fetchStorage,
  moveFileApi,
  uploadFilesApi,
} from './api/storageClient';
import { BucketOverview } from './components/BucketOverview';
import { FileTable, INTERNAL_DRAG_MIME } from './components/FileTable';
import {
  ConfirmDeleteModal,
  CreateBucketModal,
  CreateFolderModal,
  PreviewFileModal,
} from './components/StorageModals';
import {
  EMPTY_SNAPSHOT,
  computeBucketStats,
  filterFilesByQuery,
  formatBytes,
  normalizeSnapshot,
  type BucketItem,
  type FileItem,
  type FolderItem,
  type StorageSnapshot,
} from './utils/storageRules';

type DeleteTarget =
  | { type: 'bucket'; bucket: BucketItem; fileCount: number }
  | { type: 'folder'; folder: FolderItem }
  | { type: 'file'; file: FileItem }
  | null;

interface NoticeState {
  tone: 'success' | 'error';
  text: string;
}

function hasExternalFiles(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types || []).includes('Files');
}

export default function App() {
  const [snapshot, setSnapshot] = useState<StorageSnapshot>(EMPTY_SNAPSHOT);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // null = Bucket Overview home grid; string = inside specific bucket
  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const [quickUploadBucketId, setQuickUploadBucketId] = useState<string>('bucket-akademik');
  const [currentFolderPath, setCurrentFolderPath] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchScope, setSearchScope] = useState<'bucket' | 'all'>('all');

  const [isCreateBucketOpen, setIsCreateBucketOpen] = useState(false);
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetOverrideRef = useRef<{ bucketId: string; folderPath: string } | null>(null);

  const showNotice = useCallback((tone: 'success' | 'error', text: string) => {
    setNotice({ tone, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    let cancelled = false;
    fetchStorage()
      .then((data) => {
        if (cancelled) return;
        const safeData = normalizeSnapshot(data);
        setSnapshot(safeData);
        if (safeData.buckets.length > 0) {
          setQuickUploadBucketId((prev) =>
            safeData.buckets.some((b) => b.id === prev) ? prev : safeData.buckets[0].id,
          );
        }
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat data penyimpanan.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const buckets = snapshot?.buckets ?? [];
  const folders = snapshot?.folders ?? [];
  const files = snapshot?.files ?? [];

  const activeBucket = useMemo(
    () => buckets.find((b) => b.id === activeBucketId) ?? null,
    [buckets, activeBucketId],
  );

  const activeBucketStats = useMemo(() => {
    if (!activeBucket) return { fileCount: 0, totalBytes: 0 };
    return computeBucketStats(activeBucket.id, files);
  }, [activeBucket, files]);

  const currentFolders = useMemo(() => {
    if (!activeBucket) return [];
    return folders
      .filter((f) => f.bucketId === activeBucket.id && f.parentPath === currentFolderPath)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [folders, activeBucket, currentFolderPath]);

  const isSearchActive = searchQuery.trim().length > 0;

  const visibleFiles = useMemo(() => {
    if (isSearchActive) {
      return filterFilesByQuery(
        files,
        searchQuery,
        searchScope === 'bucket' && activeBucket ? activeBucket.id : undefined,
      );
    }
    if (!activeBucket) return [];
    return files
      .filter((f) => f.bucketId === activeBucket.id && f.folderPath === currentFolderPath)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [files, isSearchActive, searchQuery, searchScope, activeBucket, currentFolderPath]);

  const breadcrumbs = useMemo(() => {
    if (!currentFolderPath) return [];
    const parts = currentFolderPath.split('/').filter(Boolean);
    return parts.map((label, idx) => ({
      label,
      path: parts.slice(0, idx + 1).join('/'),
    }));
  }, [currentFolderPath]);

  const handleOpenBucket = (bucketId: string) => {
    setActiveBucketId(bucketId);
    setCurrentFolderPath('');
    setSearchQuery('');
    setSearchScope('bucket');
  };

  const handleGoOverview = () => {
    setActiveBucketId(null);
    setCurrentFolderPath('');
    setSearchQuery('');
    setSearchScope('all');
  };

  const handleCreateBucket = async (name: string, description: string): Promise<string | null> => {
    setIsSubmitting(true);
    try {
      const res = await createBucketApi(name, description);
      setSnapshot(normalizeSnapshot(res.snapshot));
      setActiveBucketId(res.bucket.id);
      setQuickUploadBucketId(res.bucket.id);
      setCurrentFolderPath('');
      setSearchQuery('');
      setSearchScope('bucket');
      setIsCreateBucketOpen(false);
      showNotice('success', `Bucket "${res.bucket.name}" berhasil dibuat.`);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Gagal membuat bucket.';
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateFolder = async (name: string): Promise<string | null> => {
    if (!activeBucket) return 'Pilih bucket terlebih dahulu.';
    setIsSubmitting(true);
    try {
      const res = await createFolderApi(activeBucket.id, currentFolderPath, name);
      setSnapshot(normalizeSnapshot(res.snapshot));
      setIsCreateFolderOpen(false);
      showNotice('success', `Folder "${res.folder.name}" berhasil dibuat.`);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Gagal membuat folder.';
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsSubmitting(true);
    try {
      if (deleteTarget.type === 'bucket') {
        const res = await deleteBucketApi(deleteTarget.bucket.id);
        const safeSnap = normalizeSnapshot(res.snapshot);
        setSnapshot(safeSnap);
        if (activeBucketId === deleteTarget.bucket.id) {
          setActiveBucketId(null);
          setCurrentFolderPath('');
          setSearchScope('all');
        }
        if (quickUploadBucketId === deleteTarget.bucket.id) {
          setQuickUploadBucketId(safeSnap.buckets[0]?.id ?? '');
        }
        showNotice('success', `Bucket "${deleteTarget.bucket.name}" berhasil dihapus.`);
      } else if (deleteTarget.type === 'folder') {
        const res = await deleteFolderApi(deleteTarget.folder.bucketId, deleteTarget.folder.path);
        setSnapshot(normalizeSnapshot(res.snapshot));
        showNotice('success', `Folder "${deleteTarget.folder.name}" berhasil dihapus.`);
      } else {
        const res = await deleteFileApi(deleteTarget.file.id);
        setSnapshot(normalizeSnapshot(res.snapshot));
        showNotice('success', `File "${deleteTarget.file.name}" berhasil dihapus.`);
      }
      setDeleteTarget(null);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUploadFiles = async (
    fileList: File[],
    targetBucketId?: string,
    targetFolderPath?: string,
  ) => {
    const bucketId = targetBucketId ?? activeBucket?.id ?? quickUploadBucketId ?? buckets[0]?.id;
    const folderPath = targetFolderPath ?? (targetBucketId || !activeBucket ? '' : currentFolderPath);
    if (!bucketId || fileList.length === 0) return;

    setIsUploading(true);
    try {
      const res = await uploadFilesApi(bucketId, folderPath, fileList);
      setSnapshot(normalizeSnapshot(res.snapshot));
      const destLabel = folderPath ? `${bucketId} / ${folderPath}` : bucketId;
      const warnings: string[] = [];
      if (res.rejected.length > 0) {
        warnings.push(`Format tidak didukung: ${res.rejected.join(', ')}`);
      }
      if (res.oversized.length > 0) {
        warnings.push(`Ukuran melebihi 25 MB: ${res.oversized.join(', ')}`);
      }

      if (warnings.length > 0) {
        showNotice(
          'error',
          `${res.uploaded.length} file diunggah ke ${destLabel}. ${warnings.join('. ')}.`,
        );
      } else {
        const label =
          res.uploaded.length === 1
            ? `"${res.uploaded[0].name}" berhasil diunggah ke ${destLabel}.`
            : `${res.uploaded.length} file berhasil diunggah ke ${destLabel}.`;
        showNotice('success', label);
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Gagal mengunggah file.');
    } finally {
      setIsUploading(false);
      uploadTargetOverrideRef.current = null;
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleMoveFileToFolder = async (fileId: string, targetFolderPath: string) => {
    if (!activeBucket) return;
    try {
      const res = await moveFileApi(fileId, activeBucket.id, targetFolderPath);
      setSnapshot(normalizeSnapshot(res.snapshot));
      const dest = targetFolderPath ? `${activeBucket.name} / ${targetFolderPath}` : activeBucket.name;
      showNotice('success', `"${res.file.name}" dipindahkan ke ${dest}.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Gagal memindahkan file.');
    }
  };

  const handleDownloadFile = async (file: FileItem) => {
    try {
      await downloadFileApi(file);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Gagal mengunduh file.');
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    const override = uploadTargetOverrideRef.current;
    void handleUploadFiles(selected, override?.bucketId, override?.folderPath);
  };

  const handleWorkspaceDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (hasExternalFiles(e.dataTransfer)) {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
    }
  };

  const handleWorkspaceDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (hasExternalFiles(e.dataTransfer)) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragging) setIsDragging(true);
    }
  };

  const handleWorkspaceDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleWorkspaceDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (dropped.length > 0) {
      void handleUploadFiles(dropped);
    }
  };

  const targetLocationLabel = activeBucket
    ? `${activeBucket.name}${currentFolderPath ? ` / ${currentFolderPath}` : ''}`
    : '';

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#111827]">
      {/* Sleek single-row 3-zone top bar */}
      <header className="sticky top-0 z-20 border-b border-neutral-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-4 px-4 py-3 sm:gap-8 sm:px-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={handleGoOverview}
            className="flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#111827] text-white">
              <Cloud className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.015em] text-[#111827]">
              Bucket Storage
            </span>
          </button>

          {/* Zone 2: Search bar (desktop) */}
          <div className="hidden flex-1 max-w-md md:block">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <input
                type="text"
                role="searchbox"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeBucket
                    ? `Cari file di ${searchScope === 'bucket' ? activeBucket.name : 'semua bucket'}...`
                    : 'Cari dokumen di semua bucket...'
                }
                aria-label="Cari nama file"
                className="h-[38px] w-full rounded-lg border border-neutral-200/90 bg-[#F9FAFB] pl-10 pr-8 text-[13px] text-[#111827] placeholder:text-neutral-400 focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:text-[#111827]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Zone 3: Single contextual primary action */}
          <div className="flex shrink-0 items-center">
            {activeBucket ? (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  uploadTargetOverrideRef.current = null;
                  fileInputRef.current?.click();
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-60"
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isUploading ? 'Mengunggah...' : 'Unggah File'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsCreateBucketOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-neutral-800"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Buat Bucket</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1160px] px-4 py-6 sm:px-8 sm:py-8">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.xlsx,.jpg,.jpeg"
          onChange={handleFileInputChange}
          className="hidden"
          aria-hidden="true"
        />

        {/* Mobile Search Bar */}
        <div className="mb-5 md:hidden">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama file..."
              aria-label="Cari dokumen"
              className="h-[40px] w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-8 text-[13.5px] text-[#111827] placeholder:text-neutral-400 focus:border-[#2563EB] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Bersihkan pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-neutral-400 hover:text-[#111827]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Feedback Notice */}
        {notice && (
          <div
            role="status"
            className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13px] ${
              notice.tone === 'error'
                ? 'border-red-200 bg-red-50 text-[#DC2626]'
                : 'border-blue-200 bg-blue-50 text-[#1D4ED8]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="rounded p-1 hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5].map((item) => (
              <div
                key={item}
                className="h-36 animate-pulse rounded-2xl border border-neutral-200 bg-white"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-red-200 bg-white p-6 text-center">
            <p className="text-[14px] font-medium text-[#DC2626]">{loadError}</p>
          </div>
        ) : isSearchActive && !activeBucket ? (
          /* Global Search Results View from Home */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.015em] text-[#111827]">
                  Hasil Pencarian
                </h2>
                <p className="mt-0.5 text-[13px] text-[#6B7280]">
                  Menampilkan{' '}
                  <strong className="font-mono font-semibold text-[#111827] tabular-nums">
                    {visibleFiles.length}
                  </strong>{' '}
                  dokumen untuk "{searchQuery}" di semua bucket
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[36px] rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#111827] hover:bg-neutral-50"
              >
                Kembali ke Semua Bucket
              </button>
            </div>

            <FileTable
              folders={[]}
              files={visibleFiles}
              searchQuery={searchQuery}
              isSearchActive={true}
              searchScope="all"
              onOpenFolder={() => {}}
              onDeleteFolder={() => {}}
              onDropFilesToFolder={() => {}}
              onMoveFileToFolder={() => {}}
              onPreviewFile={(file) => setPreviewFile(file)}
              onDownloadFile={(file) => void handleDownloadFile(file)}
              onDeleteFile={(file) => setDeleteTarget({ type: 'file', file })}
              onNavigateToSearchLocation={(bucketId, folderPath) => {
                setActiveBucketId(bucketId);
                setCurrentFolderPath(folderPath);
                setSearchQuery('');
              }}
              onTriggerUpload={() => {}}
              onClearSearch={() => setSearchQuery('')}
            />
          </div>
        ) : !activeBucket ? (
          /* Bucket Overview Grid View (with quick drag & drop upload) */
          <BucketOverview
            buckets={buckets}
            folders={folders}
            files={files}
            quickUploadBucketId={quickUploadBucketId}
            onChangeQuickUploadBucket={setQuickUploadBucketId}
            onTriggerQuickUpload={() => {
              uploadTargetOverrideRef.current = {
                bucketId: quickUploadBucketId,
                folderPath: '',
              };
              fileInputRef.current?.click();
            }}
            onDropFilesToBucket={(bucketId, droppedFiles) => {
              void handleUploadFiles(droppedFiles, bucketId, '');
            }}
            onSelectBucket={handleOpenBucket}
            onOpenCreateBucket={() => setIsCreateBucketOpen(true)}
            onDeleteBucket={(bucket, fileCount) =>
              setDeleteTarget({ type: 'bucket', bucket, fileCount })
            }
          />
        ) : (
          /* Active Bucket Explorer View */
          <div
            onDragEnter={handleWorkspaceDragEnter}
            onDragOver={handleWorkspaceDragOver}
            onDragLeave={handleWorkspaceDragLeave}
            onDrop={handleWorkspaceDrop}
            className="space-y-6"
          >
            {/* Quick Horizontal Bucket Switcher Strip */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={handleGoOverview}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-neutral-50"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Semua Bucket</span>
              </button>

              <span className="h-4 w-px shrink-0 bg-neutral-200" aria-hidden="true" />

              <nav aria-label="Pindah bucket cepat" className="flex items-center gap-1.5">
                {buckets.map((bucket) => {
                  const isCurrent = bucket.id === activeBucket.id;
                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      aria-current={isCurrent ? 'page' : undefined}
                      onClick={() => handleOpenBucket(bucket.id)}
                      className={`min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                        isCurrent
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] ring-1 ring-[#BFDBFE]'
                          : 'text-[#6B7280] hover:bg-neutral-100 hover:text-[#111827]'
                      }`}
                    >
                      {bucket.name}
                    </button>
                  );
                })}
              </nav>

              <button
                type="button"
                onClick={() => setIsCreateBucketOpen(true)}
                aria-label="Buat bucket baru"
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-dashed border-neutral-300 px-2.5 py-1.5 text-[12.5px] font-medium text-[#6B7280] transition-colors hover:border-neutral-400 hover:text-[#111827]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bucket</span>
              </button>
            </div>

            {/* Active Bucket Title, Breadcrumbs & Secondary Actions */}
            <div className="flex flex-col justify-between gap-4 border-b border-neutral-200/80 pb-5 sm:flex-row sm:items-end">
              <div className="min-w-0">
                <nav
                  aria-label="Navigasi folder bucket"
                  className="mb-1.5 flex flex-wrap items-center gap-1 text-[13px]"
                >
                  <button
                    type="button"
                    onDragOver={(e) => {
                      if (Array.from(e.dataTransfer.types || []).includes(INTERNAL_DRAG_MIME)) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                      }
                    }}
                    onDrop={(e) => {
                      const movedId = e.dataTransfer.getData(INTERNAL_DRAG_MIME);
                      if (movedId) {
                        e.preventDefault();
                        void handleMoveFileToFolder(movedId, '');
                      }
                    }}
                    onClick={() => {
                      setCurrentFolderPath('');
                      setSearchQuery('');
                    }}
                    className={`rounded px-1 py-0.5 transition-colors hover:bg-neutral-100 ${
                      currentFolderPath === ''
                        ? 'font-medium text-[#2563EB]'
                        : 'text-[#6B7280]'
                    }`}
                  >
                    {activeBucket.name}
                  </button>
                  {breadcrumbs.map((crumb, idx) => {
                    const isLast = idx === breadcrumbs.length - 1;
                    return (
                      <span key={crumb.path} className="flex items-center gap-1">
                        <ChevronRight className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
                        <button
                          type="button"
                          onDragOver={(e) => {
                            if (Array.from(e.dataTransfer.types || []).includes(INTERNAL_DRAG_MIME)) {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                            }
                          }}
                          onDrop={(e) => {
                            const movedId = e.dataTransfer.getData(INTERNAL_DRAG_MIME);
                            if (movedId) {
                              e.preventDefault();
                              void handleMoveFileToFolder(movedId, crumb.path);
                            }
                          }}
                          onClick={() => {
                            setCurrentFolderPath(crumb.path);
                            setSearchQuery('');
                          }}
                          className={`rounded px-1 py-0.5 transition-colors hover:bg-neutral-100 ${
                            isLast ? 'font-medium text-[#2563EB]' : 'text-[#6B7280]'
                          }`}
                        >
                          {crumb.label}
                        </button>
                      </span>
                    );
                  })}
                </nav>

                <h2 className="truncate text-[24px] font-semibold tracking-[-0.02em] text-[#111827]">
                  {breadcrumbs.length > 0
                    ? breadcrumbs[breadcrumbs.length - 1].label
                    : activeBucket.name}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-[#6B7280] tabular-nums">
                  <span>{activeBucket.description}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeBucketStats.fileCount} dokumen</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[12px] text-[#111827]">
                    {formatBytes(activeBucketStats.totalBytes)}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCreateFolderOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#111827] transition-colors hover:bg-neutral-50"
                >
                  <FolderPlus className="h-4 w-4 shrink-0 text-[#4B5563]" aria-hidden="true" />
                  <span>Folder Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      type: 'bucket',
                      bucket: activeBucket,
                      fileCount: activeBucketStats.fileCount,
                    })
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#6B7280] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-[#DC2626]"
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Hapus Bucket</span>
                </button>
              </div>
            </div>

            {/* Search Scope Bar when searching inside a bucket */}
            {isSearchActive && (
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <p className="text-[13px] text-[#4B5563]">
                  Menampilkan{' '}
                  <strong className="font-mono font-semibold text-[#111827] tabular-nums">
                    {visibleFiles.length}
                  </strong>{' '}
                  hasil untuk "{searchQuery}" pada{' '}
                  {searchScope === 'all' ? 'semua bucket' : activeBucket.name}
                </p>
                <div
                  role="group"
                  aria-label="Cakupan pencarian"
                  className="inline-flex self-start rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 sm:self-auto"
                >
                  <button
                    type="button"
                    onClick={() => setSearchScope('bucket')}
                    className={`whitespace-nowrap rounded-md px-3 py-1 text-[12px] font-medium transition-colors ${
                      searchScope === 'bucket'
                        ? 'bg-white text-[#111827] shadow-2xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Bucket ini
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchScope('all')}
                    className={`whitespace-nowrap rounded-md px-3 py-1 text-[12px] font-medium transition-colors ${
                      searchScope === 'all'
                        ? 'bg-white text-[#111827] shadow-2xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Semua bucket
                  </button>
                </div>
              </div>
            )}

            {/* Drag and Drop Zone */}
            {!isSearchActive && (
              <div
                data-testid="bucket-dropzone"
                className={`flex flex-col items-center justify-between gap-3 rounded-2xl border-2 border-dashed px-5 py-4 transition-all sm:flex-row ${
                  isDragging
                    ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-neutral-300 bg-white text-[#4B5563] hover:border-neutral-400'
                }`}
              >
                <div className="flex items-center gap-3.5 text-center sm:text-left">
                  <span
                    className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors sm:flex ${
                      isDragging ? 'bg-[#2563EB] text-white' : 'bg-[#EFF6FF] text-[#2563EB]'
                    }`}
                  >
                    <CloudUpload className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="text-[13px]">
                    <span className="block font-semibold text-[#111827]">
                      {isDragging
                        ? `Lepaskan file untuk mengunggah ke ${targetLocationLabel}`
                        : `Seret & lepaskan file ke sini untuk mengunggah ke ${targetLocationLabel}`}
                    </span>
                    <span className="mt-0.5 block text-[12px] text-[#6B7280]">
                      Format didukung: <span className="font-mono">PDF · DOCX · XLSX · JPG</span>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    uploadTargetOverrideRef.current = null;
                    fileInputRef.current?.click();
                  }}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-neutral-200 bg-[#F9FAFB] px-3.5 py-2 text-[12.5px] font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  Pilih dari komputer
                </button>
              </div>
            )}

            {/* Folders Grid + Document Table */}
            <FileTable
              folders={currentFolders}
              files={visibleFiles}
              searchQuery={searchQuery}
              isSearchActive={isSearchActive}
              searchScope={searchScope}
              onOpenFolder={(folderPath) => {
                setCurrentFolderPath(folderPath);
                setSearchQuery('');
              }}
              onDeleteFolder={(folder) =>
                setDeleteTarget({ type: 'folder', folder })
              }
              onDropFilesToFolder={(folderPath, droppedFiles) => {
                void handleUploadFiles(droppedFiles, activeBucket.id, folderPath);
              }}
              onMoveFileToFolder={(fileId, targetFolderPath) => {
                void handleMoveFileToFolder(fileId, targetFolderPath);
              }}
              onPreviewFile={(file) => setPreviewFile(file)}
              onDownloadFile={(file) => void handleDownloadFile(file)}
              onDeleteFile={(file) => setDeleteTarget({ type: 'file', file })}
              onNavigateToSearchLocation={(bucketId, folderPath) => {
                setActiveBucketId(bucketId);
                setCurrentFolderPath(folderPath);
                setSearchQuery('');
              }}
              onTriggerUpload={() => {
                uploadTargetOverrideRef.current = null;
                fileInputRef.current?.click();
              }}
              onClearSearch={() => setSearchQuery('')}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      <CreateBucketModal
        isOpen={isCreateBucketOpen}
        isSubmitting={isSubmitting}
        onClose={() => setIsCreateBucketOpen(false)}
        onSubmit={handleCreateBucket}
      />

      <CreateFolderModal
        isOpen={isCreateFolderOpen}
        isSubmitting={isSubmitting}
        targetPathLabel={targetLocationLabel}
        onClose={() => setIsCreateFolderOpen(false)}
        onSubmit={handleCreateFolder}
      />

      <ConfirmDeleteModal
        target={deleteTarget}
        isSubmitting={isSubmitting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      <PreviewFileModal
        file={previewFile}
        onDownloadFile={(file) => void handleDownloadFile(file)}
        onClose={() => setPreviewFile(null)}
      />
    </div>
  );
}
