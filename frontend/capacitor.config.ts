import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "br.com.suaempresa.consorcio",
  appName: "Consórcio",
  webDir: "dist",
  bundledWebRuntime: false,
  plugins: {
    Camera: {
      permissions: {
        camera: "Precisamos da câmera para digitalizar seus documentos."
      }
    }
  }
};

export default config;
