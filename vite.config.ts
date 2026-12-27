import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Configure relative base path so dist/ can be dropped directly into
// Home Assistant's /config/www/home-maintenance/ and served at
// /local/home-maintenance/index.html inside a Webpage dashboard panel.
export default defineConfig({
  base: './',
  plugins: [react()],
})
