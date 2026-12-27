import type { TourConfig } from '../types.ts';

// Positions are [x, z] in apartment metres: x runs from the TV wall to the side
// facade, z is 0 at the living room glazing and negative towards the bedrooms.
export const cornerTour: TourConfig = {
  id: 'corner-2-1',
  unit: 'A-301',
  building: 'a',
  level: 3,
  eyeHeight: 1.6,
  spawn: { position: [2.72, -0.62], heading: 17, upright: { heading: -9, pitch: -9 } },
  // Figures from a published advertisement for a similar apartment in Block B. They are
  // shown as sample content only; the advertiser's phone number is deliberately left out.
  listing: {
    block: { en: 'Block B', tr: 'B Blok' },
    floor: 3,
    location: { en: 'Yukarı Girne, Kyrenia', tr: 'Yukarı Girne, Girne' },
    furnished: true,
    price: { amount: 220000, currency: 'GBP' },
    approx: { amount: 14553000, currency: 'TRY' },
    monthlyRent: { amount: 1300, currency: 'GBP' },
  },
  rooms: [
    { id: 'living', label: { en: 'Living room', tr: 'Salon' }, position: [0.95, -3.55], heading: -128 },
    { id: 'kitchen', label: { en: 'Kitchen', tr: 'Mutfak' }, position: [2.7, -3.8], heading: -46 },
    { id: 'hall', label: { en: 'Hall', tr: 'Hol' }, position: [1.35, -6.7], heading: 8 },
    { id: 'bed1', label: { en: 'Main bedroom', tr: 'Ebeveyn yatak odası' }, position: [3.1, -9.05], heading: -150 },
    { id: 'bed2', label: { en: 'Second bedroom', tr: 'İkinci yatak odası' }, position: [4.4, -10.35], heading: 28 },
    { id: 'bath', label: { en: 'Bathroom', tr: 'Banyo' }, position: [1.4, -11.45], heading: 14 },
    { id: 'loggia', label: { en: 'Loggia', tr: 'Balkon' }, position: [4.35, 0.95], heading: 129, pitch: 5, upright: { heading: 142, pitch: 4 } },
  ],
  pictures: ['living', 'bed1', 'kitchen'],
};
