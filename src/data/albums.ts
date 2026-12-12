import type { Album } from '../types/album';

export const ALBUMS: readonly Album[] = [
  {
    id: 'goroh',
    name: 'Горох',
    badge: 'Ушки с кисточками',
    subtitle:
      'Рыжий уютный философ с милыми кисточками на ушках и самыми смешными позами для сна',
    themeClass: 'theme-goroh',
  },
  {
    id: 'apelsin',
    name: 'Апельсин',
    badge: 'Носик в веснушках',
    subtitle:
      'Солнечный нежный комочек с веснушками на розовом носу, обожающий держать хозяйку за руку',
    themeClass: 'theme-apelsin',
  },
  {
    id: 'both',
    name: 'Горох и Апельсин',
    badge: 'Двойная милота',
    subtitle:
      'Совместные приключения двух рыжих братьев: тайные штабы, шуточные бои и лапка к лапке',
    themeClass: 'theme-both',
  },
];
