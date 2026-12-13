import React from 'react';
import { motion } from 'motion/react';
import { useSettings } from '../contexts/SettingsContext';
import { BrandMark } from './BrandMark';

export const SplashScreen: React.FC = () => {
  const { app } = useSettings();

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-[#071434] text-white px-6 py-10 overflow-hidden">
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[380px] rounded-full bg-[#003893]/35 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-[320px] h-[320px] rounded-full bg-[#DC143C]/20 blur-3xl" />

      <div className="relative z-10 w-full max-w-xs dhaka-strip rounded-full opacity-95" />

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center text-center"
      >
        <motion.div
          initial={{ scale: 0.88, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="p-2 rounded-full bg-white/10 border border-amber-400/40 backdrop-blur-sm shadow-2xl"
        >
          <BrandMark size={96} className="rounded-full" />
        </motion.div>

        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white">
          {app.appName || 'Np Task'}
        </h1>
        <p className="mt-2 text-sm text-slate-300 max-w-xs leading-relaxed">
          {app.taglineEn}
        </p>

        <div className="mt-8 w-40 h-1.5 rounded-full bg-white/10 overflow-hidden">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '100%' }}
            transition={{ repeat: Infinity, duration: 1.05, ease: 'easeInOut' }}
            className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#DC143C] via-[#F5B301] to-[#3B82F6]"
          />
        </div>
      </motion.div>

      <div className="relative z-10 text-xs text-slate-400 font-medium">
        {app.appName || 'Np Task'}
      </div>
    </div>
  );
};
