import type { NumericKeys } from './types';

export const clamp = (num: number, min: number, max: number) => {
  return num > max ? max : num < min ? min : num;
};

export const sumUp = <T extends Record<string, any>>(
  arr: T[],
  key: NumericKeys<T>,
) => {
  return arr.reduce((acc, obj) => acc + (obj[key] ?? 0), 0);
};

export const capFirst = (str: string) => {
  return str[0]?.toUpperCase() + str.slice(1);
};

export const urlJoin = (...parts: string[]) => {
  return parts
    .map((part) => part.replace(/^\/+|\/+$/g, '')) // Remove leading/trailing slashes
    .filter((part) => part.length > 0) // Remove empty parts
    .join('/');
};
