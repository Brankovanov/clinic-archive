import { contextBridge } from 'electron';

const appApi = {
  platform: process.platform,
};

contextBridge.exposeInMainWorld('clinic', appApi);
