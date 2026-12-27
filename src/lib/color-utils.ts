const DEFAULT_HEX = "#8B5CF6";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const normalizeHex = (hex?: string | null, fallback = DEFAULT_HEX) => {
  if (!hex) return fallback;

  const normalized = hex.trim();
  if (/^#?[0-9a-fA-F]{6}$/.test(normalized)) {
    return normalized.startsWith("#") ? normalized : `#${normalized}`;
  }

  if (/^#?[0-9a-fA-F]{3}$/.test(normalized)) {
    const value = normalized.replace("#", "");
    return `#${value
      .split("")
      .map((char) => `${char}${char}`)
      .join("")}`;
  }

  return fallback;
};

export const hexToRgb = (hex?: string | null, fallback = DEFAULT_HEX) => {
  const normalized = normalizeHex(hex, fallback).replace("#", "");

  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
};

export const hexToHslValues = (hex?: string | null, fallback = DEFAULT_HEX) => {
  const { r, g, b } = hexToRgb(hex, fallback);

  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;

  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: Math.round(lightness * 100) };
  }

  const delta = max - min;
  const saturation =
    lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);

  let hue: number;
  switch (max) {
    case red:
      hue = (green - blue) / delta + (green < blue ? 6 : 0);
      break;
    case green:
      hue = (blue - red) / delta + 2;
      break;
    default:
      hue = (red - green) / delta + 4;
  }

  return {
    h: Math.round((hue / 6) * 360),
    s: Math.round(saturation * 100),
    l: Math.round(lightness * 100),
  };
};

export const hexToHslString = (hex?: string | null, fallback = DEFAULT_HEX) => {
  const { h, s, l } = hexToHslValues(hex, fallback);
  return `${h} ${s}% ${l}%`;
};

export const hexToHsla = (hex?: string | null, alpha = 1, fallback = DEFAULT_HEX) => {
  const { h, s, l } = hexToHslValues(hex, fallback);
  return `hsl(${h} ${s}% ${l}% / ${clamp(alpha, 0, 1)})`;
};

export const shiftHexLightness = (hex?: string | null, delta = 0, fallback = DEFAULT_HEX) => {
  const { h, s, l } = hexToHslValues(hex, fallback);
  return `${h} ${s}% ${clamp(l + delta, 0, 100)}%`;
};

export const buildBrandGradient = (
  colors: Array<string | null | undefined>,
  angle = 135,
) => {
  const validColors = colors.filter(Boolean) as string[];
  const palette = validColors.length > 0 ? validColors : [DEFAULT_HEX];

  return `linear-gradient(${angle}deg, ${palette
    .map((color) => `hsl(${hexToHslString(color)})`)
    .join(", ")})`;
};

/**
 * Texto branco só quando ele tem contraste bom com a cor (4:1); senão o mais forte entre branco e quase preto.
 * Rosa e magenta médios davam branco com contraste ~3:1 e o botão "sumia" em telas lavadas.
 */
const prefersDarkText = (hex?: string | null, fallback = DEFAULT_HEX) => {
  const { r, g, b } = hexToRgb(hex, fallback);
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const onWhite = 1.05 / (l + 0.05);
  const onDark = (l + 0.05) / 0.0516; // 240 10% 4%
  return onWhite < 4 && onDark > onWhite;
};

export const getReadableForeground = (hex?: string | null, fallback = DEFAULT_HEX) =>
  prefersDarkText(hex, fallback) ? "hsl(240 10% 4%)" : "hsl(0 0% 100%)";
/** Cor do texto (formato "h s% l%" das variáveis CSS) legível sobre a cor de fundo informada. */
export const readableForegroundHsl = (hex?: string | null, fallback = DEFAULT_HEX) =>
  prefersDarkText(hex, fallback) ? "240 10% 4%" : "0 0% 100%";
