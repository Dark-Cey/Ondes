import React, { useState } from 'react';
import {
  ArrowRight,
  Compass,
  QrCode,
  Radio,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

interface WelcomeGuideModalProps {
  userName?: string;
  onClose: () => void;
}

export const WelcomeGuideModal: React.FC<WelcomeGuideModalProps> = ({
  userName,
  onClose,
}) => {
  const [step, setStep] = useState<0 | 1>(0);

  const screens = [
    {
      badge: 'Étape 1 sur 2',
      title: 'Discutez même sans réseau',
      subtitle: userName
        ? `Bienvenue ${userName} sur Ondes.`
        : 'Bienvenue sur Ondes.',
      description:
        'Échangez des messages, photos et mémos vocaux en ligne ou totalement hors connexion grâce aux capsules QR et au mode direct P2P.',
      highlights: [
        {
          icon: <Radio className="h-4 w-4 text-teal-700 dark:text-teal-400" />,
          label: 'Direct P2P & mode hors ligne',
          detail: 'Vos messages restent prêts sur votre appareil et partent dès que le signal revient.',
        },
        {
          icon: <QrCode className="h-4 w-4 text-teal-700 dark:text-teal-400" />,
          label: 'Capsules QR & chiffrement',
          detail: 'Partagez un contact ou un message sans internet en scannant simplement un QR.',
        },
      ],
    },
    {
      badge: 'Étape 2 sur 2',
      title: 'Partagez et retrouvez vos proches',
      subtitle: 'Tout votre cercle au même endroit.',
      description:
        'Retrouvez vos contacts via Ondes Rencontre, publiez des statuts 24 h et personnalisez chaque discussion.',
      highlights: [
        {
          icon: <Compass className="h-4 w-4 text-teal-700 dark:text-teal-400" />,
          label: 'Ondes Rencontre & contacts en commun',
          detail: 'Retrouvez les membres autour de vous, voyez vos contacts en commun et ajoutez-les en 1 clic.',
        },
        {
          icon: <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400" />,
          label: 'Statuts 24 h, Shorts & appels',
          detail: 'Suivez les vues sur vos statuts, épinglez vos messages importants et passez des appels clairs.',
        },
      ],
    },
  ];

  const current = screens[step];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-5"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/70 px-2.5 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-300">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{current.badge}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le guide"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
            {current.subtitle}
          </p>
          <h2
            id="welcome-guide-title"
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100"
          >
            {current.title}
          </h2>
          <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {current.description}
          </p>
        </div>

        <div className="space-y-2.5">
          {current.highlights.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3.5"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-xs">
                {item.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {item.label}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {item.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {[0, 1].map((idx) => (
              <span
                key={idx}
                className={`h-2 rounded-full transition-all ${
                  step === idx
                    ? 'w-6 bg-teal-700 dark:bg-teal-400'
                    : 'w-2 bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step === 0 ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Passer
                </button>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                >
                  <span>Suivant</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Retour
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors"
                >
                  <span>Commencer</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
