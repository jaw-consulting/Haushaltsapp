// Web: der Browser hat localStorage bereits
export const authStorage = typeof window !== 'undefined' ? window.localStorage : undefined;
