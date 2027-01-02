declare const __BUILD__: string;
declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' {
  export const GlobalWorkerOptions: { workerSrc: string };
  export function getDocument(x: object): { promise: Promise<any>; destroy(): Promise<void> };
}
