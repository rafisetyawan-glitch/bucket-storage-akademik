import { useState, type DragEvent } from 'react';
import { ArrowRight, CloudUpload, FolderOpen, HardDrive, Plus, Trash2 } from 'lucide-react';
import {
  computeBucketStats,
  formatBytes,
  type BucketItem,
  type FileItem,
  type FolderItem,
} from '../utils/storageRules';

interface BucketOverviewProps {
  buckets: BucketItem[];
  folders: FolderItem[];
  files: FileItem[];
  quickUploadBucketId: string;
  onChangeQuickUploadBucket: (bucketId: string) => void;
  onTriggerQuickUpload: () => void;
  onDropFilesToBucket: (bucketId: string, droppedFiles: File[]) => void;
  onSelectBucket: (bucketId: string) => void;
  onOpenCreateBucket: () => void;
  onDeleteBucket: (bucket: BucketItem, fileCount: number) => void;
}

function hasExternalFiles(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types || []).includes('Files');
}

export function BucketOverview({
  buckets,
  folders,
  files,
  quickUploadBucketId,
  onChangeQuickUploadBucket,
  onTriggerQuickUpload,
  onDropFilesToBucket,
  onSelectBucket,
  onOpenCreateBucket,
  onDeleteBucket,
}: BucketOverviewProps) {
  const totalBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
  const [hoveredBucketId, setHoveredBucketId] = useState<string | null>(null);
  const [isQuickDropActive, setIsQuickDropActive] = useState(false);

  const handleQuickDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsQuickDropActive(false);
    const dropped = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (dropped.length > 0 && quickUploadBucketId) {
      onDropFilesToBucket(quickUploadBucketId, dropped);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-[#111827] sm:text-[26px]">
            Penyimpanan Cloud Akademik
          </h2>
          <p className="mt-1 text-[14px] text-[#6B7280]">
            Pilih bucket untuk mengelola folder, atau seret file langsung ke area unggah maupun kartu bucket.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-[13px] text-[#6B7280] tabular-nums">
          <span className="font-medium text-[#111827]">{buckets.length} bucket</span>
          <span aria-hidden="true">·</span>
          <span>{files.length} dokumen</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[12.5px] text-[#111827]">{formatBytes(totalBytes)}</span>
        </div>
      </div>

      {/* Prominent Quick Drag & Drop Zone right on Home View */}
      {buckets.length > 0 && (
        <div
          data-testid="overview-dropzone"
          onDragEnter={(e) => {
            if (hasExternalFiles(e.dataTransfer)) {
              e.preventDefault();
              setIsQuickDropActive(true);
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (!isQuickDropActive) setIsQuickDropActive(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsQuickDropActive(false);
            }
          }}
          onDrop={handleQuickDrop}
          className={`flex flex-col justify-between gap-3 rounded-2xl border-2 border-dashed px-5 py-4 transition-all duration-150 sm:flex-row sm:items-center ${
            isQuickDropActive
              ? 'border-[#2563EB] bg-[#EFF6FF] text-[#1D4ED8]'
              : 'border-neutral-300 bg-white text-[#4B5563] hover:border-neutral-400'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                isQuickDropActive
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#EFF6FF] text-[#2563EB]'
              }`}
            >
              <CloudUpload className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[#111827]">
                {isQuickDropActive
                  ? `Lepaskan file untuk diunggah ke ${quickUploadBucketId}`
                  : 'Seret & lepaskan file ke sini untuk unggah cepat'}
              </p>
              <p className="mt-0.5 text-[12px] text-[#6B7280]">
                Format didukung: <span className="font-mono">PDF, DOCX, XLSX, JPG</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="quick-upload-bucket" className="text-[12.5px] text-[#6B7280]">
              Tujuan:
            </label>
            <select
              id="quick-upload-bucket"
              value={quickUploadBucketId}
              onChange={(e) => onChangeQuickUploadBucket(e.target.value)}
              className="h-[36px] rounded-lg border border-neutral-200 bg-[#F9FAFB] px-2.5 text-[12.5px] font-medium text-[#111827] focus:border-[#2563EB] focus:outline-none"
            >
              {buckets.map((bucket) => (
                <option key={bucket.id} value={bucket.id}>
                  {bucket.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onTriggerQuickUpload}
              className="inline-flex min-h-[36px] items-center whitespace-nowrap rounded-lg bg-[#111827] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-neutral-800"
            >
              Pilih File
            </button>
          </div>
        </div>
      )}

      {buckets.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <p className="text-[16px] font-semibold text-[#111827]">
            Belum ada bucket penyimpanan
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-[#6B7280]">
            Buat bucket pertama Anda untuk mulai mengorganisasikan data mahasiswa, dokumen dosen, materi kuliah, dan arsip.
          </p>
          <button
            type="button"
            onClick={onOpenCreateBucket}
            className="mt-5 inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#111827] px-4 py-2 text-[13px] font-medium text-white hover:bg-neutral-800"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Buat Bucket Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {buckets.map((bucket) => {
            const stats = computeBucketStats(bucket.id, files);
            const folderCount = folders.filter((f) => f.bucketId === bucket.id).length;
            const isDropTarget = hoveredBucketId === bucket.id;

            return (
              <div
                key={bucket.id}
                onDragEnter={(e) => {
                  if (hasExternalFiles(e.dataTransfer)) {
                    e.preventDefault();
                    e.stopPropagation();
                    setHoveredBucketId(bucket.id);
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'copy';
                  if (hoveredBucketId !== bucket.id) setHoveredBucketId(bucket.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setHoveredBucketId((prev) => (prev === bucket.id ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setHoveredBucketId(null);
                  const dropped = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                  if (dropped.length > 0) {
                    onDropFilesToBucket(bucket.id, dropped);
                  }
                }}
                className={`group relative flex flex-col justify-between rounded-2xl border p-5 shadow-[0_1px_2px_rgba(0,0,0,0.025)] transition-all duration-150 ${
                  isDropTarget
                    ? 'border-[#2563EB] bg-[#EFF6FF]/60 ring-2 ring-[#2563EB]/25'
                    : 'border-neutral-200/90 bg-white hover:border-neutral-300 hover:shadow-[0_6px_18px_rgba(17,24,39,0.05)]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                        isDropTarget
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#EFF6FF] text-[#2563EB]'
                      }`}
                    >
                      <HardDrive className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteBucket(bucket, stats.fileCount)}
                      aria-label={`Hapus bucket ${bucket.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-red-50 hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectBucket(bucket.id)}
                    aria-label={`Buka bucket ${bucket.name}`}
                    className="mt-4 block w-full text-left focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                  >
                    <h3 className="flex items-center justify-between gap-2 text-[16px] font-semibold tracking-[-0.01em] text-[#111827] group-hover:text-[#2563EB]">
                      <span className="truncate">{bucket.name}</span>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-neutral-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#2563EB]"
                        aria-hidden="true"
                      />
                    </h3>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[#6B7280]">
                      {isDropTarget
                        ? `Lepaskan file untuk mengunggah ke ${bucket.name}`
                        : bucket.description}
                    </p>
                  </button>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-neutral-100 pt-3.5 text-[12px] text-[#6B7280] tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <FolderOpen className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
                    <span>{folderCount} folder</span>
                    <span aria-hidden="true">·</span>
                    <span>{stats.fileCount} file</span>
                  </span>
                  <span className="font-mono text-[12px] font-medium text-[#111827]">
                    {formatBytes(stats.totalBytes)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
