import type { ProjectConfig } from '../types.ts';
import { blockA, blockB } from './building.ts';
import { cornerTour } from './tour.ts';

export const akacan: ProjectConfig = {
  id: 'akacan',
  brand: {
    name: 'Akacan Premium',
    wordmark: 'AKACAN',
    gate: 'AKACAN PREMIUM',
    agency: { name: 'Prompted Agency', url: null },
  },
  about: {
    en: 'Akacan Premium stands in Yukarı Girne, Kyrenia, within walking distance of the port. It has a pool, a gym and a gate that is watched day and night.',
    tr: 'Akacan Premium, Yukarı Girne’de, Girne Limanı’na yürüme mesafesinde. Havuzu, spor salonu ve gece gündüz görevli bir girişi var.',
  },
  languages: ['en', 'tr'],
  defaultLanguage: 'en',
  // Both stay null in the demonstration. See README, "Contact".
  contact: { whatsapp: null, endpoint: null },
  buildings: [blockA, blockB],
  mainBuilding: 'a',
  tours: [cornerTour],
  cameras: [
    { id: 'corner', label: { en: 'Corner', tr: 'Köşe' }, azimuth: 33, elevation: 7, distance: 92, target: [2, 16.5, -6], moon: [0.93, 0.19] },
    { id: 'street', label: { en: 'Street', tr: 'Sokak' }, azimuth: -13, elevation: -13.5, distance: 50, target: [4, 14.5, 0], fov: 46, moon: [0.87, 0.2] },
    { id: 'front', label: { en: 'Front', tr: 'Ön cephe' }, azimuth: 0, elevation: 9, distance: 96, target: [0, 17, 0], moon: [0.8, 0.15] },
    { id: 'courtyard', label: { en: 'Pool side', tr: 'Havuz tarafı' }, azimuth: 78, elevation: 12, distance: 92, target: [8, 12, -9] },
    { id: 'gym', label: { en: 'Gym', tr: 'Spor salonu' }, azimuth: 24, elevation: 5, distance: 13, target: [16, 1.9, -1], fov: 50 },
    { id: 'above', label: { en: 'From above', tr: 'Yukarıdan' }, azimuth: 42, elevation: 38, distance: 104, target: [0, 13, -6] },
    { id: 'arrival', label: { en: 'Arrival', tr: 'Varış' }, azimuth: 21, elevation: -6.4, distance: 104, target: [2, 17.5, -6], moon: [0.875, 0.19], hidden: true },
    { id: 'pool', label: { en: 'Pool', tr: 'Havuz' }, azimuth: 38, elevation: 19, distance: 38, target: [43, 1.5, -18], fov: 40, hidden: true, textRight: true },
    { id: 'gate', label: { en: 'Gate', tr: 'Giriş' }, azimuth: -16, elevation: 5, distance: 30, target: [6, 4, 17], fov: 40, hidden: true, textRight: true },
  ],
  scenes: { hero: 'arrival', heroNarrow: 'corner', floors: 'corner', grounds: 'pool' },
  // Services and distances come from the same published advertisement as the sample price.
  amenities: [
    {
      id: 'pool',
      title: { en: 'Outdoor pool', tr: 'Açık yüzme havuzu' },
      text: { en: 'Beside the main building.', tr: 'Ana binanın yanında.' },
      camera: 'pool',
    },
    {
      id: 'security',
      title: { en: '24-hour security', tr: '24 saat güvenlik' },
      text: { en: 'One gate, watched day and night.', tr: 'Tek giriş, gece gündüz görevli.' },
      camera: 'gate',
    },
    {
      id: 'gym',
      title: { en: 'Gym', tr: 'Spor salonu' },
      text: { en: 'On the ground floor, by the entrance.', tr: 'Zemin katta, girişin yanında.' },
      camera: 'gym',
    },
    {
      id: 'parking',
      title: { en: 'Indoor and outdoor parking', tr: 'Kapalı ve açık otopark' },
      text: { en: 'For residents and their guests.', tr: 'Sakinler ve misafirleri için.' },
    },
    {
      id: 'management',
      title: { en: 'On-site management', tr: 'Site yönetimi' },
      text: { en: 'With cleaning and technical staff.', tr: 'Temizlik ve teknik personelle.' },
    },
  ],
  nearby: [
    { id: 'port', name: { en: 'Kyrenia port', tr: 'Girne Limanı' }, distance: { en: 'Walking distance', tr: 'Yürüme mesafesi' } },
    { id: 'gau', name: { en: 'Girne American University', tr: 'Girne Amerikan Üniversitesi' }, distance: { en: '5 minutes', tr: '5 dakika' } },
    { id: 'hospital', name: { en: 'Hospital and hotels', tr: 'Hastane ve oteller' }, distance: { en: '5 minutes', tr: '5 dakika' } },
  ],
};
