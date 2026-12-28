const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('bridge', {
  onView: (fn) => ipcRenderer.on('view', (_, view) => fn(view)),
  onPointer: (fn) => ipcRenderer.on('pointer', (_, pointer) => fn(pointer)),
  // The page passes the dropped File; only here can it be turned into a path.
  drop: (file) => ipcRenderer.send('drop', webUtils.getPathForFile(file)),
  send: (channel, ...args) => {
    if (['decide', 'opened', 'connect', 'login', 'signin', 'api-key', 'quit', 'regions', 'choose', 'hat', 'skill', 'option', 'screen', 'cloud'].includes(channel)) ipcRenderer.send(channel, ...args);
  },
});
