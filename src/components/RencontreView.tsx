import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Eye,
  EyeOff,
  MapPin,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Send,
  ShieldBan,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  Contact,
  FriendInvitation,
  RencontreUserItem,
  UserProfile,
} from '../types/messaging';
import { compressAvatarToDataUrl } from '../utils/fileHelpers';
import { renderTextWithLinks } from '../utils/linkHelpers';
import { VerifiedBadge } from './VerifiedBadge';

export interface RencontreProfilePatch {
  bio?: string;
  city?: string;
  interests?: string[];
  mood?: string;
  avatarData?: string;
  rencontreVisible?: boolean;
}

interface RencontreViewProps {
  myCode: string;
  profile: UserProfile;
  isOnline: boolean;
  contacts: Contact[];
  incomingInvitations: FriendInvitation[];
  outgoingInvitations: FriendInvitation[];
  buildHeaders: (includeJson?: boolean) => Record<string, string>;
  onSendInvitation: (
    targetUser: RencontreUserItem,
    note?: string
  ) => Promise<void>;
  onRespondInvitation: (
    invitationId: string,
    action: 'accept' | 'reject' | 'cancel'
  ) => Promise<void>;
  onOpenContactByCode: (code: string) => void;
  onRefreshInvitations: () => Promise<void>;
  onUpdateRencontreProfile: (
    patch: RencontreProfilePatch
  ) => Promise<{ ok: boolean; error?: string }>;
  onFetchCloudUsers?: () => Promise<RencontreUserItem[]>;
  onNotify?: (msg: string) => void;
  isOwnerAccount?: boolean;
  onOwnerRemoveFromRencontre?: (
    targetUser: RencontreUserItem
  ) => Promise<{ ok: boolean; error?: string }>;
  focusInvitationsNonce?: number;
}

type QuickFilter = 'all' | 'online' | 'same_city' | 'certified';

interface BlockedUserEntry {
  code: string;
  name: string;
}

const AVATAR_TONES = [
  'bg-teal-50 text-teal-800 border-teal-200/70 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/60',
  'bg-sky-50 text-sky-800 border-sky-200/70 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
  'bg-indigo-50 text-indigo-800 border-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
  'bg-amber-50 text-amber-800 border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
  'bg-rose-50 text-rose-800 border-rose-200/70 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
];

function getUserTone(code: string): string {
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'ON'
  );
}

