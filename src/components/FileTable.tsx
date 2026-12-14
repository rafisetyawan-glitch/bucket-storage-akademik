import { useState, type DragEvent } from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  GripVertical,
  Image as ImageIcon,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatBytes,
  formatShortDate,
  type FileItem,
  type FolderItem,
} from '../utils/storageRules';

interface FileTableProps {
  folders: FolderItem[];
  files: FileItem[];
  searchQuery: string;
  isSearchActive: boolean;
  searchScope: 'bucket' | 'all';
  onOpenFolder: (folderPath: string) => void;
  onDeleteFolder: (folder: FolderItem) => void;
  onDropFilesToFolder: (folderPath: string, droppedFiles: File[]) => void;
  onMoveFileToFolder: (fileId: string, targetFolderPath: string) => void;
  onPreviewFile: (file: FileItem) => void;
  onDownloadFile: (file: FileItem) => void;
  onDeleteFile: (file: FileItem) => void;
  onNavigateToSearchLocation: (bucketId: string, folderPath: string) => void;
  onTriggerUpload: () => void;
  onClearSearch: () => void;
}

export const INTERNAL_DRAG_MIME = 'application/x-bucket-file-id';

function renderFileBadgeIcon(extension: string) {
  if (extension === 'XLSX') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
        <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (extension === 'JPG') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
        <ImageIcon className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (extension === 'PDF') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
        <FileText className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]">
      <FileText className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}

