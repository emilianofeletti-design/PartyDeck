import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Copy, Check, Share2, X, Wifi, Smartphone } from 'lucide-react';

interface RoomQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  playerCount: number;
  maxPlayers?: number;
}

export const RoomQrModal: React.FC<RoomQrModalProps> = ({
  isOpen,
  onClose,
  roomId,
  playerCount,
  maxPlayers = 12,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?stanza=${encodeURIComponent(
    roomId
  )}`;

  useEffect(() => {
    if (!isOpen || !roomId) return;
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#14100d',
        light: '#fbf6ec',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, roomId, inviteUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `Tavolo Sociale · Stanza ${roomId}`,
          text: `Unisciti al nostro tavolo su Tavolo Sociale (Codice: ${roomId})!`,
          url: inviteUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy if user cancels share sheet
      }
    }
    handleCopy();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`QR Code Invito Stanza ${roomId}`}
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#16201a] border-t sm:border border-stone-700 shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="w-11 h-1.5 bg-stone-600/80 rounded-full mx-auto mt-2.5 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-stone-800 bg-[#101814]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-emerald-950/80 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
              <QrCode className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-mono-num text-emerald-400 flex items-center gap-1">
                <Wifi className="w-3 h-3" />
                <span>Invito Istantaneo · {playerCount}/{maxPlayers} collegati</span>
              </div>
              <h3 className="text-sm sm:text-base font-display font-bold text-stone-100 truncate">
                Inquadra ed Entra al Tavolo
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Chiudi</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 text-center">
          <p className="text-xs text-stone-300 leading-relaxed">
            Gli amici allo stesso tavolo possono inquadrare questo QR Code con la fotocamera dello smartphone per entrare subito nella stanza.
          </p>

          {/* QR Code Frame */}
          <div className="mx-auto w-56 h-56 sm:w-64 sm:h-64 rounded-2xl p-3 bg-[#fbf6ec] border-4 border-amber-500/70 shadow-[0_12px_32px_rgba(0,0,0,0.55)] flex items-center justify-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code per entrare nella stanza ${roomId}`}
                className="w-full h-full object-contain rounded-lg"
              />
            ) : (
              <div className="text-xs font-mono-num text-stone-700">
                Generazione QR...
              </div>
            )}
          </div>

          {/* Room Code Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#101814] border border-amber-500/40">
            <Smartphone className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-stone-400">Codice Stanza:</span>
            <strong className="font-mono-num text-base font-extrabold text-amber-300 tracking-wider">
              {roomId}
            </strong>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-100 font-semibold text-xs cursor-pointer transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-amber-400" />}
              <span>{copied ? 'Link Copiato!' : 'Copia Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>Condividi</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