function normalizeFold(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const MemberAvatar: React.FC<{
  name: string;
  code: string;
  avatarData?: string;
  sizeClass?: string;
  textClass?: string;
  borderClass?: string;
}> = ({
  name,
  code,
  avatarData,
  sizeClass = 'h-12 w-12',
  textClass = 'text-xs',
  borderClass = 'border',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [avatarData]);

  if (avatarData && !imgFailed) {
    return (
      <img
        src={avatarData}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover ${borderClass} border-slate-200 dark:border-slate-700`}
      />
    );
  }
  return (
    <div
      className={`flex ${sizeClass} items-center justify-center rounded-full ${borderClass} font-display ${textClass} font-bold ${getUserTone(
        code.toUpperCase()
      )}`}
    >
      {getInitials(name)}
    </div>
  );
};

export const RencontreView: React.FC<RencontreViewProps> = ({
  myCode,
  profile,
  isOnline,
  contacts,
  incomingInvitations,
  outgoingInvitations,
  buildHeaders,
  onSendInvitation,
  onRespondInvitation,
  onOpenContactByCode,
  onRefreshInvitations,
  onUpdateRencontreProfile,
  onFetchCloudUsers,
  onNotify,
  isOwnerAccount = false,
  onOwnerRemoveFromRencontre,
  focusInvitationsNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<'discover' | 'invitations'>(() =>
    incomingInvitations.length > 0 ? 'invitations' : 'discover'
  );
  useEffect(() => {
    if (focusInvitationsNonce > 0) {
      setSubTab('invitations');
    }
  }, [focusInvitationsNonce]);
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [users, setUsers] = useState<RencontreUserItem[]>([]);
  const [callerCityServer, setCallerCityServer] = useState<string>('');
  const [blockedCount, setBlockedCount] = useState<number>(0);
  const [blockedCodesSet, setBlockedCodesSet] = useState<Set<string>>(new Set());
  const [dismissedCodes, setDismissedCodes] = useState<Set<string>>(new Set());
  const [showAllSuggestions, setShowAllSuggestions] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Modales locales
  const [previewUser, setPreviewUser] = useState<RencontreUserItem | null>(null);
  const [mutualListUser, setMutualListUser] = useState<RencontreUserItem | null>(
    null
  );
  const [inviteComposerUser, setInviteComposerUser] =
    useState<RencontreUserItem | null>(null);
  const [inviteNote, setInviteNote] = useState('');

  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [editCity, setEditCity] = useState(profile.city ?? '');
  const [editMood, setEditMood] = useState(profile.mood ?? '');
  const [editBio, setEditBio] = useState(profile.bio ?? '');
  const [editInterestsText, setEditInterestsText] = useState(
    (profile.interests ?? []).join(', ')
  );
  const [editVisible, setEditVisible] = useState(
    profile.rencontreVisible !== false
  );
  const [editAvatarData, setEditAvatarData] = useState(profile.avatarData ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFormError, setProfileFormError] = useState('');

  const [showBlockedModal, setShowBlockedModal] = useState(false);
  const [blockedList, setBlockedList] = useState<BlockedUserEntry[]>([]);
  const [loadingBlocked, setLoadingBlocked] = useState(false);
  const [confirmBlockUser, setConfirmBlockUser] = useState<{
    code: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    setEditCity(profile.city ?? '');
    setEditMood(profile.mood ?? '');
    setEditBio(profile.bio ?? '');
    setEditInterestsText((profile.interests ?? []).join(', '));
    setEditVisible(profile.rencontreVisible !== false);
    setEditAvatarData(profile.avatarData ?? '');
  }, [
    profile.avatarData,
    profile.bio,
    profile.city,
    profile.interests,
    profile.mood,
    profile.rencontreVisible,
  ]);

  const localContactsByCode = useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of contacts) {
      if (!c.isGroup && c.code) {
        map.set(c.code.toUpperCase(), c);
      }
    }
    return map;
  }, [contacts]);

  const localContactCodes = useMemo(
    () => new Set<string>(localContactsByCode.keys()),
    [localContactsByCode]
  );

  const resolveMutualContacts = useCallback(
    (user: RencontreUserItem) => {
      if (!Array.isArray(user.mutualContacts)) return [];
      return user.mutualContacts.map((mc) => {
        const codeUpper = mc.code.toUpperCase();
        const local = localContactsByCode.get(codeUpper);
        return {
          code: codeUpper,
          name: local?.name?.trim() || mc.name || `Ondes-${codeUpper.slice(4)}`,
          isPremium: Boolean(local?.isPremium || mc.isPremium),
          avatarData: local?.avatarData || mc.avatarData,
        };
      });
    },
    [localContactsByCode]
  );

  const myInterestsSet = useMemo(
    () =>
      new Set(
        (profile.interests ?? [])
          .map((t) => normalizeFold(t))
          .filter(Boolean)
      ),
    [profile.interests]
  );

  const incomingBySender = useMemo(() => {
    const map = new Map<string, FriendInvitation>();
    for (const inv of incomingInvitations) {
      map.set(inv.fromCode.toUpperCase(), inv);
    }
    return map;
  }, [incomingInvitations]);

  const outgoingByTarget = useMemo(() => {
    const map = new Map<string, FriendInvitation>();
    for (const inv of outgoingInvitations) {
      map.set(inv.toCode.toUpperCase(), inv);
    }
    return map;
  }, [outgoingInvitations]);

  const fetchUsers = useCallback(
    async (queryText: string) => {
      if (!isOnline || !myCode) return;
      setLoading(true);
      setErrorMsg('');
      try {
        const params = new URLSearchParams({
          code: myCode,
          limit: '5000',
        });
        if (queryText.trim()) {
          params.set('q', queryText.trim());
        }

        const [serverResult, cloudResult, blockedResult] = await Promise.allSettled([
          fetch(`/api/rencontre/users?${params.toString()}`, {
            headers: buildHeaders(false),
          }),
          onFetchCloudUsers ? onFetchCloudUsers() : Promise.resolve([]),
          fetch(`/api/rencontre/blocked?code=${encodeURIComponent(myCode)}`, {
            headers: buildHeaders(false),
          }),
        ]);

        let serverUsers: RencontreUserItem[] = [];
        let serverCity = '';
        let serverBlockedCount = 0;
        let serverFailedMsg = '';

        if (serverResult.status === 'fulfilled') {
          const res = serverResult.value;
          if (res.ok) {
            const data = (await res.json()) as {
              users: RencontreUserItem[];
              callerCity?: string;
              blockedCount?: number;
            };
            serverUsers = Array.isArray(data.users) ? data.users : [];
            serverCity =
              typeof data.callerCity === 'string' ? data.callerCity : '';
            serverBlockedCount =
              typeof data.blockedCount === 'number' ? data.blockedCount : 0;
          } else {
            const payload = (await res.json().catch(() => null)) as {
              error?: string;
            } | null;
            serverFailedMsg =
              payload?.error || 'Impossible de charger les utilisateurs Ondes.';
          }
        }

        const nextBlockedSet = new Set<string>();
        if (blockedResult.status === 'fulfilled' && blockedResult.value.ok) {
          const bData = (await blockedResult.value.json().catch(() => null)) as {
            blocked?: BlockedUserEntry[];
          } | null;
          if (Array.isArray(bData?.blocked)) {
            for (const entry of bData.blocked) {
              if (entry?.code) nextBlockedSet.add(entry.code.toUpperCase());
            }
            setBlockedList(bData.blocked);
          }
        }
        setBlockedCodesSet(nextBlockedSet);

        const cloudUsers =
          cloudResult.status === 'fulfilled' && Array.isArray(cloudResult.value)
            ? cloudResult.value
            : [];

        if (serverFailedMsg && cloudUsers.length === 0) {
          throw new Error(serverFailedMsg);
        }

        const mergedByCode = new Map<string, RencontreUserItem>();
        const cleanMyCode = myCode.trim().toUpperCase();

        for (const cu of cloudUsers) {
          const c = cu.code.toUpperCase();
          if (c === cleanMyCode || c === 'OND-GUIDE' || nextBlockedSet.has(c)) {
            continue;
          }
          const isContact = localContactCodes.has(c);
          const incoming = incomingBySender.get(c);
          const outgoing = outgoingByTarget.get(c);
          let relation: RencontreUserItem['relation'] = 'none';
          let invitationId: string | undefined;
          if (isContact) {
            relation = 'contact';
          } else if (incoming) {
            relation = 'incoming_pending';
            invitationId = incoming.id;
          } else if (outgoing) {
            relation = 'outgoing_pending';
            invitationId = outgoing.id;
          }
          mergedByCode.set(c, {
            ...cu,
            code: c,
            relation,
            invitationId,
          });
        }

        for (const su of serverUsers) {
          const c = su.code.toUpperCase();
          if (c === cleanMyCode || c === 'OND-GUIDE' || nextBlockedSet.has(c)) {
            continue;
          }
          const cloudPrev = mergedByCode.get(c);
          mergedByCode.set(c, {
            ...(cloudPrev ?? {}),
            ...su,
            code: c,
            name: su.name || cloudPrev?.name || `Ondes-${c.slice(4)}`,
            bio: su.bio || cloudPrev?.bio,
            city: su.city || cloudPrev?.city,
            mood: su.mood || cloudPrev?.mood,
            avatarData: su.avatarData || cloudPrev?.avatarData,
            interests:
              Array.isArray(su.interests) && su.interests.length > 0
                ? su.interests
                : cloudPrev?.interests,
            isPremium: Boolean(su.isPremium || cloudPrev?.isPremium),
          });
        }

        const qNorm = normalizeFold(queryText);
        const allMerged = Array.from(mergedByCode.values()).filter((u) => {
          if (!qNorm) return true;
          const nNorm = normalizeFold(u.name);
          const cNorm = u.code.toLowerCase();
          const shortCode = cNorm.replace(/^ond-/, '');
          const cityNorm = normalizeFold(u.city);
          const bioNorm = normalizeFold(u.bio);
          const moodNorm = normalizeFold(u.mood);
          const tagMatch = (u.interests ?? []).some((t) =>
            normalizeFold(t).includes(qNorm)
          );
          return (
            nNorm.includes(qNorm) ||
            cNorm.includes(qNorm) ||
            shortCode.includes(qNorm) ||
            cityNorm.includes(qNorm) ||
            bioNorm.includes(qNorm) ||
            moodNorm.includes(qNorm) ||
            tagMatch
          );
        });

        setUsers(allMerged);
        setCallerCityServer(serverCity);
        setBlockedCount(Math.max(serverBlockedCount, nextBlockedSet.size));
        setPreviewUser((prev) =>
          prev
            ? allMerged.find(
                (u) => u.code.toUpperCase() === prev.code.toUpperCase()
              ) ?? null
            : null
        );
        setMutualListUser((prev) =>
          prev
            ? allMerged.find(
                (u) => u.code.toUpperCase() === prev.code.toUpperCase()
              ) ?? null
            : null
        );
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement de Rencontre.'
        );
      } finally {
        setLoading(false);
      }
    },
    [
      buildHeaders,
      incomingBySender,
      isOnline,
      localContactCodes,
      myCode,
      onFetchCloudUsers,
      outgoingByTarget,
    ]
  );

  useEffect(() => {
    if (!isOnline) return;
    const timer = window.setTimeout(() => {
      void fetchUsers(search);
    }, search.trim() ? 220 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchUsers, isOnline, search]);

  const effectiveMyCity = (profile.city || callerCityServer || '').trim();
  const effectiveMyCityNorm = normalizeFold(effectiveMyCity);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (blockedCodesSet.has(u.code.toUpperCase())) return false;
      if (quickFilter === 'online') return Boolean(u.isOnline);
      if (quickFilter === 'same_city') {
        if (!effectiveMyCityNorm) return false;
        return normalizeFold(u.city) === effectiveMyCityNorm;
      }
      if (quickFilter === 'certified') return Boolean(u.isPremium);
      return true;
    });
  }, [blockedCodesSet, effectiveMyCityNorm, quickFilter, users]);

  // Suggestions multi-comptes (tous les comptes non-contacts, classés par pertinence)
  const suggestedUsers = useMemo(() => {
    const scored = users
      .filter((u) => {
        const codeUpper = u.code.toUpperCase();
        if (blockedCodesSet.has(codeUpper)) return false;
        if (dismissedCodes.has(codeUpper)) return false;
        const isContact =
          u.relation === 'contact' || localContactCodes.has(codeUpper);
        return !isContact;
      })
      .map((u) => {
        let score = 0;
        if (u.relation === 'incoming_pending' || incomingBySender.has(u.code.toUpperCase())) {
          score += 100;
        }
        if (typeof u.mutualCount === 'number' && u.mutualCount > 0) {
          score += 50 + Math.min(20, u.mutualCount * 5);
        }
        if (effectiveMyCityNorm && normalizeFold(u.city) === effectiveMyCityNorm) {
          score += 35;
        }
        if (u.isOnline) score += 28;
        if (u.mood) score += 12;
        if (u.bio) score += 8;
        if (Array.isArray(u.interests) && u.interests.length > 0) score += 6;
        if (u.isPremium) score += 10;
        return { user: u, score };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.user.updatedAt ?? 0) - (a.user.updatedAt ?? 0);
      })
      .map((item) => item.user);

    return scored;
  }, [
    blockedCodesSet,
    dismissedCodes,
    effectiveMyCityNorm,
    incomingBySender,
    localContactCodes,
    users,
  ]);

  const visibleSuggestions = showAllSuggestions
    ? suggestedUsers
    : suggestedUsers.slice(0, 12);

  const storyUsers = useMemo(() => {
    return [...users]
      .filter((u) => !blockedCodesSet.has(u.code.toUpperCase()))
      .sort((a, b) => {
        const aRich = a.mood ? 3 : a.isOnline ? 2 : a.isPremium ? 1 : 0;
        const bRich = b.mood ? 3 : b.isOnline ? 2 : b.isPremium ? 1 : 0;
        if (aRich !== bRich) return bRich - aRich;
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
      });
  }, [blockedCodesSet, users]);

  const getSuggestionReason = (u: RencontreUserItem): string => {
    const codeUpper = u.code.toUpperCase();
    if (u.relation === 'incoming_pending' || incomingBySender.has(codeUpper)) {
      return 'Vous a envoyé une invitation';
    }
    if (typeof u.mutualCount === 'number' && u.mutualCount > 0) {
      return `${u.mutualCount} contact${u.mutualCount > 1 ? 's' : ''} en commun`;
    }
    if (effectiveMyCityNorm && normalizeFold(u.city) === effectiveMyCityNorm) {
      return `Dans votre ville (${u.city})`;
    }
    if (u.isOnline) return 'En ligne maintenant';
    if (u.city) return `À ${u.city}`;
    if (u.isPremium) return 'Compte certifié Ondes';
    return 'Suggéré sur Ondes';
  };

  const handleRefreshAll = async () => {
    await Promise.all([fetchUsers(search), onRefreshInvitations()]);
  };

  const openInviteComposer = (user: RencontreUserItem) => {
    setInviteNote('');
    setInviteComposerUser(user);
  };

  const handleSubmitInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteComposerUser || busyKey) return;
    const target = inviteComposerUser;
    const cleanNote = inviteNote.trim().slice(0, 160);
    setBusyKey(target.code);
    try {
      await onSendInvitation(target, cleanNote || undefined);
      setInviteComposerUser(null);
      setInviteNote('');
      await fetchUsers(search);
    } finally {
      setBusyKey(null);
    }
  };

  const handleRespond = async (
    invId: string,
    action: 'accept' | 'reject' | 'cancel'
  ) => {
    if (busyKey) return;
    setBusyKey(invId);
    try {
      await onRespondInvitation(invId, action);
      await fetchUsers(search);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveMiniProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileFormError('');
    try {
      const parsedInterests = Array.from(
        new Set(
          editInterestsText
            .split(/[,;#]/)
            .map((s) => s.trim().slice(0, 24))
            .filter(Boolean)
        )
      ).slice(0, 5);

      const res = await onUpdateRencontreProfile({
        city: editCity.trim().slice(0, 48),
        mood: editMood.trim().slice(0, 60),
        bio: editBio.trim().slice(0, 140),
        interests: parsedInterests,
        avatarData: editAvatarData,
        rencontreVisible: editVisible,
      });
      if (!res.ok) {
        setProfileFormError(
          res.error || 'Impossible d’enregistrer votre profil Rencontre.'
        );
        return;
      }
      setShowProfileEditor(false);
      await fetchUsers(search);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleQuickMakeVisible = async () => {
    if (!isOnline || savingProfile) return;
    setSavingProfile(true);
    try {
      const res = await onUpdateRencontreProfile({ rencontreVisible: true });
      if (res.ok) {
        await fetchUsers(search);
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const fetchBlockedUsers = useCallback(async () => {
    if (!isOnline || !myCode) return;
    setLoadingBlocked(true);
    try {
      const res = await fetch(
        `/api/rencontre/blocked?code=${encodeURIComponent(myCode)}`,
        { headers: buildHeaders(false) }
      );
      if (res.ok) {
        const data = (await res.json()) as { blocked?: BlockedUserEntry[] };
        const list = Array.isArray(data.blocked) ? data.blocked : [];
        setBlockedList(list);
        setBlockedCount(list.length);
        setBlockedCodesSet(new Set(list.map((b) => b.code.toUpperCase())));
      }
    } finally {
      setLoadingBlocked(false);
    }
  }, [buildHeaders, isOnline, myCode]);

  const handleBlockAction = async (
    targetCode: string,
    targetName: string,
    blocked: boolean
  ) => {
    if (!isOnline || busyKey) return;
    setBusyKey(`block-${targetCode}`);
    try {
      const res = await fetch('/api/rencontre/block', {
        method: 'POST',
        headers: buildHeaders(true),
        body: JSON.stringify({
          callerCode: myCode,
          targetCode,
          blocked,
        }),
      });
      if (!res.ok) {
        onNotify?.('Impossible de mettre à jour le blocage.');
        return;
      }
      setConfirmBlockUser(null);
      if (blocked && previewUser?.code.toUpperCase() === targetCode.toUpperCase()) {
        setPreviewUser(null);
      }
      onNotify?.(
        blocked
          ? `${targetName} a été bloqué(e) dans Ondes Rencontre.`
          : `${targetName} a été débloqué(e).`
      );
      await Promise.all([
        fetchUsers(search),
        onRefreshInvitations(),
        showBlockedModal ? fetchBlockedUsers() : Promise.resolve(),
      ]);
    } catch {
      onNotify?.('Erreur réseau lors de la mise à jour du blocage.');
    } finally {
      setBusyKey(null);
    }
  };

  const totalInvitations =
    incomingInvitations.length + outgoingInvitations.length;

  const renderRelationControls = (
    user: RencontreUserItem,
    compact = false
  ) => {
    const codeUpper = user.code.toUpperCase();
    const isContact =
      user.relation === 'contact' || localContactCodes.has(codeUpper);
    const incoming = incomingBySender.get(codeUpper);
    const outgoing = outgoingByTarget.get(codeUpper);
    const effIncomingId =
      incoming?.id ??
      (user.relation === 'incoming_pending' ? user.invitationId : undefined);
    const effOutgoingId =
      outgoing?.id ??
      (user.relation === 'outgoing_pending' ? user.invitationId : undefined);

    if (isContact) {
      return (
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400">
            <UserCheck className="h-3.5 w-3.5" />
            <span>Dans le répertoire</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setPreviewUser(null);
              onOpenContactByCode(codeUpper);
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Discuter</span>
          </button>
        </div>
      );
    }

    if (effIncomingId) {
      return (
        <div className="space-y-2">
          {incoming?.note && !compact && (
            <div className="rounded-xl border border-teal-200/70 dark:border-teal-800/60 bg-teal-50/60 dark:bg-teal-950/30 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
              « {incoming.note} »
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!isOnline || busyKey === effIncomingId}
              onClick={() => handleRespond(effIncomingId, 'accept')}
              className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Accepter</span>
            </button>
            <button
              type="button"
              disabled={!isOnline || busyKey === effIncomingId}
              onClick={() => handleRespond(effIncomingId, 'reject')}
              className="min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Refuser
            </button>
          </div>
        </div>
      );
    }

    if (effOutgoingId) {
      return (
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            <span>Invitation envoyée</span>
          </span>
          <button
            type="button"
            disabled={!isOnline || busyKey === effOutgoingId}
            onClick={() => handleRespond(effOutgoingId, 'cancel')}
            className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Annuler
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        disabled={!isOnline || busyKey === codeUpper}
        onClick={() => openInviteComposer(user)}
        className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
      >
        <UserPlus className="h-4 w-4" />
        <span>{busyKey === codeUpper ? 'Envoi…' : 'Inviter'}</span>
      </button>
    );
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 overflow-y-auto pb-20 lg:pb-8">
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-5 sm:py-6 lg:py-8 space-y-4 sm:space-y-5">
        {/* Header Rencontre */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
                <Compass className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Ondes Rencontre
                </h1>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Retrouvez les membres Ondes par nom, code ou ville et invitez-les dans votre répertoire
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowProfileEditor(true)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Pencil className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                <span>Mon profil</span>
              </button>

              {blockedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowBlockedModal(true);
                    void fetchBlockedUsers();
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ShieldBan className="h-3.5 w-3.5" />
                  <span>Bloqués ({blockedCount})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={!isOnline || loading}
                aria-label="Actualiser Rencontre"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Actualiser</span>
              </button>
            </div>
          </div>

          {/* Sub-navigation Découvrir / Invitations */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100/90 dark:bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setSubTab('discover')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                subTab === 'discover'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Découvrir
            </button>
            <button
              type="button"
              onClick={() => setSubTab('invitations')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                subTab === 'invitations'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>Invitations</span>
              {incomingInvitations.length > 0 ? (
                <span className="inline-flex min-w-[20px] h-5 items-center justify-center rounded-md bg-rose-600 px-1.5 text-[10px] font-bold text-white tabular-nums">
                  {incomingInvitations.length}
                </span>
              ) : totalInvitations > 0 ? (
                <span className="text-[11px] text-slate-400 tabular-nums">
                  ({totalInvitations})
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Alerte hors ligne */}
        {!isOnline && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300">
            <WifiOff className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Connexion requise pour Rencontre</p>
              <p className="mt-0.5 opacity-90">
                Reconnectez-vous à internet pour rechercher des membres Ondes,
                voir qui est en ligne et gérer vos invitations.
              </p>
            </div>
          </div>
        )}

        {/* Bannière confidentialité si profil masqué */}
        {profile.rencontreVisible === false && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
            <div className="flex items-start gap-2.5 min-w-0">
              <EyeOff className="h-4 w-4 shrink-0 mt-0.5 text-slate-500" />
              <span>
                Votre profil est actuellement <strong>masqué</strong> dans Ondes
                Rencontre. Les autres membres ne vous voient pas dans la recherche.
              </span>
            </div>
            <button
              type="button"
              disabled={!isOnline || savingProfile}
              onClick={handleQuickMakeVisible}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Rendre visible</span>
            </button>
          </div>
        )}

        {/* Notification discrète d'invitations reçues quand on est sur Découvrir */}
        {subTab === 'discover' && incomingInvitations.length > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-200/80 dark:border-teal-800/70 bg-teal-50/80 dark:bg-teal-950/30 px-4 py-3">
            <div className="min-w-0 text-xs text-teal-900 dark:text-teal-200">
              <span className="font-semibold">
                {incomingInvitations.length} invitation
                {incomingInvitations.length > 1 ? 's' : ''} en attente
              </span>{' '}
              — acceptez pour ajouter automatiquement dans votre répertoire.
            </div>
            <button
              type="button"
              onClick={() => setSubTab('invitations')}
              className="shrink-0 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Voir
            </button>
          </div>
        )}

        {subTab === 'discover' ? (
          <>
            {/* Bulles Humeur du jour style Stories Instagram */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 shadow-xs">
              <div className="flex items-center justify-between mb-2.5 px-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                  <span>Humeurs & membres sur Ondes</span>
                </div>
                {profile.mood && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                    « {profile.mood} »
                  </span>
                )}
              </div>
              <div className="flex items-start gap-3.5 overflow-x-auto pb-1">
                {/* Ma bulle humeur */}
                <button
                  type="button"
                  onClick={() => setShowProfileEditor(true)}
                  className="flex flex-col items-center gap-1.5 w-[72px] shrink-0 group text-center"
                >
                  <div
                    className={`relative flex h-14 w-14 items-center justify-center rounded-full p-[2px] ${
                      profile.mood
                        ? 'bg-gradient-to-tr from-teal-600 to-sky-500'
                        : 'border-2 border-dashed border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <MemberAvatar
                      name={profile.name}
                      code={myCode}
                      avatarData={profile.avatarData}
                      sizeClass="h-full w-full"
                      textClass="text-xs"
                      borderClass="border border-white dark:border-slate-900"
                    />
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white dark:border-slate-900 bg-teal-700 text-white text-[10px] font-bold">
                      +
                    </span>
                  </div>
                  <span className="w-full truncate text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    Mon humeur
                  </span>
                  <span className="w-full truncate text-[10px] text-slate-400">
                    {profile.mood ? profile.mood : 'Ajouter'}
                  </span>
                </button>

                {/* Bulles des membres */}
                {storyUsers.map((u) => {
                  const codeUpper = u.code.toUpperCase();
                  const firstWord = u.name.split(' ')[0] || u.name;
                  return (
                    <button
                      key={`story-${codeUpper}`}
                      type="button"
                      onClick={() => setPreviewUser(u)}
                      className="flex flex-col items-center gap-1.5 w-[72px] shrink-0 text-center group"
                    >
                      <div
                        className={`relative flex h-14 w-14 items-center justify-center rounded-full p-[2px] ${
                          u.mood
                            ? 'bg-gradient-to-tr from-teal-600 via-emerald-500 to-sky-500'
                            : u.isOnline
                            ? 'bg-emerald-500/80'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      >
                        <MemberAvatar
                          name={u.name}
                          code={codeUpper}
                          avatarData={u.avatarData}
                          sizeClass="h-full w-full"
                          textClass="text-xs"
                          borderClass="border-2 border-white dark:border-slate-900"
                        />
                        {u.isOnline && (
                          <span
                            title="En ligne"
                            className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-slate-900 bg-emerald-500"
                          />
                        )}
                      </div>
                      <span className="w-full truncate text-[11px] font-semibold text-slate-800 dark:text-slate-200 group-hover:text-teal-700 dark:group-hover:text-teal-400">
                        {firstWord}
                      </span>
                      <span className="w-full truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {u.mood ? u.mood : u.isOnline ? 'En ligne' : u.city || 'Ondes'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section Suggestions pour vous (multi-comptes) */}
            {!search.trim() && quickFilter === 'all' && suggestedUsers.length > 0 && (
              <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      Suggestions pour vous
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tous les membres Ondes à ajouter à votre répertoire
                    </p>
                  </div>
                  {suggestedUsers.length > 12 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSuggestions((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      <span>
                        {showAllSuggestions ? 'Réduire' : 'Voir tout'}
                      </span>
                      {showAllSuggestions ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div
                  className={
                    showAllSuggestions
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'
                      : 'flex overflow-x-auto gap-3 pb-1 snap-x sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible sm:pb-0'
                  }
                >
                  {visibleSuggestions.map((u) => {
                    const codeUpper = u.code.toUpperCase();
                    return (
                      <div
                        key={`sug-${codeUpper}`}
                        className={`relative flex flex-col justify-between gap-2.5 ${
                          showAllSuggestions
                            ? 'w-full'
                            : 'w-[215px] sm:w-auto shrink-0 snap-start'
                        } rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5`}
                      >
                        <button
                          type="button"
                          aria-label={`Masquer la suggestion ${u.name}`}
                          onClick={() =>
                            setDismissedCodes((prev) => {
                              const next = new Set(prev);
                              next.add(codeUpper);
                              return next;
                            })
                          }
                          className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreviewUser(u)}
                          className="flex items-start gap-2.5 min-w-0 pr-5 text-left group"
                        >
                          <div className="relative shrink-0">
                            <MemberAvatar
                              name={u.name}
                              code={codeUpper}
                              avatarData={u.avatarData}
                              sizeClass="h-11 w-11"
                              textClass="text-xs"
                            />
                            {u.isOnline && (
                              <span
                                title="En ligne"
                                className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white dark:border-slate-950 bg-emerald-500"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400">
                                {u.name}
                              </span>
                              {u.isPremium && <VerifiedBadge size="xs" />}
                            </div>
                            <p className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-400 truncate">
                              {codeUpper}
                            </p>
                            {typeof u.mutualCount === 'number' && u.mutualCount > 0 ? (
                              <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMutualListUser(u);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setMutualListUser(u);
                                  }
                                }}
                                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline truncate max-w-full cursor-pointer"
                              >
                                <Users className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  {getSuggestionReason(u)} · Voir
                                </span>
                              </span>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {getSuggestionReason(u)}
                              </p>
                            )}
                          </div>
                        </button>

                        {(u.mood || u.bio) && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                            {u.mood ? `« ${u.mood} »` : u.bio}
                          </p>
                        )}

                        <div className="pt-1">
                          {renderRelationControls(u, true)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Recherche + filtres rapides */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par nom, OND-XXXX, ville ou intérêt…"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none shadow-xs"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Effacer la recherche"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    {
                      id: 'online',
                      label: 'En ligne',
                    },
                    {
                      id: 'same_city',
                      label: effectiveMyCity
                        ? `Même ville (${effectiveMyCity})`
                        : 'Même ville',
                    },
                    { id: 'certified', label: 'Certifiés' },
                  ] as Array<{ id: QuickFilter; label: string }>
                ).map((item) => {
                  const active = quickFilter === item.id;
                  const missingCity = item.id === 'same_city' && !effectiveMyCity;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (missingCity) {
                          setShowProfileEditor(true);
                          onNotify?.(
                            'Ajoutez votre ville pour filtrer les membres proches.'
                          );
                          return;
                        }
                        setQuickFilter(item.id);
                      }}
                      className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                        active
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-teal-600/50'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            {loading && users.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className="h-44 animate-pulse rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60"
                  />
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-8 text-center">
                <Users className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {search.trim() || quickFilter !== 'all'
                    ? 'Aucun membre ne correspond à ce filtre'
                    : 'Aucun autre compte inscrit pour le moment'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {quickFilter !== 'all'
                    ? 'Essayez de revenir sur « Tous » ou modifiez votre recherche.'
                    : search.trim()
                    ? 'Vérifiez l’orthographe du nom, de la ville ou du code OND-XXXX.'
                    : 'Dès que de nouveaux utilisateurs rejoignent Ondes, ils apparaissent ici.'}
                </p>
                {quickFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setQuickFilter('all')}
                    className="mt-3 inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Afficher tous les membres
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
                  Tous les membres Ondes
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredUsers.map((user) => {
                    const codeUpper = user.code.toUpperCase();
                    return (
                      <div
                        key={codeUpper}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
                      >
                        <div className="space-y-2.5">
                          <button
                            type="button"
                            onClick={() => setPreviewUser(user)}
                            className="w-full flex items-start gap-3 min-w-0 text-left group"
                          >
                            <div className="relative shrink-0">
                              <MemberAvatar
                                name={user.name}
                                code={codeUpper}
                                avatarData={user.avatarData}
                                sizeClass="h-12 w-12"
                                textClass="text-sm"
                              />
                              {user.isOnline && (
                                <span
                                  title="En ligne"
                                  className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-slate-900 bg-emerald-500"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-teal-700 dark:group-hover:text-teal-400">
                                  {user.name}
                                </h2>
                                {user.isPremium && <VerifiedBadge size="xs" />}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                                  {codeUpper}
                                </span>
                                {user.isOnline && (
                                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                    · En ligne
                                  </span>
                                )}
                              </div>
                              {user.city && (
                                <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                                  <MapPin className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{user.city}</span>
                                </p>
                              )}
                            </div>
                          </button>

                          {user.mood && (
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-950/70 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 truncate">
                              <Sparkles className="inline h-3 w-3 mr-1 text-teal-600 dark:text-teal-400" />
                              {user.mood}
                            </div>
                          )}

                          {user.bio && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                              {user.bio}
                            </p>
                          )}

                          {Array.isArray(user.interests) &&
                            user.interests.length > 0 && (() => {
                              const sharedCount = user.interests.filter((tag) =>
                                myInterestsSet.has(normalizeFold(tag))
                              ).length;
                              return (
                                <div className="space-y-1">
                                  <div className="flex flex-wrap gap-1.5">
                                    {user.interests.slice(0, 3).map((tag) => {
                                      const isShared = myInterestsSet.has(
                                        normalizeFold(tag)
                                      );
                                      return (
                                        <span
                                          key={tag}
                                          className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                                            isShared
                                              ? 'bg-teal-100/90 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 ring-1 ring-teal-500/25'
                                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                          }`}
                                        >
                                          {tag}
                                        </span>
                                      );
                                    })}
                                    {user.interests.length > 3 && (
                                      <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] text-slate-500">
                                        +{user.interests.length - 3}
                                      </span>
                                    )}
                                  </div>
                                  {sharedCount > 0 && (
                                    <p className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                                      {sharedCount} intérêt{sharedCount > 1 ? 's' : ''} en commun
                                    </p>
                                  )}
                                </div>
                              );
                            })()}

                          {typeof user.mutualCount === 'number' &&
                            user.mutualCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setMutualListUser(user)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-800/60 px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100/80 dark:hover:bg-teal-900/50 transition-colors"
                              >
                                <Users className="h-3 w-3 shrink-0 text-teal-700 dark:text-teal-400" />
                                <span>
                                  {user.mutualCount} contact
                                  {user.mutualCount > 1 ? 's' : ''} en commun
                                </span>
                                <span className="font-semibold underline underline-offset-2">
                                  Voir
                                </span>
                              </button>
                            )}
                        </div>

                        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
                          {renderRelationControls(user)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-5">
            {/* Invitations reçues */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
                Invitations reçues ({incomingInvitations.length})
              </h2>
              {incomingInvitations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Aucune invitation reçue en attente.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {incomingInvitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border font-display text-xs font-bold ${getUserTone(
                              inv.fromCode
                            )}`}
                          >
                            {getInitials(inv.fromName)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {inv.fromName}
                              </p>
                              {inv.fromPremium && <VerifiedBadge size="xs" />}
                            </div>
                            <p className="font-mono text-xs text-teal-700 dark:text-teal-400">
                              {inv.fromCode}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          title="Bloquer cet utilisateur"
                          onClick={() =>
                            setConfirmBlockUser({
                              code: inv.fromCode,
                              name: inv.fromName,
                            })
                          }
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Ban className="h-4 w-4" />
                        </button>
                      </div>

                      {inv.note && (
                        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          « {inv.note} »
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!isOnline || busyKey === inv.id}
                          onClick={() => handleRespond(inv.id, 'accept')}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          <span>Accepter & Ajouter</span>
                        </button>
                        <button
                          type="button"
                          disabled={!isOnline || busyKey === inv.id}
                          onClick={() => handleRespond(inv.id, 'reject')}
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Invitations envoyées */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
                Invitations envoyées ({outgoingInvitations.length})
              </h2>
              {outgoingInvitations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Vous n’avez aucune invitation envoyée en attente.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {outgoingInvitations.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border font-display text-xs font-bold ${getUserTone(
                              inv.toCode
                            )}`}
                          >
                            {getInitials(inv.toName)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {inv.toName}
                              </p>
                              {inv.toPremium && <VerifiedBadge size="xs" />}
                            </div>
                            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              {inv.toCode} · En attente
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!isOnline || busyKey === inv.id}
                          onClick={() => handleRespond(inv.id, 'cancel')}
                          className="shrink-0 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          Annuler
                        </button>
                      </div>
                      {inv.note && (
                        <p className="rounded-xl bg-slate-50 dark:bg-slate-950/70 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
                          Votre mot : « {inv.note} »
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Modale Aperçu profil membre */}
      {previewUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          onClick={() => setPreviewUser(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <MemberAvatar
                    name={previewUser.name}
                    code={previewUser.code.toUpperCase()}
                    avatarData={previewUser.avatarData}
                    sizeClass="h-14 w-14"
                    textClass="text-base"
                  />
                  {previewUser.isOnline && (
                    <span className="absolute bottom-0 right-0 h-4 w-4 rounded-full border-2 border-white dark:border-slate-900 bg-emerald-500" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate font-display text-base font-bold text-slate-900 dark:text-slate-100">
                      {previewUser.name}
                    </h3>
                    {previewUser.isPremium && <VerifiedBadge size="xs" />}
                  </div>
                  <p className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                    {previewUser.code.toUpperCase()}
                    {previewUser.isOnline ? ' · En ligne' : ''}
                  </p>
                  {previewUser.city && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{previewUser.city}</span>
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUser(null)}
                aria-label="Fermer l’aperçu"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {previewUser.mood && (
              <div className="rounded-xl border border-teal-200/70 dark:border-teal-800/60 bg-teal-50/50 dark:bg-teal-950/30 px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200">
                <span className="font-semibold text-teal-700 dark:text-teal-400">
                  Humeur du jour :
                </span>{' '}
                {previewUser.mood}
              </div>
            )}

            {previewUser.bio && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                {renderTextWithLinks(previewUser.bio, {
                  linkClassName:
                    'underline underline-offset-2 text-teal-700 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 break-all font-medium',
                })}
              </p>
            )}

            {Array.isArray(previewUser.interests) &&
              previewUser.interests.length > 0 && (() => {
                const sharedCount = previewUser.interests.filter((tag) =>
                  myInterestsSet.has(normalizeFold(tag))
                ).length;
                return (
                  <div className="space-y-1.5">
                    {sharedCount > 0 && (
                      <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                        {sharedCount} centre{sharedCount > 1 ? 's' : ''} d’intérêt en commun avec vous
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {previewUser.interests.map((tag) => {
                        const isShared = myInterestsSet.has(normalizeFold(tag));
                        return (
                          <span
                            key={tag}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                              isShared
                                ? 'bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 ring-1 ring-teal-500/30'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {tag}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            {typeof previewUser.mutualCount === 'number' &&
              previewUser.mutualCount > 0 && (() => {
                const mutuals = resolveMutualContacts(previewUser);
                return (
                  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                        <span>
                          {previewUser.mutualCount} contact
                          {previewUser.mutualCount > 1 ? 's' : ''} en commun dans Ondes
                        </span>
                      </span>
                    </div>
                    {mutuals.length > 0 ? (
                      <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/80">
                        {mutuals.map((mc) => (
                          <div
                            key={`prev-mut-${mc.code}`}
                            className="flex items-center justify-between gap-2.5 py-2 first:pt-1 last:pb-0"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <MemberAvatar
                                name={mc.name}
                                code={mc.code}
                                avatarData={mc.avatarData}
                                sizeClass="h-8 w-8"
                                textClass="text-[11px]"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {mc.name}
                                  </span>
                                  {mc.isPremium && <VerifiedBadge size="xs" />}
                                </div>
                                <p className="font-mono text-[10px] text-teal-700 dark:text-teal-400">
                                  {mc.code}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewUser(null);
                                onOpenContactByCode(mc.code);
                              }}
                              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                            >
                              <MessageSquare className="h-3 w-3" />
                              <span>Discuter</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Actualisez pour afficher le détail de vos contacts en commun.
                      </p>
                    )}
                  </div>
                );
              })()}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              {renderRelationControls(previewUser)}
              <button
                type="button"
                onClick={() =>
                  setConfirmBlockUser({
                    code: previewUser.code.toUpperCase(),
                    name: previewUser.name,
                  })
                }
                className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>Bloquer cet utilisateur</span>
              </button>
              {isOwnerAccount && onOwnerRemoveFromRencontre && (
                <button
                  type="button"
                  disabled={busyKey === `owner-remove-${previewUser.code.toUpperCase()}`}
                  onClick={async () => {
                    const target = previewUser;
                    const codeUpper = target.code.toUpperCase();
                    setBusyKey(`owner-remove-${codeUpper}`);
                    try {
                      const res = await onOwnerRemoveFromRencontre(target);
                      if (res.ok) {
                        setUsers((prev) =>
                          prev.filter((u) => u.code.toUpperCase() !== codeUpper)
                        );
                        setPreviewUser(null);
                      } else if (res.error) {
                        onNotify?.(res.error);
                      }
                    } finally {
                      setBusyKey(null);
                    }
                  }}
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {busyKey === `owner-remove-${previewUser.code.toUpperCase()}`
                      ? 'Suppression…'
                      : 'Retirer ce doublon de Rencontre'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modale Liste des contacts en commun */}
      {mutualListUser && (() => {
        const mutuals = resolveMutualContacts(mutualListUser);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
            onClick={() => setMutualListUser(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    Contacts en commun
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                    Avec {mutualListUser.name} ({mutualListUser.mutualCount ?? mutuals.length}{' '}
                    contact{(mutualListUser.mutualCount ?? mutuals.length) > 1 ? 's' : ''})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMutualListUser(null)}
                  aria-label="Fermer les contacts en commun"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {mutuals.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  Actualisez Rencontre pour charger les détails des contacts en commun.
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {mutuals.map((mc) => (
                    <div
                      key={`modal-mut-${mc.code}`}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar
                          name={mc.name}
                          code={mc.code}
                          avatarData={mc.avatarData}
                          sizeClass="h-10 w-10"
                          textClass="text-xs"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {mc.name}
                            </p>
                            {mc.isPremium && <VerifiedBadge size="xs" />}
                          </div>
                          <p className="font-mono text-xs text-teal-700 dark:text-teal-400">
                            {mc.code}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMutualListUser(null);
                          onOpenContactByCode(mc.code);
                        }}
                        className="shrink-0 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Discuter</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const target = mutualListUser;
                    setMutualListUser(null);
                    setPreviewUser(target);
                  }}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Voir le profil de {mutualListUser.name.split(' ')[0]}
                </button>
                <button
                  type="button"
                  onClick={() => setMutualListUser(null)}
                  className="min-h-[38px] rounded-xl bg-slate-900 dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-700"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modale Message d'accroche avant envoi d'invitation */}
      {inviteComposerUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          onClick={() => setInviteComposerUser(null)}
        >
          <form
            onSubmit={handleSubmitInvite}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Inviter {inviteComposerUser.name}
              </h3>
              <button
                type="button"
                onClick={() => setInviteComposerUser(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 p-3">
              <MemberAvatar
                name={inviteComposerUser.name}
                code={inviteComposerUser.code.toUpperCase()}
                avatarData={inviteComposerUser.avatarData}
                sizeClass="h-10 w-10"
                textClass="text-xs"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {inviteComposerUser.name}
                </p>
                <p className="font-mono text-xs text-teal-700 dark:text-teal-400">
                  {inviteComposerUser.code.toUpperCase()}
                  {inviteComposerUser.city ? ` · ${inviteComposerUser.city}` : ''}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Petit mot d’accroche (optionnel)
              </label>
              <textarea
                rows={3}
                maxLength={160}
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="Ex. Salut ! On s’est croisés sur Ondes, ravi(e) de t’ajouter."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Visible uniquement par ce destinataire</span>
                <span className="tabular-nums">{inviteNote.length}/160</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInviteComposerUser(null)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyKey === inviteComposerUser.code}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {busyKey === inviteComposerUser.code
                    ? 'Envoi…'
                    : 'Envoyer l’invitation'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Mon mini-profil Rencontre & confidentialité */}
      {showProfileEditor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          onClick={() => setShowProfileEditor(false)}
        >
          <form
            onSubmit={handleSaveMiniProfile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Mon profil Rencontre
              </h3>
              <button
                type="button"
                onClick={() => setShowProfileEditor(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                <MemberAvatar
                  name={profile.name}
                  code={myCode}
                  avatarData={editAvatarData || undefined}
                  sizeClass="h-12 w-12"
                  textClass="text-sm"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Photo de profil
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
                      <Camera className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                      <span>{editAvatarData ? 'Changer' : 'Choisir une photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setProfileFormError('');
                          try {
                            const dataUrl = await compressAvatarToDataUrl(file);
                            setEditAvatarData(dataUrl);
                          } catch (err) {
                            setProfileFormError(
                              err instanceof Error ? err.message : 'Image invalide.'
                            );
                          }
                        }}
                      />
                    </label>
                    {editAvatarData && (
                      <button
                        type="button"
                        onClick={() => setEditAvatarData('')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Retirer</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Visible dans Ondes Rencontre
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Désactivez pour masquer votre profil de la recherche.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditVisible((v) => !v)}
                  className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold shrink-0 transition-colors ${
                    editVisible
                      ? 'bg-teal-700 text-white'
                      : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {editVisible ? 'Visible' : 'Masqué'}
                </button>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Humeur du jour
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={editMood}
                  onChange={(e) => setEditMood(e.target.value)}
                  placeholder="Ex. Dispo pour discuter, En mode musique…"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Ville
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  placeholder="Ex. Abidjan, Dakar, Lyon…"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Bio (140 caractères max)
                </label>
                <textarea
                  rows={3}
                  maxLength={140}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Parlez brièvement de vous…"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Centres d’intérêt (séparés par des virgules, max 5)
                </label>
                <input
                  type="text"
                  value={editInterestsText}
                  onChange={(e) => setEditInterestsText(e.target.value)}
                  placeholder="Musique, Foot, Tech, Cuisine"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none"
                />
              </div>

              {profileFormError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {profileFormError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowProfileEditor(false)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={!isOnline || savingProfile}
                className="min-h-[42px] rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {savingProfile ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Confirmation blocage */}
      {confirmBlockUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          onClick={() => setConfirmBlockUser(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Bloquer {confirmBlockUser.name} ?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Cette personne ne pourra plus vous voir dans Ondes Rencontre ni
                vous envoyer d’invitation. Vous pourrez la débloquer à tout moment.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBlockUser(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={busyKey === `block-${confirmBlockUser.code}`}
                onClick={() =>
                  handleBlockAction(
                    confirmBlockUser.code,
                    confirmBlockUser.name,
                    true
                  )
                }
                className="min-h-[40px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busyKey === `block-${confirmBlockUser.code}`
                  ? 'Blocage…'
                  : 'Confirmer le blocage'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Liste des utilisateurs bloqués */}
      {showBlockedModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4"
          onClick={() => setShowBlockedModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Utilisateurs bloqués
              </h3>
              <button
                type="button"
                onClick={() => setShowBlockedModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingBlocked ? (
              <p className="py-4 text-center text-xs text-slate-500">
                Chargement…
              </p>
            ) : blockedList.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Aucun utilisateur bloqué dans Ondes Rencontre.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {blockedList.map((entry) => (
                  <div
                    key={entry.code}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {entry.name}
                      </p>
                      <p className="font-mono text-xs text-slate-500">
                        {entry.code}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `block-${entry.code}`}
                      onClick={() =>
                        handleBlockAction(entry.code, entry.name, false)
                      }
                      className="shrink-0 min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      Débloquer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
