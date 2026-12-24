// Im Browser ist nach dem Neuladen immer der neuste Stand da.
export const appStand = (): { version: string; date: Date } | null => null;
export const updateReady = () => false;
export const fetchUpdate = async () => {};
export const applyUpdate = async () => {};
