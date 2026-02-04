import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// [https://vitejs.dev/config/](https://vitejs.dev/config/)
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  base: '/Pricing-change-impact-on-NRR/', // <--- ADD THIS LINE (must match your repo name)
})