export function FileTable({
  folders,
  files,
  searchQuery,
  isSearchActive,
  searchScope,
  onOpenFolder,
  onDeleteFolder,
  onDropFilesToFolder,
  onMoveFileToFolder,
  onPreviewFile,
  onDownloadFile,
  onDeleteFile,
  onNavigateToSearchLocation,
  onTriggerUpload,
  onClearSearch,
}: FileTableProps) {
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [draggingFileId, setDraggingFileId] = useState<string | null>(null);

  const isEmpty = folders.length === 0 && files.length === 0;

  if (isSearchActive && files.length === 0) {
    return (
      <div className="rounded-2xl border border-neutral-200/90 bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(0,0,0,0.025)]">
        <p className="text-[16px] font-semibold text-[#111827]">
          Tidak ada dokumen yang cocok dengan "{searchQuery}"
        </p>
        <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-[#6B7280]">
          {searchScope === 'bucket'
            ? 'Coba kata kunci lain atau ubah cakupan pencarian ke Semua bucket.'
            : 'Periksa kembali ejaan nama file atau unggah dokumen terlebih dahulu.'}
        </p>
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={onClearSearch}
            className="min-h-[40px] whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-4 py-2 text-[13px] font-medium text-[#111827] transition-colors hover:bg-neutral-50"
          >
            Atur Ulang Pencarian
          </button>
        </div>
      </div>
    );
  }

  if (!isSearchActive && isEmpty) {
    return (
      <div className="rounded-2xl border border-neutral-200/90 bg-white px-6 py-16 text-center shadow-[0_1px_2px_rgba(0,0,0,0.025)]">
        <p className="text-[16px] font-semibold text-[#111827]">
          Folder ini masih kosong
        </p>
        <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-[#6B7280]">
          Seret file PDF, DOCX, XLSX, atau JPG ke area unggah di atas atau pilih file dari komputer.
        </p>
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-neutral-200 bg-white px-4 py-2 text-[13px] font-medium text-[#111827] transition-colors hover:bg-neutral-50"
          >
            <Upload className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <span>Pilih File untuk Diunggah</span>
          </button>
        </div>
      </div>
    );
  }

  const handleFolderDragOver = (e: DragEvent<HTMLDivElement>, folderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const types = Array.from(e.dataTransfer.types || []);
    if (types.includes(INTERNAL_DRAG_MIME) || types.includes('Files')) {
      e.dataTransfer.dropEffect = types.includes(INTERNAL_DRAG_MIME) ? 'move' : 'copy';
      if (dragOverFolderId !== folderId) {
        setDragOverFolderId(folderId);
      }
    }
  };

  const handleFolderDrop = (e: DragEvent<HTMLDivElement>, folder: FolderItem) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolderId(null);

    const movedFileId = e.dataTransfer.getData(INTERNAL_DRAG_MIME);
    if (movedFileId) {
      onMoveFileToFolder(movedFileId, folder.path);
      return;
    }

    const droppedFiles = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    if (droppedFiles.length > 0) {
      onDropFilesToFolder(folder.path, droppedFiles);
    }
  };

  return (
    <div className="space-y-6">
      {/* Modern Folder Cards Grid (accepts both external file drops & internal file drags) */}
      {!isSearchActive && folders.length > 0 && (
        <section aria-label="Daftar folder">
          <h3 className="mb-3 text-[12.5px] font-medium text-[#6B7280]">
            Folder ({folders.length})
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {folders.map((folder) => {
              const isDropOver = dragOverFolderId === folder.id;
              return (
                <div
                  key={folder.id}
                  onDragEnter={(e) => handleFolderDragOver(e, folder.id)}
                  onDragOver={(e) => handleFolderDragOver(e, folder.id)}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDragOverFolderId((prev) => (prev === folder.id ? null : prev));
                    }
                  }}
                  onDrop={(e) => handleFolderDrop(e, folder)}
                  className={`group flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)] transition-all duration-150 ${
                    isDropOver
                      ? 'border-[#2563EB] bg-[#EFF6FF] ring-2 ring-[#2563EB]/25'
                      : 'border-neutral-200/90 bg-white hover:border-[#2563EB]/40 hover:shadow-[0_3px_10px_rgba(37,99,235,0.06)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenFolder(folder.path)}
                    aria-label={`Buka folder ${folder.name}`}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        isDropOver
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#EFF6FF] text-[#2563EB]'
                      }`}
                    >
                      <Folder className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-[#111827] group-hover:text-[#2563EB]">
                        {folder.name}
                      </span>
                      <span className="block text-[11.5px] text-[#6B7280]">
                        {isDropOver ? 'Lepaskan di sini' : formatShortDate(folder.createdAt)}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteFolder(folder)}
                    aria-label={`Hapus folder ${folder.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-red-50 hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Documents List / Table (rows draggable to folders or breadcrumb) */}
      {files.length > 0 && (
        <section aria-label="Daftar dokumen">
          {!isSearchActive && (
            <div className="mb-3 flex items-center justify-between gap-2 text-[12.5px] text-[#6B7280]">
              <h3 className="font-medium">Dokumen ({files.length})</h3>
              {folders.length > 0 && (
                <span className="hidden text-[12px] sm:inline">
                  Seret baris dokumen ke folder untuk memindahkan
                </span>
              )}
            </div>
          )}
          <div className="overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.025)]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-200/80 bg-neutral-50/70 text-[12px] font-medium text-[#6B7280]">
                    <th className="py-3 pl-4 pr-2 font-medium sm:pl-5 sm:pr-3">Nama Dokumen</th>
                    {isSearchActive && (
                      <th className="hidden py-3 px-3 font-medium sm:table-cell">Lokasi</th>
                    )}
                    <th className="hidden py-3 px-3 font-medium sm:table-cell">Format</th>
                    <th className="hidden py-3 px-3 text-right font-medium sm:table-cell">Ukuran</th>
                    <th className="hidden py-3 px-3 text-right font-medium lg:table-cell">
                      Diperbarui
                    </th>
                    <th className="py-3 pl-2 pr-4 text-right font-medium sm:pl-3 sm:pr-5">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-[13.5px]">
                  {files.map((file) => (
                    <tr
                      key={file.id}
                      draggable={!isSearchActive}
                      onDragStart={(e) => {
                        if (isSearchActive) return;
                        e.dataTransfer.setData(INTERNAL_DRAG_MIME, file.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggingFileId(file.id);
                      }}
                      onDragEnd={() => setDraggingFileId(null)}
                      className={`group transition-colors duration-100 hover:bg-neutral-50/80 ${
                        draggingFileId === file.id ? 'opacity-50' : ''
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 sm:pl-5 sm:pr-3">
                        <div className="flex min-w-0 items-center gap-1.5">
                          {!isSearchActive && (
                            <span
                              className="hidden shrink-0 cursor-grab text-neutral-300 group-hover:text-neutral-400 sm:inline-flex"
                              aria-hidden="true"
                            >
                              <GripVertical className="h-4 w-4" />
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            aria-label={`Lihat rincian ${file.name}`}
                            className="flex min-h-[36px] w-full min-w-0 items-center gap-3 text-left font-medium text-[#111827] transition-colors hover:text-[#2563EB] focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                          >
                            {renderFileBadgeIcon(file.extension)}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate max-w-[145px] sm:max-w-[340px] lg:max-w-[440px]">
                                {file.name}
                              </span>
                              <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-normal text-[#6B7280] tabular-nums sm:hidden">
                                <span className="font-mono">{file.extension}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{formatBytes(file.sizeBytes)}</span>
                              </span>
                            </span>
                          </button>
                        </div>
                      </td>
                      {isSearchActive && (
                        <td className="hidden py-2.5 px-3 sm:table-cell">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigateToSearchLocation(file.bucketId, file.folderPath)
                            }
                            className="inline-flex max-w-[240px] items-center gap-1 truncate text-[12.5px] text-[#4B5563] hover:text-[#2563EB] hover:underline"
                          >
                            <span>{file.bucketId}</span>
                            {file.folderPath && (
                              <>
                                <span aria-hidden="true">/</span>
                                <span className="truncate">{file.folderPath}</span>
                              </>
                            )}
                          </button>
                        </td>
                      )}
                      <td className="hidden py-2.5 px-3 font-mono text-[12px] text-[#6B7280] sm:table-cell">
                        {file.extension}
                      </td>
                      <td className="hidden py-2.5 px-3 text-right font-mono text-[12px] text-[#4B5563] tabular-nums whitespace-nowrap sm:table-cell">
                        {formatBytes(file.sizeBytes)}
                      </td>
                      <td className="hidden py-2.5 px-3 text-right text-[12.5px] text-[#6B7280] tabular-nums whitespace-nowrap lg:table-cell">
                        {formatShortDate(file.uploadedAt)}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right sm:pl-3 sm:pr-5">
                        <div className="inline-flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            aria-label={`Pratinjau ${file.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-neutral-100 hover:text-[#111827]"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadFile(file)}
                            aria-label={`Unduh ${file.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-neutral-100 hover:text-[#111827]"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteFile(file)}
                            aria-label={`Hapus file ${file.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-red-50 hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
