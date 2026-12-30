import React from 'react';
import {
  Instagram,
  Facebook,
  Globe,
  MessageCircle,
  Youtube,
  Linkedin,
  Share2,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SocialIconKey } from '../../types';
import { EmptyState, SectionHeader } from '../../components/ui/Common';

const ICON_MAP: Record<SocialIconKey, React.ComponentType<{ className?: string }>> = {
  instagram: Instagram,
  facebook: Facebook,
  tiktok: Share2,
  whatsapp: MessageCircle,
  youtube: Youtube,
  linkedin: Linkedin,
  globe: Globe,
};

const isSafeExternalUrl = (url: string): boolean => /^https?:\/\//i.test(url.trim());

export const SocialPage: React.FC = () => {
  const { socialNetworks, settings } = useApp();

  const activeNetworks = [...socialNetworks]
    .filter((s) => s.active)
    .sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <SectionHeader
        title="Rede Social"
        subtitle={`Conecte-se com ${settings.name} nos nossos canais oficiais`}
      />

      {activeNetworks.length === 0 ? (
        <EmptyState
          title="Nenhuma rede social ativa"
          description="Os canais oficiais do salão estão sendo atualizados pela administração."
          icon={Share2}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {activeNetworks.map((net) => {
            const Icon = ICON_MAP[net.icon] || Globe;
            const safeUrl = isSafeExternalUrl(net.url) ? net.url.trim() : null;

            const cardBody = (
              <div className="surface-3d rounded-3xl overflow-hidden w-full h-full flex flex-col hover:border-[#C9A449]/70 transition-all">
                {net.imageUrl && (
                  <div className="relative w-full aspect-[16/7] overflow-hidden bg-[#141414] shrink-0">
                    <img
                      src={net.imageUrl}
                      alt={net.name}
                      className="w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0C0E12] via-transparent to-transparent" />
                  </div>
                )}
                <div className="p-5 flex items-center gap-4 min-w-0 flex-1">
                  <div className="w-12 h-12 rounded-2xl gold-icon-3d flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-[#080A0C]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-serif font-semibold text-[#FAF8F5] break-words leading-snug">
                      {net.name}
                    </h3>
                    <p className="text-xs text-[#E2C675] mt-0.5 truncate">{net.handle}</p>
                  </div>
                  {safeUrl && (
                    <ExternalLink className="w-4 h-4 text-[#A7ABB2] shrink-0" />
                  )}
                </div>
              </div>
            );

            if (safeUrl) {
              return (
                <a
                  key={net.id}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block h-full focus:outline-none focus:ring-2 focus:ring-[#C9A449] rounded-3xl"
                >
                  {cardBody}
                </a>
              );
            }

            return (
              <div key={net.id} className="h-full">
                {cardBody}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
