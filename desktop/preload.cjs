const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('istijwabiDesktop', {
  isElectron: true,
  appId: 'dz.fares.istijwabi.supervisor',
  platform: process.platform,
  versions: {
    electron: process.versions.electron || '',
    node: process.versions.node || '',
    chrome: process.versions.chrome || '',
  },
  reload: () => ipcRenderer.invoke('desktop:reload'),
  toggleFullscreen: () => ipcRenderer.invoke('desktop:toggle-fullscreen'),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', String(url || '')),
  signInWithGoogle: () => ipcRenderer.invoke('desktop:sign-in-google'),
});
