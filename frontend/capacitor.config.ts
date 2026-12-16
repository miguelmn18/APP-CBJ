import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.br.CBJ_LAJEapp20212245321980581121231220341234123412341234123412343948523452452345',   // o MESMO da Play Store
  appName: 'CASA DA LAJE',            // o nome que aparece no celular
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;