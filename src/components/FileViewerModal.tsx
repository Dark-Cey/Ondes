import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  Presentation,
  Table,
  X,
} from 'lucide-react';
import type { AttachmentType } from '../types/messaging';
import {
  dataUrlToBlob,
  decodeTextFromDataUrl,
  extractMimeFromDataUrl,
  formatBytes,
  inferAudioMime,
  inferDocumentMeta,
  inferVideoMime,
  inspectZipArchiveEntries,
  isDelimitedSpreadsheetFile,
  isSafeAttachmentDataUrl,
  isTextReadableFile,
  parseDelimitedTable,
} from '../utils/fileHelpers';
import { AudioMessagePlayer } from './AudioMessagePlayer';

interface FileViewerModalProps {
  attachmentType: AttachmentType;
  attachmentData: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  onClose: () => void;
}

export const FileViewerModal: React.FC<FileViewerModalProps> = ({
  attachmentType,
  attachmentData,
  attachmentName,
  attachmentMime,
  attachmentSize,
  onClose,
}) => {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [tableRawMode, setTableRawMode] = useState(false);
  const isSafeData = isSafeAttachmentDataUrl(attachmentData);

  const fileName = attachmentName || 'piece-jointe';
  const rawExtractedMime = extractMimeFromDataUrl(attachmentData).toLowerCase();
  const docMeta = inferDocumentMeta(
    fileName,
    attachmentMime || rawExtractedMime
  );
  const effectiveMime =
    attachmentType === 'audio'
      ? inferAudioMime(fileName, attachmentMime || rawExtractedMime)
      : attachmentType === 'video'
      ? inferVideoMime(fileName, attachmentMime || rawExtractedMime)
      : docMeta.mime;

  useEffect(() => {
    if (!isSafeData) {
      setBlobUrl('');
      return undefined;
    }
    try {
      const safeMimeForBlob =
        rawExtractedMime === 'application/pdf'
          ? 'application/pdf'
          : effectiveMime;
      const blob = dataUrlToBlob(attachmentData, safeMimeForBlob);
      const url = URL.createObjectURL(blob);
      setBlobUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    } catch {
      setBlobUrl('');
      return undefined;
    }
  }, [attachmentData, effectiveMime, isSafeData, rawExtractedMime]);

  const textPreview = useMemo(() => {
    if (!isSafeData || !isTextReadableFile(effectiveMime, fileName)) return null;
    try {
      const decoded = decodeTextFromDataUrl(attachmentData);
      if (docMeta.ext === 'json') {
        try {
          return JSON.stringify(JSON.parse(decoded), null, 2);
        } catch {
          return decoded;
        }
      }
      return decoded;
    } catch {
      return null;
    }
  }, [attachmentData, docMeta.ext, effectiveMime, fileName, isSafeData]);

  const parsedTable = useMemo(() => {
    if (
      !isSafeData ||
      textPreview === null ||
      !isDelimitedSpreadsheetFile(effectiveMime, fileName)
    ) {
      return null;
    }
    const isTsv =
      docMeta.ext === 'tsv' || effectiveMime === 'text/tab-separated-values';
    return parseDelimitedTable(textPreview, isTsv);
  }, [docMeta.ext, effectiveMime, fileName, isSafeData, textPreview]);

  const isZipArchive =
    attachmentType === 'file' &&
    (docMeta.ext === 'zip' ||
      effectiveMime === 'application/zip' ||
      effectiveMime === 'application/x-zip-compressed');

  const zipEntries = useMemo(() => {
    if (!isSafeData || !isZipArchive) return null;
    return inspectZipArchiveEntries(attachmentData);
  }, [attachmentData, isSafeData, isZipArchive]);

  // N'autoriser l'aperçu PDF intégré que si le contenu réel est bien application/pdf (jamais HTML/SVG renommé en .pdf)
  const isPdf = rawExtractedMime === 'application/pdf';
  const isVideo = effectiveMime.startsWith('video/');

  const CategoryIcon =
    docMeta.category === 'sheet'
      ? FileSpreadsheet
      : docMeta.category === 'archive'
      ? FileArchive
      : docMeta.category === 'slide'
      ? Presentation
      : FileText;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="flex w-full max-w-3xl max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pb-safe shadow-2xl"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              {attachmentType === 'file' && (
                <span
                  className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${docMeta.badgeClass}`}
                >
                  {docMeta.badge}
                </span>
              )}
              <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {fileName}
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
              <span>{attachmentType === 'file' ? docMeta.categoryLabel : effectiveMime}</span>
              {attachmentSize ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{formatBytes(attachmentSize)}</span>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isSafeData && blobUrl && (
              <a
                href={blobUrl}
                download={fileName}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                <span>Télécharger</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 dark:bg-slate-950">
          {!isSafeData ? (
            <div className="mx-auto max-w-md rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
              <FileText className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Fichier bloqué par sécurité
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ce format de fichier n’est pas autorisé à s’ouvrir dans l’application.
              </p>
            </div>
          ) : (
            <>
              {attachmentType === 'image' && (
                <div className="flex items-center justify-center">
                  <img
                    src={blobUrl || attachmentData}
                    alt={fileName}
                    referrerPolicy="no-referrer"
                    className="max-h-[70dvh] w-auto rounded-xl object-contain"
                  />
                </div>
              )}

              {attachmentType === 'audio' && (
                <div className="mx-auto max-w-md space-y-3">
                  <AudioMessagePlayer
                    dataUrl={attachmentData}
                    fileName={fileName}
                    mimeType={effectiveMime}
                    variant="incoming"
                    autoPlay
                    showHeader={false}
                  />
                </div>
              )}

              {attachmentType === 'file' && isPdf && blobUrl && (
                <div className="h-[68dvh] w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white">
                  <iframe
                    src={blobUrl}
                    title={fileName}
                    sandbox=""
                    className="h-full w-full"
                  />
                </div>
              )}

              {(attachmentType === 'video' || (attachmentType === 'file' && isVideo)) &&
                (blobUrl || attachmentData) && (
                  <div className="flex items-center justify-center">
                    <video
                      controls
                      playsInline
                      autoPlay
                      src={blobUrl || attachmentData}
                      className="max-h-[68dvh] w-full rounded-xl bg-black"
                    />
                  </div>
                )}

              {attachmentType === 'file' && parsedTable && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                      {parsedTable.totalRows} ligne{parsedTable.totalRows > 1 ? 's' : ''} ·{' '}
                      {parsedTable.headers.length} colonne{parsedTable.headers.length > 1 ? 's' : ''}
                      {parsedTable.truncated ? ' (aperçu des 200 premières)' : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => setTableRawMode((v) => !v)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Table className="h-3.5 w-3.5" />
                      <span>{tableRawMode ? 'Vue tableau' : 'Texte brut'}</span>
                    </button>
                  </div>

                  {!tableRawMode ? (
                    <div className="max-h-[60dvh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                      <table className="min-w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-100 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="px-3 py-2 font-mono text-[10px] text-slate-400 border-r border-slate-200/70 dark:border-slate-800 w-10 text-center">
                              #
                            </th>
                            {parsedTable.headers.map((head, idx) => (
                              <th
                                key={idx}
                                className="px-3 py-2 font-semibold whitespace-nowrap border-r border-slate-200/70 dark:border-slate-800 last:border-r-0"
                              >
                                {head || `Col ${idx + 1}`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-slate-800 dark:text-slate-200">
                          {parsedTable.rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-950/60"
                            >
                              <td className="px-3 py-1.5 font-mono text-[10px] text-slate-400 border-r border-slate-100 dark:border-slate-800 text-center tabular-nums">
                                {rIdx + 1}
                              </td>
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate border-r border-slate-100 dark:border-slate-800 last:border-r-0"
                                  title={cell}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <pre className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                      {textPreview}
                    </pre>
                  )}
                </div>
              )}

              {attachmentType === 'file' && !parsedTable && textPreview !== null && (
                <pre className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                  {textPreview}
                </pre>
              )}

              {attachmentType === 'file' && isZipArchive && zipEntries !== null && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <FileArchive className="h-4 w-4 shrink-0" />
                      <span>
                        Contenu de l’archive ZIP ({zipEntries.length} élément
                        {zipEntries.length > 1 ? 's' : ''})
                      </span>
                    </div>
                  </div>
                  <div className="max-h-[58dvh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                    {zipEntries.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        Archive ZIP vide.
                      </p>
                    ) : (
                      zipEntries.map((entry, idx) => (
                        <div
                          key={`${entry.name}-${idx}`}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {entry.isDir ? (
                              <Folder className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                            )}
                            <span className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">
                              {entry.name}
                            </span>
                          </div>
                          {!entry.isDir && (
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatBytes(entry.uncompressedSize)}
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {attachmentType === 'file' &&
                !isPdf &&
                !isVideo &&
                textPreview === null &&
                !(isZipArchive && zipEntries !== null) && (
                  <div className="mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                    <div
                      className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${docMeta.iconBgClass}`}
                    >
                      <CategoryIcon className="h-7 w-7" />
                    </div>
                    <div className="space-y-1">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide ${docMeta.badgeClass}`}
                      >
                        {docMeta.badge} · {docMeta.categoryLabel}
                      </span>
                      <p className="pt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                        {fileName}
                      </p>
                      {attachmentSize ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatBytes(attachmentSize)}
                        </p>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Téléchargez ce fichier pour l’ouvrir avec votre application dédiée (Word, Excel, PowerPoint, WinRAR/7-Zip, lecteur ePub…).
                    </p>
                    {blobUrl && (
                      <a
                        href={blobUrl}
                        download={fileName}
                        className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                      >
                        <Download className="h-4 w-4" />
                        <span>Télécharger {fileName}</span>
                      </a>
                    )}
                  </div>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
