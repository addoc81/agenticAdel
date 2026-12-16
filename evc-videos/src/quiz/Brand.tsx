import { theme } from "./theme";

export const Brand: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <div
    style={{
      fontFamily: theme.font,
      fontWeight: 800,
      fontSize: size,
      letterSpacing: 1,
      color: theme.text,
    }}
  >
    EVC <span style={{ color: theme.accent }}>ACADEMY</span>
  </div>
);
