// The contract between client content and the application.
// Everything a new client changes lives in a folder that satisfies these types.

export type Lang = 'en' | 'tr';
export type Localized<T = string> = Record<Lang, T>;

export type UnitStatus = 'available' | 'reserved' | 'sold';
export type UnitSide = 'front' | 'rear' | 'through';
export type LayoutType = '1+1' | '2+1' | '3+1';

export type FeatureKey =
  | 'cornerLoggia'
  | 'loggia'
  | 'frontBalcony'
  | 'rearBalcony'
  | 'terrace'
  | 'pergola'
  | 'openKitchen'
  | 'wardrobes'
  | 'dualAspect'
  | 'tallCeiling'
  | 'laundry';

/** What fills one facade bay on one floor. */
export type Opening =
  | 'door' // two-panel sliding door
  | 'wide' // three-panel sliding door
  | 'quad' // four-panel glazing across this bay and the next
  | 'narrow' // narrow two-panel door
  | 'transom' // window above a frosted pane
  | 'small' // small window
  | 'loggia' // recessed balcony
  | 'corner' // open corner loggia with columns
  | 'core' // stair and lift core
  | 'blank' // solid wall
  | 'none'; // covered by the opening before it

/** An opening, optionally moved sideways from the middle of its bay (metres, + is right as seen from the street). */
export type OpeningSpec = Opening | { kind: Opening; shift: number };

export interface UnitConfig {
  /** Shown to visitors and used in links, unique in the project. */
  id: string;
  /** First and last facade bay, inclusive. */
  bays: readonly [number, number];
  side: UnitSide;
  layout: LayoutType;
  bedrooms: number;
  bathrooms: number;
  /** Approximate illustrative area in square metres. */
  area: number;
  status: UnitStatus;
  features: readonly FeatureKey[];
  /** Key into `tours` when an interior model exists. */
  tour?: string;
}

export interface FloorConfig {
  level: number;
  /** First and last occupied facade bay, inclusive. */
  bays: readonly [number, number];
  /** Storey height in metres when it differs from the building default. */
  height?: number;
  /** One opening per occupied bay, left to right as seen from the street. */
  front: readonly OpeningSpec[];
  /** One opening per occupied bay, left to right as seen from the street side. */
  rear: readonly OpeningSpec[];
  /** Balcony screens on the front, given as the bay each one stands to the left of. */
  screens: readonly number[];
  units: readonly UnitConfig[];
}

export interface SideOpening {
  /** Distance from the front facade to the near edge, in metres. */
  from: number;
  to: number;
}

export interface BuildingConfig {
  id: string;
  name: Localized;
  /** Lettering above the entrance. */
  sign: string;
  /** Facade bay widths in metres, left to right as seen from the street. */
  bays: readonly number[];
  depth: number;
  balconyDepth: number;
  loggiaDepth: number;
  groundHeight: number;
  storeyHeight: number;
  entranceBay: number;
  /** Distance from the front facade to the corridor and its width. */
  corridor: { from: number; width: number };
  /** Rear bays taken by stairs and lifts. */
  core: readonly [number, number];
  sideOpenings: readonly SideOpening[];
  /** Ground floor bays of the fitness room, first and last. They get clear glazing. */
  gym?: readonly [number, number];
  /** Pergola on the terrace of one level. */
  pergola?: { level: number; bays: readonly [number, number] };
  floors: readonly FloorConfig[];
}

export interface CameraPreset {
  id: string;
  label: Localized;
  /** Degrees around the building, 0 faces the front, positive goes to the right. */
  azimuth: number;
  /** Degrees above the horizon. */
  elevation: number;
  distance: number;
  target: readonly [number, number, number];
  /** Vertical field of view in degrees. */
  fov?: number;
  /** Only used by links on the page, not offered in the explorer. */
  hidden?: boolean;
  /** The page column stands on the right in this view instead of on the left. */
  textRight?: boolean;
  /** Where the moon stands in the picture, as shares of the window from the left and from the top. */
  moon?: readonly [number, number];
}

/** Camera presets behind the open parts of the page. */
export interface PageScenes {
  hero: string;
  /** Replaces the hero on narrow windows. */
  heroNarrow: string;
  floors: string;
  grounds: string;
}

/** Where a visitor stands, in apartment metres, and where they look from there. */
export interface StandConfig {
  position: readonly [number, number];
  /** Degrees, 0 looks away from the street, positive turns left. */
  heading: number;
  /** Degrees, positive looks up. */
  pitch?: number;
  /** Another direction for upright screens, which show a narrower part of the room. */
  upright?: { heading: number; pitch?: number };
}

export interface RoomConfig extends StandConfig {
  id: string;
  label: Localized;
}

export interface Money {
  amount: number;
  /** ISO 4217 code. */
  currency: string;
}

/** Sale details shown on the card of the apartment with a tour. */
export interface ListingConfig {
  /** Block and floor of the advertised apartment when it is not the modelled one. */
  block: Localized;
  floor: number;
  location: Localized;
  furnished: boolean;
  price: Money;
  /** Rough equivalent in a second currency. */
  approx?: Money;
  /** Set while the apartment is let. */
  monthlyRent?: Money;
}

export interface TourConfig {
  id: string;
  unit: string;
  building: string;
  level: number;
  rooms: readonly RoomConfig[];
  /** Rooms shown as pictures on the page, the first one large. `npm run poster` takes them. */
  pictures: readonly string[];
  /** Where the visitor lands after the entry flight. */
  spawn: StandConfig;
  eyeHeight: number;
  listing?: ListingConfig;
}

export interface AmenityConfig {
  id: string;
  title: Localized;
  text: Localized;
  /** Camera preset that shows it, when it exists in the model. */
  camera?: string;
}

export interface PlaceConfig {
  id: string;
  name: Localized;
  distance: Localized;
}

export interface ContactConfig {
  /** International format, digits only. `null` keeps the button in demo mode. */
  whatsapp: string | null;
  /** HTTPS endpoint that accepts JSON. `null` keeps the form in demo mode. */
  endpoint: string | null;
}

export interface BrandConfig {
  name: string;
  /** Capitals drawn as the logo in the interface. */
  wordmark: string;
  /** Lettering on the entrance gate. */
  gate: string;
  agency: { name: string; url: string | null };
}

export interface ProjectConfig {
  id: string;
  brand: BrandConfig;
  /** What and where the development is, in a sentence or two. */
  about: Localized;
  languages: readonly Lang[];
  defaultLanguage: Lang;
  contact: ContactConfig;
  buildings: readonly BuildingConfig[];
  /** The building visitors explore. */
  mainBuilding: string;
  /** At least one: the page, the floor panel and the way in are built around it. */
  tours: readonly [TourConfig, ...TourConfig[]];
  cameras: readonly CameraPreset[];
  scenes: PageScenes;
  amenities: readonly AmenityConfig[];
  /** Surroundings listed below the amenities. */
  nearby: readonly PlaceConfig[];
}
