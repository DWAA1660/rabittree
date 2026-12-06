import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rabbittree.app',
  appName: 'RabbitTree',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // For pointing native builds directly at your Pterodactyl VPS API:
    // Set VITE_API_BASE_URL=https://your-rabbittree-domain.com before `npm run cap:sync`
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#1B4332',
    },
  },
};

export default config;
