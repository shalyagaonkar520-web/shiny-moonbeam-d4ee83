import { MessageCircle } from 'lucide-react';
import { openExternal } from '../lib/openExternal';
import { WHATSAPP_GROUP_URL } from '../lib/whatsappGroup';

/** Thank-you button on the after-order screens. */
export default function JoinWhatsAppGroup() {
  return (
    <button
      type="button"
      onClick={() => openExternal(WHATSAPP_GROUP_URL)}
      className="w-full px-4 py-3 rounded-2xl bg-emerald-700 text-white text-left flex items-center gap-3 active:scale-95 transition-all cursor-pointer"
    >
      <MessageCircle className="w-5 h-5 shrink-0" />
      <span className="min-w-0">
        <span className="block font-black text-sm">Join our WhatsApp group</span>
        <span className="block text-xs font-medium">Thank you for ordering! Get offers and updates.</span>
      </span>
    </button>
  );
}
