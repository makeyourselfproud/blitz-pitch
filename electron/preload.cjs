const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('blitzDesktop', {
  platform: process.platform,
  arch: process.arch,
});
