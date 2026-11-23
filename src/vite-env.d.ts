/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1": run on the made-up backend in src/mock (npm run dev:mock). */
  readonly VITE_FUSION_MOCK?: string;
}
