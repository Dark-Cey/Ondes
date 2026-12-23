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
import { APP_LANGUAGES, type AppLanguage, useI18n } from '../utils/i18n';
import { renderTextWithLinks } from '../utils/linkHelpers';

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

interface SarceyUIStrings {
  assistantName: string;
  onlineStatus: string;
  offlineStatus: string;
  certified: string;
  premium: string;
  scanQr: string;
  newChatAria: string;
  resetTitle: string;
  reset: string;
  closeAria: string;
  closeTitle: string;
  localGuideSource: string;
  copyAria: string;
  copied: string;
  copy: string;
  thinking: string;
  retry: string;
  fallbackToOffline: string;
  inputPlaceholder: string;
  ask: string;
  timeoutError: string;
  connectError: string;
  emptyReplyError: string;
  unavailableError: string;
  languageAria: string;
}

const SARCEY_UI: Record<AppLanguage, SarceyUIStrings> = {
  fr: {
    assistantName: 'Sarcey Assistant',
    onlineStatus: 'IA en direct · À jour',
    offlineStatus: 'Guide local hors ligne',
    certified: 'Certifié',
    premium: 'Premium',
    scanQr: 'Scanner QR',
    newChatAria: 'Nouvelle conversation',
    resetTitle: 'Réinitialiser la conversation',
    reset: 'Réinitialiser',
    closeAria: 'Fermer Sarcey Assistant',
    closeTitle: 'Fermer',
    localGuideSource: 'Guide hors ligne',
    copyAria: 'Copier la réponse',
    copied: 'Copié',
    copy: 'Copier',
    thinking: 'Sarcey Assistant rédige sa réponse…',
    retry: 'Réessayer',
    fallbackToOffline: 'Consulter plutôt le guide local hors ligne',
    inputPlaceholder: 'Posez une question à Sarcey Assistant…',
    ask: 'Demander',
    timeoutError: 'La requête a pris trop de temps. Vous pouvez réessayer.',
    connectError: 'Erreur de connexion à Sarcey Assistant.',
    emptyReplyError: 'Réponse vide reçue du service.',
    unavailableError: 'Impossible de joindre Sarcey Assistant pour le moment.',
    languageAria: 'Langue de Sarcey Assistant',
  },
  en: {
    assistantName: 'Sarcey Assistant',
    onlineStatus: 'Live AI · Up to date',
    offlineStatus: 'Offline local guide',
    certified: 'Verified',
    premium: 'Premium',
    scanQr: 'Scan QR',
    newChatAria: 'New conversation',
    resetTitle: 'Reset conversation',
    reset: 'Reset',
    closeAria: 'Close Sarcey Assistant',
    closeTitle: 'Close',
    localGuideSource: 'Offline guide',
    copyAria: 'Copy reply',
    copied: 'Copied',
    copy: 'Copy',
    thinking: 'Sarcey Assistant is writing a reply…',
    retry: 'Retry',
    fallbackToOffline: 'Check the offline local guide instead',
    inputPlaceholder: 'Ask Sarcey Assistant a question…',
    ask: 'Ask',
    timeoutError: 'The request took too long. Please try again.',
    connectError: 'Could not connect to Sarcey Assistant.',
    emptyReplyError: 'Empty response received from the service.',
    unavailableError: 'Unable to reach Sarcey Assistant right now.',
    languageAria: 'Sarcey Assistant language',
  },
  de: {
    assistantName: 'Sarcey-Assistent',
    onlineStatus: 'Live-KI · Aktuell',
    offlineStatus: 'Lokaler Offline-Leitfaden',
    certified: 'Verifiziert',
    premium: 'Premium',
    scanQr: 'QR scannen',
    newChatAria: 'Neues Gespräch',
    resetTitle: 'Gespräch zurücksetzen',
    reset: 'Zurücksetzen',
    closeAria: 'Sarcey-Assistent schließen',
    closeTitle: 'Schließen',
    localGuideSource: 'Offline-Leitfaden',
    copyAria: 'Antwort kopieren',
    copied: 'Kopiert',
    copy: 'Kopieren',
    thinking: 'Sarcey-Assistent schreibt eine Antwort…',
    retry: 'Erneut versuchen',
    fallbackToOffline: 'Stattdessen lokalen Offline-Leitfaden öffnen',
    inputPlaceholder: 'Stellen Sie Sarcey-Assistent eine Frage…',
    ask: 'Fragen',
    timeoutError: 'Die Anfrage hat zu lange gedauert. Bitte erneut versuchen.',
    connectError: 'Verbindung zum Sarcey-Assistenten fehlgeschlagen.',
    emptyReplyError: 'Leere Antwort vom Dienst erhalten.',
    unavailableError: 'Sarcey-Assistent ist derzeit nicht erreichbar.',
    languageAria: 'Sprache des Sarcey-Assistenten',
  },
  zh: {
    assistantName: 'Sarcey 助手',
    onlineStatus: '实时 AI · 已更新',
    offlineStatus: '离线本地指南',
    certified: '已认证',
    premium: '高级版',
    scanQr: '扫描二维码',
    newChatAria: '新建对话',
    resetTitle: '重置对话',
    reset: '重置',
    closeAria: '关闭 Sarcey 助手',
    closeTitle: '关闭',
    localGuideSource: '离线指南',
    copyAria: '复制回复',
    copied: '已复制',
    copy: '复制',
    thinking: 'Sarcey 助手正在撰写回复…',
    retry: '重试',
    fallbackToOffline: '改用本地离线指南查看',
    inputPlaceholder: '向 Sarcey 助手提问…',
    ask: '提问',
    timeoutError: '请求超时，请重试。',
    connectError: '连接 Sarcey 助手失败。',
    emptyReplyError: '服务返回了空回复。',
    unavailableError: '目前无法连接 Sarcey 助手。',
    languageAria: 'Sarcey 助手语言',
  },
};

const QUICK_PROMPTS_BY_LANG: Record<AppLanguage, string[]> = {
  fr: [
    'Créer un canal & publier des vidéos',
    'Télécharger une vidéo d’un canal',
    'Changer la langue (FR, EN, DE, 中文)',
    'Enregistrer un contact dans le Répertoire OND',
    'Messages éphémères (1j, 7j, 30j)',
    'Rechercher un mot dans une discussion',
    'Groupes & appels groupés (Premium)',
    'Activer mon badge certifié',
    'Message protégé par phrase secrète ?',
    'Connexion +242 ou e-mail',
    'Envoyer sans internet par QR',
    'Synchroniser plusieurs appareils',
  ],
  en: [
    'Create a channel & post videos',
    'Download a video from a channel',
    'Change app language (FR, EN, DE, 中文)',
    'Save a contact in the OND Directory',
    'Ephemeral messages (1d, 7d, 30d)',
    'Search a word in a chat',
    'Groups & group calls (Premium)',
    'Activate my verified badge',
    'Message protected by passphrase?',
    'Sign in with +242 phone or email',
    'Send without internet via QR',
    'Sync multiple devices',
  ],
  de: [
    'Kanal erstellen & Videos posten',
    'Video aus einem Kanal herunterladen',
    'Sprache ändern (FR, EN, DE, 中文)',
    'Kontakt im OND-Verzeichnis speichern',
    'Flüchtige Nachrichten (1T, 7T, 30T)',
    'Wort in einem Chat suchen',
    'Gruppen & Gruppenanrufe (Premium)',
    'Verifiziertes Abzeichen aktivieren',
    'Nachricht durch Passphrase geschützt?',
    'Anmeldung per +242 oder E-Mail',
    'Ohne Internet per QR senden',
    'Mehrere Geräte synchronisieren',
  ],
  zh: [
    '创建频道并发布视频',
    '下载频道中的视频',
    '切换应用语言（FR、EN、DE、中文）',
    '在 OND 通讯录中保存联系人',
    '阅后即焚消息（1天、7天、30天）',
    '在聊天中搜索关键词',
    '群聊与群组通话（高级版）',
    '激活我的认证徽章',
    '消息受密语保护怎么办？',
    '使用 +242 手机号或邮箱登录',
    '无网络时通过二维码发送',
    '多设备同步账号',
  ],
};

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
    return (
      <React.Fragment key={partIdx}>
        {renderTextWithLinks(part, {
          linkClassName:
            'underline underline-offset-2 text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 break-all font-medium',
        })}
      </React.Fragment>
    );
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

