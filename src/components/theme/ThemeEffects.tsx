import { Snowfall } from "./Snowfall";
import { Confetti } from "./Confetti";
import { FloatingHearts } from "./FloatingHearts";
import { ParticleSystem } from "./ParticleSystem";

interface ThemeEffectsProps {
  themeSlug: string;
  enabled?: boolean;
  contained?: boolean;
}

export function ThemeEffects({ themeSlug, enabled = true, contained = false }: ThemeEffectsProps) {
  if (!enabled) return null;

  switch (themeSlug) {
    case "christmas":
    case "winter":
      return <Snowfall contained={contained} />;
    
    case "new-year":
    case "carnival":
      return <Confetti contained={contained} />;
    
    case "valentines":
      return <FloatingHearts contained={contained} />;
    
    case "halloween":
      return (
        <ParticleSystem
          count={15}
          colors={["#1F1F1F", "#4B5563"]}
          shapes={["bat"]}
          gravity={0}
          wind={0.15}
          sizeRange={[16, 24]}
          speedRange={[0.3, 1]}
          contained={contained}
        />
      );
    
    case "easter":
      return (
        <ParticleSystem
          count={15}
          colors={["#FDE047", "#A78BFA", "#FB7185", "#6EE7B7", "#60A5FA"]}
          shapes={["egg"]}
          gravity={0.15}
          wind={0.02}
          sizeRange={[12, 20]}
          speedRange={[0.5, 2]}
          contained={contained}
        />
      );

    case "summer":
      return (
        <ParticleSystem
          count={10}
          colors={["#FBBF24", "#F59E0B", "#FDE68A"]}
          shapes={["star", "circle"]}
          gravity={0.01}
          wind={0.05}
          sizeRange={[6, 14]}
          speedRange={[0.2, 0.8]}
          contained={contained}
        />
      );
    
    default:
      return null;
  }
}
