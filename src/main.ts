import './styles/tokens.css';
import './styles/base.css';
import './styles/gallery.css';
import './styles/lightbox.css';

import { initGallery } from './ui/gallery';
import { initLightbox } from './ui/lightbox';

let lightboxRef: ReturnType<typeof initLightbox> | null = null;

const gallery = initGallery({
  onOpenPhoto: (photos, index, cardEl) => {
    lightboxRef?.open(photos, index, cardEl);
  },
});

lightboxRef = initLightbox({
  findCardByPhotoId: gallery.findCardByPhotoId,
});
