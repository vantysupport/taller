/* El paquete no incluye tipos. Aquí están solo los que usa la app. */
declare module "sherpa-onnx-node" {
  export class GenerationConfig {
    constructor(opciones: { sid: number; speed: number; numSteps: number; extra: Record<string, string | number> });
  }
  export class OfflineTts {
    static createAsync(config: object): Promise<OfflineTts>;
    generateAsync(pedido: {
      text: string;
      enableExternalBuffer: boolean;
      generationConfig: GenerationConfig;
      onProgress?: () => number;
    }): Promise<{ samples: Float32Array; sampleRate: number }>;
  }
  const todo: { OfflineTts: typeof OfflineTts; GenerationConfig: typeof GenerationConfig };
  export default todo;
}