function buildWelcomeText(lang: AppLanguage, profile: UserProfile | null): string {
  const nameSuffix =
    profile?.name && profile.name !== 'Mon appareil' ? ` **${profile.name}**` : '';
  switch (lang) {
    case 'en':
      return `Hello${nameSuffix}! I am **Sarcey Assistant**, your up-to-date Ondes guide.\nAsk me anything about **Channels** (create, search, download videos, real-time sync), **+242 / email sign-in**, **ephemeral messages (1d, 7d, 30d)**, **Premium groups**, **languages**, or **offline QR / P2P transfers**.`;
    case 'de':
      return `Hallo${nameSuffix}! Ich bin der **Sarcey-Assistent**, Ihr aktueller Ondes-Leitfaden.\nFragen Sie mich nach **Kanälen** (erstellen, suchen, Videos herunterladen, Echtzeit-Sync), der **+242 / E-Mail-Anmeldung**, **flüchtigen Nachrichten (1T, 7T, 30T)**, **Premium-Gruppen**, **Sprachen** oder **Offline-QR / P2P-Übertragungen**.`;
    case 'zh':
      return `你好${nameSuffix}！我是 **Sarcey 助手**，你的 Ondes 实时使用向导。\n欢迎向我咨询 **频道**（创建、搜索、下载视频、实时同步）、**+242 手机号/邮箱登录**、**阅后即焚消息（1天/7天/30天）**、**高级版群组**、**语言切换** 或 **无网络二维码 / P2P 传输** 等问题。`;
    case 'fr':
    default:
      return `Bonjour${nameSuffix} ! Je suis **Sarcey Assistant**, votre guide Ondes à jour.\nPosez-moi vos questions sur les **Canaux** (créer, rechercher, télécharger des vidéos, synchro temps réel), la connexion **+242 / e-mail**, les **messages éphémères (1j, 7j, 30j)**, les **groupes Premium**, les **langues**, ou les transferts **QR / P2P sans internet**.`;
  }
}

