type AppearanceMode = Appearance["mode"];
import type { Appearance, ThemeId } from "@/lib/appearance";

export type WallpaperTime = "day" | "sunset" | "night";

type WallpaperScene = {
  scene: string;
  title: string;
  originalTime: WallpaperTime;
  sourcePage: string;
};

/**
 * Anime visual-novel backgrounds from AniBG.
 * AniBG permits direct hotlinking and free personal/commercial use.
 * The images are deliberately hotlinked rather than redistributed in this repository.
 */
export const THEME_WALLPAPERS: Record<ThemeId, WallpaperScene> = {
  y2k: {
    scene: "bg-124",
    title: "Pixel gamer bedroom",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/bedroom/",
  },
  "y2k-night": {
    scene: "bg-169",
    title: "90s apartment room",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/bedroom/",
  },
  vaporwave: {
    scene: "bg-176",
    title: "90s beach road",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/beach/",
  },
  arcade: {
    scene: "bg-433",
    title: "Futuristic covered arcade",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/cyberpunk-alley/",
  },
  terminal: {
    scene: "bg-271",
    title: "Retro living room with CRT television",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/living-room/",
  },
  vinyl: {
    scene: "bg-364",
    title: "90s vintage tram interior",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/train-interior/",
  },
  silver: {
    scene: "bg-472",
    title: "Morning train over the sea",
    originalTime: "day",
    sourcePage: "https://anibg.com/backgrounds/train-interior/",
  },
  urban: {
    scene: "bg-027",
    title: "Covered shopping arcade",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/city-street/",
  },
  cloud: {
    scene: "bg-464",
    title: "Sea of clouds at sunrise",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/sky/",
  },
  anime: {
    scene: "bg-449",
    title: "Blossom railway crossing",
    originalTime: "day",
    sourcePage: "https://anibg.com/backgrounds/cherry-blossom/",
  },
  scrapbook: {
    scene: "bg-041",
    title: "Book café",
    originalTime: "day",
    sourcePage: "https://anibg.com/backgrounds/cafe/",
  },
  angelic: {
    scene: "bg-390",
    title: "Frozen lakeside village",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/snowy-village/",
  },
  peach: {
    scene: "bg-023",
    title: "Child's bedroom",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/bedroom/",
  },
  celestial: {
    scene: "bg-454",
    title: "Cedar shrine steps",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/shrine/",
  },
  cafe: {
    scene: "bg-457",
    title: "Rainy coffee house booth",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/cafe/",
  },
  rain: {
    scene: "bg-415",
    title: "Rainy school corridor",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/school-hallway/",
  },
  forest: {
    scene: "bg-465",
    title: "Misty bamboo path",
    originalTime: "day",
    sourcePage: "https://anibg.com/backgrounds/forest/",
  },
  cinematic: {
    scene: "bg-460",
    title: "Rooftop after the storm",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/rooftop/",
  },
  glass: {
    scene: "bg-412",
    title: "Seaside glass library",
    originalTime: "day",
    sourcePage: "https://anibg.com/backgrounds/library/",
  },
  ocean: {
    scene: "bg-466",
    title: "Noon cove with rowing boat",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/beach/",
  },
  cyberpunk: {
    scene: "bg-346",
    title: "Rainy futuristic alley",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/cyberpunk-alley/",
  },
  messenger: {
    scene: "bg-283",
    title: "Cinematic roadside konbini",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/convenience-store/",
  },
  editorial: {
    scene: "bg-411",
    title: "Timber gallery library",
    originalTime: "day",
    sourcePage: "https://anibg.com/backgrounds/library/",
  },
  original: {
    scene: "bg-452",
    title: "Bedroom at blue hour",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/bedroom/",
  },
  gothic: {
    scene: "bg-341",
    title: "Grand castle throne hall",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/castle/",
  },
  bloody: {
    scene: "bg-429",
    title: "Castle gatehouse drawbridge",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/castle/",
  },
  violet: {
    scene: "bg-380",
    title: "Starlight arcane archive",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/magic-library/",
  },
  christmas: {
    scene: "bg-437",
    title: "Snowy village shrine steps",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/snowy-village/",
  },
  carnival: {
    scene: "bg-471",
    title: "Festival eve lanterns",
    originalTime: "night",
    sourcePage: "https://anibg.com/backgrounds/festival/",
  },
  june: {
    scene: "bg-266",
    title: "Retro festival ground",
    originalTime: "sunset",
    sourcePage: "https://anibg.com/backgrounds/shrine/",
  },
};

export function getThemeWallpaperUrl(
  theme: ThemeId,
  mode: AppearanceMode,
  midnightMode = false,
): string {
  const scene = THEME_WALLPAPERS[theme] ?? THEME_WALLPAPERS.original;
  const time: WallpaperTime = midnightMode || mode === "dark"
    ? "night"
    : mode === "light"
      ? "day"
      : scene.originalTime;

  return `https://anibg.com/i/s/${scene.scene}/${time}-1920.jpg`;
}

export function getThemeWallpaperInfo(theme: ThemeId) {
  return THEME_WALLPAPERS[theme] ?? THEME_WALLPAPERS.original;
}
