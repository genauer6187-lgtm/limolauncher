/**
 * Zustand der Minecraft-Sitzung. Der Spielstart ist noch nicht implementiert, daher läuft nie ein Spiel.
 * Sobald der Start existiert, setzt er hier den Zustand – der Updater blockiert dann die Installation.
 */
let running = false;
export const gameSession = {
  isRunning: (): boolean => running,
  setRunning: (value: boolean): void => {
    running = value;
  },
};