function getOfflineGuideReply(
  question: string,
  profile: UserProfile | null,
  pendingCount: number,
  isPremiumCertified: boolean | undefined,
  lang: AppLanguage
): string {
  const q = question.toLowerCase();
  const norm = normalizeForScript(question);
  const words = norm.replace(/[^a-z0-9+-\s]/g, ' ').split(/\s+/).filter(Boolean);
  const hasWord = (...candidates: string[]) =>
    candidates.some((w) => words.includes(w));
  const hasAny = (...terms: string[]) =>
    terms.some((t) => q.includes(t) || norm.includes(t));

  const userFirstName =
    profile?.name && profile.name !== 'Mon appareil' ? ` **${profile.name}**` : '';
  const codeOrPlaceholder = profile?.code ?? 'OND-XXXX';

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
      'bonjoir',
      'hallo',
      'servus',
      'moin'
    ) ||
    /\bbon\s+jour\b/.test(norm) ||
    /\bbon\s+soir\b/.test(norm) ||
    /\bgood\s+(morning|afternoon|evening)\b/.test(norm) ||
    /\bguten\s+(morgen|tag|abend)\b/.test(norm) ||
    q.includes('你好') ||
    q.includes('您好') ||
    q.includes('早上好') ||
    q.includes('晚上好');

  const isHowAreYou =
    /\b(ca va|comment ca va|comment vas[- ]tu|comment tu vas|tu vas bien|vous allez bien|cv|how are you|how r u|wie geht es|wie gehts)\b/.test(
      norm
    ) ||
    q.includes('你好吗') ||
    q.includes('最近好吗');

  const isThanks =
    hasWord('merci', 'mrc', 'thanks', 'thank', 'remercie', 'danke') ||
    q.includes('thank you') ||
    q.includes('谢谢') ||
    q.includes('感谢');

  const isGoodbye =
    hasWord('bye', 'ciao', 'tchao', 'adieu', 'tschuss', 'tschuess') ||
    /\b(au revoir|a bientot|a plus|bonne nuit|bonne journee|bonne soiree|goodbye|see you|auf wiedersehen|bis bald)\b/.test(
      norm
    ) ||
    q.includes('再见') ||
    q.includes('拜拜');

  const isIdentityQuestion =
    /\b(qui es[- ]tu|tu es qui|t es qui|c est quoi sarcey|comment tu t appelles|ton nom|tu fais quoi|que fais[- ]tu|who are you|what is sarcey|what can you do|wer bist du|was bist du|was kannst du)\b/.test(
      norm
    ) ||
    q.includes('你是谁') ||
    q.includes('你能做什么');

  type TopicKey =
    | 'language'
    | 'groups'
    | 'premium'
    | 'passphrase'
    | 'auth'
    | 'directory'
    | 'shorts'
    | 'status'
    | 'multidevice'
    | 'attachments'
    | 'contacts'
    | 'qr'
    | 'p2p'
    | 'calls'
    | 'notifications'
    | 'install'
    | 'outbox'
    | 'rencontre'
    | 'ephemeral'
    | 'search'
    | 'eco';

  let topic: TopicKey | null = null;

  if (
    hasAny(
      'langue',
      'language',
      'sprache',
      'francais',
      'français',
      'anglais',
      'english',
      'allemand',
      'deutsch',
      'german',
      'chinois',
      'chinese',
      '中文',
      '语言',
      '切换语言'
    )
  ) {
    topic = 'language';
  } else if (hasAny('canal', 'canaux', 'chaine', 'chaîne', 'channel', 'kanal', 'kanale', '频道', 'short', 'tiktok', '短视频', 'youtube')) {
    topic = 'shorts';
  } else if (
    hasAny('telecharger video', 'télécharger vidéo', 'telecharger une video', 'télécharger une vidéo', 'download video', 'video herunterladen', '下载视频', 'enregistrer la video', 'save video')
  ) {
    topic = 'shorts';
  } else if (hasAny('groupe', 'groupé', 'group chat', 'group call', 'gruppe', 'gruppen', '群聊', '群组')) {
    topic = 'groups';
  } else if (
    hasAny(
      'premium',
      'badge',
      'certif',
      'verif',
      '1500',
      'money',
      'theme',
      'thema',
      'abzeichen',
      '高级版',
      '认证',
      '徽章',
      '主题'
    )
  ) {
    topic = 'premium';
  } else if (
    hasAny(
      'phrase secrete',
      'phrase secrète',
      'dechiffr',
      'proteg',
      'chiffr',
      'aes',
      'passphrase',
      'encrypt',
      'decrypt',
      'verschlussel',
      'entschlussel',
      '密语',
      '加密',
      '解密'
    )
  ) {
    topic = 'passphrase';
  } else if (
    hasAny(
      '242',
      'congo',
      'inscri',
      'connexion',
      'e-mail',
      'email',
      'telephone',
      'mot de passe',
      'sign in',
      'login',
      'password',
      'phone',
      'anmeld',
      'passwort',
      'telefon',
      '登录',
      '注册',
      '密码',
      '手机'
    )
  ) {
    topic = 'auth';
  } else if (hasAny('repertoire', 'annuaire', 'directory', 'verzeichnis', '通讯录')) {
    topic = 'directory';
  } else if (hasAny('statut', '24h', 'story', 'status', '动态')) {
    topic = 'status';
  } else if (
    hasAny(
      'synchro',
      'appareil',
      'multi',
      'actualis',
      'rafraich',
      'sync',
      'device',
      'gerat',
      'geraet',
      '同步',
      '设备'
    )
  ) {
    topic = 'multidevice';
  } else if (
    hasAny(
      'fichier',
      'audio',
      'vocal',
      'pdf',
      'document',
      'dessin',
      'file',
      'voice',
      'drawing',
      'datei',
      'sprach',
      'zeichnung',
      '文件',
      '语音',
      '画图'
    )
  ) {
    topic = 'attachments';
  } else if (hasAny('contact', 'ajout', 'ond-', 'kontakt', '联系人', '添加好友')) {
    topic = 'contacts';
  } else if (hasAny('qr', 'optique', 'camera', 'scanner', 'scannen', '二维码', '扫码')) {
    topic = 'qr';
  } else if (hasAny('p2p', 'webrtc', 'wi-fi', 'wifi', 'hotspot', '无线')) {
    topic = 'p2p';
  } else if (hasAny('appel', 'video', 'vidéo', 'call', 'anruf', '通话', '视频')) {
    topic = 'calls';
  } else if (hasAny('notif', 'accus', 'recu', 'reçu', 'receipt', 'benachricht', '通知', '回执')) {
    topic = 'notifications';
  } else if (
    hasAny('install', 'telecharg', 'télécharg', 'download', 'herunterlad', '安装', '下载')
  ) {
    topic = 'install';
  } else if (
    hasAny(
      'file d',
      'attente',
      'hors ligne',
      'avion',
      'outbox',
      'offline',
      'queue',
      'warteschlange',
      'flugmodus',
      '离线',
      '队列',
      '待发送'
    )
  ) {
    topic = 'outbox';
  } else if (
    hasAny('rencontre', 'invit', 'trouver', 'meet', 'treffen', 'einlad', '发现', '邀请')
  ) {
    topic = 'rencontre';
  } else if (
    hasAny(
      'ephemer',
      'auto-destruct',
      'autodestruct',
      'disparait',
      '1j',
      '7j',
      '30j',
      '1d',
      '7d',
      '30d',
      '1t',
      '7t',
      '30t',
      'fluchtig',
      'flüchtig',
      'selbstzerstor',
      '阅后即焚',
      '限时'
    )
  ) {
    topic = 'ephemeral';
  } else if (
    hasAny(
      'recherch',
      'chercher un mot',
      'retrouver',
      'scroller',
      'descendre',
      'search',
      'find a word',
      'suche',
      'suchen',
      '搜索',
      '查找'
    )
  ) {
    topic = 'search';
  } else if (
    hasAny('eco', 'forfait', 'debit', 'econom', 'data saver', 'sparmodus', '省流', '极简')
  ) {
    topic = 'eco';
  }

  let featureAnswer: string | null = null;

  if (topic) {
    featureAnswer = buildLocalizedTopicAnswer(
      topic,
      lang,
      codeOrPlaceholder,
      profile?.code,
      pendingCount,
      Boolean(isPremiumCertified)
    );
  }

  if (featureAnswer) {
    if (isGreeting) {
      const salutation =
        lang === 'en'
          ? `Hello${userFirstName}!`
          : lang === 'de'
          ? `Hallo${userFirstName}!`
          : lang === 'zh'
          ? `你好${userFirstName}！`
          : hasWord('bonsoir', 'bsr')
          ? `Bonsoir${userFirstName} !`
          : `Bonjour${userFirstName} !`;
      return `${salutation}\n\n${featureAnswer}`;
    }
    return featureAnswer;
  }

  if (isGreeting && isHowAreYou) {
    switch (lang) {
      case 'en':
        return `Hello${userFirstName}! I'm doing great, thank you. How can I help you on **Ondes** today?`;
      case 'de':
        return `Hallo${userFirstName}! Mir geht es sehr gut, danke. Wie kann ich Ihnen heute bei **Ondes** helfen?`;
      case 'zh':
        return `你好${userFirstName}！我很好，谢谢你。今天在 **Ondes** 上有什么可以帮你的吗？`;
      default: {
        const salutation = hasWord('bonsoir', 'bsr')
          ? `Bonsoir${userFirstName}`
          : `Bonjour${userFirstName}`;
        return `${salutation} ! Je vais très bien, merci. Comment puis-je vous aider sur **Ondes** aujourd’hui ?`;
      }
    }
  }

  if (isGreeting) {
    switch (lang) {
      case 'en':
        return `Hello${userFirstName}! Great to see you on **Ondes**. How can I help you today?`;
      case 'de':
        return `Hallo${userFirstName}! Schön, Sie auf **Ondes** zu sehen. Wobei kann ich Ihnen heute helfen?`;
      case 'zh':
        return `你好${userFirstName}！很高兴在 **Ondes** 见到你，今天有什么我可以帮你的？`;
      default: {
        const salutation = hasWord('bonsoir', 'bsr')
          ? `Bonsoir${userFirstName}`
          : hasWord('salut', 'slt', 'coucou', 'cc')
          ? `Salut${userFirstName}`
          : `Bonjour${userFirstName}`;
        return `${salutation} ! Ravi de vous retrouver sur **Ondes**. En quoi puis-je vous aider aujourd’hui ?`;
      }
    }
  }

  if (isHowAreYou) {
    switch (lang) {
      case 'en':
        return `I'm doing great, thank you${userFirstName}! How about you? If you have a question about **Ondes**, feel free to ask.`;
      case 'de':
        return `Mir geht es sehr gut, danke${userFirstName}! Und Ihnen? Wenn Sie eine Frage zu **Ondes** haben, helfe ich gerne.`;
      case 'zh':
        return `我很好，谢谢${userFirstName}！你呢？如果你有任何关于 **Ondes** 的问题，随时告诉我。`;
      default:
        return `Je vais très bien, merci${userFirstName} ! Et vous ? Si vous avez une question sur l’utilisation d’**Ondes**, je suis à votre écoute.`;
    }
  }

  if (isThanks) {
    switch (lang) {
      case 'en':
        return `You're welcome${userFirstName}! Feel free to ask if you have another question about **Ondes**.`;
      case 'de':
        return `Gern geschehen${userFirstName}! Melden Sie sich gerne bei weiteren Fragen zu **Ondes**.`;
      case 'zh':
        return `不客气${userFirstName}！如果对 **Ondes** 还有其他问题，随时问我。`;
      default:
        return `Avec plaisir${userFirstName} ! N’hésitez pas si vous avez une autre question sur **Ondes**.`;
    }
  }

  if (isGoodbye) {
    switch (lang) {
      case 'en':
        return `See you soon${userFirstName} on **Ondes**! Have a great day.`;
      case 'de':
        return `Bis bald${userFirstName} auf **Ondes**! Alles Gute weiterhin.`;
      case 'zh':
        return `回头见${userFirstName}，祝你在 **Ondes** 使用愉快！`;
      default:
        return `À bientôt${userFirstName} sur **Ondes** ! Bonne continuation.`;
    }
  }

  if (isIdentityQuestion) {
    switch (lang) {
      case 'en':
        return `I am **Sarcey Assistant**, your built-in guide on **Ondes**. My offline guide covers app features (**Channels**, contacts and **Directory**, offline QR/P2P messaging, 24h statuses, languages, calls, and Premium).`;
      case 'de':
        return `Ich bin der **Sarcey-Assistent**, Ihr integrierter Leitfaden für **Ondes**. Mein Offline-Leitfaden erklärt die App-Funktionen (**Kanäle**, Kontakte & **Verzeichnis**, Offline-Nachrichten per QR/P2P, 24h-Status, Sprachen, Anrufe und Premium).`;
      case 'zh':
        return `我是 **Sarcey 助手**，你的 **Ondes** 内置使用向导。我的离线指南涵盖应用功能（**频道**、联系人与**通讯录**、二维码/P2P 离线消息、24小时动态、语言切换、通话及高级版）。`;
      default:
        return `Je suis **Sarcey Assistant**, votre guide intégré sur **Ondes**. Mon script contient uniquement les réponses liées au fonctionnement de l’application (**Canaux**, contacts et **Répertoire**, messages hors ligne par QR/P2P, langues, statuts 24h, appels et Premium).`;
    }
  }

  switch (lang) {
    case 'en':
      return `I'm honestly sorry${userFirstName}, but my current offline guide does not have the answer to that question.\n\nI can only answer topics covered in my **Ondes** guide (**Channels**, sign-in, **OND Directory**, languages, 24h statuses, offline QR/P2P transfers, calls, and Premium). Try rephrasing if your question is about the app.`;
    case 'de':
      return `Es tut mir ehrlich leid${userFirstName}, aber in meinem aktuellen Offline-Leitfaden habe ich keine Antwort auf diese Frage.\n\nIch kann nur Themen aus meinem **Ondes**-Leitfaden beantworten (**Kanäle**, Anmeldung, **OND-Verzeichnis**, Sprachen, 24h-Status, Offline-Übertragung per QR/P2P, Anrufe und Premium). Formulieren Sie die Frage gerne neu, falls sie die App betrifft.`;
    case 'zh':
      return `非常抱歉${userFirstName}，我当前的离线指南中没有这个问题的答案。\n\n我只能确切回答 **Ondes** 指南中涵盖的功能（**频道**、登录、**OND 通讯录**、语言切换、24小时动态、二维码/P2P 离线传输、通话与高级版）。如果问题与应用相关，请换个说法再试试。`;
    default:
      return `Je suis sincèrement désolé${userFirstName}, mais dans mon script actuel je n’ai pas la réponse à cette question.\n\nJe ne peux répondre avec certitude qu’aux sujets prévus dans mon guide **Ondes** (**Canaux**, connexion, **Répertoire OND**, langues, statuts 24h, envois sans internet par QR ou P2P, appels et certification Premium). Essayez de reformuler si votre question concerne l’application.`;
  }
}

