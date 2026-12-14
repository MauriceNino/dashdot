import {
  createContext,
  type FC,
  type ReactNode,
  useContext,
  useLayoutEffect,
} from 'react';
import type { Theme } from './theme';
import { darkTheme } from './theme';

const ThemeContext = createContext<Theme>(darkTheme);

/** Access the current theme values from JS (e.g. for charts) */
export const useTheme = () => useContext(ThemeContext);

type ThemeProviderProps = {
  theme: Theme;
  /** Make the page background transparent (used for the single widget view) */
  transparentBackground?: boolean;
  children: ReactNode;
};

/**
 * Provides the theme to JS (via context) and to CSS (via the `--color-*`
 * variables, which the Tailwind utilities like `bg-surface` read from).
 */
export const ThemeProvider: FC<ThemeProviderProps> = ({
  theme,
  transparentBackground = false,
  children,
}) => {
  useLayoutEffect(() => {
    const style = document.documentElement.style;

    style.setProperty('--color-primary', theme.colors.primary);
    style.setProperty('--color-secondary', theme.colors.secondary);
    style.setProperty('--color-error', theme.colors.error);
    style.setProperty('--color-surface', theme.colors.surface);
    style.setProperty('--color-background', theme.colors.background);
    style.setProperty('--color-fg', theme.colors.text);
  }, [theme]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme.dark);
  }, [theme.dark]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle(
      'transparent-bg',
      transparentBackground,
    );
  }, [transparentBackground]);

  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
};
