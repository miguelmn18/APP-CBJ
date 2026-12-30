import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.cbjlaje.app',   // o MESMO da Play Store
  appName: 'CASA DA LAJE',            // o nome que aparece no celular
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;