function buildLocalizedTopicAnswer(
  topic:
    | 'language'
    | 'groups'
    | 'premium'
    | 'passphrase'
    | 'auth'
    | 'directory'
    | 'shorts'
    | 'status'
    | 'multidevice'
    | 'attachments'
    | 'contacts'
    | 'qr'
    | 'p2p'
    | 'calls'
    | 'notifications'
    | 'install'
    | 'outbox'
    | 'rencontre'
    | 'ephemeral'
    | 'search'
    | 'eco',
  lang: AppLanguage,
  codeOrPlaceholder: string,
  profileCode: string | undefined,
  pendingCount: number,
  isPremiumCertified: boolean
): string {
  if (lang === 'en') {
    switch (topic) {
      case 'language':
        return `You can switch Ondes and **Sarcey Assistant** between **Français**, **English**, **Deutsch**, and **中文** at any time:\n1. Use the **FR / EN / DE / 中文** selector right in the header of **Sarcey Assistant**.\n2. Or open **My Ondes Identity** (your profile icon at the top) and pick a language in **App Language**, or switch from the **Login screen**.`;
      case 'groups':
        return `**Group chats** and **group audio/video calls** are unlocked for **Ondes Premium verified** accounts:\n1. Once verified (${
          isPremiumCertified ? 'already active on your account!' : 'via the **Premium** button'
        }), tap **New group** at the top of your chat list.\n2. Pick your contacts and open the group chat to message or start a group audio/video call.\n3. Invited friends can still join an active group call even without Premium.`;
      case 'premium':
        return `**Ondes Premium** adds a blue verified badge next to your name and unlocks **groups**, **group calls**, and **6 custom themes**:\n1. Tap **Premium** under your profile.\n2. Enter a reserved activation code if you have one.\n3. Otherwise pay **1,500 FCFA/month** via Mobile Money to **+242 06 428 33 08** and submit your phone number and transaction reference for verification.`;
      case 'passphrase':
        return `If a message says **"Protected by passphrase"**, the sender set a shared passphrase on your contact card:\n1. Ask them for the passphrase to unlock earlier messages.\n2. For future messages to open directly, the sender can open your contact card, tap **Disable** under *Passphrase encryption*, and save.\n3. By default on Ondes, this option is turned off.`;
      case 'auth':
        return `You can sign in immediately with three options:\n1. **Google** in one click.\n2. **Email** with your email address and password.\n3. **Phone (+242)**: choose *Congo (+242)*, enter your number (e.g. **06 123 45 67**) and password to sign up or sign in without waiting for an SMS.`;
      case 'directory':
        return `The **Directory** tab stores all your Ondes contacts:\n1. Open **Directory** and enter your contact's name and **OND-XXXX** code (or scan their QR card).\n2. Saved OND contacts appear directly in **Chats** so you can start a conversation in one tap.`;
      case 'shorts':
        return `In the **Channels** tab (Telegram-style), you can:\n1. Tap **Create** to launch a public channel with a **@handle** and description — anyone can search it by name or **@handle** and subscribe.\n2. Publish videos (MP4, WebM, MOV up to 25 MB), **YouTube / TikTok / HTTPS links**, or text posts.\n3. Tap **Download** on any uploaded video to save it to your device (YouTube/TikTok posts offer an **Open** button).\n4. Channels, posts, subscriptions, views, and reactions **sync in real time across devices** (sign in with the same **Google account** to manage your channel from another device). Only the **Ondes owner** can officially certify a channel.`;
      case 'status':
        return `To post or refresh a 24-hour status:\n1. Tap **My status** in the *24h Statuses* bar above your chats (supports text, photo, or voice memo, plus heart likes).\n2. If statuses look out of sync between devices, tap **Refresh** in the top bar.`;
      case 'multidevice':
        return `To use and sync your account on multiple devices:\n1. Open **My Profile** then **Multi-device** to show your linking QR (**ONDESYNC1:**) and secret key.\n2. On your second device, scan that QR via **Scan QR** (or enter code **${codeOrPlaceholder}** and the key).\n3. **Channels**, posts, and subscriptions sync automatically in real time (use the same Google account to publish in your channels). Tap **Refresh** anytime to force sync.`;
      case 'attachments':
        return `To send and play files, drawings, or voice memos:\n1. Inside a chat, use the **Paperclip** (PDF, text, audio, video up to 6 MB), **Image**, **Express Drawing**, or **Mic**.\n2. Voice memos play directly inside the message bubble (with voice effects and 1× / 1.5× / 2× speed) and documents include a **Read** button.`;
      case 'contacts':
        return `To add an Ondes contact:\n1. Open **Directory** or tap **+** next to search in **Chats**.\n2. Enter their name and Ondes ID (e.g. **OND-7C2E**) or scan their QR card.\n3. Your own ID is **${
          profileCode ?? 'shown in My Profile'
        }**.`;
      case 'qr':
        return `**QR capsules** let you send a message without internet:\n1. Type your message in a chat and tap **Send QR**.\n2. The recipient opens **Scan QR** and points their camera at your screen.\n3. The message is added directly to their chat.`;
      case 'p2p':
        return `The **local P2P tunnel** connects two devices on the same Wi-Fi or hotspot, even offline:\n1. Tap **Local P2P** inside the chat.\n2. One device creates the QR invite (**ONDESP1:**); the other scans it and returns the reply QR (**ONDESA1:**).\n3. Messages and files then flow live.`;
      case 'calls':
        return `To call a contact:\n1. Open their chat and tap the **Phone** (audio) or **Camera** (video) icon.\n2. For a **group call**, open a group chat (Premium verification is required to start the call).`;
      case 'notifications':
        return `To receive call notifications and delivery receipts:\n1. Tap the **Bell** icon at the top of your chat list to allow notifications.\n2. Once delivered to the recipient, the message status updates to **Delivered**.`;
      case 'install':
        return `To install Ondes on Android, iPhone, Windows, or Mac:\nTap the **Install Ondes app** button shown in the sidebar (or inside *My Profile*).`;
      case 'outbox':
        return `You currently have **${pendingCount} message${
          pendingCount === 1 ? '' : 's'
        }** in the outbox.\nWhen you send offline, each message is saved in the **Outbox** tab and sent automatically as soon as internet returns.`;
      case 'rencontre':
        return `The **Rencontre / Meet** space brings Ondes users together:\n1. Open the **Rencontre** tab.\n2. Search any member by **name** or **OND-XXXX** ID, then tap **Invite**.\n3. Once accepted, you are **automatically added to each other's Directory**.`;
      case 'ephemeral':
        return `You can turn on **ephemeral messages** right in the chat composer:\n1. Tap the **Timer / Hourglass** icon next to the text box.\n2. Pick the duration: **30 seconds**, **1 day**, **7 days**, or **30 days**.\n3. Every message sent with it disappears automatically once the timer expires.`;
      case 'search':
        return `To find a message or jump back to the bottom of a long chat:\n1. Tap the **Magnifying glass (Search)** icon in the chat header and type a word to step through matches.\n2. **Date separators** (*Today*, *Yesterday*…) mark each day.\n3. When scrolling up, a floating **Bottom** button appears at the bottom-right to jump straight to the latest messages.`;
      case 'eco':
        return `**Ultra-Eco Mode** minimizes mobile data usage on slow connections:\n1. Open **My Profile** and turn on **Ultra-Eco Mode**.\n2. Background sync runs less often, outgoing photos are lighter, and incoming media or Channel videos load only when tapped.`;
    }
  }

  if (lang === 'de') {
    switch (topic) {
      case 'language':
        return `Sie können Ondes und den **Sarcey-Assistenten** jederzeit zwischen **Français**, **English**, **Deutsch** und **中文** umschalten:\n1. Nutzen Sie den Umschalter **FR / EN / DE / 中文** direkt in der Kopfzeile des **Sarcey-Assistenten**.\n2. Oder öffnen Sie **Meine Ondes-Identität** (Profilsymbol oben) unter **App-Sprache** bzw. auf dem **Anmeldebildschirm**.`;
      case 'groups':
        return `**Gruppenchats** und **Audio-/Video-Gruppenanrufe** stehen für **Ondes Premium verifizierte** Konten bereit:\n1. Nach der Verifizierung (${
          isPremiumCertified ? 'auf Ihrem Konto bereits aktiv!' : 'über die Schaltfläche **Premium**'
        }) tippen Sie oben in den Chats auf **Neue Gruppe**.\n2. Wählen Sie Kontakte aus, um zu schreiben oder einen Gruppenanruf zu starten.\n3. Eingeladene Mitglieder können einem laufenden Gruppenanruf auch ohne Premium beitreten.`;
      case 'premium':
        return `**Ondes Premium** zeigt ein blaues Verifizierungsabzeichen neben Ihrem Namen und schaltet **Gruppen**, **Gruppenanrufe** und **6 Designs** frei:\n1. Tippen Sie unter Ihrem Profil auf **Premium**.\n2. Geben Sie einen Aktivierungscode ein, falls Sie einen besitzen.\n3. Oder zahlen Sie **1.500 FCFA/Monat** per Mobile Money an **+242 06 428 33 08** und senden Sie Nummer sowie Transaktionsreferenz zur Freischaltung.`;
      case 'passphrase':
        return `Wenn eine Nachricht **„Durch Passphrase geschützt“** anzeigt, hat der Absender ein gemeinsames Passwort in Ihrer Kontaktkarte hinterlegt:\n1. Fragen Sie nach dieser Passphrase, um ältere Nachrichten zu entsperren.\n2. Damit neue Nachrichten direkt lesbar sind, kann der Absender Ihre Kontaktkarte öffnen, unter *Passphrase-Verschlüsselung* auf **Deaktivieren** tippen und speichern.\n3. Standardmäßig ist diese Option deaktiviert.`;
      case 'auth':
        return `Die Anmeldung funktioniert sofort auf drei Wegen:\n1. **Google** mit einem Klick.\n2. **Per E-Mail** mit Adresse und Passwort.\n3. **Per Telefon (+242)**: *Kongo (+242)* wählen, Nummer (z. B. **06 123 45 67**) und Passwort eingeben – ohne Warten auf eine SMS.`;
      case 'directory':
        return `Im Tab **Verzeichnis** speichern Sie alle Ondes-Kontakte:\n1. Öffnen Sie **Verzeichnis** und geben Sie Name und **OND-XXXX**-Code ein (oder scannen Sie den QR-Code).\n2. Gespeicherte Kontakte erscheinen direkt unter **Chats** für den Start mit einem Tipp.`;
      case 'shorts':
        return `Im Tab **Kanäle** (wie bei Telegram) können Sie:\n1. Über **Erstellen** einen öffentlichen Kanal mit **@Handle** und Beschreibung anlegen – jeder kann ihn per Name oder **@Handle** suchen und abonnieren.\n2. Eigene Videos (MP4, WebM, MOV bis 25 MB), **YouTube-/TikTok-/HTTPS-Links** oder Textbeiträge veröffentlichen.\n3. Über **Herunterladen** hochgeladene Videos direkt auf dem Gerät speichern (YouTube-/TikTok-Beiträge bieten **Öffnen**).\n4. Kanäle, Beiträge, Abos, Aufrufe und Reaktionen werden **in Echtzeit über alle Geräte synchronisiert** (für das Verwalten eines eigenen Kanals auf einem zweiten Gerät dasselbe **Google-Konto** verwenden). Nur der **Ondes-Eigentümer** darf Kanäle offiziell zertifizieren.`;
      case 'status':
        return `Um einen 24-Stunden-Status zu posten oder zu aktualisieren:\n1. Tippen Sie auf **Mein Status** in der Leiste *24h-Status* über Ihren Chats (Text, Foto oder Sprachmemo, mit Herz-Likes).\n2. Bei Verzögerungen zwischen Geräten tippen Sie oben auf **Aktualisieren**.`;
      case 'multidevice':
        return `So nutzen und synchronisieren Sie Ihr Konto auf mehreren Geräten:\n1. Öffnen Sie **Mein Profil** → **Multi-Gerät**, um Ihren Verknüpfungs-QR (**ONDESYNC1:**) und geheimen Schlüssel anzuzeigen.\n2. Scannen Sie diesen QR auf dem zweiten Gerät via **QR scannen** (oder geben Sie **${codeOrPlaceholder}** und den Schlüssel ein).\n3. **Kanäle**, Beiträge und Abos werden automatisch in Echtzeit synchronisiert (dasselbe Google-Konto für eigene Kanal-Verwaltung nutzen). Tippen Sie jederzeit auf **Aktualisieren**.`;
      case 'attachments':
        return `Zum Senden und Abspielen von Dateien, Zeichnungen oder Sprachmemos:\n1. Nutzen Sie im Chat die **Büroklammer** (PDF, Text, Audio, Video bis 6 MB), **Bild**, **Schnellzeichnung** oder **Mikrofon**.\n2. Sprachmemos laufen direkt in der Sprechblase (mit Stimmeffekten und 1× / 1.5× / 2× Tempo), Dokumente bieten **Lesen**.`;
      case 'contacts':
        return `So fügen Sie einen Ondes-Kontakt hinzu:\n1. Öffnen Sie **Verzeichnis** oder tippen Sie auf **+** neben der Suche in **Chats**.\n2. Geben Sie Name und Ondes-ID (z. B. **OND-7C2E**) ein oder scannen Sie die QR-Karte.\n3. Ihre eigene ID lautet **${
          profileCode ?? 'sichtbar unter Mein Profil'
        }**.`;
      case 'qr':
        return `Mit **QR-Kapseln** senden Sie Nachrichten auch ohne Internet:\n1. Schreiben Sie Ihre Nachricht im Chat und tippen Sie auf **Als QR**.\n2. Der Empfänger öffnet **QR scannen** und filmt Ihren Bildschirm.\n3. Die Nachricht erscheint sofort in seinem Chat.`;
      case 'p2p':
        return `Der **lokale P2P-Tunnel** verbindet zwei Geräte im selben WLAN/Hotspot, auch offline:\n1. Tippen Sie im Chat auf **Lokales P2P**.\n2. Ein Gerät erstellt die QR-Einladung (**ONDESP1:**), das andere scannt und sendet die Antwort (**ONDESA1:**).\n3. Danach fließen Nachrichten und Dateien direkt.`;
      case 'calls':
        return `So rufen Sie einen Kontakt an:\n1. Öffnen Sie den Chat und tippen Sie auf **Telefon** (Audio) oder **Kamera** (Video).\n2. Für einen **Gruppenanruf** öffnen Sie einen Gruppenchat (zum Starten ist Premium erforderlich).`;
      case 'notifications':
        return `Für Anrufbenachrichtigungen und Empfangsbestätigungen:\n1. Tippen Sie oben in der Chatliste auf das **Glocken**-Symbol, um Benachrichtigungen zu erlauben.\n2. Sobald der Empfänger Ihre Nachricht erhält, wechselt der Status auf **Zugestellt**.`;
      case 'install':
        return `So installieren Sie Ondes auf Android, iPhone, Windows oder Mac:\nTippen Sie auf **Ondes-App installieren** in der Seitenleiste (oder unter *Mein Profil*).`;
      case 'outbox':
        return `Sie haben aktuell **${pendingCount} Nachricht${
          pendingCount === 1 ? '' : 'en'
        }** in der Warteschlange.\nOffline geschriebene Nachrichten werden im Tab **Warteschlange** gesichert und automatisch gesendet, sobald wieder Internet besteht.`;
      case 'rencontre':
        return `Der Bereich **Begegnung** vereint alle Ondes-Nutzer an einem Ort:\n1. Öffnen Sie den Tab **Begegnung**.\n2. Suchen Sie nach **Name** oder **OND-XXXX**-Code und tippen Sie auf **Einladen**.\n3. Nach der Annahme werden Sie **automatisch gegenseitig ins Verzeichnis eingetragen**.`;
      case 'ephemeral':
        return `**Flüchtige Nachrichten** aktivieren Sie direkt in der Eingabeleiste:\n1. Tippen Sie auf das **Sanduhr-/Uhr-Symbol** neben dem Textfeld.\n2. Wählen Sie **30 Sekunden**, **1 Tag**, **7 Tage** oder **30 Tage**.\n3. Jede so gesendete Nachricht verschwindet automatisch nach Ablauf der Zeit.`;
      case 'search':
        return `So finden Sie eine Nachricht oder springen in langen Chats nach unten:\n1. Tippen Sie oben im Chat auf die **Lupe (Suchen)** und geben Sie ein Wort ein, um zwischen Treffern zu wechseln.\n2. **Datumstrenner** (*Heute*, *Gestern*…) markieren jeden Tag.\n3. Beim Hochscrollen erscheint unten rechts eine schwebende Schaltfläche **Nach unten**.`;
      case 'eco':
        return `Der **Ultra-Sparmodus** reduziert den Datenverbrauch bei schwachem Netz:\n1. Öffnen Sie **Mein Profil** und aktivieren Sie **Ultra-Sparmodus**.\n2. Hintergrund-Sync läuft seltener, gesendete Fotos werden stärker komprimiert und empfangene Medien oder Kanal-Videos laden erst beim Antippen.`;
    }
  }

  if (lang === 'zh') {
    switch (topic) {
      case 'language':
        return `你可以随时在 **Français**、**English**、**Deutsch** 和 **中文** 之间切换 Ondes 与 **Sarcey 助手** 的语言：\n1. 直接点击 **Sarcey 助手** 顶部栏中的 **FR / EN / DE / 中文** 按钮。\n2. 也可以打开 **我的 Ondes 身份**（顶部头像）选择 **应用语言**，或在 **登录界面** 切换。`;
      case 'groups':
        return `**群聊** 与 **群组语音/视频通话** 面向 **Ondes 高级版认证账号** 开放：\n1. 认证生效后（${
          isPremiumCertified ? '你的账号已启用！' : '可通过 **高级版** 按钮开通'
        }），点击聊天列表顶部的 **新建群聊**。\n2. 选择联系人并进入群聊即可发消息或发起群组音视频通话。\n3. 被邀请的好友即使未开通高级版，也可以加入进行中的群通话。`;
      case 'premium':
        return `**Ondes 高级版** 会在你的名字旁显示蓝色认证徽章，并解锁 **群聊**、**群通话** 与 **6 套个性主题**：\n1. 点击个人资料下的 **高级版**。\n2. 如果你有激活码，可直接输入激活。\n3. 否则可通过 Mobile Money 向 **+242 06 428 33 08** 支付 **1,500 FCFA/月**，并提交手机号和交易参考号完成审核。`;
      case 'passphrase':
        return `如果消息显示 **“受密语保护的消息”**，说明发送方在你的联系人卡片中设置了共享密语：\n1. 向对方询问该密语即可解密查看旧消息。\n2. 若希望后续消息直接可见，可请发送方打开你的联系人卡片，在 *密语加密* 中点击 **关闭** 并保存。\n3. Ondes 默认不开启此选项。`;
      case 'auth':
        return `你可以通过以下三种方式立即登录或注册：\n1. **Google** 一键登录。\n2. **邮箱** + 密码。\n3. **手机号 (+242)**：选择 *Congo (+242)*，输入号码（如 **06 123 45 67**）和密码即可直接注册或登录，无需等待短信验证码。`;
      case 'directory':
        return `**通讯录** 标签用于保存你的所有 Ondes 联系人：\n1. 打开 **通讯录**，输入对方姓名和 **OND-XXXX** 编号（或扫描对方二维码）。\n2. 保存后，联系人会直接出现在 **聊天** 列表中，点击即可开始对话。`;
      case 'shorts':
        return `在 **频道** 标签中（类似 Telegram 频道），你可以：\n1. 点击 **创建** 建立公开频道，设置 **@用户名** 和简介——所有人都能按名称或 **@用户名** 搜索并订阅。\n2. 发布本地视频（MP4、WebM、MOV，最大 25 MB）、**YouTube / TikTok / HTTPS 链接** 或文字公告。\n3. 点击上传视频下的 **下载** 即可保存到手机或电脑（YouTube/TikTok 链接提供 **打开** 按钮）。\n4. 频道、动态、订阅、浏览量与表情回应会 **在所有设备间实时同步**（在另一台设备上管理同一频道时请登录同一个 **Google 账号**）。只有 **Ondes 平台所有者** 可以官方认证频道。`;
      case 'status':
        return `发布或刷新 24 小时动态：\n1. 点击聊天列表上方 *24小时动态* 栏中的 **我的动态**（支持文字、照片、语音备忘录及爱心点赞）。\n2. 若多设备间动态未同步，可点击顶部 **刷新** 按钮。`;
      case 'multidevice':
        return `在多台设备上同步使用同一账号：\n1. 打开 **我的资料** → **多设备**，查看关联二维码（**ONDESYNC1:**）与密钥。\n2. 在另一台设备上点击 **扫描二维码** 扫码（或输入编号 **${codeOrPlaceholder}** 与密钥）。\n3. **频道**、内容与订阅会自动实时同步（管理同一频道请使用同一 Google 账号），随时可点击 **刷新** 强制同步。`;
      case 'attachments':
        return `发送和查看文件、画板与语音消息：\n1. 在聊天框中使用 **回形针**（支持最大 6 MB 的 PDF、文本、音频、视频）、**图片**、**手绘涂鸦** 或 **麦克风**。\n2. 语音消息可直接在气泡内播放（支持变声特效与 1× / 1.5× / 2× 倍速），文档支持点击 **阅读**。`;
      case 'contacts':
        return `添加 Ondes 联系人：\n1. 打开 **通讯录**，或在 **聊天** 搜索栏旁点击 **+**。\n2. 输入对方姓名和 Ondes ID（如 **OND-7C2E**）或扫描其二维码名片。\n3. 你的个人 ID 是 **${
          profileCode ?? '可在我的资料中查看'
        }**。`;
      case 'qr':
        return `**二维码胶囊** 让你在无网络时也能发送消息：\n1. 在聊天框输入内容后点击 **生成二维码**。\n2. 对方打开 **扫描二维码** 对准你的屏幕。\n3. 消息会立即写入对方的对话记录中。`;
      case 'p2p':
        return `**本地 P2P 通道** 可在同一 Wi-Fi 或热点下无网直连传输：\n1. 在聊天中点击 **本地 P2P**。\n2. 一台设备生成邀请二维码（**ONDESP1:**），另一台扫码后回传应答码（**ONDESA1:**）。\n3. 连接建立后即可实时收发消息和文件。`;
      case 'calls':
        return `拨打音视频通话：\n1. 打开对方聊天窗口，点击顶部的 **电话**（语音）或 **摄像头**（视频）图标。\n2. 如需 **群组通话**，请打开群聊界面（发起群通话需具备高级版认证）。`;
      case 'notifications':
        return `接收通话通知与送达回执：\n1. 点击聊天列表顶部的 **铃铛** 图标开启消息通知权限。\n2. 对方收到消息后，消息状态会自动更新为 **已送达**。`;
      case 'install':
        return `在 Android、iPhone、Windows 或 Mac 上安装 Ondes：\n点击侧边栏顶部（或 *我的资料* 中）的 **安装 Ondes 应用** 按钮即可。`;
      case 'outbox':
        return `你当前有 **${pendingCount} 条消息** 位于待发送队列中。\n在离线状态下发送的消息会保存在 **待发** 标签内，网络恢复后会自动完成发送。`;
      case 'rencontre':
        return `**发现 / 遇见** 空间汇集了所有 Ondes 用户：\n1. 打开 **发现** 标签。\n2. 按 **昵称** 或 **OND-XXXX** 编号搜索成员并点击 **邀请**。\n3. 对方接受后，双方会 **自动互相添加到通讯录** 中。`;
      case 'ephemeral':
        return `你可以直接在聊天输入栏开启 **阅后即焚消息**：\n1. 点击输入框旁的 **沙漏/计时器** 图标。\n2. 选择保留时长：**30 秒**、**1 天**、**7 天** 或 **30 天**。\n3. 启用后发送的消息将在倒计时结束时自动销毁。`;
      case 'search':
        return `查找聊天内容或快速回到底部：\n1. 点击聊天窗口顶部的 **放大镜（搜索）** 图标，输入关键词即可逐条跳转结果。\n2. 聊天中会自动显示 **日期分隔线**（*今天*、*昨天* 等）。\n3. 向上翻看历史记录时，右下角会出现悬浮 **回到底部** 按钮。`;
      case 'eco':
        return `**极简省流模式** 适合弱网或流量有限时使用：\n1. 打开 **我的资料** 并开启 **极简省流模式**。\n2. 系统会降低后台同步频率、进一步压缩发送的图片，收到的媒体和频道视频仅在你点击后才加载。`;
    }
  }

  // Default: French
  switch (topic) {
    case 'language':
      return `Vous pouvez changer la langue d’Ondes et de **Sarcey Assistant** à tout moment (**Français**, **English**, **Deutsch**, **中文**) :\n1. Utilisez le sélecteur **FR / EN / DE / 中文** directement dans l’en-tête de **Sarcey Assistant**.\n2. Ou ouvrez **Mon identité Ondes** (icône profil en haut) rubrique **Langue de l’application**, ou changez dès l’**écran de connexion**.`;
    case 'groups':
      return `Les **groupes de chat** et les **appels audio/vidéo groupés** sont réservés aux comptes **certifiés Ondes Premium** :\n1. Une fois votre compte certifié (${
        isPremiumCertified ? 'déjà actif sur votre compte !' : 'via le bouton **Premium**'
      }), touchez l’icône **Nouveau groupe** en haut de vos discussions.\n2. Sélectionnez vos contacts et ouvrez la conversation de groupe pour écrire ou lancer un appel audio/vidéo groupé.\n3. Les membres que vous invitez peuvent rejoindre l’appel même s’ils ne sont pas encore certifiés.`;
    case 'premium':
      return `**Ondes Premium** affiche un badge bleu certifié à côté de votre nom et débloque les **groupes**, les **appels groupés** et **6 thèmes personnalisés** :\n1. Touchez **Premium** sous votre profil.\n2. Si vous avez un code d’activation réservé, saisissez-le directement.\n3. Sinon, réglez **1 500 FCFA/mois** via Mobile Money au **+242 06 428 33 08** puis envoyez votre numéro et référence de transaction pour validation.`;
    case 'passphrase':
      return `Si un message affiche **« Message protégé par phrase secrète »**, cela signifie que l’expéditeur a configuré un mot de passe partagé sur votre fiche contact :\n1. Demandez-lui cette phrase secrète pour débloquer l’ancien message.\n2. Pour que les prochains messages soient lisibles directement, l’expéditeur peut ouvrir votre fiche contact, toucher **Désactiver** dans *Chiffrement par phrase secrète* puis enregistrer.\n3. Par défaut sur Ondes, cette option est désactivée pour éviter tout blocage involontaire.`;
    case 'auth':
      return `La connexion fonctionne immédiatement avec trois méthodes :\n1. **Google** en un clic.\n2. **Par e-mail** avec votre adresse et mot de passe.\n3. **Par téléphone (+242)** : choisissez *Congo (+242)*, saisissez votre numéro (ex. **06 123 45 67**) et votre mot de passe pour vous inscrire ou vous connecter sans attendre de SMS.`;
    case 'directory':
      return `L’onglet **Répertoire** sert à enregistrer tous vos contacts Ondes :\n1. Ouvrez **Répertoire** puis saisissez le nom et le code **OND-XXXX** de votre correspondant (ou scannez son QR).\n2. Une fois enregistrés, vos contacts OND apparaissent directement dans l’écran **Chats** pour démarrer une discussion en un clic.`;
    case 'shorts':
      return `Dans l’onglet **Canaux** (façon Telegram), vous pouvez :\n1. Cliquer sur **Créer** pour lancer un canal public avec un **@identifiant** et une description — n’importe quel utilisateur peut le rechercher et s’y abonner.\n2. Toucher **Inviter** dans le canal pour générer et partager un **lien d’invitation** (?canal=…) via WhatsApp, SMS ou directement à un contact Ondes : vos invités arrivent aussitôt sur le canal.\n3. Publier des vidéos (MP4, WebM, MOV jusqu’à 25 Mo), des liens **YouTube / TikTok / HTTPS** ou des annonces texte, avec un bouton **Télécharger** sur chaque vidéo publiée.\n4. Les canaux, publications, abonnements, vues et réactions se **synchronisent en temps réel sur tous vos appareils** via le cloud (utilisez le même compte **Google** pour gérer votre canal ailleurs). Seul le **propriétaire d’Ondes** peut certifier officiellement une chaîne.`;
    case 'status':
      return `Pour publier ou actualiser un statut valable 24 heures :\n1. Touchez **Mon statut** dans le bandeau *Statuts 24h* au-dessus de vos contacts (avec texte, photo ou mémo vocal, et possibilité d’aimer avec le cœur).\n2. En cas de décalage entre appareils, touchez **Actualiser** dans la barre du haut ou sur le bandeau des statuts.`;
    case 'multidevice':
      return `Pour utiliser et synchroniser votre compte sur plusieurs appareils :\n1. Ouvrez **Mon profil** puis l’onglet **Multi-appareils** pour afficher votre QR de liaison (**ONDESYNC1:**) et votre clé secrète.\n2. Sur le second appareil, scannez ce QR via **Scanner QR** (ou saisissez le code **${codeOrPlaceholder}** et la clé).\n3. Les **Canaux**, publications et abonnements se synchronisent automatiquement en temps réel (connectez le même compte Google pour publier dans vos canaux). Utilisez **Actualiser** pour forcer la mise à jour.`;
    case 'attachments':
      return `Pour envoyer et lire des fichiers, dessins ou vocaux :\n1. Dans une discussion, utilisez le **Trombone** (PDF, texte, audio, vidéo jusqu’à 6 Mo), l’**Image**, le **Dessin express** ou le **Micro**.\n2. Les mémos vocaux se lisent directement dans la bulle (avec effets de voix et vitesse 1× / 1.5× / 2×) et les documents disposent d’un bouton **Lire**.`;
    case 'contacts':
      return `Pour ajouter un contact Ondes :\n1. Ouvrez **Répertoire** ou touchez **+** à droite de la recherche dans **Chats**.\n2. Entrez son nom et son code Ondes (ex. **OND-7C2E**) ou scannez sa carte QR.\n3. Votre propre identifiant est **${
        profileCode ?? 'visible dans Mon profil'
      }**.`;
    case 'qr':
      return `La **capsule QR** permet d’envoyer un message sans internet :\n1. Écrivez votre message dans une discussion puis touchez **En QR**.\n2. Le destinataire ouvre **Scanner QR** et filme votre écran.\n3. Le message s’ajoute aussitôt dans sa conversation.`;
    case 'p2p':
      return `Le **tunnel P2P local** relie deux appareils sur le même Wi-Fi ou partage de connexion, même sans internet :\n1. Touchez **P2P local** dans la discussion.\n2. L’un crée l’invitation QR (**ONDESP1:**), l’autre scanne et renvoie la réponse (**ONDESA1:**).\n3. Les messages et fichiers circulent ensuite en direct.`;
    case 'calls':
      return `Pour appeler un contact :\n1. Ouvrez sa discussion puis touchez l’icône **Téléphone** (audio) ou **Caméra** (vidéo).\n2. Pour un **appel groupé**, ouvrez une discussion de groupe (réservé aux comptes certifiés Premium pour lancer l’appel).`;
    case 'notifications':
      return `Pour recevoir les notifications d’appels et d’accusés de réception :\n1. Touchez l’icône **Cloche** en haut de votre liste de discussions pour autoriser les notifications.\n2. Dès que le destinataire reçoit votre message, le statut passe à **Reçu par le destinataire**.`;
    case 'install':
      return `Pour installer Ondes sur Android, iPhone, Windows ou Mac :\nTouchez le grand bouton **Installer l’app Ondes** affiché en haut de la barre latérale (ou dans *Mon profil*).`;
    case 'outbox':
      return `Vous avez actuellement **${pendingCount} message${
        pendingCount > 1 ? 's' : ''
      }** en file d’attente.\nLorsque vous écrivez hors ligne, chaque message est enregistré dans l’onglet **File** et part automatiquement dès le retour d’internet.`;
    case 'rencontre':
      return `L’espace **Ondes Rencontre** réunit tous les utilisateurs Ondes au même endroit :\n1. Ouvrez l’onglet **Rencontre**.\n2. Recherchez n’importe quel membre par son **nom** ou son identifiant **OND-XXXX**, puis touchez **Inviter**.\n3. Dès qu’il accepte l’invitation, vous êtes **ajoutés automatiquement dans le Répertoire** l’un de l’autre.`;
    case 'ephemeral':
      return `Vous pouvez activer les **messages éphémères** directement dans la barre d’envoi d’une discussion :\n1. Touchez l’icône **Horloge / Sablier** près du champ texte.\n2. Choisissez la durée souhaitée : **30 secondes**, **1 jour**, **7 jours** ou **30 jours**.\n3. Chaque message envoyé avec cette option disparaît automatiquement à la fin du délai choisi.`;
    case 'search':
      return `Pour retrouver un message ou revenir en bas d’une longue discussion :\n1. Touchez l’icône **Loupe (Rechercher)** dans l’en-tête de la conversation puis tapez un mot pour naviguer d’un résultat à l’autre.\n2. Des **séparateurs de date** (*Aujourd’hui*, *Hier*…) indiquent chaque changement de jour.\n3. Si vous remontez loin dans l’historique, un bouton flottant **Bas** apparaît en bas à droite pour revenir immédiatement aux derniers messages.`;
    case 'eco':
      return `Le **Mode Ultra-Éco** permet de consommer le minimum de Mo sur un petit forfait ou une connexion lente :\n1. Ouvrez **Mon profil** puis activez **Mode Ultra-Éco**.\n2. Les synchronisations en arrière-plan sont fortement espacées, vos photos envoyées sont plus légères, et les médias reçus ou vidéos des Canaux ne se chargent que lorsque vous touchez dessus.`;
  }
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
  const { lang, locale, setLang } = useI18n();
  const ui = SARCEY_UI[lang];
  const quickPrompts = QUICK_PROMPTS_BY_LANG[lang];

  const storageKey = `ondes_sarcey_chat_${profile?.code ?? 'local'}`;

  const createWelcomeMessage = (targetLang: AppLanguage = lang): AssistantMessage => ({
    id: 'sarcey-welcome',
    role: 'assistant',
    text: buildWelcomeText(targetLang, profile),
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
    return [createWelcomeMessage(lang)];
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

  // Keep the initial welcome card synchronized whenever the user switches language or updates profile name
  useEffect(() => {
    const nextWelcomeText = buildWelcomeText(lang, profile);
    setMessages((prev) => {
      let changed = false;
      const updated = prev.map((m) => {
        if (m.id === 'sarcey-welcome' && m.text !== nextWelcomeText) {
          changed = true;
          return { ...m, text: nextWelcomeText };
        }
        return m;
      });
      return changed ? updated : prev;
    });
  }, [lang, profile?.name]);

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
        lang,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      const err = new Error(
        errData.error ?? ui.unavailableError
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
        throw new Error(ui.emptyReplyError);
      }
      return { streamedText: true };
    }

    const data = (await res.json()) as { reply?: string; error?: string };
    if (!data.reply) {
      throw new Error(data.error ?? ui.unavailableError);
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
        isPremiumCertified,
        lang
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
    const timeoutId = window.setTimeout(() => controller.abort(), 30_000);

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
        setErrorMsg(ui.timeoutError);
      } else {
        setErrorMsg(err instanceof Error ? err.message : ui.connectError);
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
    const welcome = createWelcomeMessage(lang);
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
      <div className="flex min-h-[64px] shrink-0 flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-sm shadow-teal-900/15">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {ui.assistantName}
              </h1>
              <Sparkles className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>{ui.onlineStatus}</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{ui.offlineStatus}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            role="group"
            aria-label={ui.languageAria}
            className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5"
          >
            {APP_LANGUAGES.map((opt) => {
              const active = lang === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLang(opt.id)}
                  title={opt.nativeLabel}
                  aria-pressed={active}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
          {onOpenPremium && (
            <button
              type="button"
              onClick={onOpenPremium}
              className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-200/80 dark:border-sky-800/80 bg-sky-50/60 dark:bg-sky-950/35 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 whitespace-nowrap"
            >
              <Crown className="h-3.5 w-3.5" />
              <span>{isPremiumCertified ? ui.certified : ui.premium}</span>
            </button>
          )}
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="hidden sm:inline-flex lg:hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span>{ui.scanQr}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            aria-label={ui.newChatAria}
            title={ui.resetTitle}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 lg:border-transparent bg-white dark:bg-slate-900 lg:bg-transparent dark:lg:bg-transparent px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 lg:hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{ui.reset}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={ui.closeAria}
              title={ui.closeTitle}
              className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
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
            const timeStr = new Intl.DateTimeFormat(locale, {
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
                              ? ui.localGuideSource
                              : ui.assistantName}
                          </span>
                        </span>
                        {!isCurrentlyStreaming && m.text && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(m.id, m.text)}
                            className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 transition-colors"
                            aria-label={ui.copyAria}
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="h-3 w-3 text-teal-600" />
                                <span className="text-teal-600">{ui.copied}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>{ui.copy}</span>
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
                {ui.thinking}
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
                    {ui.retry}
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
                          isPremiumCertified,
                          lang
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
                    {ui.fallbackToOffline}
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
            {quickPrompts.map((q) => (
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
              placeholder={ui.inputPlaceholder}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              <span>{ui.ask}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
