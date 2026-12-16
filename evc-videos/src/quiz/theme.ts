import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

const fontFamily = "Montserrat";
loadFont({
  family: fontFamily,
  url: staticFile("Montserrat.ttf"),
  weight: "100 900",
});

export const theme = {
  font: fontFamily,
  bg: "#08162B",
  bg2: "#0F2A4A",
  card: "rgba(255,255,255,0.06)",
  cardBorder: "rgba(255,255,255,0.14)",
  text: "#FFFFFF",
  muted: "#9FB3CC",
  accent: "#19C3B1",
  gold: "#FFC83D",
  good: "#22C55E",
  bad: "#EF4444",
};

export const FPS = 30;
