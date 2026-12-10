/**
 * Interface text. Every visible string comes from `src/locales/<language>.json` (D-009:
 * English for now). Keys are typed from en.json (see i18next.d.ts), so using a key
 * that doesn't exist is a type error. Import this module once, before rendering.
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";

export const resources = { en: { translation: en } } as const;
export const supportedLanguages = Object.keys(resources) as (keyof typeof resources)[];

void i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  resources,
  interpolation: { escapeValue: false }, // React already escapes
});

export default i18n;
