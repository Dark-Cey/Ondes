import React, { useState } from 'react';
import { Radio, X, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import type { Contact, MessageCapsulePayload, UserProfile } from '../types/messaging';
import {
  acceptP2POffer,
  createP2POffer,
  finalizeP2PAnswer,
} from '../utils/webrtc';
import { decodeCapsule } from '../utils/capsule';
import { QRCodeView } from './QRCodeView';

interface P2PConnectModalProps {
  profile: UserProfile;
  contact: Contact;
  isConnected: boolean;
  onConnected: (
    pc: RTCPeerConnection,
    channel: RTCDataChannel,
    peerCode: string
  ) => void;
  onIncomingP2PMessage: (payload: MessageCapsulePayload) => void;
  onClose: () => void;
}

export const P2PConnectModal: React.FC<P2PConnectModalProps> = ({
  profile,
  contact,
  isConnected,
  onConnected,
  onIncomingP2PMessage,
  onClose,
}) => {
  const [role, setRole] = useState<'host' | 'guest'>('host');
  const [offerCode, setOfferCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [pastedInput, setPastedInput] = useState('');
  const [pendingPc, setPendingPc] = useState<RTCPeerConnection | null>(null);
  const [pendingChannel, setPendingChannel] = useState<RTCDataChannel | null>(
    null
  );
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleGenerateOffer = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const { pc, channel, offerCapsule } = await createP2POffer(
        profile.code,
        profile.name,
        onIncomingP2PMessage,
        (state) => {
          if (state === 'connected') {
            setStatusMsg('Tunnel P2P local établi sans internet.');
            onConnected(pc, channel, contact.code);
          }
        }
      );
      channel.onopen = () => {
        setStatusMsg('Canal P2P actif.');
        onConnected(pc, channel, contact.code);
      };
      setPendingPc(pc);
      setPendingChannel(channel);
      setOfferCode(offerCapsule);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la création de l’invitation P2P.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFinalizeWithAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPc || !pendingChannel) return;
    setErrorMsg('');
    try {
      const decoded = decodeCapsule(pastedInput);
      if (decoded.type !== 'p2p' || decoded.data.kind !== 'answer') {
        throw new Error('Collez ou scannez un code réponse commençant par ONDESA1:');
      }
      await finalizeP2PAnswer(pendingPc, decoded.data);
      setStatusMsg('Connexion en cours sur le réseau local...');
      if (pendingChannel.readyState === 'open') {
        onConnected(pendingPc, pendingChannel, decoded.data.senderCode);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Réponse invalide.');
    }
  };

  const handleAcceptOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    try {
      const decoded = decodeCapsule(pastedInput);
      if (decoded.type !== 'p2p' || decoded.data.kind !== 'offer') {
        throw new Error('Collez un code invitation commençant par ONDESP1:');
      }
      const { pc, answerCapsule } = await acceptP2POffer(
        decoded.data,
        profile.code,
        profile.name,
        onIncomingP2PMessage,
        (ch) => {
          setStatusMsg('Tunnel P2P local établi sans internet.');
          onConnected(pc, ch, decoded.data.senderCode);
        },
        (state) => {
          if (state === 'connected') {
            setStatusMsg('Connecté en P2P.');
          }
        }
      );
      setPendingPc(pc);
      setAnswerCode(answerCapsule);
      setStatusMsg('Réponse générée. Transmettez ce QR à votre correspondant.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Offre P2P invalide.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Liaison P2P locale avec {contact.name}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Échange direct WebRTC sur même Wi-Fi ou partage de connexion, sans serveur ni internet.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isConnected && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 p-3 text-xs font-medium text-teal-800 dark:text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Liaison P2P active avec {contact.name}. Vos messages partent en direct.</span>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => {
              setRole('host');
              setErrorMsg('');
            }}
            className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              role === 'host'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            1. Créer une invitation
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('guest');
              setErrorMsg('');
            }}
            className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              role === 'guest'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            2. Rejoindre une invitation
          </button>
        </div>

        {role === 'host' ? (
          <div className="mt-5 space-y-5">
            {!offerCode ? (
              <button
                type="button"
                onClick={handleGenerateOffer}
                disabled={busy}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
              >
                <span>{busy ? 'Préparation locale...' : 'Générer le QR d’invitation'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <QRCodeView value={offerCode} label="Invitation P2P Ondes" />
                <form onSubmit={handleFinalizeWithAnswer} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <label
                    htmlFor="p2p-answer-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Étape finale : collez le code réponse reçu (ONDESA1:…)
                  </label>
                  <textarea
                    id="p2p-answer-input"
                    rows={2}
                    value={pastedInput}
                    onChange={(e) => setPastedInput(e.target.value)}
                    placeholder="ONDESA1:..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!pastedInput.trim()}
                    className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 py-2.5 text-sm font-medium text-white dark:text-slate-900 disabled:opacity-40"
                  >
                    Activer le tunnel P2P
                  </button>
                </form>
              </>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {!answerCode ? (
              <form onSubmit={handleAcceptOffer} className="space-y-3">
                <label
                  htmlFor="p2p-offer-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Collez le code d’invitation de l’autre appareil (ONDESP1:…)
                </label>
                <textarea
                  id="p2p-offer-input"
                  rows={3}
                  value={pastedInput}
                  onChange={(e) => setPastedInput(e.target.value)}
                  placeholder="ONDESP1:..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !pastedInput.trim()}
                  className="w-full min-h-[44px] rounded-xl bg-teal-700 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-40"
                >
                  {busy ? 'Génération...' : 'Générer la réponse P2P'}
                </button>
              </form>
            ) : (
              <QRCodeView value={answerCode} label="Réponse P2P Ondes" />
            )}
          </div>
        )}

        {statusMsg && (
          <p className="mt-4 text-xs font-medium text-teal-700 dark:text-teal-400">
            {statusMsg}
          </p>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
};
