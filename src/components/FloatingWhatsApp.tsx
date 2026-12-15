import React from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { isSafeHttpUrl } from '../lib/utils';
import { WhatsAppLogo } from './Illustrations';

export const FloatingWhatsApp: React.FC = () => {
  const { app } = useSettings();
  const url = (app.whatsappUrl || '').trim();

  if (!url || !isSafeHttpUrl(url)) {
    return null;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="WhatsApp Support"
      className="fixed bottom-20 lg:bottom-6 right-4 z-40 group flex items-center justify-center w-13 h-13 rounded-full bg-[#25D366] text-white shadow-lg shadow-[#25D366]/30 hover:scale-105 active:scale-95 transition-transform"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full bg-[#25D366]/40 animate-ping motion-reduce:animate-none"
      />
      <WhatsAppLogo variant="glyph" className="w-7 h-7 relative z-10" />
    </a>
  );
};
