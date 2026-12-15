import './styles/tokens.css';
import './styles/base.css';
import './styles/gallery.css';
import './styles/lightbox.css';
import './styles/auth.css';
import './styles/upload.css';

import { ALBUMS } from './data/albums';
import { initAuthUI } from './ui/auth';
import { initGallery } from './ui/gallery';
import { initLightbox } from './ui/lightbox';
import { initUploadUI } from './ui/upload';

let lightboxRef: ReturnType<typeof initLightbox> | null = null;
let uploadRef: ReturnType<typeof initUploadUI> | null = null;

const authUI = initAuthUI({
  onAddPhotoClick: () => {
    uploadRef?.open(gallery.getActiveAlbumId());
  },
});

const gallery = initGallery({
  onOpenPhoto: (photos, index, cardEl) => {
    lightboxRef?.open(photos, index, cardEl);
  },
  onRequestAddPhoto: (albumId, initialFile) => {
    uploadRef?.open(albumId, initialFile);
  },
});

uploadRef = initUploadUI({
  onPhotoUploaded: (photo) => {
    gallery.appendUploadedPhoto(photo);
    authUI.showToast(`Фото «${photo.title}» добавлено в альбом ✦`);
  },
});

lightboxRef = initLightbox({
  findCardByPhotoId: gallery.findCardByPhotoId,
  onPhotoDeleted: (photo) => {
    gallery.removePhoto(photo.id);
    authUI.showToast(`Фото «${photo.title}» удалено`);
  },
  onPhotoMoved: (photo) => {
    gallery.movePhoto(photo);
    const targetAlbum = ALBUMS.find((item) => item.id === photo.album);
    const albumName = targetAlbum?.name ?? photo.pet;
    authUI.showToast(`Карточка «${photo.title}» перенесена в альбом «${albumName}»`);
  },
});
