/// <reference types="vite/client" />
import type { SimonApi } from '../../preload'
declare global {
  interface Window {
    simon: SimonApi
  }
}
