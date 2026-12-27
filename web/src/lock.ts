/** Чи відкрито застосунок: під екраном блокування чужий файл не додається. */
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

export const Unlocked = createContext(true);
export const useUnlocked = (): boolean => useContext(Unlocked);
