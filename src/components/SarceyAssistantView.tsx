import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  Copy,
  Crown,
  QrCode,
  RotateCcw,
  Send,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/messaging';

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source: 'local' | 'online';
  createdAt: number;
}

interface SarceyAssistantViewProps {
  profile: UserProfile | null;
  pendingCount: number;
  isOnline: boolean;
  isPremiumCertified?: boolean;
  onOpenPremium?: () => void;
  onOpenScanner?: () => void;
  onClose?: () => void;
}

const QUICK_PROMPTS = [
  'Enregistrer un contact dans le Répertoire OND',
  'Messages éphémères (1j, 7j, 30j)',
  'Rechercher un mot dans une discussion',
  'Groupes & appels groupés (Premium)',
  'Activer mon badge certifié',
  'Message protégé par phrase secrète ?',
  'Connexion +242 ou e-mail',
  'Envoyer sans internet par QR',
  'Synchroniser plusieurs appareils',
];

function renderInlineFormatting(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, partIdx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={partIdx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={partIdx}
          className="rounded bg-slate-100 dark:bg-slate-800 px-1 py-0.5 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={partIdx}>{part}</React.Fragment>;
  });
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    const bulletMatch = line.match(/^\s*[-*•]\s+(.+)$/);
    let content: React.ReactNode;
    if (headingMatch) {
      content = (
        <span className="font-semibold text-slate-900 dark:text-white">
          {renderInlineFormatting(headingMatch[1])}
        </span>
      );
    } else if (bulletMatch) {
      content = (
        <span className="inline-flex items-start gap-1.5">
          <span aria-hidden="true" className="select-none">•</span>
          <span>{renderInlineFormatting(bulletMatch[1])}</span>
        </span>
      );
    } else {
      content = renderInlineFormatting(line);
    }
    return (
      <React.Fragment key={lineIdx}>
        {content}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function normalizeForScript(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .trim();
}

function getOfflineGuideReply(
  question: string,
  profile: UserProfile | null,
  pendingCount: number,
  isPremiumCertified?: boolean
): string {
  const q = question.toLowerCase();
  const norm = normalizeForScript(question);
  const words = norm.replace(/[^a-z0-9+-\s]/g, ' ').split(/\s+/).filter(Boolean);
  const hasWord = (...candidates: string[]) =>
    candidates.some((w) => words.includes(w));

  const userFirstName =
    profile?.name && profile.name !== 'Mon appareil' ? ` **${profile.name}**` : '';

  const isGreeting =
    hasWord(
      'bonjour',
      'bjr',
      'bonsoir',
      'bsr',
      'salut',
      'slt',
      'coucou',
      'cc',
      'hello',
      'hi',
      'hey',
      'yo',
      'wesh',
      'bonjoir'
    ) ||
    /\bbon\s+jour\b/.test(norm) ||
    /\bbon\s+soir\b/.test(norm);

  const isHowAreYou =
    /\b(ca va|comment ca va|comment vas[- ]tu|comment tu vas|tu vas bien|vous allez bien|cv)\b/.test(
      norm
    );

  const isThanks = hasWord('merci', 'mrc', 'thanks', 'thank', 'remercie');
  const isGoodbye =
    hasWord('bye', 'ciao', 'tchao', 'adieu') ||
    /\b(au revoir|a bientot|a plus|bonne nuit|bonne journee|bonne soiree)\b/.test(
      norm
    );
  const isIdentityQuestion =
    /\b(qui es[- ]tu|tu es qui|t es qui|c est quoi sarcey|comment tu t appelles|ton nom|tu fais quoi|que fais[- ]tu)\b/.test(
      norm
    );

  let featureAnswer: string | null = null;

  if (q.includes('groupe') || q.includes('groupé')) {
    featureAnswer = `Les **groupes de chat** et les **appels audio/vidéo groupés** sont réservés aux comptes **certifiés Ondes Premium** :\n1. Une fois votre compte certifié (${
      isPremiumCertified ? 'déjà actif sur votre compte !' : 'via le bouton **Premium**'
    }), touchez l’icône **Nouveau groupe** en haut de vos discussions.\n2. Sélectionnez vos contacts et ouvrez la conversation de groupe pour écrire ou lancer un appel audio/vidéo groupé.\n3. Les membres que vous invitez peuvent rejoindre l’appel même s’ils ne sont pas encore certifiés.`;
  } else if (
    q.includes('premium') ||
    q.includes('badge') ||
    q.includes('certif') ||
    q.includes('1500') ||
    q.includes('money') ||
    norm.includes('theme')
  ) {
    featureAnswer = `**Ondes Premium** affiche un badge bleu certifié à côté de votre nom et débloque les **groupes**, les **appels groupés** et **6 thèmes personnalisés** :\n1. Touchez **Premium** sous votre profil.\n2. Si vous avez un code d’activation réservé, saisissez-le directement.\n3. Sinon, réglez **1 500 FCFA/mois** via Mobile Money au **+242 06 428 33 08** puis envoyez votre numéro et référence de transaction pour validation.`;
  } else if (
    q.includes('phrase secrète') ||
    q.includes('déchiffr') ||
    q.includes('protégé') ||
    q.includes('chiffr') ||
    q.includes('aes')
  ) {
    featureAnswer = `Si un message affiche **« Message protégé par phrase secrète »**, cela signifie que l’expéditeur a configuré un mot de passe partagé sur votre fiche contact :\n1. Demandez-lui cette phrase secrète pour débloquer l’ancien message.\n2. Pour que les prochains messages soient lisibles directement, l’expéditeur peut ouvrir votre fiche contact, toucher **Désactiver** dans *Chiffrement par phrase secrète* puis enregistrer.\n3. Par défaut sur Ondes, cette option est désactivée pour éviter tout blocage involontaire.`;
  } else if (
    q.includes('242') ||
    q.includes('congo') ||
    q.includes('inscri') ||
    q.includes('connexion') ||
    q.includes('e-mail') ||
    q.includes('email') ||
    q.includes('téléphone') ||
    norm.includes('telephone') ||
    norm.includes('mot de passe')
  ) {
    featureAnswer = `La connexion fonctionne immédiatement avec trois méthodes :\n1. **Google** en un clic.\n2. **Par e-mail** avec votre adresse et mot de passe.\n3. **Par téléphone (+242)** : choisissez *Congo (+242)*, saisissez votre numéro (ex. **06 123 45 67**) et votre mot de passe pour vous inscrire ou vous connecter sans attendre de SMS.`;
  } else if (norm.includes('repertoire') || norm.includes('annuaire')) {
    featureAnswer = `L’onglet **Répertoire** sert à enregistrer tous vos contacts Ondes :\n1. Ouvrez **Répertoire** puis saisissez le nom et le code **OND-XXXX** de votre correspondant (ou scannez son QR).\n2. Une fois enregistrés, vos contacts OND apparaissent directement dans l’écran **Chats** pour démarrer une discussion en un clic.`;
  } else if (q.includes('short') || q.includes('tiktok')) {
    featureAnswer = `Dans l’onglet **Shorts**, vous pouvez :\n1. Coller un lien TikTok (*tiktok.com* ou *vm.tiktok.com*) via **Ajouter TikTok** (internet requis).\n2. Importer vos propres vidéos courtes (.mp4, .webm) via **Vidéo locale** pour les lire même hors ligne.\n3. Partager n’importe quel Short dans une discussion ou en QR code (**ONDESH1:**).`;
  } else if (q.includes('statut') || q.includes('24h') || q.includes('story')) {
    featureAnswer = `Pour publier ou actualiser un statut valable 24 heures :\n1. Touchez **Mon statut** dans le bandeau *Statuts 24h* au-dessus de vos contacts (avec texte, photo ou mémo vocal, et possibilité d’aimer avec le cœur).\n2. En cas de décalage entre appareils, touchez **Actualiser** dans la barre du haut ou sur le bandeau des statuts.`;
  } else if (
    q.includes('synchro') ||
    q.includes('appareil') ||
    q.includes('compte') ||
    q.includes('multi') ||
    norm.includes('actualis') ||
    norm.includes('rafraich')
  ) {
    featureAnswer = `Pour utiliser et synchroniser votre compte sur plusieurs appareils :\n1. Ouvrez **Mon profil** puis l’onglet **Multi-appareils** pour afficher votre QR de liaison (**ONDESYNC1:**) et votre clé secrète.\n2. Sur le second appareil, scannez ce QR via **Scanner QR** (ou saisissez le code **${
      profile?.code ?? 'OND-XXXX'
    }** et la clé).\n3. Utilisez le bouton **Actualiser** en haut pour forcer la mise à jour immédiate des messages, contacts et statuts.`;
  } else if (
    q.includes('fichier') ||
    q.includes('audio') ||
    q.includes('vocal') ||
    q.includes('pdf') ||
    q.includes('document') ||
    q.includes('dessin')
  ) {
    featureAnswer = `Pour envoyer et lire des fichiers, dessins ou vocaux :\n1. Dans une discussion, utilisez le **Trombone** (PDF, texte, audio, vidéo jusqu’à 6 Mo), l’**Image**, le **Dessin express** ou le **Micro**.\n2. Les mémos vocaux se lisent directement dans la bulle (avec effets de voix et vitesse 1× / 1.5× / 2×) et les documents disposent d’un bouton **Lire**.`;
  } else if (
    q.includes('contact') ||
    q.includes('ajout') ||
    q.includes('ond-')
  ) {
    featureAnswer = `Pour ajouter un contact Ondes :\n1. Ouvrez **Répertoire** ou touchez **+** à droite de la recherche dans **Chats**.\n2. Entrez son nom et son code Ondes (ex. **OND-7C2E**) ou scannez sa carte QR.\n3. Votre propre identifiant est **${
      profile?.code ?? 'visible dans Mon profil'
    }**.`;
  } else if (
    q.includes('qr') ||
    q.includes('optique') ||
    q.includes('caméra') ||
    norm.includes('scanner')
  ) {
    featureAnswer = `La **capsule QR** permet d’envoyer un message sans internet :\n1. Écrivez votre message dans une discussion puis touchez **En QR**.\n2. Le destinataire ouvre **Scanner QR** et filme votre écran.\n3. Le message s’ajoute aussitôt dans sa conversation.`;
  } else if (q.includes('p2p') || q.includes('webrtc') || q.includes('wi-fi') || q.includes('wifi')) {
    featureAnswer = `Le **tunnel P2P local** relie deux appareils sur le même Wi-Fi ou partage de connexion, même sans internet :\n1. Touchez **P2P local** dans la discussion.\n2. L’un crée l’invitation QR (**ONDESP1:**), l’autre scanne et renvoie la réponse (**ONDESA1:**).\n3. Les messages et fichiers circulent ensuite en direct.`;
  } else if (q.includes('appel') || q.includes('vidéo') || q.includes('video')) {
    featureAnswer = `Pour appeler un contact :\n1. Ouvrez sa discussion puis touchez l’icône **Téléphone** (audio) ou **Caméra** (vidéo).\n2. Pour un **appel groupé**, ouvrez une discussion de groupe (réservé aux comptes certifiés Premium pour lancer l’appel).`;
  } else if (
    q.includes('notif') ||
    q.includes('accus') ||
    q.includes('reçu') ||
    q.includes('recu')
  ) {
    featureAnswer = `Pour recevoir les notifications d’appels et d’accusés de réception :\n1. Touchez l’icône **Cloche** en haut de votre liste de discussions pour autoriser les notifications.\n2. Dès que le destinataire reçoit votre message, le statut passe à **Reçu par le destinataire**.`;
  } else if (q.includes('install') || q.includes('télécharg') || norm.includes('telecharg')) {
    featureAnswer = `Pour installer Ondes sur Android, iPhone, Windows ou Mac :\nTouchez le grand bouton **Installer l’app Ondes** affiché en haut de la barre latérale (ou dans *Mon profil*).`;
  } else if (
    q.includes('file') ||
    q.includes('attente') ||
    q.includes('hors ligne') ||
    q.includes('avion')
  ) {
    featureAnswer = `Vous avez actuellement **${pendingCount} message${
      pendingCount > 1 ? 's' : ''
    }** en file d’attente.\nLorsque vous écrivez hors ligne, chaque message est enregistré dans l’onglet **File** et part automatiquement dès le retour d’internet.`;
  } else if (
    norm.includes('rencontre') ||
    norm.includes('invit') ||
    norm.includes('trouver')
  ) {
    featureAnswer = `L’espace **Ondes Rencontre** réunit tous les utilisateurs Ondes au même endroit :\n1. Ouvrez l’onglet **Rencontre**.\n2. Recherchez n’importe quel membre par son **nom** ou son identifiant **OND-XXXX**, puis touchez **Inviter**.\n3. Dès qu’il accepte l’invitation, vous êtes **ajoutés automatiquement dans le Répertoire** l’un de l’autre.`;
  } else if (
    norm.includes('ephemer') ||
    norm.includes('auto-destruct') ||
    norm.includes('autodestruct') ||
    norm.includes('disparait') ||
    norm.includes('1j') ||
    norm.includes('7j') ||
    norm.includes('30j')
  ) {
    featureAnswer = `Vous pouvez activer les **messages éphémères** directement dans la barre d’envoi d’une discussion :\n1. Touchez l’icône **Horloge / Sablier** près du champ texte.\n2. Choisissez la durée souhaitée : **30 secondes**, **1 jour**, **7 jours** ou **30 jours**.\n3. Chaque message envoyé avec cette option disparaît automatiquement à la fin du délai choisi.`;
  } else if (
    norm.includes('recherch') ||
    norm.includes('chercher un mot') ||
    norm.includes('retrouver') ||
    norm.includes('scroller') ||
    norm.includes('descendre')
  ) {
    featureAnswer = `Pour retrouver un message ou revenir en bas d’une longue discussion :\n1. Touchez l’icône **Loupe (Rechercher)** dans l’en-tête de la conversation puis tapez un mot pour naviguer d’un résultat à l’autre.\n2. Des **séparateurs de date** (*Aujourd’hui*, *Hier*…) indiquent chaque changement de jour.\n3. Si vous remontez loin dans l’historique, un bouton flottant **Bas** apparaît en bas à droite pour revenir immédiatement aux derniers messages.`;
  } else if (
    norm.includes('eco') ||
    norm.includes('forfait') ||
    norm.includes('debit') ||
    norm.includes('econom')
  ) {
    featureAnswer = `Le **Mode Ultra-Éco** permet de consommer le minimum de Mo sur un petit forfait ou une connexion lente :\n1. Ouvrez **Mon profil** puis activez **Mode Ultra-Éco**.\n2. Les synchronisations en arrière-plan sont fortement espacées, vos photos envoyées sont plus légères, et les médias reçus ou Shorts TikTok ne se chargent que lorsque vous touchez dessus.`;
  }

  if (featureAnswer) {
    if (isGreeting) {
      const salutation = hasWord('bonsoir', 'bsr')
        ? `Bonsoir${userFirstName} !`
        : `Bonjour${userFirstName} !`;
      return `${salutation}\n\n${featureAnswer}`;
    }
    return featureAnswer;
  }

  if (isGreeting && isHowAreYou) {
    const salutation = hasWord('bonsoir', 'bsr')
      ? `Bonsoir${userFirstName}`
      : `Bonjour${userFirstName}`;
    return `${salutation} ! Je vais très bien, merci. Comment puis-je vous aider sur **Ondes** aujourd’hui ?`;
  }

  if (isGreeting) {
    const salutation = hasWord('bonsoir', 'bsr')
      ? `Bonsoir${userFirstName}`
      : hasWord('salut', 'slt', 'coucou', 'cc')
      ? `Salut${userFirstName}`
      : `Bonjour${userFirstName}`;
    return `${salutation} ! Ravi de vous retrouver sur **Ondes**. En quoi puis-je vous aider aujourd’hui ?`;
  }

  if (isHowAreYou) {
    return `Je vais très bien, merci${userFirstName} ! Et vous ? Si vous avez une question sur l’utilisation d’**Ondes**, je suis à votre écoute.`;
  }

  if (isThanks) {
    return `Avec plaisir${userFirstName} ! N’hésitez pas si vous avez une autre question sur **Ondes**.`;
  }

  if (isGoodbye) {
    return `À bientôt${userFirstName} sur **Ondes** ! Bonne continuation.`;
  }

  if (isIdentityQuestion) {
    return `Je suis **Sarcey Assistant**, votre guide intégré sur **Ondes**. Mon script contient uniquement les réponses liées au fonctionnement de l’application (contacts et **Répertoire**, messages hors ligne par QR/P2P, statuts 24h, appels et Premium).`;
  }

  return `Je suis sincèrement désolé${userFirstName}, mais dans mon script actuel je n’ai pas la réponse à cette question.\n\nJe ne peux répondre avec certitude qu’aux sujets prévus dans mon guide **Ondes** (connexion, **Répertoire OND**, statuts 24h, envois sans internet par QR ou P2P, appels et certification Premium). Essayez de reformuler si votre question concerne l’application.`;
}

export const SarceyAssistantView: React.FC<SarceyAssistantViewProps> = ({
  profile,
  pendingCount,
  isOnline,
  isPremiumCertified = false,
  onOpenPremium,
  onOpenScanner,
  onClose,
}) => {
  const storageKey = `ondes_sarcey_chat_${profile?.code ?? 'local'}`;

  const createWelcomeMessage = (): AssistantMessage => ({
    id: 'sarcey-welcome',
    role: 'assistant',
    text: `Bonjour${
      profile?.name && profile.name !== 'Mon appareil' ? ` **${profile.name}**` : ''
    } ! Je suis **Sarcey Assistant**, votre guide Ondes à jour.\nPosez-moi vos questions sur la connexion **+242 / e-mail**, les **messages éphémères (1j, 7j, 30j)**, la **recherche dans les discussions**, les **groupes Premium**, ou les transferts **QR / P2P sans internet**.`,
    source: 'local',
    createdAt: Date.now(),
  });

  const loadMessagesForKey = (key: string): AssistantMessage[] => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved) as AssistantMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.slice(-30);
        }
      }
    } catch {
      // ignore storage errors
    }
    return [createWelcomeMessage()];
  };

  const [messages, setMessages] = useState<AssistantMessage[]>(() =>
    loadMessagesForKey(storageKey)
  );
  const loadedKeyRef = useRef<string>(storageKey);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      setMessages(loadMessagesForKey(storageKey));
      setErrorMsg('');
    }
  }, [storageKey]);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) return;
    try {
      const toSave = messages.filter((m) => m.text.trim().length > 0).slice(-30);
      localStorage.setItem(storageKey, JSON.stringify(toSave));
    } catch {
      // ignore storage errors
    }
  }, [messages, storageKey]);

  const lastMessageTextLength = messages[messages.length - 1]?.text.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, lastMessageTextLength, loading, streamingId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text.replace(/\*\*/g, ''));
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const requestAssistantReply = async (
    question: string,
    historyPayload: Array<{ role: 'user' | 'assistant'; text: string }>,
    assistantMsgId: string,
    useStream: boolean,
    signal: AbortSignal
  ): Promise<{ streamedText: boolean }> => {
    const res = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        message: question,
        history: historyPayload,
        userCode: profile?.code,
        userName: profile?.name,
        isPremium: Boolean(isPremiumCertified),
        pendingCount,
        isOnline,
        stream: useStream,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      const err = new Error(
        errData.error ?? 'Impossible de joindre Sarcey Assistant pour le moment.'
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }

    if (useStream && contentType.includes('text/event-stream') && res.body) {
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          text: '',
          source: 'online',
          createdAt: Date.now(),
        },
      ]);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let streamError = '';

      const processFrame = (frame: string) => {
        const dataLines = frame
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim())
          .filter(Boolean);
        for (const rawJson of dataLines) {
          try {
            const evt = JSON.parse(rawJson) as {
              delta?: string;
              done?: boolean;
              error?: string;
            };
            if (evt.error) {
              streamError = evt.error;
            } else if (evt.delta) {
              accumulated += evt.delta;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, text: accumulated } : m
                )
              );
            }
          } catch {
            // ignore malformed SSE chunk
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          processFrame(frame);
        }
      }

      if (buffer.trim()) {
        processFrame(buffer);
      }

      if (streamError) {
        if (!accumulated.trim()) {
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        }
        throw new Error(streamError);
      }
      if (!accumulated.trim()) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        throw new Error('Réponse vide reçue du service.');
      }
      return { streamedText: true };
    }

    const data = (await res.json()) as { reply?: string; error?: string };
    if (!data.reply) {
      throw new Error(
        data.error ?? 'Impossible de joindre Sarcey Assistant pour le moment.'
      );
    }
    setMessages((prev) => [
      ...prev,
      {
        id: assistantMsgId,
        role: 'assistant',
        text: data.reply!,
        source: 'online',
        createdAt: Date.now(),
      },
    ]);
    return { streamedText: false };
  };

  const sendQuestion = async (rawText: string, options?: { skipAddingUserMsg?: boolean }) => {
    const question = rawText.trim();
    if (!question || loading) return;

    setErrorMsg('');
    const priorMessages = messages;
    if (!options?.skipAddingUserMsg) {
      const userMsg: AssistantMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        text: question,
        source: isOnline ? 'online' : 'local',
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
    }

    if (!isOnline) {
      const reply = getOfflineGuideReply(
        question,
        profile,
        pendingCount,
        isPremiumCertified
      );
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: reply,
          source: 'local',
          createdAt: Date.now(),
        },
      ]);
      return;
    }

    const historyPayload = priorMessages
      .filter((m) => m.id !== 'sarcey-welcome' && m.text.trim().length > 0)
      .slice(-10)
      .map((m) => ({
        role: m.role,
        text: m.text,
      }));

    setLoading(true);
    const assistantMsgId = crypto.randomUUID();
    setStreamingId(assistantMsgId);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 24_000);

    try {
      try {
        await requestAssistantReply(
          question,
          historyPayload,
          assistantMsgId,
          true,
          controller.signal
        );
      } catch (streamErr) {
        const status = (streamErr as { status?: number })?.status;
        if (controller.signal.aborted || status === 400 || status === 403 || status === 429) {
          throw streamErr;
        }
        await requestAssistantReply(
          question,
          historyPayload,
          assistantMsgId,
          false,
          controller.signal
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantMsgId && !m.text.trim()))
        );
        setErrorMsg('La requête a pris trop de temps. Vous pouvez réessayer.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Erreur de connexion à Sarcey Assistant.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
      setStreamingId(null);
    }
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setLoading(false);
    setStreamingId(null);
    setErrorMsg('');
    const welcome = createWelcomeMessage();
    setMessages([welcome]);
    try {
      localStorage.setItem(storageKey, JSON.stringify([welcome]));
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col ondes-canvas-bg">
      {/* Header */}
      <div className="flex min-h-[64px] shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm shadow-teal-900/15">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Sarcey Assistant
              </h1>
              <Sparkles className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>IA en direct · À jour</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Guide local hors ligne</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenPremium && (
            <button
              type="button"
              onClick={onOpenPremium}
              className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-200/80 dark:border-sky-800/80 bg-sky-50/60 dark:bg-sky-950/35 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 whitespace-nowrap"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>{isPremiumCertified ? 'Certifié' : 'Premium'}</span>
            </button>
          )}
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="hidden sm:inline-flex lg:hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span>Scanner QR</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            aria-label="Nouvelle conversation"
            title="Réinitialiser la conversation"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 lg:border-transparent bg-white dark:bg-slate-900 lg:bg-transparent dark:lg:bg-transparent px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 lg:hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Réinitialiser</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer Sarcey Assistant"
              title="Fermer"
              className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="mx-auto max-w-3xl space-y-4">
          {messages.map((m) => {
            const isUser = m.role === 'user';
            const isCurrentlyStreaming = streamingId === m.id;
            const timeStr = new Intl.DateTimeFormat('fr-FR', {
              hour: '2-digit',
              minute: '2-digit',
            }).format(new Date(m.createdAt));

            return (
              <div
                key={m.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                    isUser
                      ? 'bg-teal-700 text-white rounded-br-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                  }`}
                >
                  <div className="break-words">
                    {m.text ? (
                      renderFormattedText(m.text)
                    ) : (
                      <span className="text-xs text-slate-400">…</span>
                    )}
                  </div>
                  <div
                    className={`mt-1.5 flex items-center justify-between gap-3 text-[11px] tabular-nums ${
                      isUser
                        ? 'text-teal-100/90'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {!isUser ? (
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          {m.source === 'local' ? (
                            <BookOpen className="h-3 w-3" />
                          ) : (
                            <Bot className="h-3 w-3" />
                          )}
                          <span>
                            {m.source === 'local'
                              ? 'Guide hors ligne'
                              : 'Sarcey Assistant'}
                          </span>
                        </span>
                        {!isCurrentlyStreaming && m.text && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(m.id, m.text)}
                            className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition-colors"
                            aria-label="Copier la réponse"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="h-3 w-3 text-teal-600" />
                                <span className="text-teal-600">Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copier</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    ) : (
                      <span />
                    )}
                    <span>{timeStr}</span>
                  </div>
                </div>
              </div>
            );
          })}

          {loading && !messages.some((m) => m.id === streamingId) && (
            <div className="flex items-start">
              <div className="rounded-2xl rounded-bl-sm border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400 shadow-xs">
                Sarcey Assistant rédige sa réponse…
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p className="font-medium">{errorMsg}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      const lastUser = [...messages]
                        .reverse()
                        .find((m) => m.role === 'user');
                      if (lastUser) {
                        void sendQuestion(lastUser.text, { skipAddingUserMsg: true });
                      }
                    }}
                    className="underline font-semibold hover:opacity-80 disabled:opacity-40"
                  >
                    Réessayer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lastUser = [...messages]
                        .reverse()
                        .find((m) => m.role === 'user');
                      if (lastUser) {
                        const fallback = getOfflineGuideReply(
                          lastUser.text,
                          profile,
                          pendingCount,
                          isPremiumCertified
                        );
                        setMessages((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            role: 'assistant',
                            text: fallback,
                            source: 'local',
                            createdAt: Date.now(),
                          },
                        ]);
                        setErrorMsg('');
                      }
                    }}
                    className="underline font-medium hover:opacity-80"
                  >
                    Consulter plutôt le guide local hors ligne
                  </button>
                </div>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      {/* Quick Prompts + Composer */}
      <div
        className={`shrink-0 border-t border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 pt-2.5 ${
          onClose ? 'pb-4 pb-safe' : 'pb-20 lg:pb-4'
        }`}
      >
        <div className="mx-auto max-w-3xl space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendQuestion(q)}
                className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-teal-600 hover:text-teal-700 dark:hover:text-teal-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="flex items-end gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Posez une question à Sarcey Assistant…"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              <span>Demander</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
