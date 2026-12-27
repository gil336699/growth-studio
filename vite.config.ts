import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative asset paths, so the built site works from any address: a GitHub Pages
  // subfolder such as /growth-studio/, another host, or a custom domain.
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
    // GitHub's machine runs the tests about three times slower than a recent Mac, past the usual 5 s for some of them.
    testTimeout: 30_000,
  },
})
