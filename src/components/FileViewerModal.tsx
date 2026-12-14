import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { AttachmentType } from '../types/messaging';
import {
  dataUrlToBlob,
  decodeTextFromDataUrl,
  extractMimeFromDataUrl,
  formatBytes,
  inferAudioMime,
  inferVideoMime,
  isSafeAttachmentDataUrl,
  isTextReadableFile,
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
  const isSafeData = isSafeAttachmentDataUrl(attachmentData);

  const fileName = attachmentName || 'piece-jointe';
  const rawExtractedMime = extractMimeFromDataUrl(attachmentData).toLowerCase();
  const effectiveMime =
    attachmentType === 'audio'
      ? inferAudioMime(
          fileName,
          attachmentMime || rawExtractedMime
        )
      : attachmentType === 'video'
      ? inferVideoMime(
          fileName,
          attachmentMime || rawExtractedMime
        )
      : attachmentMime || rawExtractedMime;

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
      return decodeTextFromDataUrl(attachmentData);
    } catch {
      return null;
    }
  }, [attachmentData, effectiveMime, fileName, isSafeData]);

  // N'autoriser l'aperçu PDF intégré que si le contenu réel est bien application/pdf (jamais HTML/SVG renommé en .pdf)
  const isPdf = rawExtractedMime === 'application/pdf';
  const isVideo = effectiveMime.startsWith('video/');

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
            <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {fileName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{effectiveMime}</span>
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

          {attachmentType === 'file' && textPreview !== null && (
            <pre className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
              {textPreview}
            </pre>
          )}

          {attachmentType === 'file' &&
            !isPdf &&
            !isVideo &&
            textPreview === null && (
              <div className="mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                <FileText className="mx-auto h-10 w-10 text-teal-700 dark:text-teal-400" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {fileName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aperçu direct indisponible pour ce format ({effectiveMime}). Téléchargez le fichier pour l’ouvrir avec votre application dédiée.
                </p>
              </div>
            )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
