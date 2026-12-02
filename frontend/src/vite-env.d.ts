/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend boshqa domenda bo'lsa (masalan, sayt Vercelda, backend Renderda): https://... manzili */
  readonly VITE_API_URL?: string;
}
